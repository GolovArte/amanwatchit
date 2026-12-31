import type {
  EquipmentClassTag,
  IdleRpgEntityOrigin,
  RpgCheckStatKey,
  RpgClassId,
  RpgRarity,
} from '../../../types/idleRpg';

export const EDITOR_INPUT_CLASS =
  'w-full rounded-lg bg-[#0B0B0E] border border-white/[0.10] px-3 py-2 text-xs text-[#F5F3EE] placeholder-[#6B6760] focus:outline-none focus:border-[#D4A853] transition-colors';

export const EDITOR_LABEL_CLASS =
  'block text-[11px] font-medium text-[#9A968E] mb-1';

export const EDITOR_SECTION_CLASS =
  'rounded-xl border border-white/[0.08] bg-[#14141A] p-4 space-y-3';

export const NPC_SPRITE_OPTIONS: readonly { key: string; label: string }[] = [
  { key: 'npc_roland', label: 'Капитан Роланд' },
  { key: 'npc_torin', label: 'Кузнец Торин' },
  { key: 'npc_mira', label: 'Травница Мира' },
  { key: 'npc_lyra', label: 'Архимаг Лира' },
  { key: 'npc_vane', label: 'Торговец Вэйн' },
  { key: 'mayor', label: 'Староста' },
  { key: 'innkeeper', label: 'Трактирщик' },
  { key: 'shopkeeper', label: 'Лавочник' },
  { key: 'priestess', label: 'Жрица' },
  { key: 'chronicler', label: 'Летописец' },
  { key: 'bard', label: 'Бард' },
  { key: 'informant', label: 'Информатор' },
  { key: 'artisan', label: 'Мастер' },
  { key: 'jeweler', label: 'Ювелир' },
  { key: 'relic_peddler', label: 'Торговец реликвиями' },
  { key: 'aman', label: 'Бармен Aman' },
  { key: 'shen', label: 'Пепельный Император Шэнь' },
  { key: 'valmont', label: 'Лорд Вальмонт' },
  { key: 'finnick', label: 'Финник (Чёрная Перчатка)' },
  { key: 'chow', label: 'Чой (Чёрная Перчатка)' },
  { key: 'krys', label: 'Крыс (Чёрная Перчатка)' },
  { key: 'black_hand_mercenary', label: 'Наёмник Чёрной Перчатки' },
  { key: 'hero_yang', label: 'Дерзкий Двойник (Ян)' },
  { key: 'el_toro', label: 'Эль Торо' },
  { key: 'sir_super_moose', label: 'Сэр Супер-Лось' },
  { key: 'windmill_watchman', label: 'Сторож мельницы' },
  { key: 'astrologer_selena', label: 'Астролог Селена' },
  { key: 'registrar_helga', label: 'Регистратор Хельга' },
  { key: 'horologist_gideon', label: 'Часовщик Гидеон' },
  { key: 'treasurer_clara', label: 'Казначей Клара' },
  { key: 'bathkeeper_nerissa', label: 'Хранительница Нерисса' },
  { key: 'gladiator_marcus', label: 'Распорядитель Маркус' },
  { key: 'virtuosa_amelia', label: 'Маэстра Амелия' },
  { key: 'gatekeeper_kaelen', label: 'Хранитель врат Кайлен' },
  { key: 'herald_bramwell', label: 'Глашатай Брамвелл' },
  { key: 'courier_iris', label: 'Курьер Айрис' },
  { key: 'gardener_fiona', label: 'Садовница Фиона' },
  { key: 'lamplighter_tobias', label: 'Фонарщик Тобиас' },
  { key: 'rogue_detective', label: 'Айрис (детектив-разбойница)' },
  { key: 'hidden_cat_npc', label: 'Маня (кот-громила)' },
];

export const ELDORIA_VOICE_OPTIONS: readonly string[] = [
  'Callirrhoe',
  'Autonoe',
  'Erinome',
  'Laomedeia',
  'Pulcherrima',
  'Vindemiatrix',
  'Sulafat',
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Leda',
  'Orus',
  'Aoede',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Despina',
  'Algenib',
  'Rasalgethi',
  'Achernar',
  'Alnilam',
  'Schedar',
  'Gacrux',
  'Achird',
  'Zubenelgenubi',
  'Sadachbia',
  'Sadaltager',
];

export const ENEMY_SPRITE_OPTIONS: readonly { key: string; label: string }[] = [
  { key: 'goblin', label: 'Гоблин' },
  { key: 'wolf', label: 'Волк' },
  { key: 'ent', label: 'Древень' },
  { key: 'skeleton', label: 'Скелет' },
  { key: 'witch', label: 'Ведьма' },
  { key: 'golem', label: 'Голем' },
  { key: 'ember_knight', label: 'Пепельный рыцарь' },
  { key: 'elemental', label: 'Элементаль' },
  { key: 'dragon', label: 'Дракон' },
  { key: 'bandit_cutthroat', label: 'Разбойник-головорез' },
  { key: 'bandit_brute', label: 'Вышибала с дубиной' },
  { key: 'bandit_crossbow', label: 'Контрабандист-стрелок' },
  { key: 'gnome_brawler', label: 'Садовый гном (лопатка)' },
  { key: 'gnome_pitchfork', label: 'Садовый гном (вилы)' },
  { key: 'gnome_elder', label: 'Королевский садовый гном' },
];

export const EQUIPMENT_ICON_OPTIONS: readonly { key: string; label: string }[] = [
  { key: 'sword', label: 'Меч' },
  { key: 'sword_holy', label: 'Святой меч' },
  { key: 'sword_legendary', label: 'Огненный меч' },
  { key: 'axe', label: 'Топор' },
  { key: 'axe_epic', label: 'Эпический топор' },
  { key: 'staff', label: 'Посох' },
  { key: 'staff_dark', label: 'Тёмный посох' },
  { key: 'staff_legendary', label: 'Легендарный посох' },
  { key: 'bow', label: 'Лук' },
  { key: 'bow_epic', label: 'Эпический лук' },
  { key: 'dagger', label: 'Кинжал' },
  { key: 'dagger_shadow', label: 'Кинжалы сумерек' },
  { key: 'shield', label: 'Щит' },
  { key: 'shield_holy', label: 'Святой щит' },
  { key: 'shield_legendary', label: 'Драконий щит' },
  { key: 'tome', label: 'Гримуар' },
  { key: 'tome_dark', label: 'Тёмный гримуар' },
  { key: 'armor_leather', label: 'Кожаная броня' },
  { key: 'armor_fur', label: 'Меховая броня' },
  { key: 'armor_robe', label: 'Мантия мага' },
  { key: 'armor_plate', label: 'Латы' },
  { key: 'armor_shadow', label: 'Плащ тени' },
  { key: 'armor_dark_robe', label: 'Тёмная мантия' },
  { key: 'helm_hood', label: 'Капюшон' },
  { key: 'helm_iron', label: 'Железный шлем' },
  { key: 'helm_crown', label: 'Корона' },
  { key: 'helm_horned', label: 'Рогатый шлем' },
  { key: 'amulet_amber', label: 'Янтарный амулет' },
  { key: 'ring_holy', label: 'Святое кольцо' },
  { key: 'amulet_dragon', label: 'Амулет дракона' },
];

export const CONSUMABLE_ICON_OPTIONS: readonly { key: string; label: string }[] = [
  { key: 'food_bread', label: 'Хлеб / еда' },
  { key: 'potion_cleanse', label: 'Отвар чистоты' },
  { key: 'potion_ale', label: 'Эль / напиток' },
  { key: 'potion_power', label: 'Настой боевого духа' },
  { key: 'potion_vigor', label: 'Зелье бодрости' },
  { key: 'potion_sun', label: 'Эликсир солнца' },
];

export const LOCATION_BACKDROP_PRESETS: readonly { url: string; label: string }[] = [
  { url: '/src/assets/images/oakshield_citadel_tall_1797585581328.webp', label: 'Крепость Дубовый Щит (3:2)' },
  { url: '/src/assets/images/whispering_grove_tall_1797585584585.webp', label: 'Шепчущая Роща (3:2)' },
  { url: '/src/assets/images/crossroads_sanctuary_tall_1797585584417.webp', label: 'Приют Перепутья (3:2)' },
  { url: '/src/assets/images/sunken_ruins_tall_1797585589329.webp', label: 'Затопленные Руины (3:2)' },
  { url: '/src/assets/images/ashen_citadel_peak_tall_1797585589632.webp', label: 'Пепельная Цитадель (3:2)' },
];

export const ZONE_BACKDROP_PRESETS: readonly { url: string; label: string }[] = [
  { url: '/src/assets/images/oakshield_zone_garrison_1797507811220.webp', label: 'Дубовый Щит · Ратуша' },
  { url: '/src/assets/images/oakshield_zone_blacksmith_1797507813737.webp', label: 'Дубовый Щит · Кузница' },
  { url: '/src/assets/images/oakshield_market_tall_1797585589132.webp', label: 'Дубовый Щит · Рынок (3:2)' },
  { url: '/src/assets/images/oakshield_zone_tavern_1797507812970.webp', label: 'Дубовый Щит · Таверна' },
  { url: '/src/assets/images/oakshield_zone_temple_1797507814384.webp', label: 'Дубовый Щит · Храм' },
  { url: '/src/assets/images/crossroads_zone_caravan_1797508441513.webp', label: 'Перекрёсток · Караван' },
  { url: '/src/assets/images/crossroads_zone_campfire_1797508444799.webp', label: 'Перекрёсток · Костёр' },
  { url: '/src/assets/images/crossroads_zone_altar_1797508447582.webp', label: 'Перекрёсток · Алтарь' },
  { url: '/src/assets/images/crossroads_zone_tavern_1797508445670.webp', label: 'Перекрёсток · Трактир' },
  { url: '/src/assets/images/grove_zone_goblin_1797508448522.webp', label: 'Роща · Стоянка гоблинов' },
  { url: '/src/assets/images/grove_zone_mushroom_1797508449375.webp', label: 'Роща · Грибная прогалина' },
];

export const RARITY_OPTIONS: readonly { value: RpgRarity; label: string }[] = [
  { value: 'common', label: 'Обычный' },
  { value: 'uncommon', label: 'Необычный' },
  { value: 'rare', label: 'Редкий' },
  { value: 'epic', label: 'Эпический' },
  { value: 'legendary', label: 'Легендарный' },
];

export const CLASS_TAG_OPTIONS: readonly { value: EquipmentClassTag; label: string }[] = [
  { value: 'sword', label: 'Меч (sword)' },
  { value: 'axe', label: 'Топор (axe)' },
  { value: 'staff', label: 'Посох (staff)' },
  { value: 'bow', label: 'Лук (bow)' },
  { value: 'dagger', label: 'Кинжал (dagger)' },
  { value: 'shield', label: 'Щит (shield)' },
  { value: 'heavy', label: 'Латы (heavy)' },
  { value: 'leather', label: 'Кожа (leather)' },
  { value: 'robe', label: 'Мантия (robe)' },
  { value: 'holy', label: 'Свет (holy)' },
  { value: 'dark', label: 'Тьма (dark)' },
  { value: 'furry', label: 'Звериное (furry)' },
];

export const CHECK_STAT_OPTIONS: readonly { value: RpgCheckStatKey; label: string }[] = [
  { value: 'strength', label: 'Сила' },
  { value: 'agility', label: 'Ловкость' },
  { value: 'intellect', label: 'Интеллект' },
  { value: 'charisma', label: 'Харизма' },
  { value: 'defense', label: 'Защита' },
];

export const CLASS_ID_OPTIONS: readonly { value: RpgClassId; label: string }[] = [
  { value: 'wanderer', label: 'Странник' },
  { value: 'warrior', label: 'Воин' },
  { value: 'barbarian', label: 'Варвар' },
  { value: 'mage', label: 'Маг' },
  { value: 'ranger', label: 'Следопыт' },
  { value: 'paladin', label: 'Паладин' },
  { value: 'rogue', label: 'Разбойник' },
  { value: 'necromancer', label: 'Некромант' },
];

export const SPEAKER_ROLE_OPTIONS: readonly {
  value: 'npc' | 'hero' | 'villain' | 'narrator';
  label: string;
}[] = [
  { value: 'npc', label: 'NPC' },
  { value: 'hero', label: 'Герой' },
  { value: 'villain', label: 'Злодей' },
  { value: 'narrator', label: 'Рассказчик' },
];

export function formatOriginLabel(origin: IdleRpgEntityOrigin | undefined): {
  text: string;
  className: string;
} {
  if (origin === 'custom') {
    return { text: 'Новый', className: 'text-[#4ADE80]' };
  }
  if (origin === 'overridden') {
    return { text: 'Изменён', className: 'text-[#D4A853]' };
  }
  return { text: 'Базовый', className: 'text-[#7A766E]' };
}

export function slugifyEntityId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${rand}`;
}
