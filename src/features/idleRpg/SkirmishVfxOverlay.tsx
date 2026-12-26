import React, { useEffect, useRef } from 'react';
import type { RpgConsumableTemplate } from '../../types/idleRpg';
import type { SkirmishFloatingPopup, SkirmishUnit } from '../../idleRpg/skirmishEngine';
import {
  SKIRMISH_SKIP_DEFENSE_SKILL_ID,
  type SkirmishSkillDefinition,
} from '../../idleRpg/skirmishSkills';

export interface SkirmishVfxPoint {
  /** Horizontal percentage across the battlefield (0..100). */
  x: number;
  /** Vertical percentage across the battlefield (0..100). */
  y: number;
}

export type SkirmishVfxKind =
  | 'steel_slash'
  | 'heavy_cleave'
  | 'pierce_thrust'
  | 'sweeping_wave'
  | 'dagger_flurry'
  | 'arrow_volley'
  | 'fire_inferno'
  | 'thunder_bolt'
  | 'arcane_shard'
  | 'holy_smite'
  | 'feral_claws'
  | 'predator_bite'
  | 'ceramic_smash'
  | 'shield_guard'
  | 'parry_riposte'
  | 'wind_dodge'
  | 'aura_heal'
  | 'aura_stamina'
  | 'aura_cleanse'
  | 'aura_buff'
  | 'aura_debuff'
  | 'aura_rest'
  | 'victory_rays';

export type SkirmishVfxTone =
  | 'steel'
  | 'gold'
  | 'crimson'
  | 'fire'
  | 'storm'
  | 'arcane'
  | 'emerald'
  | 'frost'
  | 'earth';

export type SkirmishShakeLevel = 'none' | 'light' | 'medium' | 'heavy';

export interface SkirmishVfxCue {
  id: string;
  kind: SkirmishVfxKind;
  tone: SkirmishVfxTone;
  /** Origin point in battlefield percentages (attacker or self). */
  from: SkirmishVfxPoint;
  /** Primary impact point in battlefield percentages (target). */
  to: SkirmishVfxPoint;
  /** Optional secondary targets for AoE / sweeping attacks. */
  secondaryTargets?: SkirmishVfxPoint[];
  /** Visual strength multiplier (0.5 for fumbles, 1.0 normal, 1.35 heavy/crit). */
  intensity?: number;
  /** Delay before starting this cue inside the animation engine (ms). */
  delayMs?: number;
  /** Whether the target is a foreground player (larger scale) or distant enemy (smaller scale). */
  targetDepth?: 'near' | 'far';
}

interface TonePalette {
  core: string;
  mid: string;
  deep: string;
  glow: string;
  smoke: string;
  spark: string;
}

const TONE_PALETTES: Record<SkirmishVfxTone, TonePalette> = {
  steel: {
    core: '#F8FAFC',
    mid: '#CBD5E1',
    deep: '#475569',
    glow: 'rgba(203, 213, 225, 0.72)',
    smoke: 'rgba(148, 138, 124, 0.34)',
    spark: '#FDE68A',
  },
  gold: {
    core: '#FFFBEB',
    mid: '#E5BC6B',
    deep: '#92611A',
    glow: 'rgba(217, 169, 78, 0.8)',
    smoke: 'rgba(180, 145, 92, 0.28)',
    spark: '#FEF3C7',
  },
  crimson: {
    core: '#FFE4E6',
    mid: '#C83B4B',
    deep: '#5C1420',
    glow: 'rgba(185, 42, 58, 0.78)',
    smoke: 'rgba(92, 32, 38, 0.35)',
    spark: '#FCA5A5',
  },
  fire: {
    core: '#FEF9C3',
    mid: '#EA6A1F',
    deep: '#8C1D13',
    glow: 'rgba(234, 106, 31, 0.85)',
    smoke: 'rgba(42, 33, 28, 0.45)',
    spark: '#FDBA74',
  },
  storm: {
    core: '#F0F9FF',
    mid: '#7DD3FC',
    deep: '#1D4ED8',
    glow: 'rgba(125, 211, 252, 0.88)',
    smoke: 'rgba(51, 65, 85, 0.36)',
    spark: '#E0F2FE',
  },
  arcane: {
    core: '#F3E8FF',
    mid: '#9B6EE8',
    deep: '#3B1966',
    glow: 'rgba(139, 92, 246, 0.8)',
    smoke: 'rgba(46, 26, 71, 0.42)',
    spark: '#DDD6FE',
  },
  emerald: {
    core: '#ECFDF5',
    mid: '#4ADE80',
    deep: '#166534',
    glow: 'rgba(52, 211, 153, 0.78)',
    smoke: 'rgba(26, 74, 52, 0.3)',
    spark: '#BBF7D0',
  },
  frost: {
    core: '#F0FDFA',
    mid: '#5EEAD4',
    deep: '#0F766E',
    glow: 'rgba(94, 234, 212, 0.76)',
    smoke: 'rgba(148, 198, 206, 0.32)',
    spark: '#CCFBF1',
  },
  earth: {
    core: '#FEF3C7',
    mid: '#C29356',
    deep: '#5C4026',
    glow: 'rgba(194, 147, 86, 0.74)',
    smoke: 'rgba(122, 105, 86, 0.46)',
    spark: '#FDE68A',
  },
};

let vfxCueCounter = 1;
function nextCueId(prefix: string): string {
  vfxCueCounter += 1;
  return `${prefix}-${Date.now()}-${vfxCueCounter}`;
}

/**
 * Resolves a realistic Eldoria-themed VFX sequence for a player/companion attack action.
 */
export function resolvePlayerSkillVfxPlan(params: {
  attacker: SkirmishUnit;
  skill: SkirmishSkillDefinition;
  from: SkirmishVfxPoint;
  primaryTarget: SkirmishVfxPoint;
  secondaryTargets: SkirmishVfxPoint[];
  succeeded: boolean;
  popups: readonly SkirmishFloatingPopup[];
  primaryTargetUid: string;
}): { cues: SkirmishVfxCue[]; shake: SkirmishShakeLevel } {
  const { attacker, skill, from, primaryTarget, secondaryTargets, succeeded, popups } = params;
  const cues: SkirmishVfxCue[] = [];
  const intensity = succeeded ? (skill.vfxHint === 'heavy' ? 1.25 : 1.0) : 0.56;
  const tags = attacker.equippedItemTags;
  const itemIds = attacker.equippedItemIds;

  const hasFireWeapon =
    itemIds.includes('dragonfire_staff') || itemIds.includes('obsidian_sunblade');
  const isMage = attacker.classId === 'mage' || tags.includes('staff');
  const isNecro = attacker.classId === 'necromancer' || tags.includes('dark');
  const isRanger = attacker.classId === 'ranger' || tags.includes('bow');
  const isRogue = attacker.classId === 'rogue' || tags.includes('dagger');
  const isPaladin = attacker.classId === 'paladin' || tags.includes('holy');
  const isBarbarian = attacker.classId === 'barbarian' || tags.includes('axe');

  let kind: SkirmishVfxKind = 'steel_slash';
  let tone: SkirmishVfxTone = 'steel';
  let shake: SkirmishShakeLevel = succeeded ? 'light' : 'none';

  if (skill.vfxHint === 'sweep') {
    kind = 'sweeping_wave';
    tone = hasFireWeapon
      ? 'fire'
      : isPaladin
        ? 'gold'
        : isNecro
          ? 'arcane'
          : isMage
            ? 'storm'
            : isBarbarian
              ? 'crimson'
              : 'steel';
    shake = succeeded ? 'medium' : 'light';
  } else if (hasFireWeapon) {
    kind = skill.vfxHint === 'heavy' ? 'fire_inferno' : 'steel_slash';
    tone = 'fire';
    shake = succeeded ? 'medium' : 'light';
    if (skill.vfxHint !== 'heavy' && succeeded) {
      cues.push({
        id: nextCueId('p-fire-sub'),
        kind: 'fire_inferno',
        tone: 'fire',
        from,
        to: primaryTarget,
        intensity: 0.78,
        delayMs: 90,
        targetDepth: 'far',
      });
    }
  } else if (isMage) {
    kind = skill.vfxHint === 'heavy' ? 'fire_inferno' : 'thunder_bolt';
    tone = kind === 'fire_inferno' ? 'fire' : 'storm';
    shake = succeeded ? 'medium' : 'light';
  } else if (isNecro) {
    kind = 'arcane_shard';
    tone = 'arcane';
    shake = succeeded ? (skill.vfxHint === 'heavy' ? 'medium' : 'light') : 'none';
  } else if (isRanger) {
    kind = 'arrow_volley';
    tone = skill.vfxHint === 'heavy' ? 'gold' : 'emerald';
    shake = succeeded ? (skill.vfxHint === 'heavy' ? 'medium' : 'light') : 'none';
  } else if (isRogue) {
    kind = skill.vfxHint === 'pierce' ? 'pierce_thrust' : 'dagger_flurry';
    tone = skill.vfxHint === 'heavy' ? 'crimson' : 'steel';
    shake = succeeded ? 'light' : 'none';
  } else if (isPaladin) {
    kind = skill.vfxHint === 'heavy' ? 'holy_smite' : skill.vfxHint === 'pierce' ? 'pierce_thrust' : 'steel_slash';
    tone = 'gold';
    shake = succeeded ? (skill.vfxHint === 'heavy' ? 'heavy' : 'light') : 'none';
  } else if (isBarbarian || skill.vfxHint === 'heavy') {
    kind = 'heavy_cleave';
    tone = isBarbarian ? 'crimson' : 'steel';
    shake = succeeded ? 'heavy' : 'light';
  } else if (skill.vfxHint === 'pierce') {
    kind = 'pierce_thrust';
    tone = 'steel';
    shake = succeeded ? 'light' : 'none';
  } else {
    kind = 'steel_slash';
    tone = 'steel';
    shake = succeeded ? 'light' : 'none';
  }

  cues.unshift({
    id: nextCueId('p-atk'),
    kind,
    tone,
    from,
    to: primaryTarget,
    secondaryTargets: skill.vfxHint === 'sweep' ? secondaryTargets : undefined,
    intensity,
    targetDepth: 'far',
  });

  // If a debuff landed on the primary target, follow with dark miasma swirl
  const debuffLanded = popups.some((p) => p.tone === 'debuff');
  if (debuffLanded) {
    cues.push({
      id: nextCueId('p-debuff'),
      kind: 'aura_debuff',
      tone: 'arcane',
      from: primaryTarget,
      to: primaryTarget,
      intensity: 0.9,
      delayMs: 200,
      targetDepth: 'far',
    });
  }

  return { cues, shake };
}

/**
 * Resolves a realistic Eldoria-themed VFX sequence for an enemy attack + player defense response.
 */
export function resolveEnemyAttackVfxPlan(params: {
  attacker: SkirmishUnit;
  enemySkill: SkirmishSkillDefinition;
  defenseSkill: SkirmishSkillDefinition;
  from: SkirmishVfxPoint;
  defenderPos: SkirmishVfxPoint;
  splashTargets: SkirmishVfxPoint[];
  popups: readonly SkirmishFloatingPopup[];
  damageMitigated: number;
  counterDamageDealt: number;
  typingSucceeded: boolean;
}): { cues: SkirmishVfxCue[]; shake: SkirmishShakeLevel } {
  const {
    attacker,
    enemySkill,
    defenseSkill,
    from,
    defenderPos,
    splashTargets,
    popups,
    damageMitigated,
    counterDamageDealt,
    typingSucceeded,
  } = params;

  const cues: SkirmishVfxCue[] = [];
  const key = attacker.spriteKey.toLowerCase();
  const isSkippedDefense = defenseSkill.id === SKIRMISH_SKIP_DEFENSE_SKILL_ID;
  const dodged = popups.some((p) => p.tone === 'dodge');
  const healed = popups.some((p) => p.tone === 'heal');
  const debuffed = popups.some((p) => p.tone === 'debuff');

  // 1) Resolve enemy signature attack archetype
  let kind: SkirmishVfxKind = 'feral_claws';
  let tone: SkirmishVfxTone = 'crimson';
  let shake: SkirmishShakeLevel = dodged ? 'none' : 'medium';

  if (enemySkill.vfxHint === 'sweep' && splashTargets.length > 0) {
    kind = 'sweeping_wave';
    tone = key.includes('dragon') || key.includes('ember') || key.includes('elemental')
      ? 'fire'
      : key.includes('witch') || key.includes('golem')
        ? 'arcane'
        : 'crimson';
    shake = dodged ? 'light' : 'medium';
  } else if (key.includes('dragon')) {
    kind = enemySkill.vfxHint === 'heavy' ? 'fire_inferno' : 'predator_bite';
    tone = 'fire';
    shake = dodged ? 'light' : 'heavy';
  } else if (key.includes('elemental') || key.includes('ember')) {
    kind = key.includes('ember') && enemySkill.vfxHint !== 'heavy' ? 'steel_slash' : 'fire_inferno';
    tone = 'fire';
    shake = dodged ? 'light' : 'heavy';
  } else if (key.includes('witch')) {
    kind = 'arcane_shard';
    tone = 'arcane';
    shake = dodged ? 'none' : 'medium';
  } else if (key.includes('golem')) {
    kind = enemySkill.vfxHint === 'heavy' ? 'thunder_bolt' : 'ceramic_smash';
    tone = kind === 'thunder_bolt' ? 'storm' : 'earth';
    shake = dodged ? 'light' : 'heavy';
  } else if (key.includes('wolf')) {
    kind = enemySkill.vfxHint === 'heavy' ? 'predator_bite' : 'feral_claws';
    tone = 'crimson';
    shake = dodged ? 'none' : 'medium';
  } else if (key.includes('bandit_crossbow')) {
    kind = 'arrow_volley';
    tone = 'steel';
    shake = dodged ? 'none' : 'light';
  } else if (key.includes('bandit_cutthroat')) {
    kind = 'dagger_flurry';
    tone = 'crimson';
    shake = dodged ? 'none' : 'light';
  } else if (key.includes('bandit_brute')) {
    kind = 'heavy_cleave';
    tone = 'earth';
    shake = dodged ? 'light' : 'heavy';
  } else if (key.includes('gnome')) {
    kind = key.includes('gnome_elder') && enemySkill.vfxHint === 'heavy' ? 'holy_smite' : 'ceramic_smash';
    tone = key.includes('gnome_elder') ? 'gold' : 'earth';
    shake = dodged ? 'none' : 'medium';
  } else if (key.includes('skeleton')) {
    kind = enemySkill.vfxHint === 'heavy' ? 'heavy_cleave' : 'steel_slash';
    tone = 'steel';
    shake = dodged ? 'none' : 'medium';
  } else if (key.includes('ent')) {
    kind = enemySkill.vfxHint === 'heavy' ? 'ceramic_smash' : 'feral_claws';
    tone = 'earth';
    shake = dodged ? 'light' : 'medium';
  } else {
    kind = enemySkill.vfxHint === 'heavy' ? 'predator_bite' : 'feral_claws';
    tone = 'crimson';
    shake = dodged ? 'none' : 'medium';
  }

  cues.push({
    id: nextCueId('e-atk'),
    kind,
    tone,
    from,
    to: defenderPos,
    secondaryTargets: enemySkill.vfxHint === 'sweep' ? splashTargets : undefined,
    intensity: dodged ? 0.65 : isSkippedDefense ? 1.2 : 1.0,
    targetDepth: 'near',
  });

  // 2) Overlay player defensive reaction VFX
  if (dodged) {
    cues.push({
      id: nextCueId('p-dodge'),
      kind: 'wind_dodge',
      tone: 'frost',
      from: defenderPos,
      to: defenderPos,
      intensity: 1.05,
      delayMs: 35,
      targetDepth: 'near',
    });
  } else if (isSkippedDefense) {
    cues.push({
      id: nextCueId('p-skip-rest'),
      kind: 'aura_rest',
      tone: 'frost',
      from: defenderPos,
      to: defenderPos,
      intensity: 0.85,
      delayMs: 140,
      targetDepth: 'near',
    });
  } else if (counterDamageDealt > 0) {
    cues.push({
      id: nextCueId('p-parry'),
      kind: 'parry_riposte',
      tone: 'gold',
      from: defenderPos,
      to: from,
      intensity: typingSucceeded ? 1.15 : 0.72,
      delayMs: 55,
      targetDepth: 'near',
    });
    if (shake === 'medium') shake = 'light';
  } else if (damageMitigated > 0) {
    cues.push({
      id: nextCueId('p-guard'),
      kind: 'shield_guard',
      tone: typingSucceeded ? 'gold' : 'steel',
      from: defenderPos,
      to: defenderPos,
      intensity: typingSucceeded ? 1.05 : 0.65,
      delayMs: 30,
      targetDepth: 'near',
    });
    if (shake === 'heavy') shake = 'medium';
    else if (shake === 'medium') shake = 'light';
  }

  if (healed) {
    cues.push({
      id: nextCueId('p-stance-heal'),
      kind: 'aura_heal',
      tone: 'emerald',
      from: defenderPos,
      to: defenderPos,
      intensity: 0.85,
      delayMs: 210,
      targetDepth: 'near',
    });
  }

  if (debuffed) {
    cues.push({
      id: nextCueId('e-debuff'),
      kind: 'aura_debuff',
      tone: 'arcane',
      from: defenderPos,
      to: defenderPos,
      intensity: 0.9,
      delayMs: 180,
      targetDepth: 'near',
    });
  }

  return { cues, shake };
}

/**
 * Resolves layered realistic Eldoria VFX for skirmish consumables (heal, stamina, cleanse, buff).
 */
export function resolveConsumableVfxPlan(params: {
  consumable: RpgConsumableTemplate;
  targetPos: SkirmishVfxPoint;
  popups: readonly SkirmishFloatingPopup[];
}): SkirmishVfxCue[] {
  const { consumable, targetPos, popups } = params;
  const cues: SkirmishVfxCue[] = [];
  let delay = 0;

  const didHeal =
    popups.some((p) => p.tone === 'heal') || (consumable.restoreHp ?? 0) > 0;
  const didStamina =
    popups.some((p) => p.tone === 'rest') || (consumable.restoreFatigue ?? 0) > 0;
  const didCleanse =
    popups.some((p) => p.tone === 'cleanse') || Boolean(consumable.cleansesDebuffs);
  const didBuff =
    popups.some((p) => p.tone === 'buff') || Boolean(consumable.skirmishBuffId);

  if (didHeal) {
    cues.push({
      id: nextCueId('item-heal'),
      kind: 'aura_heal',
      tone: 'emerald',
      from: targetPos,
      to: targetPos,
      intensity: 1.05,
      delayMs: delay,
      targetDepth: 'near',
    });
    delay += 110;
  }
  if (didStamina) {
    cues.push({
      id: nextCueId('item-stam'),
      kind: 'aura_stamina',
      tone: 'frost',
      from: targetPos,
      to: targetPos,
      intensity: 1.0,
      delayMs: delay,
      targetDepth: 'near',
    });
    delay += 110;
  }
  if (didCleanse) {
    cues.push({
      id: nextCueId('item-cleanse'),
      kind: 'aura_cleanse',
      tone: 'frost',
      from: targetPos,
      to: targetPos,
      intensity: 1.1,
      delayMs: delay,
      targetDepth: 'near',
    });
    delay += 110;
  }
  if (didBuff) {
    cues.push({
      id: nextCueId('item-buff'),
      kind: 'aura_buff',
      tone: 'gold',
      from: targetPos,
      to: targetPos,
      intensity: 1.1,
      delayMs: delay,
      targetDepth: 'near',
    });
  }

  if (cues.length === 0) {
    cues.push({
      id: nextCueId('item-default'),
      kind: 'aura_heal',
      tone: 'emerald',
      from: targetPos,
      to: targetPos,
      intensity: 0.9,
      targetDepth: 'near',
    });
  }

  return cues;
}

// =============================================================================
// CANVAS 2D REALISTIC MEDIEVAL FANTASY VFX ENGINE
// =============================================================================

type ParticleKind = 'spark' | 'ember' | 'smoke' | 'shard' | 'mote' | 'ring_drop';

interface VfxParticle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  endSize: number;
  color: string;
  coreColor?: string;
  alpha: number;
  gravity: number;
  drag: number;
  rot: number;
  vRot: number;
  floorY?: number;
  bounce?: number;
}

interface LightningSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

interface ActiveEffect {
  cue: SkirmishVfxCue;
  startAt: number;
  durationMs: number;
  spawnedImpact: boolean;
  spawnedMid: boolean;
  spawnedThird: boolean;
  seed: number;
  boltSegments?: LightningSegment[];
  secondaryBoltSegments?: LightningSegment[];
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildFractalBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  displace: number,
  depth: number,
  width: number,
  rand: () => number,
  out: LightningSegment[],
  allowBranch: boolean
): void {
  if (depth === 0) {
    out.push({ x1, y1, x2, y2, width });
    return;
  }
  const mx = (x1 + x2) * 0.5 + (rand() - 0.5) * displace;
  const my = (y1 + y2) * 0.5 + (rand() - 0.5) * displace * 0.35;
  buildFractalBolt(x1, y1, mx, my, displace * 0.55, depth - 1, width, rand, out, allowBranch);
  buildFractalBolt(mx, my, x2, y2, displace * 0.55, depth - 1, width, rand, out, allowBranch);

  if (allowBranch && depth === 2 && rand() > 0.32) {
    const dir = rand() > 0.5 ? 1 : -1;
    const bx = mx + dir * (28 + rand() * 56);
    const by = my + 38 + rand() * 68;
    buildFractalBolt(mx, my, bx, by, displace * 0.36, 2, width * 0.45, rand, out, false);
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeOutQuart(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u * u;
}

function getDurationForKind(kind: SkirmishVfxKind): number {
  switch (kind) {
    case 'steel_slash':
      return 520;
    case 'heavy_cleave':
      return 680;
    case 'pierce_thrust':
      return 520;
    case 'sweeping_wave':
      return 680;
    case 'dagger_flurry':
      return 580;
    case 'arrow_volley':
      return 560;
    case 'fire_inferno':
      return 780;
    case 'thunder_bolt':
      return 620;
    case 'arcane_shard':
      return 700;
    case 'holy_smite':
      return 720;
    case 'feral_claws':
      return 560;
    case 'predator_bite':
      return 640;
    case 'ceramic_smash':
      return 640;
    case 'shield_guard':
      return 560;
    case 'parry_riposte':
      return 680;
    case 'wind_dodge':
      return 540;
    case 'aura_heal':
    case 'aura_stamina':
    case 'aura_cleanse':
    case 'aura_buff':
    case 'aura_debuff':
    case 'aura_rest':
      return 860;
    case 'victory_rays':
      return 1250;
  }
}

interface SkirmishVfxOverlayProps {
  cues: readonly SkirmishVfxCue[];
}

export const SkirmishVfxOverlay: React.FC<SkirmishVfxOverlayProps> = ({ cues }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const effectsRef = useRef<ActiveEffect[]>([]);
  const particlesRef = useRef<VfxParticle[]>([]);
  const seenCueIdsRef = useRef<Set<string>>(new Set());
  const rafRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const listener = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener?.('change', listener);
    return () => mq.removeEventListener?.('change', listener);
  }, []);

  // Sync canvas dimensions cleanly with ResizeObserver + DPR
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const resize = () => {
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
    };

    resize();
    let rafId = 0;
    const scheduleResize = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        resize();
      });
    };
    const ro = new ResizeObserver(scheduleResize);
    ro.observe(parent);
    window.addEventListener('resize', scheduleResize);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', scheduleResize);
    };
  }, []);

  // Enqueue new VFX cues and wake the 60fps canvas loop
  useEffect(() => {
    if (cues.length === 0) return;

    const now = performance.now();
    let addedAny = false;

    for (const cue of cues) {
      if (seenCueIdsRef.current.has(cue.id)) continue;
      seenCueIdsRef.current.add(cue.id);
      if (seenCueIdsRef.current.size > 240) {
        const oldest = seenCueIdsRef.current.values().next().value;
        if (oldest) seenCueIdsRef.current.delete(oldest);
      }

      effectsRef.current.push({
        cue,
        startAt: now + (cue.delayMs ?? 0),
        durationMs: getDurationForKind(cue.kind),
        spawnedImpact: false,
        spawnedMid: false,
        spawnedThird: false,
        seed: Math.floor(Math.random() * 1_000_000) + 17,
      });
      addedAny = true;
    }

    if (!addedAny || rafRef.current !== null) return;

    let lastTime = performance.now();

    const spawnSparks = (
      x: number,
      y: number,
      count: number,
      palette: TonePalette,
      scale: number,
      floorOffset = 46,
      speedMult = 1,
      dirAngle?: number,
      spread = Math.PI * 2
    ) => {
      const n = reducedMotionRef.current ? Math.max(4, Math.round(count * 0.35)) : count;
      for (let i = 0; i < n; i += 1) {
        const ang =
          dirAngle !== undefined
            ? dirAngle + (Math.random() - 0.5) * spread
            : Math.random() * Math.PI * 2;
        const speed = (120 + Math.random() * 290) * scale * speedMult;
        particlesRef.current.push({
          kind: 'spark',
          x: x + (Math.random() - 0.5) * 14 * scale,
          y: y + (Math.random() - 0.5) * 14 * scale,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - (40 + Math.random() * 70) * scale,
          age: 0,
          maxAge: 280 + Math.random() * 340,
          size: (1.5 + Math.random() * 2.2) * scale,
          endSize: 0.3,
          color: Math.random() > 0.38 ? palette.spark : palette.mid,
          coreColor: palette.core,
          alpha: 0.95,
          gravity: 540 * scale,
          drag: 0.94,
          rot: ang,
          vRot: 0,
          floorY: y + floorOffset * scale,
          bounce: 0.42,
        });
      }
    };

    const spawnSmokePuffs = (
      x: number,
      y: number,
      count: number,
      color: string,
      scale: number,
      spreadX = 36,
      riseSpeed = 38
    ) => {
      const n = reducedMotionRef.current ? Math.max(2, Math.round(count * 0.4)) : count;
      for (let i = 0; i < n; i += 1) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (24 + Math.random() * 68) * scale;
        particlesRef.current.push({
          kind: 'smoke',
          x: x + (Math.random() - 0.5) * spreadX * scale,
          y: y + (Math.random() - 0.5) * 18 * scale,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * 0.45 - (riseSpeed + Math.random() * 34) * scale,
          age: 0,
          maxAge: 420 + Math.random() * 440,
          size: (12 + Math.random() * 14) * scale,
          endSize: (34 + Math.random() * 24) * scale,
          color,
          alpha: 0.48,
          gravity: -18 * scale,
          drag: 0.93,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 1.4,
        });
      }
    };

    const spawnDebrisShards = (
      x: number,
      y: number,
      count: number,
      colors: readonly string[],
      scale: number,
      floorOffset = 48
    ) => {
      const n = reducedMotionRef.current ? Math.max(3, Math.round(count * 0.4)) : count;
      for (let i = 0; i < n; i += 1) {
        const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.15;
        const spd = (110 + Math.random() * 220) * scale;
        particlesRef.current.push({
          kind: 'shard',
          x: x + (Math.random() - 0.5) * 18 * scale,
          y: y + (Math.random() - 0.5) * 14 * scale,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 60 * scale,
          age: 0,
          maxAge: 420 + Math.random() * 380,
          size: (3 + Math.random() * 4.5) * scale,
          endSize: 2 * scale,
          color: colors[i % colors.length],
          alpha: 0.95,
          gravity: 680 * scale,
          drag: 0.97,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 14,
          floorY: y + floorOffset * scale,
          bounce: 0.36,
        });
      }
    };

    const spawnRisingMotes = (
      x: number,
      y: number,
      count: number,
      palette: TonePalette,
      scale: number,
      spreadX = 48,
      downward = false
    ) => {
      const n = reducedMotionRef.current ? Math.max(4, Math.round(count * 0.4)) : count;
      for (let i = 0; i < n; i += 1) {
        particlesRef.current.push({
          kind: 'mote',
          x: x + (Math.random() - 0.5) * spreadX * scale,
          y: y + (downward ? -45 - Math.random() * 30 : 28 + Math.random() * 26) * scale,
          vx: (Math.random() - 0.5) * 32 * scale,
          vy: (downward ? 45 + Math.random() * 55 : -(55 + Math.random() * 95)) * scale,
          age: Math.random() * 90,
          maxAge: 560 + Math.random() * 460,
          size: (2.2 + Math.random() * 3.4) * scale,
          endSize: 0.4,
          color: Math.random() > 0.4 ? palette.mid : palette.spark,
          coreColor: palette.core,
          alpha: 0.92,
          gravity: downward ? 25 * scale : -16 * scale,
          drag: 0.985,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 3,
        });
      }
    };

    const spawnFirePlume = (x: number, y: number, scale: number, intensity: number) => {
      const palette = TONE_PALETTES.fire;
      // Dark soot base smoke
      spawnSmokePuffs(x, y + 10 * scale, Math.round(9 * intensity), 'rgba(34, 24, 20, 0.5)', scale, 48, 52);
      // Billowing flame tongues (ember puffs)
      const n = reducedMotionRef.current ? 8 : Math.round(22 * intensity);
      for (let i = 0; i < n; i += 1) {
        const spread = (Math.random() - 0.5) * 56 * scale;
        particlesRef.current.push({
          kind: 'ember',
          x: x + spread,
          y: y + 18 * scale + (Math.random() - 0.5) * 20 * scale,
          vx: spread * 1.15 + (Math.random() - 0.5) * 45 * scale,
          vy: -(95 + Math.random() * 185) * scale * intensity,
          age: 0,
          maxAge: 340 + Math.random() * 320,
          size: (11 + Math.random() * 14) * scale * intensity,
          endSize: (2.5 + Math.random() * 3) * scale,
          color: Math.random() > 0.45 ? palette.mid : palette.deep,
          coreColor: palette.core,
          alpha: 0.9,
          gravity: -140 * scale,
          drag: 0.93,
          rot: 0,
          vRot: 0,
        });
      }
      // Rising incandescent coal sparks
      spawnSparks(x, y, Math.round(18 * intensity), palette, scale, 42, 0.95);
    };

    const drawCrescentSlash = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      radius: number,
      angle: number,
      progress: number,
      palette: TonePalette,
      thickness: number,
      flip = false
    ) => {
      const p = clamp01(progress);
      if (p <= 0 || p >= 1) return;
      const head = easeOutQuart(Math.min(1, p * 1.45));
      const tail = easeOutCubic(Math.max(0, (p - 0.14) / 0.86));
      if (head <= tail + 0.01) return;

      const fade = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
      const sweepSpan = Math.PI * 0.96;
      const startAng = -sweepSpan * 0.52 + tail * sweepSpan;
      const endAng = -sweepSpan * 0.52 + head * sweepSpan;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      if (flip) ctx.scale(1, -1);

      const steps = 18;
      const buildRibbon = (innerOff: number, outerOff: number) => {
        ctx.beginPath();
        for (let i = 0; i <= steps; i += 1) {
          const f = i / steps;
          const a = startAng + (endAng - startAng) * f;
          const taper = Math.sin(f * Math.PI);
          const rOut = radius + outerOff * (0.2 + 0.8 * taper);
          const px = Math.cos(a) * rOut;
          const py = Math.sin(a) * rOut * 0.62;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        for (let i = steps; i >= 0; i -= 1) {
          const f = i / steps;
          const a = startAng + (endAng - startAng) * f;
          const taper = Math.sin(f * Math.PI);
          const rIn = radius - innerOff * (0.15 + 0.85 * taper);
          const px = Math.cos(a) * rIn;
          const py = Math.sin(a) * rIn * 0.62;
          ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      // 1) Dark forged shadow wake (grounds the slash against both light & dark scenes)
      ctx.globalAlpha = fade * 0.55;
      ctx.fillStyle = palette.deep;
      buildRibbon(thickness * 0.95, thickness * 0.55);
      ctx.fill();

      // 2) Luminous metallic / elemental mid-arc
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowBlur = 16;
      ctx.shadowColor = palette.glow;
      ctx.globalAlpha = fade * 0.86;
      ctx.fillStyle = palette.mid;
      buildRibbon(thickness * 0.58, thickness * 0.42);
      ctx.fill();

      // 3) Razor-sharp white-hot forged blade core
      ctx.shadowBlur = 8;
      ctx.globalAlpha = fade * 0.96;
      ctx.fillStyle = palette.core;
      buildRibbon(thickness * 0.2, thickness * 0.16);
      ctx.fill();

      ctx.restore();
    };

    const drawPerspectiveRing = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      radiusX: number,
      strokeColor: string,
      glowColor: string,
      lineWidth: number,
      alpha: number,
      flattenY = 0.34,
      fillRadial = false
    ) => {
      if (alpha <= 0.01 || radiusX <= 1) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, flattenY);
      if (fillRadial) {
        const g = ctx.createRadialGradient(0, 0, radiusX * 0.15, 0, 0, radiusX);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.75, glowColor);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, radiusX, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.shadowBlur = 14;
      ctx.shadowColor = glowColor;
      ctx.beginPath();
      ctx.arc(0, 0, radiusX, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const renderFrame = (nowTs: number) => {
      const dtMs = Math.min(48, Math.max(4, nowTs - lastTime));
      const dt = dtMs / 1000;
      lastTime = nowTs;

      const canvas = canvasRef.current;
      if (!canvas) {
        rafRef.current = null;
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafRef.current = null;
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const toPx = (pt: SkirmishVfxPoint) => ({
        x: (pt.x / 100) * width,
        y: (pt.y / 100) * height,
      });

      // 1) Update & render active VFX cues
      const survivingEffects: ActiveEffect[] = [];

      for (const eff of effectsRef.current) {
        if (nowTs < eff.startAt) {
          survivingEffects.push(eff);
          continue;
        }
        const elapsed = nowTs - eff.startAt;
        const p = elapsed / eff.durationMs;
        if (p >= 1) continue;

        survivingEffects.push(eff);

        const { cue } = eff;
        const palette = TONE_PALETTES[cue.tone];
        const intensity = cue.intensity ?? 1;
        const depthScale = cue.targetDepth === 'near' ? 1.14 : 0.86;
        const scale = Math.min(1.25, Math.max(0.68, width / 960)) * depthScale;
        const fromPx = toPx(cue.from);
        const toPoint = toPx(cue.to);
        const floorY = toPoint.y + 44 * scale;

        switch (cue.kind) {
          case 'steel_slash': {
            if (!eff.spawnedImpact && p >= 0.14) {
              eff.spawnedImpact = true;
              spawnSparks(toPoint.x, toPoint.y, Math.round(16 * intensity), palette, scale, 42);
              spawnSmokePuffs(toPoint.x, toPoint.y + 12 * scale, 4, palette.smoke, scale * 0.85, 28, 22);
            }
            drawCrescentSlash(
              ctx,
              toPoint.x,
              toPoint.y,
              64 * scale * intensity,
              -0.48,
              p / 0.82,
              palette,
              19 * scale * intensity,
              false
            );
            // Crisp specular impact glint star
            if (p > 0.1 && p < 0.45) {
              const gp = (p - 0.1) / 0.35;
              const ga = Math.sin(gp * Math.PI);
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = ga * 0.9;
              ctx.translate(toPoint.x, toPoint.y);
              ctx.strokeStyle = palette.core;
              ctx.lineWidth = 2.4 * scale;
              const r = (18 + 26 * easeOutCubic(gp)) * scale;
              ctx.beginPath();
              ctx.moveTo(-r, -r * 0.55);
              ctx.lineTo(r, r * 0.55);
              ctx.moveTo(r * 0.55, -r);
              ctx.lineTo(-r * 0.55, r);
              ctx.stroke();
              ctx.restore();
            }
            break;
          }

          case 'heavy_cleave': {
            if (!eff.spawnedImpact && p >= 0.18) {
              eff.spawnedImpact = true;
              spawnSparks(toPoint.x, toPoint.y + 8 * scale, Math.round(26 * intensity), palette, scale, 46, 1.2);
              spawnSmokePuffs(toPoint.x, floorY, 9, 'rgba(130, 114, 94, 0.5)', scale * 1.1, 64, 34);
              spawnDebrisShards(
                toPoint.x,
                floorY - 8 * scale,
                12,
                ['#78716C', '#A8A29E', '#57534E', palette.spark],
                scale,
                22
              );
            }
            // Heavy overhead diagonal cleave
            drawCrescentSlash(
              ctx,
              toPoint.x,
              toPoint.y - 6 * scale,
              86 * scale * intensity,
              -0.95,
              p / 0.72,
              palette,
              30 * scale * intensity,
              false
            );
            // Perspective-flattened courtyard ground impact shockwave
            if (p >= 0.16 && p < 0.88) {
              const rp = (p - 0.16) / 0.72;
              drawPerspectiveRing(
                ctx,
                toPoint.x,
                floorY,
                (18 + 98 * easeOutQuart(rp)) * scale * intensity,
                palette.core,
                palette.glow,
                Math.max(1, (4.5 - rp * 3.5) * scale),
                (1 - rp) * 0.88,
                0.33,
                true
              );
            }
            // Radial impact flash
            if (p >= 0.14 && p < 0.42) {
              const fp = (p - 0.14) / 0.28;
              const fa = Math.sin(fp * Math.PI) * 0.62;
              const grad = ctx.createRadialGradient(
                toPoint.x,
                toPoint.y,
                2,
                toPoint.x,
                toPoint.y,
                92 * scale
              );
              grad.addColorStop(0, palette.core);
              grad.addColorStop(0.4, palette.glow);
              grad.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = fa;
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.arc(toPoint.x, toPoint.y, 92 * scale, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
            break;
          }

          case 'pierce_thrust': {
            const dx = toPoint.x - fromPx.x;
            const dy = toPoint.y - fromPx.y;
            const ang = Math.atan2(dy, dx);
            if (!eff.spawnedImpact && p >= 0.22) {
              eff.spawnedImpact = true;
              spawnSparks(
                toPoint.x,
                toPoint.y,
                Math.round(20 * intensity),
                palette,
                scale,
                42,
                1.25,
                ang,
                0.85
              );
              spawnSmokePuffs(toPoint.x, toPoint.y, 5, palette.smoke, scale * 0.85, 22, 18);
            }

            // Needle lance streak racing into target
            const travel = easeOutQuart(Math.min(1, p * 2.4));
            const fade = p < 0.35 ? 1 : 1 - (p - 0.35) / 0.65;
            const tipX = fromPx.x + dx * (0.45 + 0.62 * travel);
            const tipY = fromPx.y + dy * (0.45 + 0.62 * travel);
            const len = (115 + 45 * intensity) * scale;

            ctx.save();
            ctx.translate(tipX, tipY);
            ctx.rotate(ang);
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = fade * 0.92;
            const grad = ctx.createLinearGradient(-len, 0, 14 * scale, 0);
            grad.addColorStop(0, 'rgba(255,255,255,0)');
            grad.addColorStop(0.55, palette.mid);
            grad.addColorStop(1, palette.core);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(18 * scale, 0);
            ctx.lineTo(-len, -10 * scale * intensity);
            ctx.lineTo(-len * 0.72, 0);
            ctx.lineTo(-len, 10 * scale * intensity);
            ctx.closePath();
            ctx.fill();

            // Two air-compression sonic rings along thrust axis
            if (p >= 0.18 && p < 0.78) {
              const rp = (p - 0.18) / 0.6;
              for (const offset of [-18, -54]) {
                ctx.save();
                ctx.translate(offset * scale, 0);
                ctx.scale(0.32, 1);
                ctx.strokeStyle = palette.core;
                ctx.lineWidth = Math.max(1, (3 - rp * 2.2) * scale);
                ctx.globalAlpha = (1 - rp) * 0.8;
                ctx.beginPath();
                ctx.arc(0, 0, (12 + 34 * easeOutCubic(rp)) * scale, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
              }
            }
            ctx.restore();
            break;
          }

          case 'sweeping_wave': {
            const allTargets = [
              toPoint,
              ...(cue.secondaryTargets ?? []).map(toPx),
            ].sort((a, b) => a.x - b.x);
            const leftT = allTargets[0];
            const rightT = allTargets[allTargets.length - 1];
            const midX = (leftT.x + rightT.x) * 0.5;
            const midY = (leftT.y + rightT.y) * 0.5;
            const span = Math.max(130 * scale, rightT.x - leftT.x + 110 * scale);

            if (!eff.spawnedImpact && p >= 0.14) {
              eff.spawnedImpact = true;
              for (const t of allTargets) {
                spawnSparks(t.x, t.y, Math.round(12 * intensity), palette, scale, 38, 1.05, 0, 1.2);
                spawnSmokePuffs(t.x, t.y + 18 * scale, 4, palette.smoke, scale * 0.85, 34, 24);
              }
            }

            // Wide sweeping horizontal energy blade ribbon across the entire enemy line
            const sweepP = clamp01(p / 0.82);
            const fade = sweepP < 0.2 ? sweepP / 0.2 : 1 - (sweepP - 0.2) / 0.8;
            const headX = midX - span * 0.55 + span * 1.1 * easeOutQuart(Math.min(1, sweepP * 1.35));
            const tailX = midX - span * 0.55 + span * 1.1 * easeOutCubic(Math.max(0, (sweepP - 0.16) / 0.84));
            if (headX > tailX + 4) {
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.shadowBlur = 16;
              ctx.shadowColor = palette.glow;
              const grad = ctx.createLinearGradient(tailX, midY, headX, midY);
              grad.addColorStop(0, 'rgba(255,255,255,0)');
              grad.addColorStop(0.5, palette.mid);
              grad.addColorStop(1, palette.core);
              ctx.globalAlpha = fade * 0.92;
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.moveTo(tailX, midY + 4 * scale);
              ctx.quadraticCurveTo(
                (tailX + headX) * 0.5,
                midY - 26 * scale * intensity,
                headX,
                midY - 2 * scale
              );
              ctx.quadraticCurveTo(
                (tailX + headX) * 0.5,
                midY + 6 * scale,
                tailX,
                midY + 4 * scale
              );
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
            break;
          }

          case 'dagger_flurry': {
            if (!eff.spawnedImpact && p >= 0.08) {
              eff.spawnedImpact = true;
              spawnSparks(toPoint.x - 14 * scale, toPoint.y - 10 * scale, 9, palette, scale * 0.85, 42);
            }
            if (!eff.spawnedMid && p >= 0.28) {
              eff.spawnedMid = true;
              spawnSparks(toPoint.x + 12 * scale, toPoint.y + 4 * scale, 9, palette, scale * 0.85, 42);
            }
            if (!eff.spawnedThird && p >= 0.48) {
              eff.spawnedThird = true;
              spawnSparks(toPoint.x, toPoint.y + 12 * scale, 12, palette, scale * 0.9, 42);
            }
            drawCrescentSlash(ctx, toPoint.x - 10 * scale, toPoint.y - 14 * scale, 48 * scale, -0.32, p / 0.48, palette, 11 * scale, false);
            drawCrescentSlash(ctx, toPoint.x + 12 * scale, toPoint.y + 2 * scale, 52 * scale, 0.52, (p - 0.2) / 0.48, palette, 12 * scale, true);
            drawCrescentSlash(ctx, toPoint.x, toPoint.y + 10 * scale, 56 * scale, -0.1, (p - 0.4) / 0.52, palette, 13 * scale, false);
            break;
          }

          case 'arrow_volley': {
            const volleyOffsets = intensity >= 1.1 ? [-0.08, 0, 0.08] : [-0.05, 0.05];
            const flightEnd = 0.52;
            if (!eff.spawnedImpact && p >= flightEnd) {
              eff.spawnedImpact = true;
              spawnSparks(toPoint.x, toPoint.y, Math.round(14 * intensity), palette, scale, 40);
              spawnDebrisShards(toPoint.x, toPoint.y, 6, ['#854D0E', '#CBD5E1', palette.spark], scale * 0.8, 42);
            }

            volleyOffsets.forEach((off, idx) => {
              const ap = clamp01((p - idx * 0.08) / flightEnd);
              if (ap <= 0 || ap >= 1) return;
              const t = easeOutCubic(ap);
              const arcLift = Math.sin(t * Math.PI) * 58 * scale;
              const curX = fromPx.x + (toPoint.x - fromPx.x) * t + off * 90 * scale;
              const curY = fromPx.y + (toPoint.y - fromPx.y) * t - arcLift;
              const prevT = Math.max(0, t - 0.14);
              const prevLift = Math.sin(prevT * Math.PI) * 58 * scale;
              const prevX = fromPx.x + (toPoint.x - fromPx.x) * prevT + off * 90 * scale;
              const prevY = fromPx.y + (toPoint.y - fromPx.y) * prevT - prevLift;
              const ang = Math.atan2(curY - prevY, curX - prevX);
              const pScale = 1.15 - 0.35 * t;

              ctx.save();
              // Wind wake ribbon behind bolt
              const grad = ctx.createLinearGradient(prevX, prevY, curX, curY);
              grad.addColorStop(0, 'rgba(255,255,255,0)');
              grad.addColorStop(0.6, palette.glow);
              grad.addColorStop(1, palette.core);
              ctx.strokeStyle = grad;
              ctx.lineWidth = 3.2 * pScale;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(prevX, prevY);
              ctx.lineTo(curX, curY);
              ctx.stroke();

              // Realistic wooden shaft + steel arrowhead + fletching
              ctx.translate(curX, curY);
              ctx.rotate(ang);
              ctx.strokeStyle = '#5C3A21';
              ctx.lineWidth = 2.4 * pScale;
              ctx.beginPath();
              ctx.moveTo(-24 * pScale, 0);
              ctx.lineTo(6 * pScale, 0);
              ctx.stroke();

              // Steel tip
              ctx.fillStyle = '#F8FAFC';
              ctx.beginPath();
              ctx.moveTo(12 * pScale, 0);
              ctx.lineTo(2 * pScale, -4 * pScale);
              ctx.lineTo(4 * pScale, 0);
              ctx.lineTo(2 * pScale, 4 * pScale);
              ctx.closePath();
              ctx.fill();

              // Feather fletching
              ctx.fillStyle = palette.mid;
              ctx.beginPath();
              ctx.moveTo(-24 * pScale, 0);
              ctx.lineTo(-17 * pScale, -4.5 * pScale);
              ctx.lineTo(-14 * pScale, 0);
              ctx.lineTo(-17 * pScale, 4.5 * pScale);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            });
            break;
          }

          case 'fire_inferno': {
            const flightEnd = 0.28;
            if (p < flightEnd) {
              const t = easeOutCubic(p / flightEnd);
              const bx = fromPx.x + (toPoint.x - fromPx.x) * t;
              const by = fromPx.y + (toPoint.y - fromPx.y) * t - Math.sin(t * Math.PI) * 34 * scale;
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              const g = ctx.createRadialGradient(bx, by, 2, bx, by, 28 * scale);
              g.addColorStop(0, '#FEF9C3');
              g.addColorStop(0.45, '#F97316');
              g.addColorStop(1, 'rgba(185, 28, 28, 0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(bx, by, 28 * scale, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            } else {
              if (!eff.spawnedImpact) {
                eff.spawnedImpact = true;
                spawnFirePlume(toPoint.x, toPoint.y, scale, intensity);
              }
              const bp = (p - flightEnd) / (1 - flightEnd);
              const glowA = Math.sin(Math.min(1, bp * 1.4) * Math.PI) * 0.52;
              // Warm torchlight radial wash illuminating the courtyard floor
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              const g = ctx.createRadialGradient(
                toPoint.x,
                toPoint.y + 8 * scale,
                6,
                toPoint.x,
                toPoint.y + 8 * scale,
                140 * scale * intensity
              );
              g.addColorStop(0, `rgba(254, 240, 138, ${glowA})`);
              g.addColorStop(0.4, `rgba(234, 88, 12, ${glowA * 0.72})`);
              g.addColorStop(1, 'rgba(127, 29, 29, 0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(toPoint.x, toPoint.y + 8 * scale, 140 * scale * intensity, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();

              drawPerspectiveRing(
                ctx,
                toPoint.x,
                floorY,
                (16 + 88 * easeOutQuart(bp)) * scale * intensity,
                '#FDBA74',
                'rgba(234, 88, 12, 0.85)',
                Math.max(1, (3.6 - bp * 2.8) * scale),
                (1 - bp) * 0.78,
                0.34,
                true
              );
            }
            break;
          }

          case 'thunder_bolt': {
            if (!eff.boltSegments) {
              const rand = seededRand(eff.seed);
              const segs: LightningSegment[] = [];
              buildFractalBolt(
                toPoint.x + (rand() - 0.5) * 44,
                0,
                toPoint.x,
                floorY - 6 * scale,
                56 * scale,
                4,
                4.2 * scale,
                rand,
                segs,
                true
              );
              eff.boltSegments = segs;

              const segs2: LightningSegment[] = [];
              buildFractalBolt(
                toPoint.x + (rand() - 0.5) * 56,
                0,
                toPoint.x + (rand() - 0.5) * 14,
                floorY - 4 * scale,
                48 * scale,
                4,
                3.4 * scale,
                rand,
                segs2,
                true
              );
              eff.secondaryBoltSegments = segs2;
            }
            if (!eff.spawnedImpact) {
              eff.spawnedImpact = true;
              spawnSparks(toPoint.x, floorY - 10 * scale, Math.round(24 * intensity), palette, scale, 18, 1.3);
              spawnSmokePuffs(toPoint.x, floorY, 6, 'rgba(71, 85, 105, 0.42)', scale, 44, 28);
            }

            // Atmospheric storm flash (restrained, cinematic, respects reduced motion)
            if (p < 0.24 && !reducedMotionRef.current) {
              const fa = (1 - p / 0.24) * 0.26;
              ctx.save();
              ctx.fillStyle = `rgba(224, 242, 254, ${fa})`;
              ctx.fillRect(0, 0, width, height);
              ctx.restore();
            }

            // Flickering fractal lightning bolt
            if (p < 0.68) {
              const activeSegs = p > 0.22 && p < 0.42 && eff.secondaryBoltSegments
                ? eff.secondaryBoltSegments
                : eff.boltSegments;
              const flicker = p < 0.14 ? 1 : p < 0.24 ? 0.35 : p < 0.42 ? 0.92 : (1 - (p - 0.42) / 0.26) * 0.75;
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              // Outer electric corona
              ctx.strokeStyle = palette.mid;
              ctx.shadowBlur = 22;
              ctx.shadowColor = palette.glow;
              ctx.globalAlpha = flicker * 0.85;
              for (const s of activeSegs) {
                ctx.lineWidth = s.width * 2.4;
                ctx.beginPath();
                ctx.moveTo(s.x1, s.y1);
                ctx.lineTo(s.x2, s.y2);
                ctx.stroke();
              }
              // Incandescent white plasma core
              ctx.strokeStyle = '#FFFFFF';
              ctx.shadowBlur = 8;
              ctx.globalAlpha = flicker;
              for (const s of activeSegs) {
                ctx.lineWidth = s.width * 0.85;
                ctx.beginPath();
                ctx.moveTo(s.x1, s.y1);
                ctx.lineTo(s.x2, s.y2);
                ctx.stroke();
              }
              ctx.restore();
            }

            drawPerspectiveRing(
              ctx,
              toPoint.x,
              floorY,
              (14 + 92 * easeOutQuart(p)) * scale * intensity,
              '#E0F2FE',
              palette.glow,
              Math.max(1, (3.6 - p * 2.8) * scale),
              (1 - p) * 0.9,
              0.34,
              true
            );
            break;
          }

          case 'arcane_shard': {
            const flightEnd = 0.34;
            if (p < flightEnd) {
              const t = easeOutCubic(p / flightEnd);
              for (let k = -1; k <= 1; k += 2) {
                const wave = Math.sin(t * Math.PI * 2.4) * 20 * scale * k;
                const sx = fromPx.x + (toPoint.x - fromPx.x) * t + wave;
                const sy = fromPx.y + (toPoint.y - fromPx.y) * t + wave * 0.35;
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, 16 * scale);
                g.addColorStop(0, palette.core);
                g.addColorStop(0.5, palette.mid);
                g.addColorStop(1, 'rgba(59,25,102,0)');
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(sx, sy, 16 * scale, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
              }
            } else {
              if (!eff.spawnedImpact) {
                eff.spawnedImpact = true;
                spawnDebrisShards(toPoint.x, toPoint.y, 12, [palette.core, palette.mid, '#581C87'], scale, 44);
                spawnSmokePuffs(toPoint.x, toPoint.y, 7, palette.smoke, scale, 42, 34);
                spawnRisingMotes(toPoint.x, toPoint.y, 12, palette, scale, 44, false);
              }
              const bp = (p - flightEnd) / (1 - flightEnd);
              // Rotating arcane rune ring shattering outward
              ctx.save();
              ctx.translate(toPoint.x, toPoint.y);
              ctx.rotate(bp * 2.2);
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = (1 - bp) * 0.85;
              ctx.strokeStyle = palette.mid;
              ctx.lineWidth = 2.2 * scale;
              ctx.shadowBlur = 14;
              ctx.shadowColor = palette.glow;
              const rad = (24 + 54 * easeOutCubic(bp)) * scale;
              ctx.beginPath();
              for (let i = 0; i < 6; i += 1) {
                const a = (i / 6) * Math.PI * 2;
                const rx = Math.cos(a) * rad;
                const ry = Math.sin(a) * rad;
                if (i === 0) ctx.moveTo(rx, ry);
                else ctx.lineTo(rx, ry);
              }
              ctx.closePath();
              ctx.stroke();
              ctx.restore();
            }
            break;
          }

          case 'holy_smite': {
            if (!eff.spawnedImpact && p >= 0.16) {
              eff.spawnedImpact = true;
              spawnSparks(toPoint.x, toPoint.y, 20, palette, scale, 44);
              spawnRisingMotes(toPoint.x, floorY - 12 * scale, 16, palette, scale, 56, false);
            }
            // Descending warm cathedral light shaft
            const beamA = p < 0.25 ? (p / 0.25) * 0.65 : (1 - (p - 0.25) / 0.75) * 0.65;
            const beamW = (44 + 28 * easeOutCubic(p)) * scale * intensity;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const grad = ctx.createLinearGradient(toPoint.x, 0, toPoint.x, floorY);
            grad.addColorStop(0, `rgba(255, 251, 235, 0)`);
            grad.addColorStop(0.45, `rgba(253, 230, 138, ${beamA * 0.55})`);
            grad.addColorStop(1, `rgba(255, 251, 235, ${beamA})`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(toPoint.x - beamW * 0.45, 0);
            ctx.lineTo(toPoint.x + beamW * 0.45, 0);
            ctx.lineTo(toPoint.x + beamW, floorY);
            ctx.lineTo(toPoint.x - beamW, floorY);
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            drawCrescentSlash(ctx, toPoint.x, toPoint.y, 68 * scale, -0.78, p / 0.74, palette, 20 * scale, false);
            drawPerspectiveRing(
              ctx,
              toPoint.x,
              floorY,
              (16 + 78 * easeOutQuart(p)) * scale,
              palette.core,
              palette.glow,
              Math.max(1, (3.2 - p * 2.4) * scale),
              (1 - p) * 0.85,
              0.34,
              true
            );
            break;
          }

          case 'feral_claws': {
            if (!eff.spawnedImpact && p >= 0.14) {
              eff.spawnedImpact = true;
              spawnSparks(toPoint.x, toPoint.y, Math.round(14 * intensity), palette, scale, 42);
              spawnSmokePuffs(toPoint.x, toPoint.y, 5, palette.smoke, scale * 0.85, 34, 18);
            }
            const claws = [-22, -7, 8, 22];
            claws.forEach((off, idx) => {
              const cp = clamp01((p - idx * 0.04) / 0.78);
              if (cp <= 0 || cp >= 1) return;
              const head = easeOutQuart(Math.min(1, cp * 1.65));
              const fade = cp < 0.25 ? cp / 0.25 : 1 - (cp - 0.25) / 0.75;
              const x0 = toPoint.x + (54 + off * 0.55) * scale;
              const y0 = toPoint.y + (-46 + off * 0.85) * scale;
              const x1 = toPoint.x + (-54 + off * 0.55) * scale;
              const y1 = toPoint.y + (48 + off * 0.85) * scale;
              const cx = x0 + (x1 - x0) * head;
              const cy = y0 + (y1 - y0) * head;

              ctx.save();
              ctx.lineCap = 'round';
              ctx.globalAlpha = fade * 0.72;
              ctx.strokeStyle = palette.deep;
              ctx.lineWidth = (7.5 - idx * 0.4) * scale;
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(cx, cy);
              ctx.stroke();

              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = fade * 0.92;
              ctx.strokeStyle = palette.mid;
              ctx.shadowBlur = 10;
              ctx.shadowColor = palette.glow;
              ctx.lineWidth = 4 * scale;
              ctx.beginPath();
              ctx.moveTo(x0 + (x1 - x0) * 0.08, y0 + (y1 - y0) * 0.08);
              ctx.lineTo(cx, cy);
              ctx.stroke();

              ctx.strokeStyle = palette.core;
              ctx.lineWidth = 1.6 * scale;
              ctx.beginPath();
              ctx.moveTo(x0 + (x1 - x0) * 0.14, y0 + (y1 - y0) * 0.14);
              ctx.lineTo(cx, cy);
              ctx.stroke();
              ctx.restore();
            });
            break;
          }

          case 'predator_bite': {
            const snapAt = 0.34;
            if (!eff.spawnedImpact && p >= snapAt) {
              eff.spawnedImpact = true;
              spawnSparks(toPoint.x, toPoint.y, Math.round(18 * intensity), palette, scale, 42);
              spawnSmokePuffs(toPoint.x, toPoint.y, 6, palette.smoke, scale, 36, 22);
            }
            const closeT = p < snapAt ? easeOutQuart(p / snapAt) : 1;
            const fade = p < snapAt ? Math.min(1, p / 0.12) : 1 - (p - snapAt) / (1 - snapAt);
            const jawGap = (1 - closeT) * 56 * scale;
            const jawW = 74 * scale * intensity;
            const fangH = 34 * scale * intensity;

            const drawJaw = (isUpper: boolean) => {
              const dir = isUpper ? 1 : -1;
              const baseY = toPoint.y - dir * (jawGap + 12 * scale);
              ctx.save();
              ctx.globalAlpha = fade * 0.92;
              ctx.shadowBlur = 14;
              ctx.shadowColor = palette.glow;
              ctx.fillStyle = '#F5F0E6';
              ctx.strokeStyle = palette.deep;
              ctx.lineWidth = 2 * scale;
              ctx.beginPath();
              ctx.moveTo(toPoint.x - jawW, baseY);
              ctx.lineTo(toPoint.x - jawW * 0.62, baseY + dir * fangH);
              ctx.lineTo(toPoint.x - jawW * 0.34, baseY + dir * fangH * 0.25);
              ctx.lineTo(toPoint.x, baseY + dir * fangH * 0.85);
              ctx.lineTo(toPoint.x + jawW * 0.34, baseY + dir * fangH * 0.25);
              ctx.lineTo(toPoint.x + jawW * 0.62, baseY + dir * fangH);
              ctx.lineTo(toPoint.x + jawW, baseY);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            };

            drawJaw(true);
            drawJaw(false);

            // Subtle crimson crunch shockwave on jaw impact
            if (p >= snapAt) {
              const cp = (p - snapAt) / (1 - snapAt);
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = (1 - cp) * 0.75;
              ctx.strokeStyle = palette.mid;
              ctx.lineWidth = Math.max(1, (3.5 - cp * 2.8) * scale);
              ctx.beginPath();
              ctx.arc(toPoint.x, toPoint.y, (14 + 62 * easeOutQuart(cp)) * scale, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
            break;
          }

          case 'ceramic_smash': {
            if (!eff.spawnedImpact && p >= 0.14) {
              eff.spawnedImpact = true;
              spawnSmokePuffs(toPoint.x, floorY - 4 * scale, 10, 'rgba(138, 122, 102, 0.55)', scale, 54, 34);
              spawnDebrisShards(
                toPoint.x,
                toPoint.y + 6 * scale,
                16,
                ['#DC2626', '#2563EB', '#F5F5F4', '#D97706', '#78716C'],
                scale,
                40
              );
              spawnSparks(toPoint.x, toPoint.y, 14, TONE_PALETTES.gold, scale, 42);
            }
            // Blunt radial impact starburst + dust shockwave
            if (p < 0.45) {
              const fp = p / 0.45;
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = Math.sin(fp * Math.PI) * 0.72;
              const g = ctx.createRadialGradient(toPoint.x, toPoint.y, 2, toPoint.x, toPoint.y, 68 * scale);
              g.addColorStop(0, palette.core);
              g.addColorStop(0.5, palette.glow);
              g.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(toPoint.x, toPoint.y, 68 * scale, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
            drawPerspectiveRing(
              ctx,
              toPoint.x,
              floorY,
              (16 + 86 * easeOutQuart(p)) * scale * intensity,
              palette.mid,
              palette.glow,
              Math.max(1, (4 - p * 3) * scale),
              (1 - p) * 0.85,
              0.34,
              true
            );
            break;
          }

          case 'shield_guard': {
            if (!eff.spawnedImpact && p >= 0.1) {
              eff.spawnedImpact = true;
              // Ricochet sparks fanning upward/outward off the shield face
              spawnSparks(
                toPoint.x,
                toPoint.y - 8 * scale,
                Math.round(22 * intensity),
                palette,
                scale,
                48,
                1.15,
                -Math.PI * 0.5,
                Math.PI * 1.1
              );
            }
            const fade = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
            const r = (44 + 14 * easeOutCubic(p)) * scale * intensity;
            ctx.save();
            ctx.translate(toPoint.x, toPoint.y - 6 * scale);
            ctx.globalAlpha = fade * 0.88;
            ctx.shadowBlur = 16;
            ctx.shadowColor = palette.glow;
            // Forged medieval kite-shield / hex ward contour
            const drawHex = (rad: number) => {
              ctx.beginPath();
              for (let i = 0; i < 6; i += 1) {
                const a = -Math.PI * 0.5 + (i / 6) * Math.PI * 2;
                const px = Math.cos(a) * rad * 0.92;
                const py = Math.sin(a) * rad;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
            };
            const fillGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
            fillGrad.addColorStop(0, 'rgba(255, 251, 235, 0.34)');
            fillGrad.addColorStop(0.65, 'rgba(212, 168, 83, 0.14)');
            fillGrad.addColorStop(1, 'rgba(212, 168, 83, 0.32)');
            ctx.fillStyle = fillGrad;
            drawHex(r);
            ctx.fill();
            ctx.strokeStyle = palette.core;
            ctx.lineWidth = 2.6 * scale;
            ctx.stroke();

            ctx.globalAlpha = fade * 0.55;
            ctx.strokeStyle = palette.mid;
            ctx.lineWidth = 1.6 * scale;
            ctx.setLineDash([7 * scale, 5 * scale]);
            drawHex(r * 0.74);
            ctx.stroke();
            ctx.restore();
            break;
          }

          case 'parry_riposte': {
            if (!eff.spawnedImpact && p >= 0.06) {
              eff.spawnedImpact = true;
              spawnSparks(fromPx.x, fromPx.y - 8 * scale, 22, TONE_PALETTES.gold, scale, 48, 1.25);
            }
            if (!eff.spawnedMid && p >= 0.36) {
              eff.spawnedMid = true;
              spawnSparks(toPoint.x, toPoint.y, 18, TONE_PALETTES.gold, scale * 0.85, 38, 1.15);
            }

            // 1) Crisp golden cross-glint deflection flash at defender
            if (p < 0.45) {
              const gp = p / 0.45;
              const ga = Math.sin(gp * Math.PI);
              const arm = (34 + 32 * easeOutQuart(gp)) * scale;
              ctx.save();
              ctx.translate(fromPx.x, fromPx.y - 8 * scale);
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = ga * 0.95;
              ctx.strokeStyle = '#FFFBEB';
              ctx.shadowBlur = 18;
              ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
              ctx.lineWidth = 3 * scale;
              ctx.beginPath();
              ctx.moveTo(-arm, 0);
              ctx.lineTo(arm, 0);
              ctx.moveTo(0, -arm);
              ctx.lineTo(0, arm);
              ctx.stroke();
              ctx.restore();
            }

            // 2) Swift retaliatory counter-slash landing on the enemy
            if (p >= 0.3) {
              const rp = (p - 0.3) / 0.7;
              drawCrescentSlash(
                ctx,
                toPoint.x,
                toPoint.y,
                64 * scale * 0.85,
                -0.42,
                rp,
                TONE_PALETTES.gold,
                18 * scale * 0.85,
                true
              );
            }
            break;
          }

          case 'wind_dodge': {
            if (!eff.spawnedImpact && p >= 0.08) {
              eff.spawnedImpact = true;
              spawnSmokePuffs(toPoint.x, floorY - 6 * scale, 6, 'rgba(186, 204, 214, 0.4)', scale * 0.9, 44, 22);
            }
            // Curved translucent slipstream wind ribbons sweeping sideways
            const fade = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
            const slide = easeOutQuart(p) * 58 * scale;
            ctx.save();
            ctx.globalAlpha = fade * 0.78;
            ctx.strokeStyle = palette.core;
            ctx.shadowBlur = 10;
            ctx.shadowColor = palette.glow;
            ctx.lineCap = 'round';
            for (const row of [-24, -4, 18]) {
              ctx.lineWidth = (row === -4 ? 3.2 : 2) * scale;
              ctx.beginPath();
              ctx.moveTo(toPoint.x - 42 * scale + slide * 0.4, toPoint.y + row * scale);
              ctx.quadraticCurveTo(
                toPoint.x + slide * 0.65,
                toPoint.y + (row - 10) * scale,
                toPoint.x + 36 * scale + slide,
                toPoint.y + (row - 2) * scale
              );
              ctx.stroke();
            }
            ctx.restore();
            break;
          }

          case 'aura_heal':
          case 'aura_stamina':
          case 'aura_cleanse':
          case 'aura_buff':
          case 'aura_debuff':
          case 'aura_rest': {
            const isDebuff = cue.kind === 'aura_debuff';
            const isCleanse = cue.kind === 'aura_cleanse';
            const isBuff = cue.kind === 'aura_buff';
            if (!eff.spawnedImpact && p >= 0.05) {
              eff.spawnedImpact = true;
              spawnRisingMotes(
                toPoint.x,
                toPoint.y,
                isBuff || cue.kind === 'aura_heal' ? 20 : 15,
                palette,
                scale,
                56,
                isDebuff
              );
              if (isDebuff) {
                spawnSmokePuffs(toPoint.x, toPoint.y - 6 * scale, 7, palette.smoke, scale, 42, -16);
              }
            }

            const fade = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
            // Ground perspective rune ring
            drawPerspectiveRing(
              ctx,
              toPoint.x,
              floorY,
              (28 + (isCleanse ? 72 : 34) * easeOutCubic(p)) * scale,
              palette.core,
              palette.glow,
              2.6 * scale,
              fade * 0.85,
              0.34,
              true
            );

            // Second rotating engraved rune circle for Buffs & Healing
            if (isBuff || cue.kind === 'aura_heal') {
              ctx.save();
              ctx.translate(toPoint.x, floorY);
              ctx.scale(1, 0.34);
              ctx.rotate(p * (isBuff ? 3.2 : 1.8));
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = fade * 0.72;
              ctx.strokeStyle = palette.mid;
              ctx.lineWidth = 2 * scale;
              ctx.setLineDash([8 * scale, 6 * scale]);
              ctx.beginPath();
              ctx.arc(0, 0, 52 * scale, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            // Soft ascending column of light (or descending miasma haze for debuffs)
            ctx.save();
            ctx.globalCompositeOperation = isDebuff ? 'source-over' : 'lighter';
            const colW = 46 * scale;
            const colTop = toPoint.y - 74 * scale;
            const grad = ctx.createLinearGradient(toPoint.x, floorY, toPoint.x, colTop);
            grad.addColorStop(0, isDebuff ? 'rgba(59,25,102,0.42)' : palette.glow);
            grad.addColorStop(0.55, isDebuff ? 'rgba(88,28,135,0.2)' : 'rgba(255,255,255,0.12)');
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.globalAlpha = fade * 0.55;
            ctx.fillStyle = grad;
            ctx.fillRect(toPoint.x - colW, colTop, colW * 2, floorY - colTop);
            ctx.restore();

            // Spiraling wind helix for Stamina / Rest / Cleanse
            if (cue.kind === 'aura_stamina' || cue.kind === 'aura_rest' || isCleanse) {
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = fade * 0.78;
              ctx.strokeStyle = palette.core;
              ctx.lineWidth = 2.2 * scale;
              ctx.beginPath();
              const turns = 26;
              for (let i = 0; i <= turns; i += 1) {
                const f = i / turns;
                const a = f * Math.PI * 4.5 + p * 8;
                const rad = (44 - f * 14) * scale;
                const sx = toPoint.x + Math.cos(a) * rad;
                const sy = floorY - f * 96 * scale;
                if (i === 0) ctx.moveTo(sx, sy);
                else ctx.lineTo(sx, sy);
              }
              ctx.stroke();
              ctx.restore();
            }
            break;
          }

          case 'victory_rays': {
            if (!eff.spawnedImpact) {
              eff.spawnedImpact = true;
              spawnRisingMotes(width * 0.5, height * 0.62, 34, TONE_PALETTES.gold, 1.15, width * 0.55, false);
            }
            const fade = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (const ratio of [0.28, 0.5, 0.72]) {
              const rx = width * ratio;
              const grad = ctx.createLinearGradient(rx, 0, rx, height * 0.75);
              grad.addColorStop(0, `rgba(253, 230, 138, ${fade * 0.28})`);
              grad.addColorStop(0.6, `rgba(212, 168, 83, ${fade * 0.12})`);
              grad.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.moveTo(rx - 36, 0);
              ctx.lineTo(rx + 36, 0);
              ctx.lineTo(rx + 120, height * 0.78);
              ctx.lineTo(rx - 120, height * 0.78);
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();
            break;
          }
        }
      }

      effectsRef.current = survivingEffects;

      // 2) Update & render physics particles (sparks, embers, dust smoke, shards, motes)
      const nextParticles: VfxParticle[] = [];
      for (const pt of particlesRef.current) {
        pt.age += dtMs;
        if (pt.age >= pt.maxAge) continue;
        nextParticles.push(pt);

        const t = pt.age / pt.maxAge;
        const dragPow = Math.pow(pt.drag, dt * 60);
        pt.vx *= dragPow;
        pt.vy = pt.vy * dragPow + pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rot += pt.vRot * dt;

        // Ground bounce off the courtyard flagstones!
        if (pt.floorY !== undefined && pt.y > pt.floorY && pt.vy > 0) {
          pt.y = pt.floorY;
          pt.vy = -pt.vy * (pt.bounce ?? 0.35);
          pt.vx *= 0.72;
        }

        const sz = pt.size + (pt.endSize - pt.size) * t;
        const a = pt.alpha * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85);
        if (a <= 0.01 || sz <= 0.2) continue;

        ctx.save();
        if (pt.kind === 'spark') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a;
          const tailLen = Math.min(26, Math.hypot(pt.vx, pt.vy) * 0.045 + 3);
          const ang = Math.atan2(pt.vy, pt.vx);
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = sz;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x - Math.cos(ang) * tailLen, pt.y - Math.sin(ang) * tailLen);
          ctx.stroke();
          if (pt.coreColor) {
            ctx.fillStyle = pt.coreColor;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, sz * 0.65, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (pt.kind === 'smoke') {
          ctx.globalAlpha = a;
          const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, sz);
          g.addColorStop(0, pt.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, sz, 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'ember') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a;
          const g = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, sz);
          g.addColorStop(0, pt.coreColor ?? '#FEF9C3');
          g.addColorStop(0.45, pt.color);
          g.addColorStop(1, 'rgba(140, 29, 19, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, sz, 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'shard') {
          ctx.globalAlpha = a;
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.moveTo(-sz, -sz * 0.45);
          ctx.lineTo(sz * 0.85, -sz * 0.3);
          ctx.lineTo(sz * 0.35, sz * 0.75);
          ctx.lineTo(-sz * 0.6, sz * 0.5);
          ctx.closePath();
          ctx.fill();
        } else {
          // Soft glowing mote
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a;
          const g = ctx.createRadialGradient(pt.x, pt.y, 0.3, pt.x, pt.y, sz * 2.2);
          g.addColorStop(0, pt.coreColor ?? '#FFFFFF');
          g.addColorStop(0.45, pt.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, sz * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      particlesRef.current = nextParticles;

      if (effectsRef.current.length > 0 || particlesRef.current.length > 0) {
        rafRef.current = requestAnimationFrame(renderFrame);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(renderFrame);
  }, [cues]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[29] w-full h-full"
    />
  );
};
