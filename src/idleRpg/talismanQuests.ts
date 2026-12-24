import type { QuestDefinition } from '../types/idleRpg.ts';

/**
 * 25-chapter comedic storyline "Хроника Двенадцати Печатей" inspired by the
 * Twelve Ancient Zodiac Seals and an awakened stone fire-dragon tyrant.
 *
 * Rhythm:
 * - Odd chapters (1, 3, ..., 23): Hunt down a Seal with one of the 10 town NPCs -> receive its strong stat buff.
 * - Even chapters (2, 4, ..., 24): Put the Seal's buff to the test in combat & deliver it to the Vault -> unlock next Seal.
 * - Chapter 25 (Finale): Withdraw ALL 12 Seals at once for a colossal combined buff and defeat Ash Emperor Shen!
 */
export const TALISMAN_STORY_QUESTS: readonly QuestDefinition[] = [
  // =========================================================================
  // 1-2. ПЕЧАТЬ ПЕТУХА (Левитация) — Мэр Олдрик
  // =========================================================================
  {
    id: 'talisman_01_rooster_find',
    title: 'Глава 1: Восьмиугольник в старом щите (Печать Петуха)',
    summary:
      'Мэр Олдрик шепчет о секретном подвале под ратушей и банде «Чёрной Перчатки», охотящейся за древней Печатью Петуха.',
    npcId: 'mayor_aldrick',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 1,
    grantsTalismanId: 'rooster',
    initialStageId: 'rooster_alley',
    stages: {
      rooster_alley: {
        id: 'rooster_alley',
        title: 'Переполох у старого щита',
        narrative:
          'На окраине рощи вы находите древний щит с восьмиугольным камнем — и троих неуклюжих разбойников в одинаковых чёрных перчатках, спорящих, кто понесёт тяжёлый мешок.',
        dialogue: [
          {
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Ш-ш-ш! В подвале под ратушей есть секретный «Отдел № 13». Вчера древний свиток предупредил: просыпается Каменный Дракон Шэнь, а трое бандитов уже ищут его первую печать!',
            audioUrl: '/assets/audio/quests/talisman_01_rooster_find/rooster_alley_01_mayor_aldrick.ogg',
          },
          {
            speaker: 'Финник (Чёрная Перчатка)',
            speakerRole: 'villain',
            text: 'Эй, путник! Отдай-ка нам этот булыжник с петухом. Босс Вальмонт обещал премию, а у меня сапоги прохудились!',
            audioUrl: '/assets/audio/quests/talisman_01_rooster_find/rooster_alley_02_finnick.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Плохой день, очень плохой день... Я вообще-то просто шёл за грибами и неприятностей не ищу!',
            audioUrl: '/assets/audio/quests/talisman_01_rooster_find/rooster_alley_03_hero.ogg',
          },
          {
            speaker: 'Чой (Чёрная Перчатка)',
            speakerRole: 'villain',
            text: 'Крыс, хватай его! Только не урони опять щит себе на ногу!',
            audioUrl: '/assets/audio/quests/talisman_01_rooster_find/rooster_alley_04_chow.ogg',
          },
        ],
        choices: [
          {
            id: 'rooster_acrobatics',
            label: 'Подбросить щит ногой и поймать камень в воздухе',
            description: 'Проверка Ловкости (DC 15) · Бонус для Разбойника и Следопыта',
            check: { stat: 'agility', dc: 15, favoredClasses: ['rogue', 'ranger'] },
            successNextStageId: null,
            successNarrative:
              'Вы ловко выбиваете щит из рук Финника — Печать Петуха вспыхивает золотом, и вы плавно перелетаете через головы ошалевших разбойников! Сила Левитации теперь с вами.',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Вы слегка задели куст, но камень сам приподнял вас на полметра от земли — бандиты в ужасе бросили щит и убежали, крича о летающем призраке!',
            failureHpDamage: 8,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'rooster_bluff',
            label: 'Притвориться, что камень проклят на вечную икоту',
            description: 'Проверка Харизмы (DC 15) · Бонус для Паладина и Странника',
            check: { stat: 'charisma', dc: 15, favoredClasses: ['paladin', 'wanderer'] },
            successNextStageId: null,
            successNarrative:
              'Крыс немедленно икает, роняет щит и уносит ноги вместе с подельниками. Вы забираете Печать Петуха и чувствуете, как сапоги отрываются от земли!',
            successRewardMultiplier: 1.15,
            failureNextStageId: null,
            failureNarrative:
              'Финник не поверил, но тут камень поднял в воздух его собственную дубинку — бандиты сбежали, а Печать Петуха осталась в ваших руках.',
            failureHpDamage: 6,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'rooster_grab_safe',
            label: 'Спокойно толкнуть тележку с бочками им навстречу и забрать камень',
            description: 'Надёжный комедийный манёвр без риска',
            successNextStageId: null,
            successNarrative:
              'Бочки с капустой идеально укладывают всю троицу в кювет. Вы поднимаете Печать Петуха и ощущаете мощный прилив лёгкости и скорости!',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 75, gold: 40, siteCoins: 2 },
  },

  {
    id: 'talisman_02_rooster_deliver',
    title: 'Глава 2: Летающая телега и сейф Отдела № 13',
    summary:
      'Испытайте бафф Печати Петуха в Шепчущей Роще и сдайте камень мэру Олдрику на хранение в секретный сейф.',
    npcId: 'mayor_aldrick',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 2,
    prerequisiteQuestId: 'talisman_01_rooster_find',
    submitsTalismanId: 'rooster',
    requiredKills: 1,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'rooster_vault',
    stages: {
      rooster_vault: {
        id: 'rooster_vault',
        title: 'Секретная дверь за шкафом ратуши',
        narrative:
          'После победы в роще вы возвращаетесь к мэру Олдрику, слегка паря в десяти сантиметрах над брусчаткой. Мэр держит письмо от старого летописца Элдрина с Перекрёстка.',
        dialogue: [
          {
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Ого! Пожалуйста, спустись на пол — у меня от вида летающих налогоплательщиков кружится голова! Кстати, Летописец Элдрин прислал записку.',
            audioUrl: '/assets/audio/talisman_02/01_mayor_aldrick_levitation.ogg',
          },
          {
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Цитирую: «Ай-яй-я! Никому не отдавай камни! Запри Петуха в сейф Отдела № 13! И ещё кое-что — следующий камень уже ищут возле кузницы!»',
            audioUrl: '/assets/audio/talisman_02/02_mayor_aldrick_note.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Жаль расставаться с левитацией — так удобно было не наступать в лужи. Ладно, запирай её на тройной засов!',
            audioUrl: '/assets/audio/talisman_02/03_hero_reply.ogg',
          },
        ],
        choices: [
          {
            id: 'rooster_lock_vault',
            label: 'Сдать Печать Петуха в Хранилище и отправиться к Оружейнице Фрее',
            description: 'Запереть 1-ю печать в сейфе и открыть поиск Печати Быка',
            successNextStageId: null,
            successNarrative:
              'Тяжёлая дверца сейфа Отдела № 13 с лязгом закрывается. 1 из 12 печатей в безопасности! Пора проведать Оружейницу Фрею у кузницы.',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 85, gold: 45, siteCoins: 2 },
  },

  // =========================================================================
  // 3-4. ПЕЧАТЬ БЫКА (Сила Титана) — Оружейница Фрея
  // =========================================================================
  {
    id: 'talisman_03_ox_find',
    title: 'Глава 3: Чемпион в маске и Печать Быка',
    summary:
      'Оружейница Фрея рассказывает о загадочном богатыре Эль Торо, чья пряжка на поясе оказалась древней Печатью Быка.',
    npcId: 'artisan_freya',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 3,
    prerequisiteQuestId: 'talisman_02_rooster_deliver',
    grantsTalismanId: 'ox',
    npcMovesOnAccept: [
      {
        npcId: 'el_toro',
        locationId: 'oakshield_citadel',
        zoneId: 'blacksmith',
        greeting:
          'ХА! Эль Торо вышел на ярмарочный помост у кузницы Фреи — держитесь крепче, амигос!',
      },
      {
        npcId: 'finnick',
        locationId: 'oakshield_citadel',
        zoneId: 'blacksmith',
        greeting:
          'Тсс! Мы тут... э-э... инспектируем качество мыла на ярмарочном помосте!',
      },
    ],
    npcMovesOnComplete: [
      { npcId: 'el_toro', locationId: null },
      { npcId: 'finnick', locationId: null },
    ],
    initialStageId: 'ox_ring',
    stages: {
      ox_ring: {
        id: 'ox_ring',
        title: 'Ярмарочный помост силачей',
        participantNpcIds: ['artisan_freya', 'el_toro', 'finnick'],
        narrative:
          'Возле кузницы толпа ахает: великан в расписной маске быка жонглирует наковальнями, а сбоку уже крадутся громилы Чёрной Перчатки с огромной сетью.',
        dialogue: [
          {
            speaker: 'Оружейница Фрея',
            speakerRole: 'npc',
            text: 'Он загнул три мои лучшие подковы в бантик и заявил, что Эль Торо никогда не снимает маску! Но смотри на его пряжку — это же восьмиугольный камень!',
            audioUrl: '/assets/audio/quests/talisman_03_ox_find/ox_ring_01_artisan_freya.ogg',
          },
          {
            speaker: 'Эль Торо',
            speakerRole: 'npc',
            text: 'ХА! Никто не победит великого Эль Торо! Даже эти подозрительные типы в чёрных перчатках, которые подсыпают мыло на помост!',
            audioUrl: '/assets/audio/quests/talisman_03_ox_find/ox_ring_02_el_toro.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Эль Торо, ваша пряжка — древний артефакт каменного дракона! Без неё вы всё равно сильнее любого в городе, но с ней за вами пойдёт вся банда!',
            audioUrl: '/assets/audio/quests/talisman_03_ox_find/ox_ring_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'ox_honor_wrestle',
            label: 'Помочь Эль Торо вышвырнуть Чёрную Перчатку с помоста плечом к плечу',
            description: 'Проверка Силы (DC 16) · Бонус для Воина, Варвара и Паладина',
            check: { stat: 'strength', dc: 16, favoredClasses: ['warrior', 'barbarian', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Двойной бросок отправляет Финника и Крыса прямо в стог сена! Впечатлённый Эль Торо торжественно отстёгивает Печать Быка: «Эль Торо побеждает честной силой, а не камнями!»',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Вы поскользнулись на разбойничьем мыле, но случайно сбили всех троих, как кегли. Эль Торо хохочет и дарит вам Печать Быка за зрелищный приём!',
            failureHpDamage: 10,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'ox_persuade_champion',
            label: 'Убедить Эль Торо, что истинный герой побеждает без магии',
            description: 'Проверка Харизмы (DC 15) · Бонус для Паладина и Странника',
            check: { stat: 'charisma', dc: 15, favoredClasses: ['paladin', 'wanderer'] },
            successNextStageId: null,
            successNarrative:
              '«Верно, амиго! Эль Торо не нужна чужая магия!» Богатырь сам вручает вам Печать Быка, а разбойники спешно ретируются, видя ваш внезапно выросший размах плеч.',
            successRewardMultiplier: 1.15,
            failureNextStageId: null,
            failureNarrative:
              'Пришлось сперва выдержать дружеские объятия Эль Торо (чуть не треснули рёбра), но в итоге Печать Быка переходит к вам!',
            failureHpDamage: 8,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 90, gold: 50, siteCoins: 2 },
  },

  {
    id: 'talisman_04_ox_deliver',
    title: 'Глава 4: Сила Титана на проверке',
    summary:
      'Опробуйте сокрушительную мощь Печати Быка в Шепчущей Роще и передайте камень Фрее для сейфа Отдела № 13.',
    npcId: 'artisan_freya',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 4,
    prerequisiteQuestId: 'talisman_03_ox_find',
    submitsTalismanId: 'ox',
    requiredKills: 1,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'ox_deliver',
    stages: {
      ox_deliver: {
        id: 'ox_deliver',
        title: 'Слишком крепкое рукопожатие',
        narrative:
          'Монстры рощи разлетелись от одного взмаха, а по пути назад вы случайно вытащили застрявшую в грязи телегу вместе с лошадью и возницей.',
        dialogue: [
          {
            speaker: 'Оружейница Фрея',
            speakerRole: 'npc',
            text: 'Пожалуйста, не трогай дверную ручку — ты вчера уже согнул мою кочергу в крендель! Давай скорее уберём Печать Быка в бронированный ларец.',
            audioUrl: '/assets/audio/quests/talisman_04_ox_deliver/ox_deliver_01_artisan_freya.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Эх, а я только вошёл во вкус... Кто там следующий в списке странностей?',
            audioUrl: '/assets/audio/quests/talisman_04_ox_deliver/ox_deliver_02_hero.ogg',
          },
          {
            speaker: 'Оружейница Фрея',
            speakerRole: 'npc',
            text: 'Загляни к Торговке Марте на рыночной площади — у неё яблоки сами по воздуху уплывают!',
            audioUrl: '/assets/audio/quests/talisman_04_ox_deliver/ox_deliver_03_artisan_freya.ogg',
          },
        ],
        choices: [
          {
            id: 'ox_lock_vault',
            label: 'Аккуратно положить Печать Быка в ларец (не раздавив его)',
            description: 'Сдать 2-ю печать в Хранилище и перейти к поискам Печати Змеи',
            successNextStageId: null,
            successNarrative:
              'Печать Быка заперта в Хранилище (2/12). Ваша хватка возвращается к норме — и Фрея облегчённо выдыхает.',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 95, gold: 55, siteCoins: 2 },
  },

  // =========================================================================
  // 5-6. ПЕЧАТЬ ЗМЕИ (Невидимость) — Торговка Марта
  // =========================================================================
  {
    id: 'talisman_05_snake_find',
    title: 'Глава 5: Призрачный воришка и Печать Змеи',
    summary:
      'У Торговки Марты товары исчезают прямо в пустой воздух! Разоблачите невидимого лазутчика с Печатью Змеи.',
    npcId: 'shopkeeper_marta',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 5,
    prerequisiteQuestId: 'talisman_04_ox_deliver',
    grantsTalismanId: 'snake',
    initialStageId: 'snake_market',
    stages: {
      snake_market: {
        id: 'snake_market',
        title: 'Летающий пирожок у фонтана',
        narrative:
          'Прямо над прилавком Марты в воздухе завис надкушенный пирожок с капустой, а рядом по луже прошлёпали чьи-то невидимые сапоги.',
        dialogue: [
          {
            speaker: 'Торговка Марта',
            speakerRole: 'npc',
            text: 'Клянусь передником, это либо привидение-обжора, либо тот тощий бандит с очками! Вон — пирожок опять откусили!',
            audioUrl: '/assets/audio/quests/talisman_05_snake_find/snake_market_01_shopkeeper_marta.ogg',
          },
          {
            speaker: 'Чой (невидимый)',
            speakerRole: 'villain',
            text: 'Ммм... кхе-кхе! Тихо, я же невидимый! Меня никто не видит! Ой, зачем я это вслух сказал?!',
            audioUrl: '/assets/audio/quests/talisman_05_snake_find/snake_market_02_chow.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Марта, у тебя тут случайно мешок муки не завалялся?',
            audioUrl: '/assets/audio/quests/talisman_05_snake_find/snake_market_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'snake_flour_cloud',
            label: 'Подбросить мешок муки и поймать обсыпанного невидимку',
            description: 'Проверка Ловкости (DC 16) · Бонус для Разбойника и Следопыта',
            check: { stat: 'agility', dc: 16, favoredClasses: ['rogue', 'ranger'] },
            successNextStageId: null,
            successNarrative:
              'Облако муки превращает Чоя в бегающего снеговика! Он чихает, роняет Печать Змеи прямо вам в ладонь и в панике плюхается в фонтан.',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Половина муки досталась вам, зато вторая половина накрыла Чоя — пока он протирал очки, вы ловко выхватили Печать Змеи!',
            failureHpDamage: 6,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'snake_deduce_steps',
            label: 'Просчитать траекторию следов у фонтана и подставить подножку',
            description: 'Проверка Интеллекта (DC 16) · Бонус для Мага и Некроманта',
            check: { stat: 'intellect', dc: 16, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: null,
            successNarrative:
              'Чёткий расчёт! Невидимка спотыкается о ваш сапог, из его кармана вылетает сияющая зелёным Печать Змеи — и вы тут же становитесь прозрачным!',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Чой задел вас локтем, но выронил камень прямо в ведро с яблоками — Печать Змеи ваша!',
            failureHpDamage: 8,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 100, gold: 55, siteCoins: 2 },
  },

  {
    id: 'talisman_06_snake_deliver',
    title: 'Глава 6: Невидимая доставка',
    summary:
      'Оцените Покров Невидимости Печати Змеи в бою в Роще и передайте камень Марте для курьеров Отдела № 13.',
    npcId: 'shopkeeper_marta',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 6,
    prerequisiteQuestId: 'talisman_05_snake_find',
    submitsTalismanId: 'snake',
    requiredKills: 1,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'snake_deliver',
    stages: {
      snake_deliver: {
        id: 'snake_deliver',
        title: 'Говорящая пустота у прилавка',
        narrative:
          'Вы возвращаетесь к Марте прямо в невидимости — и бедная торговка чуть не роняет корзину моркови, когда из пустого воздуха раздаётся ваше «Привет!».',
        dialogue: [
          {
            speaker: 'Торговка Марта',
            speakerRole: 'npc',
            text: 'Ой, батюшки! Предупреждай хотя бы кашлем! Давай-ка эту зелёную штуку в сундук с печатью мэра, пока я не поседела!',
            audioUrl: '/assets/audio/quests/talisman_06_snake_deliver/snake_deliver_01_shopkeeper_marta.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Удобная штука — монстры в роще даже не поняли, откуда прилетело. Держи, прячь надёжнее!',
            audioUrl: '/assets/audio/quests/talisman_06_snake_deliver/snake_deliver_02_hero.ogg',
          },
          {
            speaker: 'Торговка Марта',
            speakerRole: 'npc',
            text: 'Спрячу! А ты сходи к Барду Люциану у фонтана — он уверяет, что видел черепаху, которая обогнала почтового голубя!',
            audioUrl: '/assets/audio/quests/talisman_06_snake_deliver/snake_deliver_03_shopkeeper_marta.ogg',
          },
        ],
        choices: [
          {
            id: 'snake_lock_vault',
            label: 'Стать видимым и сдать Печать Змеи в Хранилище',
            description: 'Запереть 3-ю печать и открыть поиски Печати Кролика',
            successNextStageId: null,
            successNarrative:
              'Печать Змеи отправлена в Хранилище Отдела № 13 (3/12). Вы снова отбрасываете тень!',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 105, gold: 60, siteCoins: 2 },
  },

  // =========================================================================
  // 7-8. ПЕЧАТЬ КРОЛИКА (Сверхзвуковой Рывок) — Бард Люциан
  // =========================================================================
  {
    id: 'talisman_07_rabbit_find',
    title: 'Глава 7: Сверхзвуковая черепаха и Печать Кролика',
    summary:
      'Бард Люциан видел гигантскую черепаху, несущуюся со скоростью ветра! На её панцире прилипла Печать Кролика.',
    npcId: 'bard_lucian',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 7,
    prerequisiteQuestId: 'talisman_06_snake_deliver',
    grantsTalismanId: 'rabbit',
    initialStageId: 'rabbit_chase',
    stages: {
      rabbit_chase: {
        id: 'rabbit_chase',
        title: 'Гонка по просёлочной дороге',
        narrative:
          'Мимо вас со свистом проносится размытое зелёное пятно, за которым, задыхаясь и теряя шляпы, бегут Финник и Крыс. На панцире черепахи сверкает синяя Печать Кролика!',
        dialogue: [
          {
            speaker: 'Бард Люциан',
            speakerRole: 'npc',
            text: 'Я тебе клянусь тремя струнами! Она промчалась так быстро, что сдула парик с городского глашатая! Это же чистый сюжет для оперы!',
            audioUrl: '/assets/audio/quests/talisman_07_rabbit_find/rabbit_chase_01_bard_lucian.ogg',
          },
          {
            speaker: 'Финник (запыхавшись)',
            speakerRole: 'villain',
            text: 'Стой, суп черепаший! Вальмонт нас в подвал закроет, если мы её не догоним!',
            audioUrl: '/assets/audio/quests/talisman_07_rabbit_find/rabbit_chase_02_finnick.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Интересно, черепахи любят свежий салат? Или придётся бежать наперегонки?',
            audioUrl: '/assets/audio/quests/talisman_07_rabbit_find/rabbit_chase_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'rabbit_lettuce_trap',
            label: 'Выложить на повороте приманку из хрустящего салата',
            description: 'Проверка Интеллекта (DC 16) · Бонус для Мага и Следопыта',
            check: { stat: 'intellect', dc: 16, favoredClasses: ['mage', 'ranger'] },
            successNextStageId: null,
            successNarrative:
              'Сверхзвуковая черепаха резко тормозит со скрежетом когтей, принимается за салат, а вы аккуратно снимаете Печать Кролика с её панциря. Мир вокруг мгновенно замедляется!',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Черепаха снесла салат на полном ходу, но камень отскочил прямо к вашим сапогам — пока бандиты сталкивались лбами, Печать Кролика стала вашей!',
            failureHpDamage: 8,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'rabbit_intercept',
            label: 'Перехватить её в акробатическом прыжке через поваленное бревно',
            description: 'Проверка Ловкости (DC 17) · Бонус для Разбойника и Следопыта',
            check: { stat: 'agility', dc: 17, favoredClasses: ['rogue', 'ranger'] },
            successNextStageId: null,
            successNarrative:
              'Безупречный перехват! Вы снимаете Печать Кролика на лету, оставляя за собой вихрь осенних листьев и растерянную Чёрную Перчатку.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Приземление вышло кувырком в мягкий мох, но камень крепко зажат в вашей ладони!',
            failureHpDamage: 10,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 110, gold: 60, siteCoins: 2 },
  },

  {
    id: 'talisman_08_rabbit_deliver',
    title: 'Глава 8: Быстрее собственной тени',
    summary:
      'Пронеситесь вихрем по Шепчущей Роще с Печатью Кролика и сдайте её Люциану в охраняемый ларец.',
    npcId: 'bard_lucian',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 8,
    prerequisiteQuestId: 'talisman_07_rabbit_find',
    submitsTalismanId: 'rabbit',
    requiredKills: 1,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'rabbit_deliver',
    stages: {
      rabbit_deliver: {
        id: 'rabbit_deliver',
        title: 'Слишком быстрый куплет',
        narrative:
          'Вы прибегаете к фонтану так быстро, что баллада Люциана не успевает дойти до припева, а ваш плащ догоняет вас лишь через две секунды.',
        dialogue: [
          {
            speaker: 'Бард Люциан',
            speakerRole: 'npc',
            text: 'Потрясающе! Ты успел сбегать в рощу, победить врага и даже завязать шнурки стражнику у ворот! Но давай-ка уберём Печать Кролика в сейф, пока не протёрлись сапоги.',
            audioUrl: '/assets/audio/quests/talisman_08_rabbit_deliver/rabbit_deliver_01_bard_lucian.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Забирай, пока я случайно не убежал в соседнее королевство. Где искать пятую печать?',
            audioUrl: '/assets/audio/quests/talisman_08_rabbit_deliver/rabbit_deliver_02_hero.ogg',
          },
          {
            speaker: 'Бард Люциан',
            speakerRole: 'npc',
            text: 'Шепнись с Информатором Сайласом в таверне «Золотой Кубок» — он поймал кого-то, кто умудряется шпионить во сне!',
            audioUrl: '/assets/audio/quests/talisman_08_rabbit_deliver/rabbit_deliver_03_bard_lucian.ogg',
          },
        ],
        choices: [
          {
            id: 'rabbit_lock_vault',
            label: 'Сдать Печать Кролика в Хранилище',
            description: 'Запереть 4-ю печать и перейти к Печати Овцы',
            successNextStageId: null,
            successNarrative:
              'Печать Кролика заперта в Хранилище (4/12). Люциан уже настраивает лютню для новой песни.',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 115, gold: 65, siteCoins: 2 },
  },

  // =========================================================================
  // 9-10. ПЕЧАТЬ ОВЦЫ (Астральный Шаг) — Информатор Сайлас
  // =========================================================================
  {
    id: 'talisman_09_sheep_find',
    title: 'Глава 9: Храпящий шпион и Печать Овцы',
    summary:
      'Информатор Сайлас застукал разбойника, который мирно храпит в кладовке, пока его призрак шныряет у ратуши!',
    npcId: 'informant_silas',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 9,
    prerequisiteQuestId: 'talisman_08_rabbit_deliver',
    grantsTalismanId: 'sheep',
    initialStageId: 'sheep_tavern',
    stages: {
      sheep_tavern: {
        id: 'sheep_tavern',
        title: 'Сонный перехват в кладовке',
        narrative:
          'В подсобке таверны на мешке картошки крепко спит разбойник Крыс, сжимая в кулаке лиловую Печать Овцы. А в воздухе над ним мечется его синий прозрачный дух и кричит без звука!',
        dialogue: [
          {
            speaker: 'Информатор Сайлас',
            speakerRole: 'npc',
            text: 'Видишь этот фокус? Дух улетел подсматривать пароль от Отдела № 13, а тело забыло запереть дверь. Монетка говорит — пора забирать камень.',
            audioUrl: '/assets/audio/quests/talisman_09_sheep_find/sheep_tavern_01_informant_silas.ogg',
          },
          {
            speaker: 'Дух Крыса (эхом)',
            speakerRole: 'villain',
            text: 'Эй! Отойдите от моего тела! Не щекочите ему нос пером! Эй, кто-нибудь, разбудите меня!',
            audioUrl: '/assets/audio/quests/talisman_09_sheep_find/sheep_tavern_02_krys.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Интересно, а если я просто аккуратно разожму ему пальцы, пока он видит десятый сон?',
            audioUrl: '/assets/audio/quests/talisman_09_sheep_find/sheep_tavern_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'sheep_astral_outsmart',
            label: 'Начертить круг мелом, не пуская духа обратно, и забрать Печать Овцы',
            description: 'Проверка Интеллекта (DC 17) · Бонус для Мага и Некроманта',
            check: { stat: 'intellect', dc: 17, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: null,
            successNarrative:
              'Прозрачный Крыс отскакивает от мелового круга как мячик, пока вы спокойно забираете Печать Овцы. Её сиреневое сияние наполняет ваш разум ясностью!',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Крыс успел нырнуть обратно в тело и спросонья вскочил в ведро — пока он снимал его с головы, вы уже забрали Печать Овцы!',
            failureHpDamage: 8,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'sheep_stealth_swap',
            label: 'Подменить камень в его ладони на аккуратную картофелину',
            description: 'Проверка Ловкости (DC 16) · Бонус для Разбойника и Следопыта',
            check: { stat: 'agility', dc: 16, favoredClasses: ['rogue', 'ranger'] },
            successNextStageId: null,
            successNarrative:
              'Идеальная подмена! Крыс просыпается, с гордостью прячет картофелину за пазуху и убегает к боссу. А настоящая Печать Овцы у вас!',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Картофелина покатилась, но вы всё равно успели выхватить Печать Овцы до того, как Крыс понял, где север, а где юг.',
            failureHpDamage: 6,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 120, gold: 65, siteCoins: 2 },
  },

  {
    id: 'talisman_10_sheep_deliver',
    title: 'Глава 10: Подслушанный заговор Дракона',
    summary:
      'Испытайте Печать Овцы в Роще, узнайте в астрале следующий план Вальмонта и сдайте камень Сайласу.',
    npcId: 'informant_silas',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    storylineId: 'twelve_seals',
    storylineStep: 10,
    prerequisiteQuestId: 'talisman_09_sheep_find',
    submitsTalismanId: 'sheep',
    requiredKills: 1,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'sheep_deliver',
    stages: {
      sheep_deliver: {
        id: 'sheep_deliver',
        title: 'Видение Каменного Императора',
        narrative:
          'Во время астрального шага вы подсмотрели штаб Чёрной Перчатки: огромная каменная статуя дракона Шэня шипит на Вальмонта и требует достать Огненную Печать на Ярмарке Перекрёстка!',
        dialogue: [
          {
            speaker: 'Каменный Дракон Шэнь (в видении)',
            speakerRole: 'villain',
            text: 'Глупцы! Пять печатей упущено! Немедленно отправьтесь на Ярмарку Перекрёстка — там в караване ювелира лежит МОЯ огненная печать!',
            audioUrl: '/assets/audio/quests/talisman_10_sheep_deliver/sheep_deliver_01_shen.ogg',
          },
          {
            speaker: 'Информатор Сайлас',
            speakerRole: 'npc',
            text: 'Отличная разведка! Прячу Печать Овцы в сейф. Собирайся на Ярмарку Перекрёстка — ищи Ювелира Корвуса и старого Летописца Элдрина!',
            audioUrl: '/assets/audio/quests/talisman_10_sheep_deliver/sheep_deliver_02_informant_silas.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Наконец-то познакомлюсь с этим загадочным Летописцем. Чувствую, он прочитает мне длинную лекцию...',
            audioUrl: '/assets/audio/quests/talisman_10_sheep_deliver/sheep_deliver_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'sheep_lock_vault',
            label: 'Сдать Печать Овцы и открыть путь к Ярмарке Перекрёстка',
            description: 'Запереть 5-ю печать (5/12) и начать поиски Печати Дракона',
            successNextStageId: null,
            successNarrative:
              'Пять печатей уже в Хранилище! Отправляйтесь на Ярмарку Перекрёстка к Ювелиру Корвусу (Караван диковинок).',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 130, gold: 75, siteCoins: 3, rpgItemIds: ['amber_charm'] },
  },

  // =========================================================================
  // 11-12. ПЕЧАТЬ ДРАКОНА (Взрывное Пламя) — Ювелир Корвус -> Летописец Элдрин
  // =========================================================================
  {
    id: 'talisman_11_dragon_find',
    title: 'Глава 11: Огненная лупа и Печать Дракона',
    summary:
      'У Ювелира Корвуса на Ярмарке Перекрёстка оказался камень, способный взрывать всё вокруг пламенем!',
    npcId: 'jeweler_corvus',
    locationId: 'crossroads_sanctuary',
    minLevel: 2,
    storylineId: 'twelve_seals',
    storylineStep: 11,
    prerequisiteQuestId: 'talisman_10_sheep_deliver',
    grantsTalismanId: 'dragon',
    initialStageId: 'dragon_caravan',
    stages: {
      dragon_caravan: {
        id: 'dragon_caravan',
        title: 'Очень горячий самоцвет',
        narrative:
          'Ювелир Корвус сидит за повозкой с закопчённым моноклем, а навстречу уже крадётся босс Вальмонт со своими подручными в нелепых огнеупорных фартуках.',
        dialogue: [
          {
            speaker: 'Ювелир Корвус',
            speakerRole: 'npc',
            text: 'Я всего лишь хотел отполировать восьмиугольник с драконом — и он спалил мою лучшую бархатную подушку! Забирай его, пока тут не сгорела вся ярмарка!',
            audioUrl: '/assets/audio/quests/talisman_11_dragon_find/dragon_caravan_01_jeweler_corvus.ogg',
          },
          {
            speaker: 'Вальмонт (Глава Чёрной Перчатки)',
            speakerRole: 'villain',
            text: 'Какая удача! Печать Дракона прямо в моих... эй, почему этот герой уже держит её?! Осторожно, он сейчас чихнёт огнём!',
            audioUrl: '/assets/audio/quests/talisman_11_dragon_find/dragon_caravan_02_valmont.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Не подходите! Я сам ещё не понял, где у неё предохранитель!',
            audioUrl: '/assets/audio/quests/talisman_11_dragon_find/dragon_caravan_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'dragon_warning_blast',
            label: 'Выпустить точный огненный залп в шляпу Вальмонта (без жертв)',
            description: 'Проверка Интеллекта (DC 19) · Бонус для Мага и Некроманта',
            check: { stat: 'intellect', dc: 19, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: null,
            successNarrative:
              'Идеальный залп превращает дорогущую шляпу Вальмонта в дымящийся блин! Глава Чёрной Перчатки с возмущённым воплем отступает, а Печать Дракона пульсирует огнём в вашей руке.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Залп ушёл чуть правее и поджарил тележку с каштанами — пахло вкусно, а банда всё равно в ужасе разбежалась! Печать Дракона ваша.',
            failureHpDamage: 12,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'dragon_shield_deflect',
            label: 'Прикрыть Корвуса и отбить натиск банды силой Печати',
            description: 'Проверка Защиты (DC 19) · Бонус для Воина и Паладина',
            check: { stat: 'defense', dc: 19, favoredClasses: ['warrior', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Вы стоите несокрушимой стеной, а вспышка Печати Дракона отбрасывает нападающих в кусты. Корвус вытирает лоб и благодарит вас от всей души!',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Пара искр задела плащ, но повозка цела и Печать Дракона осталась у вас!',
            failureHpDamage: 14,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 145, gold: 80, siteCoins: 3 },
  },

  {
    id: 'talisman_12_dragon_deliver',
    title: 'Глава 12: «Ай-яй-я!» Знакомство с Летописцем Элдрином',
    summary:
      'Опробуйте огненную мощь Печати Дракона в бою и лично сдайте её ворчливому Летописцу Элдрину у рунического алтаря.',
    npcId: 'chronicler_eldrin',
    locationId: 'crossroads_sanctuary',
    minLevel: 2,
    storylineId: 'twelve_seals',
    storylineStep: 12,
    prerequisiteQuestId: 'talisman_11_dragon_find',
    submitsTalismanId: 'dragon',
    requiredKills: 1,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'dragon_deliver',
    stages: {
      dragon_deliver: {
        id: 'dragon_deliver',
        title: 'Лекция у рунического алтаря',
        narrative:
          'Старый Летописец Элдрин машет сушёной травой, бормочет «Умо-гвай-дуб-ши-бао!» и тут же даёт вам лёгкий щелбан по лбу, едва вы подносите горячий камень ближе.',
        dialogue: [
          {
            speaker: 'Летописец Элдрин',
            speakerRole: 'npc',
            text: 'Ай-яй-я! Кто так носит Печать Дракона?! Ты чуть не вскипятил мой редкий чай! Запомни правило номер один: магия бьёт только магию!',
            audioUrl: '/assets/audio/quests/talisman_12_dragon_deliver/dragon_deliver_01_chronicler_eldrin.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Понял, понял! Больше никакого огня рядом с чайником. Половина печатей уже собрана — шесть из двенадцати!',
            audioUrl: '/assets/audio/quests/talisman_12_dragon_deliver/dragon_deliver_02_hero.ogg',
          },
          {
            speaker: 'Летописец Элдрин',
            speakerRole: 'npc',
            text: 'Хм, неплохо... И ещё кое-что! В Дубовом Щите у Торговки Марты сегодня ожила деревянная кукла и требует выборов. Беги туда — это точно Печать Крысы!',
            audioUrl: '/assets/audio/quests/talisman_12_dragon_deliver/dragon_deliver_03_chronicler_eldrin.ogg',
          },
        ],
        choices: [
          {
            id: 'dragon_lock_vault',
            label: 'Пообещать не трогать чайник и сдать Печать Дракона в Хранилище',
            description: 'Запереть 6-ю печать (экватор сюжета!) и начать поиски Печати Крысы',
            successNextStageId: null,
            successNarrative:
              'Элдрин запечатывает Печать Дракона в рунический саркофаг (6/12). «И ещё кое-что — не сутулься!»',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 155, gold: 85, siteCoins: 3 },
  },

  // =========================================================================
  // 13-14. ПЕЧАТЬ КРЫСЫ (Дар Оживления) — Торговка Марта -> Странник Зарк
  // =========================================================================
  {
    id: 'talisman_13_rat_find',
    title: 'Глава 13: Бунт деревянного рыцаря (Печать Крысы)',
    summary:
      'В лавке Марты ожила игрушечная фигурка «Сэр Супер-Лось» и теперь размахивает ложкой, требуя справедливости!',
    npcId: 'shopkeeper_marta',
    locationId: 'oakshield_citadel',
    minLevel: 2,
    storylineId: 'twelve_seals',
    storylineStep: 13,
    prerequisiteQuestId: 'talisman_12_dragon_deliver',
    grantsTalismanId: 'rat',
    initialStageId: 'rat_toy',
    stages: {
      rat_toy: {
        id: 'rat_toy',
        title: 'Маленький герой с большим эго',
        narrative:
          'По прилавку гордо марширует тридцатисантиметровая деревянная фигурка рыцаря с лосиными рогами, а в её груди сияет Печать Крысы!',
        dialogue: [
          {
            speaker: 'Сэр Супер-Лось (ожившая статуэтка)',
            speakerRole: 'npc',
            text: 'Стоять, злодей! Я — Сэр Супер-Лось, защитник справедливости и свежих пряников! Ни шагу к моей волшебной бляшке!',
            audioUrl: '/assets/audio/quests/talisman_13_rat_find/rat_toy_01_sir_super_moose.ogg',
          },
          {
            speaker: 'Торговка Марта',
            speakerRole: 'npc',
            text: 'Он уже загнал на бочку троих разбойников, которые пытались его стащить, и теперь читает им лекцию о хороших манерах!',
            audioUrl: '/assets/audio/quests/talisman_13_rat_find/rat_toy_02_shopkeeper_marta.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Сэр Супер-Лось, у меня к вам дело государственной важности! Без этого камня мир не спасти — но я обещаю поставить вас на самое почётное место!',
            audioUrl: '/assets/audio/quests/talisman_13_rat_find/rat_toy_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'rat_heroic_speech',
            label: 'Обратиться к статуэтке как к равному рыцарю-союзнику',
            description: 'Проверка Харизмы (DC 19) · Бонус для Паладина и Странника',
            check: { stat: 'charisma', dc: 19, favoredClasses: ['paladin', 'wanderer'] },
            successNextStageId: null,
            successNarrative:
              'Сэр Супер-Лось смахивает воображаемую слезу, салютует деревянной ложкой и сам отдаёт вам Печать Крысы перед тем, как благородно замереть на полке!',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Фигурка стукнула вас ложкой по носу («За недостаточно пафосный тон!»), но всё же согласилась передать Печать Крысы ради спасения Элдории.',
            failureHpDamage: 8,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'rat_gentle_catch',
            label: 'Аккуратно накрыть рыцаря плетёной корзинкой и вынуть камень',
            description: 'Проверка Ловкости (DC 18) · Бонус для Разбойника и Следопыта',
            check: { stat: 'agility', dc: 18, favoredClasses: ['rogue', 'ranger'] },
            successNextStageId: null,
            successNarrative:
              '«Коварная ловушка!» — пищит Супер-Лось, пока вы мягко извлекаете Печать Крысы. Теперь ваш собственный рюкзак начинает одобрительно мурлыкать!',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Пришлось побегать вокруг бочек с селёдкой, но в итоге Печать Крысы в ваших руках!',
            failureHpDamage: 10,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 160, gold: 90, siteCoins: 3 },
  },

  {
    id: 'talisman_14_rat_deliver',
    title: 'Глава 14: Разговорчивый сундук Зарка',
    summary:
      'Опробуйте Печать Крысы в Роще и срочно сдайте её Страннику Зарку на Перекрёстке, пока его вещи не устроили забастовку.',
    npcId: 'peddler_zark',
    locationId: 'crossroads_sanctuary',
    minLevel: 2,
    storylineId: 'twelve_seals',
    storylineStep: 14,
    prerequisiteQuestId: 'talisman_13_rat_find',
    submitsTalismanId: 'rat',
    requiredKills: 1,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'rat_deliver',
    stages: {
      rat_deliver: {
        id: 'rat_deliver',
        title: 'Обидчивая мебель',
        narrative:
          'Едва вы подходите к повозке Зарка с Печатью Крысы, его деревянный сундук хлопает крышкой и заявляет, что устал работать без выходных.',
        dialogue: [
          {
            speaker: 'Странник Зарк',
            speakerRole: 'npc',
            text: 'Ой-ой, забирай скорее эту печать в ящик Элдрина! Если мои сапоги оживут и расскажут страже, где я взял те кубки, мне крышка!',
            audioUrl: '/assets/audio/quests/talisman_14_rat_deliver/rat_deliver_01_peddler_zark.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Уже несу в Хранилище! А ты, Зарк, заодно расскажи, что там слышно про восьмую печать.',
            audioUrl: '/assets/audio/quests/talisman_14_rat_deliver/rat_deliver_02_hero.ogg',
          },
          {
            speaker: 'Странник Зарк',
            speakerRole: 'npc',
            text: 'Корчмарь Брам в Дубовом Щите жаловался, что какой-то гость прожёг ему стену взглядом! Похоже на Печать Кабана!',
            audioUrl: '/assets/audio/quests/talisman_14_rat_deliver/rat_deliver_03_peddler_zark.ogg',
          },
        ],
        choices: [
          {
            id: 'rat_lock_vault',
            label: 'Передать Печать Крысы в рунический сейф',
            description: 'Запереть 7-ю печать (7/12) и отправиться к Корчмарю Браму',
            successNextStageId: null,
            successNarrative:
              'Сундук Зарка мгновенно умолкает, а Печать Крысы надёжно заперта в Хранилище (7/12)!',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 170, gold: 95, siteCoins: 3 },
  },

  // =========================================================================
  // 15-16. ПЕЧАТЬ КАБАНА (Тепловые Лучи) — Корчмарь Брам
  // =========================================================================
  {
    id: 'talisman_15_pig_find',
    title: 'Глава 15: Пережаренный окорок и Печать Кабана',
    summary:
      'В таверне Корчмаря Брама кто-то подпалил меню и вертел одними лишь глазами — ищем Печать Кабана!',
    npcId: 'innkeeper_bram',
    locationId: 'oakshield_citadel',
    minLevel: 3,
    storylineId: 'twelve_seals',
    storylineStep: 15,
    prerequisiteQuestId: 'talisman_14_rat_deliver',
    grantsTalismanId: 'pig',
    initialStageId: 'pig_clocktower',
    stages: {
      pig_clocktower: {
        id: 'pig_clocktower',
        title: 'Схватка на колокольне таверны',
        narrative:
          'Вы выслеживаете верзилу-наёмника Чёрной Перчатки на чердаке над таверной: он примеряет очки из тёмного стекла, потому что из его глаз бьют оранжевые лучи Печати Кабана!',
        dialogue: [
          {
            speaker: 'Корчмарь Брам',
            speakerRole: 'npc',
            text: 'Он глянул на мою дубовую стойку — и на ней выгорел смайлик! Вытряси из него этот огненный камень, пока он не испарил бочки с элем!',
            audioUrl: '/assets/audio/quests/talisman_15_pig_find/pig_clocktower_01_innkeeper_bram.ogg',
          },
          {
            speaker: 'Наёмник Чёрной Перчатки',
            speakerRole: 'villain',
            text: 'Ха! Смотри мне в глаза, герой! Сейчас я сделаю из твоих доспехов горячую сковородку!',
            audioUrl: '/assets/audio/quests/talisman_15_pig_find/pig_clocktower_02_black_hand_mercenary.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Надеюсь, полированный медный поднос Брама хорошо отражает свет...',
            audioUrl: '/assets/audio/quests/talisman_15_pig_find/pig_clocktower_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'pig_mirror_tray',
            label: 'Отразить тепловой луч начищенным подносом прямо в его сапоги',
            description: 'Проверка Защиты (DC 21) · Бонус для Воина и Паладина',
            check: { stat: 'defense', dc: 21, favoredClasses: ['warrior', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Луч отскакивает от подноса! Наёмник начинает приплясывать, роняет Печать Кабана и кубарем скатывается в бочку с холодной водой!',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Поднос слегка погнулся, но вспышка ослепила наёмника — вы перехватываете Печать Кабана в прыжке!',
            failureHpDamage: 16,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'pig_flour_smoke',
            label: 'Завесить чердак паром из котла и обезоружить врага в тумане',
            description: 'Проверка Ловкости (DC 21) · Бонус для Разбойника и Следопыта',
            check: { stat: 'agility', dc: 21, favoredClasses: ['rogue', 'ranger'] },
            successNextStageId: null,
            successNarrative:
              'В густом пару наёмник не видит, куда стрелять глазами, и с удивлением обнаруживает, что Печать Кабана уже у вас в кармане!',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Жар задел рукав, но вы всё равно вырвали Печать Кабана — ваши глаза вспыхивают тёплым янтарным огнём!',
            failureHpDamage: 14,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 190, gold: 105, siteCoins: 3 },
  },

  {
    id: 'talisman_16_pig_deliver',
    title: 'Глава 16: Испепеляющий взгляд в руинах',
    summary:
      'Проверьте мощь Тепловых Лучей Печати Кабана в Затопленных Руинах и сдайте её Корчмарю Браму.',
    npcId: 'innkeeper_bram',
    locationId: 'oakshield_citadel',
    minLevel: 3,
    storylineId: 'twelve_seals',
    storylineStep: 16,
    prerequisiteQuestId: 'talisman_15_pig_find',
    submitsTalismanId: 'pig',
    requiredKills: 1,
    requiredBattleLocationId: 'sunken_ruins',
    initialStageId: 'pig_deliver',
    stages: {
      pig_deliver: {
        id: 'pig_deliver',
        title: 'Слишком быстрые гренки',
        narrative:
          'Болотные твари Затопленных Руин явно не ожидали героя с огненным взглядом! Вернувшись в таверну, вы героически удерживаетесь от соблазна поджарить хлеб глазами.',
        dialogue: [
          {
            speaker: 'Корчмарь Брам',
            speakerRole: 'npc',
            text: 'Не смотри на бочку с порохом, дружище! Давай-ка уберём Печать Кабана в свинцовый футляр Отдела № 13.',
            audioUrl: '/assets/audio/quests/talisman_16_pig_deliver/pig_deliver_01_innkeeper_bram.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Восемь из двенадцати! Если честно, для ночных походов штука была невероятная.',
            audioUrl: '/assets/audio/quests/talisman_16_pig_deliver/pig_deliver_02_hero.ogg',
          },
          {
            speaker: 'Корчмарь Брам',
            speakerRole: 'npc',
            text: 'А теперь сходи в Храм Света к Жрице Элиаре — она нашла упоминание о камне, который снимает даже древнее окаменение!',
            audioUrl: '/assets/audio/quests/talisman_16_pig_deliver/pig_deliver_03_innkeeper_bram.ogg',
          },
        ],
        choices: [
          {
            id: 'pig_lock_vault',
            label: 'Сдать Печать Кабана в Хранилище',
            description: 'Запереть 8-ю печать (8/12) и перейти к Печати Лошади',
            successNextStageId: null,
            successNarrative:
              'Печать Кабана надёжно заперта (8/12). Таверна «Золотой Кубок» спасена от внепланового пожара!',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 205, gold: 115, siteCoins: 3 },
  },

  // =========================================================================
  // 17-18. ПЕЧАТЬ ЛОШАДИ (Великое Исцеление) — Жрица Элиара
  // =========================================================================
  {
    id: 'talisman_17_horse_find',
    title: 'Глава 17: Каменный насморк и Печать Лошади',
    summary:
      'Жрица Элиара обнаружила местонахождение Печати Лошади — той самой, что способна вылечить любую рану и снять проклятия.',
    npcId: 'priestess_eliara',
    locationId: 'oakshield_citadel',
    minLevel: 3,
    storylineId: 'twelve_seals',
    storylineStep: 17,
    prerequisiteQuestId: 'talisman_16_pig_deliver',
    grantsTalismanId: 'horse',
    initialStageId: 'horse_shrine',
    stages: {
      horse_shrine: {
        id: 'horse_shrine',
        title: 'Спор у целебного источника',
        narrative:
          'У старой колонны в руинах Финник пытается выковырять Печать Лошади, пока Вальмонт громко чихает от болотной сырости и требует немедленно исцелить ему горло.',
        dialogue: [
          {
            speaker: 'Жрица Элиара',
            speakerRole: 'npc',
            text: 'Печать Лошади снимает любые недуги — именно ею враги надеются пробудить окаменевшее тело Дракона! Мы обязаны забрать её первыми.',
            audioUrl: '/assets/audio/quests/talisman_17_horse_find/horse_shrine_01_priestess_eliara.ogg',
          },
          {
            speaker: 'Вальмонт (простуженно)',
            speakerRole: 'villain',
            text: 'Апчхи! Быстрее, Финник! Мне нужно вылечить насморк, а потом уже покорять мир! О нет, опять этот несносный герой!',
            audioUrl: '/assets/audio/quests/talisman_17_horse_find/horse_shrine_02_valmont.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Будьте здоровы, господин Вальмонт! Но камень я, пожалуй, заберу — а вам советую малиновый чай.',
            audioUrl: '/assets/audio/quests/talisman_17_horse_find/horse_shrine_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'horse_power_rush',
            label: 'Выбить ломик из рук Финника и забрать Печать Лошади',
            description: 'Проверка Силы (DC 22) · Бонус для Воина, Варвара и Паладина',
            check: { stat: 'strength', dc: 22, favoredClasses: ['warrior', 'barbarian', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Мощным рывком вы перехватываете Печать Лошади — изумрудная волна мгновенно затягивает все ваши царапины, пока Вальмонт отступает, громко чихая в платок!',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'В суматохе вы получили ушиб, но Печать Лошади тут же вылечила его за секунду — разбойники остались ни с чем!',
            failureHpDamage: 12,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'horse_arcane_pull',
            label: 'Притянуть камень рунным импульсом прямо из-под носа Вальмонта',
            description: 'Проверка Интеллекта (DC 22) · Бонус для Мага и Некроманта',
            check: { stat: 'intellect', dc: 22, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: null,
            successNarrative:
              'Печать Лошади мягко вылетает из ниши прямо к вам в ладонь! Тёплый изумрудный свет окутывает ваши доспехи.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Импульс вышел шумным и разбрызгал болотную лужу на плащ Вальмонта — пока он отряхивался, вы ушли с Печатью Лошади!',
            failureHpDamage: 14,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 220, gold: 120, siteCoins: 3 },
  },

  {
    id: 'talisman_18_horse_deliver',
    title: 'Глава 18: Целительный галоп',
    summary:
      'Оцените невероятную живучесть Печати Лошади в Затопленных Руинах и сдайте её Жрице Элиаре.',
    npcId: 'priestess_eliara',
    locationId: 'oakshield_citadel',
    minLevel: 3,
    storylineId: 'twelve_seals',
    storylineStep: 18,
    prerequisiteQuestId: 'talisman_17_horse_find',
    submitsTalismanId: 'horse',
    requiredKills: 1,
    requiredBattleLocationId: 'sunken_ruins',
    initialStageId: 'horse_deliver',
    stages: {
      horse_deliver: {
        id: 'horse_deliver',
        title: 'Благословение Храма Света',
        narrative:
          'С Печатью Лошади вы чувствовали себя так бодро, словно выспались за целый месяц вперёд! Жрица Элиара встречает вас у мраморных ступеней храма.',
        dialogue: [
          {
            speaker: 'Жрица Элиара',
            speakerRole: 'npc',
            text: 'Слава Свету! Без Печати Лошади Каменный Дракон не сможет просто так сбросить свои оковы. Передаю её под стражу Отдела № 13.',
            audioUrl: '/assets/audio/quests/talisman_18_horse_deliver/horse_deliver_01_priestess_eliara.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Уже девять печатей в сейфе! Осталось всего три. Не подскажешь, где на этот раз шумит Чёрная Перчатка?',
            audioUrl: '/assets/audio/quests/talisman_18_horse_deliver/horse_deliver_02_hero.ogg',
          },
          {
            speaker: 'Жрица Элиара',
            speakerRole: 'npc',
            text: 'Слышишь гоготание и блеяние с площади? Беги к Барду Люциану — кажется, кто-то нашёл Печать Обезьяны!',
            audioUrl: '/assets/audio/quests/talisman_18_horse_deliver/horse_deliver_03_priestess_eliara.ogg',
          },
        ],
        choices: [
          {
            id: 'horse_lock_vault',
            label: 'Сдать Печать Лошади в Хранилище',
            description: 'Запереть 9-ю печать (9/12) и перейти к Печати Обезьяны',
            successNextStageId: null,
            successNarrative:
              'Печать Лошади заперта в Хранилище (9/12)! Впереди — переполох на рыночной площади.',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 235, gold: 130, siteCoins: 3 },
  },

  // =========================================================================
  // 19-20. ПЕЧАТЬ ОБЕЗЬЯНЫ (Дар Превращения) — Бард Люциан -> Странник Зарк
  // =========================================================================
  {
    id: 'talisman_19_monkey_find',
    title: 'Глава 19: Зоопарк на площади (Печать Обезьяны)',
    summary:
      'Финник, Крыс и Чой поспорили из-за Печати Обезьяны и случайно превратили друг друга в утку, козла и чайник!',
    npcId: 'bard_lucian',
    locationId: 'oakshield_citadel',
    minLevel: 4,
    storylineId: 'twelve_seals',
    storylineStep: 19,
    prerequisiteQuestId: 'talisman_18_horse_deliver',
    grantsTalismanId: 'monkey',
    initialStageId: 'monkey_chaos',
    stages: {
      monkey_chaos: {
        id: 'monkey_chaos',
        title: 'Спор утки с козлом',
        narrative:
          'У фонтана бегает сердитая утка в чёрных перчатках, за ней скачет козёл в очках, а на бортике стоит золотая Печать Обезьяны, которую пытается утащить мартышка!',
        dialogue: [
          {
            speaker: 'Бард Люциан',
            speakerRole: 'npc',
            text: 'Ха-ха-ха! Лучшего представления город не видел сто лет! Вон та утка только что пыталась сказать «Отдай камень!», но вышло «Кря-кря-кря!»',
            audioUrl: '/assets/audio/quests/talisman_19_monkey_find/monkey_chaos_01_bard_lucian.ogg',
          },
          {
            speaker: 'Утка (бывший Финник)',
            speakerRole: 'villain',
            text: 'КРЯ! Кря-кря-кря! (Перевод: «Превратите меня обратно, я больше не буду грабить ювелиров!»)',
            audioUrl: '/assets/audio/quests/talisman_19_monkey_find/monkey_chaos_02_finnick.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Так, сначала я заберу Печать Обезьяны, а потом решу, оставлять вас утками до вечера или нет!',
            audioUrl: '/assets/audio/quests/talisman_19_monkey_find/monkey_chaos_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'monkey_trade_banana',
            label: 'Обменять Печать Обезьяны у мартышки на спелую грушу с рынка',
            description: 'Проверка Харизмы (DC 23) · Бонус для Паладина и Странника',
            check: { stat: 'charisma', dc: 23, favoredClasses: ['paladin', 'wanderer'] },
            successNextStageId: null,
            successNarrative:
              'Мартышка охотно меняет непонятный камень на сочную грушу! Вы расколдовываете бедолаг (которые в ужасе убегают, крякая по привычке) и забираете Печать Обезьяны.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Мартышка швырнула в вас огрызком, но уронила Печать Обезьяны прямо в вашу шляпу — камень ваш!',
            failureHpDamage: 14,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'monkey_quick_snatch',
            label: 'Перехватить Печать в стремительном прыжке через фонтан',
            description: 'Проверка Ловкости (DC 23) · Бонус для Разбойника и Следопыта',
            check: { stat: 'agility', dc: 23, favoredClasses: ['rogue', 'ranger'] },
            successNextStageId: null,
            successNarrative:
              'Изящный пируэт — и Печать Обезьяны у вас! Бандитам возвращён человеческий облик, и они позорно ретируются под смех всей площади.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Вы слегка промочили сапоги в фонтане, но Печать Обезьяны крепко держится в ваших руках!',
            failureHpDamage: 16,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 250, gold: 140, siteCoins: 3 },
  },

  {
    id: 'talisman_20_monkey_deliver',
    title: 'Глава 20: Проделки перевёртыша',
    summary:
      'Испытайте Печать Обезьяны в Затопленных Руинах и сдайте её Страннику Зарку для передачи в Хранилище.',
    npcId: 'peddler_zark',
    locationId: 'crossroads_sanctuary',
    minLevel: 4,
    storylineId: 'twelve_seals',
    storylineStep: 20,
    prerequisiteQuestId: 'talisman_19_monkey_find',
    submitsTalismanId: 'monkey',
    requiredKills: 1,
    requiredBattleLocationId: 'sunken_ruins',
    initialStageId: 'monkey_deliver',
    stages: {
      monkey_deliver: {
        id: 'monkey_deliver',
        title: '«Только не превращай меня в хорька!»',
        narrative:
          'Странник Зарк прячется за бочкой, когда вы подходите с Печатью Обезьяны — он слишком хорошо помнит, чем кончаются шутки с превращениями.',
        dialogue: [
          {
            speaker: 'Странник Зарк',
            speakerRole: 'npc',
            text: 'Эй, не вздумай сказать «хорёк», держа этот камень! Я тебе и так бесплатно скажу, где одиннадцатая печать — только запри Обезьяну!',
            audioUrl: '/assets/audio/quests/talisman_20_monkey_deliver/monkey_deliver_01_peddler_zark.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Договорились, Зарк, останешься в своём облике. Куда дальше?',
            audioUrl: '/assets/audio/quests/talisman_20_monkey_deliver/monkey_deliver_02_hero.ogg',
          },
          {
            speaker: 'Странник Зарк',
            speakerRole: 'npc',
            text: 'В Дубовом Щите Жрица Элиара слышала про девяностолетнего сторожа мельницы, который внезапно начал крутить сальто. Бессмертная стойкость — точно Печать Собаки!',
            audioUrl: '/assets/audio/quests/talisman_20_monkey_deliver/monkey_deliver_03_peddler_zark.ogg',
          },
        ],
        choices: [
          {
            id: 'monkey_lock_vault',
            label: 'Сдать Печать Обезьяны в Хранилище',
            description: 'Запереть 10-ю печать (10/12) и перейти к Печати Собаки',
            successNextStageId: null,
            successNarrative:
              'Десять печатей из двенадцати в сейфе! До полного собрания осталось всего два камня.',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 265, gold: 150, siteCoins: 4 },
  },

  // =========================================================================
  // 21-22. ПЕЧАТЬ СОБАКИ (Вечная Стойкость) — Жрица Элиара -> Летописец Элдрин
  // =========================================================================
  {
    id: 'talisman_21_dog_find',
    title: 'Глава 21: Сальто на мельнице (Печать Собаки)',
    summary:
      'Дряхлый сторож мельницы внезапно обрёл вечную молодость и неуязвимость — ищем Печать Собаки быстрее Чёрной Перчатки!',
    npcId: 'priestess_eliara',
    locationId: 'oakshield_citadel',
    minLevel: 4,
    storylineId: 'twelve_seals',
    storylineStep: 21,
    prerequisiteQuestId: 'talisman_20_monkey_deliver',
    grantsTalismanId: 'dog',
    initialStageId: 'dog_windmill',
    stages: {
      dog_windmill: {
        id: 'dog_windmill',
        title: 'Слишком бодрый дедушка',
        narrative:
          'На крыше мельницы девяностолетний сторож отбивается метлой от всей банды Чёрной Перчатки, делая двойные кульбиты! На его поясе светится лазурная Печать Собаки.',
        dialogue: [
          {
            speaker: 'Сторож мельницы',
            speakerRole: 'npc',
            text: 'Эге-гей! Колени больше не хрустят! Хоть на Пепельный Хребет пешком! Но погоди... эти обормоты за камнем пришли?',
            audioUrl: '/assets/audio/quests/talisman_21_dog_find/dog_windmill_01_windmill_watchman.ogg',
          },
          {
            speaker: 'Крыс (держась за шишку)',
            speakerRole: 'villain',
            text: 'Босс! Дедушка неуязвимый! Он только что поймал мой щит зубами и улыбнулся!',
            audioUrl: '/assets/audio/quests/talisman_21_dog_find/dog_windmill_02_krys.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Дедушка, если эта печать попадёт к Каменному Дракону, он станет бессмертным! Поможете мне проучить банду и спасти Элдорию?',
            audioUrl: '/assets/audio/quests/talisman_21_dog_find/dog_windmill_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'dog_team_defense',
            label: 'Встать рядом со сторожем и вместе сбросить бандитов в сеновал',
            description: 'Проверка Защиты (DC 25) · Бонус для Воина и Паладина',
            check: { stat: 'defense', dc: 25, favoredClasses: ['warrior', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Сторож восхищённо хлопает вас по плечу: «Эх, ну и поразмялся я напоследок! Забирай Печать Собаки, молодец — мне и так хватит бодрости на год!»',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Крыло мельницы слегка подтолкнуло вас в плечо, но сторож сам разогнал бандитов и торжественно вручил вам Печать Собаки!',
            failureHpDamage: 18,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'dog_wise_bargain',
            label: 'Пообещать прислать ему фирменный травяной чай Элдрина взамен камня',
            description: 'Проверка Харизмы (DC 24) · Бонус для Паладина и Странника',
            check: { stat: 'charisma', dc: 24, favoredClasses: ['paladin', 'wanderer'] },
            successNextStageId: null,
            successNarrative:
              '«Чай старого Элдрина? По рукам!» Сторож с улыбкой отдаёт вам Печать Собаки, а банда убегает, не желая проверять вашу новую неуязвимость.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Пришлось пообещать ещё и банку мёда от Марты, но Печать Собаки переходит к вам!',
            failureHpDamage: 12,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 280, gold: 160, siteCoins: 4 },
  },

  {
    id: 'talisman_22_dog_deliver',
    title: 'Глава 22: Несокрушимые колени и одиннадцатый замок',
    summary:
      'Опробуйте бессмертную стойкость Печати Собаки в Затопленных Руинах и сдайте её Летописцу Элдрину.',
    npcId: 'chronicler_eldrin',
    locationId: 'crossroads_sanctuary',
    minLevel: 4,
    storylineId: 'twelve_seals',
    storylineStep: 22,
    prerequisiteQuestId: 'talisman_21_dog_find',
    submitsTalismanId: 'dog',
    requiredKills: 1,
    requiredBattleLocationId: 'sunken_ruins',
    initialStageId: 'dog_deliver',
    stages: {
      dog_deliver: {
        id: 'dog_deliver',
        title: 'Одиннадцатая печать в Хранилище',
        narrative:
          'Рунический голем бил по вам как по наковальне — а вы даже не поморщились! Элдрин принимает камень, хитро прищурившись.',
        dialogue: [
          {
            speaker: 'Летописец Элдрин',
            speakerRole: 'npc',
            text: 'Хм... Печать Собаки! Может, оставить её мне на денёк, чтобы спина не ныла?.. Ай-яй-я, шучу! Убираем в сейф, магия — не игрушка!',
            audioUrl: '/assets/audio/quests/talisman_22_dog_deliver/dog_deliver_01_chronicler_eldrin.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Одиннадцать из двенадцати! Осталась последняя — Печать Тигра. Где её искать?',
            audioUrl: '/assets/audio/quests/talisman_22_dog_deliver/dog_deliver_02_hero.ogg',
          },
          {
            speaker: 'Летописец Элдрин',
            speakerRole: 'npc',
            text: 'Мэр Олдрик прислал тревожную весть из Дубового Щита: печать нашли в... праздничном пироге?! И ещё кое-что — не вздумай её ронять, она любит делить людей пополам!',
            audioUrl: '/assets/audio/quests/talisman_22_dog_deliver/dog_deliver_03_chronicler_eldrin.ogg',
          },
        ],
        choices: [
          {
            id: 'dog_lock_vault',
            label: 'Сдать Печать Собаки и отправиться за последней печатью к Мэру Олдрику',
            description: 'Запереть 11-ю печать (11/12) и открыть поиски Печати Тигра',
            successNextStageId: null,
            successNarrative:
              'Одиннадцать печатей в Хранилище! Осталась последняя — Печать Тигра в Дубовом Щите.',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 295, gold: 170, siteCoins: 4 },
  },

  // =========================================================================
  // 23-24. ПЕЧАТЬ ТИГРА (Равновесие Инь и Ян) — Мэр Олдрик -> Летописец Элдрин
  // =========================================================================
  {
    id: 'talisman_23_tiger_find',
    title: 'Глава 23: Два героя и Печать Тигра',
    summary:
      'Последняя, двенадцатая печать раскололась на половинки Инь и Ян прямо в руках героя! Помирите свои светлую и дерзкую стороны.',
    npcId: 'mayor_aldrick',
    locationId: 'oakshield_citadel',
    minLevel: 5,
    storylineId: 'twelve_seals',
    storylineStep: 23,
    prerequisiteQuestId: 'talisman_22_dog_deliver',
    grantsTalismanId: 'tiger',
    initialStageId: 'tiger_split',
    stages: {
      tiger_split: {
        id: 'tiger_split',
        title: 'Спор с самим собой',
        narrative:
          'Мэр Олдрик протянул вам пирог, в котором запекли последний камень — вы разломили Печать Тигра, и рядом с вами внезапно возник ваш собственный двойник в нахальной ухмылке!',
        dialogue: [
          {
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Караул! У меня двоится в глазах! Один герой предлагает вежливо помыть посуду в ратуше, а второй уже собирается устроить вечеринку в подвале Отдела № 13!',
            audioUrl: '/assets/audio/quests/talisman_23_tiger_find/tiger_split_01_mayor_aldrick.ogg',
          },
          {
            speaker: 'Дерзкий Двойник (Ян)',
            speakerRole: 'villain',
            text: 'Слушай, скучный, отдай мне вторую половинку Тигра — и мы сами захватим трон Пепельного Дракона! Будет весело!',
            audioUrl: '/assets/audio/quests/talisman_23_tiger_find/tiger_split_02_hero_yang.ogg',
          },
          {
            speaker: 'Герой (Инь)',
            speakerRole: 'hero',
            text: 'Так, успокойся, я! Нам нужно соединить обе половинки Печати Тигра, пока Чёрная Перчатка не поняла, что у меня сегодня скидка «два героя по цене одного»!',
            audioUrl: '/assets/audio/quests/talisman_23_tiger_find/tiger_split_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'tiger_unite_mind',
            label: 'Перехитрить собственного двойника и соединить половинки в равновесии',
            description: 'Проверка Интеллекта (DC 26) · Бонус для Мага, Некроманта и Паладина',
            check: { stat: 'intellect', dc: 26, favoredClasses: ['mage', 'necromancer', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Вы знаете все собственные уловки наизусть! Одним плавным движением половинки щёлкают вместе — двойник растворяется в золотой вспышке, а целая Печать Тигра наполняет вас идеальным балансом!',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Вы успели отвесить самому себе пару звонких затрещин, но в итоге обнялись и слились обратно — целая Печать Тигра сияет в вашей руке!',
            failureHpDamage: 20,
            failureRewardMultiplier: 0.95,
          },
          {
            id: 'tiger_unite_strength',
            label: 'Одолеть двойника в честном поединке и вернуть баланс силой воли',
            description: 'Проверка Силы (DC 26) · Бонус для Воина и Варвара',
            check: { stat: 'strength', dc: 26, favoredClasses: ['warrior', 'barbarian'] },
            successNextStageId: null,
            successNarrative:
              'После яркого спарринга двойник уважительно кивает: «Ладно, мы оба хороши!» Половинки Печати Тигра сливаются в единый камень!',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Драка с самим собой вышла вничью, но обе половинки Печати Тигра наконец соединились!',
            failureHpDamage: 22,
            failureRewardMultiplier: 0.95,
          },
        ],
      },
    },
    rewards: { xp: 320, gold: 185, siteCoins: 4 },
  },

  {
    id: 'talisman_24_tiger_deliver',
    title: 'Глава 24: Двенадцать замков — затишье перед бурей',
    summary:
      'Испытайте гармонию Печати Тигра на Пепельном Хребте и заприте последнюю, 12-ю печать в Хранилище Летописца Элдрина.',
    npcId: 'chronicler_eldrin',
    locationId: 'crossroads_sanctuary',
    minLevel: 5,
    storylineId: 'twelve_seals',
    storylineStep: 24,
    prerequisiteQuestId: 'talisman_23_tiger_find',
    submitsTalismanId: 'tiger',
    requiredKills: 1,
    requiredBattleLocationId: 'ashen_citadel_peak',
    initialStageId: 'tiger_deliver',
    stages: {
      tiger_deliver: {
        id: 'tiger_deliver',
        title: 'Все двенадцать на месте... почти',
        narrative:
          'Вы кладёте Печать Тигра в двенадцатую ячейку рунического сундука. Все двенадцать печатей собраны! Земля под ногами вдруг вздрагивает, а небо на востоке становится багровым...',
        dialogue: [
          {
            speaker: 'Летописец Элдрин',
            speakerRole: 'npc',
            text: 'Все двенадцать! Отличная работа! Теперь можно спокойно выпить чаю... Погоди-ка. Почему на Пепельном Хребте только что вспыхнул вулкан?!',
            audioUrl: '/assets/audio/quests/talisman_24_tiger_deliver/tiger_deliver_01_chronicler_eldrin.ogg',
          },
          {
            speaker: 'Информатор Сайлас (вбегая запыхавшимся)',
            speakerRole: 'npc',
            text: 'Беда! Вальмонт не стал ждать печатей — он провёл запретный ритуал крови и силой разбудил Огненного Дракона Шэня! Дракон летит на арену и клянётся сжечь всю Элдорию!',
            audioUrl: '/assets/audio/quests/talisman_24_tiger_deliver/tiger_deliver_02_informant_silas.ogg',
          },
          {
            speaker: 'Летописец Элдрин',
            speakerRole: 'npc',
            text: 'Ай-яй-я! Я так и знал! Обычным мечом древнего демона не пробить — магия бьёт только магию! Готовься: сейчас ты возьмёшь СРАЗУ ВСЕ ДВЕНАДЦАТЬ ПЕЧАТЕЙ!',
            audioUrl: '/assets/audio/quests/talisman_24_tiger_deliver/tiger_deliver_03_chronicler_eldrin.ogg',
          },
        ],
        choices: [
          {
            id: 'tiger_lock_all_twelve',
            label: 'Запечатать 12-й слот и подготовиться к финальному бою с Драконом Шэнем',
            description: 'Завершить сбор всех 12 печатей и открыть Грандиозный Финал (Глава 25)!',
            successNextStageId: null,
            successNarrative:
              'Все 12 печатей собраны в Хранилище (12/12)! Поговорите с Летописцем Элдрином, чтобы взять силу ВСЕХ ДВЕНАДЦАТИ ПЕЧАТЕЙ и сразиться с Пепельным Императором Шэнем!',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: { xp: 340, gold: 210, siteCoins: 5, rpgItemIds: ['horned_warhelm'] },
  },

  // =========================================================================
  // 25. ФИНАЛ: ВСЕ 12 ПЕЧАТЕЙ ПРОТИВ ПЕПЕЛЬНОГО ИМПЕРАТОРА ШЭНЯ!
  // =========================================================================
  {
    id: 'talisman_25_dragon_finale',
    title: 'Глава 25 (Финал): Двенадцать Печатей против Дракона Шэня',
    summary:
      'Возьмите СРАЗУ ВСЕ 12 ТАЛИСМАНОВ из Хранилища Элдрина, получите колоссальный мега-бафф и сокрушите пробудившегося Огненного Императора Шэня на Пепельном Хребте!',
    npcId: 'chronicler_eldrin',
    locationId: 'crossroads_sanctuary',
    minLevel: 5,
    storylineId: 'twelve_seals',
    storylineStep: 25,
    prerequisiteQuestId: 'talisman_24_tiger_deliver',
    equipsAllTalismansOnAccept: true,
    sealsAllTalismansOnComplete: true,
    npcMovesOnAccept: [
      {
        npcId: 'chronicler_eldrin',
        locationId: 'ashen_citadel_peak',
        zoneId: 'dragon_arena',
        greeting:
          'Я прикрою тебя за каменным щитом — обрушь на Шэня силу всех Двенадцати Печатей!',
      },
      {
        npcId: 'finnick',
        locationId: 'ashen_citadel_peak',
        zoneId: 'dragon_arena',
        greeting:
          'Босс, я вообще-то уже написал заявление об увольнении из Чёрной Перчатки!',
      },
      {
        npcId: 'valmont',
        locationId: 'ashen_citadel_peak',
        zoneId: 'dragon_arena',
        greeting:
          'Проклятый дракон обещал золотые горы, а вместо этого подпалил мне плащ!',
      },
    ],
    npcMovesOnComplete: [
      { npcId: 'chronicler_eldrin', locationId: null },
      { npcId: 'valmont', locationId: null },
      {
        npcId: 'finnick',
        locationId: 'oakshield_citadel',
        zoneId: 'tavern',
        greeting:
          'Да-да, мы теперь моем посуду в таверне Брама... Зато тут тепло и без драконов!',
      },
      {
        npcId: 'chow',
        locationId: 'oakshield_citadel',
        zoneId: 'tavern',
        greeting:
          'Если ещё хоть раз кто-то попросит меня украсть каменный талисман — брошу в него мочалку!',
      },
      {
        npcId: 'krys',
        locationId: 'oakshield_citadel',
        zoneId: 'tavern',
        greeting:
          'Гы-гы! Зато Брам кормит супом бесплатно, пока тарелки блестят!',
      },
    ],
    requiredKills: 2,
    requiredBattleLocationId: 'ashen_citadel_peak',
    initialStageId: 'finale_descent',
    stages: {
      finale_descent: {
        id: 'finale_descent',
        title: 'Акт I: Штурм Драконьей Арены со всеми 12 печатями',
        participantNpcIds: ['chronicler_eldrin', 'shen', 'finnick', 'valmont'],
        narrative:
          'Вокруг вас парят двенадцать сияющих восьмиугольных печатей! На вершине Пепельного Хребта возвышается колоссальный Огненный Дракон Шэнь, а у его лап дрожит незадачливая «Чёрная Перчатка».',
        dialogue: [
          {
            speaker: 'Летописец Элдрин',
            speakerRole: 'npc',
            text: 'Держи все двенадцать камней! Левитация, сила Быка, скорость Кролика, огонь Дракона, исцеление Лошади — всё в твоих руках! И ещё кое-что — не потеряй ни один!',
            audioUrl: '/assets/audio/quests/talisman_25_dragon_finale/finale_descent_01_chronicler_eldrin.ogg',
          },
          {
            speaker: 'Пепельный Император Шэнь',
            speakerRole: 'villain',
            text: 'СМЕРТНЫЙ! Ты принёс мои Двенадцать Печатей прямо ко мне в логово?! Ха-ха-ха! О, как любезно! Отдай их — и я сделаю тебя главным чистильщиком моей чешуи!',
            audioUrl: '/assets/audio/quests/talisman_25_dragon_finale/finale_descent_02_shen.ogg',
          },
          {
            speaker: 'Финник (прячась за колонной)',
            speakerRole: 'villain',
            text: 'Босс, я же говорил, что он придёт с полным комплектом! Можно нам уже уволиться из Чёрной Перчатки по собственному желанию?!',
            audioUrl: '/assets/audio/quests/talisman_25_dragon_finale/finale_descent_03_finnick.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Шэнь, у меня сегодня наконец-то ХОРОШИЙ день! Попробуй поймать двенадцать стихий сразу!',
            audioUrl: '/assets/audio/quests/talisman_25_dragon_finale/finale_descent_04_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'finale_combo_speed_ox',
            label: 'Взлететь на Печати Петуха, ускориться Кроликом и врезать мощью Быка',
            description: 'Проверка Силы (DC 30) · С баффом 12 печатей вы невероятно сильны!',
            check: { stat: 'strength', dc: 30, favoredClasses: ['warrior', 'barbarian', 'paladin'] },
            successNextStageId: 'finale_clash',
            successNarrative:
              'Сверхзвуковой удар в полёте сбивает корону с рогов Шэня! Огненный тиран в изумлении рычит: «Эй! Это вообще-то МОИ силы!»',
            successRewardMultiplier: 1.2,
            failureNextStageId: 'finale_clash',
            failureNarrative:
              'Хвост дракона задел вас в воздухе, но Печать Собаки и Печать Лошади мгновенно поглощают удар и исцеляют вас!',
            failureHpDamage: 25,
            failureRewardMultiplier: 1.0,
          },
          {
            id: 'finale_combo_invisible_beams',
            label: 'Исчезнуть Печатью Змеи и ударить дуплетом Дракона и Кабана',
            description: 'Проверка Ловкости (DC 30) · С баффом 12 печатей вы молниеносны!',
            check: { stat: 'agility', dc: 30, favoredClasses: ['rogue', 'ranger'] },
            successNextStageId: 'finale_clash',
            successNarrative:
              'Вы появляетесь прямо над спиной ящера и обрушиваете перекрёстный залп пламени и тепловых лучей! Шэнь с рёвом роняет сундук с золотом себе на хвост!',
            successRewardMultiplier: 1.2,
            failureNextStageId: 'finale_clash',
            failureNarrative:
              'Дракон разглядел ваш дымок и огрызнулся пламенем, но барьер двенадцати печатей выдержал жар!',
            failureHpDamage: 25,
            failureRewardMultiplier: 1.0,
          },
          {
            id: 'finale_combo_rat_monkey',
            label: 'Оживить каменные драконьи колонны Печатью Крысы и сбить Шэня с толку',
            description: 'Проверка Интеллекта (DC 30) · С баффом 12 печатей магия послушна вам!',
            check: { stat: 'intellect', dc: 30, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: 'finale_clash',
            successNarrative:
              'Каменные колонны оживают, хватают Шэня за крылья и начинают хором читать ему мораль голосом Летописца Элдрина! Дракон в панике теряет концентрацию!',
            successRewardMultiplier: 1.2,
            failureNextStageId: 'finale_clash',
            failureNarrative:
              'Колонны чуть переусердствовали и задели край арены, но Шэнь всё равно отброшен к центру круга!',
            failureHpDamage: 22,
            failureRewardMultiplier: 1.0,
          },
        ],
      },
      finale_clash: {
        id: 'finale_clash',
        title: 'Акт II: Вдохновлённый удар Равновесия',
        participantNpcIds: ['shen', 'chronicler_eldrin'],
        narrative:
          'Шэнь в ярости набирает в грудь вулканическое пламя, готовый расплавить всю арену! Но Печать Тигра сливает все одиннадцать остальных камней в единую ослепительную сферу!',
        dialogue: [
          {
            speaker: 'Пепельный Император Шэнь',
            speakerRole: 'villain',
            text: 'НЕВОЗМОЖНО! Как простой искатель приключений удерживает равновесие всех двенадцати печатей?!',
            audioUrl: '/assets/audio/quests/talisman_25_dragon_finale/finale_clash_01_shen.ogg',
          },
          {
            speaker: 'Летописец Элдрин (кричит из-за щита внизу)',
            speakerRole: 'npc',
            text: 'Сейчас! Пока он открыл пасть — повторяй за мной древнее заклинание запечатывания! Умо-гвай-дуб-ши-бао!!',
            audioUrl: '/assets/audio/quests/talisman_25_dragon_finale/finale_clash_02_chronicler_eldrin.ogg',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Умо-гвай-дуб-ши-бао! Пора возвращаться в камень, Ваше Огнедышащее Величество!',
            audioUrl: '/assets/audio/quests/talisman_25_dragon_finale/finale_clash_03_hero.ogg',
          },
        ],
        choices: [
          {
            id: 'finale_seal_dragon',
            label: 'Обрушить объединённую силу всех 12 Печатей и обратить Шэня обратно в статую',
            description: 'Финальный удар Хроники Двенадцати Печатей (гарантированный триумф!)',
            successNextStageId: null,
            successNarrative:
              'Двенадцать лучей сливаются в грандиозный вихрь! «НЕТ! ТОЛЬКО НЕ ОПЯТЬ НА ПОЛКУ В ПОДВАЛ!» — гремит Шэнь, прежде чем с громким «щёлк» вновь превратиться в недвижную каменную статую. Элдрин торжественно запирает все 12 печатей в Хранилище, мэр Олдрик устраивает пир на всю Элдорию, а «Чёрная Перчатка» наконец-то устраивается мыть посуду в таверне Брама!',
            successRewardMultiplier: 1.25,
          },
        ],
      },
    },
    rewards: {
      xp: 650,
      gold: 450,
      siteCoins: 15,
      rpgItemIds: ['obsidian_sunblade'],
      siteInventoryItemId: 'idle_relic_dragon_scale',
    },
  },
];
