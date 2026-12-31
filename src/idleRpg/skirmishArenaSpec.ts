import type { RpgArenaBiome } from '../types/idleRpg.ts';

export interface SkirmishFormationSlot {
  /** Horizontal percentage (0–100) relative to the skirmish battlefield width. */
  x: number;
  /** Vertical percentage (0–100) relative to the skirmish battlefield height. */
  y: number;
}

export interface SkirmishArenaPromptParams {
  biomeName: string;
  settingDescription: string;
  foregroundGround: string;
  midGroundFeature: string;
  farHorizonLandmark: string;
  edgeProps: string;
  lightingMood: string;
  palette: string;
}

export interface SkirmishArenaDefinition {
  id: string;
  name: string;
  biome: RpgArenaBiome | 'courtyard';
  /** Served URL to the 4:3 JRPG over-the-shoulder skirmish arena backdrop. */
  backdropUrl: string;
  /** CSS object-position alignment to preserve horizon & ground alignment across screen sizes. */
  objectPosition: string;
  /** Subtle optional CSS filter for atmospheric palette variants. */
  imageFilter?: string;
  /** Soft edge gradient keeping HUD banners legible without washing out the arena center. */
  ambientOverlayCss: string;
  accentHex: string;
  /** Exact structured prompt parameters saved for reproducing/evolving this arena style. */
  generationParams: SkirmishArenaPromptParams;
  /** Exact full prompt used to generate this backdrop. */
  generationPrompt: string;
  /** Optional formation slot overrides if an arena differs slightly from the canonical spec. */
  enemySlotsByCount?: Readonly<Record<1 | 2 | 3 | 4, readonly SkirmishFormationSlot[]>>;
  playerSlotsByCount?: Readonly<Record<1 | 2 | 3 | 4, readonly SkirmishFormationSlot[]>>;
}

/**
 * Canonical camera, layout, and art-direction specification for all Eldoria JRPG skirmish arenas.
 *
 * Every future skirmish arena generated from this spec shares identical over-the-shoulder
 * one-point perspective so player sprites (foreground, seen from behind) and enemy sprites
 * (upper-mid terrace, facing camera) always stand grounded on the floor with zero clipping.
 */
export const SKIRMISH_ARENA_PERSPECTIVE_SPEC = {
  specVersion: '1.0.0',
  cameraModel: 'jrpg_over_the_shoulder_one_point' as const,
  /** Recommended generation aspect ratio for tall skirmish arenas (min-h 860–1000px). */
  aspectRatio: '4:3' as const,
  canonicalWidth: 1408,
  canonicalHeight: 1056,
  objectFit: 'cover' as const,
  objectPosition: 'center bottom' as const,
  /** Approximate vanishing point of the converging ground lines (percentage of frame). */
  vanishingPointPct: { x: 50, y: 39 },
  /** Vertical composition bands (0% = top edge, 100% = bottom edge). */
  verticalBandsPct: {
    skyAndCanopy: { top: 0, bottom: 38 },
    horizonWallOrArch: { top: 35, bottom: 42 },
    enemyStandingTerrace: { top: 38, bottom: 52 },
    centralSparringAisle: { top: 52, bottom: 68 },
    playerStandingDeck: { top: 68, bottom: 96 },
    foregroundFloorEdge: { top: 94, bottom: 100 },
  },
  /** Horizontal clear corridor where ground must remain flat & obstacle-free. */
  safeCorridorXPct: {
    farEnemyLine: { left: 28, right: 72 },
    midArena: { left: 20, right: 80 },
    foregroundPlayerDeck: { left: 12, right: 88 },
  },
  /** Outer framing zones for depth cues (parapets, trees, pillars, torches, racks). */
  outerFramingMarginsXPct: {
    leftMax: 14,
    rightMin: 86,
  },
  /** Canonical formation coordinates aligned to this 4:3 perspective spec. */
  enemySlotsByCount: {
    1: [{ x: 50, y: 40 }],
    2: [
      { x: 40, y: 41 },
      { x: 60, y: 40 },
    ],
    3: [
      { x: 34, y: 42 },
      { x: 50, y: 39 },
      { x: 66, y: 42 },
    ],
    4: [
      { x: 31, y: 43 },
      { x: 44, y: 39 },
      { x: 57, y: 39 },
      { x: 70, y: 43 },
    ],
  } as Readonly<Record<1 | 2 | 3 | 4, readonly SkirmishFormationSlot[]>>,
  playerSlotsByCount: {
    1: [{ x: 36, y: 78 }],
    2: [
      { x: 26, y: 80 },
      { x: 52, y: 76 },
    ],
    3: [
      { x: 19, y: 81 },
      { x: 43, y: 76 },
      { x: 65, y: 80 },
    ],
    4: [
      { x: 15, y: 82 },
      { x: 34, y: 76 },
      { x: 53, y: 76 },
      { x: 70, y: 82 },
    ],
  } as Readonly<Record<1 | 2 | 3 | 4, readonly SkirmishFormationSlot[]>>,
  artStyle:
    'Crisp detailed 32-bit HD-2D medieval fantasy pixel art matching Eldoria painterly RPG aesthetic with rich pixel clusters and subtle dithering',
  strictExclusions: [
    'no people',
    'no heroes',
    'no enemies',
    'no monsters',
    'no animals',
    'no text',
    'no HUD',
    'no menus',
    'no frame borders',
    'no watermarks',
    'no foreground center obstacles',
  ] as const,
} as const;

/**
 * Generates a perspective-locked image prompt for any future Eldoria skirmish arena
 * using `SKIRMISH_ARENA_PERSPECTIVE_SPEC`.
 */
export function buildSkirmishArenaPrompt(params: SkirmishArenaPromptParams): string {
  return [
    `${SKIRMISH_ARENA_PERSPECTIVE_SPEC.artStyle} JRPG battle background of ${params.settingDescription} (${params.biomeName}), completely empty with zero characters and zero UI.`,
    `Exact behind-the-party over-the-shoulder JRPG battle camera perspective: low-elevated camera looking straight forward across a wide receding battleground toward a distant horizon line positioned high in the upper third of the frame.`,
    `Strong one-point linear perspective: ${params.foregroundGround} fill the wide flat bottom foreground (bottom 30 percent of frame), converging cleanly toward smaller distant ground tiles in the upper-middle enemy terrace with ${params.midGroundFeature} in the open center.`,
    `Keep the entire central 80 percent of the floor completely flat, open, and unobstructed for combat sprites to stand on.`,
    `Push atmospheric framing props strictly to the far left and far right outer edges (less than 12 percent from each edge): ${params.edgeProps} receding in perspective.`,
    `Beyond the far back edge of the arena stands ${params.farHorizonLandmark} under ${params.lightingMood}.`,
    `Palette: ${params.palette}.`,
    `Strictly ${SKIRMISH_ARENA_PERSPECTIVE_SPEC.strictExclusions.join(', ')}.`,
  ].join(' ');
}

const TRAINING_COURTYARD_PARAMS: SkirmishArenaPromptParams = {
  biomeName: 'Тренировочный двор Элдории',
  settingDescription: 'an ancient stone training courtyard in Eldoria',
  foregroundGround: 'large weathered warm-sandstone flagstones and mossy cobbles',
  midGroundFeature: 'a faint worn stone sparring circle',
  farHorizonLandmark:
    'a low weathered stone archway and dark shadowed pine and oak forest canopy',
  edgeProps:
    'low mossy medieval stone parapet walls, weathered wooden practice weapon racks, ancient oak trunks, and warm flickering iron lantern braziers',
  lightingMood: 'a soft misty golden-hour medieval sky with gentle diagonal sunbeams',
  palette:
    'rich Eldoria HD-2D pixel-art palette of mossy forest greens, warm sandstone ochre, slate stone shadows, and soft golden light',
};

const CARAVAN_BAZAAR_PARAMS: SkirmishArenaPromptParams = {
  biomeName: 'Караван диковинок · Ярмарка Перекрёстка',
  settingDescription:
    'a moonlit roadside caravan bazaar clearing at Crossroads Sanctuary with subtle winter evening atmosphere',
  foregroundGround: 'wide flat compacted dirt road, worn warm cobbles, and light frost patches',
  midGroundFeature: 'faint wagon wheel ruts and an open lantern-lit clearing',
  farHorizonLandmark:
    'a weathered wooden caravan palisade archway and moonlit misty silhouettes of pines',
  edgeProps:
    'ornate covered merchant relic wagons, purple and gold striped bazaar tent awnings, stacked wooden supply crates, hanging warm amber oil lanterns, and snow-dusted pine branches',
  lightingMood: 'a deep indigo twilight sky with a glowing pale moon and warm lantern glow',
  palette:
    'deep twilight indigo, violet caravan velvet, warm amber lantern gold, weathered oak wood, cool moonlit stone, and subtle winter frost highlights',
};

const MEDIEVAL_SEWERS_PARAMS: SkirmishArenaPromptParams = {
  biomeName: 'Средневековая канализация',
  settingDescription:
    'an atmospheric vaulted medieval stone sewer cistern and wide underground stone bridge causeway',
  foregroundGround:
    'wide flat damp mossy grey cobblestone and carved sandstone flagstones',
  midGroundFeature:
    'a slightly worn flat circular brass-and-stone drain manhole medallion flush with the floor',
  farHorizonLandmark:
    'a grand vaulted medieval stone sewer archway with a heavy rusted iron portcullis gate, misty cool blue-green haze beyond the bars, and a faint shaft of pale moonlight streaming diagonally from an overhead iron ceiling grate',
  edgeProps:
    'narrow shallow greenish-teal sewer water gutters, massive mossy vaulted brick-and-stone sewer walls and arches, heavy rusted iron drain grates, mossy wooden barrels and stacked crates, hanging warm amber iron oil lanterns, and flickering wall torches mounted on stone pillars',
  lightingMood:
    'cool moonlit mist through an overhead grate contrasted with warm flickering amber wall torchlight',
  palette:
    'mossy slate grey, damp limestone, weathered brick, murky emerald-teal edge water, warm flickering amber torch gold, cool pale moonlit mist, and dark umber shadows',
};

const FOREST_CLEARING_PARAMS: SkirmishArenaPromptParams = {
  biomeName: 'Битва в лесу',
  settingDescription:
    'a secluded ancient enchanted medieval forest clearing',
  foregroundGround:
    'wide flat packed earthen forest path blended with soft moss patches, flat scattered leaves, and embedded weathered stone slabs',
  midGroundFeature:
    'a faint natural ring of moss and flat stones flush with the ground',
  farHorizonLandmark:
    'two colossal arched oak trees revealing a misty winding woodland path and ancient mossy stone shrine ruins bathed in soft golden sunbeams through the dense emerald canopy',
  edgeProps:
    'massive ancient mossy oak and tall pine trunks with overhanging leafy canopy branches, gnarled surface roots, mossy boulders, fallen hollow logs, small ferns, glowing woodland mushrooms, and rustic wooden hanging lantern posts',
  lightingMood:
    'soft golden sunbeams streaming diagonally through a misty emerald forest canopy with warm floating fireflies',
  palette:
    'rich deep forest emerald, mossy olive green, warm sunlit ochre-gold shafts, weathered bark umber, slate boulder grey, and cool misty teal-green depth shadows',
};

const MIRRORED_DEN_HALL_PARAMS: SkirmishArenaPromptParams = {
  biomeName: 'Зал очага · Скрытый замок',
  settingDescription: 'an eerie gothic castle fireplace gallery hall with antique wall frames',
  foregroundGround: 'wide flat dark weathered oak floorboards and a worn crimson-and-gold carpet runner',
  midGroundFeature: 'a faint flat stone hearth mosaic flush with the floor',
  farHorizonLandmark:
    'a grand carved medieval stone gothic fireplace with glowing orange embers and flickering flames flanked by tall dark stone walls',
  edgeProps:
    'tall gothic dark stone pillars, antique gilded picture frames on shadowed stone walls, tall flickering wrought-iron candelabras, and heavy burgundy drapes',
  lightingMood: 'warm blazing hearth firelight contrasted with eerie midnight-violet chamber shadows',
  palette:
    'deep charcoal stone, rich dark walnut wood, antique gold leaf, crimson carpet accents, blazing amber hearth firelight, and eerie indigo shadows',
};

const OBSERVATORY_BOSS_HALL_PARAMS: SkirmishArenaPromptParams = {
  biomeName: 'Большая обсерватория · Глобус мира',
  settingDescription: 'a grand cosmic gothic astronomical observatory boss chamber',
  foregroundGround: 'wide flat polished midnight-slate marble slabs inlaid with glowing golden brass zodiac lines',
  midGroundFeature: 'a glowing circular golden compass rose flush with the floor',
  farHorizonLandmark:
    'a colossal luminous glowing planetary globe suspended inside massive golden brass armillary rings beneath a vast starry midnight dome sky',
  edgeProps:
    'tall gothic dark stone observatory columns, gleaming brass astronomical telescopes, ornate celestial braziers with blue-gold flame, and tall curved starry glass arches',
  lightingMood: 'ethereal violet-and-gold aurora starlight radiating from the giant planetary globe',
  palette:
    'deep cosmic midnight indigo, obsidian marble, antique gleaming brass gold, radiant cyan-blue planetary glow, and mystic violet starlight',
};

export const IMG_SKIRMISH_TRAINING_COURTYARD =
  '/src/assets/images/skirmish_training_courtyard_1797694685746.webp';

export const IMG_SKIRMISH_CARAVAN_BAZAAR =
  '/src/assets/images/skirmish_caravan_bazaar_1797774557738.webp';

export const IMG_SKIRMISH_MEDIEVAL_SEWERS =
  '/src/assets/images/skirmish_medieval_sewers_1797798456433.webp';

export const IMG_SKIRMISH_FOREST_BATTLE =
  '/src/assets/images/skirmish_forest_battle_1797799017153.webp';

export const IMG_SKIRMISH_MIRRORED_DEN =
  '/src/assets/images/skirmish_mirrored_den_arena_1797936392398.webp';

export const IMG_SKIRMISH_OBSERVATORY_BOSS =
  '/src/assets/images/skirmish_observatory_boss_arena_1797941736048.webp';

export const SKIRMISH_ARENA_REGISTRY: readonly SkirmishArenaDefinition[] = [
  {
    id: 'test_training_courtyard',
    name: 'Тренировочный двор Элдории',
    biome: 'courtyard',
    backdropUrl: IMG_SKIRMISH_TRAINING_COURTYARD,
    objectPosition: SKIRMISH_ARENA_PERSPECTIVE_SPEC.objectPosition,
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(15, 23, 42, 0.24) 0%, rgba(15, 23, 42, 0.0) 20%, rgba(15, 23, 42, 0.0) 78%, rgba(11, 13, 20, 0.34) 100%)',
    accentHex: '#D4A853',
    generationParams: TRAINING_COURTYARD_PARAMS,
    generationPrompt: buildSkirmishArenaPrompt(TRAINING_COURTYARD_PARAMS),
  },
  {
    id: 'crossroads_caravan_bazaar',
    name: 'Караван диковинок · Ярмарка Перекрёстка',
    biome: 'courtyard',
    backdropUrl: IMG_SKIRMISH_CARAVAN_BAZAAR,
    objectPosition: SKIRMISH_ARENA_PERSPECTIVE_SPEC.objectPosition,
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(12, 10, 26, 0.28) 0%, rgba(12, 10, 26, 0.0) 20%, rgba(12, 10, 26, 0.0) 78%, rgba(10, 10, 18, 0.38) 100%)',
    accentHex: '#A78BFA',
    generationParams: CARAVAN_BAZAAR_PARAMS,
    generationPrompt: buildSkirmishArenaPrompt(CARAVAN_BAZAAR_PARAMS),
  },
  {
    id: 'medieval_sewers',
    name: 'Средневековая канализация',
    biome: 'dungeon',
    backdropUrl: IMG_SKIRMISH_MEDIEVAL_SEWERS,
    objectPosition: SKIRMISH_ARENA_PERSPECTIVE_SPEC.objectPosition,
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(6, 16, 20, 0.28) 0%, rgba(6, 16, 20, 0.0) 20%, rgba(6, 16, 20, 0.0) 78%, rgba(6, 12, 16, 0.36) 100%)',
    accentHex: '#2DD4BF',
    generationParams: MEDIEVAL_SEWERS_PARAMS,
    generationPrompt: buildSkirmishArenaPrompt(MEDIEVAL_SEWERS_PARAMS),
  },
  {
    id: 'forest_clearing',
    name: 'Битва в лесу · Древняя поляна',
    biome: 'forest',
    backdropUrl: IMG_SKIRMISH_FOREST_BATTLE,
    objectPosition: SKIRMISH_ARENA_PERSPECTIVE_SPEC.objectPosition,
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(8, 22, 16, 0.26) 0%, rgba(8, 22, 16, 0.0) 20%, rgba(8, 22, 16, 0.0) 78%, rgba(8, 16, 12, 0.36) 100%)',
    accentHex: '#4ADE80',
    generationParams: FOREST_CLEARING_PARAMS,
    generationPrompt: buildSkirmishArenaPrompt(FOREST_CLEARING_PARAMS),
    enemySlotsByCount: {
      1: [{ x: 50, y: 46.5 }],
      2: [
        { x: 40, y: 47.5 },
        { x: 60, y: 46.5 },
      ],
      3: [
        { x: 34, y: 48.5 },
        { x: 50, y: 45.5 },
        { x: 66, y: 48.5 },
      ],
      4: [
        { x: 30, y: 49.5 },
        { x: 44, y: 45.5 },
        { x: 57, y: 45.5 },
        { x: 70, y: 49.5 },
      ],
    },
  },
  {
    id: 'mirrored_den_hall',
    name: 'Зал очага · Скрытый замок',
    biome: 'dungeon',
    backdropUrl: IMG_SKIRMISH_MIRRORED_DEN,
    objectPosition: SKIRMISH_ARENA_PERSPECTIVE_SPEC.objectPosition,
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(10, 6, 18, 0.28) 0%, rgba(10, 6, 18, 0.0) 20%, rgba(10, 6, 18, 0.0) 78%, rgba(12, 8, 10, 0.38) 100%)',
    accentHex: '#F59E0B',
    generationParams: MIRRORED_DEN_HALL_PARAMS,
    generationPrompt: buildSkirmishArenaPrompt(MIRRORED_DEN_HALL_PARAMS),
  },
  {
    id: 'observatory_boss_hall',
    name: 'Большая обсерватория · Глобус мира',
    biome: 'dungeon',
    backdropUrl: IMG_SKIRMISH_OBSERVATORY_BOSS,
    objectPosition: SKIRMISH_ARENA_PERSPECTIVE_SPEC.objectPosition,
    ambientOverlayCss:
      'linear-gradient(180deg, rgba(6, 10, 26, 0.30) 0%, rgba(6, 10, 26, 0.0) 22%, rgba(6, 10, 26, 0.0) 78%, rgba(5, 8, 20, 0.40) 100%)',
    accentHex: '#38BDF8',
    generationParams: OBSERVATORY_BOSS_HALL_PARAMS,
    generationPrompt: buildSkirmishArenaPrompt(OBSERVATORY_BOSS_HALL_PARAMS),
    enemySlotsByCount: {
      1: [{ x: 50, y: 44 }],
      2: [
        { x: 40, y: 43 },
        { x: 60, y: 42 },
      ],
      3: [
        { x: 24, y: 46 },
        { x: 50, y: 42 },
        { x: 76, y: 46 },
      ],
      4: [
        { x: 31, y: 45 },
        { x: 44, y: 41 },
        { x: 57, y: 41 },
        { x: 70, y: 45 },
      ],
    },
  },
];

export const SKIRMISH_ARENA_MAP: Readonly<Record<string, SkirmishArenaDefinition>> =
  Object.fromEntries(SKIRMISH_ARENA_REGISTRY.map((arena) => [arena.id, arena]));

export const DEFAULT_SANDBOX_SKIRMISH_ARENA: SkirmishArenaDefinition = SKIRMISH_ARENA_REGISTRY[0];

export function getSkirmishArenaById(
  id: string | null | undefined
): SkirmishArenaDefinition | null {
  if (!id) return null;
  return SKIRMISH_ARENA_MAP[id] ?? null;
}

export function getCanonicalSkirmishFormationSlots(
  count: number,
  side: 'player' | 'enemy',
  arena?: SkirmishArenaDefinition | null
): readonly SkirmishFormationSlot[] {
  const safeCount = Math.max(1, Math.min(4, count)) as 1 | 2 | 3 | 4;
  if (side === 'enemy') {
    return (
      arena?.enemySlotsByCount?.[safeCount] ??
      SKIRMISH_ARENA_PERSPECTIVE_SPEC.enemySlotsByCount[safeCount]
    );
  }
  return (
    arena?.playerSlotsByCount?.[safeCount] ??
    SKIRMISH_ARENA_PERSPECTIVE_SPEC.playerSlotsByCount[safeCount]
  );
}
