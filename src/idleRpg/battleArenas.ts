import type { LocationDefinition, RpgArenaBiome } from '../types/idleRpg.ts';

export interface BattleArenaDefinition {
  id: string;
  biome: RpgArenaBiome;
  name: string;
  backdropUrl: string;
  /** Subtle filter for atmospheric palette variants while preserving crisp pixel art. */
  imageFilter?: string;
  /** Soft top/bottom atmospheric edge tint keeping the central 70% battleground clean and flat. */
  ambientOverlayCss?: string;
  accentHex: string;
}

export const RPG_ARENA_BIOME_LABELS: Readonly<Record<RpgArenaBiome, string>> = {
  forest: 'Лесная арена',
  snow: 'Снежная арена',
  field: 'Полевая арена',
  lava: 'Лавовая арена',
  dungeon: 'Арена подземелья',
};

const IMG_FOREST_GLADE = '/src/assets/images/arena_forest_glade_1797591943771.webp';
const IMG_FOREST_RUINS = '/src/assets/images/arena_forest_ruins_1797591946050.webp';
const IMG_SNOW_PASS = '/src/assets/images/arena_snow_pass_1797591948077.webp';
const IMG_MEADOW_FIELD = '/src/assets/images/arena_meadow_field_1797591947897.webp';
const IMG_LAVA_CALDERA = '/src/assets/images/arena_lava_caldera_1797591948842.webp';
const IMG_DUNGEON_CRYPT = '/src/assets/images/arena_dungeon_crypt_1797591948973.webp';

export const RPG_BATTLE_ARENAS: readonly BattleArenaDefinition[] = [
  // FOREST (Лес) — 3 variants
  {
    id: 'forest_glade',
    biome: 'forest',
    name: 'Лесная поляна',
    backdropUrl: IMG_FOREST_GLADE,
    accentHex: '#22C55E',
  },
  {
    id: 'forest_ruins',
    biome: 'forest',
    name: 'Каменная прогалина рощи',
    backdropUrl: IMG_FOREST_RUINS,
    accentHex: '#4ADE80',
  },
  {
    id: 'forest_twilight',
    biome: 'forest',
    name: 'Сумеречная чаща',
    backdropUrl: IMG_FOREST_GLADE,
    imageFilter: 'hue-rotate(24deg) brightness(0.84) contrast(1.08)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(16, 42, 48, 0.34) 0%, rgba(16, 42, 48, 0.0) 20%, rgba(16, 42, 48, 0.0) 80%, rgba(8, 22, 26, 0.42) 100%)',
    accentHex: '#2DD4BF',
  },

  // SNOW (Снежная) — 3 variants
  {
    id: 'snow_pass',
    biome: 'snow',
    name: 'Снежный перевал',
    backdropUrl: IMG_SNOW_PASS,
    accentHex: '#7DD3FC',
  },
  {
    id: 'snow_aurora',
    biome: 'snow',
    name: 'Долина северного сияния',
    backdropUrl: IMG_SNOW_PASS,
    imageFilter: 'hue-rotate(-18deg) saturate(1.18) brightness(0.92)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(45, 212, 191, 0.22) 0%, rgba(15, 23, 42, 0.0) 22%, rgba(15, 23, 42, 0.0) 80%, rgba(14, 116, 144, 0.22) 100%)',
    accentHex: '#38BDF8',
  },
  {
    id: 'snow_dusk',
    biome: 'snow',
    name: 'Морозные сумерки',
    backdropUrl: IMG_SNOW_PASS,
    imageFilter: 'hue-rotate(34deg) brightness(0.86) contrast(1.06)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(99, 102, 241, 0.24) 0%, rgba(15, 23, 42, 0.0) 20%, rgba(15, 23, 42, 0.0) 82%, rgba(30, 27, 75, 0.32) 100%)',
    accentHex: '#A5B4FC',
  },

  // FIELD (Поле) — 3 variants
  {
    id: 'field_meadow',
    biome: 'field',
    name: 'Солнечный луг',
    backdropUrl: IMG_MEADOW_FIELD,
    accentHex: '#EAB308',
  },
  {
    id: 'field_sunset',
    biome: 'field',
    name: 'Закатная степь',
    backdropUrl: IMG_MEADOW_FIELD,
    imageFilter: 'hue-rotate(-16deg) saturate(1.16) brightness(0.9)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(194, 65, 12, 0.24) 0%, rgba(0, 0, 0, 0) 22%, rgba(0, 0, 0, 0) 80%, rgba(67, 20, 7, 0.3) 100%)',
    accentHex: '#F97316',
  },
  {
    id: 'field_dawn',
    biome: 'field',
    name: 'Рассветное поле',
    backdropUrl: IMG_MEADOW_FIELD,
    imageFilter: 'hue-rotate(28deg) saturate(0.88) brightness(0.94)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(56, 189, 248, 0.18) 0%, rgba(0, 0, 0, 0) 20%, rgba(0, 0, 0, 0) 82%, rgba(20, 83, 45, 0.24) 100%)',
    accentHex: '#84CC16',
  },

  // LAVA (Лавовая) — 3 variants
  {
    id: 'lava_caldera',
    biome: 'lava',
    name: 'Обсидиановая кальдера',
    backdropUrl: IMG_LAVA_CALDERA,
    accentHex: '#F97316',
  },
  {
    id: 'lava_ember',
    biome: 'lava',
    name: 'Раскалённый разлом',
    backdropUrl: IMG_LAVA_CALDERA,
    imageFilter: 'hue-rotate(-14deg) saturate(1.25) brightness(0.94)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(220, 38, 38, 0.24) 0%, rgba(0, 0, 0, 0) 20%, rgba(0, 0, 0, 0) 80%, rgba(234, 88, 12, 0.28) 100%)',
    accentHex: '#EF4444',
  },
  {
    id: 'lava_ash',
    biome: 'lava',
    name: 'Пепельное плато',
    backdropUrl: IMG_LAVA_CALDERA,
    imageFilter: 'saturate(0.72) brightness(0.88) contrast(1.12)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(120, 53, 15, 0.22) 0%, rgba(0, 0, 0, 0) 18%, rgba(0, 0, 0, 0) 82%, rgba(28, 25, 23, 0.36) 100%)',
    accentHex: '#FB923C',
  },

  // DUNGEON (Подземелье) — 3 variants
  {
    id: 'dungeon_crypt',
    biome: 'dungeon',
    name: 'Каменный зал крипты',
    backdropUrl: IMG_DUNGEON_CRYPT,
    accentHex: '#94A3B8',
  },
  {
    id: 'dungeon_sunken',
    biome: 'dungeon',
    name: 'Затопленные плиты руин',
    backdropUrl: IMG_DUNGEON_CRYPT,
    imageFilter: 'hue-rotate(155deg) saturate(1.1) brightness(0.9)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(14, 116, 144, 0.26) 0%, rgba(0, 0, 0, 0) 20%, rgba(0, 0, 0, 0) 80%, rgba(8, 47, 73, 0.34) 100%)',
    accentHex: '#38BDF8',
  },
  {
    id: 'dungeon_sanctum',
    biome: 'dungeon',
    name: 'Древний рунический зал',
    backdropUrl: IMG_FOREST_RUINS,
    imageFilter: 'hue-rotate(120deg) saturate(0.82) brightness(0.86) contrast(1.1)',
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(76, 29, 149, 0.25) 0%, rgba(0, 0, 0, 0) 20%, rgba(0, 0, 0, 0) 80%, rgba(30, 27, 75, 0.34) 100%)',
    accentHex: '#A78BFA',
  },
];

export const RPG_BATTLE_ARENA_MAP: Readonly<Record<string, BattleArenaDefinition>> =
  Object.fromEntries(RPG_BATTLE_ARENAS.map((arena) => [arena.id, arena]));

export function getBattleArenaById(id: string | null | undefined): BattleArenaDefinition | null {
  if (!id) return null;
  return RPG_BATTLE_ARENA_MAP[id] ?? null;
}

export function getArenasForBiome(biome: RpgArenaBiome): BattleArenaDefinition[] {
  return RPG_BATTLE_ARENAS.filter((arena) => arena.biome === biome);
}

/**
 * Resolves the appropriate battle arena biome for any built-in or custom location.
 */
export function resolveLocationArenaBiome(
  location: Pick<LocationDefinition, 'id' | 'name' | 'description' | 'locationKind' | 'arenaBiome'>
): RpgArenaBiome {
  if (location.arenaBiome) {
    return location.arenaBiome;
  }

  const haystack = `${location.id} ${location.name} ${location.description ?? ''}`.toLowerCase();

  if (/(снег|снеж|лед|ледян|мороз|зим|вьюг|snow|frost|ice|glacier|tundra)/i.test(haystack)) {
    return 'snow';
  }
  if (/(лав|вулкан|пепел|пепельн|обсидиан|магм|огн|жерл|lava|volcan|ashen|magma|ember|inferno)/i.test(haystack)) {
    return 'lava';
  }
  if (/(поле|луг|степ|равнин|пашн|тракт|дорог|field|meadow|plain|steppe|prairie)/i.test(haystack)) {
    return 'field';
  }
  if (/(лес|рощ|чащ|бор|древ|дерев|гриб|forest|grove|wood|glade)/i.test(haystack)) {
    return 'forest';
  }
  if (/(подзем|руин|крипт|пещер|катакомб|гробниц|склеп|башн|зал|dungeon|ruin|crypt|cave|vault)/i.test(haystack)) {
    return 'dungeon';
  }

  if (location.locationKind === 'dungeon') return 'dungeon';
  if (location.locationKind === 'wilds') return 'forest';
  return 'field';
}

/**
 * Picks an arena for the location: reuses `existingArenaId` if it belongs to the same location biome
 * so returning to combat without leaving the general location always loads the exact same arena.
 */
export function resolveStickyBattleArena(
  location: Pick<LocationDefinition, 'id' | 'name' | 'description' | 'locationKind' | 'arenaBiome'>,
  existingArenaId: string | null | undefined,
  randomFn: () => number = Math.random
): BattleArenaDefinition {
  const biome = resolveLocationArenaBiome(location);
  const pool = getArenasForBiome(biome);
  if (existingArenaId) {
    const existing = pool.find((a) => a.id === existingArenaId);
    if (existing) {
      return existing;
    }
  }
  const safePool = pool.length > 0 ? pool : RPG_BATTLE_ARENAS;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, randomFn())) * safePool.length);
  return safePool[idx] ?? safePool[0];
}

/**
 * Picks a random battle arena from all available raid arenas across every biome,
 * avoiding repeating `excludeArenaId` back-to-back when more than one arena exists.
 */
export function pickRandomBattleArena(
  excludeArenaId?: string | null,
  randomFn: () => number = Math.random
): BattleArenaDefinition {
  const candidates =
    excludeArenaId && RPG_BATTLE_ARENAS.length > 1
      ? RPG_BATTLE_ARENAS.filter((arena) => arena.id !== excludeArenaId)
      : RPG_BATTLE_ARENAS;
  const safePool = candidates.length > 0 ? candidates : RPG_BATTLE_ARENAS;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, randomFn())) * safePool.length);
  return safePool[idx] ?? safePool[0];
}

