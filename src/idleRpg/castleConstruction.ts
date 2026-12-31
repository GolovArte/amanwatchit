import type { CastleMaterialId, CastleMaterialsStockDTO } from '../types/idleRpg';

export const CASTLE_MATERIAL_IDS: readonly CastleMaterialId[] = [
  'wood',
  'metal',
  'stone',
  'luxury',
];

export interface CastleMaterialMeta {
  id: CastleMaterialId;
  name: string;
  shortName: string;
  description: string;
  usageHint: string;
  sourcesHint: string;
  accentHex: string;
  borderClass: string;
  bgClass: string;
  textClass: string;
}

export const CASTLE_MATERIAL_META: Readonly<Record<CastleMaterialId, CastleMaterialMeta>> = {
  wood: {
    id: 'wood',
    name: 'Древесина',
    shortName: 'Древесина',
    description: 'Выдержанный элдорийский дуб для балок, перекрытий, дверей и мебели замка.',
    usageHint: 'Основа каркаса всех новых помещений замка.',
    sourcesHint: 'Бои и стычки, задания, покупка',
    accentHex: '#D98A46',
    borderClass: 'border-[#D98A46]/45',
    bgClass: 'bg-[#281A0F]/85',
    textClass: 'text-[#F6C48D]',
  },
  metal: {
    id: 'metal',
    name: 'Металл',
    shortName: 'Металл',
    description: 'Кованое железо и сталь для петель, решёток, оружейных стоек и укреплений.',
    usageHint: 'Необходим для печей, стоек в оружейной и замков сокровищницы.',
    sourcesHint: 'Бои и стычки, задания, покупка',
    accentHex: '#94A3B8',
    borderClass: 'border-[#94A3B8]/45',
    bgClass: 'bg-[#171E29]/85',
    textClass: 'text-[#CBD5E1]',
  },
  stone: {
    id: 'stone',
    name: 'Камень',
    shortName: 'Камень',
    description: 'Тёсаный крепостной камень для сводов, прочных стен и очагов.',
    usageHint: 'Обеспечивает прочность кухонной печи, оружейной и хранилища.',
    sourcesHint: 'Бои и стычки, задания, покупка',
    accentHex: '#A8A29E',
    borderClass: 'border-[#A8A29E]/45',
    bgClass: 'bg-[#1E1D1B]/85',
    textClass: 'text-[#E7E5E4]',
  },
  luxury: {
    id: 'luxury',
    name: 'Роскошь',
    shortName: 'Роскошь',
    description: 'Бархат, позолота, хрусталь и редкие декоративные материалы для знатных покоев.',
    usageHint: 'Требуется для отделки престижных комнат высшего уровня.',
    sourcesHint: 'Бои и стычки, задания, покупка',
    accentHex: '#EAB308',
    borderClass: 'border-[#EAB308]/50',
    bgClass: 'bg-[#2A210B]/85',
    textClass: 'text-[#FDE047]',
  },
};

export const EMPTY_CASTLE_MATERIALS: Readonly<CastleMaterialsStockDTO> = {
  wood: 0,
  metal: 0,
  stone: 0,
  luxury: 0,
};

/** Rooms available immediately when the player unlocks the castle. */
export const CASTLE_INITIAL_UNLOCKED_ROOM_IDS = [
  'castle_garden_baths',
  'castle_bedroom',
  'castle_living_room',
  'castle_command_room',
] as const;

export const CASTLE_INITIAL_UNLOCKED_ROOMS_INFO: readonly {
  roomId: string;
  name: string;
  locationHint: string;
}[] = [
  {
    roomId: 'castle_garden_baths',
    name: 'Бани в саду',
    locationHint: '1-й этаж, налево',
  },
  {
    roomId: 'castle_bedroom',
    name: 'Спальня (2-й этаж)',
    locationHint: '2-й этаж замка',
  },
  {
    roomId: 'castle_living_room',
    name: 'Гостиная с камином',
    locationHint: '1-й этаж, направо',
  },
  {
    roomId: 'castle_command_room',
    name: 'Командная комната',
    locationHint: '1-й этаж, справа под лестницей',
  },
];

export type CastleBuildableRoomId =
  | 'castle_kitchen'
  | 'castle_mushroom_cellar'
  | 'castle_armory'
  | 'castle_training_hall'
  | 'castle_forge'
  | 'castle_library'
  | 'castle_map_room'
  | 'castle_alchemy_lab'
  | 'castle_treasury'
  | 'castle_observatory';

export interface CastleRoomBlueprint {
  roomId: CastleBuildableRoomId;
  order: number;
  name: string;
  locationHint: string;
  description: string;
  backdropUrl: string;
  prerequisiteRoomId: CastleBuildableRoomId | null;
  minHeroLevel: number;
  goldCost: number;
  materials: CastleMaterialsStockDTO;
  buildDurationSeconds: number;
}

/** Ordered sequential progression of buildable castle rooms. */
export const CASTLE_CONSTRUCTION_BLUEPRINTS: readonly CastleRoomBlueprint[] = [
  {
    roomId: 'castle_kitchen',
    order: 1,
    name: 'Кухня',
    locationHint: 'Вход из гостиной с камином',
    description:
      'Тёплая замковая кухня с большой каменной печью, медным котлом, сушёными травами и кладовой для сытных застолий.',
    backdropUrl: '/src/assets/images/castle_kitchen_1797786022513.webp',
    prerequisiteRoomId: null,
    minHeroLevel: 3,
    goldCost: 250,
    materials: {
      wood: 25,
      stone: 20,
      metal: 10,
      luxury: 0,
    },
    buildDurationSeconds: 1800,
  },
  {
    roomId: 'castle_mushroom_cellar',
    order: 2,
    name: 'Грибница',
    locationHint: 'Погреб за кухней',
    description:
      'Сырой светящийся грот с редкими съедобными и магическими грибами, которые пойдут как на кухню, так и в алхимические отвары.',
    backdropUrl: '/src/assets/images/castle_mushroom_cellar_1797877518678.webp',
    prerequisiteRoomId: 'castle_kitchen',
    minHeroLevel: 4,
    goldCost: 320,
    materials: {
      wood: 20,
      stone: 30,
      metal: 10,
      luxury: 0,
    },
    buildDurationSeconds: 2400,
  },
  {
    roomId: 'castle_armory',
    order: 3,
    name: 'Оружейная',
    locationHint: 'Вход из бань в саду',
    description:
      'Укреплённый арсенал со стойками для клинков, парадными латами, верстаком для заточки и щитами с гербами.',
    backdropUrl: '/src/assets/images/castle_armory_1797786024447.webp',
    prerequisiteRoomId: 'castle_mushroom_cellar',
    minHeroLevel: 5,
    goldCost: 500,
    materials: {
      wood: 35,
      stone: 45,
      metal: 40,
      luxury: 10,
    },
    buildDurationSeconds: 3600,
  },
  {
    roomId: 'castle_training_hall',
    order: 4,
    name: 'Тренировочный зал',
    locationHint: 'Вход из оружейной (дверь справа)',
    description:
      'Просторный зал с манекенами для отработки ударов, мишенями для лучников и стойками с учебным оружием для отряда.',
    backdropUrl: '/src/assets/images/castle_training_hall_1797877158167.webp',
    prerequisiteRoomId: 'castle_armory',
    minHeroLevel: 6,
    goldCost: 600,
    materials: {
      wood: 45,
      stone: 35,
      metal: 25,
      luxury: 10,
    },
    buildDurationSeconds: 4500,
  },
  {
    roomId: 'castle_forge',
    order: 5,
    name: 'Кузница',
    locationHint: 'Вход из оружейной (арка слева)',
    description:
      'Жаркая замковая кузня с пылающим горном, тяжёлой наковальней, мехами и закалочной бочкой для ковки клинков и доспехов.',
    backdropUrl: '/src/assets/images/castle_forge_1797877155168.webp',
    prerequisiteRoomId: 'castle_training_hall',
    minHeroLevel: 7,
    goldCost: 750,
    materials: {
      wood: 30,
      stone: 60,
      metal: 55,
      luxury: 10,
    },
    buildDurationSeconds: 5400,
  },
  {
    roomId: 'castle_library',
    order: 6,
    name: 'Библиотека',
    locationHint: '2-й этаж, лестница из спальни',
    description:
      'Высокий дубовый зал с витражными окнами, редкими гримуарами, свитками и тихим столом для изучения древних хроник.',
    backdropUrl: '/src/assets/images/castle_library_1797877155769.webp',
    prerequisiteRoomId: 'castle_forge',
    minHeroLevel: 8,
    goldCost: 850,
    materials: {
      wood: 65,
      stone: 40,
      metal: 20,
      luxury: 25,
    },
    buildDurationSeconds: 6300,
  },
  {
    roomId: 'castle_map_room',
    order: 7,
    name: 'Зал карты',
    locationHint: 'Вход из библиотеки',
    description:
      'Стратегический кабинет с огромной картой Элдории, глобусами, армиллярной сферой и резным дубовым столом для походов.',
    backdropUrl: '/src/assets/images/castle_map_room_1797877156258.webp',
    prerequisiteRoomId: 'castle_library',
    minHeroLevel: 9,
    goldCost: 950,
    materials: {
      wood: 50,
      stone: 45,
      metal: 25,
      luxury: 35,
    },
    buildDurationSeconds: 7200,
  },
  {
    roomId: 'castle_alchemy_lab',
    order: 8,
    name: 'Алхимическая лаборатория',
    locationHint: 'Вход из грибницы',
    description:
      'Тайный каменный свод с медным аламбиком, кипящим котлом, связками редких трав и полками светящихся зелий.',
    backdropUrl: '/src/assets/images/castle_alchemy_lab_1797877155059.webp',
    prerequisiteRoomId: 'castle_map_room',
    minHeroLevel: 10,
    goldCost: 1100,
    materials: {
      wood: 40,
      stone: 55,
      metal: 50,
      luxury: 40,
    },
    buildDurationSeconds: 8100,
  },
  {
    roomId: 'castle_treasury',
    order: 9,
    name: 'Сокровищница',
    locationHint: '1-й этаж Большого зала, дверь под лестницей',
    description:
      'Надёжное каменное хранилище под сводами Большого зала с коваными решётками и роскошной отделкой для золота и реликвий.',
    backdropUrl: '/src/assets/images/castle_treasury_1797786023315.webp',
    prerequisiteRoomId: 'castle_alchemy_lab',
    minHeroLevel: 12,
    goldCost: 1300,
    materials: {
      wood: 45,
      stone: 80,
      metal: 70,
      luxury: 50,
    },
    buildDurationSeconds: 9000,
  },
  {
    roomId: 'castle_observatory',
    order: 10,
    name: 'Обсерватория',
    locationHint: 'Верхняя башня над библиотекой',
    description:
      'Купольная башня под ночным небом с большим латунным телескопом, моделью планет и звёздными атласами Элдории.',
    backdropUrl: '/src/assets/images/castle_observatory_1797877157160.webp',
    prerequisiteRoomId: 'castle_treasury',
    minHeroLevel: 14,
    goldCost: 1600,
    materials: {
      wood: 55,
      stone: 85,
      metal: 75,
      luxury: 65,
    },
    buildDurationSeconds: 10800,
  },
];

export const CASTLE_BLUEPRINT_MAP: Readonly<Record<CastleBuildableRoomId, CastleRoomBlueprint>> =
  CASTLE_CONSTRUCTION_BLUEPRINTS.reduce(
    (acc, bp) => {
      acc[bp.roomId] = bp;
      return acc;
    },
    {} as Record<CastleBuildableRoomId, CastleRoomBlueprint>
  );

export function isCastleBuildableRoomId(value: unknown): value is CastleBuildableRoomId {
  return (
    value === 'castle_kitchen' ||
    value === 'castle_mushroom_cellar' ||
    value === 'castle_armory' ||
    value === 'castle_training_hall' ||
    value === 'castle_forge' ||
    value === 'castle_library' ||
    value === 'castle_map_room' ||
    value === 'castle_alchemy_lab' ||
    value === 'castle_treasury' ||
    value === 'castle_observatory'
  );
}

export function getCastleRoomBlueprint(roomId: string): CastleRoomBlueprint | null {
  return isCastleBuildableRoomId(roomId) ? CASTLE_BLUEPRINT_MAP[roomId] : null;
}

export function isCastleRoomUnlocked(
  roomId: string | null | undefined,
  unlockedRoomIds?: readonly string[] | null
): boolean {
  if (!roomId || roomId === 'overview') return true;
  if ((CASTLE_INITIAL_UNLOCKED_ROOM_IDS as readonly string[]).includes(roomId)) {
    return true;
  }
  if (!isCastleBuildableRoomId(roomId)) {
    return true;
  }
  return Boolean(unlockedRoomIds?.includes(roomId));
}

export function formatCastleDurationLabel(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0 && mins > 0) return `${hours} ч ${mins} мин`;
  if (hours > 0) return `${hours} ч`;
  if (mins > 0) return `${mins} мин`;
  return `${secs} сек`;
}

export function formatCastleCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}
