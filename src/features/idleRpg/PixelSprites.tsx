import React, { useEffect, useState } from 'react';
import type { RpgClassId, RpgHeroGender } from '../../types/idleRpg';

/**
 * Custom 16-bit transparent pixel-art hero sprites for all 8 RPG classes × 2 genders.
 */
export const HERO_SPRITE_URLS: Record<RpgClassId, Record<RpgHeroGender, string>> = {
  wanderer: {
    male: '/assets/heroes/wanderer_male.png',
    female: '/assets/heroes/wanderer_female.png',
  },
  warrior: {
    male: '/assets/heroes/warrior_male.png',
    female: '/assets/heroes/warrior_female.png',
  },
  barbarian: {
    male: '/assets/heroes/barbarian_male.png',
    female: '/assets/heroes/barbarian_female.png',
  },
  mage: {
    male: '/assets/heroes/mage_male.png',
    female: '/assets/heroes/mage_female.png',
  },
  ranger: {
    male: '/assets/heroes/ranger_male.png',
    female: '/assets/heroes/ranger_female.png',
  },
  paladin: {
    male: '/assets/heroes/paladin_male.png',
    female: '/assets/heroes/paladin_female.png',
  },
  rogue: {
    male: '/assets/heroes/rogue_male.png',
    female: '/assets/heroes/rogue_female.png',
  },
  necromancer: {
    male: '/assets/heroes/necromancer_male.png',
    female: '/assets/heroes/necromancer_female.png',
  },
};

/**
 * Crisp 16-bit pixel-art hero sprite adapting to equipment-derived class and gender.
 * Uses transparent PNG character artwork with automatic fallback to inline pixel SVG.
 */
export function PixelHeroSprite({
  classId,
  gender = 'male',
  className = 'w-20 h-20',
}: {
  classId: RpgClassId;
  gender?: RpgHeroGender;
  className?: string;
}) {
  const spriteUrl = HERO_SPRITE_URLS[classId]?.[gender] ?? HERO_SPRITE_URLS.wanderer.male;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [spriteUrl]);

  if (!imgFailed) {
    return (
      <img
        src={spriteUrl}
        alt={`Персонаж класса ${classId} (${gender === 'female' ? 'женский' : 'мужской'})`}
        draggable={false}
        onError={() => setImgFailed(true)}
        className={`${className} object-contain object-bottom select-none`}
        style={{ imageRendering: 'pixelated' }}
      />
    );
  }

  const palette: Record<
    RpgClassId,
    { armor: string; trim: string; cape: string; helm: string; eye: string; hair: string; hairShade: string }
  > = {
    wanderer: {
      armor: '#64748B',
      trim: '#CBD5E1',
      cape: '#475569',
      helm: '#78716C',
      eye: '#F8FAFC',
      hair: '#78350F',
      hairShade: '#451A03',
    },
    warrior: {
      armor: '#3B82F6',
      trim: '#E2E8F0',
      cape: '#1D4ED8',
      helm: '#94A3B8',
      eye: '#FEF08A',
      hair: '#92400E',
      hairShade: '#451A03',
    },
    barbarian: {
      armor: '#9A3412',
      trim: '#FDBA74',
      cape: '#7C2D12',
      helm: '#78350F',
      eye: '#FDE047',
      hair: '#B45309',
      hairShade: '#78350F',
    },
    mage: {
      armor: '#6D28D9',
      trim: '#E9D5FF',
      cape: '#4C1D95',
      helm: '#5B21B6',
      eye: '#38BDF8',
      hair: '#E2E8F0',
      hairShade: '#94A3B8',
    },
    ranger: {
      armor: '#15803D',
      trim: '#BBF7D0',
      cape: '#166534',
      helm: '#14532D',
      eye: '#FEF08A',
      hair: '#D97706',
      hairShade: '#92400E',
    },
    paladin: {
      armor: '#CA8A04',
      trim: '#FEF9C3',
      cape: '#B45309',
      helm: '#EAB308',
      eye: '#FFFFFF',
      hair: '#FDE047',
      hairShade: '#CA8A04',
    },
    rogue: {
      armor: '#881337',
      trim: '#FDA4AF',
      cape: '#1E1B4B',
      helm: '#312E81',
      eye: '#FB7185',
      hair: '#1E293B',
      hairShade: '#0F172A',
    },
    necromancer: {
      armor: '#115E59',
      trim: '#5EEAD4',
      cape: '#134E4A',
      helm: '#0F172A',
      eye: '#2DD4BF',
      hair: '#CBD5E1',
      hairShade: '#64748B',
    },
  };
  const p = palette[classId] ?? palette.wanderer;
  const isFemale = gender === 'female';

  return (
    <svg
      viewBox="0 0 24 24"
      shapeRendering="crispEdges"
      className={className}
      aria-label={`Персонаж класса ${classId} (${isFemale ? 'женский' : 'мужской'})`}
    >
      {/* Ground shadow */}
      <rect x="6" y="21" width="12" height="2" fill="#000000" fillOpacity="0.42" />
      {/* Cape */}
      <rect x="6" y="10" width="2" height="9" fill={p.cape} />
      <rect x="5" y="13" width="1" height="6" fill={p.cape} />
      {/* Back Hair / Flowing Braid for Female Heroes */}
      {isFemale && (
        <>
          <rect x="7" y="6" width="2" height="6" fill={p.hairShade} />
          <rect x="15" y="6" width="2" height="6" fill={p.hairShade} />
          <rect x="6" y="9" width="2" height="5" fill={p.hair} />
          <rect x="15" y="9" width="1" height="4" fill={p.hair} />
        </>
      )}
      {/* Legs & Boots */}
      <rect x="9" y="16" width="2" height="4" fill="#334155" />
      <rect x="13" y="16" width="2" height="4" fill="#334155" />
      <rect x="8" y="19" width="3" height="2" fill="#1E1B18" />
      <rect x="13" y="19" width="3" height="2" fill="#1E1B18" />
      {/* Torso / Armor */}
      {isFemale ? (
        <>
          <rect x="9" y="10" width="6" height="5" fill={p.armor} />
          <rect x="8" y="14" width="8" height="2" fill={p.armor} />
          <rect x="11" y="10" width="2" height="6" fill={p.trim} />
          <rect x="9" y="13" width="6" height="1" fill="#1E293B" />
          <rect x="8" y="15" width="8" height="1" fill={p.trim} fillOpacity="0.65" />
        </>
      ) : (
        <>
          <rect x="8" y="10" width="8" height="6" fill={p.armor} />
          <rect x="11" y="10" width="2" height="6" fill={p.trim} />
          <rect x="8" y="14" width="8" height="1" fill="#1E293B" />
        </>
      )}
      {/* Head */}
      <rect x="9" y="5" width="6" height="5" fill="#F1C27D" />
      {/* Eyes & Facial Details */}
      <rect x="10" y="7" width="1" height="1" fill="#111827" />
      <rect x="13" y="7" width="1" height="1" fill="#111827" />
      {isFemale ? (
        <>
          {/* Soft lash pixel & warm blush accent */}
          <rect x="9" y="8" width="1" height="1" fill="#F4A28C" />
          <rect x="14" y="8" width="1" height="1" fill="#F4A28C" />
          {/* Side bangs framing face */}
          <rect x="8" y="6" width="1" height="4" fill={p.hair} />
          <rect x="15" y="6" width="1" height="4" fill={p.hair} />
        </>
      ) : (
        <>
          {/* Male sideburns / jawline shadow */}
          <rect x="9" y="6" width="1" height="1" fill={p.hairShade} />
          <rect x="14" y="6" width="1" height="1" fill={p.hairShade} />
          {(classId === 'barbarian' || classId === 'warrior' || classId === 'wanderer') && (
            <rect x="10" y="9" width="4" height="1" fill={p.hairShade} fillOpacity="0.7" />
          )}
        </>
      )}

      {/* Class-Specific Headgear */}
      {classId === 'mage' || classId === 'necromancer' ? (
        <>
          <rect x="7" y="5" width="10" height="1" fill={p.helm} />
          <rect x="9" y="3" width="6" height="2" fill={p.helm} />
          <rect x="10" y="1" width="4" height="2" fill={p.helm} />
          <rect x="11" y="4" width="2" height="1" fill={p.eye} />
        </>
      ) : classId === 'barbarian' ? (
        <>
          <rect x="8" y="4" width="8" height="2" fill={p.helm} />
          <rect x="6" y="2" width="2" height="2" fill="#FDE68A" />
          <rect x="16" y="2" width="2" height="2" fill="#FDE68A" />
          {isFemale && <rect x="11" y="4" width="2" height="1" fill={p.trim} />}
        </>
      ) : classId === 'ranger' || classId === 'rogue' ? (
        <>
          <rect x="8" y="4" width="8" height="2" fill={p.helm} />
          <rect x="8" y="6" width="1" height="3" fill={p.helm} />
          <rect x="15" y="6" width="1" height="3" fill={p.helm} />
        </>
      ) : (
        <>
          <rect x="8" y="4" width="8" height="2" fill={p.helm} />
          <rect x="11" y="2" width="2" height="2" fill={p.trim} />
          {isFemale && <rect x="9" y="5" width="6" height="1" fill={p.hair} />}
        </>
      )}

      {/* Class-Specific Weapon (right side) */}
      {classId === 'mage' || classId === 'necromancer' ? (
        <>
          <rect x="18" y="5" width="1" height="15" fill="#78350F" />
          <rect x="17" y="3" width="3" height="3" fill={p.eye} />
          <rect x="18" y="4" width="1" height="1" fill="#FFFFFF" />
        </>
      ) : classId === 'barbarian' ? (
        <>
          <rect x="18" y="5" width="1" height="14" fill="#78350F" />
          <rect x="16" y="5" width="5" height="4" fill="#CBD5E1" />
          <rect x="16" y="6" width="1" height="2" fill="#94A3B8" />
          <rect x="20" y="6" width="1" height="2" fill="#F8FAFC" />
        </>
      ) : classId === 'ranger' ? (
        <>
          <rect x="17" y="6" width="1" height="1" fill="#A16207" />
          <rect x="18" y="7" width="1" height="2" fill="#A16207" />
          <rect x="19" y="9" width="1" height="5" fill="#A16207" />
          <rect x="18" y="14" width="1" height="2" fill="#A16207" />
          <rect x="17" y="16" width="1" height="1" fill="#A16207" />
          <rect x="17" y="7" width="1" height="9" fill="#E2E8F0" fillOpacity="0.8" />
        </>
      ) : classId === 'rogue' ? (
        <>
          <rect x="17" y="11" width="1" height="4" fill="#E2E8F0" />
          <rect x="17" y="15" width="1" height="2" fill="#78350F" />
          <rect x="6" y="12" width="1" height="3" fill="#E2E8F0" />
        </>
      ) : (
        <>
          {/* Sword + Shield for Warrior/Paladin/Wanderer */}
          <rect x="18" y="5" width="2" height="9" fill={classId === 'paladin' ? '#FEF08A' : '#E2E8F0'} />
          <rect x="17" y="13" width="4" height="1" fill="#D4A853" />
          <rect x="18" y="14" width="2" height="2" fill="#78350F" />
          {(classId === 'warrior' || classId === 'paladin') && (
            <>
              <rect x="4" y="10" width="4" height="6" fill={p.trim} />
              <rect x="5" y="11" width="2" height="4" fill={p.armor} />
            </>
          )}
        </>
      )}
    </svg>
  );
}

/**
 * Custom 16-bit transparent pixel-art enemy & boss sprites for all 9 Eldoria adversaries.
 */
export const ENEMY_SPRITE_URLS: Record<string, string> = {
  goblin: '/assets/enemies/goblin.png',
  wolf: '/assets/enemies/wolf.png',
  ent: '/assets/enemies/ent.png',
  skeleton: '/assets/enemies/skeleton.png',
  witch: '/assets/enemies/witch.png',
  golem: '/assets/enemies/golem.png',
  ember_knight: '/assets/enemies/ember_knight.png',
  elemental: '/assets/enemies/elemental.png',
  dragon: '/assets/enemies/dragon.png',
};

/**
 * Custom 16-bit transparent pixel-art NPC sprites (5 active world NPCs + 10 town/zone NPCs).
 */
export const NPC_SPRITE_URLS: Record<string, string> = {
  npc_roland: '/assets/npcs/npc_roland.png',
  npc_torin: '/assets/npcs/npc_torin.png',
  npc_mira: '/assets/npcs/npc_mira.png',
  npc_lyra: '/assets/npcs/npc_lyra.png',
  npc_vane: '/assets/npcs/npc_vane.png',
  mayor: '/assets/npcs/mayor.png',
  innkeeper: '/assets/npcs/innkeeper.png',
  shopkeeper: '/assets/npcs/shopkeeper.png',
  priestess: '/assets/npcs/priestess.png',
  chronicler: '/assets/npcs/chronicler.png',
  bard: '/assets/npcs/bard.png',
  informant: '/assets/npcs/informant.png',
  artisan: '/assets/npcs/artisan.png',
  jeweler: '/assets/npcs/jeweler.png',
  relic_peddler: '/assets/npcs/relic_peddler.png',
  aman: '/assets/npcs/aman.png',
  shen: '/assets/npcs/shen.png',
  valmont: '/assets/npcs/valmont.png',
  finnick: '/assets/npcs/finnick.png',
  chow: '/assets/npcs/chow.png',
  krys: '/assets/npcs/krys.png',
  hero_yang: '/assets/npcs/hero_yang.png',
  el_toro: '/assets/npcs/el_toro.png',
  sir_super_moose: '/assets/npcs/sir_super_moose.png',
  windmill_watchman: '/assets/npcs/windmill_watchman.png',
  black_hand_mercenary: '/assets/npcs/black_hand_mercenary.png',
};

/**
 * Crisp 16-bit pixel-art NPC sprite using dedicated transparent PNG artwork
 * with automatic fallback to PixelHeroSprite.
 */
export function PixelNpcSprite({
  spriteKey,
  name,
  fallbackClassId = 'wanderer',
  fallbackGender = 'male',
  className = 'w-20 h-20',
}: {
  spriteKey: string;
  name?: string;
  fallbackClassId?: RpgClassId;
  fallbackGender?: RpgHeroGender;
  className?: string;
}) {
  const spriteUrl = NPC_SPRITE_URLS[spriteKey];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [spriteUrl]);

  if (spriteUrl && !imgFailed) {
    return (
      <img
        src={spriteUrl}
        alt={name ? `NPC ${name}` : `NPC ${spriteKey}`}
        draggable={false}
        onError={() => setImgFailed(true)}
        className={`${className} object-contain object-bottom select-none`}
        style={{ imageRendering: 'pixelated' }}
      />
    );
  }

  return (
    <PixelHeroSprite
      classId={fallbackClassId}
      gender={fallbackGender}
      className={className}
    />
  );
}

export function PixelEnemySprite({
  spriteKey,
  name,
  className = 'w-20 h-20',
}: {
  spriteKey: string;
  name?: string;
  className?: string;
}) {
  const spriteUrl = ENEMY_SPRITE_URLS[spriteKey];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [spriteUrl]);

  if (spriteUrl && !imgFailed) {
    return (
      <img
        src={spriteUrl}
        alt={name ? `Враг ${name}` : `Враг ${spriteKey}`}
        draggable={false}
        onError={() => setImgFailed(true)}
        className={`${className} object-contain object-bottom select-none`}
        style={{ imageRendering: 'pixelated' }}
      />
    );
  }

  switch (spriteKey) {
    case 'dragon':
      return (
        <svg viewBox="0 0 24 24" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="4" y="21" width="16" height="2" fill="#000" fillOpacity="0.45" />
          {/* Wings */}
          <rect x="14" y="4" width="7" height="6" fill="#7F1D1D" />
          <rect x="16" y="2" width="5" height="3" fill="#991B1B" />
          <rect x="15" y="6" width="5" height="2" fill="#EA580C" />
          {/* Body */}
          <rect x="7" y="11" width="10" height="7" fill="#991B1B" />
          <rect x="9" y="13" width="6" height="4" fill="#F97316" />
          {/* Head & Horns */}
          <rect x="4" y="6" width="7" height="5" fill="#B91C1C" />
          <rect x="8" y="4" width="2" height="2" fill="#FDE047" />
          <rect x="5" y="8" width="2" height="1" fill="#FEF08A" />
          <rect x="3" y="9" width="2" height="2" fill="#F97316" />
          {/* Legs */}
          <rect x="8" y="18" width="3" height="3" fill="#7F1D1D" />
          <rect x="14" y="18" width="3" height="3" fill="#7F1D1D" />
        </svg>
      );
    case 'skeleton':
    case 'ember_knight': {
      const dark = spriteKey === 'ember_knight';
      return (
        <svg viewBox="0 0 24 24" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="6" y="21" width="12" height="2" fill="#000" fillOpacity="0.4" />
          <rect x="9" y="4" width="6" height="5" fill={dark ? '#334155' : '#E2E8F0'} />
          <rect x="10" y="6" width="1" height="1" fill={dark ? '#F97316' : '#0F172A'} />
          <rect x="13" y="6" width="1" height="1" fill={dark ? '#F97316' : '#0F172A'} />
          <rect x="8" y="10" width="8" height="6" fill={dark ? '#1E293B' : '#94A3B8'} />
          <rect x="10" y="11" width="4" height="4" fill={dark ? '#EA580C' : '#F8FAFC'} />
          <rect x="9" y="16" width="2" height="5" fill={dark ? '#334155' : '#CBD5E1'} />
          <rect x="13" y="16" width="2" height="5" fill={dark ? '#334155' : '#CBD5E1'} />
          <rect x="4" y="6" width="2" height="10" fill={dark ? '#F97316' : '#CBD5E1'} />
        </svg>
      );
    }
    case 'golem':
    case 'ent': {
      const isEnt = spriteKey === 'ent';
      return (
        <svg viewBox="0 0 24 24" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="5" y="21" width="14" height="2" fill="#000" fillOpacity="0.45" />
          <rect x="6" y="6" width="12" height="10" fill={isEnt ? '#5C4033' : '#475569'} />
          <rect x="8" y="4" width="8" height="3" fill={isEnt ? '#15803D' : '#64748B'} />
          <rect x="9" y="9" width="2" height="2" fill={isEnt ? '#FACC15' : '#38BDF8'} />
          <rect x="13" y="9" width="2" height="2" fill={isEnt ? '#FACC15' : '#38BDF8'} />
          <rect x="3" y="9" width="3" height="8" fill={isEnt ? '#4A3228' : '#334155'} />
          <rect x="18" y="9" width="3" height="8" fill={isEnt ? '#4A3228' : '#334155'} />
          <rect x="7" y="16" width="4" height="5" fill={isEnt ? '#3E2723' : '#334155'} />
          <rect x="13" y="16" width="4" height="5" fill={isEnt ? '#3E2723' : '#334155'} />
        </svg>
      );
    }
    case 'witch':
    case 'elemental': {
      const isElem = spriteKey === 'elemental';
      return (
        <svg viewBox="0 0 24 24" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="7" y="21" width="10" height="2" fill="#000" fillOpacity="0.35" />
          <rect x="8" y="9" width="8" height="10" fill={isElem ? '#EA580C' : '#3B0764'} />
          <rect x="10" y="11" width="4" height="6" fill={isElem ? '#FACC15' : '#2DD4BF'} />
          <rect x="9" y="4" width="6" height="5" fill={isElem ? '#F97316' : '#86EFAC'} />
          <rect x="10" y="6" width="1" height="1" fill="#FEF08A" />
          <rect x="13" y="6" width="1" height="1" fill="#FEF08A" />
          {!isElem && <rect x="7" y="3" width="10" height="2" fill="#1E1B4B" />}
        </svg>
      );
    }
    case 'wolf':
      return (
        <svg viewBox="0 0 24 24" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="5" y="20" width="14" height="2" fill="#000" fillOpacity="0.4" />
          <rect x="6" y="12" width="12" height="5" fill="#475569" />
          <rect x="4" y="9" width="6" height="5" fill="#64748B" />
          <rect x="5" y="7" width="2" height="2" fill="#334155" />
          <rect x="5" y="11" width="1" height="1" fill="#FACC15" />
          <rect x="17" y="10" width="3" height="2" fill="#64748B" />
          <rect x="7" y="17" width="2" height="4" fill="#334155" />
          <rect x="15" y="17" width="2" height="4" fill="#334155" />
        </svg>
      );
    default:
      // Goblin scout
      return (
        <svg viewBox="0 0 24 24" shapeRendering="crispEdges" className={className} aria-hidden="true">
          <rect x="7" y="21" width="10" height="2" fill="#000" fillOpacity="0.4" />
          <rect x="6" y="8" width="2" height="2" fill="#4ADE80" />
          <rect x="16" y="8" width="2" height="2" fill="#4ADE80" />
          <rect x="8" y="7" width="8" height="5" fill="#22C55E" />
          <rect x="9" y="9" width="2" height="1" fill="#FEF08A" />
          <rect x="13" y="9" width="2" height="1" fill="#FEF08A" />
          <rect x="9" y="12" width="6" height="5" fill="#78350F" />
          <rect x="9" y="17" width="2" height="4" fill="#15803D" />
          <rect x="13" y="17" width="2" height="4" fill="#15803D" />
          <rect x="4" y="10" width="2" height="8" fill="#CBD5E1" />
        </svg>
      );
  }
}

export function PixelEquipIcon({
  iconKey,
  className = 'w-8 h-8',
}: {
  iconKey: string;
  className?: string;
}) {
  if (iconKey.startsWith('sword')) {
    const blade =
      iconKey === 'sword_legendary'
        ? '#F97316'
        : iconKey === 'sword_holy'
          ? '#FDE047'
          : '#E2E8F0';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="11" y="2" width="3" height="3" fill={blade} />
        <rect x="9" y="4" width="3" height="3" fill={blade} />
        <rect x="7" y="6" width="3" height="3" fill={blade} />
        <rect x="5" y="8" width="3" height="3" fill={blade} />
        <rect x="3" y="8" width="2" height="2" fill="#D4A853" />
        <rect x="6" y="11" width="2" height="2" fill="#D4A853" />
        <rect x="3" y="11" width="3" height="3" fill="#78350F" />
      </svg>
    );
  }
  if (iconKey.startsWith('axe')) {
    const steel = iconKey === 'axe_epic' ? '#F43F5E' : '#CBD5E1';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="7" y="2" width="2" height="12" fill="#92400E" />
        <rect x="3" y="3" width="4" height="5" fill={steel} />
        <rect x="9" y="3" width="4" height="5" fill={steel} />
        <rect x="4" y="4" width="2" height="3" fill="#F8FAFC" />
      </svg>
    );
  }
  if (iconKey.startsWith('staff')) {
    const orb =
      iconKey === 'staff_legendary'
        ? '#F97316'
        : iconKey === 'staff_dark'
          ? '#2DD4BF'
          : '#A78BFA';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="7" y="5" width="2" height="9" fill="#78350F" />
        <rect x="5" y="2" width="6" height="4" fill={orb} />
        <rect x="7" y="3" width="2" height="2" fill="#FFFFFF" />
      </svg>
    );
  }
  if (iconKey.startsWith('bow')) {
    const wood = iconKey === 'bow_epic' ? '#C084FC' : '#B45309';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="5" y="2" width="2" height="2" fill={wood} />
        <rect x="7" y="4" width="2" height="2" fill={wood} />
        <rect x="8" y="6" width="2" height="4" fill={wood} />
        <rect x="7" y="10" width="2" height="2" fill={wood} />
        <rect x="5" y="12" width="2" height="2" fill={wood} />
        <rect x="5" y="4" width="1" height="8" fill="#E2E8F0" />
        <rect x="4" y="7" width="8" height="1" fill="#FDE047" />
      </svg>
    );
  }
  if (iconKey.startsWith('dagger')) {
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="10" y="3" width="3" height="2" fill="#FDA4AF" />
        <rect x="8" y="5" width="3" height="3" fill="#E2E8F0" />
        <rect x="6" y="8" width="2" height="2" fill="#94A3B8" />
        <rect x="4" y="10" width="3" height="3" fill="#4C1D95" />
      </svg>
    );
  }
  if (iconKey.startsWith('shield')) {
    const body =
      iconKey === 'shield_legendary'
        ? '#DC2626'
        : iconKey === 'shield_holy'
          ? '#EAB308'
          : '#3B82F6';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="3" y="2" width="10" height="7" fill={body} />
        <rect x="4" y="9" width="8" height="3" fill={body} />
        <rect x="6" y="12" width="4" height="2" fill={body} />
        <rect x="7" y="4" width="2" height="6" fill="#FEF08A" />
        <rect x="5" y="6" width="6" height="2" fill="#FEF08A" />
      </svg>
    );
  }
  if (iconKey.startsWith('tome')) {
    const cover = iconKey === 'tome_dark' ? '#0F766E' : '#6D28D9';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="3" y="2" width="10" height="12" fill={cover} />
        <rect x="4" y="3" width="1" height="10" fill="#FDE68A" />
        <rect x="7" y="5" width="4" height="4" fill="#FDE68A" />
        <rect x="8" y="6" width="2" height="2" fill={cover} />
      </svg>
    );
  }
  if (iconKey.startsWith('armor')) {
    const main =
      iconKey === 'armor_plate'
        ? '#94A3B8'
        : iconKey === 'armor_robe'
          ? '#6D28D9'
          : iconKey === 'armor_dark_robe'
            ? '#0F766E'
            : iconKey === 'armor_fur'
              ? '#9A3412'
              : iconKey === 'armor_shadow'
                ? '#312E81'
                : '#78716C';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="3" y="3" width="10" height="4" fill={main} />
        <rect x="5" y="7" width="6" height="6" fill={main} />
        <rect x="7" y="4" width="2" height="8" fill="#FDE68A" />
      </svg>
    );
  }
  if (iconKey.startsWith('helm')) {
    const main =
      iconKey === 'helm_crown'
        ? '#FBBF24'
        : iconKey === 'helm_horned'
          ? '#B45309'
          : iconKey === 'helm_hood'
            ? '#15803D'
            : '#94A3B8';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="4" y="4" width="8" height="7" fill={main} />
        <rect x="6" y="7" width="4" height="2" fill="#0F172A" />
        {iconKey === 'helm_horned' && (
          <>
            <rect x="2" y="2" width="2" height="3" fill="#FEF3C7" />
            <rect x="12" y="2" width="2" height="3" fill="#FEF3C7" />
          </>
        )}
      </svg>
    );
  }
  if (iconKey.startsWith('food')) {
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="3" y="6" width="10" height="5" fill="#B45309" />
        <rect x="4" y="5" width="8" height="2" fill="#D97706" />
        <rect x="4" y="7" width="8" height="3" fill="#F59E0B" />
        <rect x="6" y="6" width="1" height="2" fill="#FEF3C7" />
        <rect x="9" y="6" width="1" height="2" fill="#FEF3C7" />
        <rect x="3" y="11" width="10" height="1" fill="#78350F" />
      </svg>
    );
  }
  if (iconKey.startsWith('potion')) {
    const liquid =
      iconKey === 'potion_sun'
        ? '#FBBF24'
        : iconKey === 'potion_vigor'
          ? '#38BDF8'
          : '#F97316';
    const highlight =
      iconKey === 'potion_sun'
        ? '#FEF9C3'
        : iconKey === 'potion_vigor'
          ? '#BAE6FD'
          : '#FED7AA';
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="6" y="2" width="4" height="2" fill="#92400E" />
        <rect x="5" y="4" width="6" height="2" fill="#CBD5E1" />
        <rect x="4" y="6" width="8" height="7" fill="#E2E8F0" />
        <rect x="5" y="7" width="6" height="5" fill={liquid} />
        <rect x="6" y="8" width="2" height="2" fill={highlight} />
        <rect x="5" y="13" width="6" height="1" fill="#94A3B8" />
      </svg>
    );
  }
  // Amulet / Ring
  const gem =
    iconKey === 'amulet_dragon'
      ? '#EF4444'
      : iconKey === 'ring_holy'
        ? '#FBBF24'
        : '#F59E0B';
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="5" y="2" width="6" height="2" fill="#D4A853" />
      <rect x="4" y="4" width="2" height="3" fill="#D4A853" />
      <rect x="10" y="4" width="2" height="3" fill="#D4A853" />
      <rect x="5" y="7" width="6" height="6" fill={gem} />
      <rect x="7" y="8" width="2" height="2" fill="#FEF9C3" />
    </svg>
  );
}
