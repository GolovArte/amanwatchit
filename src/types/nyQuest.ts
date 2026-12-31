export type MascotPresetId = 'classic_duo_v1' | 'ny_missing_snezhok';

export interface MascotPresetMeta {
  id: MascotPresetId;
  name: string;
  shortName: string;
  description: string;
  placementsSummary: string[];
}

export const DEFAULT_MASCOT_HOME_PRESET: MascotPresetId = 'classic_duo_v1';
export const NY_MISSING_SNEZHOK_PRESET: MascotPresetId = 'ny_missing_snezhok';

export const MASCOT_PRESETS: Record<MascotPresetId, MascotPresetMeta> = {
  classic_duo_v1: {
    id: 'classic_duo_v1',
    name: 'Классический дуэт: Снежок и Уголёк',
    shortName: 'Классический дуэт',
    description:
      'Сохранённая базовая расстановка: Снежок и Уголёк вместе гуляют по сайту и замку Элдории.',
    placementsSummary: [
      'Главная: Снежок и Уголёк на карточках, верёвка Снежка при запуске аукциона',
      'Новости: Снежок у правого края и Уголёк у левого края',
      'Итоги года: праздничная сцена со Снежком',
      'Элдория: Снежок и Уголёк в комнатах замка и доступны как ведущие игр',
    ],
  },
  ny_missing_snezhok: {
    id: 'ny_missing_snezhok',
    name: 'Новогоднее дело: Пропажа Снежка',
    shortName: 'Пропажа Снежка',
    description:
      'Праздничный квест: Снежок исчезла со всех страниц (кроме «Итогов года») и из Элдории, Уголёк плачет, а на сайте и в играх появляются улики.',
    placementsSummary: [
      'Главная и Новости: Снежок отсутствует, Уголёк в слезах просит помочь с поиском улик',
      'Итоги года: единственное место, где по-прежнему видно Снежка',
      'Элдория: Снежка нет в комнатах; в играх замка доступна только Уголёк (на Снежке — «Отсутствует»)',
      'Поиск улик: случайные улики на страницах, внутри открытых окон и за крупные выигрыши у Уголька',
    ],
  },
};

export type NyQuestClueCategory = 'site' | 'modal' | 'eldoria';

export interface NyQuestClueCatalogEntry {
  key: string;
  title: string;
  description: string;
  hintText: string;
  iconKey:
    | 'scarf'
    | 'pawprint'
    | 'bell'
    | 'ribbon'
    | 'ticket'
    | 'snowflake'
    | 'card'
    | 'key'
    | 'lantern'
    | 'diary'
    | 'chip'
    | 'dice'
    | 'rune'
    | 'compass'
    | 'envelope';
  category: NyQuestClueCategory;
}

export const NY_QUEST_MIN_REQUIRED_CLUES = 1;
export const NY_QUEST_MAX_REQUIRED_CLUES = 15;
export const NY_QUEST_DEFAULT_REQUIRED_CLUES = 7;
export const NY_QUEST_MIN_DAILY_CLUE_LIMIT = 0;
export const NY_QUEST_MAX_DAILY_CLUE_LIMIT = 15;
export const NY_QUEST_DEFAULT_DAILY_CLUE_LIMIT = 0;
export const NY_QUEST_DEFAULT_REWARD_COINS = 50;

export const NY_QUEST_CLUE_CATALOG: NyQuestClueCatalogEntry[] = [
  {
    key: 'blue_scarf_thread',
    title: 'Нить от зимнего шарфа',
    description:
      'Тонкая серебристо-голубая нитка зацепилась за край страницы. Точно такой шарф Снежок надевала перед праздником.',
    hintText: 'След уходит не к воротам замка, а в сторону архива «Итогов года».',
    iconKey: 'scarf',
    category: 'site',
  },
  {
    key: 'snowy_pawprints',
    title: 'Снежные следы лапок',
    description:
      'Аккуратная цепочка крошечных следов со свежей изморозью. Похоже, Снежок куда-то спешила в одиночку.',
    hintText: 'Следы ровные — никакой борьбы не было, она ушла добровольно.',
    iconKey: 'pawprint',
    category: 'site',
  },
  {
    key: 'silver_bell',
    title: 'Серебряный бубенчик',
    description:
      'Тот самый звонкий бубенчик с её бантика. Звенит особенно громко, когда рядом открывают календарь года.',
    hintText: 'На металлическом ободке выгравировано: «До боя курантов».',
    iconKey: 'bell',
    category: 'site',
  },
  {
    key: 'clockwork_ticket',
    title: 'Билет в архив 31 декабря',
    description:
      'Сложенный пополам пропуск с пометкой «Архивный портал: граница старого и нового года».',
    hintText: 'Штамп на входе поставлен в 23:57, а отметки о выходе нет!',
    iconKey: 'ticket',
    category: 'modal',
  },
  {
    key: 'unfinished_postcard',
    title: 'Недописанная открытка для Уголька',
    description:
      'Заложенная между карточками тайтлов открытка с рисунком ёлки и подписью: «Уголёк, я готовлю тебе сюрприз…»',
    hintText: 'Значит, между Снежком и Угольком не было никакой ссоры.',
    iconKey: 'card',
    category: 'modal',
  },
  {
    key: 'frost_bookmark',
    title: 'Морозная закладка из списка',
    description:
      'Внутри карточки тайтла лежала ледяная закладка с пометкой: «Не забыть лучший фильм года для коллажа!».',
    hintText: 'Снежок собирала лучшие воспоминания клуба для «Итогов года».',
    iconKey: 'snowflake',
    category: 'modal',
  },
  {
    key: 'red_ribbon_knot',
    title: 'Потерянный алый бантик',
    description:
      'Уголёк сразу узнала эту ленточку — Снежок повязывала её, когда тащила тяжёлую коробку с хлопушками.',
    hintText: 'На ленте — блёстки с новогодней сцены «Итогов года».',
    iconKey: 'ribbon',
    category: 'site',
  },
  {
    key: 'archive_key_tag',
    title: 'Бирка от ключа архива',
    description:
      'Медная бирка с гравировкой «Запасной выход — Итоги года». Сам ключ остался с внутренней стороны.',
    hintText: 'Если дверь занесло метелью снаружи, открыть её можно только со стороны клуба.',
    iconKey: 'key',
    category: 'modal',
  },
  {
    key: 'frozen_lantern_spark',
    title: 'Искра карманного фонарика',
    description:
      'Тёплый огонёк в стеклянной колбе — такими фонариками в клубе подсвечивают тёмные полки архивов.',
    hintText: 'Снежок явно не планировала пропадать надолго и взяла фонарик на пять минут.',
    iconKey: 'lantern',
    category: 'site',
  },
  {
    key: 'hurried_note',
    title: 'Записка на бегу',
    description:
      'Смятый листок из кармана: «Забегу в Итоги года за старой гирляндой и мигом вернусь к Угольку!»',
    hintText: 'Прямое указание, куда именно направилась Снежок перед пропажей.',
    iconKey: 'diary',
    category: 'modal',
  },
  {
    key: 'eldoria_lucky_chip',
    title: 'Забытая фишка Снежка',
    description:
      'При крупном выигрыше из-под сукна выкатилась именная фишка Снежка с приклеенным снежным кристаллом.',
    hintText: 'На обороте нацарапано: «Уголёк, подмени меня за столом на полчасика!»',
    iconKey: 'chip',
    category: 'eldoria',
  },
  {
    key: 'eldoria_ivory_die',
    title: 'Морозная игральная кость',
    description:
      'Необычный кубик с шестёркой в виде снежинки. Снежок оставила его в замке, прежде чем уйти за сюрпризом.',
    hintText: 'Внутри граней видны отблески салюта со страницы «Итогов года».',
    iconKey: 'dice',
    category: 'eldoria',
  },
  {
    key: 'eldoria_frost_rune',
    title: 'Руна календарного разлома',
    description:
      'Выпавшая на барабанах замка руна мягко светится: она реагирует на замёрзший проход между 31 декабря и 1 января.',
    hintText: 'Маги замка подтверждают: никакой дракон в Элдорию не прилетал.',
    iconKey: 'rune',
    category: 'eldoria',
  },
  {
    key: 'midnight_compass',
    title: 'Полуночный компас',
    description:
      'Стрелка компаса не смотрит на север — она упрямо тянется к разделу «Итоги года» и дрожит от метели.',
    hintText: 'Там Снежок всё ещё на связи, просто её засыпало новогодним снегом!',
    iconKey: 'compass',
    category: 'site',
  },
  {
    key: 'sealed_wax_envelope',
    title: 'Конверт с сургучной снежинкой',
    description:
      'Неотправленный конверт с адресом «Всему клубу — открыть 1 января». Внутри пахнет мандаринами и хвоей.',
    hintText: 'Снежок застряла по ту сторону метели, пытаясь донести поздравление.',
    iconKey: 'envelope',
    category: 'modal',
  },
];

export interface NyQuestHypothesis {
  id: string;
  title: string;
  summary: string;
  wrongHint: string;
}

export const NY_QUEST_CORRECT_HYPOTHESIS_ID = 'hypothesis_year_recap_portal';

export const NY_QUEST_HYPOTHESES: NyQuestHypothesis[] = [
  {
    id: 'hypothesis_eldoria_dragon',
    title: 'Похищение ледяным драконом Элдории',
    summary:
      'Снежный дракон пробрался в комнаты замка Элдории и унёс Снежка в далёкую пещеру, пока все праздновали.',
    wrongHint:
      'Перепроверь улики: следы ровные и без борьбы, руны замка спокойны, а Снежок сама оставила записку, что уходит за сюрпризом.',
  },
  {
    id: NY_QUEST_CORRECT_HYPOTHESIS_ID,
    title: 'Сундук-мимик из Элдории у архива «Итогов года»',
    summary:
      'Снежок заглянула в архив «Итогов года» за новогодним сюрпризом для клуба и Уголька, но нашла замаскированный сундук-мимик из Элдории — он захлопнулся и проглотил её, а её эхо осталось видно только в «Итогах года»!',
    wrongHint: '',
  },
  {
    id: 'hypothesis_ugolyok_prank',
    title: 'Хитрый розыгрыш Уголька',
    summary:
      'Уголёк сама спрятала Снежка в чулане, чтобы забрать все карточные столы в замке и внимание клуба себе.',
    wrongHint:
      'Не сходится с уликами: Уголёк искренне плачет и бережёт бантик Снежка, а сама Снежок просила Уголька подменить её за столом лишь на полчаса.',
  },
];

export const NY_QUEST_BADGE_META = {
  id: 'snezhok_rescuer_ny',
  title: 'Спаситель Снежка',
  subtitle: 'Новогоднее расследование клуба',
  description: 'Раскрыл тайну пропажи Снежка и вернул её к Угольку и на все страницы сайта.',
  imageUrl: '/src/assets/images/ny_quest_snezhok_badge_1798525843604.webp',
};

export interface NyQuestConfigDTO {
  active_preset: MascotPresetId;
  home_preset: MascotPresetId;
  required_clues: number;
  daily_clue_limit: number;
  reward_coins: number;
  cycle_version: number;
  updated_at: string | null;
  updated_by_username: string | null;
}

export interface NyQuestClueDTO {
  id: number;
  clue_key: string;
  title: string;
  description: string;
  hint_text: string;
  icon_key: NyQuestClueCatalogEntry['iconKey'];
  category: NyQuestClueCategory;
  source_type: 'page' | 'modal' | 'eldoria';
  surface_id: string;
  surface_label: string;
  found_at: string;
}

export interface NyQuestStateDTO {
  config: NyQuestConfigDTO;
  effective_preset: MascotPresetId;
  quest_active_for_user: boolean;
  snezhok_missing: boolean;
  ugolyok_crying: boolean;
  collected_count: number;
  required_clues: number;
  remaining_clues: number;
  found_today_count: number;
  daily_clue_limit: number;
  daily_limit_reached: boolean;
  can_access_rescue_page: boolean;
  completed: boolean;
  completed_at: string | null;
  coins_awarded: number;
  has_badge: boolean;
  badge_awarded_at: string | null;
  clues: NyQuestClueDTO[];
}

export interface NyQuestSpawnRequestDTO {
  surface_id: string;
  surface_label: string;
  source_type: 'page' | 'modal';
  force?: boolean;
}

export interface NyQuestSpawnTokenDTO {
  token: string;
  clue_key: string;
  icon_key: NyQuestClueCatalogEntry['iconKey'];
  label: string;
  surface_id: string;
  surface_label: string;
  source_type: 'page' | 'modal';
  expires_at_ms: number;
}

export interface NyQuestSpawnResponseDTO {
  spawned: boolean;
  reason?:
    | 'inactive'
    | 'completed'
    | 'enough_clues'
    | 'daily_limit'
    | 'cooldown'
    | 'no_roll'
    | 'pool_exhausted';
  cooldown_remaining_ms?: number;
  clue_spawn: NyQuestSpawnTokenDTO | null;
}

export interface NyQuestClaimResponseDTO {
  claimed: boolean;
  clue: NyQuestClueDTO;
  state: NyQuestStateDTO;
}

export interface NyQuestSolveResponseDTO {
  solved: boolean;
  already_completed?: boolean;
  hint?: string;
  coins_awarded: number;
  coins_balance?: number;
  badge_awarded: boolean;
  state: NyQuestStateDTO;
}

export interface NyQuestAdminUserProgressDTO {
  user_id: number;
  username: string;
  role: 'user' | 'premium' | 'admin';
  collected_count: number;
  found_today_count: number;
  required_clues: number;
  completed: boolean;
  completed_at: string | null;
  coins_awarded: number;
  has_badge: boolean;
  badge_awarded_at: string | null;
}

export interface NyQuestAdminOverviewDTO {
  config: NyQuestConfigDTO;
  presets: MascotPresetMeta[];
  stats: {
    total_users: number;
    participants_count: number;
    completed_count: number;
    badges_awarded_count: number;
  };
  users: NyQuestAdminUserProgressDTO[];
}
