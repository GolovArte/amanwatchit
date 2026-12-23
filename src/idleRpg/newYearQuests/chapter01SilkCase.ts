import type { QuestDefinition } from '../../types/idleRpg.ts';

// =========================================================================
// ЧАСТЬ 1 · ГЛАВА I: ДЕЛО ПРОПАВШЕГО ШЁЛКА (Дубовый Щит)
// =========================================================================
export const CHAPTER_01_SILK_CASE: QuestDefinition = {
  id: 'newyear_gnomes_01_silk_case',
  title: 'Новогоднее дело: Пропавший шёлк',
  summary:
    'У Aman накануне Нового года похитили парадные шёлковые трусы. Вместе с внезапно появившимся детективом Айрис опросите пятерых жителей Дубового Щита и выйдите на след похитителей.',
  npcId: 'aman',
  locationId: 'oakshield_citadel',
  minLevel: 1,
  prerequisiteQuestId: 'aman_skirmish_tutorial',
  npcMovesOnAccept: [
    {
      npcId: 'detective_iris',
      locationId: 'oakshield_citadel',
      zoneId: 'tavern',
      greeting:
        'След ещё тёплый, а улики пахнут корицей и хвоей. Не теряем ни минуты — начинаем расследование!',
    },
  ],
  npcMovesOnComplete: [
    {
      npcId: 'detective_iris',
      locationId: 'crossroads_sanctuary',
      zoneId: 'caravan_bazaar',
      greeting:
        'Я уже присмотрелась к повозке Зарка. Подойдём к нему вместе — посмотрим, как он запоёт перед лицом улик!',
    },
  ],
  autoRecruitNpcIdsOnComplete: ['detective_iris'],
  introDialogue: [
    {
      npcId: 'aman',
      speaker: 'Aman',
      speakerRole: 'npc',
      text: 'Пссст! Сюда, герой… После нашей славной стычки во дворе я понял, что тебе можно доверить дело высочайшей деликатности.',
      audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/intro_01_aman.wav',
    },
    {
      speaker: 'Герой',
      speakerRole: 'hero',
      text: 'Звучит интригующе. Снова банда на заднем дворе или древнее проклятие в погребе?',
      audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/intro_line_02_hero.wav',
    },
    {
      npcId: 'aman',
      speaker: 'Aman',
      speakerRole: 'npc',
      text: 'Хуже! Гораздо, неизмеримо хуже! Речь идёт о подлом предновогоднем покушении на мою честь… и мой гардероб!',
      audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/intro_02_aman.wav',
    },
  ],
  initialStageId: 'aman_and_iris_briefing',
  stages: {
    // ---------------------------------------------------------------------
    // СЦЕНА 1: Aman + Айрис + Герой (24 реплики)
    // ---------------------------------------------------------------------
    aman_and_iris_briefing: {
      id: 'aman_and_iris_briefing',
      title: 'Деликатная пропажа и внезапный детектив',
      narrative:
        'Aman нервно оглядывает таверну «Золотой Кубок» и понижает голос до театрального шёпота. Но едва он произносит суть беды, из тени у колонны выходит девушка с лупой и хитрым прищуром.',
      requiredNpcId: 'aman',
      participantNpcIds: ['aman', 'detective_iris'],
      dialogue: [
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Поклянись хрустальным бокалом, что то, что ты сейчас услышишь, не уйдёт к барду Люциану. Иначе к Новому году весь город будет петь частушки!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_01_aman.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Клянусь мечом, щитом и здравым смыслом. Выкладывай, Aman, что случилось?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_line_02_hero.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Сегодня ночью кто-то пробрался в мои покои над стойкой, прошёл мимо сундука с золотом, не тронул ни единой бутылки элитного эля…',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_02_aman.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: '…и украл мои парадные новогодние шёлковые трусы! С ручной вышивкой золотыми снежинками! И ещё три запасные пары на праздники!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_03_aman.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Погоди… Я правильно расслышал? Кто-то ограбил твой комод и унёс исключительно нижнее бельё?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_line_05_hero.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Не просто «нижнее бельё», а шёлк высшего качества с удачей на весь грядущий год! Как мне встречать Новый год без праздничной экипировки?!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_04_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Шёлковые, золотая нить, замок не взломан, на подоконнике осталась щепотка снега и лёгкий аромат мандаринов. Я угадала?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_05_detective_iris.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'ААА! Матерь Элдории! Откуда ты взялась?! Ты что, стояла за бочкой всё это время?!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_06_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Спокойно, маэстро. Меня зовут Айрис, я частный детектив… и немного специалист по замкам, которые не должны были открываться. Но твой комод вскрыла не я.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_07_detective_iris.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Айрис, звучит так, будто вы уже сталкивались с похитителями новогоднего гардероба.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_line_10_hero.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: '«Сталкивалась» — мягко сказано! Из года в год, ровно перед зимними праздниками, я слышу эту самую историю в разных городах Элдории.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_08_detective_iris.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'В позапрошлом году в Приморском Порту обчистили самого адмирала — пропали его счастливые якорьковые кальсоны. В прошлом году в Серебряной Долине оставили без тёплого белья весь городской совет!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_09_detective_iris.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'О, благословенные звёзды! Значит, я не жертва чьей-то глупой шутки, а часть великой международной криминальной загадки!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_10_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Не льсти себе, Aman, хотя масштаб действительно серьёзный. Каждый год я прибывала в город на неделю позже, когда след уже заметала метель…',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_11_detective_iris.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Но, похоже, впервые за все эти зимы я попала в город преступлений вовремя! Кража случилась этой ночью — значит, похитители всё ещё где-то рядом.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_12_detective_iris.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Потрясающе. Вчера мы дрались на мечах во дворе, а сегодня расследуем серийные кражи праздничных трусов.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_line_16_hero.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Недооценивать абсурдные преступления — главная ошибка новичков. Где замешаны странные кражи, там всегда прячутся большие секреты и опасные типы.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_13_detective_iris.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Золотые слова, миледи детектив! Но есть одна проблема: если я сам пойду по городу расспрашивать людей о пропавших трусах, моя репутация светского льва рухнет за пять минут.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_14_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'А меня в Дубовом Щите пока никто не знает — местные при виде чужачки с лупой сразу закроют ставни и сделают вид, что они вообще не носят белья.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_15_detective_iris.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Позвольте угадать: бегать по всему городу и задавать неловкие вопросы уважаемым гражданам предстоит мне?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_line_20_hero.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'У тебя феноменальная интуиция, друг мой! Пожалуйста, пройдись по пяти ключевым жителям Дубового Щита и осторожно выясни, не сталкивались ли они с таким же безобразием.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_16_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Я уже составила список свидетелей по ключевым точкам города: корчмарь Брам прямо здесь в таверне, кузнец Торин, командир Роланд в ратуше, торговка Марта на рынке и жрица Элиара у храма.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_17_detective_iris.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Как соберёшь от всех пятерых наводки — возвращайся сюда ко мне и Айрис. Награда будет достойна королевского детектива… а может, и пара бокалов моего лучшего выдержанного эля!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_18_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Начни с корчмаря Брама — он тут рядом у очага и явно что-то нервно прячет под фартуком. Вперёд, напарник!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/aman_and_iris_briefing_19_detective_iris.wav',
        },
      ],
      choices: [
        {
          id: 'start_investigation_serious',
          label: '«Берусь за дело! Начну опрос с корчмаря Брама.»',
          description: 'Приступить к опросу 5 жителей Дубового Щита (1/5 — Брам)',
          successNextStageId: 'ask_bram',
          successNarrative:
            'Айрис одобрительно подмигивает, а Aman торжественно смахивает воображаемую слезу. Первая цель — Корчмарь Брам здесь же, в таверне «Золотой Кубок».',
        },
        {
          id: 'start_investigation_joke',
          label: '«Ради спасения новогодних снежинок — я иду на опрос!»',
          description: 'С юмором взяться за расследование (1/5 — Брам)',
          successNextStageId: 'ask_bram',
          successNarrative:
            'Aman пытается сохранить серьёзное лицо, Айрис едва сдерживает смех, и вы направляетесь к Корчмарю Браму за первой наводкой.',
        },
      ],
    },

    // ---------------------------------------------------------------------
    // СЦЕНА 2: Опрос 1/5 — Корчмарь Брам
    // ---------------------------------------------------------------------
    ask_bram: {
      id: 'ask_bram',
      title: 'Свидетель 1/5: Корчмарь Брам',
      narrative:
        'Корчмарь Брам нервно протирает и без того блестящую кружку, время от времени косясь под бочки с элем.',
      requiredNpcId: 'innkeeper_bram',
      participantNpcIds: ['innkeeper_bram'],
      dialogue: [
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Брам, вопрос немного странный… У тебя за последнюю ночь ничего из тёплой одежды не пропадало? Скажем, с верёвки для сушки?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_bram_line_01_hero.wav',
        },
        {
          npcId: 'innkeeper_bram',
          speaker: 'Корчмарь Брам',
          speakerRole: 'npc',
          text: 'Кхм-кхм! С чего это ты вдруг спрашиваешь?! Всё у меня на месте! Ну, почти всё…',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_bram_01_innkeeper_bram.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Можешь не стесняться. У Aman сегодня унесли парадные шёлковые кальсоны, и мы ищем вора.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_bram_line_03_hero.wav',
        },
        {
          npcId: 'innkeeper_bram',
          speaker: 'Корчмарь Брам',
          speakerRole: 'npc',
          text: 'Ах вот оно что! Тогда слушай! Вчера вечером я повесил у камина свои счастливые красные байковые шорты в клеточку. Утром встаю — верёвка пустая, как кошелёк барда!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_bram_02_innkeeper_bram.wav',
        },
        {
          npcId: 'innkeeper_bram',
          speaker: 'Корчмарь Брам',
          speakerRole: 'npc',
          text: 'А под бочкой со сладким элем я нашёл вот этот крошечный серебряный бубенчик! Ещё пахло жареными каштанами, а из-под половиц кто-то пискляво хихикал: «Плюс один в зимнюю коллекцию!»',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_bram_03_innkeeper_bram.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Серебряный бубенчик и писклявый смех под половицами… Отличная первая улика, Брам!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_bram_line_06_hero.wav',
        },
        {
          npcId: 'innkeeper_bram',
          speaker: 'Корчмарь Брам',
          speakerRole: 'npc',
          text: 'Забирай этот бубенчик и загляни в кузницу к Торину! Он с утра прибегал за крепким элем злой как чёрт — бормотал что-то про «позор на всю наковальню».',
          audioUrl: '/assets/aistudio/ask_bram_04_innkeeper_bram_91ac5555.wav',
        },
      ],
      choices: [
        {
          id: 'bram_take_bell',
          label: 'Забрать серебряный бубенчик и пойти к кузнецу Торину',
          description: 'Улика 1/5 получена · Следующий свидетель: Кузнец Торин (Кузница)',
          successNextStageId: 'ask_torin',
          successNarrative:
            'Вы прячете крошечный бубенчик в сумку. Теперь путь лежит в Кузницу к Торину.',
        },
        {
          id: 'bram_tease_flannel',
          label: 'Посочувствовать байковым шортам в клеточку и отправиться к Торину',
          description: 'Улика 1/5 получена · Следующий свидетель: Кузнец Торин (Кузница)',
          successNextStageId: 'ask_torin',
          successNarrative:
            'Брам растроганно кивает и желает удачи. Вы направляетесь в Кузницу к мастеру Торину.',
        },
      ],
    },

    // ---------------------------------------------------------------------
    // СЦЕНА 3: Опрос 2/5 — Кузнец Торин
    // ---------------------------------------------------------------------
    ask_torin: {
      id: 'ask_torin',
      title: 'Свидетель 2/5: Кузнец Торин',
      narrative:
        'В кузнице грохочет молот — Торин колотит по раскалённой заготовке с таким остервенением, словно та лично его оскорбила.',
      requiredNpcId: 'blacksmith_torin',
      participantNpcIds: ['blacksmith_torin'],
      dialogue: [
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Мастер Торин! Брам сказал, что ты с утра не в духе. Неужели ночные похитители белья добрались и до твоей кузницы?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_torin_line_01_hero.wav',
        },
        {
          npcId: 'blacksmith_torin',
          speaker: 'Кузнец Торин',
          speakerRole: 'npc',
          text: 'Тссс! Потише, ради бороды предков! Фрея рядом, услышит — засмеёт на всю площадь!',
          audioUrl: '/assets/aistudio/ask_torin_01_blacksmith_torin_aa8cd4c3.wav',
        },
        {
          npcId: 'blacksmith_torin',
          speaker: 'Кузнец Торин',
          speakerRole: 'npc',
          text: 'Да, утащили! Утащили прямо с подставки у горна мои праздничные кольчужные подштанники на овечьем меху! Три зимы их ковал, каждое колечко вручную полировал!',
          audioUrl: '/assets/aistudio/ask_torin_02_blacksmith_torin_2ba8cdab.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Кольчужные… подштанники?! Чтобы их унести, воришки должны быть на удивление сильными.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_torin_line_04_hero.wav',
        },
        {
          npcId: 'blacksmith_torin',
          speaker: 'Кузнец Торин',
          speakerRole: 'npc',
          text: 'Или их была целая орава! У порога на снегу остались крошечные следы сапожек — размером с мою ладонь, зато штук десять пар разом! Тащили, видать, строем!',
          audioUrl: '/assets/aistudio/ask_torin_03_blacksmith_torin_c4f61f67.wav',
        },
        {
          npcId: 'blacksmith_torin',
          speaker: 'Кузнец Торин',
          speakerRole: 'npc',
          text: 'И вот ещё — обронили смятый клочок бумаги! Почитай, какая-то околесица: «Этап 1: Украсть все лучшие трусы. Этап 2: ??? Этап 3: Великая Новогодняя Прибыль!».',
          audioUrl: '/assets/aistudio/ask_torin_04_blacksmith_torin_95b71063.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: '«Этап 2: ???» — гениальный бизнес-план. Эту записку Айрис точно оценит!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_torin_line_07_hero.wav',
        },
        {
          npcId: 'blacksmith_torin',
          speaker: 'Кузнец Торин',
          speakerRole: 'npc',
          text: 'Сходи в казармы к командиру Роланду. Он утром проходил мимо кузницы с таким мрачным видом, будто у него украли знамя гарнизона… или что-то ещё более личное.',
          audioUrl: '/assets/aistudio/ask_torin_05_blacksmith_torin_235e73e2.wav',
        },
      ],
      choices: [
        {
          id: 'torin_take_note',
          label: 'Забрать записку про «Этап 1 / ??? / Прибыль» и пойти к Роланду',
          description: 'Улика 2/5 получена · Следующий свидетель: Командир Роланд (Ратуша)',
          successNextStageId: 'ask_roland',
          successNarrative:
            'Вы бережно складываете абсурдный план похитителей и шагаете в Ратушу и казармы к Командиру Роланду.',
        },
        {
          id: 'torin_praise_craft',
          label: '«Поклянусь вернуть твои кольчужные подштанники, мастер!»',
          description: 'Улика 2/5 получена · Следующий свидетель: Командир Роланд (Ратуша)',
          successNextStageId: 'ask_roland',
          successNarrative:
            'Торин довольно хмыкает в бороду и жмёт вам руку. Вперёд к Командиру Роланду!',
        },
      ],
    },

    // ---------------------------------------------------------------------
    // СЦЕНА 4: Опрос 3/5 — Командир Роланд
    // ---------------------------------------------------------------------
    ask_roland: {
      id: 'ask_roland',
      title: 'Свидетель 3/5: Командир Роланд',
      narrative:
        'Командир Роланд стоит по стойке смирно, но его суровый взгляд подозрительно часто скользит к закрытому шкафчику с личными вещами.',
      requiredNpcId: 'commander_roland',
      participantNpcIds: ['commander_roland'],
      dialogue: [
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Командир Роланд, мы ведём расследование странных ночных краж в городе. Посты стражи ничего необычного не замечали?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_roland_line_01_hero.wav',
        },
        {
          npcId: 'commander_roland',
          speaker: 'Командир Роланд',
          speakerRole: 'npc',
          text: 'Хм! Значит, слухи об операции «Северный Сквозняк» уже просочились за пределы гарнизона… Информация строго секретная!',
          audioUrl: '/assets/aistudio/ask_roland_01_commander_roland_d23264af.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Неужели и у командира гарнизона пропало… парадное обмундирование нижнего эшелона?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_roland_line_03_hero.wav',
        },
        {
          npcId: 'commander_roland',
          speaker: 'Командир Роланд',
          speakerRole: 'npc',
          text: 'Кашемировые зимние панталоны с золотым гербом Дубового Щита! Подарок совета к зимнему параду! Пропали прямо из запертого сундука!',
          audioUrl: '/assets/aistudio/ask_roland_02_commander_roland_6d1b0271.wav',
        },
        {
          npcId: 'commander_roland',
          speaker: 'Командир Роланд',
          speakerRole: 'npc',
          text: 'Я немедленно поднял караул! Часовой на восточной башне доложил: около трёх ночи через рыночную арку промчались крошечные силуэты — по колено ростом!',
          audioUrl: '/assets/aistudio/ask_roland_03_commander_roland_6f2cae6a.wav',
        },
        {
          npcId: 'commander_roland',
          speaker: 'Командир Роланд',
          speakerRole: 'npc',
          text: 'На головах у них были остроконечные красные новогодние колпачки, а на спинах — мешки вдвое больше них самих! И бегали они быстрее моих лучших разведчиков!',
          audioUrl: '/assets/aistudio/ask_roland_04_commander_roland_595d4762.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Маленькие силуэты в красных колпачках с огромными мешками бегут через рынок… Похоже, пора навестить торговку Марту!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_roland_line_07_hero.wav',
        },
        {
          npcId: 'commander_roland',
          speaker: 'Командир Роланд',
          speakerRole: 'npc',
          text: 'Так точно! Марта с рассвета кричит на всю площадь, что у неё обчистили новогодний прилавок. И, боец… герб на тех панталонах был очень дорогой. Верни их в строй!',
          audioUrl: '/assets/aistudio/ask_roland_05_commander_roland_a55d6648.wav',
        },
      ],
      choices: [
        {
          id: 'roland_salute',
          label: 'Отдать честь: «Так точно, командир! Иду на рынок к Марте.»',
          description: 'Улика 3/5 получена · Следующий свидетель: Торговка Марта (Рынок)',
          successNextStageId: 'ask_marta',
          successNarrative:
            'Роланд с благодарностью кивает, сохраняя армейскую выправку. Вы спешите на Рыночную площадь к Торговке Марте.',
        },
        {
          id: 'roland_note_caps',
          label: 'Записать примету «красные колпачки» и отправиться к Марте',
          description: 'Улика 3/5 получена · Следующий свидетель: Торговка Марта (Рынок)',
          successNextStageId: 'ask_marta',
          successNarrative:
            'Вы фиксируете показания часовых о красных колпачках и направляетесь к лавке Торговки Марты.',
        },
      ],
    },

    // ---------------------------------------------------------------------
    // СЦЕНА 5: Опрос 4/5 — Торговка Марта
    // ---------------------------------------------------------------------
    ask_marta: {
      id: 'ask_marta',
      title: 'Свидетель 4/5: Торговка Марта',
      narrative:
        'У прилавка Марты пустует большой расписной ящик с табличкой «Новогодняя распродажа тёплого белья», а сама хозяйка кипит от возмущения.',
      requiredNpcId: 'shopkeeper_marta',
      participantNpcIds: ['shopkeeper_marta'],
      dialogue: [
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Марта, мы расследуем странные ночные кражи белья по всему Дубовому Щиту. У тебя на прилавке сегодня ничего не пропадало?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_marta_line_01_hero.wav',
        },
        {
          npcId: 'shopkeeper_marta',
          speaker: 'Торговка Марта',
          speakerRole: 'npc',
          text: 'Нет, ты только погляди на это нахальство! Кассу с медяками не тронули, специи целы, яблоки лежат ровненько… А весь ящик с новогодним шёлковым и шерстяным бельём вымели подчистую!',
          audioUrl: '/assets/aistudio/ask_marta_01_shopkeeper_marta_418cbdd8.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Марта, мы как раз идём по следу этих похитителей! Ты не видела накануне кого-нибудь подозрительного рядом с рынком?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_marta_line_03_hero.wav',
        },
        {
          npcId: 'shopkeeper_marta',
          speaker: 'Торговка Марта',
          speakerRole: 'npc',
          text: 'Ещё как видела! Вчера под вечер крутился тут один юркий, жуликоватый тип в тёмном плаще — всё озирался по сторонам, будто краденое продаёт.',
          audioUrl: '/assets/aistudio/ask_marta_02_shopkeeper_marta_fc9ffe6c.wav',
        },
        {
          npcId: 'shopkeeper_marta',
          speaker: 'Торговка Марта',
          speakerRole: 'npc',
          text: 'И знаешь, что он у меня скупил оптом? Сорок крошечных красных войлочных колпачков, целую связку серебряных бубенчиков и пять огромных мешков из грубой мешковины!',
          audioUrl: '/assets/aistudio/ask_marta_03_shopkeeper_marta_f4de7fdf.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Сорок маленьких красных колпачков и серебряные бубенчики?! Точно такой же бубенчик нашёл Брам в таверне!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_marta_line_06_hero.wav',
        },
        {
          npcId: 'shopkeeper_marta',
          speaker: 'Торговка Марта',
          speakerRole: 'npc',
          text: 'Вот-вот! Он расплатился старыми монетами, бросил на прощание «моим зимним партнёрам понравится» и уехал с повозкой по дороге к Ярмарке Перекрёстка!',
          audioUrl: '/assets/aistudio/ask_marta_04_shopkeeper_marta_8fc56e67.wav',
        },
        {
          npcId: 'shopkeeper_marta',
          speaker: 'Торговка Марта',
          speakerRole: 'npc',
          text: 'Квитанцию на те колпачки я тебе отдам — сунешь ему под нос! А перед возвращением в таверну загляни в Храм к жрице Элиаре: она утром видела, как эти коротышки шмыгнули мимо святилища.',
          audioUrl: '/assets/aistudio/ask_marta_05_shopkeeper_marta_e0131c01.wav',
        },
      ],
      choices: [
        {
          id: 'marta_take_receipt',
          label: 'Взять накладную на 40 колпачков и зайти к жрице Элиаре',
          description: 'Улика 4/5 получена · Последний свидетель: Жрица Элиара (Храм)',
          successNextStageId: 'ask_eliara',
          successNarrative:
            'Накладная Марты — железная улика! Остался последний свидетель из списка Айрис — Жрица Элиара в Храме Света.',
        },
        {
          id: 'marta_promise_justice',
          label: '«Вычислим этого оптовика колпачков! Осталось поговорить с Элиарой.»',
          description: 'Улика 4/5 получена · Последний свидетель: Жрица Элиара (Храм)',
          successNextStageId: 'ask_eliara',
          successNarrative:
            'Марта воинственно взмахивает скалкой вслед невидимому вору. Вы идёте к Жрице Элиаре.',
        },
      ],
    },

    // ---------------------------------------------------------------------
    // СЦЕНА 6: Опрос 5/5 — Жрица Элиара
    // ---------------------------------------------------------------------
    ask_eliara: {
      id: 'ask_eliara',
      title: 'Свидетель 5/5: Жрица Элиара',
      narrative:
        'В тишине Храма Света Жрица Элиара с мягкой, чуть лукавой улыбкой держит в руках одинокий мандарин, перевязанный золотой ленточкой.',
      requiredNpcId: 'priestess_eliara',
      participantNpcIds: ['priestess_eliara'],
      dialogue: [
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Жрица Элиара, прости за необычный вопрос… Ночные похитители зимнего белья случайно не заглядывали в Храм Света?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_eliara_line_01_hero.wav',
        },
        {
          npcId: 'priestess_eliara',
          speaker: 'Жрица Элиара',
          speakerRole: 'npc',
          text: 'Да хранит тебя Свет, путник… и да убережёт он твоё зимнее бельё от озорных рук. Ты ведь пришёл по делу о ночных пропажах?',
          audioUrl: '/assets/aistudio/ask_eliara_01_priestess_eliara_627bfe7d.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Неужели даже в Храме Света не устояли перед этими воришками?!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_eliara_line_03_hero.wav',
        },
        {
          npcId: 'priestess_eliara',
          speaker: 'Жрица Элиара',
          speakerRole: 'npc',
          text: 'С храмовой верёвки за садом пропали три пары освящённых шерстяных подштанников, которые мы вязали к зимнему солнцестоянию. А взамен на верёвке оставили вот этот мандарин с бантиком.',
          audioUrl: '/assets/aistudio/ask_eliara_02_priestess_eliara_e90fa217.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Вежливые грабители с новогодним настроением. И при этом абсолютно неуловимые…',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_eliara_line_05_hero.wav',
        },
        {
          npcId: 'priestess_eliara',
          speaker: 'Жрица Элиара',
          speakerRole: 'npc',
          text: 'Не совсем неуловимые. Я прочла над этим мандарином молитву Света, чтобы увидеть ауру того, кто привёз похитителей к стенам города.',
          audioUrl: '/assets/aistudio/ask_eliara_03_priestess_eliara_503a362c.wav',
        },
        {
          npcId: 'priestess_eliara',
          speaker: 'Жрица Элиара',
          speakerRole: 'npc',
          text: 'Нить контрабандной магии тянется прямо из Дубового Щита на восток — к Ярмарке Перекрёстка, к повозке Странника Зарка! Именно он снабдил этих существ и прикрыл их отход.',
          audioUrl: '/assets/aistudio/ask_eliara_04_priestess_eliara_708713a0.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Странник Зарк на Ярмарке Перекрёстка! Всё сходится до последней ниточки. Спасибо, Элиара!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/ask_eliara_line_08_hero.wav',
        },
        {
          npcId: 'priestess_eliara',
          speaker: 'Жрица Элиара',
          speakerRole: 'npc',
          text: 'Поспеши вернуться в таверну к Aman и вашей гостье-детективу. Помни: свет всегда выводит тайное на чистую воду… даже если это тайна пропавших кальсон.',
          audioUrl: '/assets/aistudio/ask_eliara_05_priestess_eliara_d8659c75.wav',
        },
      ],
      choices: [
        {
          id: 'eliara_return_tavern',
          label: 'Поблагодарить Элиару и вернуться к Aman и Айрис со всеми уликами',
          description: 'Все 5 улик собраны! · Вернуться в Таверну «Золотой Кубок»',
          successNextStageId: 'report_to_aman_and_iris',
          successNarrative:
            'Полный набор улик у вас в кармане: бубенчик Брама, записка Торина, донесение Роланда, накладная Марты и наводка Элиары на Странника Зарка. Пора в таверну к Aman и Айрис!',
        },
        {
          id: 'eliara_take_tangerine',
          label: 'Взять улику-мандарин и бегом к Aman и Айрис',
          description: 'Все 5 улик собраны! · Вернуться в Таверну «Золотой Кубок»',
          successNextStageId: 'report_to_aman_and_iris',
          successNarrative:
            'Вы аккуратно кладёте «уличный мандарин» рядом с накладной Марты и спешите обратно в таверну к Aman и Айрис.',
        },
      ],
    },

    // ---------------------------------------------------------------------
    // СЦЕНА 7: Отчёт Aman и Айрис + решение Айрис вступить в отряд (20 реплик)
    // ---------------------------------------------------------------------
    report_to_aman_and_iris: {
      id: 'report_to_aman_and_iris',
      title: 'Совет в таверне: след ведёт к Зарку',
      narrative:
        'Вы выкладываете на золотую стойку Aman всю собранную коллекцию улик. Айрис мгновенно достаёт лупу, а Aman бледнеет и краснеет одновременно.',
      requiredNpcId: 'aman',
      participantNpcIds: ['aman', 'detective_iris'],
      dialogue: [
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Ну что, герой?! Не томи! Скажи мне, что мои золотые снежинки не одиноки в этой беде!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_01_aman.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Можешь выдохнуть, Aman: ты в самой почтенной компании. Обнесли и Брама, и Торина, и командира Роланда, и лавку Марты, и даже бельевую верёвку Храма Света.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_line_02_hero.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Даже у командира Роланда?! Ха! Значит, у похитителей действительно безупречный аристократический вкус! Хотя от этого мне не теплее…',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_02_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Так, давайте сюда всё, что ты добыл! Ого… Серебряный бубенчик от Брама. Запах жареных каштанов. Следы крошечных сапожек у кузницы Торина…',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_03_detective_iris.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Подождите-ка! Что это за клочок бумаги?! «Этап 1: Украсть все лучшие трусы. Этап 2: ??? Этап 3: Великая Новогодняя Прибыль»?!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_04_detective_iris.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Гениально и пугающе одновременно! Что ещё за таинственный «Этап 2»?! Что они собираются делать с моими шёлковыми кальсонами?!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_05_aman.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'А вот и главный козырь: часовые Роланда видели коротышек в красных колпачках, Марта вчера продала 40 таких колпачков мутному торговцу, а магия Элиары указала его имя.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_line_07_hero.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Заказчик и связной — Странник Зарк с Ярмарки Перекрёстка!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_line_08_hero.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Странник Зарк! Ну конечно! Вечный скупщик сомнительных реликвий и контрабанды! Всё встало на свои места за три секунды!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_06_detective_iris.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Этот пройдоха Зарк?! Да он на прошлой ярмарке пытался продать мне «подлинный ус древнего дракона», который оказался крашеной метлой!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_07_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Значит, у нас наконец есть живой свидетель, который лично контактировал с похитителями! Если мы промедлим — Зарк скроется, а след снова замёрзнет до следующей зимы.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_08_detective_iris.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Слушай, герой. Ты блестяще собрал улики и отлично держишься в бою — Aman уже расхвалил мне твою тренировочную стычку во дворе.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_09_detective_iris.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Я хочу присоединиться к твоему отряду и пойти по следу вместе с тобой! Мои кинжалы, ловкость и детективное чутьё тебе точно пригодятся.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_10_detective_iris.wav',
        },
        {
          speaker: 'Герой',
          speakerRole: 'hero',
          text: 'Детектив-разбойница в отряде — это лучший новогодний подарок! Добро пожаловать в команду, Айрис!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_line_14_hero.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'О, какая драматическая сцена! Я чувствую, как рождается легенда! Вот обещанная награда за расследование в городе — пригодится в дороге на Ярмарку Перекрёстка.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_11_aman.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Если в отряде сейчас есть свободное место — я сразу встаю в строй рядом с тобой. А если отряд полон — просто освободи слот и позови меня через «Взять в отряд»!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_12_detective_iris.wav',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'В любом случае встретимся у повозки Странника Зарка в Караване диковинок на Ярмарке Перекрёстка. Пора задать ему пару очень неудобных вопросов!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_13_detective_iris.wav',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'npc',
          text: 'Ступайте, герои! И ради всего святого… если найдёте шёлковые со снежинками — не стирайте в горячей воде, они сядут!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_01_silk_case/report_to_aman_and_iris_14_aman.wav',
        },
      ],
      choices: [
        {
          id: 'finish_case_01_recruit_iris',
          label: 'Принять Айрис в дело и отправиться к Страннику Зарку на Ярмарку Перекрёстка',
          description: 'Завершить главу · Айрис вступит в отряд (если есть слот) или станет доступна для найма',
          successNextStageId: null,
          successNarrative:
            'Улики сложены в папку, награда Aman получена, а детектив Айрис готова идти по горячему следу прямо к Страннику Зарку на Ярмарку Перекрёстка!',
        },
        {
          id: 'finish_case_01_promise_silk',
          label: '«Береги бокалы, Aman! Мы с Айрис вытрясем всю правду из Зарка!»',
          description: 'Завершить главу · Айрис вступит в отряд (если есть слот) или станет доступна для найма',
          successNextStageId: null,
          successNarrative:
            'Айрис хитро улыбается и проверяет ножны кинжалов. Расследование переходит в следующую фазу — курс на Ярмарку Перекрёстка!',
        },
      ],
    },
  },
  rewards: {
    xp: 160,
    gold: 95,
    siteCoins: 4,
  },
};
