import {
  NEOGEO_BIOS_PATH,
  SATURN_BIOS_PATH,
  type RetroGameEntry,
} from './emulatorConfig';

/**
 * Каталог ретро-игр, размещённых на вашем сервере (пользовательская загрузка ROM отключена).
 *
 * Как добавить свои игры:
 * 1. Поместите файлы ROM в папку `public/roms/` (например, `public/roms/nes/mario.zip`).
 *    Системные BIOS размещаются в `public/bios/` (`neogeo.zip` целиком и `saturn_bios.bin`).
 * 2. Добавьте или отредактируйте запись в массиве `RETRO_GAMES` ниже.
 *
 * Соответствие платформ и ядер EmulatorJS:
 * - 'NES'              -> core: 'nes'        (формат .zip)
 * - 'SNES'             -> core: 'snes'       (формат .zip)
 * - 'Sega Mega Drive'  -> core: 'segaMD'     (формат .zip)
 * - 'Game Boy / Color' -> core: 'gb'         (формат .zip)
 * - 'GBA'              -> core: 'gba'        (формат .zip)
 * - 'Nintendo 64'      -> core: 'n64'        (форматы .zip [рекомендуется], .z64, .n64, .v64; BIOS не требуется)
 * - 'PS1'              -> core: 'psx'        (строго формат .chd, не .zip)
 * - 'Neo Geo'          -> core: 'fbneo'      (формат .zip, имя файла = romSet + '.zip', BIOS /bios/neogeo.zip)
 * - 'Sega Saturn'      -> core: 'segaSaturn' (предпочтительно .chd, не .zip, BIOS /bios/saturn_bios.bin)
 */
export const RETRO_GAMES: readonly RetroGameEntry[] = [
  {
    id: 'segamd-umk3-usa',
    gameId: 1001,
    title: 'Ultimate Mortal Kombat 3',
    platform: 'Sega Mega Drive',
    core: 'segaMD',
    romPath: '/roms/sega-md/ultimate-mortal-kombat-3.zip',
    maxPlayers: 2,
    netplaySupported: true,
    sizeMB: 3.2,
    year: 1996,
    description:
      'Культовый 16-битный файтинг для Sega Mega Drive с расширенным ростером бойцов, комбо-системами и классическими аренами.',
  },
  {
    id: 'nes-battle-city-demo',
    gameId: 1002,
    title: 'Battle City (пример NES)',
    platform: 'NES',
    core: 'nes',
    romPath: '/roms/nes/battle-city.zip',
    maxPlayers: 2,
    netplaySupported: true,
    sizeMB: 0.1,
    year: 1985,
    description:
      'Заглушка для картриджа NES. Замените путь romPath на свой .zip-файл в папке public/roms/nes/.',
  },
  {
    id: 'snes-chrono-demo',
    gameId: 1003,
    title: 'Super Metroid (пример SNES)',
    platform: 'SNES',
    core: 'snes',
    romPath: '/roms/snes/super-metroid.zip',
    maxPlayers: 1,
    netplaySupported: false,
    sizeMB: 2.1,
    year: 1994,
    description:
      'Заглушка для 16-битного картриджа SNES. Поддерживаются архивы формата .zip.',
  },
  {
    id: 'segamd-sonic-demo',
    gameId: 1004,
    title: 'Sonic the Hedgehog 2 (пример Sega MD)',
    platform: 'Sega Mega Drive',
    core: 'segaMD',
    romPath: '/roms/sega-md/sonic-2.zip',
    maxPlayers: 2,
    netplaySupported: true,
    sizeMB: 0.7,
    year: 1992,
    description:
      'Заглушка для Sega Mega Drive (ядро segaMD). Разместите ваш ROM-архив .zip в public/roms/sega-md/.',
  },
  {
    id: 'gb-tetris-demo',
    gameId: 1005,
    title: 'Tetris (пример GB)',
    platform: 'Game Boy / Color',
    core: 'gb',
    romPath: '/roms/gb/tetris.zip',
    maxPlayers: 1,
    netplaySupported: false,
    sizeMB: 0.04,
    year: 1989,
    description:
      'Заглушка для компактного картриджа Game Boy / Color со срезанным уголком. Формат архива: .zip.',
  },
  {
    id: 'gba-metroid-fusion-demo',
    gameId: 1006,
    title: 'Metroid Fusion (пример GBA)',
    platform: 'GBA',
    core: 'gba',
    romPath: '/roms/gba/metroid-fusion.zip',
    maxPlayers: 1,
    netplaySupported: false,
    sizeMB: 4.8,
    year: 2002,
    description:
      'Заглушка для картриджа Game Boy Advance (ядро gba). Разместите .zip-файл в public/roms/gba/.',
  },
  {
    id: 'ps1-symphony-demo',
    gameId: 1007,
    title: 'Castlevania: Symphony of the Night (пример PS1)',
    platform: 'PS1',
    core: 'psx',
    romPath: '/roms/ps1/castlevania-sotn.chd',
    maxPlayers: 1,
    netplaySupported: false,
    // Необязательно: укажите путь к BIOS на сервере, если игра требует оригинальный BIOS PS1
    // biosPath: '/roms/bios/scph5501.bin',
    sizeMB: 345,
    year: 1997,
    description:
      'Заглушка для CD-образа PlayStation 1. Используйте только сжатый формат .chd (архивы .zip для PS1 не допускаются).',
  },
  // --- Neo Geo (FBNeo, BIOS: /bios/neogeo.zip) ---
  {
    id: 'neogeo-mslug',
    gameId: 1008,
    title: 'Metal Slug',
    platform: 'Neo Geo',
    core: 'fbneo',
    romSet: 'mslug',
    romPath: '/roms/neogeo/mslug.zip',
    maxPlayers: 2,
    netplaySupported: true,
    coverName: 'Metal Slug - Super Vehicle-001',
    biosPath: NEOGEO_BIOS_PATH,
    sizeMB: 13.5,
    year: 1996,
    description:
      'Легендарный аркадный run-and-gun боевик SNK с эталонной ручной пиксельной анимацией. Набор FBNeo: mslug.zip.',
  },
  {
    id: 'neogeo-kof98',
    gameId: 1009,
    title: "The King of Fighters '98",
    platform: 'Neo Geo',
    core: 'fbneo',
    romSet: 'kof98',
    romPath: '/roms/neogeo/kof98.zip',
    maxPlayers: 2,
    netplaySupported: true,
    coverName: "The King of Fighters '98 - The Slugfest",
    biosPath: NEOGEO_BIOS_PATH,
    sizeMB: 40.2,
    year: 1998,
    description:
      'Культовый командный файтинг 3-на-3 и вершина серии King of Fighters на Neo Geo. Набор FBNeo: kof98.zip.',
  },
  {
    id: 'neogeo-samsho2',
    gameId: 1010,
    title: 'Samurai Shodown II',
    platform: 'Neo Geo',
    core: 'fbneo',
    romSet: 'samsho2',
    romPath: '/roms/neogeo/samsho2.zip',
    maxPlayers: 2,
    netplaySupported: true,
    coverName: 'Samurai Shodown II',
    biosPath: NEOGEO_BIOS_PATH,
    sizeMB: 15.8,
    year: 1994,
    description:
      'Тактический самурайский файтинг на холодном оружии, где один точный удар решает исход дуэли. Набор FBNeo: samsho2.zip.',
  },
  {
    id: 'neogeo-garou',
    gameId: 1011,
    title: 'Garou: Mark of the Wolves',
    platform: 'Neo Geo',
    core: 'fbneo',
    romSet: 'garou',
    romPath: '/roms/neogeo/garou.zip',
    maxPlayers: 2,
    netplaySupported: true,
    coverName: 'Garou - Mark of the Wolves',
    biosPath: NEOGEO_BIOS_PATH,
    sizeMB: 78.4,
    year: 1999,
    description:
      'Технический шедевр SNK с системой Just Defend и плавной анимацией на закате эпохи Neo Geo. Набор FBNeo: garou.zip.',
  },
  // --- Sega Saturn (Yabause, формат .chd, BIOS: /bios/saturn_bios.bin) ---
  {
    id: 'saturn-nights-into-dreams',
    gameId: 1012,
    title: 'NiGHTS into Dreams...',
    platform: 'Sega Saturn',
    core: 'segaSaturn',
    romPath: '/roms/saturn/nights-into-dreams.chd',
    maxPlayers: 1,
    netplaySupported: false,
    coverName: 'NiGHTS into Dreams...',
    biosPath: SATURN_BIOS_PATH,
    sizeMB: 285,
    year: 1996,
    description:
      'Сказочный акробатический полёт через мир снов от Sonic Team — визитная карточка Sega Saturn. Формат образа: .chd.',
  },
  {
    id: 'saturn-virtua-fighter-2',
    gameId: 1013,
    title: 'Virtua Fighter 2',
    platform: 'Sega Saturn',
    core: 'segaSaturn',
    romPath: '/roms/saturn/virtua-fighter-2.chd',
    maxPlayers: 2,
    netplaySupported: false,
    coverName: 'Virtua Fighter 2',
    biosPath: SATURN_BIOS_PATH,
    sizeMB: 340,
    year: 1995,
    description:
      'Эталонный 3D-файтинг Ю Судзуки в 60 кадрах в секунду с глубокой боевой системой. Формат образа: .chd.',
  },
  {
    id: 'saturn-sega-rally',
    gameId: 1014,
    title: 'Sega Rally Championship',
    platform: 'Sega Saturn',
    core: 'segaSaturn',
    romPath: '/roms/saturn/sega-rally-championship.chd',
    maxPlayers: 2,
    netplaySupported: false,
    coverName: 'Sega Rally Championship',
    biosPath: SATURN_BIOS_PATH,
    sizeMB: 245,
    year: 1995,
    description:
      'Культовые аркадные ралли с идеальным ощущением заноса на гравии и асфальте. Формат образа: .chd.',
  },
  {
    id: 'saturn-radiant-silvergun',
    gameId: 1015,
    title: 'Radiant Silvergun',
    platform: 'Sega Saturn',
    core: 'segaSaturn',
    romPath: '/roms/saturn/radiant-silvergun.chd',
    maxPlayers: 2,
    netplaySupported: false,
    coverName: 'Radiant Silvergun',
    biosPath: SATURN_BIOS_PATH,
    sizeMB: 312,
    year: 1998,
    description:
      'Легендарный вертикальный shoot-em-up студии Treasure с семью видами оружия и системой цветовых цепей. Формат образа: .chd.',
  },
  // --- Nintendo 64 (ядро n64, BIOS не требуется; рекомендуется упаковка .z64/.n64/.v64 в .zip) ---
  {
    id: 'n64-super-mario-64',
    gameId: 1016,
    title: 'Super Mario 64',
    platform: 'Nintendo 64',
    core: 'n64',
    romPath: '/roms/n64/super-mario-64.zip',
    maxPlayers: 1,
    netplaySupported: false,
    sizeMB: 6.4,
    year: 1996,
    description:
      'Революционный 3D-платформер Nintendo, задавший стандарт аналогового управления и свободной камеры.',
  },
  {
    id: 'n64-mario-kart-64',
    gameId: 1017,
    title: 'Mario Kart 64',
    platform: 'Nintendo 64',
    core: 'n64',
    romPath: '/roms/n64/mario-kart-64.zip',
    maxPlayers: 4,
    netplaySupported: false,
    sizeMB: 9.2,
    year: 1996,
    description:
      'Классические аркадные гонки с дрифтом, бонусами, культовыми трассами и режимом битвы на аренах.',
  },
  {
    id: 'n64-goldeneye-007',
    gameId: 1018,
    title: 'GoldenEye 007',
    platform: 'Nintendo 64',
    core: 'n64',
    romPath: '/roms/n64/goldeneye-007.zip',
    maxPlayers: 4,
    netplaySupported: false,
    sizeMB: 10.6,
    year: 1997,
    description:
      'Легендарный консольный шутер от первого лица студии Rare по фильму о Джеймсе Бонде.',
  },
  {
    id: 'n64-zelda-ocarina-of-time',
    gameId: 1019,
    title: 'The Legend of Zelda: Ocarina of Time',
    platform: 'Nintendo 64',
    core: 'n64',
    romPath: '/roms/n64/zelda-ocarina-of-time.zip',
    maxPlayers: 1,
    netplaySupported: false,
    sizeMB: 26.8,
    year: 1998,
    description:
      'Эпическое приключение в Хайруле с путешествиями во времени, Z-наведением и мелодиями окарины.',
  },
  {
    id: 'n64-super-smash-bros',
    gameId: 1020,
    title: 'Super Smash Bros.',
    platform: 'Nintendo 64',
    core: 'n64',
    romPath: '/roms/n64/super-smash-bros.zip',
    maxPlayers: 4,
    netplaySupported: false,
    sizeMB: 12.4,
    year: 1999,
    description:
      'Оригинальный кроссовер-файтинг героев Nintendo с динамичными аренами и выбиванием за край экрана.',
  },
  {
    id: 'n64-banjo-kazooie',
    gameId: 1021,
    title: 'Banjo-Kazooie',
    platform: 'Nintendo 64',
    core: 'n64',
    romPath: '/roms/n64/banjo-kazooie.zip',
    maxPlayers: 1,
    netplaySupported: false,
    sizeMB: 15.6,
    year: 1998,
    description:
      'Яркий 3D-платформер от Rare о медведе Банджо и птице Казуи с остроумными загадками и музыкой Гранта Киркхоупа.',
  },
];
