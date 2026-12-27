import type { AppDatabase } from '../../db/database.ts';
import { computeHeroStats } from '../../../src/idleRpg/classes.ts';
import {
  getEldoriaWorldRegistry,
  type EldoriaWorldRegistry,
} from '../idleRpgRegistryService.ts';
import type {
  EnemyDefinition,
  EquipmentTemplate,
  IdleSummaryReportDTO,
  RpgActiveCombatDTO,
  RpgClassId,
  RpgCombatEffectDTO,
  RpgCompanionCombatActionDTO,
} from '../../../src/types/idleRpg.ts';
import {
  IDLE_RPG_TICK_INTERVAL_MS,
  IDLE_RPG_MAX_OFFLINE_TICKS,
  IDLE_RPG_MAX_INVENTORY_SIZE,
  IDLE_RPG_MIN_BATTLE_TICKS,
  IDLE_RPG_MAX_BATTLE_TICKS,
  getIdleRpgFatigueSettings,
  parseActiveFatigueBuffs,
  serializeFatigueBuffs,
  addFatigue,
  clampNumber,
} from './settings.ts';
import {
  type HeroRow,
  parseTalismanIds,
  getEffectiveBackstoryId,
  randomIntInclusive,
  parseLog,
  appendLog,
  parseActiveCombat,
  formatTickCountRu,
  listRawInventory,
  getEquippedTemplates,
  buildCompanionList,
  addRpgItemToInventory,
  applyLevelUps,
  syncFatigueZeroQuestProgressInTx,
} from './core.ts';

function upsertCombatEffect(
  list: RpgCombatEffectDTO[],
  effect: RpgCombatEffectDTO
): RpgCombatEffectDTO[] {
  const filtered = list.filter((e) => e.id !== effect.id);
  return [...filtered, effect];
}

function tickDownEffects(list: RpgCombatEffectDTO[]): RpgCombatEffectDTO[] {
  const next: RpgCombatEffectDTO[] = [];
  for (const eff of list) {
    if (eff.remaining_ticks > 1) {
      next.push({ ...eff, remaining_ticks: eff.remaining_ticks - 1 });
    }
  }
  return next;
}

function sumEffectModifiers(list: readonly RpgCombatEffectDTO[]): {
  damagePct: number;
  defensePct: number;
  critFlat: number;
  dotDamage: number;
  hotHeal: number;
} {
  let damagePct = 0;
  let defensePct = 0;
  let critFlat = 0;
  let dotDamage = 0;
  let hotHeal = 0;
  for (const eff of list) {
    damagePct += eff.damage_pct ?? 0;
    defensePct += eff.defense_pct ?? 0;
    critFlat += eff.crit_flat ?? 0;
    dotDamage += eff.dot_damage ?? 0;
    hotHeal += eff.hot_heal ?? 0;
  }
  return { damagePct, defensePct, critFlat, dotDamage, hotHeal };
}

export function pickLocationEnemy(enemies: readonly EnemyDefinition[]): EnemyDefinition {
  const nonBosses = enemies.filter((e) => !e.isBoss);
  const bosses = enemies.filter((e) => e.isBoss);
  if (bosses.length > 0 && nonBosses.length > 0 && randomIntInclusive(1, 100) <= 18) {
    return bosses[randomIntInclusive(0, bosses.length - 1)];
  }
  const pool = nonBosses.length > 0 ? nonBosses : enemies;
  return pool[randomIntInclusive(0, pool.length - 1)];
}

export function createCombatEncounter(enemy: EnemyDefinition): RpgActiveCombatDTO {
  const hpMultiplier = enemy.isBoss ? 2.6 : 2.2;
  const scaledMaxHp = Math.max(24, Math.round(enemy.maxHp * hpMultiplier));
  return {
    enemy_id: enemy.id,
    enemy_name: enemy.name,
    enemy_level: enemy.level,
    enemy_sprite_key: enemy.spriteKey,
    enemy_is_boss: Boolean(enemy.isBoss),
    enemy_hp: scaledMaxHp,
    enemy_max_hp: scaledMaxHp,
    round: 0,
    hero_effects: [],
    enemy_effects: [],
  };
}

interface CompanionCombatActor {
  npc_id: string;
  name: string;
  class_id: RpgClassId;
  hp: number;
  max_hp: number;
  damage: number;
  defense: number;
  critChance: number;
  intellect: number;
}

interface CombatTickResolution {
  outcome: 'ongoing' | 'victory' | 'defeat';
  nextHeroHp: number;
  healedHp: number;
  fatigueRestored: number;
  combat: RpgActiveCombatDTO;
  logKind: 'combat' | 'buff' | 'debuff';
  logText: string;
}

/**
 * Resolves a single combat tick (1 round of a 2–8 tick multi-round encounter).
 * Applies existing buffs/debuffs, rolls luck/crits/evasions/glancing blows,
 * resolves active party companion strikes/heals, and formats a detailed battle log line.
 */
function resolveCombatTick(
  combat: RpgActiveCombatDTO,
  enemy: EnemyDefinition,
  heroName: string,
  heroClassId: string,
  heroStats: {
    damage: number;
    defense: number;
    maxHp: number;
    critChance: number;
    agility: number;
    intellect: number;
  },
  heroHp: number,
  lifestealPct: number,
  regenPerTick: number,
  partyCompanions: CompanionCombatActor[] = []
): CombatTickResolution {
  const round = combat.round + 1;
  let hHp = heroHp;
  let eHp = combat.enemy_hp;
  let healedHp = 0;
  let fatigueRestored = 0;

  const existingHeroMods = sumEffectModifiers(combat.hero_effects);
  const existingEnemyMods = sumEffectModifiers(combat.enemy_effects);

  // Decrement old effects at end of tick; keep newly applied effects at full duration
  let nextHeroEffects = tickDownEffects(combat.hero_effects);
  let nextEnemyEffects = tickDownEffects(combat.enemy_effects);

  const notes: string[] = [];
  let triggeredPositive = false;
  let triggeredNegative = false;

  // 1. Periodic regeneration & DoTs at start of round
  const periodicHeal = regenPerTick + existingHeroMods.hotHeal;
  if (periodicHeal > 0 && hHp < heroStats.maxHp) {
    const before = hHp;
    hHp = Math.min(heroStats.maxHp, hHp + periodicHeal);
    const gained = hHp - before;
    if (gained > 0) {
      healedHp += gained;
      notes.push(`реген +${gained} HP`);
    }
  }

  if (existingHeroMods.dotDamage > 0) {
    const dotTaken = Math.min(Math.max(1, hHp - 1), existingHeroMods.dotDamage);
    if (dotTaken > 0) {
      hHp -= dotTaken;
      notes.push(`периодический урон по герою −${dotTaken} HP`);
    }
  }

  let enemyDotDealt = 0;
  if (existingEnemyMods.dotDamage > 0) {
    enemyDotDealt = existingEnemyMods.dotDamage;
    eHp = Math.max(round === 1 ? 1 : 0, eHp - enemyDotDealt);
    notes.push(`эффекты нанесли врагу ${enemyDotDealt} урона`);
  }

  // 2. Hero attack calculation with buffs/debuffs & luck variance
  const heroDmgMult = clampNumber(1 + existingHeroMods.damagePct / 100, 0.45, 2.0);
  const heroDefMult = clampNumber(1 + existingHeroMods.defensePct / 100, 0.45, 2.0);
  const effectiveCrit = clampNumber(heroStats.critChance + existingHeroMods.critFlat, 2, 85);
  const enemyDmgMult = clampNumber(1 + existingEnemyMods.damagePct / 100, 0.45, 2.0);
  const enemyDefMult = clampNumber(1 + existingEnemyMods.defensePct / 100, 0.45, 2.0);

  const heroLuckRoll = randomIntInclusive(84, 118) / 100;
  const glancingChance = clampNumber(
    12 - Math.floor((heroStats.agility + heroStats.intellect) / 6),
    5,
    12
  );
  const strikeRoll = randomIntInclusive(1, 100);
  const isGlancing = round < IDLE_RPG_MAX_BATTLE_TICKS && strikeRoll <= glancingChance;
  const isHeroCrit = !isGlancing && randomIntInclusive(1, 100) <= effectiveCrit;

  const baseHeroRaw = Math.max(
    3,
    heroStats.damage * heroDmgMult - enemy.defense * enemyDefMult * 0.5
  );
  let heroDealt = Math.max(2, Math.round(baseHeroRaw * heroLuckRoll));
  let heroActionDesc: string;

  if (isHeroCrit) {
    heroDealt = Math.max(4, Math.round(heroDealt * 1.65));
    const effectRoll = randomIntInclusive(1, 100);
    if (effectRoll <= 45) {
      nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
        id: 'battle_momentum',
        name: 'Боевой кураж',
        type: 'buff',
        target: 'hero',
        description: '+25% урон, +10% крит',
        remaining_ticks: 2,
        damage_pct: 25,
        crit_flat: 10,
      });
      triggeredPositive = true;
      heroActionDesc = `${heroName} нанёс ${heroDealt} урона (КРИТ! +бафф «Боевой кураж»)`;
    } else if (effectRoll <= 75) {
      const bleedDmg = Math.max(4, Math.round(combat.enemy_max_hp * 0.09));
      nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
        id: 'enemy_bleed',
        name: 'Кровотечение',
        type: 'debuff',
        target: 'enemy',
        description: `−${bleedDmg} HP/тик`,
        remaining_ticks: 2,
        dot_damage: bleedDmg,
      });
      triggeredPositive = true;
      heroActionDesc = `${heroName} нанёс ${heroDealt} урона (КРИТ! на врага: «Кровотечение»)`;
    } else {
      nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
        id: 'armor_sunder',
        name: 'Пробитая броня',
        type: 'debuff',
        target: 'enemy',
        description: '−30% защиты врага',
        remaining_ticks: 2,
        defense_pct: -30,
      });
      triggeredPositive = true;
      heroActionDesc = `${heroName} нанёс ${heroDealt} урона (КРИТ! на врага: «Пробитая броня»)`;
    }
  } else if (isGlancing) {
    heroDealt = Math.max(2, Math.round(heroDealt * 0.45));
    if (randomIntInclusive(1, 100) <= 58) {
      nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
        id: 'off_balance',
        name: 'Потеря ритма',
        type: 'debuff',
        target: 'hero',
        description: '−18% урона',
        remaining_ticks: 2,
        damage_pct: -18,
      });
      triggeredNegative = true;
      heroActionDesc = `${heroName} ударил вскользь: ${heroDealt} урона (неудача → дебафф «Потеря ритма»)`;
    } else {
      nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
        id: 'enemy_frenzy',
        name: 'Хищный азарт',
        type: 'buff',
        target: 'enemy',
        description: '+22% урона врага',
        remaining_ticks: 2,
        damage_pct: 22,
      });
      triggeredNegative = true;
      heroActionDesc = `${heroName} ударил вскользь: ${heroDealt} урона (враг получил бафф «Хищный азарт»)`;
    }
  } else {
    // Normal hit: lucky high roll can stagger or burn the enemy
    if (heroLuckRoll >= 1.1 && randomIntInclusive(1, 100) <= 45) {
      if (heroClassId === 'mage' || heroClassId === 'necromancer' || heroClassId === 'paladin') {
        const burnDmg = Math.max(4, Math.round(combat.enemy_max_hp * 0.08));
        nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
          id: 'arcane_burn',
          name: 'Рунический ожог',
          type: 'debuff',
          target: 'enemy',
          description: `−${burnDmg} HP/тик, −15% защ`,
          remaining_ticks: 2,
          dot_damage: burnDmg,
          defense_pct: -15,
        });
        triggeredPositive = true;
        heroActionDesc = `${heroName} нанёс ${heroDealt} урона (на врага: «Рунический ожог»)`;
      } else {
        nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
          id: 'enemy_stagger',
          name: 'Ошеломление',
          type: 'debuff',
          target: 'enemy',
          description: '−25% урона врага',
          remaining_ticks: 2,
          damage_pct: -25,
        });
        triggeredPositive = true;
        heroActionDesc = `${heroName} нанёс ${heroDealt} урона (на врага: «Ошеломление»)`;
      }
    } else {
      heroActionDesc = `${heroName} нанёс ${heroDealt} урона`;
    }
  }

  // Decisive 8th-tick clash surge to guarantee every battle finishes within 2–8 ticks
  let decisiveEnd = false;
  if (round >= IDLE_RPG_MAX_BATTLE_TICKS) {
    heroDealt = Math.round(heroDealt * 1.45);
    decisiveEnd = true;
  }

  eHp -= heroDealt;

  // 2b. Active party companions strike or support alongside the hero
  const companionActions: RpgCompanionCombatActionDTO[] = [];
  for (const comp of partyCompanions) {
    if (comp.hp <= 0) continue;
    const isHealerClass = comp.class_id === 'paladin' || comp.class_id === 'mage';
    if (isHealerClass && hHp < heroStats.maxHp * 0.78 && randomIntInclusive(1, 100) <= 40) {
      const healAmt = Math.max(5, Math.round(heroStats.maxHp * 0.1 + comp.intellect * 0.45));
      const before = hHp;
      hHp = Math.min(heroStats.maxHp, hHp + healAmt);
      const gained = hHp - before;
      if (gained > 0) {
        healedHp += gained;
        triggeredPositive = true;
        companionActions.push({ npc_id: comp.npc_id, name: comp.name, kind: 'heal', amount: gained });
        notes.push(`${comp.name} +${gained} HP`);
        continue;
      }
    }
    if (eHp > 0) {
      const compLuck = randomIntInclusive(85, 115) / 100;
      const baseCompDmg = Math.max(
        2,
        (comp.damage - enemy.defense * enemyDefMult * 0.42) * 0.58
      );
      const compCrit = randomIntInclusive(1, 100) <= clampNumber(comp.critChance, 5, 50);
      const dealt = Math.max(2, Math.round(baseCompDmg * compLuck * (compCrit ? 1.5 : 1)));
      eHp -= dealt;
      companionActions.push({
        npc_id: comp.npc_id,
        name: comp.name,
        kind: compCrit ? 'crit' : 'attack',
        amount: dealt,
      });
      notes.push(`${comp.name}: ${dealt}${compCrit ? ' КРИТ' : ''}`);
    }
  }

  // Guarantee minimum 2 ticks per battle (enemy clings on at round 1)
  let clungOnFirstTick = false;
  if (round < IDLE_RPG_MIN_BATTLE_TICKS && eHp <= 0) {
    eHp = Math.max(1, Math.round(combat.enemy_max_hp * 0.14));
    clungOnFirstTick = true;
  }

  // If still alive on final 8th round and hero is ahead by HP%, hero lands the finisher
  if (decisiveEnd && eHp > 0) {
    const heroRatio = hHp / Math.max(1, heroStats.maxHp);
    const enemyRatio = eHp / Math.max(1, combat.enemy_max_hp);
    if (heroRatio >= enemyRatio * 0.85) {
      heroDealt += eHp;
      eHp = 0;
      heroActionDesc = `${heroName} нанёс решающий удар на ${heroDealt} урона`;
    }
  }

  if (lifestealPct > 0 && heroDealt > 0 && hHp < heroStats.maxHp) {
    const stolen = Math.max(1, Math.round((heroDealt * lifestealPct) / 100));
    const before = hHp;
    hHp = Math.min(heroStats.maxHp, hHp + stolen);
    const gained = hHp - before;
    if (gained > 0) {
      healedHp += gained;
      notes.push(`вампиризм +${gained} HP`);
    }
  }

  const nextCombatBase: RpgActiveCombatDTO = {
    ...combat,
    enemy_hp: Math.max(0, eHp),
    round,
    hero_effects: nextHeroEffects,
    enemy_effects: nextEnemyEffects,
    last_companion_actions: companionActions,
  };

  const prefix = `[Тик ${round} · ${enemy.name}]`;
  const notesSuffix = notes.length > 0 ? ` (${notes.join(', ')})` : '';

  if (eHp <= 0) {
    return {
      outcome: 'victory',
      nextHeroHp: Math.max(1, hHp),
      healedHp,
      fatigueRestored,
      combat: { ...nextCombatBase, enemy_hp: 0 },
      logKind: triggeredPositive ? 'buff' : 'combat',
      logText: `${prefix} ${heroActionDesc}${notesSuffix} — враг повержен!`,
    };
  }

  // 3. Enemy counterattack (only if enemy survived this tick)
  const dodgeChance = clampNumber(
    10 + Math.floor(heroStats.agility * 0.65 + heroStats.defense * 0.25),
    10,
    32
  );
  const enemyCritChance = enemy.isBoss ? 20 : 14;
  const enemyLuckRoll = randomIntInclusive(85, 116) / 100;
  const baseEnemyRaw = Math.max(
    2,
    (enemy.damage * enemyDmgMult - heroStats.defense * heroDefMult * 0.52) * 0.58
  );

  let enemyActionDesc: string;
  if (!decisiveEnd && randomIntInclusive(1, 100) <= dodgeChance) {
    // Successful evasion/parry -> 0 damage + Hero buff
    if (randomIntInclusive(1, 100) <= 55) {
      const hotAmt = Math.max(5, Math.round(heroStats.maxHp * 0.06));
      nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
        id: 'second_wind',
        name: 'Второе дыхание',
        type: 'buff',
        target: 'hero',
        description: `+25% защ, +${hotAmt} HP/тик, −4 уст.`,
        remaining_ticks: 2,
        defense_pct: 25,
        hot_heal: hotAmt,
      });
      fatigueRestored += 4;
      triggeredPositive = true;
      enemyActionDesc = `${heroName} уклонился (0 урона → бафф «Второе дыхание», −4 уст.)`;
    } else {
      nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
        id: 'counter_stance',
        name: 'Контратака',
        type: 'buff',
        target: 'hero',
        description: '+22% урон, +12% крит',
        remaining_ticks: 2,
        damage_pct: 22,
        crit_flat: 12,
      });
      triggeredPositive = true;
      enemyActionDesc = `${heroName} парировал удар (0 урона → бафф «Контратака»)`;
    }
  } else {
    const isEnemyCrit = decisiveEnd || randomIntInclusive(1, 100) <= enemyCritChance;
    let incoming = Math.max(2, Math.round(baseEnemyRaw * enemyLuckRoll));
    if (isEnemyCrit) {
      incoming = Math.max(3, Math.round(incoming * 1.45));
    }

    // If active living companions are present, they can intercept ~35% of enemy strikes
    const livingCompanions = partyCompanions.filter((c) => c.hp > 0);
    if (!decisiveEnd && livingCompanions.length > 0 && randomIntInclusive(1, 100) <= 35) {
      const targetComp = livingCompanions[randomIntInclusive(0, livingCompanions.length - 1)];
      const compIncoming = Math.max(
        2,
        Math.round(
          Math.max(2, (enemy.damage * enemyDmgMult - targetComp.defense * 0.48) * 0.55) *
            enemyLuckRoll *
            (isEnemyCrit ? 1.35 : 1)
        )
      );
      targetComp.hp = Math.max(0, targetComp.hp - compIncoming);
      enemyActionDesc =
        targetComp.hp <= 0
          ? `${enemy.name} выбил из строя спутника «${targetComp.name}» (−${compIncoming} HP)`
          : `${targetComp.name} прикрыл героя и принял ${compIncoming} урона`;
    } else {
      if (decisiveEnd) {
        // On tick 8 if hero lost the HP comparison, enemy finishes the standoff
        incoming = Math.max(incoming, hHp);
      }

      hHp = Math.max(0, hHp - incoming);

      if (isEnemyCrit && hHp > 0) {
        const debuffRoll = randomIntInclusive(1, 100);
        if (debuffRoll <= 40) {
          const bleedDmg = Math.max(3, Math.round(enemy.damage * 0.35));
          nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
            id: 'hero_bleed',
            name: 'Рассечение',
            type: 'debuff',
            target: 'hero',
            description: `−${bleedDmg} HP/тик`,
            remaining_ticks: 2,
            dot_damage: bleedDmg,
          });
          triggeredNegative = true;
          enemyActionDesc = `${enemy.name} ответил сильным ударом на ${incoming} урона (дебафф «Рассечение»)`;
        } else if (debuffRoll <= 75) {
          nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
            id: 'hero_daze',
            name: 'Оглушение',
            type: 'debuff',
            target: 'hero',
            description: '−22% защ, −10% крит',
            remaining_ticks: 2,
            defense_pct: -22,
            crit_flat: -10,
          });
          triggeredNegative = true;
          enemyActionDesc = `${enemy.name} ответил сильным ударом на ${incoming} урона (дебафф «Оглушение»)`;
        } else {
          nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
            id: 'hero_weakness',
            name: 'Слабость',
            type: 'debuff',
            target: 'hero',
            description: '−20% урона',
            remaining_ticks: 2,
            damage_pct: -20,
          });
          triggeredNegative = true;
          enemyActionDesc = `${enemy.name} ответил сильным ударом на ${incoming} урона (дебафф «Слабость»)`;
        }
      } else {
        enemyActionDesc = `${enemy.name} ответил на ${incoming} урона`;
      }
    }
  }

  const finalCombat: RpgActiveCombatDTO = {
    ...nextCombatBase,
    hero_effects: nextHeroEffects,
    enemy_effects: nextEnemyEffects,
  };

  const clungSuffix = clungOnFirstTick ? ', враг едва устоял' : '';
  const hpStatus = `HP врага: ${eHp}/${combat.enemy_max_hp}`;
  const logKind: 'combat' | 'buff' | 'debuff' =
    triggeredNegative && !triggeredPositive
      ? 'debuff'
      : triggeredPositive && !triggeredNegative
        ? 'buff'
        : 'combat';

  if (hHp <= 0) {
    return {
      outcome: 'defeat',
      nextHeroHp: 0,
      healedHp,
      fatigueRestored,
      combat: finalCombat,
      logKind: 'debuff',
      logText: `${prefix} ${heroActionDesc}; ${enemyActionDesc} — герой выбит из строя!`,
    };
  }

  return {
    outcome: 'ongoing',
    nextHeroHp: hHp,
    healedHp,
    fatigueRestored,
    combat: finalCombat,
    logKind,
    logText: `${prefix} ${heroActionDesc}${clungSuffix}; ${enemyActionDesc}${notesSuffix} · ${hpStatus}.`,
  };
}

/**
 * Processes server-authoritative idle ticks since `last_tick_at_ms`.
 * Must be invoked inside an IMMEDIATE transaction.
 */
export function settleIdleTicksInTx(
  db: AppDatabase,
  hero: HeroRow,
  nowMs: number,
  existingWorld?: EldoriaWorldRegistry
): { hero: HeroRow; report: IdleSummaryReportDTO | null } {
  const world = existingWorld ?? getEldoriaWorldRegistry(db);
  const settings = getIdleRpgFatigueSettings(db);
  const inventory = listRawInventory(db, hero.user_id, world);
  const equipped = getEquippedTemplates(inventory);
  const activeBackstoryId = getEffectiveBackstoryId(hero);
  const heldTalismanIds = parseTalismanIds(hero.held_talismans_json);
  const activeBuffs = parseActiveFatigueBuffs(hero.fatigue_buffs_json, nowMs);
  const buffBonus = activeBuffs.reduce((acc, b) => acc + b.max_fatigue_bonus, 0);

  let computed = computeHeroStats(
    hero.level,
    equipped,
    activeBackstoryId,
    heldTalismanIds,
    settings.base_fatigue,
    buffBonus
  );

  // 1. Handle active sleep completion or ongoing sleep first (real-time clock)
  if (typeof hero.sleep_ends_at_ms === 'number') {
    if (nowMs >= hero.sleep_ends_at_ms) {
      const wokenLogs = appendLog(
        parseLog(hero.log_json),
        'system',
        `Герой выспался в городе! Усталость полностью снята (0/${computed.stats.maxFatigue}), здоровье (${computed.stats.maxHp}/${computed.stats.maxHp} HP) восстановлено.`
      );
      const sleepCompanions = buildCompanionList(
        db,
        hero.user_id,
        hero.level,
        inventory,
        world,
        settings.base_fatigue
      );
      for (const comp of sleepCompanions) {
        db.prepare(
          `UPDATE idle_rpg_companions SET hp = ?, updated_at = datetime('now') WHERE user_id = ? AND npc_id = ?`
        ).run(comp.max_hp, hero.user_id, comp.npc_id);
      }
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET hp = ?, fatigue = 0, sleep_started_at_ms = NULL, sleep_ends_at_ms = NULL,
             sleep_start_fatigue = NULL, sleep_start_hp = NULL,
             fatigue_buffs_json = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = NULL,
             updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        computed.stats.maxHp,
        serializeFatigueBuffs(activeBuffs),
        nowMs,
        JSON.stringify(wokenLogs),
        hero.user_id
      );
      syncFatigueZeroQuestProgressInTx(db, hero.user_id, world, 0);
      const updatedHero = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(hero.user_id) as HeroRow;
      return {
        hero: updatedHero,
        report: {
          ticks_processed: 0,
          elapsed_seconds: 0,
          battles_won: 0,
          battles_lost: 0,
          xp_gained: 0,
          gold_gained: 0,
          items_found: [],
          healed_hp: Math.max(0, computed.stats.maxHp - (hero.sleep_start_hp ?? hero.hp)),
          retreated_to_town: false,
          woke_up_from_sleep: true,
        },
      };
    }

    // Still sleeping: freeze combat/idle ticks and keep timestamp fresh
    if (nowMs - hero.last_tick_at_ms >= IDLE_RPG_TICK_INTERVAL_MS) {
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET last_tick_at_ms = ?, fatigue_buffs_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(nowMs, serializeFatigueBuffs(activeBuffs), hero.user_id);
      const updatedHero = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(hero.user_id) as HeroRow;
      return { hero: updatedHero, report: null };
    }
    return { hero, report: null };
  }

  // Ensure legacy heroes without a fatigue value get initialized cleanly to 0 (rested)
  let fatigue =
    hero.fatigue === null || hero.fatigue === undefined
      ? 0
      : Math.max(0, Math.round(hero.fatigue));

  const elapsedMs = Math.max(0, nowMs - hero.last_tick_at_ms);
  const rawTicks = Math.floor(elapsedMs / IDLE_RPG_TICK_INTERVAL_MS);
  if (rawTicks <= 0) {
    if (hero.fatigue === null || hero.fatigue === undefined || hero.fatigue !== fatigue) {
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET fatigue = ?, fatigue_buffs_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(fatigue, serializeFatigueBuffs(activeBuffs), hero.user_id);
      const updatedHero = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(hero.user_id) as HeroRow;
      return { hero: updatedHero, report: null };
    }
    return { hero, report: null };
  }

  const ticksToRun = Math.min(rawTicks, IDLE_RPG_MAX_OFFLINE_TICKS);
  const location = world.getLocationById(hero.location_id);

  let level = hero.level;
  let xp = hero.xp;
  let hp = Math.min(hero.hp, computed.stats.maxHp);
  let gold = hero.gold;
  let battlesWonTotal = hero.battles_won;
  let locationId = location.id;
  let logs = parseLog(hero.log_json);
  let inBattleArena = location.type === 'hostile' && Boolean(hero.in_battle_arena);
  if (inBattleArena && location.raidRequiredCompletedQuestId) {
    const raidUnlocked = db
      .prepare(
        `SELECT 1 FROM idle_rpg_quests
         WHERE user_id = ? AND quest_id = ? AND status = 'completed'
         LIMIT 1`
      )
      .get(hero.user_id, location.raidRequiredCompletedQuestId);
    if (!raidUnlocked) {
      inBattleArena = false;
    }
  }
  let locationArenaId = hero.location_arena_id ?? null;
  let activeCombat = inBattleArena ? parseActiveCombat(hero.active_combat_json, world) : null;

  const partyDtos = buildCompanionList(
    db,
    hero.user_id,
    level,
    inventory,
    world,
    settings.base_fatigue
  );
  const partyActors: CompanionCombatActor[] = partyDtos.map((c) => ({
    npc_id: c.npc_id,
    name: c.name,
    class_id: c.class_id,
    hp: c.hp,
    max_hp: c.max_hp,
    damage: c.stats.damage,
    defense: c.stats.defense,
    critChance: c.stats.critChance,
    intellect: c.stats.intellect,
  }));

  const heroDisplayName = hero.character_name || computed.classInfo.name;

  let battlesWon = 0;
  let battlesLost = 0;
  let xpGained = 0;
  let goldGained = 0;
  let healedHp = 0;
  let retreatedToTown = false;
  let exhaustedInCombat = false;
  const itemsFound: EquipmentTemplate[] = [];
  let bagCount = inventory.length;

  const activeQuestsForLocation = db
    .prepare(
      `SELECT quest_id, kills_done FROM idle_rpg_quests
       WHERE user_id = ? AND status = 'active'`
    )
    .all(hero.user_id) as Array<{ quest_id: string; kills_done: number }>;

  const questKillIncrements = new Map<string, number>();

  const applyIdleFatigueRecovery = (idleTicks: number): number => {
    const idleFloor = Math.floor(
      (computed.stats.maxFatigue * Math.max(0, 100 - settings.idle_recovery_cap_pct)) / 100
    );
    if (
      idleTicks <= 0 ||
      settings.idle_recovery_per_tick <= 0 ||
      settings.idle_recovery_cap_pct <= 0 ||
      fatigue <= idleFloor
    ) {
      return 0;
    }
    const beforeFatigue = fatigue;
    fatigue = Math.max(idleFloor, fatigue - settings.idle_recovery_per_tick * idleTicks);
    return Math.max(0, beforeFatigue - fatigue);
  };

  if (location.type === 'peaceful') {
    inBattleArena = false;
    activeCombat = null;
    const fatigueRecoveredIdle = applyIdleFatigueRecovery(ticksToRun);
    if (fatigue < computed.stats.maxFatigue) {
      const goldPerTick = location.peacefulGoldPerTick ?? 4;
      const healPerTick = location.peacefulHealPerTick ?? 18;
      const totalGold = goldPerTick * ticksToRun;
      const beforeHp = hp;
      hp = Math.min(computed.stats.maxHp, hp + healPerTick * ticksToRun);
      healedHp = Math.max(0, hp - beforeHp);
      for (const comp of partyActors) {
        comp.hp = Math.min(comp.max_hp, comp.hp + healPerTick * ticksToRun);
      }
      gold += totalGold;
      goldGained = totalGold;
      if (ticksToRun >= 3) {
        logs = appendLog(
          logs,
          'travel',
          `Дозор в «${location.name}»: получено +${totalGold} з.${healedHp > 0 ? `, восстановлено +${healedHp} HP` : ''}${fatigueRecoveredIdle > 0 ? `, передышка −${fatigueRecoveredIdle} уст.` : ''}.`
        );
      }
    } else if (fatigueRecoveredIdle > 0 && ticksToRun >= 3) {
      logs = appendLog(
        logs,
        'buff',
        `Передышка в «${location.name}»: снято −${fatigueRecoveredIdle} уст. (нижний порог простоя ${Math.max(0, 100 - settings.idle_recovery_cap_pct)}%).`
      );
    }
  } else if (!inBattleArena) {
    // Standing on the general hostile location outside a battle arena: combat does NOT run automatically.
    activeCombat = null;
  } else {
    const enemies = location.enemyIds
      .map((id) => world.enemyMap[id])
      .filter((e): e is EnemyDefinition => Boolean(e));

    // Discard stale active combat if its enemy doesn't belong to this location
    if (activeCombat && !location.enemyIds.includes(activeCombat.enemy_id)) {
      activeCombat = null;
    }

    if (enemies.length === 0) {
      inBattleArena = false;
      activeCombat = null;
      applyIdleFatigueRecovery(ticksToRun);
    }

    // Keep detailed per-tick battle logs for live ticks and the last 16 ticks of offline bursts
    const detailedLogStartIndex = Math.max(0, ticksToRun - 16);

    for (let t = 0; t < ticksToRun; t++) {
      if (enemies.length === 0) break;

      if (!activeCombat) {
        if (fatigue >= computed.stats.maxFatigue) {
          exhaustedInCombat = true;
          const exhaustedNotice =
            'Шкала усталости заполнена — герой больше не может сражаться. Покиньте арену и отправляйтесь в мирный город для отдыха.';
          if (logs[0]?.text !== exhaustedNotice) {
            logs = appendLog(logs, 'debuff', exhaustedNotice);
          }
          break;
        }
        const nextEnemy = pickLocationEnemy(enemies);
        activeCombat = createCombatEncounter(nextEnemy);
        fatigue = addFatigue(fatigue, settings.battle_cost, computed.stats.maxFatigue);
      }

      const enemy = world.enemyMap[activeCombat.enemy_id];
      if (!enemy) {
        activeCombat = null;
        continue;
      }

      const tickResult = resolveCombatTick(
        activeCombat,
        enemy,
        heroDisplayName,
        computed.classInfo.id,
        computed.stats,
        hp,
        computed.classInfo.bonuses.lifestealPct ?? 0,
        computed.classInfo.bonuses.regenPerTick ?? 0,
        partyActors
      );

      healedHp += tickResult.healedHp;
      if (tickResult.fatigueRestored > 0) {
        fatigue = Math.max(0, fatigue - tickResult.fatigueRestored);
      }
      const shouldLogDetail = t >= detailedLogStartIndex;

      if (shouldLogDetail) {
        logs = appendLog(logs, tickResult.logKind, tickResult.logText);
      }

      if (tickResult.outcome === 'ongoing') {
        hp = tickResult.nextHeroHp;
        activeCombat = tickResult.combat;
      } else if (tickResult.outcome === 'victory') {
        const ticksTaken = tickResult.combat.round;
        battlesWon += 1;
        battlesWonTotal += 1;
        hp = tickResult.nextHeroHp;
        activeCombat = null;

        const g = randomIntInclusive(enemy.goldMin, enemy.goldMax);
        gold += g;
        goldGained += g;
        xp += enemy.xpReward;
        xpGained += enemy.xpReward;

        if (shouldLogDetail) {
          logs = appendLog(
            logs,
            'combat',
            `Победа над «${enemy.name}» за ${formatTickCountRu(ticksTaken)}! +${enemy.xpReward} XP, +${g} з.${
              settings.battle_cost > 0 ? ` (+${settings.battle_cost} уст. за бой)` : ''
            }`
          );
        }

        // Track quest kill objectives for this location or specific enemy
        for (const aq of activeQuestsForLocation) {
          const qDef = world.getQuestById(aq.quest_id);
          const matchesLoc =
            !qDef?.requiredBattleLocationId || qDef.requiredBattleLocationId === locationId;
          const matchesEnemy = !qDef?.requiredEnemyId || qDef.requiredEnemyId === enemy.id;
          if (
            qDef &&
            qDef.requiredKills &&
            matchesLoc &&
            matchesEnemy &&
            aq.kills_done + (questKillIncrements.get(aq.quest_id) ?? 0) < qDef.requiredKills
          ) {
            questKillIncrements.set(aq.quest_id, (questKillIncrements.get(aq.quest_id) ?? 0) + 1);
          }
        }

        // Level up check
        const lv = applyLevelUps(level, xp);
        if (lv.levelsGained > 0) {
          level = lv.level;
          xp = lv.xp;
          computed = computeHeroStats(
            level,
            equipped,
            activeBackstoryId,
            heldTalismanIds,
            settings.base_fatigue,
            buffBonus
          );
          hp = computed.stats.maxHp;
          for (const comp of partyActors) {
            comp.hp = comp.max_hp;
          }
          logs = appendLog(logs, 'level', `Уровень повышен! Теперь вы ${level}-го уровня.`);
        }

        // Loot roll
        if (
          enemy.lootPoolIds.length > 0 &&
          bagCount < IDLE_RPG_MAX_INVENTORY_SIZE &&
          randomIntInclusive(1, 1000) <= Math.round(enemy.dropChance * 1000)
        ) {
          const dropId = enemy.lootPoolIds[randomIntInclusive(0, enemy.lootPoolIds.length - 1)];
          const dropped = addRpgItemToInventory(db, hero.user_id, dropId, null);
          if (dropped) {
            bagCount += 1;
            itemsFound.push(dropped);
            logs = appendLog(logs, 'loot', `Добыча с «${enemy.name}»: ${dropped.name}!`);
          }
        }

        // Camp recovery between encounters so heroes and companions sustain multi-tick fights cleanly
        const postFightHeal = Math.max(6, Math.round(computed.stats.maxHp * 0.2));
        const beforePostHeal = hp;
        hp = Math.min(computed.stats.maxHp, hp + postFightHeal);
        healedHp += Math.max(0, hp - beforePostHeal);
        for (const comp of partyActors) {
          const compHeal = Math.max(6, Math.round(comp.max_hp * 0.25));
          comp.hp = comp.hp <= 0
            ? Math.max(10, Math.round(comp.max_hp * 0.3))
            : Math.min(comp.max_hp, comp.hp + compHeal);
        }
      } else {
        battlesLost += 1;
        retreatedToTown = true;
        inBattleArena = false;
        locationArenaId = null;
        activeCombat = null;
        locationId = 'oakshield_citadel';
        hp = Math.max(15, Math.round(computed.stats.maxHp * 0.55));
        for (const comp of partyActors) {
          comp.hp = Math.max(12, Math.round(comp.max_hp * 0.6));
        }
        logs = appendLog(
          logs,
          'debuff',
          `«${enemy.name}» оказался слишком силён — герой отступил в Крепость Дубовый Щит для передышки.`
        );
        break;
      }
    }

    if (ticksToRun >= 3 && battlesWon > 0) {
      logs = appendLog(
        logs,
        'combat',
        `Итоги похода в «${location.name}»: побед ${battlesWon}, +${xpGained} XP, +${goldGained} з.${
          itemsFound.length > 0 ? `, трофеев: ${itemsFound.length}` : ''
        }.`
      );
    }
  }

  for (const comp of partyActors) {
    db.prepare(
      `UPDATE idle_rpg_companions
       SET hp = ?, updated_at = datetime('now')
       WHERE user_id = ? AND npc_id = ?`
    ).run(Math.max(0, Math.min(comp.max_hp, Math.round(comp.hp))), hero.user_id, comp.npc_id);
  }

  for (const [questId, inc] of questKillIncrements.entries()) {
    db.prepare(
      `UPDATE idle_rpg_quests
       SET kills_done = kills_done + ?, updated_at = datetime('now')
       WHERE user_id = ? AND quest_id = ? AND status = 'active'`
    ).run(inc, hero.user_id, questId);
  }

  // Advance timestamp cleanly preserving partial tick remainder if live, or snapping to now if capped
  const nextLastTickMs =
    rawTicks > IDLE_RPG_MAX_OFFLINE_TICKS
      ? nowMs
      : hero.last_tick_at_ms + ticksToRun * IDLE_RPG_TICK_INTERVAL_MS;

  db.prepare(
    `UPDATE idle_rpg_heroes
     SET level = ?, xp = ?, hp = ?, fatigue = ?, fatigue_buffs_json = ?, gold = ?, location_id = ?,
         battles_won = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = ?,
         in_battle_arena = ?, location_arena_id = ?,
         updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    level,
    xp,
    hp,
    fatigue,
    serializeFatigueBuffs(activeBuffs),
    gold,
    locationId,
    battlesWonTotal,
    nextLastTickMs,
    JSON.stringify(logs),
    activeCombat ? JSON.stringify(activeCombat) : null,
    inBattleArena ? 1 : 0,
    locationArenaId,
    hero.user_id
  );

  if (fatigue <= 0) {
    syncFatigueZeroQuestProgressInTx(db, hero.user_id, world, fatigue);
  }

  const updatedHero = db
    .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
    .get(hero.user_id) as HeroRow;

  const report: IdleSummaryReportDTO = {
    ticks_processed: ticksToRun,
    elapsed_seconds: Math.round(elapsedMs / 1000),
    battles_won: battlesWon,
    battles_lost: battlesLost,
    xp_gained: xpGained,
    gold_gained: goldGained,
    items_found: itemsFound,
    healed_hp: healedHp,
    retreated_to_town: retreatedToTown,
    exhausted_in_combat: exhaustedInCombat,
  };

  return { hero: updatedHero, report };
}
