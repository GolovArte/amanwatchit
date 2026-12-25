export const CASTLE_MAID_NPC_ID = 'maid_snezhok';
export const CASTLE_BLACKJACK_TABLE_BACKDROP =
  '/src/assets/images/castle_blackjack_table_1797777724785.jpg';

export type CastleRoomKey =
  | 'overview'
  | 'castle_living_room'
  | 'castle_kitchen'
  | 'castle_mushroom_cellar'
  | 'castle_alchemy_lab'
  | 'castle_bedroom'
  | 'castle_library'
  | 'castle_map_room'
  | 'castle_observatory'
  | 'castle_garden_baths'
  | 'castle_armory'
  | 'castle_training_hall'
  | 'castle_forge'
  | 'castle_treasury'
  | 'castle_command_room';

export const CASTLE_ROOM_KEYS: readonly CastleRoomKey[] = [
  'overview',
  'castle_living_room',
  'castle_kitchen',
  'castle_mushroom_cellar',
  'castle_alchemy_lab',
  'castle_bedroom',
  'castle_library',
  'castle_map_room',
  'castle_observatory',
  'castle_garden_baths',
  'castle_armory',
  'castle_training_hall',
  'castle_forge',
  'castle_treasury',
  'castle_command_room',
];

export const CASTLE_ROOM_LABELS: Readonly<Record<CastleRoomKey, string>> = {
  overview: 'Большой зал',
  castle_living_room: 'Гостиная с камином',
  castle_kitchen: 'Кухня',
  castle_mushroom_cellar: 'Грибница',
  castle_alchemy_lab: 'Алхимическая лаборатория',
  castle_bedroom: 'Спальня',
  castle_library: 'Библиотека',
  castle_map_room: 'Зал карты',
  castle_observatory: 'Обсерватория',
  castle_garden_baths: 'Бани в саду',
  castle_armory: 'Оружейная',
  castle_training_hall: 'Тренировочный зал',
  castle_forge: 'Кузница',
  castle_treasury: 'Сокровищница',
  castle_command_room: 'Командная комната',
};

export function normalizeCastleRoomKey(zoneId: string | null | undefined): CastleRoomKey {
  if (
    zoneId === 'castle_living_room' ||
    zoneId === 'castle_kitchen' ||
    zoneId === 'castle_mushroom_cellar' ||
    zoneId === 'castle_alchemy_lab' ||
    zoneId === 'castle_bedroom' ||
    zoneId === 'castle_library' ||
    zoneId === 'castle_map_room' ||
    zoneId === 'castle_observatory' ||
    zoneId === 'castle_garden_baths' ||
    zoneId === 'castle_armory' ||
    zoneId === 'castle_training_hall' ||
    zoneId === 'castle_forge' ||
    zoneId === 'castle_treasury' ||
    zoneId === 'castle_command_room'
  ) {
    return zoneId;
  }
  return 'overview';
}

export function pickInitialCastleCompanionRooms(
  companionIds: readonly string[],
  existing?: Readonly<Record<string, CastleRoomKey>>,
  allowedRoomKeys?: readonly CastleRoomKey[]
): Record<string, CastleRoomKey> {
  const next: Record<string, CastleRoomKey> = {};
  const allowedPool =
    allowedRoomKeys && allowedRoomKeys.length > 0 ? allowedRoomKeys : CASTLE_ROOM_KEYS;
  const allowedSet = new Set<CastleRoomKey>(allowedPool);
  const availableRooms = [...allowedPool];
  for (let i = availableRooms.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [availableRooms[i], availableRooms[j]] = [availableRooms[j], availableRooms[i]];
  }
  companionIds.forEach((npcId, idx) => {
    const prevRoom = existing?.[npcId];
    const validPrev = prevRoom && allowedSet.has(prevRoom) ? prevRoom : null;
    next[npcId] = validPrev ?? availableRooms[idx % availableRooms.length] ?? 'overview';
  });
  return next;
}

const CASTLE_ROOM_GRAPH: Readonly<Record<CastleRoomKey, readonly CastleRoomKey[]>> = {
  overview: [
    'castle_garden_baths',
    'castle_treasury',
    'castle_command_room',
    'castle_bedroom',
    'castle_living_room',
  ],
  castle_living_room: ['overview', 'castle_kitchen'],
  castle_kitchen: ['castle_living_room', 'castle_mushroom_cellar'],
  castle_mushroom_cellar: ['castle_kitchen', 'castle_alchemy_lab'],
  castle_alchemy_lab: ['castle_mushroom_cellar'],
  castle_garden_baths: ['overview', 'castle_armory'],
  castle_armory: ['castle_garden_baths', 'castle_training_hall', 'castle_forge'],
  castle_training_hall: ['castle_armory'],
  castle_forge: ['castle_armory'],
  castle_bedroom: ['overview', 'castle_library'],
  castle_library: ['castle_bedroom', 'castle_map_room', 'castle_observatory'],
  castle_map_room: ['castle_library'],
  castle_observatory: ['castle_library'],
  castle_treasury: ['overview'],
  castle_command_room: ['overview'],
};

export function pickNextCastleCompanionRoom(
  currentRoom: CastleRoomKey,
  allowedRoomKeys?: readonly CastleRoomKey[]
): CastleRoomKey {
  const baseNeighbors = CASTLE_ROOM_GRAPH[currentRoom] ?? ['overview'];
  if (!allowedRoomKeys || allowedRoomKeys.length === 0) {
    return baseNeighbors[Math.floor(Math.random() * baseNeighbors.length)] ?? 'overview';
  }
  const allowedSet = new Set<CastleRoomKey>(allowedRoomKeys);
  const neighbors = baseNeighbors.filter((room) => allowedSet.has(room));
  if (neighbors.length === 0) {
    return allowedSet.has('overview') ? 'overview' : allowedRoomKeys[0];
  }
  return neighbors[Math.floor(Math.random() * neighbors.length)] ?? 'overview';
}

export const SNEZHOK_ROOM_COMMENTS: Readonly<Record<CastleRoomKey, readonly string[]>> = {
  overview: [
    'Ого, сам хозяин пожаловал! Сапоги-то об коврик вытри, я этот мрамор до блеска натирала, пока ты там гоблинов гонял!',
    'Вы посмотрите, как важно вышагивает! Прямо император Элдории… а носки по углам всё равно мне собирать.',
    'Большой зал сверкает, как твоё самолюбие, милый. Может, бросим эту важность и раскинем партийку в блэкджек?',
    'Не стой столбом на входе, хозяин — сквозняк всех призраков простудит. Пошли лучше за стол, я колоду уже размяла!',
    'Каждый раз, когда ты заходишь в зал, люстра сама собой подмигивает. Или это я тебе подмигиваю — кто ж разберёт?',
    'Трофеи протёрты, пыль изгнана, карты перетасованы. Осталось только выяснить, куда ты снова дел половину своего золота.',
  ],
  castle_living_room: [
    'Слушай, хозяин, я конечно не жалуюсь, но мне кажется, через этот камин кто-то постоянно входит и выходит в другой мир! То сажа на ковре, то странный ветер, то чужой котёл звенит… ты там портал не приоткрыл случайно?',
    'Опять к камину греться пришёл? Смотри аккуратнее — вдруг из трубы сейчас вывалится какой-нибудь попаданец в тапочках и попросит твой лучший эль!',
    'Вот она, моя любимая комната! Тёплый очаг, большой стол и твои золотые, которые так и просятся в мои ловкие ручки. Сыграем в блэкджек?',
    'Я тут только подмела перед камином, а оттуда снова искры посыпались, будто кто-то дверью в соседнее измерение хлопнул. Чертовщина какая-то, ей-богу!',
    'Садись к столу, красавчик! Обещаю почти не жульничать… ну, только если сам не будешь зевать, глядя не на карты!',
    'В гостиной уютно, как в хорошем кабаке, только хозяин симпатичнее и ставки выше. Давай, не жмись — разложим двадцать одно!',
  ],
  castle_bedroom: [
    'Ух ты, уже в спальню потянуло? Я только-только перину взбила, а ты сейчас опять плюхнешься прямо в доспехах!',
    'Осторожнее, хозяин, под подушкой я нашла три золотых и надкусанный сухарь. Ты тут спишь или клад закапываешь?',
    'Вид с балкона шикарный, кровать огромная… а храпишь ты всё равно так, что на первом этаже бокалы звенят, хи-хи!',
    'Зашёл проверить, хорошо ли я поправила простыни? Идеально! Можешь хоть выспаться, хоть прямо тут со мной в карты перекинуться.',
    'Ого, покои лорда! Признайся честно — ты сюда поднялся отдохнуть или просто покрутиться перед зеркалом без свидетелей?',
    'Если надумаешь вздремнуть — зови, я хотя бы дверь прикрою, чтобы твои спутники не утащили одеяло на опыты.',
  ],
  castle_garden_baths: [
    'О-о-о, банный день! Наконец-то смоешь с себя запах подземелий, пепла и сомнительных трактирных решений!',
    'Водичка — парное молоко, хозяин! Залезай смелее, я отвернусь… ну, почти отвернусь, хи-хи!',
    'Звёздное небо, горячий пар и ни одного монстра вокруг. Если б ещё не твои грязные сапоги у самой купели — был бы чистый рай!',
    'Только не засни в воде, герой, а то вылавливать тебя метелкой из купели мне сегодня совсем не с руки!',
    'Гляди, какой важный в парной сидит! Отмокай как следует — а потом бегом в гостиную, проигрывать мне золотые в блэкджек!',
    'Я туда лепестков подсыпала и травяного настоя плеснула. Будешь пахнуть как знатный герцог, а не как бродячий тролль!',
  ],
  castle_kitchen: [
    'Руки прочь от котла, хозяин! Я только сняла пробу… ну, три раза, чисто ради контроля качества!',
    'О, на запах свежего хлеба и жареного мяса прибежал! Классический герой — сначала спасает мир, потом ищет, чего бы стащить с кухни.',
    'Смотри не споткнись о мешок с мукой, а то будешь выглядеть как привидение из подвала… хотя, может, монстры сами разбегутся!',
    'Сыр на столе не трогай — это на ужин! А вот корочку хлеба можешь взять, пока я отвернулась к печи.',
    'У нас тут жарко, пахнет чесноком и специями — почти как в гостиной, только вместо карт в руках половник!',
    'Если твои спутники ещё раз утащат колбасу прямо с крюка, я начну кормить их варёной репой без соли!',
  ],
  castle_armory: [
    'Ого, сколько железа! Я эти латы до зеркального блеска полировала, а ты сейчас опять их в грязи перемажешь.',
    'Только не трогай ту алебарду мокрыми руками из бани — заржавеет, а потом сам будешь её драить!',
    'Выбираешь себе меч побольше? Хи-хи, ну конечно, настоящий лорд без блестящей игрушки из дома не выйдет.',
    'У тебя тут мечей больше, чем пар чистых носков в спальне. Приоритеты героя во всей красе!',
    'Стой смирно, у тебя на плече пылинка… ой, нет, это просто вмятина от прошлого похода. Ну ладно, так даже грознее!',
    'Заглянул подлечить эго или заточить клинок? Оселок на верстаке справа, а за комплиментами — ко мне!',
  ],
  castle_treasury: [
    'Ну здравствуй, дракон на минималках! Опять пришёл пересчитывать блестяшки под лестницей?',
    'Не волнуйся, я тут ничего не брала… почти. Ну подумаешь, одна маленькая корона — чисто для уборки!',
    'Золото так красиво сияет, что я готова прямо тут жить… если бы ещё не было так прохладно у камней!',
    'Видишь ту кучу монет справа? Предлагаю перенести её ко мне за стол в гостиную — сыграем по-крупному в блэкджек!',
    'Запрятал сокровища прямо под лестницей? Гениально, хозяин, никто ж не догадается… кроме всех, кто зайдёт в Большой зал!',
    'Сундуки ломятся от рубинов и кубков, а ты всё равно ходишь в старом плаще. Скромность тебя не портит… хотя нет, чуть-чуть портит!',
  ],
  castle_mushroom_cellar: [
    'Осторожнее, хозяин! Эти грибочки так ярко светятся, что я в темноте чуть не приняла один за свой потерянный канделябр.',
    'Надеюсь, ты помнишь, какие тут для супа, а какие для того, чтобы потом разговаривать с мебелью…',
    'В грибнице тихо, влажно и загадочно. Идеальное место, чтобы прятать от меня заначку сладкого!',
  ],
  castle_alchemy_lab: [
    'Только ничего не взрывай, милый — я вчера полчаса оттирала фиолетовую пену с потолка!',
    'У нас тут столько разноцветных склянок, что даже люстра завидует. Дай-ка угадаю: зелёная — для силы, розовая — от лени?',
    'Котёл булькает так весело, будто сам готовится к пятничному вечеру. Главное — не перепутай ингредиенты!',
  ],
  castle_training_hall: [
    'Ого, какой боевой настрой! Только чучело не ломай — я его только-только заштопала после прошлой тренировки.',
    'Неплохо машешь клинком, хозяин! Правда, мне кажется, манекен пока держится очень достойно.',
    'Если стрела снова воткнётся в мой любимый гобелен — тренироваться будете без ужина!',
  ],
  castle_forge: [
    'Ох, жарковато тут, прямо как в печи на кухне! Зато подковать удачу в таком месте точно можно.',
    'Слышишь этот звон наковальни? Музыка для настоящих героев… и головная боль для моих ушей!',
    'Только не суй пальцы в горн, герой — я, конечно, горничная заботливая, но перевязывать тебя целый день не хочу.',
  ],
  castle_library: [
    'Тс-с-с! Говори шёпотом — а то разбудишь древние гримуары, и они опять начнут спорить о грамматике.',
    'Столько толстых книг! Я половину прочитала… ну ладно, только корешки протёрла, зато блестят!',
    'Знание — сила, хозяин! А ещё отличная подставка под кружку, если никто не видит.',
  ],
  castle_map_room: [
    'Смотри-ка, сколько флажков! Признайся, хозяин — ты правда планируешь поход или просто играешь в короля?',
    'Я подвинула один красный флажок на юг, чтобы карта выглядела симпатичнее. Надеюсь, войну не начнёт!',
    'Весь мир на одном столе… а ключи от кладовой ты всё равно умудряешься терять.',
  ],
  castle_observatory: [
    'Какое звёздное небо сегодня! Посмотри в телескоп — может, там видно, когда ты наконец перестанешь проигрывать мне в карты.',
    'Здесь так спокойно и высоко, что даже швабра кажется волшебной метлой!',
    'Я посчитала все звёзды над башней. Получилось ровно столько, сколько монет ты должен мне за уборку!',
  ],
  castle_command_room: [
    'Ого, вот это штаб! Сколько солдатиков и карт на одном столе — только не вздумай сказать, что я нечаянно сдула половину твоей армии пылью!',
    'Я тут переставила одного всадника на фланг, чтобы композиция смотрелась наряднее. Если что — скажешь, это гениальный манёвр!',
    'Сидишь за столом, двигаешь фигурки, строишь планы… главное, не забудь про главный поход — к ужину в гостиной!',
  ],
};

export const SNEZHOK_ROOM_COMMENT_AUDIO_URLS: Readonly<
  Record<CastleRoomKey, readonly (string | null)[]>
> = {
  overview: [
    '/assets/audio/castle_snezhok/room_overview_01.ogg',
    '/assets/audio/castle_snezhok/room_overview_02.ogg',
    '/assets/audio/castle_snezhok/room_overview_03.ogg',
    '/assets/audio/castle_snezhok/room_overview_04.ogg',
    '/assets/audio/castle_snezhok/room_overview_05.ogg',
    '/assets/audio/castle_snezhok/room_overview_06.ogg',
  ],
  castle_living_room: [
    '/assets/audio/castle_snezhok/room_castle_living_room_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_living_room_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_living_room_03.ogg',
    '/assets/audio/castle_snezhok/room_castle_living_room_04.ogg',
    '/assets/audio/castle_snezhok/room_castle_living_room_05.ogg',
    '/assets/audio/castle_snezhok/room_castle_living_room_06.ogg',
  ],
  castle_bedroom: [
    '/assets/audio/castle_snezhok/room_castle_bedroom_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_bedroom_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_bedroom_03.ogg',
    '/assets/audio/castle_snezhok/room_castle_bedroom_04.ogg',
    '/assets/audio/castle_snezhok/room_castle_bedroom_05.ogg',
    '/assets/audio/castle_snezhok/room_castle_bedroom_06.ogg',
  ],
  castle_garden_baths: [
    '/assets/audio/castle_snezhok/room_castle_garden_baths_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_garden_baths_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_garden_baths_03.ogg',
    '/assets/audio/castle_snezhok/room_castle_garden_baths_04.ogg',
    '/assets/audio/castle_snezhok/room_castle_garden_baths_05.ogg',
    '/assets/audio/castle_snezhok/room_castle_garden_baths_06.ogg',
  ],
  castle_kitchen: [
    '/assets/audio/castle_snezhok/room_castle_kitchen_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_kitchen_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_kitchen_03.ogg',
    '/assets/audio/castle_snezhok/room_castle_kitchen_04.ogg',
    '/assets/audio/castle_snezhok/room_castle_kitchen_05.ogg',
    '/assets/audio/castle_snezhok/room_castle_kitchen_06.ogg',
  ],
  castle_armory: [
    '/assets/audio/castle_snezhok/room_castle_armory_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_armory_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_armory_03.ogg',
    '/assets/audio/castle_snezhok/room_castle_armory_04.ogg',
    '/assets/audio/castle_snezhok/room_castle_armory_05.ogg',
    '/assets/audio/castle_snezhok/room_castle_armory_06.ogg',
  ],
  castle_treasury: [
    '/assets/audio/castle_snezhok/room_castle_treasury_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_treasury_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_treasury_03.ogg',
    '/assets/audio/castle_snezhok/room_castle_treasury_04.ogg',
    '/assets/audio/castle_snezhok/room_castle_treasury_05.ogg',
    '/assets/audio/castle_snezhok/room_castle_treasury_06.ogg',
  ],
  castle_mushroom_cellar: [
    '/assets/audio/castle_snezhok/room_castle_mushroom_cellar_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_mushroom_cellar_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_mushroom_cellar_03.ogg',
  ],
  castle_alchemy_lab: [
    '/assets/audio/castle_snezhok/room_castle_alchemy_lab_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_alchemy_lab_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_alchemy_lab_03.ogg',
  ],
  castle_training_hall: [
    '/assets/audio/castle_snezhok/room_castle_training_hall_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_training_hall_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_training_hall_03.ogg',
  ],
  castle_forge: [
    '/assets/audio/castle_snezhok/room_castle_forge_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_forge_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_forge_03.ogg',
  ],
  castle_library: [
    '/assets/audio/castle_snezhok/room_castle_library_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_library_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_library_03.ogg',
  ],
  castle_map_room: [
    '/assets/audio/castle_snezhok/room_castle_map_room_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_map_room_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_map_room_03.ogg',
  ],
  castle_observatory: [
    '/assets/audio/castle_snezhok/room_castle_observatory_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_observatory_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_observatory_03.ogg',
  ],
  castle_command_room: [
    '/assets/audio/castle_snezhok/room_castle_command_room_01.ogg',
    '/assets/audio/castle_snezhok/room_castle_command_room_02.ogg',
    '/assets/audio/castle_snezhok/room_castle_command_room_03.ogg',
  ],
};

export function getSnezhokRoomCommentAudioUrl(
  roomKey: CastleRoomKey,
  text: string | null | undefined
): string | null {
  if (!text) return null;
  const idx = SNEZHOK_ROOM_COMMENTS[roomKey].indexOf(text);
  if (idx < 0) return null;
  return SNEZHOK_ROOM_COMMENT_AUDIO_URLS[roomKey][idx] ?? null;
}

export function getSnezhokRoomCommentKey(roomKey: CastleRoomKey, text: string): string {
  return `${roomKey}::${text}`;
}

export function hasUnplayedSnezhokRoomComment(
  roomKey: CastleRoomKey,
  playedKeys: ReadonlySet<string>
): boolean {
  return SNEZHOK_ROOM_COMMENTS[roomKey].some(
    (line) => !playedKeys.has(getSnezhokRoomCommentKey(roomKey, line))
  );
}

export function pickSnezhokRoomComment(
  roomKey: CastleRoomKey,
  previousText?: string | null,
  preferSignature = false,
  playedKeys?: ReadonlySet<string>
): string {
  const pool = SNEZHOK_ROOM_COMMENTS[roomKey];
  const unplayed = playedKeys
    ? pool.filter((line) => !playedKeys.has(getSnezhokRoomCommentKey(roomKey, line)))
    : pool;
  if (
    preferSignature &&
    pool.length > 0 &&
    (!playedKeys || !playedKeys.has(getSnezhokRoomCommentKey(roomKey, pool[0])))
  ) {
    return pool[0];
  }
  const sourceBase = unplayed.length > 0 ? unplayed : pool;
  const candidates = sourceBase.filter((line) => line !== previousText);
  const source = candidates.length > 0 ? candidates : sourceBase;
  return source[Math.floor(Math.random() * source.length)] ?? pool[0];
}

const GENERAL_COMPANION_CASTLE_STATUSES: readonly string[] = [
  'Точит клинок об золотой подсвечник',
  'Тайком пересчитывает золотые хозяина',
  'Спорит с портретом на стене',
  'Прячет заначку за гобеленом',
  'Тренирует победную позу перед зеркалом',
  'Ищет, кто слопал последний пирожок',
  'Учится жонглировать кубками',
  'Пытается подружиться с пауком в углу',
  'Ворует печенье у Снежка',
  'Репетирует грозный боевой клич шёпотом',
  'Притворяется мраморной статуей',
  'Проверяет, настоящее ли золото на рамах',
  'Раскладывает пасьянс на своём щите',
  'Записывает подвиги с тройным преувеличением',
  'Пытается открыть бутылку зубами',
  'Тестирует мягкость каждого кресла',
  'Считает трещины на потолке',
  'Прячется от швабры Снежка',
  'Спорит со шваброй о тактике боя',
  'Мечтает о двойном жаловании',
  'Ищет тайный ход за книжным шкафом',
  'Выбирает себе самый красивый кубок',
  'Тайно примеряет парадный плащ хозяина',
  'Изображает строгого королевского дворецкого',
  'Подслушивает, над чем опять смеётся Снежок',
  'Придумывает себе титул подлиннее',
  'Проверяет акустику замка громким «Эгегей!»',
  'Клянётся, что видел привидение в тапочках',
  'Сравнивает свой меч с подсвечником',
  'Пытается навести порядок и делает хуже',
];

const ROOM_COMPANION_CASTLE_STATUSES: Readonly<Record<CastleRoomKey, readonly string[]>> = {
  overview: [
    'Скользит в носках по мраморному полу',
    'Торжественно марширует по лестнице',
    'Критикует симметрию колонн',
    'Оценивает высоту потолка на глазок',
    'Отдаёт честь фамильному гербу',
    'Любуется блеском начищенного пола',
    'Пробует эхо в Большом зале',
    'Патрулирует парадный вход с важным видом',
  ],
  castle_living_room: [
    'Подозрительно принюхивается к камину',
    'Проверяет, не дует ли из другого мира',
    'Греет пятки у самого огня',
    'Жарит сосиску на боевом кинжале',
    'Пытается обыграть сам себя в карты',
    'Тайком таскает сыр с большого стола',
    'Подтасовывает колоду в рукаве',
    'Ловит искры камина ладонью',
    'Высматривает портал в дымоходе',
  ],
  castle_bedroom: [
    'Прыгает на перине, пока никто не смотрит',
    'Ищет сундук с сокровищами под кроватью',
    'Строит неприступную крепость из подушек',
    'Любуется панорамой Элдории с балкона',
    'Проверяет шкаф на предмет скелетов',
    'Оценивает мягкость бархатных штор',
    'Тайком дремлет стоя у балдахина',
    'Завидуют размерам хозяйской кровати',
  ],
  castle_garden_baths: [
    'Пускает бумажные кораблики в купели',
    'Ловит мыльные пузыри мечом',
    'Парится до состояния варёного рака',
    'Дегустирует аромат хвойных масел',
    'Болтает ногами в тёплой воде',
    'Слушает вечерних сверчков в саду',
    'Пытается не уронить сапог в купель',
    'Считает звёзды сквозь пар',
  ],
  castle_kitchen: [
    'Тайком пробует похлёбку прямо из котла',
    'Пытается утащить целый круг сыра',
    'Прячет пирожки в походную сумку',
    'Плачет от связки лука и клянётся, что это пыль',
    'Уговаривает Снежка добавить двойную порцию мяса',
    'Оценивает крепость чеснока на зуб',
    'Ворует корочку свежего хлеба с разделочного стола',
  ],
  castle_armory: [
    'Примеряет шлем на два размера больше',
    'Изображает статую рыцаря, пока никто не смотрит',
    'Проверяет баланс каждого меча на стойке',
    'Полирует щит до слепящего блеска',
    'Спорит с манекеном о правильной стойке',
    'Выбирает себе самую пафосную алебарду',
    'Тайком натирает топор маслом для блеска',
  ],
  castle_treasury: [
    'Купается взглядом в горе золотых монет',
    'Проверяет золотые кубки на зуб',
    'Прикидывает, поместится ли корона в рюкзак',
    'Клянётся, что только считает монеты для отчёта',
    'Подбрасывает рубин и чуть не роняет',
    'Любуется отражением в золотом блюде',
    'Строит башенку из слитков золота',
  ],
  castle_mushroom_cellar: [
    'Собирает самые светящиеся шляпки',
    'Спорит, съедобен ли этот гриб',
    'Прячет грибную заначку за бревном',
    'Осторожно нюхает неоновую поганку',
  ],
  castle_alchemy_lab: [
    'Мешает пузырящееся зелье рукояткой кинжала',
    'Пытается сварить эликсир от лени',
    'Подписывает склянки, путая цвета',
    'С удивлением смотрит на синее пламя',
  ],
  castle_training_hall: [
    'Проводит дуэль с соломенным манекеном',
    'Соревнуется в меткости по мишени',
    'Отрабатывает пафосный боевой выпад',
    'Старается не сломать деревянный меч',
  ],
  castle_forge: [
    'Греет ладони у пылающего горна',
    'Бьёт по наковальне ради красивых искр',
    'Оценивает закалку нового клинка',
    'Напевает, качая кузнечные меха',
  ],
  castle_library: [
    'Ищет главу о спрятанных кладах',
    'Листает древний гримуар вниз головой',
    'Катается на приставной лестнице вдоль полок',
    'Засыпает над толстым томом истории',
  ],
  castle_map_room: [
    'Переставляет флажки на карте королевства',
    'Пытается найти кратчайший путь до таверны',
    'Крутит глобус, загадывая следующий поход',
    'Спорит о масштабе нарисованных драконов',
  ],
  castle_observatory: [
    'Разглядывает созвездия через телескоп',
    'Пытается поймать падающую звезду',
    'Крутит латунную модель планет',
    'Придумывает новое название для луны',
  ],
  castle_command_room: [
    'Переставляет фигурки рыцарей на большом столе',
    'Разыгрывает победную битву солдатиками',
    'Изучает тактические карты с умным видом',
    'Прячет лишнего кавалериста в рукав',
    'Спорит с картой, откуда лучше зайти на врага',
  ],
};

const CHARACTER_SPECIFIC_CASTLE_STATUSES: Readonly<Record<string, readonly string[]>> = {
  manya: [
    'Точит когти о самый дорогой ковёр',
    'Охотится на солнечного зайчика',
    'Спит стоя, обняв огромный тесак',
    'Требует миску сметаны и тишины',
    'Урчит так громко, что дрожат стёкла',
    'Скидывает безделушки со стола лапой',
  ],
  detective_iris: [
    'Ищет улики под диваном с лупой',
    'Подозревает Снежка в шулерстве',
    'Снимает отпечатки с винных кубков',
    'Проверяет камин на пространственную аномалию',
    'Составляет досье на каждого в замке',
    'Взламывает замок шкатулки ради разминки',
  ],
  aman: [
    'Оценивает винный погреб замка',
    'Протирает воображаемую барную стойку',
    'Придумывает фирменный коктейль для замка',
    'Критикует температуру хозяйского эля',
  ],
  blacksmith_torin: [
    'Стучит по доспехам и ворчит на закалку',
    'Оценивает ковку каминной решётки',
    'Ищет, куда бы поставить наковальню',
  ],
  commander_roland: [
    'Проверяет обороноспособность окон',
    'Выстраивает стулья по уставу',
    'Докладывает сам себе, что всё спокойно',
  ],
  herbalist_mira: [
    'Подкармливает цветы в кадках зельем',
    'Сушит редкие травы над камином',
    'Заваривает успокоительный чай от шуток Снежка',
  ],
  ranger_lyra: [
    'Высматривает сов на башнях в окно',
    'Проверяет натяжение тетивы на сквозняке',
    'Считает следы грязных сапог на ковре',
  ],
  el_toro: [
    'Показывает бицепсы фамильному портрету',
    'Репетирует выход на ринг по лестнице',
    'Утверждает, что маску снимать нельзя даже в бане',
  ],
  finnick: [
    'Оценивает стоимость серебряных ложек',
    'Придумывает схему быстрой аренды замка',
    'Спорит со Снежком о процентах с банка',
  ],
};

export function pickCastleCompanionStatus(
  npcId: string,
  roomKey: CastleRoomKey,
  previousStatus?: string | null
): string {
  const charPool = CHARACTER_SPECIFIC_CASTLE_STATUSES[npcId] ?? [];
  const roomPool = ROOM_COMPANION_CASTLE_STATUSES[roomKey] ?? [];
  // Weighted selection: character-specific (if any) + room-specific + general pool
  const combined: string[] = [
    ...charPool,
    ...charPool,
    ...roomPool,
    ...GENERAL_COMPANION_CASTLE_STATUSES,
  ];
  const filtered = combined.filter((s) => s !== previousStatus);
  const source = filtered.length > 0 ? filtered : combined;
  return source[Math.floor(Math.random() * source.length)] ?? GENERAL_COMPANION_CASTLE_STATUSES[0];
}

export type BlackjackSnezhokMood =
  | 'idle'
  | 'deal'
  | 'hit'
  | 'double'
  | 'stand'
  | 'blackjack'
  | 'win'
  | 'dealer_bust'
  | 'bust'
  | 'lose'
  | 'push';

export const SNEZHOK_BLACKJACK_QUIPS: Readonly<
  Record<BlackjackSnezhokMood, readonly string[]>
> = {
  idle: [
    'Делай ставку, хозяин! Обещаю, если проиграешь всё золото — я всё равно оставлю тебе один медяк на пирожок.',
    'Зелёное сукно, свечи, звон монет… Ну давай, покажи, такой же ты смелый за столом, как в подземельях!',
    'Выбирай ставку, красавчик. Колода свежая, пальчики ловкие, а фортуна сегодня особенно капризная!',
  ],
  deal: [
    'Карты на столе! Не подглядывай в мою закрытую — хотя можешь подглядывать на меня, я не против.',
    'Раздала красиво, как в лучших салонах Элдории! Ну, рискнёшь взять ещё или струсишь?',
    'Смотри-ка, что пришло! Решайся, хозяин: добираем или остановимся?',
  ],
  hit: [
    'Ого, азартный какой! Держи ещё одну — только не перебери, а то мне даже стыдно станет забирать твоё золото… ну, чуть-чуть.',
    'Люблю смелых! Лови карту, посмотрим, улыбнётся ли тебе удача!',
    'Ещё карту? Да ты сегодня в ударе! Держи!',
  ],
  double: [
    'Удвоение?! Вот это размах! Ставка вдвое выше — сердце бьётся чаще, а золотые уже звенят!',
    'Ох, хозяин пошёл ва-банк на одной карте! Люблю, когда мужчины не мелочатся!',
  ],
  stand: [
    'Решил остановиться? Хорошо, теперь моя очередь вскрывать карты — держись за стул!',
    'Хватит, говоришь? Сейчас Снежок покажет класс крупье!',
  ],
  blackjack: [
    'БЛЭКДЖЕК с раздачи?! Да ты прямо магнит для удачи, хозяин! Держи тройную похвалу и выплату 3 к 2!',
    'Двадцать одно сходу?! Ай-ай, разоришь ты бедную горничную! Ладно, заслужил, забирай свой куш!',
  ],
  win: [
    'Победа за тобой, милый! Забирай золотые, пока я добрая — в следующей раздаче отыграюсь с процентами!',
    'Ох, переиграл Снежка! Признаю, рука лёгкая. Ну что, закрепим успех ещё одной партией?',
    'Твоя взяла! Блестящая рука, хозяин — сегодня явно твой вечер.',
  ],
  dealer_bust: [
    'Ой… перебор у меня! Всё, молчу, не смейся! Забирай выигрыш, везунчик!',
    'Тьфу ты, лишняя карта выскочила! Повезло тебе, хозяин — золото твоё!',
  ],
  bust: [
    'Перебор! Ха-ха, жадность фраера сгубила, хозяин! Монетки переезжают ко мне на новые кружева!',
    'Ой-ой, больше двадцати одного! Не расстраивайся, твоё золото в очень надёжных и симпатичных руках!',
  ],
  lose: [
    'У Снежка рука сильнее! Ничего страшного, красавчик — в бою везёт, значит в картах надо отыгрываться!',
    'Банк забирает горничная! Хи-хи, попробуешь вернуть золотые прямо сейчас?',
    'Красиво обыграла, правда? Ставь ещё, я чувствую, реванш будет горячим!',
  ],
  push: [
    'Ничья! У нас поровну — прямо родственные души! Ставка возвращается, давай переиграем!',
    'Ровно по очкам! Ну вот, даже карты не могут решить, кто из нас хитрее. Ещё раунд?',
  ],
};

export const SNEZHOK_BLACKJACK_QUIP_AUDIO_URLS: Readonly<
  Record<BlackjackSnezhokMood, readonly (string | null)[]>
> = {
  idle: [
    '/assets/audio/castle_snezhok/bj_idle_01.ogg',
    '/assets/audio/castle_snezhok/bj_idle_02.ogg',
    '/assets/audio/castle_snezhok/bj_idle_03.ogg',
  ],
  deal: [
    '/assets/audio/castle_snezhok/bj_deal_01.ogg',
    '/assets/audio/castle_snezhok/bj_deal_02.ogg',
    '/assets/audio/castle_snezhok/bj_deal_03.ogg',
  ],
  hit: [
    '/assets/audio/castle_snezhok/bj_hit_01.ogg',
    '/assets/audio/castle_snezhok/bj_hit_02.ogg',
    '/assets/audio/castle_snezhok/bj_hit_03.ogg',
  ],
  double: [
    '/assets/audio/castle_snezhok/bj_double_01.ogg',
    '/assets/audio/castle_snezhok/bj_double_02.ogg',
  ],
  stand: [
    '/assets/audio/castle_snezhok/bj_stand_01.ogg',
    '/assets/audio/castle_snezhok/bj_stand_02.ogg',
  ],
  blackjack: [
    '/assets/audio/castle_snezhok/bj_blackjack_01.ogg',
    '/assets/audio/castle_snezhok/bj_blackjack_02.ogg',
  ],
  win: [
    '/assets/audio/castle_snezhok/bj_win_01.ogg',
    '/assets/audio/castle_snezhok/bj_win_02.ogg',
    '/assets/audio/castle_snezhok/bj_win_03.ogg',
  ],
  dealer_bust: [
    '/assets/audio/castle_snezhok/bj_dealer_bust_01.ogg',
    '/assets/audio/castle_snezhok/bj_dealer_bust_02.ogg',
  ],
  bust: [
    '/assets/audio/castle_snezhok/bj_bust_01.ogg',
    '/assets/audio/castle_snezhok/bj_bust_02.ogg',
  ],
  lose: [
    '/assets/audio/castle_snezhok/bj_lose_01.ogg',
    '/assets/audio/castle_snezhok/bj_lose_02.ogg',
    '/assets/audio/castle_snezhok/bj_lose_03.ogg',
  ],
  push: [
    '/assets/audio/castle_snezhok/bj_push_01.ogg',
    '/assets/audio/castle_snezhok/bj_push_02.ogg',
  ],
};

export function getSnezhokBlackjackQuipAudioUrl(
  mood: BlackjackSnezhokMood,
  text: string | null | undefined
): string | null {
  if (!text) return null;
  const idx = SNEZHOK_BLACKJACK_QUIPS[mood].indexOf(text);
  if (idx < 0) return null;
  return SNEZHOK_BLACKJACK_QUIP_AUDIO_URLS[mood][idx] ?? null;
}

export interface BlackjackQuipHistory {
  globalTurn: number;
  moodTurnCount: Map<BlackjackSnezhokMood, number>;
  lastMoodTurnByKey: Map<string, number>;
  lastGlobalTurnByKey: Map<string, number>;
}

export function createBlackjackQuipHistory(): BlackjackQuipHistory {
  return {
    globalTurn: 0,
    moodTurnCount: new Map(),
    lastMoodTurnByKey: new Map(),
    lastGlobalTurnByKey: new Map(),
  };
}

export function pickSnezhokBlackjackQuip(
  mood: BlackjackSnezhokMood,
  previous?: string | null,
  history?: BlackjackQuipHistory
): string {
  const pool = SNEZHOK_BLACKJACK_QUIPS[mood];
  if (pool.length === 0) return '';

  let chosen = pool[0];

  if (history) {
    const moodTurn = history.moodTurnCount.get(mood) ?? 0;
    const weights = pool.map((text) => {
      const key = `${mood}::${text}`;
      const lastMoodTurn = history.lastMoodTurnByKey.get(key);
      if (lastMoodTurn === undefined) {
        // Strongly prioritize phrases that have never been heard yet
        return 260;
      }

      const moodAge = moodTurn - lastMoodTurn + 1; // 1 = immediately previous in this mood
      if (pool.length >= 2 && (moodAge <= 1 || text === previous)) {
        // Never repeat the exact same phrase back-to-back within a mood
        return 0;
      }

      if (pool.length >= 3 && moodAge === 2) {
        // Heavily suppress A -> B -> A alternation ("через одну")
        return 1.25;
      }

      const lastGlobalTurn = history.lastGlobalTurnByKey.get(key) ?? 0;
      const globalAge = Math.max(1, history.globalTurn - lastGlobalTurn);
      return Math.pow(moodAge, 3) * 10 + Math.min(80, globalAge * 2.5);
    });

    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    if (totalWeight > 0) {
      let roll = Math.random() * totalWeight;
      chosen = pool[pool.length - 1];
      for (let i = 0; i < pool.length; i += 1) {
        roll -= weights[i];
        if (roll <= 0) {
          chosen = pool[i];
          break;
        }
      }
    } else {
      const filtered = pool.filter((q) => q !== previous);
      const src = filtered.length > 0 ? filtered : pool;
      chosen = src[Math.floor(Math.random() * src.length)] ?? pool[0];
    }

    const nextGlobalTurn = history.globalTurn + 1;
    const nextMoodTurn = moodTurn + 1;
    const chosenKey = `${mood}::${chosen}`;
    history.globalTurn = nextGlobalTurn;
    history.moodTurnCount.set(mood, nextMoodTurn);
    history.lastMoodTurnByKey.set(chosenKey, nextMoodTurn);
    history.lastGlobalTurnByKey.set(chosenKey, nextGlobalTurn);
    return chosen;
  }

  const filtered = pool.filter((q) => q !== previous);
  const src = filtered.length > 0 ? filtered : pool;
  return src[Math.floor(Math.random() * src.length)] ?? pool[0];
}
