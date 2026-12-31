import type { RunicSlotOutcome, RunicSlotSymbolId } from '../types/idleRpg.ts';

export const CASTLE_RUNIC_SLOTS_BACKDROP =
  '/src/assets/images/castle_runic_slots_backdrop_1798027736418.webp';

export interface RunicSlotSymbolMeta {
  id: RunicSlotSymbolId;
  name: string;
  shortLabel: string;
  imageUrl: string;
  accentHex: string;
  borderClass: string;
  glowClass: string;
  weight: number;
  isCursed?: boolean;
}

export const RUNIC_SLOT_SYMBOLS: readonly RunicSlotSymbolMeta[] = [
  {
    id: 'rune',
    name: 'Руна Кузни',
    shortLabel: 'Руна',
    imageUrl: '/src/assets/images/slot_symbol_rune_1798027738368.webp',
    accentHex: '#FBBF24',
    borderClass: 'border-[#FBBF24]/85',
    glowClass: 'shadow-[0_0_24px_rgba(251,191,36,0.45)]',
    weight: 10,
  },
  {
    id: 'chest',
    name: 'Сундук сокровищ',
    shortLabel: 'Сундук',
    imageUrl: '/src/assets/images/slot_symbol_chest_1798027735945.webp',
    accentHex: '#F59E0B',
    borderClass: 'border-[#F59E0B]/80',
    glowClass: 'shadow-[0_0_20px_rgba(245,158,11,0.38)]',
    weight: 16,
  },
  {
    id: 'potion',
    name: 'Эликсир удачи',
    shortLabel: 'Зелье',
    imageUrl: '/src/assets/images/slot_symbol_potion_1798027735722.webp',
    accentHex: '#FB7185',
    borderClass: 'border-[#FB7185]/75',
    glowClass: 'shadow-[0_0_18px_rgba(251,113,133,0.32)]',
    weight: 24,
  },
  {
    id: 'sword',
    name: 'Гномий клинок',
    shortLabel: 'Меч',
    imageUrl: '/src/assets/images/slot_symbol_sword_1798027734632.webp',
    accentHex: '#93C5FD',
    borderClass: 'border-[#93C5FD]/70',
    glowClass: 'shadow-[0_0_16px_rgba(147,197,253,0.28)]',
    weight: 28,
  },
  {
    id: 'skull',
    name: 'Проклятый череп',
    shortLabel: 'Череп',
    imageUrl: '/src/assets/images/slot_symbol_skull_1798027736746.webp',
    accentHex: '#34D399',
    borderClass: 'border-[#34D399]/60',
    glowClass: 'shadow-[0_0_18px_rgba(52,211,153,0.28)]',
    weight: 22,
    isCursed: true,
  },
];

export const RUNIC_SLOT_SYMBOL_MAP: Readonly<Record<RunicSlotSymbolId, RunicSlotSymbolMeta>> = {
  rune: RUNIC_SLOT_SYMBOLS[0],
  chest: RUNIC_SLOT_SYMBOLS[1],
  potion: RUNIC_SLOT_SYMBOLS[2],
  sword: RUNIC_SLOT_SYMBOLS[3],
  skull: RUNIC_SLOT_SYMBOLS[4],
};

export interface RunicSlotPaytableRow {
  id: string;
  symbol: RunicSlotSymbolId;
  count: 1 | 2 | 3;
  title: string;
  multiplierText: string;
  highlight?: boolean;
  isCurse?: boolean;
}

export const RUNIC_SLOT_PAYTABLE: readonly RunicSlotPaytableRow[] = [
  { id: 'rune_3', symbol: 'rune', count: 3, title: 'Три Руны Кузни', multiplierText: '×35', highlight: true },
  { id: 'chest_3', symbol: 'chest', count: 3, title: 'Три Сундука', multiplierText: '×15', highlight: true },
  { id: 'potion_3', symbol: 'potion', count: 3, title: 'Три Зелья', multiplierText: '×8' },
  { id: 'sword_3', symbol: 'sword', count: 3, title: 'Три Меча', multiplierText: '×6' },
  { id: 'rune_2', symbol: 'rune', count: 2, title: 'Две Руны (без черепа)', multiplierText: '×3.5' },
  { id: 'chest_2', symbol: 'chest', count: 2, title: 'Два Сундука (без черепа)', multiplierText: '×2.5' },
  { id: 'potion_2', symbol: 'potion', count: 2, title: 'Два Зелья (без черепа)', multiplierText: '×1.6' },
  { id: 'sword_2', symbol: 'sword', count: 2, title: 'Два Меча (без черепа)', multiplierText: '×1.4' },
  { id: 'rune_1', symbol: 'rune', count: 1, title: 'Искра Руны (без черепов)', multiplierText: '×1.2' },
  { id: 'skull_curse', symbol: 'skull', count: 2, title: 'Череп сбивает комбо', multiplierText: '×0', isCurse: true },
];

export type SlotsSnezhokMood =
  | 'idle'
  | 'spinning'
  | 'jackpot'
  | 'big_win'
  | 'win'
  | 'small_win'
  | 'skull_curse'
  | 'lose'
  | 'tease';

const SNEZHOK_SLOTS_QUIPS: Readonly<Record<SlotsSnezhokMood, readonly string[]>> = {
  idle: [
    'Смотри какую гномью бандуру я притащила из подвала! Дёргай за рычаг, хозяин — проверим, любит ли тебя руническая шестерёнка!',
    'Вместо вишенок тут мечи, зелья и сундуки… а ещё черепа — мои любимцы! Готов скормить автомату пару монет?',
    'Гномы клялись, что автомат «абсолютно честный». Я даже смазала рычаг маслом… ну и чуть-чуть подкрутила удачу в свою пользу, хи-хи!',
    'Ну что, герой, боишься латунной коробки? Бросай золото и тяни рычаг — посмотрим, кто сегодня пойдёт без штанов!',
    'Шестерёнки греются, руны светятся, мой карман открыт настежь. Жми, красавчик!',
  ],
  spinning: [
    'Крутись, крутись, родненькая! Черепок, черепок, выходи погулять!',
    'Ох, как трещит! Прямо как твои нервы, когда ставка повышается!',
    'Держи карман шире… или лучше сразу перекладывай золото в мой фартук!',
    'Тс-с-с, слушай, как шестерёнки поют! Ставлю пирожок, что вылезет черепушка!',
    'Вот это разгон! Главное — не моргай, а то пропустишь, как прощаешься с монетами!',
    'Меч? Зелье? Или весёлый костяной привет из подземелья? Сейчас узнаем!',
  ],
  jackpot: [
    'ЧТО?! ЭТО КАК ВООБЩЕ?! Кто пустил сюда трезвого гнома-настройщика?! Отдай половину немедленно!',
    'Эй, машина, ты чего творишь?! Я тебе масло меняла, пыль протирала, а ты ему ВСЮ КАЗНУ высыпала?!',
    'Ого-го… ладно, признаю, глаза у меня чуть на лоб не вылезли! Ты точно руну в рукаве не прятал?!',
    'Мамочки, звенит-то как! Всё, я больше не дружу с гномьей механикой — она переметнулась к хозяину!',
  ],
  big_win: [
    'Ой-ой, нехорошая тенденция! Ты давай тут не привыкай выносить мой любимый автомат!',
    'Три в ряд?! Признавайся, ты перед этим гномам-кузнецам взятку элём дал?!',
    'Хмф! Ну вот, опять блестишь довольный как начищенный самовар… ладно, крути ещё, я отыграюсь!',
    'Красиво легло, не спорю! Только не зазнавайся — в следующем обороте черепа уже точат зубы!',
  ],
  win: [
    'Неплохо-неплохо! Машина решила тебя прикормить, чтобы потом забрать вдвое больше, хи-хи!',
    'Ого, пара совпала! Автомат сегодня подозрительно добрый… надо бы вечером проверить гайки.',
    'Забирай свои монетки, везунчик! Но помни: гномьи шестерёнки всегда берут реванш!',
    'Вот тебе на кружку эля и ещё чуть-чуть. Попробуй-ка повторить, герой!',
  ],
  small_win: [
    'Мелочь, а приятно — прямо как твои отговорки после поражения в блэкджек!',
    'О, монетка обратно выкатилась! Автомат просто дразнит тебя, чтобы ты не уходил!',
    'Руна сверкнула — значит, день ещё не безнадёжен. Давай по-крупному, не жмись!',
    'Скромненько, зато без черепа! Уже победа, если спросишь меня, хи-хи!',
  ],
  skull_curse: [
    'АХА-ХА-ХА! ЧЕРЕПОК ПЕРЕДАЁТ ПРИВЕТ! Вот за это я и обожаю гномью инженерию!',
    'Ой, бедненький, костяная улыбка всё испортила! Ничего, твоё золото в надёжных… моих руках!',
    'Клянусь метлой, эти черепа мне подмигивают! Сдаётся мне, сегодня не твой вечер, хозяин!',
    'Бум — проклятие подземелья! Надо было сначала зелье удачи выпить, а потом за рычаг хвататься!',
    'Ух, какой красавец-череп выкатился! Прямо портрет твоего кошелька после этой крутки, хи-хи!',
  ],
  lose: [
    'Мимо кассы, герой! Зато послушай, как приятно монетка провалилась в мою копилку!',
    'Почти-почти… ну, если закрыть один глаз и представить, что меч — это сундук!',
    'Ничего страшного, гномья машина любит настойчивых. И особенно любит их золотишко!',
    'Вразнобой! Зато красиво мелькало, правда? Давай ещё разок — вдруг в этот раз повезёт!',
    'Хм, пустовато… Может, ты рычаг не с той ноги дёрнул? Попробуй ещё!',
  ],
  tease: [
    'Чего на меня так смотришь? Я тут просто стою, подбадриваю… и считаю, сколько монет уже мои!',
    'Не тычь в горничную, тычь в рычаг! От меня монеты не посыплются, я не сундук!',
    'Ладно-ладно, подую тебе на удачу: ф-ф-фух! Всё, теперь точно выпадет… либо руна, либо три черепа!',
    'Знаешь, почему гномы сделали три барабана? Чтобы у тебя было три шанса разочароваться, хи-хи!',
    'Если выиграешь джекпот — обещаю неделю не шутить про твои носки. Ну… три дня. Ладно, один вечер!',
  ],
};

export const SNEZHOK_SLOTS_QUIP_AUDIO_URLS: Readonly<
  Record<SlotsSnezhokMood, readonly (string | null)[]>
> = {
  idle: [
    '/assets/audio/castle_snezhok/slots_idle_01.ogg',
    '/assets/audio/castle_snezhok/slots_idle_02.ogg',
    '/assets/audio/castle_snezhok/slots_idle_03.ogg',
    '/assets/audio/castle_snezhok/slots_idle_04.ogg',
    '/assets/audio/castle_snezhok/slots_idle_05.ogg',
  ],
  spinning: [
    '/assets/audio/castle_snezhok/slots_spinning_01.ogg',
    '/assets/audio/castle_snezhok/slots_spinning_02.ogg',
    '/assets/audio/castle_snezhok/slots_spinning_03.ogg',
    '/assets/audio/castle_snezhok/slots_spinning_04.ogg',
    '/assets/audio/castle_snezhok/slots_spinning_05.ogg',
    '/assets/audio/castle_snezhok/slots_spinning_06.ogg',
  ],
  jackpot: [
    '/assets/audio/castle_snezhok/slots_jackpot_01.ogg',
    '/assets/audio/castle_snezhok/slots_jackpot_02.ogg',
    '/assets/audio/castle_snezhok/slots_jackpot_03.ogg',
    '/assets/audio/castle_snezhok/slots_jackpot_04.ogg',
  ],
  big_win: [
    '/assets/audio/castle_snezhok/slots_big_win_01.ogg',
    '/assets/audio/castle_snezhok/slots_big_win_02.ogg',
    '/assets/audio/castle_snezhok/slots_big_win_03.ogg',
    '/assets/audio/castle_snezhok/slots_big_win_04.ogg',
  ],
  win: [
    '/assets/audio/castle_snezhok/slots_win_01.ogg',
    '/assets/audio/castle_snezhok/slots_win_02.ogg',
    '/assets/audio/castle_snezhok/slots_win_03.ogg',
    '/assets/audio/castle_snezhok/slots_win_04.ogg',
  ],
  small_win: [
    '/assets/audio/castle_snezhok/slots_small_win_01.ogg',
    '/assets/audio/castle_snezhok/slots_small_win_02.ogg',
    '/assets/audio/castle_snezhok/slots_small_win_03.ogg',
    '/assets/audio/castle_snezhok/slots_small_win_04.ogg',
  ],
  skull_curse: [
    '/assets/audio/castle_snezhok/slots_skull_curse_01.ogg',
    '/assets/audio/castle_snezhok/slots_skull_curse_02.ogg',
    '/assets/audio/castle_snezhok/slots_skull_curse_03.ogg',
    '/assets/audio/castle_snezhok/slots_skull_curse_04.ogg',
    '/assets/audio/castle_snezhok/slots_skull_curse_05.ogg',
  ],
  lose: [
    '/assets/audio/castle_snezhok/slots_lose_01.ogg',
    '/assets/audio/castle_snezhok/slots_lose_02.ogg',
    '/assets/audio/castle_snezhok/slots_lose_03.ogg',
    '/assets/audio/castle_snezhok/slots_lose_04.ogg',
    '/assets/audio/castle_snezhok/slots_lose_05.ogg',
  ],
  tease: [
    '/assets/audio/castle_snezhok/slots_tease_01.ogg',
    '/assets/audio/castle_snezhok/slots_tease_02.ogg',
    '/assets/audio/castle_snezhok/slots_tease_03.ogg',
    '/assets/audio/castle_snezhok/slots_tease_04.ogg',
    '/assets/audio/castle_snezhok/slots_tease_05.ogg',
  ],
};

export const UGOLYOK_SLOTS_QUIPS: Readonly<Record<SlotsSnezhokMood, readonly string[]>> = {
  idle: [
    'Гномья медь, запах раскалённого масла и три барабана. Тяни рычаг, хозяин — посмотрим, обожжёшься или заберёшь золото.',
    'Снежок вечно суетится вокруг этого автомата, а он любит твёрдую руку. Делай ставку и буди руны.',
    'Мечи, зелья, сундуки… и те самые черепа, от которых у всех стынет спина. Мне они даже нравятся. Крути.',
    'Шестерёнки уже тёплые, как угли в камине. Бросай монету — не заставляй машину ждать.',
    'Не смотри на рычаг с таким почтением. Дёргай смелее, я присмотрю, чтобы гномий механизм не схалтурил.',
  ],
  spinning: [
    'Вот этот гул мне по душе… шестерни проснулись. Смотри внимательно, не моргай.',
    'Крутятся ровно, с искрой. Посмотрим, что выплюнет кузня на этот раз.',
    'Мелькает золото, мелькает тень… сейчас барабаны вынесут свой приговор.',
    'Тихо. Слушай, как щёлкают руны. Хороший звук — перед крупным кушем или красивым провалом.',
    'Набирают ход. Либо сейчас посыплются монеты, либо череп тебе подмигнёт.',
  ],
  jackpot: [
    '…Ого. Три в ряд на максимум. Признаю, хозяин, ты заставил меня приподнять бровь — а это бывает редко.',
    'Ну надо же. Гномья машина буквально рассыпалась перед тобой в искрах. Забирай всё до последней монеты.',
    'Неплохо, очень неплохо. Даже я не ожидала такого жара от старой латуни. Снежок умрёт от зависти.',
    'Джекпот. Вот это я понимаю — игра с огоньком. Держи свой куш, заслужил.',
  ],
  big_win: [
    'Красиво легло. Три одинаковых — машина явно к тебе неравнодушна сегодня.',
    'Хм. Вытащил крупный куш почти без усилий. Не расслабляйся, автомат злопамятный.',
    'Искры в твою пользу, хозяин. Забирай золото, пока шестерни не одумались.',
    'Солидный вылов. С таким везением нам скоро придётся расширять сокровищницу.',
  ],
  win: [
    'Аккуратно и со вкусом. Не джекпот, но кошелёк стал тяжелее.',
    'Есть совпадение. Автомат тебя подкармливает — проверяет, хватит ли духу крутить дальше.',
    'Хороший оборот. Монеты твои, а азарт только разгорается.',
    'Чистый выигрыш, без лишнего шума. Вот такой стиль мне нравится.',
  ],
  small_win: [
    'Скромная искра, но и из искры разгорается костёр. Крути ещё.',
    'Мелочь вернулась обратно в ладонь. Машина просто дразнит тебя.',
    'Немного золота на удачу — и ни одного черепа. Уже неплохой знак.',
    'Разминка для рычага. Давай посмотрим, на что ты способен по-настоящему.',
  ],
  skull_curse: [
    'Хм… зелёный оскал подземелья. Череп сжёг твою комбинацию дотла, хозяин.',
    'Проклятый череп. Не переживай — он просто напомнил, кто здесь главный. И заодно согрел казну.',
    'Вот и костяной гость пожаловал. Красивый, правда? Жаль, что дорогой.',
    'Один взгляд черепа — и золото испарилось. Попробуй отыграться, я не тороплюсь.',
    'Усмешка подземелья. Снежок бы сейчас расхохоталась, а я просто тихо приберу ставку.',
  ],
  lose: [
    'Мимо. Барабаны легли холодно — но угли ещё тлеют, попробуй снова.',
    'Пустой оборот. Зато звякнула монета внутри — приятный, честный звук.',
    'Не в этот раз, хозяин. Автомат любит тех, у кого крепкие нервы и глубокий кошелёк.',
    'Вразнобой. Дёргай рычаг ещё — кузня не прощает нерешительных.',
    'Холостой ход. Ничего, следующий бросок шестерёнок может вспыхнуть золотом.',
  ],
  tease: [
    'Если думаешь, что мой взгляд приносит удачу — смотри сколько угодно. Ставку это, правда, не отменяет.',
    'Снежок вечно прыгает вокруг барабанов, а я просто знаю, когда металл готов сдаться. Тяни рычаг.',
    'Не отвлекайся на мой плащ, хозяин — следи за рунами. Они коварнее, чем кажутся.',
    'Хочешь секрет? Автомат чувствует сомнение. Дёргай так, будто золото уже твоё.',
    'Если выбьешь три Руны Кузни — так уж и быть, заварю тебе самый крепкий пряный кофе в замке.',
  ],
};

export const UGOLYOK_SLOTS_QUIP_AUDIO_URLS: Readonly<
  Record<SlotsSnezhokMood, readonly (string | null)[]>
> = {
  idle: [null, null, null, null, null],
  spinning: [null, null, null, null, null],
  jackpot: [null, null, null, null],
  big_win: [null, null, null, null],
  win: [null, null, null, null],
  small_win: [null, null, null, null],
  skull_curse: [null, null, null, null, null],
  lose: [null, null, null, null, null],
  tease: [null, null, null, null, null],
};

export function getSnezhokSlotsQuipAudioUrl(
  mood: SlotsSnezhokMood,
  text: string | null | undefined
): string | null {
  if (!text) return null;
  const idx = SNEZHOK_SLOTS_QUIPS[mood]?.indexOf(text) ?? -1;
  if (idx < 0) return null;
  return SNEZHOK_SLOTS_QUIP_AUDIO_URLS[mood]?.[idx] ?? null;
}

export function getCastleSlotsQuipAudioUrl(
  host: 'snezhok' | 'ugolyok',
  mood: SlotsSnezhokMood,
  text: string | null | undefined
): string | null {
  if (!text) return null;
  if (host === 'ugolyok') {
    const idx = UGOLYOK_SLOTS_QUIPS[mood]?.indexOf(text) ?? -1;
    if (idx < 0) return null;
    return UGOLYOK_SLOTS_QUIP_AUDIO_URLS[mood]?.[idx] ?? null;
  }
  return getSnezhokSlotsQuipAudioUrl(mood, text);
}

export interface SlotsQuipHistory {
  recent: string[];
}

export function createSlotsQuipHistory(): SlotsQuipHistory {
  return { recent: [] };
}

export function mapSlotOutcomeToMood(outcome: RunicSlotOutcome): SlotsSnezhokMood {
  switch (outcome) {
    case 'jackpot':
      return 'jackpot';
    case 'big_win':
      return 'big_win';
    case 'win':
      return 'win';
    case 'small_win':
      return 'small_win';
    case 'skull_curse':
      return 'skull_curse';
    case 'lose':
      return 'lose';
    default:
      return 'idle';
  }
}

export function pickCastleSlotsQuip(
  host: 'snezhok' | 'ugolyok',
  mood: SlotsSnezhokMood,
  currentText: string | null,
  history?: SlotsQuipHistory
): string {
  const source = host === 'ugolyok' ? UGOLYOK_SLOTS_QUIPS : SNEZHOK_SLOTS_QUIPS;
  const pool = source[mood] ?? source.idle;
  const recentSet = new Set(history?.recent ?? []);
  let candidates = pool.filter((line) => line !== currentText && !recentSet.has(line));
  if (candidates.length === 0) {
    candidates = pool.filter((line) => line !== currentText);
  }
  if (candidates.length === 0) {
    candidates = [...pool];
  }
  const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
  if (history) {
    history.recent.push(picked);
    if (history.recent.length > 6) {
      history.recent.shift();
    }
  }
  return picked;
}

export function pickSnezhokSlotsQuip(
  mood: SlotsSnezhokMood,
  currentText: string | null,
  history?: SlotsQuipHistory
): string {
  return pickCastleSlotsQuip('snezhok', mood, currentText, history);
}
