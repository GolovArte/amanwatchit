import React from 'react';
import type {
  EnemyDefinition,
  EquipmentTemplate,
  RpgClassId,
  RpgLogEntryDTO,
  RpgTalismanId,
} from '../../types/idleRpg';
import type { CombatSfxKind } from '../../idleRpg/soundEffects';

export type BattleVfxType =
  | 'sword_slash'
  | 'cross_slash'
  | 'axe_cleave'
  | 'dagger_flurry'
  | 'claw_swipe'
  | 'bite_chomp'
  | 'thunder_strike'
  | 'fire_burst'
  | 'arrow_volley'
  | 'parry_shield'
  | 'victory_burst';

export type BattleShakeIntensity = 'none' | 'light' | 'medium' | 'heavy';

export type SpriteCombatPose =
  | 'idle'
  | 'lunge'
  | 'hit'
  | 'dodge'
  | 'defeat';

export type BattleVfxPalette = 'steel' | 'gold' | 'crimson' | 'fire' | 'thunder' | 'arcane' | 'emerald';

export interface BattleVfxEvent {
  id: string;
  type: BattleVfxType;
  /** Where the primary effect lands: on enemy (right), hero (left), or full screen center. */
  target: 'enemy' | 'hero' | 'screen';
  palette: BattleVfxPalette;
  isCrit?: boolean;
  isScreenWide?: boolean;
}

export interface FloatingCombatText {
  id: string;
  target: 'enemy' | 'hero' | 'center';
  text: string;
  subtext?: string;
  tone: 'damage' | 'crit' | 'glancing' | 'enemy_hit' | 'enemy_crit' | 'dodge' | 'heal' | 'victory';
}

export interface PlannedCombatBeat {
  delayMs: number;
  vfx: Omit<BattleVfxEvent, 'id'>;
  secondaryVfx?: Omit<BattleVfxEvent, 'id'>;
  sfx: CombatSfxKind;
  isCrit?: boolean;
  shake: BattleShakeIntensity;
  heroPose?: SpriteCombatPose;
  enemyPose?: SpriteCombatPose;
  floatingText?: Omit<FloatingCombatText, 'id'>;
  secondaryFloatingText?: Omit<FloatingCombatText, 'id'>;
}

interface BuildCombatBeatsInput {
  logEntry: RpgLogEntryDTO | null;
  heroClassId: RpgClassId;
  weaponTemplate: EquipmentTemplate | null;
  heldTalismans: readonly RpgTalismanId[];
  enemy: EnemyDefinition | null;
  round: number;
  isVictory: boolean;
  isDefeat: boolean;
}

/**
 * Picks an evocative weapon/elemental VFX type and palette for the hero's attack
 * based on equipped weapon, RPG class, held Zodiac Seals, and crit/burn procs.
 */
export function resolveHeroAttackVfx(
  heroClassId: RpgClassId,
  weapon: EquipmentTemplate | null,
  heldTalismans: readonly RpgTalismanId[],
  isCrit: boolean,
  hasBurnProc: boolean,
  round: number
): {
  type: BattleVfxType;
  palette: BattleVfxPalette;
  secondary?: Omit<BattleVfxEvent, 'id'>;
} {
  const tags = weapon?.classTags ?? [];
  const weaponId = weapon?.id ?? '';
  const hasDragonSeal = heldTalismans.includes('dragon');
  const hasTigerOrStormSeal =
    heldTalismans.includes('tiger') || heldTalismans.includes('rooster') || heldTalismans.includes('ox');

  // Fire-infused legendary/arcane weapons or Dragon Seal burn
  if (
    weaponId === 'dragonfire_staff' ||
    hasBurnProc ||
    (hasDragonSeal && (isCrit || round % 2 === 0))
  ) {
    return {
      type: 'fire_burst',
      palette: 'fire',
      secondary: isCrit
        ? { type: 'cross_slash', target: 'enemy', palette: 'fire', isCrit: true }
        : undefined,
    };
  }

  if (weaponId === 'obsidian_sunblade') {
    return {
      type: isCrit ? 'cross_slash' : 'sword_slash',
      palette: 'fire',
      secondary: { type: 'fire_burst', target: 'enemy', palette: 'fire', isCrit },
    };
  }

  if (heroClassId === 'mage' || tags.includes('staff')) {
    const useFire = round % 3 === 2;
    if (useFire) {
      return {
        type: 'fire_burst',
        palette: 'fire',
        secondary: isCrit
          ? { type: 'thunder_strike', target: 'enemy', palette: 'thunder', isCrit: true, isScreenWide: true }
          : undefined,
      };
    }
    return {
      type: 'thunder_strike',
      palette: 'thunder',
      secondary: isCrit
        ? { type: 'fire_burst', target: 'enemy', palette: 'fire', isCrit: true }
        : undefined,
    };
  }

  if (heroClassId === 'necromancer' || tags.includes('dark')) {
    return {
      type: isCrit ? 'thunder_strike' : 'claw_swipe',
      palette: 'arcane',
      secondary: isCrit
        ? { type: 'claw_swipe', target: 'enemy', palette: 'arcane', isCrit: true }
        : undefined,
    };
  }

  if (heroClassId === 'ranger' || tags.includes('bow')) {
    return {
      type: 'arrow_volley',
      palette: isCrit ? 'gold' : 'emerald',
      secondary: isCrit
        ? { type: 'thunder_strike', target: 'enemy', palette: 'gold', isCrit: true }
        : undefined,
    };
  }

  if (heroClassId === 'rogue' || tags.includes('dagger')) {
    return {
      type: isCrit ? 'cross_slash' : 'dagger_flurry',
      palette: isCrit ? 'crimson' : 'steel',
      secondary: isCrit
        ? { type: 'claw_swipe', target: 'enemy', palette: 'crimson', isCrit: true }
        : undefined,
    };
  }

  if (heroClassId === 'barbarian' || tags.includes('axe')) {
    return {
      type: 'axe_cleave',
      palette: isCrit ? 'fire' : 'crimson',
      secondary: isCrit
        ? { type: 'fire_burst', target: 'enemy', palette: 'fire', isCrit: true }
        : undefined,
    };
  }

  if (heroClassId === 'paladin' || tags.includes('holy')) {
    return {
      type: isCrit ? 'cross_slash' : 'sword_slash',
      palette: 'gold',
      secondary: isCrit || round % 3 === 0
        ? { type: 'thunder_strike', target: 'enemy', palette: 'gold', isCrit }
        : undefined,
    };
  }

  // Warrior / Wanderer / Sword default
  return {
    type: isCrit ? 'cross_slash' : 'sword_slash',
    palette: isCrit ? 'gold' : 'steel',
    secondary:
      isCrit && hasTigerOrStormSeal
        ? { type: 'thunder_strike', target: 'enemy', palette: 'thunder', isCrit: true }
        : undefined,
  };
}

/**
 * Picks an enemy-themed attack VFX (fangs bite across the screen, feral claws,
 * thunderbolt & thunderclap, blazing fire wave, or steel slash).
 */
export function resolveEnemyAttackVfx(
  enemy: EnemyDefinition | null,
  isStrongHit: boolean,
  isBleedDebuff: boolean,
  round: number
): {
  type: BattleVfxType;
  palette: BattleVfxPalette;
  isScreenWide: boolean;
  secondary?: Omit<BattleVfxEvent, 'id'>;
} {
  const key = (enemy?.spriteKey ?? '').toLowerCase();
  const id = (enemy?.id ?? '').toLowerCase();

  // Dragon: inferno fire breath, massive bite chomp, or dragon claws + thunder roar
  if (key.includes('dragon') || id.includes('dragon')) {
    const cycle = round % 3;
    if (isStrongHit || cycle === 0) {
      return {
        type: 'fire_burst',
        palette: 'fire',
        isScreenWide: true,
        secondary: { type: 'bite_chomp', target: 'screen', palette: 'fire', isCrit: isStrongHit, isScreenWide: true },
      };
    }
    if (cycle === 1) {
      return {
        type: 'bite_chomp',
        palette: 'crimson',
        isScreenWide: true,
      };
    }
    return {
      type: 'claw_swipe',
      palette: 'fire',
      isScreenWide: true,
    };
  }

  // Wolf / Beasts: ferocious jaws bite across screen & crimson claws!
  if (key.includes('wolf') || id.includes('wolf') || key.includes('beast')) {
    if (isBleedDebuff) {
      return { type: 'claw_swipe', palette: 'crimson', isScreenWide: true };
    }
    const useBite = isStrongHit || round % 2 === 1;
    return {
      type: useBite ? 'bite_chomp' : 'claw_swipe',
      palette: 'crimson',
      isScreenWide: useBite || isStrongHit,
    };
  }

  // Magma Elemental / Fire creatures: scorching fire wave
  if (key.includes('elemental') || id.includes('magma') || id.includes('fire')) {
    return {
      type: 'fire_burst',
      palette: 'fire',
      isScreenWide: true,
      secondary: isStrongHit
        ? { type: 'thunder_strike', target: 'hero', palette: 'fire', isCrit: true }
        : undefined,
    };
  }

  // Ember Knight: flaming sword slash + fire burst
  if (key.includes('ember') || id.includes('ember')) {
    return {
      type: isStrongHit ? 'cross_slash' : 'sword_slash',
      palette: 'fire',
      isScreenWide: isStrongHit,
      secondary: { type: 'fire_burst', target: 'hero', palette: 'fire', isCrit: isStrongHit },
    };
  }

  // Witch / Golem: crackling sky thunderbolt + arcane shockwave
  if (key.includes('witch') || key.includes('golem') || id.includes('rune')) {
    return {
      type: 'thunder_strike',
      palette: key.includes('witch') ? 'arcane' : 'thunder',
      isScreenWide: true,
      secondary: isStrongHit
        ? { type: 'claw_swipe', target: 'hero', palette: 'arcane', isCrit: true }
        : undefined,
    };
  }

  // Ancient Ent: crushing thunderous slam / lacerating thorn claws
  if (key.includes('ent')) {
    return {
      type: isStrongHit || round % 2 === 0 ? 'claw_swipe' : 'thunder_strike',
      palette: isStrongHit ? 'crimson' : 'emerald',
      isScreenWide: isStrongHit,
    };
  }

  // Skeleton Knight: steel/crimson sword slash
  if (key.includes('skeleton')) {
    return {
      type: isStrongHit ? 'cross_slash' : 'sword_slash',
      palette: isStrongHit ? 'crimson' : 'steel',
      isScreenWide: isStrongHit,
    };
  }

  // Goblin / fallback: claws or nasty bite on strong hit
  if (isStrongHit || round % 3 === 2) {
    return {
      type: 'bite_chomp',
      palette: 'crimson',
      isScreenWide: true,
    };
  }
  return {
    type: 'claw_swipe',
    palette: 'crimson',
    isScreenWide: isBleedDebuff,
  };
}

/**
 * Parses the latest server combat log line and produces a synchronized 1-to-2 beat
 * combat animation choreography (hero strike -> enemy counter or victory burst).
 */
export function buildCombatAnimationSequence(input: BuildCombatBeatsInput): PlannedCombatBeat[] {
  const {
    logEntry,
    heroClassId,
    weaponTemplate,
    heldTalismans,
    enemy,
    round,
    isVictory,
    isDefeat,
  } = input;

  const text = logEntry?.text ?? '';
  const beats: PlannedCombatBeat[] = [];

  // Extract hero hit details from server Russian combat log
  const isHeroCrit = /КРИТ!|решающий удар/i.test(text);
  const isGlancing = /ударил вскользь/i.test(text);
  const hasBurnProc = /Рунический ожог/i.test(text);
  const heroDmgMatch =
    text.match(/нанёс решающий удар на (\d+) урона/i) ??
    text.match(/нанёс (\d+) урона/i) ??
    text.match(/ударил вскользь:\s*(\d+) урона/i);
  const heroDamage = heroDmgMatch ? Number(heroDmgMatch[1]) : null;

  const healMatch = text.match(/(?:реген|вампиризм)\s*\+(\d+)\s*HP/i);
  const healedAmount = healMatch ? Number(healMatch[1]) : null;

  // Beat 1: Hero attack
  const heroVfx = resolveHeroAttackVfx(
    heroClassId,
    weaponTemplate,
    heldTalismans,
    isHeroCrit,
    hasBurnProc,
    round
  );

  beats.push({
    delayMs: 0,
    vfx: {
      type: heroVfx.type,
      target: 'enemy',
      palette: heroVfx.palette,
      isCrit: isHeroCrit,
      isScreenWide: isHeroCrit && (heroVfx.type === 'thunder_strike' || heroVfx.type === 'fire_burst'),
    },
    secondaryVfx: heroVfx.secondary,
    sfx: heroVfx.type,
    isCrit: isHeroCrit,
    shake: isHeroCrit
      ? 'heavy'
      : heroVfx.type === 'axe_cleave' || heroVfx.type === 'thunder_strike' || heroVfx.type === 'fire_burst'
        ? 'medium'
        : isGlancing
          ? 'light'
          : 'light',
    heroPose: 'lunge',
    enemyPose: isVictory ? 'defeat' : 'hit',
    floatingText:
      heroDamage !== null
        ? {
            target: 'enemy',
            text: `−${heroDamage}`,
            subtext: isHeroCrit ? 'КРИТ!' : isGlancing ? 'Вскользь' : undefined,
            tone: isHeroCrit ? 'crit' : isGlancing ? 'glancing' : 'damage',
          }
        : undefined,
    secondaryFloatingText:
      healedAmount !== null && healedAmount > 0
        ? {
            target: 'hero',
            text: `+${healedAmount} HP`,
            tone: 'heal',
          }
        : undefined,
  });

  if (isVictory) {
    beats.push({
      delayMs: 420,
      vfx: {
        type: 'victory_burst',
        target: 'enemy',
        palette: 'gold',
        isCrit: true,
      },
      sfx: 'victory_burst',
      shake: 'medium',
      enemyPose: 'defeat',
      floatingText: {
        target: 'center',
        text: 'ПОБЕДА!',
        tone: 'victory',
      },
    });
    return beats;
  }

  // Beat 2: Enemy counterattack (or hero dodge/parry)
  const heroDodged = /уклонился/i.test(text);
  const heroParried = /парировал удар/i.test(text);
  const enemyStrongHit = /ответил сильным ударом/i.test(text) || isDefeat;
  const enemyBleed = /Рассечение/i.test(text);
  const enemyDmgMatch =
    text.match(/ответил сильным ударом на (\d+) урона/i) ??
    text.match(/ответил на (\d+) урона/i);
  const enemyDamage = enemyDmgMatch ? Number(enemyDmgMatch[1]) : null;

  if (heroDodged || heroParried) {
    beats.push({
      delayMs: 560,
      vfx: {
        type: 'parry_shield',
        target: 'hero',
        palette: 'gold',
      },
      sfx: 'parry_shield',
      shake: 'light',
      heroPose: 'dodge',
      enemyPose: 'lunge',
      floatingText: {
        target: 'hero',
        text: heroParried ? 'ПАРИРОВАНИЕ!' : 'УКЛОНЕНИЕ!',
        subtext: '0 урона',
        tone: 'dodge',
      },
    });
  } else if (enemyDamage !== null || !isVictory) {
    const enemyVfx = resolveEnemyAttackVfx(enemy, enemyStrongHit, enemyBleed, round);
    beats.push({
      delayMs: 580,
      vfx: {
        type: enemyVfx.type,
        target: enemyVfx.type === 'bite_chomp' && enemyVfx.isScreenWide ? 'screen' : 'hero',
        palette: enemyVfx.palette,
        isCrit: enemyStrongHit,
        isScreenWide: enemyVfx.isScreenWide,
      },
      secondaryVfx: enemyVfx.secondary,
      sfx: enemyVfx.type,
      isCrit: enemyStrongHit,
      shake:
        enemyStrongHit ||
        enemyVfx.type === 'bite_chomp' ||
        enemyVfx.type === 'thunder_strike' ||
        enemyVfx.type === 'fire_burst'
          ? 'heavy'
          : 'medium',
      heroPose: 'hit',
      enemyPose: 'lunge',
      floatingText:
        enemyDamage !== null
          ? {
              target: 'hero',
              text: `−${enemyDamage}`,
              subtext: enemyStrongHit ? 'СИЛЬНЫЙ УДАР!' : undefined,
              tone: enemyStrongHit ? 'enemy_crit' : 'enemy_hit',
            }
          : undefined,
    });
  }

  return beats;
}

/**
 * Builds a lively mid-round ambient skirmish beat (visual clash without fake damage numbers)
 * so battles feel dynamic during the 6-second idle tick interval.
 */
export function buildAmbientSkirmishBeat(
  heroClassId: RpgClassId,
  weapon: EquipmentTemplate | null,
  heldTalismans: readonly RpgTalismanId[],
  enemy: EnemyDefinition | null,
  skirmishIndex: number
): PlannedCombatBeat {
  const isHeroTurn = skirmishIndex % 2 === 0;
  if (isHeroTurn) {
    const heroVfx = resolveHeroAttackVfx(
      heroClassId,
      weapon,
      heldTalismans,
      skirmishIndex % 4 === 2,
      false,
      skirmishIndex
    );
    return {
      delayMs: 0,
      vfx: {
        type: heroVfx.type,
        target: 'enemy',
        palette: heroVfx.palette,
        isCrit: false,
      },
      sfx: heroVfx.type,
      shake: heroVfx.type === 'thunder_strike' || heroVfx.type === 'fire_burst' ? 'medium' : 'light',
      heroPose: 'lunge',
      enemyPose: 'hit',
    };
  }

  const enemyVfx = resolveEnemyAttackVfx(enemy, skirmishIndex % 3 === 1, false, skirmishIndex);
  return {
    delayMs: 0,
    vfx: {
      type: enemyVfx.type,
      target: enemyVfx.type === 'bite_chomp' ? 'screen' : 'hero',
      palette: enemyVfx.palette,
      isCrit: false,
      isScreenWide: enemyVfx.isScreenWide,
    },
    sfx: enemyVfx.type,
    shake: enemyVfx.type === 'bite_chomp' || enemyVfx.type === 'thunder_strike' ? 'medium' : 'light',
    heroPose: 'hit',
    enemyPose: 'lunge',
  };
}

const PALETTE_COLORS: Record<
  BattleVfxPalette,
  { core: string; mid: string; glow: string; spark: string }
> = {
  steel: {
    core: '#FFFFFF',
    mid: '#BAE6FD',
    glow: 'rgba(125, 211, 252, 0.85)',
    spark: '#E0F2FE',
  },
  gold: {
    core: '#FFFBEB',
    mid: '#FBBF24',
    glow: 'rgba(251, 191, 36, 0.9)',
    spark: '#FDE68A',
  },
  crimson: {
    core: '#FFF1F2',
    mid: '#FB7185',
    glow: 'rgba(239, 68, 68, 0.92)',
    spark: '#FCA5A5',
  },
  fire: {
    core: '#FEF9C3',
    mid: '#F97316',
    glow: 'rgba(234, 88, 12, 0.95)',
    spark: '#FDBA74',
  },
  thunder: {
    core: '#FFFFFF',
    mid: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.95)',
    spark: '#BAE6FD',
  },
  arcane: {
    core: '#F5F3FF',
    mid: '#A78BFA',
    glow: 'rgba(167, 139, 250, 0.92)',
    spark: '#DDD6FE',
  },
  emerald: {
    core: '#ECFDF5',
    mid: '#34D399',
    glow: 'rgba(52, 211, 153, 0.9)',
    spark: '#A7F3D0',
  },
};

function getTargetAnchorClass(target: BattleVfxEvent['target']): string {
  if (target === 'enemy') {
    return 'right-[4%] sm:right-[9%] bottom-[6%] w-[210px] h-[210px] sm:w-[270px] sm:h-[270px]';
  }
  if (target === 'hero') {
    return 'left-[4%] sm:left-[9%] bottom-[6%] w-[210px] h-[210px] sm:w-[270px] sm:h-[270px]';
  }
  return 'inset-0 w-full h-full';
}

function renderSingleVfx(event: BattleVfxEvent) {
  const c = PALETTE_COLORS[event.palette];
  const anchorClass = getTargetAnchorClass(event.target);

  switch (event.type) {
    case 'sword_slash':
    case 'cross_slash':
    case 'axe_cleave': {
      const isHeavy = event.type === 'axe_cleave' || event.isCrit;
      const isCross = event.type === 'cross_slash';
      const isHeroTarget = event.target === 'hero';
      return (
        <div key={event.id} className={`pointer-events-none absolute ${anchorClass} z-30`}>
          {isHeroTarget && (
            <div
              className="fixed sm:absolute inset-0 pointer-events-none vfx-damage-vignette"
              style={{
                background:
                  'radial-gradient(circle at 22% 72%, rgba(239,68,68,0.28) 0%, transparent 55%)',
              }}
            />
          )}
          {/* Primary curved glowing blade arc */}
          <svg
            viewBox="0 0 240 240"
            className={`w-full h-full overflow-visible ${
              isHeroTarget ? 'vfx-slash-sweep-reverse' : 'vfx-slash-sweep'
            }`}
            style={{
              filter: `drop-shadow(0 0 ${isHeavy ? 14 : 9}px ${c.glow})`,
            }}
          >
            {/* Outer luminous energy crescent */}
            <path
              d={
                isHeroTarget
                  ? 'M 205 24 Q 112 96 28 208 Q 128 122 218 52 Z'
                  : 'M 32 28 Q 134 94 212 206 Q 112 126 20 56 Z'
              }
              fill={c.mid}
              fillOpacity={isHeavy ? 0.92 : 0.85}
            />
            {/* Hot white razor core */}
            <path
              d={
                isHeroTarget
                  ? 'M 196 34 Q 116 102 42 194 Q 124 114 206 48 Z'
                  : 'M 42 36 Q 126 100 198 194 Q 118 118 32 50 Z'
              }
              fill={c.core}
            />
            {/* Secondary trailing speed line */}
            <path
              d={
                isHeroTarget
                  ? 'M 220 62 Q 135 128 54 216'
                  : 'M 20 72 Q 108 132 188 216'
              }
              fill="none"
              stroke={c.spark}
              strokeWidth={isHeavy ? 4.5 : 2.5}
              strokeLinecap="round"
              strokeOpacity="0.8"
            />
            {/* Impact sparks along the cut */}
            <circle cx="118" cy="118" r={isHeavy ? 8 : 5} fill={c.core} />
            <line x1="94" y1="90" x2="72" y2="70" stroke={c.spark} strokeWidth="3" strokeLinecap="round" />
            <line x1="146" y1="140" x2="176" y2="156" stroke={c.spark} strokeWidth="3" strokeLinecap="round" />
            <line x1="138" y1="96" x2="164" y2="78" stroke={c.core} strokeWidth="2.5" strokeLinecap="round" />
          </svg>

          {/* Second crossed slash for Criticals / Cross Slash */}
          {isCross && (
            <svg
              viewBox="0 0 240 240"
              className="absolute inset-0 w-full h-full overflow-visible vfx-slash-sweep-reverse"
              style={{
                animationDelay: '75ms',
                filter: `drop-shadow(0 0 14px ${c.glow})`,
              }}
            >
              <path
                d="M 208 32 Q 118 100 32 208 Q 132 126 220 56 Z"
                fill={c.mid}
                fillOpacity="0.9"
              />
              <path
                d="M 196 42 Q 120 106 46 196 Q 128 118 206 54 Z"
                fill={c.core}
              />
            </svg>
          )}

          {/* Impact shockwave ring on heavy axe cleave / crit */}
          {isHeavy && (
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 rounded-full border-2 vfx-shockwave-ring"
              style={{
                borderColor: c.mid,
                boxShadow: `0 0 20px ${c.glow}`,
              }}
            />
          )}
        </div>
      );
    }

    case 'dagger_flurry': {
      return (
        <div key={event.id} className={`pointer-events-none absolute ${anchorClass} z-30`}>
          {[
            { delay: '0ms', rot: -16, dy: -16 },
            { delay: '75ms', rot: 20, dy: 4 },
            { delay: '145ms', rot: -6, dy: 18 },
          ].map((strike, idx) => (
            <svg
              key={idx}
              viewBox="0 0 240 240"
              className={`absolute inset-0 w-full h-full overflow-visible ${
                idx % 2 === 0 ? 'vfx-slash-sweep' : 'vfx-slash-sweep-reverse'
              }`}
              style={{
                animationDelay: strike.delay,
                filter: `drop-shadow(0 0 10px ${c.glow})`,
              }}
            >
              <g transform={`translate(0 ${strike.dy}) rotate(${strike.rot} 120 120)`}>
                <path
                  d="M 28 124 Q 120 96 216 118 Q 124 128 34 138 Z"
                  fill={c.mid}
                  fillOpacity="0.92"
                />
                <path
                  d="M 46 122 Q 120 106 198 119 Q 122 124 48 130 Z"
                  fill={c.core}
                />
              </g>
            </svg>
          ))}
        </div>
      );
    }

    case 'claw_swipe': {
      const fullScreen = event.isScreenWide && event.target !== 'enemy';
      const wrapperClass = fullScreen
        ? 'pointer-events-none absolute inset-0 z-30 flex items-center justify-center'
        : `pointer-events-none absolute ${anchorClass} z-30`;

      return (
        <div key={event.id} className={wrapperClass}>
          {event.target !== 'enemy' && (
            <div
              className="pointer-events-none absolute inset-0 vfx-damage-vignette"
              style={{
                background:
                  'radial-gradient(circle at 50% 50%, transparent 45%, rgba(220, 38, 38, 0.42) 100%)',
              }}
            />
          )}
          <svg
            viewBox="0 0 320 240"
            className={`${
              fullScreen ? 'w-[84%] h-[92%] max-w-[540px]' : 'w-full h-full'
            } overflow-visible vfx-claw-rip`}
            style={{
              filter: `drop-shadow(0 0 12px ${c.glow})`,
            }}
          >
            {/* 4 jagged curved feral talon gashes */}
            {[
              {
                outer: 'M 255 18 Q 168 78 68 176 Q 158 98 266 34 Z',
                inner: 'M 248 24 Q 170 80 82 164 Q 162 94 256 32 Z',
                w: 1,
              },
              {
                outer: 'M 286 38 Q 186 106 78 206 Q 182 128 296 58 Z',
                inner: 'M 278 44 Q 188 108 94 192 Q 184 124 286 54 Z',
                w: 1.15,
              },
              {
                outer: 'M 304 72 Q 204 138 104 224 Q 204 158 312 90 Z',
                inner: 'M 294 78 Q 206 140 120 212 Q 206 154 302 88 Z',
                w: 1,
              },
              ...(event.isCrit || fullScreen
                ? [
                    {
                      outer: 'M 224 10 Q 144 62 46 148 Q 136 82 232 22 Z',
                      inner: 'M 216 15 Q 146 64 60 138 Q 138 78 224 21 Z',
                      w: 0.85,
                    },
                  ]
                : []),
            ].map((claw, idx) => (
              <g key={idx}>
                <path d={claw.outer} fill="#7F1D1D" fillOpacity="0.65" />
                <path d={claw.outer} fill={c.mid} fillOpacity="0.92" />
                <path d={claw.inner} fill={c.core} />
              </g>
            ))}
            {/* Splatter & spark flecks along the claw tears */}
            <circle cx="152" cy="112" r="4.5" fill={c.spark} />
            <circle cx="196" cy="146" r="3.5" fill={c.core} />
            <circle cx="118" cy="168" r="4" fill={c.mid} />
            <circle cx="222" cy="84" r="3" fill={c.core} />
          </svg>
        </div>
      );
    }

    case 'bite_chomp': {
      // Dramatic full-stage jaws snapping shut across the screen!
      return (
        <div
          key={event.id}
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden"
        >
          {/* Red crimson predatory vignette flash */}
          <div
            className="absolute inset-0 vfx-damage-vignette"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(127, 29, 29, 0.14) 22%, rgba(220, 38, 38, 0.56) 100%)',
            }}
          />

          {/* Center crunch starburst flash timed to jaw impact */}
          <div
            className="absolute w-64 h-64 sm:w-80 sm:h-80 rounded-full vfx-bite-crunch-flash"
            style={{
              background: `radial-gradient(circle, ${c.core} 0%, ${c.mid} 38%, transparent 72%)`,
              filter: `blur(2px) drop-shadow(0 0 24px ${c.glow})`,
            }}
          />

          {/* Upper Monstrous Jaw slamming down from the top of the screen */}
          <svg
            viewBox="0 0 560 200"
            preserveAspectRatio="none"
            className="absolute top-0 inset-x-0 w-full h-[58%] vfx-bite-upper"
            style={{
              filter: `drop-shadow(0 10px 22px ${c.glow})`,
            }}
          >
            {/* Dark jaw gum arch */}
            <path
              d="M 0 0 L 560 0 L 560 56 Q 280 96 0 56 Z"
              fill="#2A0A0E"
              fillOpacity="0.88"
            />
            {/* Row of jagged predatory upper fangs */}
            <path
              d="M 22 44 L 54 148 L 88 54 L 122 184 L 160 62 L 204 134 L 244 68 L 280 156 L 316 68 L 356 134 L 400 62 L 438 184 L 472 54 L 506 148 L 538 44 Q 280 86 22 44 Z"
              fill={c.core}
              stroke={c.mid}
              strokeWidth="4"
              strokeLinejoin="round"
            />
            {/* Fang specular highlights */}
            <path
              d="M 122 174 L 132 72 M 438 174 L 428 72 M 280 148 L 280 78"
              stroke={c.mid}
              strokeWidth="3"
              strokeOpacity="0.7"
            />
          </svg>

          {/* Lower Monstrous Jaw slamming upward from the bottom of the screen */}
          <svg
            viewBox="0 0 560 200"
            preserveAspectRatio="none"
            className="absolute bottom-0 inset-x-0 w-full h-[58%] vfx-bite-lower"
            style={{
              filter: `drop-shadow(0 -10px 22px ${c.glow})`,
            }}
          >
            <path
              d="M 0 200 L 560 200 L 560 144 Q 280 104 0 144 Z"
              fill="#2A0A0E"
              fillOpacity="0.88"
            />
            <path
              d="M 32 156 L 68 58 L 106 144 L 146 24 L 188 138 L 228 68 L 266 134 L 294 68 L 332 134 L 372 138 L 414 24 L 454 144 L 492 58 L 528 156 Q 280 114 32 156 Z"
              fill={c.core}
              stroke={c.mid}
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M 146 34 L 154 130 M 414 34 L 406 130"
              stroke={c.mid}
              strokeWidth="3"
              strokeOpacity="0.7"
            />
          </svg>
        </div>
      );
    }

    case 'thunder_strike': {
      // Sky-to-target forked lightning bolt + full-screen thunderclap flash + electric ground shockwave!
      const boltX = event.target === 'enemy' ? '76%' : event.target === 'hero' ? '22%' : '50%';
      return (
        <div key={event.id} className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          {/* Full-stage thunderclap strobe flash */}
          <div
            className="absolute inset-0 vfx-thunder-strobe"
            style={{
              background: `radial-gradient(circle at ${boltX} 35%, rgba(255,255,255,0.85) 0%, ${c.glow} 38%, rgba(15, 23, 42, 0.35) 100%)`,
            }}
          />

          {/* Main forked sky lightning bolt */}
          <div
            className="absolute top-0 bottom-[6%] w-[180px] sm:w-[230px] -translate-x-1/2"
            style={{ left: boltX }}
          >
            <svg
              viewBox="0 0 200 320"
              preserveAspectRatio="none"
              className="w-full h-full overflow-visible vfx-lightning-bolt"
              style={{
                filter: `drop-shadow(0 0 14px ${c.glow}) drop-shadow(0 0 28px ${c.mid})`,
              }}
            >
              {/* Outer electric halo bolt */}
              <polyline
                points="108,0 82,66 118,86 72,162 114,178 66,262 100,304"
                fill="none"
                stroke={c.mid}
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.78"
              />
              {/* Blinding white inner bolt */}
              <polyline
                points="108,0 82,66 118,86 72,162 114,178 66,262 100,304"
                fill="none"
                stroke={c.core}
                strokeWidth="4.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Left fork branch */}
              <polyline
                points="82,66 44,114 58,136 28,176"
                fill="none"
                stroke={c.mid}
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.85"
              />
              <polyline
                points="82,66 44,114 58,136 28,176"
                fill="none"
                stroke={c.core}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              {/* Right fork branch */}
              <polyline
                points="114,178 156,214 142,238 176,270"
                fill="none"
                stroke={c.mid}
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.85"
              />
              <polyline
                points="114,178 156,214 142,238 176,270"
                fill="none"
                stroke={c.core}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>

            {/* Ground impact electric shockwave ring */}
            <div
              className="absolute bottom-2 left-1/2 -translate-x-1/2 w-36 h-12 rounded-full border-2 vfx-shockwave-ring"
              style={{
                borderColor: c.core,
                boxShadow: `0 0 24px ${c.glow}, inset 0 0 16px ${c.glow}`,
              }}
            />
          </div>
        </div>
      );
    }

    case 'fire_burst': {
      const originX = event.target === 'enemy' ? '77%' : event.target === 'hero' ? '23%' : '50%';
      const isWide = event.isScreenWide || event.isCrit;
      return (
        <div key={event.id} className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          {/* Warm blazing screen-edge firelight wash */}
          <div
            className="absolute inset-0 vfx-fire-screen-glow"
            style={{
              background: isWide
                ? `radial-gradient(ellipse at ${originX} 82%, rgba(254, 240, 138, 0.55) 0%, rgba(249, 115, 22, 0.45) 36%, rgba(220, 38, 38, 0.34) 70%, transparent 100%)`
                : `radial-gradient(circle at ${originX} 74%, rgba(251, 146, 60, 0.52) 0%, rgba(220, 38, 38, 0.2) 45%, transparent 72%)`,
            }}
          />

          {/* Layered flame eruption pillar / inferno wave */}
          <div
            className={`absolute bottom-0 -translate-x-1/2 ${
              isWide ? 'w-[300px] sm:w-[420px] h-[250px] sm:h-[320px]' : 'w-[210px] sm:w-[270px] h-[200px] sm:h-[250px]'
            }`}
            style={{ left: originX }}
          >
            <svg
              viewBox="0 0 260 240"
              className="w-full h-full overflow-visible vfx-fire-burst"
              style={{
                filter: 'drop-shadow(0 0 18px rgba(249, 115, 22, 0.92))',
              }}
            >
              {/* Outer crimson-orange roaring flames */}
              <path
                d="M 28 232 C 12 178 44 130 62 94 C 58 128 74 136 86 112 C 92 66 116 28 134 8 C 148 52 174 74 176 116 C 192 98 196 76 202 62 C 224 106 244 156 230 232 Z"
                fill="#DC2626"
                fillOpacity="0.86"
              />
              {/* Mid bright orange tongues */}
              <path
                d="M 48 232 C 42 184 70 144 88 110 C 90 134 104 140 112 118 C 118 80 132 54 142 36 C 156 76 176 102 174 138 C 188 126 196 108 202 98 C 216 138 220 184 210 232 Z"
                fill="#F97316"
                fillOpacity="0.95"
              />
              {/* Hot incandescent yellow-white core */}
              <path
                d="M 78 232 C 74 196 96 164 114 136 C 120 154 128 152 134 122 C 144 96 150 96 158 134 C 166 152 174 154 182 138 C 192 170 192 204 182 232 Z"
                fill="#FEF08A"
              />
            </svg>

            {/* Flying glowing embers */}
            {[
              { left: '22%', dx: '-26px', delay: '20ms', size: 6 },
              { left: '36%', dx: '-12px', delay: '60ms', size: 5 },
              { left: '48%', dx: '6px', delay: '0ms', size: 7 },
              { left: '58%', dx: '18px', delay: '90ms', size: 5 },
              { left: '72%', dx: '28px', delay: '40ms', size: 6 },
              { left: '42%', dx: '-18px', delay: '120ms', size: 4 },
              { left: '64%', dx: '22px', delay: '140ms', size: 4.5 },
            ].map((ember, idx) => (
              <span
                key={idx}
                className="absolute bottom-8 rounded-full vfx-ember-rise"
                style={
                  {
                    left: ember.left,
                    width: `${ember.size}px`,
                    height: `${ember.size}px`,
                    backgroundColor: idx % 2 === 0 ? '#FEF08A' : '#FB923C',
                    boxShadow: '0 0 10px rgba(251, 146, 60, 0.95)',
                    animationDelay: ember.delay,
                    '--ember-dx': ember.dx,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        </div>
      );
    }

    case 'arrow_volley': {
      return (
        <div key={event.id} className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          {[
            { top: '54%', delay: '0ms' },
            { top: '62%', delay: '65ms' },
            ...(event.isCrit ? [{ top: '47%', delay: '120ms' }] : []),
          ].map((arrow, idx) => (
            <div
              key={idx}
              className="absolute left-[26%] right-[14%] h-7 -translate-y-1/2 vfx-arrow-streak"
              style={{ top: arrow.top, animationDelay: arrow.delay }}
            >
              <svg
                viewBox="0 0 360 32"
                preserveAspectRatio="none"
                className="w-full h-full overflow-visible"
                style={{ filter: `drop-shadow(0 0 10px ${c.glow})` }}
              >
                <defs>
                  <linearGradient id={`arrow-grad-${event.id}-${idx}`} x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor={c.mid} stopOpacity="0" />
                    <stop offset="65%" stopColor={c.mid} stopOpacity="0.95" />
                    <stop offset="100%" stopColor={c.core} stopOpacity="1" />
                  </linearGradient>
                </defs>
                <line
                  x1="0"
                  y1="16"
                  x2="338"
                  y2="16"
                  stroke={`url(#arrow-grad-${event.id}-${idx})`}
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <polygon points="356,16 326,6 334,16 326,26" fill={c.core} />
              </svg>
            </div>
          ))}
        </div>
      );
    }

    case 'parry_shield': {
      return (
        <div key={event.id} className={`pointer-events-none absolute ${anchorClass} z-30 flex items-center justify-center`}>
          <svg
            viewBox="0 0 200 200"
            className="w-36 h-36 sm:w-44 sm:h-44 overflow-visible vfx-parry-shield"
            style={{ filter: `drop-shadow(0 0 14px ${c.glow})` }}
          >
            <polygon
              points="100,16 172,56 172,144 100,184 28,144 28,56"
              fill={c.mid}
              fillOpacity="0.18"
              stroke={c.core}
              strokeWidth="4"
            />
            <polygon
              points="100,34 156,66 156,134 100,166 44,134 44,66"
              fill="none"
              stroke={c.mid}
              strokeWidth="2.5"
              strokeDasharray="8 6"
            />
            {/* Deflection spark cross */}
            <line x1="78" y1="78" x2="122" y2="122" stroke={c.core} strokeWidth="4" strokeLinecap="round" />
            <line x1="122" y1="78" x2="78" y2="122" stroke={c.core} strokeWidth="4" strokeLinecap="round" />
          </svg>
        </div>
      );
    }

    case 'victory_burst': {
      return (
        <div key={event.id} className={`pointer-events-none absolute ${anchorClass} z-30 flex items-center justify-center`}>
          <div
            className="w-40 h-40 sm:w-52 sm:h-52 rounded-full border-2 vfx-shockwave-ring"
            style={{
              borderColor: '#FDE68A',
              background: 'radial-gradient(circle, rgba(251,191,36,0.42) 0%, transparent 68%)',
              boxShadow: '0 0 30px rgba(251, 191, 36, 0.85)',
            }}
          />
        </div>
      );
    }
  }
}

interface BattleVfxOverlayProps {
  events: readonly BattleVfxEvent[];
  floatingTexts: readonly FloatingCombatText[];
}

export const BattleVfxOverlay: React.FC<BattleVfxOverlayProps> = ({
  events,
  floatingTexts,
}) => {
  if (events.length === 0 && floatingTexts.length === 0) {
    return null;
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[38] overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Active Combat VFX Layers */}
      {events.map((ev) => renderSingleVfx(ev))}

      {/* Floating Damage, Crit, Dodge & Victory Callouts */}
      {floatingTexts.map((ft) => {
        const posClass =
          ft.target === 'enemy'
            ? 'left-[77%] bottom-[52%] sm:bottom-[58%]'
            : ft.target === 'hero'
              ? 'left-[22%] bottom-[52%] sm:bottom-[58%]'
              : 'left-1/2 top-[34%]';

        const toneClass =
          ft.tone === 'crit'
            ? 'text-2xl sm:text-3xl font-black text-[#FDE047] drop-shadow-[0_3px_10px_rgba(234,88,12,0.95)]'
            : ft.tone === 'damage'
              ? 'text-xl sm:text-2xl font-extrabold text-[#FFFFFF] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]'
              : ft.tone === 'glancing'
                ? 'text-base sm:text-lg font-bold text-[#CBD5E1] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]'
                : ft.tone === 'enemy_crit'
                  ? 'text-2xl sm:text-3xl font-black text-[#FB7185] drop-shadow-[0_3px_12px_rgba(185,28,28,0.95)]'
                  : ft.tone === 'enemy_hit'
                    ? 'text-xl sm:text-2xl font-extrabold text-[#FCA5A5] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]'
                    : ft.tone === 'dodge'
                      ? 'text-base sm:text-lg font-extrabold text-[#FDE68A] drop-shadow-[0_2px_10px_rgba(217,119,6,0.9)]'
                      : ft.tone === 'heal'
                        ? 'text-base sm:text-lg font-bold text-[#4ADE80] drop-shadow-[0_2px_8px_rgba(21,128,61,0.9)]'
                        : 'text-2xl sm:text-3xl font-black tracking-wide text-[#FDE047] drop-shadow-[0_4px_14px_rgba(212,168,83,0.95)]';

        return (
          <div
            key={ft.id}
            className={`absolute ${posClass} z-40 flex flex-col items-center whitespace-nowrap vfx-float-damage`}
          >
            {ft.subtext && (
              <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 text-[#FDE68A] border border-white/15 mb-0.5">
                {ft.subtext}
              </span>
            )}
            <span
              className={`font-mono tabular-nums leading-none ${toneClass}`}
              style={{
                WebkitTextStroke: '1px rgba(11, 11, 14, 0.72)',
              }}
            >
              {ft.text}
            </span>
          </div>
        );
      })}
    </div>
  );
};
