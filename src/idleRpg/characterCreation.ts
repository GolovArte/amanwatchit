import type {
  RpgBackstoryDefinition,
  RpgBackstoryId,
  RpgHeroGender,
  RpgStarterClassId,
  RpgStarterClassPreset,
} from '../types/idleRpg.ts';

/**
 * Extensible declarative registry of class-specific hero backstories (3 distinct character archetypes per starter class).
 * Each backstory includes tailored male and female narrative variants where appropriate.
 */
export const RPG_BACKSTORY_LIST: readonly RpgBackstoryDefinition[] = [
  // ===================== WARRIOR =====================
  {
    id: 'warrior_citadel_oath',
    classId: 'warrior',
    name: 'Воспитанник гарнизона',
    tagline: 'Закалён на стенах Дубового Щита',
    description:
      'С юности ты держал строй рядом с бойцами Командира Роланда. Ты веришь в дисциплину, крепкий щит и данное слово — и никогда не бросаешь товарища на поле боя.',
    byGender: {
      male: {
        name: 'Воспитанник гарнизона',
        tagline: 'Закалён на стенах Дубового Щита',
        description:
          'С юности ты держал строй рядом с бойцами Командира Роланда. Ты веришь в дисциплину, крепкий щит и данное слово — и никогда не бросаешь товарища на поле боя.',
      },
      female: {
        name: 'Воспитанница гарнизона',
        tagline: 'Закалена на стенах Дубового Щита',
        description:
          'Среди суровых латников Роланда тебе приходилось доказывать право на меч вдвое упорнее. Теперь твой строй держится твёрже каменной стены, а стража советуется с тобой перед вылазками.',
      },
    },
    bonusStats: { strength: 2, maxHp: 15 },
    bonusGold: 0,
    bonusSummary: '+2 Сила · +15 HP',
  },
  {
    id: 'warrior_arena_duelist',
    classId: 'warrior',
    name: 'Бывший турнирный боец',
    tagline: 'Привык побеждать один на один',
    description:
      'Ты сражался на ярмарочных аренах ради славы и звонких монет, пока не устал от потешных поединков. В настоящем бою ты хладнокровно ищешь брешь в броне и уважаешь сильного соперника.',
    byGender: {
      male: {
        name: 'Бывший турнирный боец',
        tagline: 'Привык побеждать один на один',
        description:
          'Ты сражался на ярмарочных аренах ради славы и звонких монет, пока не устал от потешных поединков. В настоящем бою ты хладнокровно ищешь брешь в броне и уважаешь сильного соперника.',
      },
      female: {
        name: 'Чемпионка ристалищ',
        tagline: 'Покорила арены до прихода в Элдорию',
        description:
          'Твоё имя скандировали трибуны, когда ты раз за разом обезоруживала спесивых рыцарей. Ты пришла в Элдорию за настоящим испытанием — и бьёшь точно в уязвимое место.',
      },
    },
    bonusStats: { damage: 2, critChance: 3 },
    bonusGold: 0,
    bonusSummary: '+2 Урон · +3% Крит',
  },
  {
    id: 'warrior_fallen_house',
    classId: 'warrior',
    name: 'Сын павшего дома',
    tagline: 'Хранит честь забытого герба',
    description:
      'От родовой крепости остались лишь старая печать и верный меч. Ты держишься с тихим достоинством, умеешь говорить со знатью на равных и намерен вернуть своему имени былое уважение.',
    byGender: {
      male: {
        name: 'Сын павшего дома',
        tagline: 'Хранит честь забытого герба',
        description:
          'От родовой крепости остались лишь старая печать и верный меч. Ты держишься с тихим достоинством, умеешь говорить со знатью на равных и намерен вернуть своему имени былое уважение.',
      },
      female: {
        name: 'Наследница павшего дома',
        tagline: 'Несёт знамя забытого рода',
        description:
          'Когда земли твоего рода разорили, ты не склонила голову, а надела доспехи и вышла на дорогу. Твоя выправка внушает уважение даже суровым командирам, а щит хранит старый герб.',
      },
    },
    bonusStats: { defense: 2, charisma: 2 },
    bonusGold: 0,
    bonusSummary: '+2 Защита · +2 Харизма',
  },

  // ===================== BARBARIAN =====================
  {
    id: 'barbarian_frost_clan',
    classId: 'barbarian',
    name: 'Воин ледяных хребтов',
    tagline: 'Пережил три зимы в одиночку',
    description:
      'Выросший среди бурь и волчьих стай, ты презираешь вычурные церемонии и доверяешь только весу секиры. Боль лишь разжигает в тебе упрямую северную кровь.',
    byGender: {
      male: {
        name: 'Воин ледяных хребтов',
        tagline: 'Пережил три зимы в одиночку',
        description:
          'Выросший среди бурь и волчьих стай, ты презираешь вычурные церемонии и доверяешь только весу секиры. Боль лишь разжигает в тебе упрямую северную кровь.',
      },
      female: {
        name: 'Дочь ледяных хребтов',
        tagline: 'Вскормлена бурями северных скал',
        description:
          'В твоём клане не делали скидок ни на мороз, ни на силу врага. Ты пришла в долину в волчьей шкуре, смеёшься в лицо опасности и первой бросаешься в самую гущу схватки.',
      },
    },
    bonusStats: { strength: 2, maxHp: 20 },
    bonusGold: 0,
    bonusSummary: '+2 Сила · +20 HP',
  },
  {
    id: 'barbarian_beast_breaker',
    classId: 'barbarian',
    name: 'Зверобой диких пустошей',
    tagline: 'Мерит подвиг размером клыков',
    description:
      'Мелкие разбойники тебе скучны — ты вышел в Элдорию ради древних энтов, големов и Пепельного Дракона. Чем крупнее зверь, тем шире твоя ухмылка перед ударом.',
    byGender: {
      male: {
        name: 'Зверобой диких пустошей',
        tagline: 'Мерит подвиг размером клыков',
        description:
          'Мелкие разбойники тебе скучны — ты вышел в Элдорию ради древних энтов, големов и Пепельного Дракона. Чем крупнее зверь, тем шире твоя ухмылка перед ударом.',
      },
      female: {
        name: 'Укротительница чудовищ',
        tagline: 'Собирает трофеи северных зверей',
        description:
          'Ты в одиночку выходила против матёрых хищников, пока другие прятались за частоколом. Каждый шрам для тебя — история победы, а каждый новый монстр — желанный вызов.',
      },
    },
    bonusStats: { damage: 3, critChance: 2 },
    bonusGold: 0,
    bonusSummary: '+3 Урон · +2% Крит',
  },
  {
    id: 'barbarian_broken_chains',
    classId: 'barbarian',
    name: 'Беглый боец ям',
    tagline: 'Сломал цепи и ушёл на волю',
    description:
      'Годы в подпольных боях научили тебя выживать под любым градом ударов. Теперь над тобой нет хозяев — ты сам выбираешь, за кого сражаться и кому крушить щиты.',
    byGender: {
      male: {
        name: 'Беглый боец ям',
        tagline: 'Сломал цепи и ушёл на волю',
        description:
          'Годы в подпольных боях научили тебя выживать под любым градом ударов. Теперь над тобой нет хозяев — ты сам выбираешь, за кого сражаться и кому крушить щиты.',
      },
      female: {
        name: 'Разбившая оковы',
        tagline: 'Вырвалась из неволи с секирой в руках',
        description:
          'Тебя пытались сломить в северных каменоломнях, но лишь выковали несгибаемую ярость. Ты остро чувствуешь чужую несправедливость и никогда не отступаешь, защищая слабых.',
      },
    },
    bonusStats: { defense: 2, strength: 1, maxHp: 10 },
    bonusGold: 0,
    bonusSummary: '+2 Защита · +1 Сила · +10 HP',
  },

  // ===================== MAGE =====================
  {
    id: 'mage_rune_tower',
    classId: 'mage',
    name: 'Подмастерье рунной башни',
    tagline: 'Искатель забытых формул арканы',
    description:
      'Пыльные архивы стали тебе тесны — настоящая магия живёт в руинах и древних обелисках. Ты скрупулёзно записываешь каждую встреченную руну и раскусываешь тайны быстрее вражеского удара.',
    byGender: {
      male: {
        name: 'Подмастерье рунной башни',
        tagline: 'Искатель забытых формул арканы',
        description:
          'Пыльные архивы стали тебе тесны — настоящая магия живёт в руинах и древних обелисках. Ты скрупулёзно записываешь каждую встреченную руну и раскусываешь тайны быстрее вражеского удара.',
      },
      female: {
        name: 'Исследовательница рунной башни',
        tagline: 'Увидела живую магию за страницами книг',
        description:
          'Наставники твердили, что теория важнее экспедиций, но ты сама отправилась к древним святилищам Элдории. Твой острый ум мгновенно раскладывает любое заклятие на чистые нити.',
      },
    },
    bonusStats: { intellect: 3, damage: 1 },
    bonusGold: 0,
    bonusSummary: '+3 Интеллект · +1 Урон',
  },
  {
    id: 'mage_wild_spark',
    classId: 'mage',
    name: 'Самоучка с дикой искрой',
    tagline: 'Укротил стихию без академий',
    description:
      'Магия проснулась в тебе сама во время летней грозы и навсегда изменила судьбу. Ты не любишь строгих правил и полагаешься на интуицию, мощные вспышки и дерзкий расчёт.',
    byGender: {
      male: {
        name: 'Самоучка с дикой искрой',
        tagline: 'Укротил стихию без академий',
        description:
          'Магия проснулась в тебе сама во время летней грозы и навсегда изменила судьбу. Ты не любишь строгих правил и полагаешься на интуицию, мощные вспышки и дерзкий расчёт.',
      },
      female: {
        name: 'Хранительница дикой искры',
        tagline: 'Стихия откликается на её шёпот',
        description:
          'Тебе не понадобились пышные мантии академий, чтобы заставить молнию и пламя слушать твою волю. В бою ты доверяешь чутью и обрушиваешь на врагов неожиданные критические всполохи.',
      },
    },
    bonusStats: { damage: 2, critChance: 4, intellect: 1 },
    bonusGold: 0,
    bonusSummary: '+2 Урон · +4% Крит · +1 Интеллект',
  },
  {
    id: 'mage_court_astrologer',
    classId: 'mage',
    name: 'Опальный придворный маг',
    tagline: 'Видит скрытые мотивы по звёздам',
    description:
      'Ты слишком точно предсказал интриги столичных вельмож и предпочёл уехать до рассвета. В Элдории ты легко находишь общий язык с наставниками и выгодно торгуешься за редкие артефакты.',
    byGender: {
      male: {
        name: 'Опальный придворный маг',
        tagline: 'Видит скрытые мотивы по звёздам',
        description:
          'Ты слишком точно предсказал интриги столичных вельмож и предпочёл уехать до рассвета. В Элдории ты легко находишь общий язык с наставниками и выгодно торгуешься за редкие артефакты.',
      },
      female: {
        name: 'Придворная прорицательница',
        tagline: 'Читает судьбы и тайные замыслы',
        description:
          'В столице тебя опасались за прямоту и умение видеть ложь насквозь. Уйдя в вольные странствия, ты сохранила безупречные манеры, острый язык и приличный запас золота на дорогу.',
      },
    },
    bonusStats: { intellect: 2, charisma: 2 },
    bonusGold: 15,
    bonusSummary: '+2 Интеллект · +2 Харизма · +15 золота',
  },

  // ===================== RANGER =====================
  {
    id: 'ranger_whispering_grove',
    classId: 'ranger',
    name: 'Страж Шепчущей Рощи',
    tagline: 'Знает каждую звериную тропу',
    description:
      'Ты вырос под сенью вековых дубов и слышишь шаги гоблина за сотню шагов. Лес для тебя — не враг, а живой союзник, и ты пришёл очистить его от расползающейся скверны.',
    byGender: {
      male: {
        name: 'Страж Шепчущей Рощи',
        tagline: 'Знает каждую звериную тропу',
        description:
          'Ты вырос под сенью вековых дубов и слышишь шаги гоблина за сотню шагов. Лес для тебя — не враг, а живой союзник, и ты пришёл очистить его от расползающейся скверны.',
      },
      female: {
        name: 'Дитя Шепчущей Рощи',
        tagline: 'Различает шёпот ветра и шаг хищника',
        description:
          'С детства ты бродила среди янтарных полян и выхаживала раненых зверей. Твои шаги неслышны, а стрела ложится точно в цель ещё до того, как враг успеет поднять клинок.',
      },
    },
    bonusStats: { agility: 2, critChance: 3 },
    bonusGold: 0,
    bonusSummary: '+2 Ловкость · +3% Крит',
  },
  {
    id: 'ranger_border_scout',
    classId: 'ranger',
    name: 'Пограничный дозорный',
    tagline: 'Первым встречает беду на тракте',
    description:
      'Месяцы в дозорах у туманных болот приучили тебя спать вполглаза и не терять самообладания в засаде. Ты ценишь надёжный тисовый лук и всегда держишь путь отступления открытым.',
    byGender: {
      male: {
        name: 'Пограничный дозорный',
        tagline: 'Первым встречает беду на тракте',
        description:
          'Месяцы в дозорах у туманных болот приучили тебя спать вполглаза и не терять самообладания в засаде. Ты ценишь надёжный тисовый лук и всегда держишь путь отступления открытым.',
      },
      female: {
        name: 'Разведчица дальних рубежей',
        tagline: 'Проходила там, где отступали отряды',
        description:
          'Ты чертила карты пограничных топей, пока другие боялись выйти за ворота. Холодная голова и выдержка позволяют тебе выходить невредимой из самых опасных переделок.',
      },
    },
    bonusStats: { agility: 2, defense: 1, maxHp: 10 },
    bonusGold: 0,
    bonusSummary: '+2 Ловкость · +1 Защита · +10 HP',
  },
  {
    id: 'ranger_bounty_tracker',
    classId: 'ranger',
    name: 'Охотник за головами',
    tagline: 'Всегда доводит контракт до конца',
    description:
      'Ты берёшься за поиски пропавших обозов и сбежавших злодеев не из романтики, а из мастерства. Твёрдая рука, внимательный взгляд и честная плата — вот твой кодекс.',
    byGender: {
      male: {
        name: 'Охотник за головами',
        tagline: 'Всегда доводит контракт до конца',
        description:
          'Ты берёшься за поиски пропавших обозов и сбежавших злодеев не из романтики, а из мастерства. Твёрдая рука, внимательный взгляд и честная плата — вот твой кодекс.',
      },
      female: {
        name: 'Вольная следопытка',
        tagline: 'Не упускает ни добычу, ни награду',
        description:
          'Купцы и старосты платят тебе вперёд, потому что знают: если ты взяла след, дело будет доведено до конца. В твоём колчане нет лишних стрел, а в кошельке всегда звенит запас золота.',
      },
    },
    bonusStats: { damage: 2, agility: 1 },
    bonusGold: 15,
    bonusSummary: '+2 Урон · +1 Ловкость · +15 золота',
  },

  // ===================== ROGUE =====================
  {
    id: 'rogue_alley_shadow',
    classId: 'rogue',
    name: 'Тень портовых улочек',
    tagline: 'Привык рассчитывать только на себя',
    description:
      'С малых лет ты научился бегать быстрее стражи и находить тайные лазы там, где другие видят глухую стену. В Элдории тебя манят не похвалы, а легендарные сокровища Затопленных Руин.',
    byGender: {
      male: {
        name: 'Тень портовых улочек',
        tagline: 'Привык рассчитывать только на себя',
        description:
          'С малых лет ты научился бегать быстрее стражи и находить тайные лазы там, где другие видят глухую стену. В Элдории тебя манят не похвалы, а легендарные сокровища Затопленных Руин.',
      },
      female: {
        name: 'Призрак старых крыш',
        tagline: 'Проходит сквозь замки и заслоны',
        description:
          'Ты выросла среди тесных переулков, где выживает не самый сильный, а самый быстрый и наблюдательный. Твои клинки бьют без шума, а спокойная улыбка сбивает с толку любого противника.',
      },
    },
    bonusStats: { agility: 2, critChance: 4 },
    bonusGold: 0,
    bonusSummary: '+2 Ловкость · +4% Крит',
  },
  {
    id: 'rogue_silver_tongue',
    classId: 'rogue',
    name: 'Обаятельный авантюрист',
    tagline: 'Умеет договориться даже с врагом',
    description:
      'Зачем лезть напролом, если можно выведать пароль за кружкой эля? Ты с лёгкостью очаровываешь торговцев, разгадываешь блеф и наносишь решающий удар в нужную секунду.',
    byGender: {
      male: {
        name: 'Обаятельный авантюрист',
        tagline: 'Умеет договориться даже с врагом',
        description:
          'Зачем лезть напролом, если можно выведать пароль за кружкой эля? Ты с лёгкостью очаровываешь торговцев, разгадываешь блеф и наносишь решающий удар в нужную секунду.',
      },
      female: {
        name: 'Искусная интриганка',
        tagline: 'Знает цену каждому слову и секрету',
        description:
          'На ярмарках и в тавернах ты слышишь вдвое больше, чем говорят вслух. Твоё обаяние открывает двери быстрее отмычки, а припасённые монеты выручают в любую минуту.',
      },
    },
    bonusStats: { charisma: 3, agility: 1 },
    bonusGold: 20,
    bonusSummary: '+3 Харизма · +1 Ловкость · +20 золота',
  },
  {
    id: 'rogue_guild_defector',
    classId: 'rogue',
    name: 'Беглец из гильдии ножей',
    tagline: 'Оставил тёмные заказы в прошлом',
    description:
      'Тебя учили читать яды, механизмы ловушек и слабые места латников. Устав выполнять чужие грязные приказы, ты ушёл в Элдорию, чтобы применить опасные навыки по собственной воле.',
    byGender: {
      male: {
        name: 'Беглец из гильдии ножей',
        tagline: 'Оставил тёмные заказы в прошлом',
        description:
          'Тебя учили читать яды, механизмы ловушек и слабые места латников. Устав выполнять чужие грязные приказы, ты ушёл в Элдорию, чтобы применить опасные навыки по собственной воле.',
      },
      female: {
        name: 'Отступница гильдии теней',
        tagline: 'Разорвала контракт и выбрала свой путь',
        description:
          'Бывшие наставники до сих пор ищут тебя за отказ исполнить подлый заказ. Ты безупречно разбираешься в ловушках и тайнописи, а в бою действуешь с ледяной точностью.',
      },
    },
    bonusStats: { intellect: 2, damage: 2 },
    bonusGold: 0,
    bonusSummary: '+2 Интеллект · +2 Урон',
  },

  // ===================== WANDERER =====================
  {
    id: 'wanderer_caravan_envoy',
    classId: 'wanderer',
    name: 'Купеческий переговорщик',
    tagline: 'Прошёл десяток ярмарок с полным кошельком',
    description:
      'Ты годами водил обозы между городами, торговался с кузнецами и улаживал споры на перекрёстках. Ты не привязан к одному оружию — берёшь в руки то, что нужнее дороге сегодня.',
    byGender: {
      male: {
        name: 'Купеческий переговорщик',
        tagline: 'Прошёл десяток ярмарок с полным кошельком',
        description:
          'Ты годами водил обозы между городами, торговался с кузнецами и улаживал споры на перекрёстках. Ты не привязан к одному оружию — берёшь в руки то, что нужнее дороге сегодня.',
      },
      female: {
        name: 'Посланница караванов',
        tagline: 'Знает дороги, языки и нрав каждого города',
        description:
          'Ты сопровождала торговые экспедиции там, где иные не решались ступить. Люди легко доверяют тебе свои тайны, а твой дорожный кошелёк никогда не пустует.',
      },
    },
    bonusStats: { charisma: 3 },
    bonusGold: 20,
    bonusSummary: '+3 Харизма · +20 золота',
  },
  {
    id: 'wanderer_chronicler',
    classId: 'wanderer',
    name: 'Бродячий летописец',
    tagline: 'Собирает забытые легенды Элдории',
    description:
      'Ты отправился в путь с дорожной сумкой и тетрадью, чтобы своими глазами увидеть древние руины и героев прежних эпох. Любопытство часто заводит тебя в опасности, но смекалка всегда выводит к награде.',
    byGender: {
      male: {
        name: 'Бродячий летописец',
        tagline: 'Собирает забытые легенды Элдории',
        description:
          'Ты отправился в путь с дорожной сумкой и тетрадью, чтобы своими глазами увидеть древние руины и героев прежних эпох. Любопытство часто заводит тебя в опасности, но смекалка всегда выводит к награде.',
      },
      female: {
        name: 'Хранительница дорожных хроник',
        tagline: 'Записывает судьбы и древние предания',
        description:
          'Тебя манят не титулы, а неизведанные земли и живые истории людей. Ты одинаково уверенно читаешь древние надписи и держишь клинок, когда приключение требует смелости.',
      },
    },
    bonusStats: { intellect: 2, agility: 1, charisma: 1 },
    bonusGold: 0,
    bonusSummary: '+2 Интеллект · +1 Ловкость · +1 Харизма',
  },
  {
    id: 'wanderer_storm_survivor',
    classId: 'wanderer',
    name: 'Переживший бурю скиталец',
    tagline: 'Привык полагаться на выдержку и удачу',
    description:
      'После того как ты чудом выбрался из обвала в дальних горах, тебя уже ничем не запугать. Ты спокойно меняешь стиль боя под любую угрозу и твёрдо стоишь на ногах.',
    byGender: {
      male: {
        name: 'Переживший бурю скиталец',
        tagline: 'Привык полагаться на выдержку и удачу',
        description:
          'После того как ты чудом выбрался из обвала в дальних горах, тебя уже ничем не запугать. Ты спокойно меняешь стиль боя под любую угрозу и твёрдо стоишь на ногах.',
      },
      female: {
        name: 'Несгибаемая странница',
        tagline: 'Прошла сотни вёрст вопреки невзгодам',
        description:
          'Ты привыкла ночевать под открытым небом и самостоятельно латать своё снаряжение. У тебя лёгкая походка, крепкий характер и редкое умение выстоять там, где сдаются другие.',
      },
    },
    bonusStats: { defense: 1, strength: 1, maxHp: 15 },
    bonusGold: 0,
    bonusSummary: '+1 Защита · +1 Сила · +15 HP',
  },
];

export const RPG_BACKSTORY_MAP: Readonly<Record<RpgBackstoryId, RpgBackstoryDefinition>> =
  Object.fromEntries(RPG_BACKSTORY_LIST.map((b) => [b.id, b])) as Record<
    RpgBackstoryId,
    RpgBackstoryDefinition
  >;

/** Backwards-compatible mapping for older saved backstory IDs in existing databases. */
const LEGACY_BACKSTORY_ALIASES: Readonly<Record<string, RpgBackstoryId>> = {
  citadel_guard: 'warrior_citadel_oath',
  grove_tracker: 'ranger_whispering_grove',
  rune_scholar: 'mage_rune_tower',
  caravan_envoy: 'wanderer_caravan_envoy',
  northern_exile: 'barbarian_frost_clan',
};

export function getBackstoryById(id: string | null | undefined): RpgBackstoryDefinition {
  if (id) {
    if (Object.hasOwn(RPG_BACKSTORY_MAP, id)) {
      return RPG_BACKSTORY_MAP[id as RpgBackstoryId];
    }
    if (Object.hasOwn(LEGACY_BACKSTORY_ALIASES, id)) {
      return RPG_BACKSTORY_MAP[LEGACY_BACKSTORY_ALIASES[id]];
    }
  }
  return RPG_BACKSTORY_LIST[0];
}

export function resolveBackstoryForGender(
  idOrDef: string | RpgBackstoryDefinition | null | undefined,
  gender: RpgHeroGender
): RpgBackstoryDefinition {
  const base =
    typeof idOrDef === 'object' && idOrDef !== null ? idOrDef : getBackstoryById(idOrDef);
  const copy = base.byGender?.[gender];
  if (!copy) return base;
  return {
    ...base,
    name: copy.name,
    tagline: copy.tagline,
    description: copy.description,
  };
}

export function getBackstoriesForClass(
  classId: RpgStarterClassId,
  gender?: RpgHeroGender
): readonly RpgBackstoryDefinition[] {
  const list = RPG_BACKSTORY_LIST.filter((b) => b.classId === classId);
  if (!gender) return list;
  return list.map((b) => resolveBackstoryForGender(b, gender));
}

/**
 * Starter class presets for first-time character creation.
 * Each preset grants an authentic Level-1 equipment kit that immediately activates the chosen class,
 * plus spare gear in the bag so players can still freely change classes anytime by swapping equipment.
 */
export const RPG_STARTER_CLASS_LIST: readonly RpgStarterClassPreset[] = [
  {
    classId: 'warrior',
    equippedIds: ['rusty_shortsword', 'wooden_buckler', 'travelers_tunic'],
    bagIds: ['iron_greataxe', 'oak_runestaff'],
    pitch: 'Надёжный боец с мечом и щитом — высокая защита и уверенные проверки Силы.',
  },
  {
    classId: 'barbarian',
    equippedIds: ['iron_greataxe', 'travelers_tunic'],
    bagIds: ['rusty_shortsword', 'wooden_buckler', 'oak_runestaff'],
    pitch: 'Сокрушительный урон топором и повышенный шанс крита с первого боя.',
  },
  {
    classId: 'mage',
    equippedIds: ['oak_runestaff', 'apprentice_grimoire', 'travelers_tunic'],
    bagIds: ['rusty_shortsword', 'wooden_buckler'],
    pitch: 'Магический посох и гримуар для мощного Интеллекта и расшифровки рун.',
  },
  {
    classId: 'ranger',
    equippedIds: ['hunters_longbow', 'travelers_tunic', 'scout_hood'],
    bagIds: ['rusty_shortsword', 'oak_runestaff'],
    pitch: 'Меткий тисовый лук, высокая Ловкость и частые критические попадания.',
  },
  {
    classId: 'rogue',
    equippedIds: ['worn_daggers', 'travelers_tunic', 'scout_hood'],
    bagIds: ['rusty_shortsword', 'oak_runestaff'],
    pitch: 'Парные клинки, скрытность, максимум Ловкости и смертельный крит.',
  },
  {
    classId: 'wanderer',
    equippedIds: ['travelers_quarterstaff', 'travelers_tunic', 'amber_charm'],
    bagIds: ['rusty_shortsword', 'iron_greataxe', 'oak_runestaff'],
    pitch: 'Сбалансированный искатель с амулетом удачи и набором оружия на выбор.',
  },
];

export const RPG_STARTER_CLASS_MAP: Readonly<Record<RpgStarterClassId, RpgStarterClassPreset>> =
  Object.fromEntries(RPG_STARTER_CLASS_LIST.map((p) => [p.classId, p])) as Record<
    RpgStarterClassId,
    RpgStarterClassPreset
  >;

export const RPG_GENDER_LABELS: Record<RpgHeroGender, string> = {
  male: 'Мужской',
  female: 'Женский',
};

export const RPG_RANDOM_HERO_NAMES: Record<RpgHeroGender, readonly string[]> = {
  male: [
    'Алдрик',
    'Торин',
    'Каэлен',
    'Бранд',
    'Дарьян',
    'Элрик',
    'Гаррет',
    'Рован',
    'Вальтер',
    'Сорен',
  ],
  female: [
    'Ария',
    'Лира',
    'Селена',
    'Фрейя',
    'Мираэль',
    'Элора',
    'Изольда',
    'Астрид',
    'Кассандра',
    'Вейла',
  ],
};
