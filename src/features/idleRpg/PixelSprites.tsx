import React, { useEffect, useState } from 'react';
import type { RpgClassId, RpgHeroGender } from '../../types/idleRpg';
import {
  UGOLYOK_V2_MAID_IDLE_URL,
  UGOLYOK_V2_MAID_WALK_URLS,
} from '../dev/ugolyokAssets';

/**
 * Custom 16-bit transparent pixel-art hero sprites for all 8 RPG classes × 2 genders.
 */
export const HERO_SPRITE_URLS: Record<RpgClassId, Record<RpgHeroGender, string>> = {
  wanderer: {
    male: '/assets/heroes/wanderer_male.png',
    female: '/assets/heroes/wanderer_female.png',
  },
  warrior: {
    male: '/assets/heroes/warrior_male.png?v=2',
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

function buildEightWalkUrls(heroKey: string, version = 1): readonly string[] {
  return [1, 2, 3, 4, 5, 6, 7, 8].map(
    (n) => `/assets/heroes/${heroKey}_walk_${n}.png?v=${version}`
  );
}

export const HERO_WALK_FRAME_URLS: Readonly<
  Partial<Record<RpgClassId, Partial<Record<RpgHeroGender, readonly string[]>>>>
> = {
  wanderer: {
    male: buildEightWalkUrls('wanderer_male'),
    female: buildEightWalkUrls('wanderer_female'),
  },
  warrior: {
    male: [
      '/assets/heroes/warrior_male_walk_1.png?v=2', // 1: wide stride, sword UP
      '/assets/heroes/warrior_male_walk_5.png?v=2', // 2: planted recoil, sword MID
      '/assets/heroes/warrior_male_walk_7.png?v=2', // 3: planted low, sword LOW
      '/assets/heroes/warrior_male_walk_3.png?v=2', // 4: wide stride, sword LOW
      '/assets/heroes/warrior_male_walk_4.png?v=2', // 5: bent-knee pass, sword UP
      '/assets/heroes/warrior_male_walk_6.png?v=2', // 6: high knee lift, sword UP
      '/assets/heroes/warrior_male_walk_8.png?v=2', // 7: push-off swing, sword UP
      '/assets/heroes/warrior_male_walk_2.png?v=2', // 8: neutral recover, sword UP
    ],
    female: buildEightWalkUrls('warrior_female'),
  },
  barbarian: {
    male: buildEightWalkUrls('barbarian_male'),
    female: buildEightWalkUrls('barbarian_female'),
  },
  mage: {
    male: buildEightWalkUrls('mage_male'),
    female: buildEightWalkUrls('mage_female'),
  },
  ranger: {
    male: buildEightWalkUrls('ranger_male'),
    female: buildEightWalkUrls('ranger_female'),
  },
  paladin: {
    male: buildEightWalkUrls('paladin_male'),
    female: buildEightWalkUrls('paladin_female'),
  },
  rogue: {
    male: buildEightWalkUrls('rogue_male'),
    female: buildEightWalkUrls('rogue_female'),
  },
  necromancer: {
    male: buildEightWalkUrls('necromancer_male'),
    female: buildEightWalkUrls('necromancer_female'),
  },
};

const WARRIOR_MALE_WALK_BOB_CLASSES = [
  'translate-y-0',
  'translate-y-[1.5%]',
  'translate-y-[1.5%]',
  'translate-y-0',
  '-translate-y-[1%]',
  '-translate-y-[2%]',
  '-translate-y-[1%]',
  'translate-y-0',
] as const;

export function hasHeroWalkFrames(
  classId: RpgClassId,
  gender: RpgHeroGender = 'male'
): boolean {
  const frames = HERO_WALK_FRAME_URLS[classId]?.[gender];
  return Boolean(frames && frames.length > 0);
}

/**
 * Crisp 16-bit pixel-art hero sprite adapting to equipment-derived class and gender.
 * Uses transparent PNG character artwork with optional frame-by-frame walk cycle
 * and automatic fallback to inline pixel SVG.
 */
export function PixelHeroSprite({
  classId,
  gender = 'male',
  className = 'w-20 h-20',
  isWalking = false,
}: {
  classId: RpgClassId;
  gender?: RpgHeroGender;
  className?: string;
  isWalking?: boolean;
}) {
  const spriteUrl = HERO_SPRITE_URLS[classId]?.[gender] ?? HERO_SPRITE_URLS.wanderer.male;
  const walkFrames = HERO_WALK_FRAME_URLS[classId]?.[gender];
  const [imgFailed, setImgFailed] = useState(false);
  const [walkFrameFailed, setWalkFrameFailed] = useState(false);
  const [walkFrameIdx, setWalkFrameIdx] = useState(0);
  const [prefersReduced, setPrefersReduced] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setWalkFrameFailed(false);
    setWalkFrameIdx(0);
  }, [spriteUrl]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReduced(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, []);

  const hasWalkCycle = Boolean(walkFrames && walkFrames.length > 0) && !walkFrameFailed;
  const showWalkCycle = isWalking && hasWalkCycle && !prefersReduced;

  useEffect(() => {
    if (!showWalkCycle || !walkFrames || walkFrames.length === 0) {
      setWalkFrameIdx(0);
      return;
    }
    setWalkFrameIdx(0);
    const frameIntervalMs = walkFrames.length >= 8 ? 90 : 145;
    const timer = window.setInterval(() => {
      setWalkFrameIdx((prev) => (prev + 1) % walkFrames.length);
    }, frameIntervalMs);
    return () => window.clearInterval(timer);
  }, [showWalkCycle, walkFrames]);

  const altLabel = `Персонаж класса ${classId} (${gender === 'female' ? 'женский' : 'мужской'})`;

  if (!imgFailed) {
    if (walkFrames && walkFrames.length > 0 && !walkFrameFailed) {
      const activeFrameIdx = walkFrameIdx % walkFrames.length;
      // Only warrior_male uses bespoke baseline-locked frames needing CSS vertical bob;
      // procedural 8-frame cycles already bake smooth stride bobbing into each PNG.
      const useWarriorMaleBob =
        classId === 'warrior' &&
        gender === 'male' &&
        walkFrames.length === WARRIOR_MALE_WALK_BOB_CLASSES.length;
      return (
        <span className={`relative inline-block ${className} select-none`}>
          <img
            src={spriteUrl}
            alt={altLabel}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`w-full h-full object-contain object-bottom select-none pointer-events-none ${
              showWalkCycle ? 'opacity-0' : 'opacity-100'
            }`}
            style={{ imageRendering: 'pixelated' }}
          />
          {walkFrames.map((frameUrl, idx) => (
            <img
              key={frameUrl}
              src={frameUrl}
              alt=""
              aria-hidden="true"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setWalkFrameFailed(true)}
              className={`absolute inset-0 w-full h-full object-contain object-bottom select-none pointer-events-none ${
                useWarriorMaleBob ? WARRIOR_MALE_WALK_BOB_CLASSES[idx] : ''
              } ${
                showWalkCycle && activeFrameIdx === idx ? 'opacity-100' : 'opacity-0'
              }`}
              style={{ imageRendering: 'pixelated' }}
            />
          ))}
        </span>
      );
    }

    return (
      <img
        src={spriteUrl}
        alt={altLabel}
        draggable={false}
        referrerPolicy="no-referrer"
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
  bandit_cutthroat: '/assets/enemies/bandit_cutthroat.png',
  bandit_brute: '/assets/enemies/bandit_brute.png',
  bandit_crossbow: '/assets/enemies/bandit_crossbow.png',
  gnome_brawler: '/assets/enemies/gnome_brawler.png',
  gnome_pitchfork: '/assets/enemies/gnome_pitchfork.png',
  gnome_elder: '/assets/enemies/gnome_elder.png',
  aman_radiant_boss: '/assets/npcs/aman.png',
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
  astrologer_selena: '/assets/npcs/astrologer_selena.png',
  registrar_helga: '/assets/npcs/registrar_helga.png',
  horologist_gideon: '/assets/npcs/horologist_gideon.png',
  treasurer_clara: '/assets/npcs/treasurer_clara.png',
  bathkeeper_nerissa: '/assets/npcs/bathkeeper_nerissa.png',
  gladiator_marcus: '/assets/npcs/gladiator_marcus.png',
  virtuosa_amelia: '/assets/npcs/virtuosa_amelia.png',
  gatekeeper_kaelen: '/assets/npcs/gatekeeper_kaelen.png',
  herald_bramwell: '/assets/npcs/herald_bramwell.png',
  courier_iris: '/assets/npcs/courier_iris.png',
  gardener_fiona: '/assets/npcs/gardener_fiona.png',
  lamplighter_tobias: '/assets/npcs/lamplighter_tobias.png',
  hidden_cat_npc: '/assets/npcs/hidden_cat_npc.png',
  rogue_detective: '/assets/npcs/rogue_detective.png',
  maid_snezhok: '/assets/npcs/maid_snezhok.png',
  maid_ugolyok: UGOLYOK_V2_MAID_IDLE_URL,
  captive_gnome: '/assets/npcs/captive_gnome_npc.png',
};

export const NPC_WALK_FRAME_URLS: Readonly<Record<string, readonly string[]>> = {
  maid_snezhok: [
    '/assets/npcs/maid_snezhok_walk_1.png?v=2',
    '/assets/npcs/maid_snezhok_walk_2.png?v=2',
    '/assets/npcs/maid_snezhok_walk_3.png?v=2',
    '/assets/npcs/maid_snezhok_walk_4.png?v=2',
  ],
  maid_ugolyok: UGOLYOK_V2_MAID_WALK_URLS,
};

export function hasNpcWalkFrames(spriteKey: string): boolean {
  const frames = NPC_WALK_FRAME_URLS[spriteKey];
  return Boolean(frames && frames.length > 0);
}

/**
 * Crisp 16-bit pixel-art NPC sprite using dedicated transparent PNG artwork
 * with optional frame-by-frame walk cycle and automatic fallback to PixelHeroSprite.
 */
export function PixelNpcSprite({
  spriteKey,
  name,
  fallbackClassId = 'wanderer',
  fallbackGender = 'male',
  className = 'w-20 h-20',
  isWalking = false,
}: {
  spriteKey: string;
  name?: string;
  fallbackClassId?: RpgClassId;
  fallbackGender?: RpgHeroGender;
  className?: string;
  isWalking?: boolean;
}) {
  const spriteUrl = NPC_SPRITE_URLS[spriteKey];
  const walkFrames = NPC_WALK_FRAME_URLS[spriteKey];
  const [imgFailed, setImgFailed] = useState(false);
  const [walkFrameFailed, setWalkFrameFailed] = useState(false);
  const [walkFrameIdx, setWalkFrameIdx] = useState(0);
  const [prefersReduced, setPrefersReduced] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setWalkFrameFailed(false);
    setWalkFrameIdx(0);
  }, [spriteUrl]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReduced(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, []);

  const hasWalkCycle = Boolean(walkFrames && walkFrames.length > 0) && !walkFrameFailed;
  const showWalkCycle = isWalking && hasWalkCycle && !prefersReduced;

  useEffect(() => {
    if (!showWalkCycle || !walkFrames || walkFrames.length === 0) {
      setWalkFrameIdx(0);
      return;
    }
    setWalkFrameIdx(0);
    const timer = window.setInterval(() => {
      setWalkFrameIdx((prev) => (prev + 1) % walkFrames.length);
    }, 145);
    return () => window.clearInterval(timer);
  }, [showWalkCycle, walkFrames]);

  const altLabel = name ? `NPC ${name}` : `NPC ${spriteKey}`;

  if (spriteUrl && !imgFailed) {
    if (walkFrames && walkFrames.length > 0 && !walkFrameFailed) {
      const activeFrameIdx = walkFrameIdx % walkFrames.length;
      return (
        <span className={`relative inline-block ${className} select-none`}>
          <img
            src={spriteUrl}
            alt={altLabel}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`w-full h-full object-contain object-bottom select-none pointer-events-none ${
              showWalkCycle ? 'opacity-0' : 'opacity-100'
            }`}
            style={{ imageRendering: 'pixelated' }}
          />
          {walkFrames.map((frameUrl, idx) => (
            <img
              key={frameUrl}
              src={frameUrl}
              alt=""
              aria-hidden="true"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setWalkFrameFailed(true)}
              className={`absolute inset-0 w-full h-full object-contain object-bottom select-none pointer-events-none ${
                showWalkCycle && activeFrameIdx === idx ? 'opacity-100' : 'opacity-0'
              }`}
              style={{ imageRendering: 'pixelated' }}
            />
          ))}
        </span>
      );
    }

    return (
      <img
        src={spriteUrl}
        alt={altLabel}
        draggable={false}
        referrerPolicy="no-referrer"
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
    const isRadiantBoss = spriteKey === 'aman_radiant_boss';
    return (
      <img
        src={spriteUrl}
        alt={name ? `Враг ${name}` : `Враг ${spriteKey}`}
        draggable={false}
        onError={() => setImgFailed(true)}
        className={`${className} object-contain object-bottom select-none ${
          isRadiantBoss ? 'animate-pulse' : ''
        }`}
        style={{
          imageRendering: 'pixelated',
          ...(isRadiantBoss
            ? {
                filter:
                  'brightness(1.22) contrast(1.08) drop-shadow(0 0 12px rgba(251, 191, 36, 0.95)) drop-shadow(0 0 26px rgba(167, 139, 250, 0.85))',
              }
            : undefined),
        }}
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

/**
 * High-detail 32-bit transparent Eldoria pixel-art icons for all equipment & consumables.
 */
export const ITEM_ICON_URLS: Readonly<Record<string, string>> = {
  // Weapons
  sword: '/assets/items/sword.png',
  sword_holy: '/assets/items/sword_holy.png',
  sword_legendary: '/assets/items/sword_legendary.png',
  axe: '/assets/items/axe.png',
  axe_epic: '/assets/items/axe_epic.png',
  dagger: '/assets/items/dagger.png',
  dagger_shadow: '/assets/items/dagger_shadow.png',
  staff: '/assets/items/staff.png',
  staff_dark: '/assets/items/staff_dark.png',
  staff_legendary: '/assets/items/staff_legendary.png',
  bow: '/assets/items/bow.png',
  bow_epic: '/assets/items/bow_epic.png',
  // Offhand
  shield: '/assets/items/shield.png',
  shield_holy: '/assets/items/shield_holy.png',
  shield_legendary: '/assets/items/shield_legendary.png',
  tome: '/assets/items/tome.png',
  tome_dark: '/assets/items/tome_dark.png',
  // Armor
  armor_leather: '/assets/items/armor_leather.png',
  armor_fur: '/assets/items/armor_fur.png',
  armor_robe: '/assets/items/armor_robe.png',
  armor_plate: '/assets/items/armor_plate.png',
  armor_shadow: '/assets/items/armor_shadow.png',
  armor_dark_robe: '/assets/items/armor_dark_robe.png',
  // Helms
  helm_hood: '/assets/items/helm_hood.png',
  helm_iron: '/assets/items/helm_iron.png',
  helm_crown: '/assets/items/helm_crown.png',
  helm_horned: '/assets/items/helm_horned.png',
  // Accessories
  amulet_amber: '/assets/items/amulet_amber.png',
  ring_holy: '/assets/items/ring_holy.png',
  amulet_dragon: '/assets/items/amulet_dragon.png',
  // Consumables
  food_bread: '/assets/items/food_bread.png',
  potion_cleanse: '/assets/items/potion_cleanse.png',
  potion_ale: '/assets/items/potion_ale.png',
  potion_power: '/assets/items/potion_power.png',
  potion_vigor: '/assets/items/potion_vigor.png',
  potion_sun: '/assets/items/potion_sun.png',
};

export function PixelEquipIcon({
  iconKey,
  className = 'w-8 h-8',
}: {
  iconKey: string;
  className?: string;
}) {
  const spriteUrl = ITEM_ICON_URLS[iconKey];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [spriteUrl]);

  if (spriteUrl && !imgFailed) {
    return (
      <img
        src={spriteUrl}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setImgFailed(true)}
        className={`${className} object-contain select-none [image-rendering:pixelated] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]`}
      />
    );
  }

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
          : iconKey === 'potion_cleanse'
            ? '#10B981'
            : iconKey === 'potion_power'
              ? '#EF4444'
              : '#F97316';
    const highlight =
      iconKey === 'potion_sun'
        ? '#FEF9C3'
        : iconKey === 'potion_vigor'
          ? '#BAE6FD'
          : iconKey === 'potion_cleanse'
            ? '#A7F3D0'
            : iconKey === 'potion_power'
              ? '#FECACA'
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
