import type { Sector13BonusId, Sector13TotemId } from '../../../../types';

export const SECTOR13_ART = {
  portalBackdrop: '/src/assets/images/sector13_portal_backdrop_1798195566658.webp',
  worldMap: '/src/assets/images/sector13_world_map_1798195569138.webp',
  amanPortrait: '/src/assets/images/sector13_aman_portrait_1798195567853.webp',
  unclePortrait: '/src/assets/images/sector13_uncle_portrait_1798195567297.webp',
  captainBlackPortrait: '/src/assets/images/sector13_captain_black_portrait_1798195569668.webp',
  shenduPortrait: '/src/assets/images/sector13_shendu_portrait_1798195570738.webp',
} as const;

export type GemColorId = 'red' | 'emerald' | 'sapphire' | 'gold' | 'amethyst' | 'cyan';

export const TILE_ANIME_ART: Record<GemColorId, string> = {
  red: '/src/assets/images/tile_anime_red_1798210247223.webp',
  emerald: '/src/assets/images/tile_anime_emerald_1798210247553.webp',
  sapphire: '/src/assets/images/tile_anime_sapphire_1798210247618.webp',
  gold: '/src/assets/images/tile_anime_gold_1798210247622.webp',
  amethyst: '/src/assets/images/tile_anime_amethyst_1798210247065.webp',
  cyan: '/src/assets/images/tile_anime_cyan_1798210246701.webp',
};

export const GEM_COLORS: readonly GemColorId[] = [
  'red',
  'emerald',
  'sapphire',
  'gold',
  'amethyst',
  'cyan',
] as const;

export interface GemVisualSpec {
  id: GemColorId;
  name: string;
  element: string;
  base: string;
  light: string;
  dark: string;
  rim: string;
  glow: string;
  symbol: 'flame' | 'mountain' | 'wave' | 'bolt' | 'moon' | 'wind';
}

export const GEM_VISUALS: Record<GemColorId, GemVisualSpec> = {
  red: {
    id: 'red',
    name: 'Рубин Огня',
    element: 'Огонь',
    base: '#DC2626',
    light: '#FCA5A5',
    dark: '#7F1D1D',
    rim: '#FDE68A',
    glow: 'rgba(239, 68, 68, 0.55)',
    symbol: 'flame',
  },
  emerald: {
    id: 'emerald',
    name: 'Нефрит Горы',
    element: 'Гора',
    base: '#10B981',
    light: '#A7F3D0',
    dark: '#065F46',
    rim: '#D1FAE5',
    glow: 'rgba(16, 185, 129, 0.55)',
    symbol: 'mountain',
  },
  sapphire: {
    id: 'sapphire',
    name: 'Сапфир Воды',
    element: 'Вода',
    base: '#2563EB',
    light: '#93C5FD',
    dark: '#1E3A8A',
    rim: '#DBEAFE',
    glow: 'rgba(59, 130, 246, 0.55)',
    symbol: 'wave',
  },
  gold: {
    id: 'gold',
    name: 'Топаз Грома',
    element: 'Гром',
    base: '#EAB308',
    light: '#FEF08A',
    dark: '#854D0E',
    rim: '#FEF9C3',
    glow: 'rgba(234, 179, 8, 0.58)',
    symbol: 'bolt',
  },
  amethyst: {
    id: 'amethyst',
    name: 'Аметист Луны',
    element: 'Луна',
    base: '#9333EA',
    light: '#E9D5FF',
    dark: '#4C1D95',
    rim: '#F3E8FF',
    glow: 'rgba(168, 85, 247, 0.55)',
    symbol: 'moon',
  },
  cyan: {
    id: 'cyan',
    name: 'Бирюза Ветра',
    element: 'Ветер',
    base: '#06B6D4',
    light: '#A5F3FC',
    dark: '#155E75',
    rim: '#CFFAFE',
    glow: 'rgba(6, 182, 212, 0.55)',
    symbol: 'wind',
  },
};

export interface TotemSpec {
  id: Sector13TotemId;
  demonName: string;
  title: string;
  elementLabel: string;
  triggerColor: GemColorId;
  accentHex: string;
  unlockHint: string;
  shortPower: string;
  levelDescriptions: [string, string, string];
}

export const SECTOR13_TOTEMS: Record<Sector13TotemId, TotemSpec> = {
  po_kong: {
    id: 'po_kong',
    demonName: 'По Конг',
    title: 'Тотем Горы',
    elementLabel: 'Гора',
    triggerColor: 'emerald',
    accentHex: '#10B981',
    unlockHint: 'Доступен со старта экспедиции',
    shortPower: 'Сокрушает камни, цепи и фишки с кристаллами',
    levelDescriptions: [
      'Ур. 1: Сокрушает до 4 преград и фишек на поле.',
      'Ур. 2: Сокрушает до 6 целей и бьёт приоритетно по кристаллам.',
      'Ур. 3: Сокрушает до 9 целей и срывает двойные печати.',
    ],
  },
  xiao_fung: {
    id: 'xiao_fung',
    demonName: 'Сяо Фунг',
    title: 'Тотем Ветра',
    elementLabel: 'Ветер',
    triggerColor: 'cyan',
    accentHex: '#06B6D4',
    unlockHint: 'Открывается после 1-х Врат (По Конг)',
    shortPower: 'Перекрашивает фишки в один цвет для мощного каскада',
    levelDescriptions: [
      'Ур. 1: Перекрашивает 5 случайных фишек в доминирующий цвет.',
      'Ур. 2: Перекрашивает 7 фишек и добавляет 1 кристалл.',
      'Ур. 3: Перекрашивает 9 фишек и заряжает 1 фишку в Бомбу.',
    ],
  },
  tchang_zu: {
    id: 'tchang_zu',
    demonName: 'Чанг Зу',
    title: 'Тотем Грома',
    elementLabel: 'Гром',
    triggerColor: 'gold',
    accentHex: '#EAB308',
    unlockHint: 'Открывается после 2-х Врат (Сяо Фунг)',
    shortPower: 'Бьёт прицельными молниями по фишкам с кристаллами',
    levelDescriptions: [
      'Ур. 1: 4 разряда молнии по фишкам (приоритет — кристаллы).',
      'Ур. 2: 6 разрядов молнии с усиленным бонусом очков.',
      'Ур. 3: 8 разрядов молнии, пробивающих цепи и лёд.',
    ],
  },
  tso_lan: {
    id: 'tso_lan',
    demonName: 'Цо Лан',
    title: 'Тотем Луны',
    elementLabel: 'Луна',
    triggerColor: 'amethyst',
    accentHex: '#A855F7',
    unlockHint: 'Открывается после 3-х Врат (Чанг Зу)',
    shortPower: 'Замедляет разлом и добавляет драгоценные секунды',
    levelDescriptions: [
      'Ур. 1: +8 секунд к таймеру и продление Ярости Ци.',
      'Ур. 2: +11 секунд к таймеру и +30% заряда Ярости Ци.',
      'Ур. 3: +15 секунд к таймеру и +50% заряда Ярости Ци.',
    ],
  },
  dai_gui: {
    id: 'dai_gui',
    demonName: 'Дай Гуй',
    title: 'Тотем Земли',
    elementLabel: 'Земля',
    triggerColor: 'emerald',
    accentHex: '#84CC16',
    unlockHint: 'Открывается после 4-х Врат (Цо Лан)',
    shortPower: 'Заряжает фишки на поле разрушительными Бомбами (R=4)',
    levelDescriptions: [
      'Ур. 1: Превращает 2 фишки на поле в Бомбы радиуса 4.',
      'Ур. 2: Создаёт 2 Бомбы и сразу подрывает ближайшую.',
      'Ур. 3: Создаёт 3 Бомбы и сразу подрывает одну из них.',
    ],
  },
  hsi_wu: {
    id: 'hsi_wu',
    demonName: 'Си Ву',
    title: 'Тотем Неба',
    elementLabel: 'Небо',
    triggerColor: 'cyan',
    accentHex: '#38BDF8',
    unlockHint: 'Открывается после 5-х Врат (Дай Гуй)',
    shortPower: 'Мгновенно похищает кристаллы прямо с игрового поля',
    levelDescriptions: [
      'Ур. 1: Мгновенно собирает 2 кристалла с поля.',
      'Ур. 2: Мгновенно собирает 3 кристалла и ускоряет зарядку.',
      'Ур. 3: Мгновенно собирает 4 кристалла и взрывает их ячейки.',
    ],
  },
  bai_tza: {
    id: 'bai_tza',
    demonName: 'Бай Цза',
    title: 'Тотем Воды',
    elementLabel: 'Вода',
    triggerColor: 'sapphire',
    accentHex: '#3B82F6',
    unlockHint: 'Открывается после 6-х Врат (Си Ву)',
    shortPower: 'Приливная волна смывает целые ряды фишек',
    levelDescriptions: [
      'Ур. 1: Смывает самый насыщенный кристаллами ряд целиком.',
      'Ур. 2: Смывает 2 ряда с повышенным множителем очков.',
      'Ур. 3: Смывает 2 ряда и столбец волной Ци.',
    ],
  },
  shendu: {
    id: 'shendu',
    demonName: 'Шендю',
    title: 'Тотем Дракона',
    elementLabel: 'Огонь',
    triggerColor: 'red',
    accentHex: '#EF4444',
    unlockHint: 'Открывается после 7-х Врат (Бай Цза)',
    shortPower: 'Воспламеняет Ярость Ци и бьёт Огненным Крестом',
    levelDescriptions: [
      'Ур. 1: Огненный Крест через центр + рывок Ярости Ци.',
      'Ур. 2: Огненный Крест + Молния случайного цвета.',
      'Ур. 3: Двойной Огненный Крест + мгновенная Ярость ×5.',
    ],
  },
};

export interface BonusSpec {
  id: Sector13BonusId;
  title: string;
  shortDesc: string;
  levelDescriptions: [string, string, string];
}

export const SECTOR13_BONUSES: Record<Sector13BonusId, BonusSpec> = {
  hourglass: {
    id: 'hourglass',
    title: 'Песочные часы Ци',
    shortDesc: 'В фишках появляются часы, продлевающие таймер',
    levelDescriptions: [
      'Ур. 1: +5 секунд за собранные часы.',
      'Ур. 2: +8 секунд и более частое появление на поле.',
      'Ур. 3: +12 секунд и стартовые часы на каждом уровне.',
    ],
  },
  bomb_mastery: {
    id: 'bomb_mastery',
    title: 'Мастерство Бомб (R=4)',
    shortDesc: 'Усиливает бомбы из комбо 4-х фишек и их взрывную волну',
    levelDescriptions: [
      'Ур. 1: Бомба взрывает поле радиусом 4 клетки.',
      'Ур. 2: +35% очков за взрыв и шанс спонтанной бомбы.',
      'Ур. 3: +75% очков и автоматическая стартовая бомба.',
    ],
  },
  lightning_mastery: {
    id: 'lightning_mastery',
    title: 'Разряд Молнии (5 в ряд)',
    shortDesc: 'Усиливает цветную молнию из 5 фишек',
    levelDescriptions: [
      'Ур. 1: Уничтожает все фишки цвета молнии на поле.',
      'Ур. 2: Дополнительно срывает цепи рядом с целями.',
      'Ур. 3: Пробивает соседние камни и даёт +50% очков.',
    ],
  },
  reshuffle_magnet: {
    id: 'reshuffle_magnet',
    title: 'Компас Паньку (Перетасовка)',
    shortDesc: 'Активная кнопка перетасовки с притягиванием кристаллов',
    levelDescriptions: [
      'Ур. 1: Перезарядка 22 сек, перемешивает поле + 1 кристалл.',
      'Ур. 2: Перезарядка 16 сек, добавляет +2 кристалла на поле.',
      'Ур. 3: Перезарядка 12 сек, +3 кристалла и 1 случайная Бомба.',
    ],
  },
};

export type SpeakerId = 'aman' | 'uncle' | 'black' | 'demon';

export interface StoryLine {
  speaker: SpeakerId;
  speakerName: string;
  text: string;
}

export interface GateSpec {
  gateId: number;
  title: string;
  location: string;
  demonName: string;
  demonTitle: string;
  demonElement: string;
  demonAccent: string;
  mapX: number; // % on world map
  mapY: number; // % on world map
  colorCount: number;
  crystalTarget: number;
  timeLimitSec: number;
  star2Score: number;
  star3Score: number;
  /**
   * 8 strings of length 8:
   * '.' playable tile
   * 'X' void (non-playable temple cutout)
   * 'L' locked tile (chain)
   * 'I' iced tile (1 layer frost)
   * 'S' stone block (2 HP, broken by adjacent matches/bombs)
   */
  layout: readonly string[];
  introLines: readonly StoryLine[];
  outroLines: readonly StoryLine[];
  banterDemon: readonly string[];
}

export const SECTOR13_GATES: readonly GateSpec[] = [
  {
    gateId: 1,
    title: 'Врата Горы',
    location: 'Храм Тории, Япония',
    demonName: 'По Конг',
    demonTitle: 'Демон Горы',
    demonElement: 'Гора',
    demonAccent: '#10B981',
    mapX: 84,
    mapY: 31,
    colorCount: 5,
    crystalTarget: 12,
    timeLimitSec: 105,
    star2Score: 7500,
    star3Score: 13000,
    layout: [
      '........',
      '........',
      '..L..L..',
      '........',
      '........',
      '..L..L..',
      '........',
      '........',
    ],
    introLines: [
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Аман, тревога высшего уровня! Шкатулка Паньку пропала, а в горах Японии открылись первые из Восьми Врат Демонов.',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Я всего лишь хотел спокойно разобрать археологические находки… Ладно, Блэк, где Вальмонт и что там за дух?',
      },
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Ай-яй! Призрак Шендю вселился в Вальмонта и пробудил По Конг — Демона Горы! Собирай Кристаллы Печати в фишках… И ещё кое-что! Совмещай 4 в ряд ради Бомбы и дважды один цвет — чтобы разбудить Тотем!',
      },
      {
        speaker: 'demon',
        speakerName: 'По Конг · Демон Горы',
        text: 'Ха-ха! Маленький археолог посмел прийти на мой пир? Гора раздавит твои игрушки прежде, чем закроется портал!',
      },
    ],
    outroLines: [
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Ю Мо Гуй Гвай Фай Ди Зао! Портал запечатан! По Конг отправляется обратно в Преисподнюю!',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Уф, это было тяжело… Смотри, Дядя, мы забрали силу Ветра для следующего тотема. Пора лететь в Гонконг!',
      },
    ],
    banterDemon: [
      'По Конг голодна! Слишком медленно, Аман!',
      'Камни горы не сломать обычными ходами!',
      'Не смей собирать мои Кристаллы Печати!',
    ],
  },
  {
    gateId: 2,
    title: 'Врата Ветра',
    location: 'Гавань Гонконга',
    demonName: 'Сяо Фунг',
    demonTitle: 'Демон Ветра',
    demonElement: 'Ветер',
    demonAccent: '#06B6D4',
    mapX: 74,
    mapY: 45,
    colorCount: 5,
    crystalTarget: 15,
    timeLimitSec: 105,
    star2Score: 9500,
    star3Score: 16000,
    layout: [
      'X......X',
      '........',
      '..L..L..',
      '...LL...',
      '...LL...',
      '..L..L..',
      '........',
      'X......X',
    ],
    introLines: [
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Ураган прямо в центре Гонконга — и синоптики здесь ни при чём. Шкатулка Паньку открыла Врата Ветра в старой бухте.',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Держусь за шляпу… точнее, за дреды! Сяо Фунг уже запер часть реликвий воздушными цепями.',
      },
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Цепи рвутся совпадением или взрывом Бомбы радиуса 4! И ещё кое-что — не забудь экипировать Тотем Ветра в Мастерской после победы!',
      },
      {
        speaker: 'demon',
        speakerName: 'Сяо Фунг · Демон Ветра',
        text: 'Моего дыхания хватит, чтобы сдуть весь Сектор 13 в океан! Попробуй устоять, Аман!',
      },
    ],
    outroLines: [
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Штиль в гавани! Вальмонт опять сбежал с Шкатулкой — Сектор 13 засёк сигнал высоко в горах Тибета.',
      },
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Там спит Чанг Зу — Демон Грома! Одевайся теплее, Аман, гроза будет жаркой!',
      },
    ],
    banterDemon: [
      'Ветер спутает все твои комбинации!',
      'Шторм только начинается, археолог!',
      'Мои печати ветра не так просто сорвать!',
    ],
  },
  {
    gateId: 3,
    title: 'Врата Грома',
    location: 'Пики Тибета',
    demonName: 'Чанг Зу',
    demonTitle: 'Демон Грома',
    demonElement: 'Гром',
    demonAccent: '#EAB308',
    mapX: 61,
    mapY: 36,
    colorCount: 6,
    crystalTarget: 17,
    timeLimitSec: 110,
    star2Score: 11500,
    star3Score: 19000,
    layout: [
      '........',
      '.I....I.',
      '..S..S..',
      '...LL...',
      '...LL...',
      '..S..S..',
      '.I....I.',
      '........',
    ],
    introLines: [
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Молнии бьют прямо в древний монастырь! Блэк, тут даже компас крутится как бешеный.',
      },
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Чанг Зу заряжает каменные колонны вокруг портала. Каменные блоки ломаются соседними совпадениями и твоими Бомбами.',
      },
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Собирай 5 фишек в ряд, чтобы получить Молнию Ци — она сотрёт с поля весь цвет разом! Ю Мо Гуй Гвай Фай Ди Зао!',
      },
      {
        speaker: 'demon',
        speakerName: 'Чанг Зу · Демон Грома',
        text: 'Я — повелитель молний! Твои жалкие реликвии сгорят дотла!',
      },
    ],
    outroLines: [
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Гроза стихла! Тотем Грома теперь на нашей стороне — посмотрим, что скажет Шендю.',
      },
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Без передышки, Аман: телескоп в древней обсерватории засёк аномалию гравитации. Это Цо Лан — Демон Луны.',
      },
    ],
    banterDemon: [
      'Почувствуй гнев небесного грома!',
      'Камни Тибета остановят твой каскад!',
      'Молния всегда быстрее смертного!',
    ],
  },
  {
    gateId: 4,
    title: 'Врата Луны',
    location: 'Лунная Обсерватория',
    demonName: 'Цо Лан',
    demonTitle: 'Демон Луны',
    demonElement: 'Луна',
    demonAccent: '#A855F7',
    mapX: 52,
    mapY: 28,
    colorCount: 6,
    crystalTarget: 19,
    timeLimitSec: 110,
    star2Score: 13500,
    star3Score: 22000,
    layout: [
      'X..II..X',
      '..I..I..',
      '.I.LL.I.',
      '........',
      '........',
      '.I.LL.I.',
      '..I..I..',
      'X..II..X',
    ],
    introLines: [
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Осторожно, Аман! Цо Лан управляет притяжением и лунным холодом — смотри, сколько ледяных печатей на поле!',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'И гравитация шалит… Хорошо, что Песочные часы Ци дают лишние секунды. Закроем лунный разлом до затмения!',
      },
      {
        speaker: 'demon',
        speakerName: 'Цо Лан · Демон Луны',
        text: 'Я сдвину саму Луну с орбиты, и ни один смертный из Сектора 13 не посмеет помешать мне!',
      },
    ],
    outroLines: [
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Орбита Луны стабилизирована, отличная работа! Но сейсмографы в Испании только что зашкалили.',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Подземный демон? Дай угадаю — Дай Гуй, Демон Земли. Уже собираю рюкзак!',
      },
    ],
    banterDemon: [
      'Холод Луны заморозит твоё время!',
      'Твои ходы невесомы против силы притяжения!',
      'Затмение всё ближе, Аман…',
    ],
  },
  {
    gateId: 5,
    title: 'Врата Земли',
    location: 'Катакомбы Испании',
    demonName: 'Дай Гуй',
    demonTitle: 'Демон Земли',
    demonElement: 'Земля',
    demonAccent: '#84CC16',
    mapX: 16,
    mapY: 34,
    colorCount: 6,
    crystalTarget: 21,
    timeLimitSec: 115,
    star2Score: 15500,
    star3Score: 25000,
    layout: [
      '........',
      '.S....S.',
      '..L..L..',
      '.S.II.S.',
      '.S.II.S.',
      '..L..L..',
      '.S....S.',
      '........',
    ],
    introLines: [
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Подземные руины дрожат под ногами! Каменных преград тут больше, чем в пирамидах.',
      },
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Тотем Горы и Бомбы из четвёрок — лучшее оружие против камней Дай Гуя! И ещё кое-что: держи серию ходов, чтобы разжечь Ярость Ци ×5!',
      },
      {
        speaker: 'demon',
        speakerName: 'Дай Гуй · Демон Земли',
        text: 'Грррах! Эти тоннели станут твоим склепом, археолог!',
      },
    ],
    outroLines: [
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Дай Гуй вернулся под замок, а у нас теперь есть его Тотем Земли — бомб на поле станет ещё больше!',
      },
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Следующая точка — крылатый Демон Неба Си Ву. Он захватил старую башню на западе.',
      },
    ],
    banterDemon: [
      'Земля проглотит твои реликвии!',
      'Пробей мои каменные стены, если сможешь!',
      'Под землёй время на моей стороне!',
    ],
  },
  {
    gateId: 6,
    title: 'Врата Неба',
    location: 'Небесная Башня',
    demonName: 'Си Ву',
    demonTitle: 'Демон Неба',
    demonElement: 'Небо',
    demonAccent: '#38BDF8',
    mapX: 25,
    mapY: 22,
    colorCount: 6,
    crystalTarget: 22,
    timeLimitSec: 115,
    star2Score: 17500,
    star3Score: 28000,
    layout: [
      'XX....XX',
      'X.L..L.X',
      '..I..I..',
      '...SS...',
      '...SS...',
      '..I..I..',
      'X.L..L.X',
      'XX....XX',
    ],
    introLines: [
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Си Ву — самый хитрый из восьмёрки. Он разорвал саму решётку портала по краям, места для манёвра меньше.',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Меньше клеток — значит каждый взрыв Бомбы радиусом 4 накроет почти всю башню! Мне нравится эта математика.',
      },
      {
        speaker: 'demon',
        speakerName: 'Си Ву · Демон Неба',
        text: 'Хе-хе, забавный смертный! Попробуй дотянуться до небес с земли!',
      },
    ],
    outroLines: [
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Крылья Си Ву сложены, а Тотем Неба будет сам собирать для нас кристаллы! Осталось всего двое…',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Шендю и Демон Воды Бай Цза. Сектор 13 уже поймал сигнал в древних акведуках Рима!',
      },
    ],
    banterDemon: [
      'Хе-хе! Ловко, но с неба виднее!',
      'Слишком тесно для твоих комбинаций?',
      'Небесный разлом не закроется так просто!',
    ],
  },
  {
    gateId: 7,
    title: 'Врата Воды',
    location: 'Римские Акведуки',
    demonName: 'Бай Цза',
    demonTitle: 'Демон Воды',
    demonElement: 'Вода',
    demonAccent: '#3B82F6',
    mapX: 27,
    mapY: 31,
    colorCount: 6,
    crystalTarget: 25,
    timeLimitSec: 120,
    star2Score: 20000,
    star3Score: 32000,
    layout: [
      'X......X',
      '.IL..LI.',
      '.S....S.',
      '..I..I..',
      '..I..I..',
      '.S....S.',
      '.IL..LI.',
      'X......X',
    ],
    introLines: [
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Вода поднимается прямо из древних акведуков! Бай Цза пытается затопить весь квартал.',
      },
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Два сильных тотема и прокачанные Песочные часы спасут положение! И ещё кое-что: Крест Ци из Г/Т-комбо смывает целый ряд и столбец!',
      },
      {
        speaker: 'demon',
        speakerName: 'Бай Цза · Демон Воды',
        text: 'Вы посмели лишить меня подводного дворца? Океан поглотит и Шкатулку, и твой Сектор 13!',
      },
    ],
    outroLines: [
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Семь из восьми врат запечатаны! Аман, мы вычислили логово Шендю — древняя Цитадель Дракона, финал всей операции.',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Тогда не заставим Дракона ждать. Заберём Шкатулку Паньку домой!',
      },
    ],
    banterDemon: [
      'Прилив смоет твой счётчик времени!',
      'Мои воды глубже любых руин!',
      'Семерых запечатал, но меня не одолеешь!',
    ],
  },
  {
    gateId: 8,
    title: 'Врата Огня · Финал',
    location: 'Цитадель Дракона Шендю',
    demonName: 'Шендю',
    demonTitle: 'Повелитель Огня',
    demonElement: 'Огонь',
    demonAccent: '#EF4444',
    mapX: 17,
    mapY: 56,
    colorCount: 6,
    crystalTarget: 28,
    timeLimitSec: 125,
    star2Score: 24000,
    star3Score: 38000,
    layout: [
      'X.I..I.X',
      '.SL..LS.',
      'I..LL..I',
      '.L.SS.L.',
      '.L.SS.L.',
      'I..LL..I',
      '.SL..LS.',
      'X.I..I.X',
    ],
    introLines: [
      {
        speaker: 'demon',
        speakerName: 'Шендю · Повелитель Огня',
        text: 'Ты запечатал моих братьев и сестёр, Аман… Впечатляет! Но в Цитадели Дракона Шкатулка Паньку подчиняется только пламени!',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Твоя эпоха закончилась, Шендю. Со мной Сектор 13, магия Дяди и сила всех тотемов, которые мы отняли у твоей семейки!',
      },
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Последний рывок, Аман! Магия должна победить магию! Ю Мо Гуй Гвай Фай Ди Зао!',
      },
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Запечатай все 28 Кристаллов — и Шкатулка Паньку навеки останется в хранилище Сектора 13!',
      },
    ],
    outroLines: [
      {
        speaker: 'uncle',
        speakerName: 'Дядя',
        text: 'Ю Мо Гуй Гвай Фай Ди Зао! Восемь Врат закрыты! Шендю вновь изгнан из мира людей!',
      },
      {
        speaker: 'aman',
        speakerName: 'Аман',
        text: 'Наконец-то можно выпить чаю без падающих потолков и древних проклятий…',
      },
      {
        speaker: 'black',
        speakerName: 'Капитан Блэк · Сектор 13',
        text: 'Гениальная работа, Аман! Сектор 13 в долгу перед тобой. А если захочешь проверить мастерство — «Бесконечный разлом» всегда открыт для новых рекордов.',
      },
    ],
    banterDemon: [
      'Пламя Дракона сожжёт твои кристаллы!',
      'Шкатулка Паньку принадлежит мне, Аман!',
      'Никакие заклинания Дяди тебя не спасут!',
    ],
  },
];

export const LIVE_BANTER = {
  onBomb: [
    { speaker: 'aman' as SpeakerId, name: 'Аман', text: 'Бум! Вот это радиус взрыва — 4 клетки насквозь!' },
    { speaker: 'uncle' as SpeakerId, name: 'Дядя', text: 'Осторожнее с антиквариатом! Хотя… бабахнуло красиво!' },
    { speaker: 'black' as SpeakerId, name: 'Блэк', text: 'Сейсмодатчики Сектора 13 зашкалили. Отличный подрыв!' },
  ],
  onLightning: [
    { speaker: 'aman' as SpeakerId, name: 'Аман', text: 'Пять в ряд! Молния Ци сносит весь цвет с поля!' },
    { speaker: 'uncle' as SpeakerId, name: 'Дядя', text: 'Магия побеждает магию! Чистая энергия Ци!' },
  ],
  onCross: [
    { speaker: 'aman' as SpeakerId, name: 'Аман', text: 'Крест Ци — пробиваем ряд и столбец одним ударом!' },
    { speaker: 'black' as SpeakerId, name: 'Блэк', text: 'Ювелирная точность, Аман!' },
  ],
  onTotem: [
    { speaker: 'uncle' as SpeakerId, name: 'Дядя', text: 'Ю Мо Гуй Гвай Фай Ди Зао! Тотем пробудился!' },
    { speaker: 'aman' as SpeakerId, name: 'Аман', text: 'Дважды один цвет — и сила тотема наша!' },
  ],
  onFrenzy: [
    { speaker: 'aman' as SpeakerId, name: 'Аман', text: 'Ярость Ци на максимуме! Каскад за каскадом!' },
    { speaker: 'uncle' as SpeakerId, name: 'Дядя', text: 'Не останавливайся, Аман! Очки множатся!' },
  ],
  onLowTime: [
    { speaker: 'uncle' as SpeakerId, name: 'Дядя', text: 'И ещё кое-что! Осталось мало времени — лови Песочные часы!' },
    { speaker: 'black' as SpeakerId, name: 'Блэк', text: 'Аман, портал схлопывается! Добирай оставшиеся кристаллы!' },
  ],
  onAlmostDone: [
    { speaker: 'aman' as SpeakerId, name: 'Аман', text: 'Осталось всего пара кристаллов — запечатываем врата!' },
    { speaker: 'uncle' as SpeakerId, name: 'Дядя', text: 'Почти готово! Ещё один точный ход!' },
  ],
};
