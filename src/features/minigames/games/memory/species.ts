import type { DinoMemorySpecies } from './types';

export const MEMORY_CARD_BACK_IMAGE =
  '/src/assets/images/dino_memory_card_back_1797350107679.webp';

/**
 * 16 distinct prehistoric species rendered in cohesive naturalist watercolor field-guide art.
 */
export const DINO_MEMORY_SPECIES: readonly DinoMemorySpecies[] = [
  {
    id: 'trex',
    name: 'Ти-Рекс',
    era: 'Поздний мел',
    fact: 'Сила укуса достигала 6 тонн — один из сильнейших хищников суши.',
    imageUrl: '/assets/aistudio/Tyrannosaurus_Rex_head_roaring_i__9ee3378d_667666f6.jpg',
    accentHex: '#3D6B4F',
  },
  {
    id: 'triceratops',
    name: 'Трицератопс',
    era: 'Поздний мел',
    fact: 'Три прочных рога и костяной воротник защищали его от тираннозавров.',
    imageUrl: '/assets/aistudio/Triceratops_playing_card_emblem___66ed928f_d2068475.jpg',
    accentHex: '#426F82',
  },
  {
    id: 'spinosaurus',
    name: 'Спинозавр',
    era: 'Меловой период',
    fact: 'Огромный парус на спине и крокодилья пасть помогали охотиться в реках.',
    imageUrl: '/assets/aistudio/Spinosaurus_playing_card_emblem___5e303441_5d56b037.jpg',
    accentHex: '#9C5B36',
  },
  {
    id: 'velociraptor',
    name: 'Велоцираптор',
    era: 'Поздний мел',
    fact: 'Быстрый стайный охотник с острым серповидным когтем на задней лапе.',
    imageUrl: '/assets/aistudio/Velociraptor_illustration_poised__ee728bb6_e74faffc.jpg',
    accentHex: '#8E4B3B',
  },
  {
    id: 'stegosaurus',
    name: 'Стегозавр',
    era: 'Поздняя юра',
    fact: 'Костяные пластины вдоль спины и четыре длинных шипа на конце хвоста.',
    imageUrl: '/assets/aistudio/Stegosaurus_illustration_on_play__c1aa3d2c_c1a210c4.jpg',
    accentHex: '#6A7B46',
  },
  {
    id: 'brachiosaurus',
    name: 'Брахиозавр',
    era: 'Поздняя юра',
    fact: 'Дотягивался длинной шеей до верхушек деревьев на высоте до 13 метров.',
    imageUrl: '/assets/aistudio/Brachiosaurus_illustration_playi__96314c5a_481c4244.jpg',
    accentHex: '#6F7F5A',
  },
  {
    id: 'ankylosaurus',
    name: 'Анкилозавр',
    era: 'Поздний мел',
    fact: 'Настоящий живой танк с бронёй из пластин и тяжёлой булавой на хвосте.',
    imageUrl: '/assets/aistudio/Armored_Ankylosaurus_playing_car__3270836e_5bcb6b24.jpg',
    accentHex: '#7A6848',
  },
  {
    id: 'pterodactyl',
    name: 'Птеродактиль',
    era: 'Поздняя юра',
    fact: 'Парил над древними лагунами с лёгким гребнем и широкими перепончатыми крыльями.',
    imageUrl: '/assets/aistudio/Pterodactyl_illustration_soaring__9a2a344e_1215b56e.jpg',
    accentHex: '#567586',
  },
  {
    id: 'plesiosaurus',
    name: 'Плезиозавр',
    era: 'Ранняя юра',
    fact: 'Грациозный морской ящер с длинной гибкой шеей и четырьмя ластами.',
    imageUrl: '/src/assets/images/dino_memory_plesiosaurus_1797350105397.webp',
    accentHex: '#3A7885',
  },
  {
    id: 'carnotaurus',
    name: 'Карнотавр',
    era: 'Поздний мел',
    fact: 'Стремительный хищник Южной Америки с двумя характерными рогами над глазами.',
    imageUrl: '/src/assets/images/dino_memory_carnotaurus_1797350105870.webp',
    accentHex: '#A65438',
  },
  {
    id: 'dimetrodon',
    name: 'Диметродон',
    era: 'Пермский период',
    fact: 'Жил ещё до динозавров; высокий спинной парус помогал согреваться на солнце.',
    imageUrl: '/src/assets/images/dino_memory_dimetrodon_1797350105712.webp',
    accentHex: '#8E733B',
  },
  {
    id: 'pachycephalosaurus',
    name: 'Пахицефалозавр',
    era: 'Поздний мел',
    fact: 'Обладал мощным костяным куполом на черепе толщиной до 25 сантиметров.',
    imageUrl: '/src/assets/images/dino_memory_pachycephalosaurus_1797350107226.webp',
    accentHex: '#8C6B49',
  },
  {
    id: 'mosasaurus',
    name: 'Мозазавр',
    era: 'Поздний мел',
    fact: 'Гигантский владыка древних океанов длиной до 17 метров.',
    imageUrl: '/assets/aistudio/Mosasaurus_marine_reptile_illust__de411374_8f5f9cc4.jpg',
    accentHex: '#35667A',
  },
  {
    id: 'allosaurus',
    name: 'Аллозавр',
    era: 'Поздняя юра',
    fact: 'Главный хищник юрского периода с лёгким черепом и острыми когтями.',
    imageUrl: '/assets/aistudio/Allosaurus_predator_emblem_illus__94f3d900_16e16a50.jpg',
    accentHex: '#8C4D3E',
  },
  {
    id: 'parasaurolophus',
    name: 'Паразауролоф',
    era: 'Поздний мел',
    fact: 'Длинный полый гребень на голове работал как природный резонатор для звуков.',
    imageUrl: '/assets/aistudio/Parasaurolophus_illustration_on___ecd2250d_a1639db6.jpg',
    accentHex: '#5F7A54',
  },
  {
    id: 'diplodocus',
    name: 'Диплодок',
    era: 'Поздняя юра',
    fact: 'Один из самых длинных динозавров — до 27 метров от носа до кончика хвоста.',
    imageUrl: '/assets/aistudio/Diplodocus_illustration_emblem_381a8073_8f889650.jpg',
    accentHex: '#5D7068',
  },
];

export const DINO_SPECIES_BY_ID: Readonly<Record<string, DinoMemorySpecies>> = Object.fromEntries(
  DINO_MEMORY_SPECIES.map((sp) => [sp.id, sp])
);

export const ALL_MEMORY_IMAGES: readonly string[] = [
  MEMORY_CARD_BACK_IMAGE,
  ...DINO_MEMORY_SPECIES.map((s) => s.imageUrl),
];
