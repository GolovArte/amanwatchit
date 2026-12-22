import type { QuestDefinition } from '../types/idleRpg.ts';

/**
 * Новогодняя сюжетная ветка «Дело гномиков-трусокрадов · Часть 1».
 * Открывается сразу после обучающей стычки у Aman (`aman_skirmish_tutorial`).
 *
 * Структура Части 1:
 * 1. `newyear_gnomes_01_silk_case` — Aman + детектив Айрис в таверне → опрос 5 жителей
 *    Дубового Щита (Брам, Торин, Роланд, Марта, Элиара) → отчёт Aman и Айрис →
 *    автоприсоединение Айрис (если есть слот) или открытие найма через «Взять в отряд».
 * 2. `newyear_gnomes_02_zark_ambush` — расследование приводит к Страннику Зарку на
 *    Ярмарке Перекрёстка → стычка с бандитами Зарка → легенда о гномиках-трусокрадах +
 *    спасение пленного берсерка Мани → автоприсоединение Мани (или «Взять в отряд»).
 */
export const NEW_YEAR_GNOME_QUESTS: readonly QuestDefinition[] = [
  // =========================================================================
  // ЧАСТЬ 1 · ГЛАВА I: ДЕЛО ПРОПАВШЕГО ШЁЛКА (Дубовый Щит)
  // =========================================================================
  {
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
  },

  // =========================================================================
  // ЧАСТЬ 1 · ГЛАВА II: ЗАСАДА У ЗАРКА И СПАСЕНИЕ МАНИ (Ярмарка Перекрёстка)
  // =========================================================================
  {
    id: 'newyear_gnomes_02_zark_ambush',
    title: 'Новогоднее дело: Засада у Зарка',
    summary:
      'Вместе с детективом Айрис прижмите Странника Зарка на Ярмарке Перекрёстка, отбейтесь в стычке от его бандитов, узнайте легенду о гномиках-трусокрадах и освободите пленного берсерка Маню.',
    npcId: 'peddler_zark',
    locationId: 'crossroads_sanctuary',
    minLevel: 1,
    prerequisiteQuestId: 'newyear_gnomes_01_silk_case',
    npcMovesOnAccept: [
      {
        npcId: 'detective_iris',
        locationId: 'crossroads_sanctuary',
        zoneId: 'caravan_bazaar',
        greeting:
          'Зарк нервно дёргает глазом, а из-под брезента за его повозкой слышно злобное урчание. Прижмём его как следует!',
      },
    ],
    npcMovesOnComplete: [
      {
        npcId: 'detective_iris',
        locationId: 'oakshield_citadel',
        zoneId: 'tavern',
        setAsHome: true,
        greeting:
          'Первая часть дела закрыта блестяще! Заглядывай в таверну, когда позовёшь в новый поход — я всегда готова идти по следу трусокрадов.',
      },
      {
        npcId: 'manya',
        locationId: 'oakshield_citadel',
        zoneId: 'tavern',
        setAsHome: true,
        greeting:
          'Мяу. Эль у Амана тёплый, а мой тесак наточен. Понадобится берсерк в отряд — просто позови.',
      },
    ],
    autoRecruitNpcIdsOnComplete: ['manya'],
    autoAcceptNextQuestId: 'newyear_gnomes_03_stage_two_secret',
    skirmishChallenge: {
      id: 'zark_bandits_ambush',
      title: 'Засада бандитов Зарка',
      arenaId: 'crossroads_caravan_bazaar',
      mode: 'world',
      waveEnemyIds: [
        ['bandit_cutthroat', 'bandit_cutthroat', 'bandit_cutthroat', 'bandit_brute'],
        ['bandit_cutthroat', 'bandit_brute', 'bandit_brute', 'bandit_crossbowman'],
        ['bandit_cutthroat', 'bandit_brute', 'bandit_crossbowman', 'bandit_crossbowman'],
      ],
      showTutorial: false,
      resetFatigueToZero: true,
      npcMovesOnSkirmishComplete: [
        {
          npcId: 'manya',
          locationId: 'crossroads_sanctuary',
          zoneId: 'caravan_bazaar',
          greeting:
            'Мяу. Клетка сломана, бандиты лежат штабелями. Теперь послушаем, что этот торговец нам расскажет.',
        },
      ],
      victoryNotice:
        'Бандиты Зарка повержены! Из разбитой повозки-клетки выбрался кот-берсерк Маня — вернитесь к Страннику Зарку, чтобы услышать правду!',
    },
    introDialogue: [
      {
        npcId: 'peddler_zark',
        speaker: 'Странник Зарк',
        speakerRole: 'villain',
        text: 'Ой-ой, какие люди! Герой из Дубового Щита и… погодите-ка, девушка с лупой? Я ничего не крал! Клянусь всеми поддельными амулетами!',
        audioUrl: '/assets/aistudio/intro_01_peddler_zark_c25f993e.wav',
      },
      {
        npcId: 'detective_iris',
        speaker: 'Айрис',
        speakerRole: 'npc',
        text: 'А мы ещё даже ни в чём тебя не обвинили, Зарк. Очень интересная реакция. Давай поговорим начистоту!',
        audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/intro_02_detective_iris.wav',
      },
    ],
    initialStageId: 'zark_confrontation',
    stages: {
      // ---------------------------------------------------------------------
      // СЦЕНА 1: Допрос Зарка с Айрис → стычка с бандитами (20 реплик)
      // ---------------------------------------------------------------------
      zark_confrontation: {
        id: 'zark_confrontation',
        title: 'Разговор начистоту у каравана',
        narrative:
          'Странник Зарк отступает к своей скрипучей повозке, накрытой тяжёлым брезентом. Из-под брезента внезапно доносится глухой стук и недовольное басовитое «МРРР!».',
        requiredNpcId: 'peddler_zark',
        participantNpcIds: ['peddler_zark', 'detective_iris'],
        dialogue: [
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Ну здравствуй, Зарк. Не делай вид, что удивлён. У нас в руках накладная торговки Марты на сорок крошечных красных колпачков, связку бубенчиков и пять огромных мешков.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_01_detective_iris.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Колпачки?! Какие колпачки?! Ну ладно, купил! А вдруг я открываю кукольный театр для зимней ярмарки?! Это что, преступление?!',
            audioUrl: '/assets/aistudio/zark_confrontation_02_peddler_zark_acf1b933.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Кукольный театр, который ночью обчищает комоды по всему Дубовому Щиту? Даже у Aman увели шёлковые трусы со снежинками!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_line_03_hero.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Тьфу ты! Опять эти шумные коротышки перестарались… Кхм! То есть я понятия не имею, о ком вы говорите! Никаких коротышек! Никаких трусов!',
            audioUrl: '/assets/aistudio/zark_confrontation_03_peddler_zark_351bba6f.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Оговорка засчитана, Зарк! А вот ещё две вещи: серебряный бубенчик из таверны «Золотой Кубок» и записка с гениальным планом — «Этап 1: Украсть трусы. Этап 2: ??? Этап 3: Прибыль!».',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_04_detective_iris.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Э-э-э… Это просто древний торговый трактат! Очень редкий, между прочим! Хотите купить за полсотни золотых и разойтись по-хорошему?',
            audioUrl: '/assets/aistudio/zark_confrontation_05_peddler_zark_b13ba7ff.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'И кстати, Зарк… почему твоя повозка за спиной только что рыкнула басом и чуть не подпрыгнула?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_line_07_hero.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Это… это мой новый походный самовар! Очень горячий, пар спускает! Не подходите к повозке, ошпаритесь!',
            audioUrl: '/assets/aistudio/zark_confrontation_06_peddler_zark_057bc137.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Самовар, который матерится на кошачьем и скребёт стальную решётку? Зарк, у тебя там заперт пленник!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_07_detective_iris.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Ладно, хватит! Надоели вы мне со своими лупами, бубенчиками и праведными речами! Ни слова я вам не скажу — мои зимние клиенты платят слишком хорошо!',
            audioUrl: '/assets/aistudio/zark_confrontation_08_peddler_zark_c39f686f.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Думали, старый Зарк ездит по перекрёсткам без охраны?! Эй, парни! Вылезайте из-за телег! У нас тут слишком любопытные гости!',
            audioUrl: '/assets/aistudio/zark_confrontation_09_peddler_zark_485c2e2b.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Классика жанра: когда кончаются аргументы, контрабандист зовёт головорезов. Три волны, вижу головорезов, вышибалу и стрелка с арбалетом!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_10_detective_iris.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Отлично! Как раз закрепим боевые навыки после тренировки у Aman. Айрис, прикроешь с фланга?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_line_13_hero.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'С удовольствием! Разберёмся с его бандитами в честной стычке — и посмотрим, как быстро Зарк вспомнит все новогодние легенды!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_11_detective_iris.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Взять их, ребята! Только повозку не трясите, а то этот пушистый зверь внутри точно вырвется!',
            audioUrl: '/assets/aistudio/zark_confrontation_12_peddler_zark_810626e6.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'К бою! Покажем бандитам Зарка, как работает настоящий отряд!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_line_16_hero.wav',
          },
        ],
        choices: [
          {
            id: 'start_zark_bandit_skirmish',
            label: 'Вступить в стычку с бандитами Зарка (3 раунда)',
            description: 'Боевая стычка: головорезы, вышибала и контрабандист-стрелок',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'zark_legend_and_manya',
            successNarrative:
              'Бандиты Зарка выпрыгивают из-за повозок с дубинами и арбалетами! Вы с Айрис принимаете бой в настоящей командной стычке!',
          },
          {
            id: 'start_zark_bandit_skirmish_taunt',
            label: '«За кальсоны Амана и всех жителей Дубового Щита — в атаку!»',
            description: 'Боевая стычка с боевым кличем (3 раунда)',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'zark_legend_and_manya',
            successNarrative:
              'Айрис закатывает глаза от такого боевого клича, но улыбается и обнажает кинжалы. Стычка с бандитами Зарка начинается!',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 2: После победы — Легенда о гномиках-трусокрадах + спасение Мани (28 реплик)
      // ---------------------------------------------------------------------
      zark_legend_and_manya: {
        id: 'zark_legend_and_manya',
        title: 'Легенда о трусокрадах и освобождённый берсерк',
        narrative:
          'Последний бандит Зарка оседает в снег. В тот же миг дверца запертой клетки на повозке с треском слетает с петель, и наружу выходит внушительный широкоплечий кот в тёмной меховой куртке с огромным тесаком за спиной.',
        requiredNpcId: 'peddler_zark',
        requiredSkirmishComplete: true,
        participantNpcIds: ['peddler_zark', 'detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Сдаюсь! Сдаюсь! Не бейте, я человек хрупкий, нервный и вообще со скидками! Ой… а вот и клетка открылась… Мамочки!',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_01_peddler_zark_2f188dc9.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу. Зарк… Я же предупреждал: когда выйду из этой коробки, мы с тобой очень тесно пообщаемся.',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_02_manya_3b67df36.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Караул! Спасите от пушистого берсерка! Я всё расскажу! До последнего словечка, только держите этого кота подальше от моей бороды!',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_03_peddler_zark_4221f0b8.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Ого… Впечатляющее появление! Погоди секунду, приятель — сначала пусть Зарк выложит нам всю правду, а потом решим, что с ним делать.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_04_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Ладно. Пока постою, когти разомну. Говори, торгаш, пока я добрый.',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_05_manya_fc481335.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Слушайте… Вы ведь думали, это обычные воришки? Нет! Это древняя и совершенно безумная легенда Элдории — новогодние Гномики-Трусокрады!',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_06_peddler_zark_266cbe63.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Гномики-трусокрады?! Погоди, ты сейчас серьёзно?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_line_07_hero.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Клянусь последним золотым! Каждый год перед зимним солнцестоянием из тайных подснежных нор вылезает целая гильдия маленьких бородатых гномиков в красных колпачках!',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_07_peddler_zark_57b934d8.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Они выбирают один город, проникают сквозь дымоходы и щели под полами и методично утаскивают самое лучшее нижнее бельё жителей — от шёлка до кузнечной кольчуги!',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_08_peddler_zark_ed986f4d.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'А при чём тут та нелепая записка? «Этап 1: Украсть трусы. Этап 2: ??? Этап 3: Новогодняя прибыль»?! Что скрывается за Этапом 2?!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_09_detective_iris.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Да если б я знал! У них строжайшая конспирация! Когда я спросил главного гнома, зачем им горы чужих кальсон, он важно надул щёки и сказал: «Сначала Этап 1, потом… ну, Этап 2, а потом — Прибыль!»',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_10_peddler_zark_8b39a0e2.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Я всего лишь поставлял им праздничные колпачки, смазку для санок и мешки! Где их главное зимнее логово, я не видел — они ушли с добычей куда-то к северным заснеженным тропам!',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_11_peddler_zark_c09c6910.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Так вот за кем я гонялась все эти годы! Гномики-трусокрады! Звучит так нелепо, что может быть только чистой правдой.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_12_detective_iris.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Подожди, Зарк. А этот грозный кот-берсерк как вообще оказался у тебя в клетке?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_line_14_hero.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'Да он случайно застал моих ребят, когда те грузили мешки с трофеями для гномов! Разнёс три ящика, погнул два щита, а потом, бедолага, запутался в рыбацкой сети — вот мы его и заперли от греха подальше!',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_13_peddler_zark_e9379554.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Подлая сеть. Неспортивно. Зато теперь я свободен — и всё благодаря вам двоим.',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_14_manya_c007ddc1.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Меня зовут Маня. По ремеслу — берсерк. Говорю мало, бью сильно, клетки и жуликов на дух не переношу.',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_15_manya_ceacc343.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Приятно познакомиться, Маня! Скажи честно — эти гномики-трусокрады у тебя тоже что-нибудь утащили?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_16_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Я кот, сыщица. Трусов не ношу. Но один наглый бородач в красном колпаке стащил мой любимый шерстяной зимний пояс — и ещё показал мне язык.',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_17_manya_d0a9f1c7.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Показать язык коту-берсерку с огромным тесаком… Похоже, у этих гномиков совсем отсутствует инстинкт самосохранения.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_line_20_hero.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Точно подмечено. Вы вытащили меня из плена и красиво раскидали шайку Зарка — я в долгу не остаюсь.',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_18_manya_93c3c6eb.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Хочу присоединиться к твоему отряду, герой. Если впереди охота на гномиков-трусокрадов — мой тесак и ярость берсерка вам точно не помешают.',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_19_manya_72ddc1fe.wav',
          },
          {
            npcId: 'peddler_zark',
            speaker: 'Странник Зарк',
            speakerRole: 'villain',
            text: 'А меня, может, отпустите? Я честное слово завязываю с колпачками! Перехожу исключительно на легальные еловые шишки!',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_20_peddler_zark_d59fc7fd.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Сиди тут и не рыпайся, Зарк — ты нам ещё пригодишься, когда выйдем на зимнее логово гномиков. И если сбежишь, Маня найдёт тебя по запаху.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_21_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мррр. Надёжнее любой ищейки.',
            audioUrl: '/assets/aistudio/zark_legend_and_manya_22_manya_6029ac94.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Отличная работа, напарник! Мы раскрыли заговор, проучили бандитов Зарка, узнали легенду о гномиках-трусокрадах и собрали команду мечты — сыщицу и кота-берсерка!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_23_detective_iris.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Первая часть этого новогоднего приключения завершена. Передохнём, окрепнем в новых стычках — а впереди нас ждёт разгадка великого «Этапа 2» и поиск тайного логова трусокрадов!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_24_detective_iris.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Добро пожаловать в отряд, Маня! Гномики-трусокрады ещё пожалеют, что связались с Дубовым Щитом!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_line_28_hero.wav',
          },
        ],
        choices: [
          {
            id: 'finish_part1_welcome_manya',
            label: 'Принять берсерка Маню в отряд и завершить первую часть приключения',
            description: 'Финал Части 1 · Маня вступит в отряд (если есть слот) или станет доступен через «Взять в отряд»',
            successNextStageId: null,
            successNarrative:
              'Маня довольно кивает и закидывает тяжёлый тесак на плечо, Айрис торжественно закрывает первую папку дела, а Зарк клятвенно обещает больше не торговать красными колпачками. Первая часть новогоднего расследования завершена — продолжение следует!',
          },
          {
            id: 'finish_part1_toast_team',
            label: '«Отличная команда! Впереди — тайна Этапа 2 и логово трусокрадов!»',
            description: 'Финал Части 1 · Маня вступит в отряд (если есть слот) или станет доступен через «Взять в отряд»',
            successNextStageId: null,
            successNarrative:
              'Детектив Айрис и кот-берсерк Маня теперь на вашей стороне. Вы стали заметно опытнее в командных стычках и готовы к будущей второй части охоты на гномиков-трусокрадов!',
          },
        ],
      },
    },
    rewards: {
      xp: 240,
      gold: 165,
      siteCoins: 8,
    },
  },

  // =========================================================================
  // ЧАСТЬ 2 · ГЛАВА I: ТАЙНА ЭТАПА 2 (Отдых до 0 усталости → Маня → Мэр Олдрик)
  // =========================================================================
  {
    id: 'newyear_gnomes_03_stage_two_secret',
    title: 'Новогоднее дело: Тайна Этапа 2',
    summary:
      'Отдохните до 0 усталости вместе с отрядом, выслушайте откровение Мани о настоящем смысле «Этапа 2» и прижмите к стенке Мэра Олдрика в Ратуше Дубового Щита.',
    npcId: 'manya',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    prerequisiteQuestId: 'newyear_gnomes_02_zark_ambush',
    autoAcceptNextQuestId: 'newyear_gnomes_04_grove_burrow',
    npcMovesOnComplete: [
      {
        npcId: 'gnome_scout_captive',
        locationId: 'whispering_grove',
        zoneId: 'gnome_grove_depths',
        greeting:
          'Тише-тише! Мешок № 14 с кружевными панталонами готов к отправке… Ой! Откуда здесь кот с тесаком?!',
      },
    ],
    introDialogue: [
      {
        npcId: 'manya',
        speaker: 'Маня',
        speakerRole: 'npc',
        text: 'Мяу. После драки с бандитами Зарка ты еле на ногах стоишь. Сбрось усталость до нуля — поспи в городе или замке, а потом поговори со мной. Я знаю, что такое их «Этап 2».',
        audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/intro_line_01_manya.wav',
      },
      {
        npcId: 'detective_iris',
        speaker: 'Айрис',
        speakerRole: 'npc',
        text: 'Маня прав, напарник! Нам предстоит серьёзное разоблачение — отдохни как следует до 0 усталости, и мы выслушаем его целиком.',
        audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/intro_line_02_detective_iris.wav',
      },
    ],
    initialStageId: 'manya_stage_two_reveal',
    stages: {
      // ---------------------------------------------------------------------
      // СЦЕНА 1: Разговор с Маней после полного отдыха (fatigue === 0)
      // ---------------------------------------------------------------------
      manya_stage_two_reveal: {
        id: 'manya_stage_two_reveal',
        title: 'Отдых до 0 усталости и откровение Мани',
        narrative:
          'Вы полностью восстановили силы. Детектив Айрис раскладывает на столе улики из первой части дела, а кот-берсерк Маня, убедившись, что вокруг нет лишних ушей, наклоняется вперёд и понижает голос.',
        requiredNpcId: 'manya',
        requiredFatigueZero: true,
        participantNpcIds: ['manya', 'detective_iris'],
        dialogue: [
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Силы полностью восстановлены, усталость на нуле. Ну же, Маня, не томи — что за таинственный «Этап 2» задумали гномики-трусокрады?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_01_hero.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу. Пока я сидел в клетке у Зарка, мимо повозки прошли двое важных гномов с казёнными бумагами. Они думали, что я сплю. Я не спал.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_02_manya.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Казённые бумаги?! Постой-ка… Неужели у этих смешных коротышек в колпаках есть покровители наверху?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_03_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Ещё какие. Слушайте внимательно: гномики воруют трусы жителей не ради шутки. Они делают это, чтобы помочь властям королевства протолкнуть новый закон — о полном запрете иностранных трусов.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_04_manya.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Запрет иностранных трусов?! Погоди… и как, по-ихнему, пропажа белья должна убедить народ в таком законе?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_05_hero.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Гениально тупо. Власти хотят объявить на всех площадях, что иностранные трусы небезопасны — якобы это заколдованные шпионы, которые сами бесследно исчезают, как только соберут достаточно секретной информации о владельце.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_06_manya.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Ай-яй-яй… Вот он, недостающий «Этап 2»! Этап 1 — украсть все лучшие заморские трусы. Этап 2 — устроить панику про трусы-шпионы и запретить импорт законом. Этап 3 — монополия на королевское бельё и великая новогодняя прибыль!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_07_detective_iris.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Если в этом замешаны власти королевства, то кто-то в самом Дубовом Щите точно в курсе… Мэр Олдрик!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_08_hero.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мэр сидит в Ратуше. Пойдём к нему втроём. Если начнёт юлить — я просто положу тесак ему на стол и громко мяукну.',
            audioUrl: '/assets/aistudio/manya_stage_two_reveal_line_09_manya_ce1b571b.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Отличный план, Маня! Только сначала дадим мне позадавать вопросы — а тесак прибережём на случай, если Олдрик вдруг забудет правду. Вперёд, в Ратушу!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/manya_stage_two_reveal_line_10_detective_iris.wav',
          },
        ],
        choices: [
          {
            id: 'head_to_mayor_aldrick',
            label: 'Отправиться втроём к Мэру Олдрику в Ратушу Дубового Щита',
            description: 'Айрис и Маня готовы прижать градоначальника вопросами о заговоре властей',
            successNextStageId: 'mayor_secret_admission',
            successNarrative:
              'Тайна «Этапа 2» раскрыта! Вся схема шита белыми нитками — пора навестить Мэра Олдрика в Ратуше Дубового Щита и выяснить, что ему известно.',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 2: Допрос Мэра Олдрика в Ратуше (отрицание → тайное признание → наводка на нору в роще)
      // ---------------------------------------------------------------------
      mayor_secret_admission: {
        id: 'mayor_secret_admission',
        title: 'Секретный разговор с Мэром Олдриком',
        narrative:
          'В Ратуше Дубового Щита Мэр Олдрик нервно перекладывает папки с гербовыми печатями. Завидев героя вместе с сыщицей Айрис и грозным котом-берсерком Маней, градоначальник мгновенно прячет под стол указ с красной сургучной печатью.',
        requiredNpcId: 'mayor_aldrick',
        participantNpcIds: ['mayor_aldrick', 'detective_iris', 'manya'],
        dialogue: [
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Добрый день, господин мэр. Мы тут расследуем пропажу белья по всему городу — и следы привели прямо к проекту закона о запрете иностранных трусов.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_01_hero.wav',
          },
          {
            npcId: 'mayor_aldrick',
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Ч-что?! Какие гномики?! Какие иностранные трусы?! Вы, герои, совсем перегрелись у камина в таверне! Я категорически всё отрицаю! Никакого заговора нет и быть не может!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_02_mayor_aldrick.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Интересно, мэр… А почему у вас из-под сукна торчит проект указа: «О признании заморского нижнего белья зачарованными лазутчиками»? Я узнаю почерк королевской канцелярии за три шага.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_03_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу. И ещё ты потеешь громче, чем Зарк в клетке. Не ври нам, градоначальник. У гномиков мой шерстяной пояс.',
            audioUrl: '/assets/aistudio/mayor_secret_admission_line_04_manya_ac502d32.wav',
          },
          {
            npcId: 'mayor_aldrick',
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Ох, закройте дверь! Тише, ради всех духов Элдории… Ладно, ладно, только строго по секрету! Да, всё действительно так и есть!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_05_mayor_aldrick.wav',
          },
          {
            npcId: 'mayor_aldrick',
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Королевские советники спустили этот безумный план сверху: нанять гильдию гномиков-трусокрадов, запугать горожан байкой про «трусы-шпионы» и запретить ввоз иностранного белья, чтобы втридорога продавать своё колючее казённое!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_06_mayor_aldrick.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Так вы в доле с ними, мэр?!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_07_hero.wav',
          },
          {
            npcId: 'mayor_aldrick',
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Да я сам в ужасе! Мне приказали не вмешиваться и молчать, иначе обрежут казну города. Но между нами… я совершенно не против, если вы сможете сорвать весь этот гнусный план!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_08_mayor_aldrick.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Вот это уже деловой разговор! Раз вы на нашей стороне, мэр — куда гномики свозят всё награбленное бельё?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_09_detective_iris.wav',
          },
          {
            npcId: 'mayor_aldrick',
            speaker: 'Мэр Олдрик',
            speakerRole: 'npc',
            text: 'Стражники доложили мне тайком: в самой глубине Шепчущей Рощи, за грибной прогалиной, есть скрытый проход между древних корней. Там у гномиков тайная нора-перевалка — туда они свозят мешки с добычей.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_10_mayor_aldrick.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Нора в глубине рощи. Отлично. Пойдём вытрясем из коротышек и правду, и мой пояс.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_11_manya.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Спасибо за наводку, мэр — мы сделаем вид, что этого разговора не было. Герой, Маня — выдвигаемся в Шепчущую Рощу, теперь мы знаем, где искать проход в глубину!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_03_stage_two_secret/mayor_secret_admission_line_12_detective_iris.wav',
          },
        ],
        choices: [
          {
            id: 'accept_mayor_secret_tip',
            label: 'Принять тайную наводку Мэра и открыть проход в Глубину рощи',
            description: 'Завершает Главу 1 Части 2 · Открывает новую зону «Глубина рощи» в Шепчущей Роще',
            successNextStageId: null,
            successNarrative:
              'Мэр Олдрик незаметно протягивает вам нарисованную углём схему тропы через корни. В Шепчущей Роще открылся новый проход — «Глубина рощи»!',
          },
          {
            id: 'promise_mayor_discretion',
            label: '«Мы сорвём этот закон, мэр. Только держите стражу в стороне!»',
            description: 'Завершает Главу 1 Части 2 · Открывает новую зону «Глубина рощи» в Шепчущей Роще',
            successNextStageId: null,
            successNarrative:
              'Олдрик облегчённо выдыхает и желает отряду удачи. С Айрис и Маней вы готовы прочесать новую тропу в глубине Шепчущей Рощи!',
          },
        ],
      },
    },
    rewards: {
      xp: 220,
      gold: 150,
      siteCoins: 7,
    },
  },

  // =========================================================================
  // ЧАСТЬ 2 · ГЛАВА II: НОРА В ГЛУБИНЕ РОЩИ (Новый проход → Лесная стычка → Пленный гномик)
  // =========================================================================
  {
    id: 'newyear_gnomes_04_grove_burrow',
    title: 'Новогоднее дело: Нора в глубине рощи',
    summary:
      'Пройдите по новому проходу в Глубину Шепчущей Рощи, дайте бой гномикам-трусокрадам на лесной арене и допросите пленного лазутчика вместе с Айрис и Маней.',
    npcId: 'gnome_scout_captive',
    locationId: 'whispering_grove',
    minLevel: 1,
    prerequisiteQuestId: 'newyear_gnomes_03_stage_two_secret',
    autoAcceptNextQuestId: 'newyear_gnomes_05_sewer_valmont',
    npcMovesOnAccept: [
      {
        npcId: 'gnome_scout_captive',
        locationId: 'whispering_grove',
        zoneId: 'gnome_grove_depths',
        greeting:
          'Эй, сюда посторонним нельзя! Это режимный склад Этапа 1… Ой, а почему у кота такой большой тесак?!',
      },
    ],
    npcMovesOnComplete: [
      {
        npcId: 'valmont',
        locationId: 'oakshield_sewers',
        zoneId: 'sewer_valmont_chamber',
        greeting:
          'Неужели вы действительно притащились в эту сырость ради чужих кальсон? Восхитительное упрямство — и совершенно напрасное!',
      },
      {
        npcId: 'gnome_scout_captive',
        locationId: 'oakshield_citadel',
        zoneId: 'garrison',
        greeting:
          'Я честно сдался и всё рассказал! Передайте коту с тесаком, чтобы не смотрел на меня так пристально!',
      },
    ],
    skirmishChallenge: {
      id: 'gnome_forest_burrow_skirmish',
      title: 'Стычка с гномиками в Глубине рощи',
      arenaId: 'forest_clearing',
      mode: 'world',
      waveEnemyIds: [
        ['garden_gnome_brawler', 'garden_gnome_brawler', 'garden_gnome_pitchfork'],
        ['garden_gnome_brawler', 'garden_gnome_pitchfork', 'garden_gnome_pitchfork', 'garden_gnome_brawler'],
        ['garden_gnome_pitchfork', 'royal_garden_gnome', 'garden_gnome_brawler', 'garden_gnome_pitchfork'],
      ],
      showTutorial: false,
      resetFatigueToZero: true,
      victoryNotice:
        'Гномики в Глубине рощи разбиты! Один из них — лазутчик Шмыг — попал к вам в плен. Поговорите с ним, чтобы вытянуть правду!',
    },
    introDialogue: [
      {
        npcId: 'detective_iris',
        speaker: 'Айрис',
        speakerRole: 'npc',
        text: 'Смотрите! Между корнями в глубине Шепчущей Рощи действительно светится красный фонарь — и вокруг куча мешков с украденным бельём!',
        audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/intro_line_01_detective_iris.wav',
      },
      {
        npcId: 'manya',
        speaker: 'Маня',
        speakerRole: 'npc',
        text: 'Мррр. Чую запах красных колпаков. И моего пояса. Идём в Глубину рощи.',
        audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/intro_line_02_manya.wav',
      },
    ],
    initialStageId: 'grove_gnome_ambush',
    stages: {
      // ---------------------------------------------------------------------
      // СЦЕНА 1: Встреча с гномиками в Глубине рощи → Лесная стычка
      // ---------------------------------------------------------------------
      grove_gnome_ambush: {
        id: 'grove_gnome_ambush',
        title: 'Засада у тайной норы в роще',
        narrative:
          'Вы пробираетесь по новому проходу в Глубину рощи. У круглой деревянной двери под корнями векового дуба суетятся несколько гномиков в красных колпачках, перегружая пухлые мешки на маленькие деревянные санки.',
        requiredLocationId: 'whispering_grove',
        requiredNpcId: 'gnome_scout_captive',
        participantNpcIds: ['gnome_scout_captive', 'detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'gnome_scout_captive',
            speaker: 'Гномик Шмыг',
            speakerRole: 'villain',
            text: 'Тревога! Тревога, братцы! Посторонние пронюхали про тайную нору! Быстро прячьте шёлковые панталоны!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_ambush_line_01_gnome_scout_captive.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Попались, трусокрады! Мы знаем про ваш сговор с властями и про нелепый закон о «трусах-шпионах». Возвращайте добро горожан!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_ambush_line_02_hero.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Вокруг целая россыпь улик — бирки из Дубового Щита, мешки с ярмарки Зарка и санки для ночных рейдов. Вам не отвертеться, коротышки!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_ambush_line_03_detective_iris.wav',
          },
          {
            npcId: 'gnome_scout_captive',
            speaker: 'Гномик Шмыг',
            speakerRole: 'villain',
            text: 'Ха! Слишком поздно умничать, сыщица! Парни, хватайте вилы и садовые лопаты — не дадим им сунуть нос в наши дела! Этап 2 священен!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_ambush_line_04_gnome_scout_captive.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу. Только одного оставьте целым — я хочу спросить, кто из них утащил мой зимний пояс. К бою!',
            audioUrl: '/assets/aistudio/grove_gnome_ambush_line_05_manya_a734c07d.wav',
          },
        ],
        choices: [
          {
            id: 'start_forest_gnome_skirmish',
            label: 'Вступить в стычку с гномиками на лесной арене (3 раунда)',
            description: 'Боевая стычка в лесу: отряд гномиков-трусокрадов и их командир',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'grove_gnome_interrogation',
            successNarrative:
              'Гномики с воинственным писком высыпают из-за корней и санок! Отряд Героя, Айрис и Мани принимает бой на лесной поляне!',
          },
          {
            id: 'start_forest_gnome_skirmish_manya',
            label: '«Айрис, бери фланг! Маня, оставляем одного для допроса!»',
            description: 'Боевая стычка в лесу с тактической командой отряду (3 раунда)',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'grove_gnome_interrogation',
            successNarrative:
              'Айрис стремительно заходит сбоку, Маня взмахивает тесаком, и лесная поляна содрогается от схватки с гномиками-трусокрадами!',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 2: Допрос пленного гномика → раскрытие провокации в Канализации
      // ---------------------------------------------------------------------
      grove_gnome_interrogation: {
        id: 'grove_gnome_interrogation',
        title: 'Допрос пленного гномика',
        narrative:
          'Стычка на лесной поляне окончена: гномики разбегаются по кустам, роняя колпаки. Маня одним точным движением перехватывает за шиворот самого говорливого — лазутчика Шмыга — и сажает его на пенёк перед отрядом.',
        requiredLocationId: 'whispering_grove',
        requiredNpcId: 'gnome_scout_captive',
        requiredSkirmishComplete: true,
        participantNpcIds: ['gnome_scout_captive', 'detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'gnome_scout_captive',
            speaker: 'Гномик Шмыг',
            speakerRole: 'villain',
            text: 'Ай-ай-ай! Не тряси меня, огромный пушистый монстр! У меня бубенчик отвалится! Сдаюсь, я пленник!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_01_gnome_scout_captive.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Сиди смирно, коротышка. Говори быстро и честно, иначе использую твой колпак как когтеточку.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_02_manya.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Давай без лишних сказок, Шмыг. Мы разгромили вашу лесную нору и перехватили добычу. Ваша афера с законом провалилась!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_03_detective_iris.wav',
          },
          {
            npcId: 'gnome_scout_captive',
            speaker: 'Гномик Шмыг',
            speakerRole: 'villain',
            text: 'Хи-хи… ой, то есть — зря радуетесь! Наш план уже не остановить! Лесная нора — это всего лишь склад!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_04_gnome_scout_captive.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Что значит «не остановить»?! Что ещё задумали ваши гномики?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_05_hero.wav',
          },
          {
            npcId: 'gnome_scout_captive',
            speaker: 'Гномик Шмыг',
            speakerRole: 'villain',
            text: 'Главный отряд уже готовит масштабную провокацию прямо в городе! Они собираются выпустить на улицы сотни фальшивых «летающих иностранных трусов-шпионов» с дымовыми шашками, чтобы народ в панике сам потребовал принять закон!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_06_gnome_scout_captive.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Масштабная провокация прямо в Дубовом Щите?! Если они запустят этот цирк на площади, в городе начнётся настоящий переполох! Где они прячутся?!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_07_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Считаю до трёх, Шмыг. Раз…',
            audioUrl: '/assets/aistudio/grove_gnome_interrogation_line_08_manya_2615c793.wav',
          },
          {
            npcId: 'gnome_scout_captive',
            speaker: 'Гномик Шмыг',
            speakerRole: 'villain',
            text: 'В КАНАЛИЗАЦИИ! Не надо «два»! Они прячутся прямо в канализации под Крепостью Дубовый Щит! Вход — за старой решёткой у западной стены крепости! Клянусь бородой, это вся правда!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_09_gnome_scout_captive.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Отлично. Свяжем пленника и передадим страже Олдрика, а сами немедленно возвращаемся в Крепость Дубовый Щит!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_10_hero.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Нельзя терять ни минуты! В Дубовом Щите теперь откроется спуск в Канализацию — спустимся туда и остановим провокацию до того, как гномики дадут сигнал!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_11_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Канализация. Сыро, воняет, шерсть намокнет… Но раз там эти трусокрады — я иду первым.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_04_grove_burrow/grove_gnome_interrogation_line_12_manya.wav',
          },
        ],
        choices: [
          {
            id: 'finish_grove_unlock_sewers',
            label: 'Вернуться в Крепость Дубовый Щит и открыть спуск в Канализацию',
            description: 'Завершает Главу 2 Части 2 · Открывает новую локацию «Канализация Дубового Щита»',
            successNextStageId: null,
            successNarrative:
              'Пленный гномик выложил всё до последней детали! В Крепости Дубовый Щит открылся переход в новую локацию — «Канализация Дубового Щита». Пора сорвать городскую провокацию!',
          },
        ],
      },
    },
    rewards: {
      xp: 310,
      gold: 220,
      siteCoins: 10,
      rpgItemIds: ['nightglass_daggers'],
    },
  },

  // =========================================================================
  // ЧАСТЬ 2 · ГЛАВА III: ПРОВОКАЦИЯ В КАНАЛИЗАЦИИ (Канализация → Вальмонт → Стычка → Пощада)
  // =========================================================================
  {
    id: 'newyear_gnomes_05_sewer_valmont',
    title: 'Новогоднее дело: Провокация в канализации',
    summary:
      'Спуститесь из Крепости Дубовый Щит в новую локацию «Канализация», встретьтесь с гномиками и Вальмонтом, победите в подземной стычке и узнайте путь к главному гномиков.',
    npcId: 'valmont',
    locationId: 'oakshield_sewers',
    minLevel: 1,
    prerequisiteQuestId: 'newyear_gnomes_04_grove_burrow',
    npcMovesOnAccept: [
      {
        npcId: 'valmont',
        locationId: 'oakshield_sewers',
        zoneId: 'sewer_valmont_chamber',
        greeting:
          'Ах, какие настойчивые гости в моих подземных апартаментах! Гномики, приготовьтесь — сейчас будет представление.',
      },
    ],
    npcMovesOnComplete: [
      {
        npcId: 'valmont',
        locationId: null,
      },
    ],
    skirmishChallenge: {
      id: 'sewer_valmont_gnomes_skirmish',
      title: 'Стычка с гномиками в Канализации',
      arenaId: 'medieval_sewers',
      mode: 'world',
      waveEnemyIds: [
        ['garden_gnome_brawler', 'garden_gnome_pitchfork', 'garden_gnome_pitchfork', 'garden_gnome_brawler'],
        ['garden_gnome_pitchfork', 'royal_garden_gnome', 'garden_gnome_brawler', 'garden_gnome_pitchfork'],
        ['royal_garden_gnome', 'garden_gnome_pitchfork', 'royal_garden_gnome', 'garden_gnome_brawler'],
      ],
      showTutorial: false,
      resetFatigueToZero: true,
      victoryNotice:
        'Гномики Вальмонта в Канализации разгромлены! Поговорите с перепуганным Вальмонтом, чтобы выслушать его мольбу о пощаде.',
    },
    introDialogue: [
      {
        npcId: 'detective_iris',
        speaker: 'Айрис',
        speakerRole: 'npc',
        text: 'Решётка у стены Дубового Щита открыта! Спускаемся в Канализацию — судя по шуму внизу, гномики уже на финишной прямой!',
        audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/intro_line_01_detective_iris.wav',
      },
      {
        npcId: 'manya',
        speaker: 'Маня',
        speakerRole: 'npc',
        text: 'Чувствую знакомый одеколон среди этой сырости… Слишком дорогой для обычных гномиков. Будьте начеку.',
        audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/intro_line_02_manya.wav',
      },
    ],
    initialStageId: 'sewer_valmont_confrontation',
    stages: {
      // ---------------------------------------------------------------------
      // СЦЕНА 1: Встреча с гномиками и Вальмонтом → попытка убедить → стычка в Канализации
      // ---------------------------------------------------------------------
      sewer_valmont_confrontation: {
        id: 'sewer_valmont_confrontation',
        title: 'Встреча с Вальмонтом и гномиками',
        narrative:
          'В тайной зале канализации под ратушей кипит работа: десятки гномиков-трусокрадов набивают мешки зачарованными фейерверками и поддельными «трусами-шпионами». А за столом с картами, брезгливо приподняв полы бархатного плаща над лужами, всем командует сам лорд Вальмонт.',
        requiredLocationId: 'oakshield_sewers',
        requiredNpcId: 'valmont',
        participantNpcIds: ['valmont', 'detective_iris', 'manya'],
        dialogue: [
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Вальмонт?! Так это ты курируешь операцию гномиков-трусокрадов в канализации?!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_01_hero.wav',
          },
          {
            npcId: 'valmont',
            speaker: 'Вальмонт',
            speakerRole: 'villain',
            text: 'Браво, какая наблюдательность! Когда дела с древними печатями требуют бюджета, приходится брать прибыльные государственные подряды. А уж «запрет иностранных трусов» — чистейшее золото!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_02_valmont.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Вальмонт, одумайся! Эта провокация в центре Дубового Щита ударит по обычным жителям, а королевские чиновники всё равно сделают крайним тебя, когда скандал вскроется. Помоги нам остановить гномиков прямо сейчас!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_03_detective_iris.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Айрис права. Ещё не поздно свернуть этот цирк без драки — отдай приказ гномикам отступить и сдай заказчиков!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_04_hero.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу. Советую согласиться, лорд. Тесак в тесной канализации особенно убедителен.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_05_manya.wav',
          },
          {
            npcId: 'valmont',
            speaker: 'Вальмонт',
            speakerRole: 'villain',
            text: 'Ха-ха-ха! Остановить?! Вы правда думаете, что я — или кто-либо другой — способен остановить этот механизм? Всё уже запущено, шестерёнки крутятся, и никто этого не остановит!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_06_valmont.wav',
          },
          {
            npcId: 'valmont',
            speaker: 'Вальмонт',
            speakerRole: 'villain',
            text: 'Пачкать свой бархат о вас я, разумеется, не стану. Гвардия в красных колпаках — в атаку! А я полюбуюсь и покомандую со стороны!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_07_valmont.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Вот же хитрый пижон — спрятался за спинами гномиков! Но ничего, если разобьём его отряд, бежать ему будет некуда!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_08_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Гномики впереди, Вальмонт командует из-за колонны… Отлично. Сначала сметём коротышек, потом поговорим с лордом по душам!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_confrontation_line_09_manya.wav',
          },
        ],
        choices: [
          {
            id: 'start_sewer_gnome_skirmish',
            label: 'Вступить в стычку с гномиками в Канализации (3 раунда)',
            description: 'Боевая стычка в канализации · Вальмонт командует волнами гномиков со стороны',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'sewer_valmont_mercy',
            successNarrative:
              'Вальмонт взмахивает тростью из-за каменной колонны, и из боковых тоннелей канализации на отряд устремляются ударные отряды гномиков-трусокрадов!',
          },
          {
            id: 'start_sewer_gnome_skirmish_defiant',
            label: '«Никто не остановит? Сейчас проверим! За Дубовый Щит — вперёд!»',
            description: 'Боевая стычка в канализации с боевым настроем отряда (3 раунда)',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'sewer_valmont_mercy',
            successNarrative:
              'Айрис перехватывает кинжалы, Маня издаёт грозный боевой рык, и своды канализации сотрясает решающая схватка с гномиками!',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 2: После битвы — Вальмонт просит пощады и обещает показать путь к главному гномиков
      // ---------------------------------------------------------------------
      sewer_valmont_mercy: {
        id: 'sewer_valmont_mercy',
        title: 'Пощада Вальмонта и след главного гномиков',
        narrative:
          'Последний королевский гномик с грохотом валится прямо в кучу конфискованных кальсон. Вальмонт роняет свою изящную трость, пятясь к решётке, пока Герой, Айрис и Маня берут его в плотное кольцо.',
        requiredLocationId: 'oakshield_sewers',
        requiredNpcId: 'valmont',
        requiredSkirmishComplete: true,
        participantNpcIds: ['valmont', 'detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'valmont',
            speaker: 'Вальмонт',
            speakerRole: 'villain',
            text: 'Стойте! Стойте, не подходите! Пощадите меня, умоляю! Этот бархатный камзол стоит как половина Дубового Щита, а мои нервы и вовсе бесценны!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_01_valmont.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Куда делась твоя речь про «никто не остановит», лорд? У меня как раз лапы чешутся.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_02_manya.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Погоди, Маня — не торопись. Посмотрите на стол: мешки для провокации мы обезвредили, но приказ отдал кто-то гораздо выше самого Вальмонта. Кто управляет всей гильдией трусокрадов?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_03_detective_iris.wav',
          },
          {
            npcId: 'valmont',
            speaker: 'Вальмонт',
            speakerRole: 'villain',
            text: 'Я всё расскажу! Только пощадите и не отдавайте меня этому коту! Я был всего лишь посредником — настоящей операцией и «Этапом 2» заправляет сам Главный Гномиков!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_04_valmont.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Главный гномиков? И где же прячется этот гений бельевого заговора?',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_05_hero.wav',
          },
          {
            npcId: 'valmont',
            speaker: 'Вальмонт',
            speakerRole: 'villain',
            text: 'Если вы меня отпустите — клянусь всеми печатями и своим гардеробом, я лично покажу вам тайный путь прямо к Главному Гномиков! Без моего ключа туда не пройдёт ни одна живая душа!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_06_valmont.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Хм… Он напуган до дрожи и явно не врёт. Если пощадим Вальмонта под нашим присмотром, он выведет нас прямо на верхушку заговора и поможет окончательно прикрыть «Этап 2»!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_07_detective_iris.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мррр. Ладно, живи пока, бархатный. Но если попробуешь сбежать или обмануть нас — я найду тебя по запаху этого одеколона на краю Элдории.',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_08_manya.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Договорились, Вальмонт. Городская провокация сорвана, а ты покажешь нам дорогу к Главному Гномиков. Впереди — решающая глава этого дела!',
            audioUrl: '/assets/audio/quests/newyear_gnomes_05_sewer_valmont/sewer_valmont_mercy_line_09_hero.wav',
          },
        ],
        choices: [
          {
            id: 'spare_valmont_finish_part2',
            label: 'Пощадить Вальмонта в обмен на путь к Главному Гномиков (Финал Части 2)',
            description: 'Завершает 2-ю часть новогоднего сюжета · Щедрая награда за срыв провокации',
            successNextStageId: null,
            successNarrative:
              'Вальмонт дрожащей рукой передаёт вам знак тайного прохода и клянётся провести отряд к самому Главному Гномиков. Провокация в Дубовом Щите сорвана — 2-я часть новогоднего приключения завершена! Продолжение следует…',
          },
          {
            id: 'warn_valmont_finish_part2',
            label: '«Запомни слова Мани, Вальмонт. Веди нас к Главному Гномиков!» (Финал Части 2)',
            description: 'Завершает 2-ю часть новогоднего сюжета · Щедрая награда за срыв провокации',
            successNextStageId: null,
            successNarrative:
              'Под суровым взглядом Мани и прицельным вниманием Айрис Вальмонт соглашается на все условия. Канализация очищена от заговорщиков, а впереди отряд ждёт финальная встреча с Главнокомандующим трусокрадов — продолжение следует!',
          },
        ],
      },
    },
    rewards: {
      xp: 420,
      gold: 320,
      siteCoins: 14,
      rpgItemIds: ['sewer_phantom_blades'],
    },
    autoAcceptNextQuestId: 'newyear_gnomes_06_spooky_castle',
  },

  // =========================================================================
  // ГЛАВА 6 (ФИНАЛЬНАЯ, ЧАСТЬ 1): ЗАПЕРТАЯ ДВЕРЬ, ЖУТКИЙ ЗАМОК И ЗНАКОМЫЙ ЗАЛ
  // =========================================================================
  {
    id: 'newyear_gnomes_06_spooky_castle',
    title: 'Новогоднее дело VI: Дверь в никуда и Знакомый зал',
    summary:
      'С ключом Вальмонта пройдите через Коллекторный узел в дальний сегмент канализации, отоприте зачарованную дверь наверх, осмотрите жуткий замок и войдите в соседнюю комнату.',
    npcId: 'detective_iris',
    locationId: 'oakshield_sewers',
    minLevel: 1,
    prerequisiteQuestId: 'newyear_gnomes_05_sewer_valmont',
    skirmishChallenge: {
      id: 'mirrored_den_gnomes_skirmish',
      title: 'Первая стычка в Зале очага',
      arenaId: 'mirrored_den_hall',
      mode: 'world',
      waveEnemyIds: [
        ['garden_gnome_brawler', 'garden_gnome_pitchfork', 'garden_gnome_brawler'],
        ['garden_gnome_pitchfork', 'royal_garden_gnome', 'garden_gnome_brawler', 'garden_gnome_pitchfork'],
        ['royal_garden_gnome', 'garden_gnome_brawler', 'royal_garden_gnome', 'garden_gnome_pitchfork'],
      ],
      showTutorial: false,
      resetFatigueToZero: true,
      victoryNotice:
        'Отряд гномиков в зале разбит! Aman всё ещё стоит у очага — поговорите с ним, пока он не скрылся.',
    },
    introDialogue: [
      {
        npcId: 'detective_iris',
        speaker: 'Айрис',
        speakerRole: 'npc',
        text: 'Ключ Вальмонта у нас в руках! Проходим через Коллекторный узел в дальний тоннель канализации — там должна быть запертая дверь и лестница наверх.',
      },
    ],
    initialStageId: 'sewer_locked_door_stage',
    stages: {
      // ---------------------------------------------------------------------
      // СЦЕНА 1: Дальний сегмент канализации — запертая дверь и мини-игра с ключом
      // ---------------------------------------------------------------------
      sewer_locked_door_stage: {
        id: 'sewer_locked_door_stage',
        title: 'Запертая дверь и лестница наверх',
        narrative:
          'В глубине канализации путь преграждает массивная дубовая дверь с коваными петлями. За решётчатой аркой рядом уходит вверх каменная винтовая лестница, а латунная замочная скважина странно подрагивает в свете факелов.',
        requiredLocationId: 'oakshield_sewers',
        participantNpcIds: ['detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Вот она — тайная дверь, о которой говорил Вальмонт! А вон и лестница наверх… Постой, почему замочная скважина шевелится?!',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу. Гномики и на замок пакость повесили. Ну давай, доставай ключ Вальмонта — посмотрим, кто быстрее: твоя рука или бегущая дырка в двери.',
          },
        ],
        choices: [
          {
            id: 'unlock_sewer_door_success',
            label: 'Отпереть дверь ключом Вальмонта (мини-игра)',
            description: 'Попадите ключом в постоянно перемещающуюся замочную скважину',
            successNextStageId: 'spooky_castle_foyer_dialogue',
            successNarrative:
              'Все три засова с громким щелчком отпираются! Тяжёлая дверь медленно распахивается, и отряд поднимается по винтовой лестнице в неизвестный замок.',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 2: Жуткий замок — короткий диалог отряда + шум из соседней комнаты
      // ---------------------------------------------------------------------
      spooky_castle_foyer_dialogue: {
        id: 'spooky_castle_foyer_dialogue',
        title: 'Жуткий замок, которого нет на карте',
        narrative:
          'Винтовая лестница выводит отряд в мрачную готическую прихожую с высокими сводами, паутиной и оборванными багровыми гобеленами. Холодный сквозняк шевелит пламя свечей, а справа сквозь приоткрытую двойную дверь пробивается тёплый отблеск огня.',
        requiredLocationId: 'oakshield_sewers',
        participantNpcIds: ['detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Подождите… что это за место? Я знаю каждую крышу, подвал и башню Дубового Щита — но этого жуткого замка нет в городе! Его вообще нет ни на одной карте!',
            audioUrl: '/assets/aistudio/spooky_castle_foyer_dialogue_line_01_detective_iris_7426d143.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Мы точно поднялись прямо из-под ратуши… Неужели у нас под носом спрятана целая нелегальная новостройка с паутиной?',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Уши дыбом, командир. Пахнет старым камнем, камином и чем-то смутно знакомым… будто я уже здесь когда-то спал на коврике.',
            audioUrl: '/assets/aistudio/spooky_castle_foyer_dialogue_line_03_manya_f2f747d7.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Тс-с-с! Слышите?! В соседней комнате за той приоткрытой дверью кто-то ходит! Мелкие шаги, возня и приглушённый смешок…',
            audioUrl: '/assets/aistudio/spooky_castle_foyer_dialogue_line_04_detective_iris_0bc98a5a.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Оружие наготове. Заглянем в соседнюю комнату и узнаем, кто тут хозяин.',
          },
        ],
        choices: [
          {
            id: 'head_to_adjacent_room',
            label: 'Прислушаться и направиться к двери в соседнюю комнату',
            description: 'Завершить осмотр прихожей и открыть вход в соседнюю комнату',
            successNextStageId: 'mirrored_den_aman_reveal',
            successNarrative:
              'Шум за приоткрытой дверью усиливается. Отряд осторожно подходит к порогу соседней комнаты…',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 3: Странно знакомый зал — герои удивлены появлению Aman + первая стычка с гномиками
      // ---------------------------------------------------------------------
      mirrored_den_aman_reveal: {
        id: 'mirrored_den_aman_reveal',
        title: 'Странно знакомый зал · Встреча с Aman',
        narrative:
          'Отряд переступает порог и замирает: уютный каменный камин, свечи, картины на стенах… Всё здесь до мурашек знакомо, но мысль никак не складывается в единую картину. А прямо у очага стоит сам Aman.',
        requiredLocationId: 'oakshield_sewers',
        participantNpcIds: ['aman', 'detective_iris', 'manya'],
        dialogue: [
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Постойте… у меня дикое дежавю. Этот камин, стены, даже картины… Что-то до боли знакомое, но хоть убей — не могу понять, откуда я это знаю!',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Мне тоже кажется, что мы тут уже бывали, только как во сне… Стоп! А это ещё кто у камина?! AMAN?!',
            audioUrl: '/assets/aistudio/mirrored_den_aman_reveal_line_02_detective_iris_5290d726.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу?! Трактирщик?! Ты как сюда раньше нас телепортировался, ещё и без подноса с элем?!',
            audioUrl: '/assets/aistudio/mirrored_den_aman_reveal_line_03_manya_911a569d.wav',
          },
          {
            npcId: 'aman',
            speaker: 'Aman',
            speakerRole: 'villain',
            text: 'Приветствую, друзья. Честно говоря, я очень надеялся, что вы всё-таки окажетесь здесь и попробуете меня остановить. Иначе весь этот новогодний детектив вышел бы скучноватым.',
            audioUrl: '/assets/aistudio/mirrored_den_aman_reveal_line_04_aman_37a9f8b1.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'То есть ты сам нас сюда привёл?! И весь этот цирк с похищением белья и гномиками — твоих рук дело?!',
          },
          {
            npcId: 'aman',
            speaker: 'Aman',
            speakerRole: 'villain',
            text: 'О, я ценю живой ум! Но сначала разомнитесь с моими маленькими помощниками — я постою в стороне и оценю вашу форму.',
            audioUrl: '/assets/aistudio/mirrored_den_aman_reveal_line_06_aman_4bab4d48.wav',
          },
        ],
        choices: [
          {
            id: 'start_mirrored_den_gnome_skirmish',
            label: 'Вступить в первую стычку с гномиками (3 раунда)',
            description: 'Боевая стычка в Зале очага · Сам Aman в бою не участвует',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'before_boss_cliffhanger',
            successNarrative:
              'Aman спокойно скрещивает руки у камина, а со всех сторон зала на отряд бросаются вооружённые гномики-трусокрады!',
          },
          {
            id: 'start_mirrored_den_gnome_skirmish_defiant',
            label: '«Разберёмся с твоими гномиками, Aman — а потом поговорим серьёзно!»',
            description: 'Боевая стычка в Зале очага · Сам Aman в бою не участвует',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'before_boss_cliffhanger',
            successNarrative:
              'Маня взмахивает тесаком, Айрис уходит в тень, и в странно знакомом зале вспыхивает ожесточённая стычка с гномиками!',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 4: После битвы с гномиками — Aman исчезает в тайном проходе
      // ---------------------------------------------------------------------
      before_boss_cliffhanger: {
        id: 'before_boss_cliffhanger',
        title: 'Тайный проход за камином',
        narrative:
          'Последний гномик-гвардеец вылетает за порог и затихает. Aman одобрительно хлопает в ладоши, а в каменной стене справа с тихим скрежетом открывается скрытый звёздный проход.',
        requiredLocationId: 'oakshield_sewers',
        requiredSkirmishComplete: true,
        participantNpcIds: ['aman', 'detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Фух… С коротышками покончено. Ну что, бармен, теперь твоя очередь получать чаевые тесаком!',
            audioUrl: '/assets/aistudio/before_boss_cliffhanger_line_01_manya_d3b5c52f.wav',
          },
          {
            npcId: 'aman',
            speaker: 'Aman',
            speakerRole: 'villain',
            text: 'Отличная разминка! Право слово, вы даже превзошли ожидания. Догоняйте — вверху вид гораздо интереснее, чем у этого камина.',
            audioUrl: '/assets/aistudio/before_boss_cliffhanger_line_02_aman_61a6d325.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Эй! Стой! Смотрите — он шагнул прямо в тайный проход в стене и исчез! Вот же театрал!',
            audioUrl: '/assets/aistudio/before_boss_cliffhanger_line_03_detective_iris_e1761c64.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Не дадим ему уйти! Все за ним — в тайный проход!',
          },
        ],
        choices: [
          {
            id: 'chase_aman_into_secret_passage',
            label: 'Броситься за Aman в тайный проход!',
            description: 'Открывает путь в Большую обсерваторию и начинает финальную главу',
            successNextStageId: null,
            successNarrative:
              'Отряд устремляется следом за Aman в открывшийся тайный проход за камином!',
          },
        ],
      },
    },
    rewards: {
      xp: 480,
      gold: 360,
      siteCoins: 14,
    },
    autoAcceptNextQuestId: 'newyear_gnomes_07_observatory_finale',
  },

  // =========================================================================
  // ГЛАВА 7 (ГРАНД-ФИНАЛ): БОЛЬШАЯ ОБСЕРВАТОРИЯ, ТРЕТЬЯ ЛИЧНОСТЬ И ПРОБУЖДЕНИЕ
  // =========================================================================
  {
    id: 'newyear_gnomes_07_observatory_finale',
    title: 'Новогоднее дело VII: Большая обсерватория и Пробуждение',
    summary:
      'Пройдите за Aman через тайный проход в Большую обсерваторию, узнайте, что он задумал у гигантского глобуса планеты, и сразитесь в решающей схватке.',
    npcId: 'aman',
    locationId: 'oakshield_sewers',
    minLevel: 1,
    prerequisiteQuestId: 'newyear_gnomes_06_spooky_castle',
    skirmishChallenge: {
      id: 'observatory_aman_boss_skirmish',
      title: 'Финальная битва: Третья личность',
      arenaId: 'observatory_boss_hall',
      mode: 'world',
      waveEnemyIds: [['observatory_gnome_brawler', 'aman_third_personality_boss', 'observatory_gnome_brawler']],
      showTutorial: false,
      resetFatigueToZero: true,
      victoryNotice:
        'Третья личность повержена в Большой обсерватории! Подойдите к ней, чтобы услышать развязку.',
      customBgmTrack: {
        id: 'stellar_finale',
        title: 'Stellar Finale',
        vibe: 'Symphonic Rock Opera',
        url: '/assets/aistudio/Stellar_Finale_7b030859.mp3',
      },
    },
    introDialogue: [
      {
        npcId: 'detective_iris',
        speaker: 'Айрис',
        speakerRole: 'npc',
        text: 'Тайный проход ведёт наверх, прямо под купол этого странного замка! Пошли за Aman!',
      },
    ],
    initialStageId: 'observatory_15_minutes_ago',
    stages: {
      // ---------------------------------------------------------------------
      // СЦЕНА 1: Большая обсерватория с глобусом планеты — «Всё сделал 15 минут назад»
      // ---------------------------------------------------------------------
      observatory_15_minutes_ago: {
        id: 'observatory_15_minutes_ago',
        title: 'Большая обсерватория · 15 минут назад',
        narrative:
          'Тайный проход выводит отряд в исполинскую Большую обсерваторию. В самом центре под звёздным куполом парит огромный светящийся глобус планеты в золотых кольцах, а перед ним спокойно стоит Aman.',
        requiredLocationId: 'oakshield_sewers',
        participantNpcIds: ['aman', 'detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Ничего себе масштабы… Целая обсерватория с гигантским глобусом планеты?! Aman, немедленно отмени свой план! Мы знаем про все твои махинации!',
            audioUrl: '/assets/aistudio/observatory_15_minutes_ago_line_01_detective_iris_c85c4334.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу! Ещё шаг к этому блестящему шарику — и я сделаю из него клубок для когтей!',
            audioUrl: '/assets/aistudio/observatory_15_minutes_ago_line_02_manya_43eeea0e.wav',
          },
          {
            npcId: 'aman',
            speaker: 'Aman',
            speakerRole: 'villain',
            text: 'Отменить? Ха-ха… вы правда думали, что я стану злодейски объяснять свой план, если бы у вас оставался хоть малейший шанс что-то исправить?',
            audioUrl: '/assets/aistudio/observatory_15_minutes_ago_line_03_aman_2a2442b5.wav',
          },
          {
            npcId: 'aman',
            speaker: 'Aman',
            speakerRole: 'villain',
            text: 'Вам уже ничего не исправить. Aman всё сделал пятнадцать минут назад. Пока вы целились ключом в бегущую скважину.',
            audioUrl: '/assets/aistudio/observatory_15_minutes_ago_line_04_aman_d970da20.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Пятнадцать минут назад?! Постой… почему ты вообще говоришь о себе в третьем лице?!',
          },
        ],
        choices: [
          {
            id: 'trigger_observatory_flyby',
            label: 'Окинуть взглядом обсерваторию и потребовать ответа',
            description: 'Сделать шаг к сияющему глобусу и взглянуть прямо в глаза Aman',
            successNextStageId: 'observatory_third_personality_reveal',
            successNarrative:
              'Свет огромного глобуса вспыхивает ярче, и пространство вокруг Aman замирает в напряжённом молчании…',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 2: «Третья личность» — модель начинает светиться → Босс-файт 1 раунд (Aman 15 ур.)
      // ---------------------------------------------------------------------
      observatory_third_personality_reveal: {
        id: 'observatory_third_personality_reveal',
        title: 'Нечто большее · Третья личность',
        narrative:
          'Звёздный свет сгущается вокруг силуэта у глобуса. Воздух звенит от магического напряжения, а фигура Aman начинает ярко светиться золотисто-фиолетовым сиянием.',
        requiredLocationId: 'oakshield_sewers',
        participantNpcIds: ['aman', 'detective_iris', 'manya'],
        dialogue: [
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Aman, хватит загадок! Что всё это значит? Что ты сделал пятнадцать минут назад?!',
          },
          {
            npcId: 'aman',
            speaker: 'Третья личность',
            speakerRole: 'villain',
            text: 'Не Aman… Нечто большее. Некто больший.',
            audioUrl: '/assets/aistudio/observatory_third_personality_reveal_line_02_third_personality_b604134d.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Ой-ой… У него даже титр над головой поменялся, и он начал светиться, как новогодняя ёлка! Это точно плохой знак!',
            audioUrl: '/assets/aistudio/observatory_third_personality_reveal_line_03_detective_iris_8d43fa45.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу! Лампочка-переросток, ты там не перегрейся! Кто ты вообще такой?!',
            audioUrl: '/assets/aistudio/observatory_third_personality_reveal_line_04_manya_4f244933.wav',
          },
          {
            npcId: 'aman',
            speaker: 'Третья личность',
            speakerRole: 'villain',
            text: 'Зовите меня Третьей личностью. Пожалуй, я немного позабавлюсь с вами напоследок… И поверьте моему доброму совету: лучше вам никогда не встречаться со Второй.',
            audioUrl: '/assets/aistudio/observatory_third_personality_reveal_line_05_third_personality_46ff0f50.wav',
          },
        ],
        choices: [
          {
            id: 'start_aman_boss_skirmish',
            label: 'Вступить в финальную стычку с Третьей личностью (Босс 15 ур.)',
            description: 'Финальный бой · 1 раунд · Третья личность (15 ур.) и 2 гнома с лопатой (4 ур.)',
            triggersSkirmishOnSuccess: true,
            successNextStageId: 'observatory_second_personality_whiteout',
            successNarrative:
              'Светящаяся Третья личность поднимает руку, и пол Большой обсерватории вспыхивает золотыми рунами — начинается финальная битва!',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 3: После победы — титр меняется на «Вторая личность» → Тряска и 10-сек белый экран
      // ---------------------------------------------------------------------
      observatory_second_personality_whiteout: {
        id: 'observatory_second_personality_whiteout',
        title: 'Слово Второй личности',
        narrative:
          'Ослепительное сияние Третьей личности на мгновение меркнет. Кажется, победа в руках отряда… но улыбка на лице противника вдруг становится пугающе холодной.',
        requiredLocationId: 'oakshield_sewers',
        requiredSkirmishComplete: true,
        participantNpcIds: ['aman', 'detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Вот так-то! Потушили гирлянду! Ну что, «некто больший», кто теперь главный в обсерватории?!',
            audioUrl: '/assets/aistudio/observatory_second_personality_whiteout_line_01_manya_721f24d8.wav',
          },
          {
            npcId: 'aman',
            speaker: 'Третья личность',
            speakerRole: 'villain',
            text: 'Ха… Неплохо, очень неплохо! Я действительно славно позабавился. А теперь… отойду в сторонку. Я ведь предупреждал.',
            audioUrl: '/assets/aistudio/observatory_second_personality_whiteout_line_02_third_personality_a478e4f4.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Подождите… почему стало так тихо и ярко?! Отойдите от глобуса!',
            audioUrl: '/assets/aistudio/observatory_second_personality_whiteout_line_03_detective_iris_9a269bb1.wav',
          },
          {
            npcId: 'aman',
            speaker: 'Вторая личность',
            speakerRole: 'villain',
            text: 'Зря вы не послушали Вторую.',
            audioUrl: '/assets/aistudio/observatory_second_personality_whiteout_line_04_second_personality_ab1e2ce3.wav',
          },
        ],
        choices: [
          {
            id: 'trigger_whiteout_awakening',
            label: 'Закрыть глаза от ослепительной вспышки…',
            description: 'Пространство сотрясается и тонет в ослепительном белом свете',
            successNextStageId: 'tavern_hangover_epilogue',
            teleportHeroLocationIdOnSuccess: 'oakshield_citadel',
            successNarrative:
              'Обсерватория начинает неистово дрожать, и всё вокруг поглощает ослепительный белый свет…',
          },
        ],
      },

      // ---------------------------------------------------------------------
      // СЦЕНА 4: Пробуждение в таверне Aman — юморной эпилог с Aman, Айрис и Маней
      // ---------------------------------------------------------------------
      tavern_hangover_epilogue: {
        id: 'tavern_hangover_epilogue',
        title: 'Пробуждение в таверне «Золотой Кубок»',
        narrative:
          'Белая пелена медленно рассеивается. Вместо холодной обсерватории вокруг — тёплый шум таверны «Золотой Кубок», запах пряного эля и до боли знакомая стойка, за которой Aman невозмутимо протирает хрустальный бокал.',
        requiredLocationId: 'oakshield_citadel',
        participantNpcIds: ['aman', 'detective_iris', 'manya'],
        dialogue: [
          {
            npcId: 'aman',
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'О, с пробуждением, герой! С возвращением на грешную землю! Всё, официально объявляю: больше я тебе сегодня не наливаю!',
            audioUrl: '/assets/aistudio/tavern_hangover_epilogue_line_01_aman_ce542621.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Э-э-э… Aman?! Погоди, а где глобус?! Где Третья личность?! Где Вторая?! Ты же только что светился и грозился стереть нас в порошок!',
          },
          {
            npcId: 'aman',
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'Ха-ха-ха! Какие тебе, однако, сны снятся с двух кружек новогоднего пунша! То гномики с трусами, то светящийся я с глобусом… Хорошо хоть не дракон-бухгалтер!',
            audioUrl: '/assets/aistudio/tavern_hangover_epilogue_line_03_aman_1cd74a63.wav',
          },
          {
            npcId: 'aman',
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'И вообще, объясни мне одну вещь: чего ты тут у меня в таверне за стойкой сидишь и дремаешь, когда у тебя собственный такой роскошный замок есть?!',
            audioUrl: '/assets/aistudio/tavern_hangover_epilogue_line_04_aman_003075d1.wav',
          },
          {
            npcId: 'detective_iris',
            speaker: 'Айрис',
            speakerRole: 'npc',
            text: 'Подтверждаю каждое слово Aman! Ты полчаса бормотал во сне про бегущую замочную скважину и «пятнадцать минут назад». Пойдём уже в твой замок, пока ты не придумал «Четвёртую личность»!',
            audioUrl: '/assets/aistudio/tavern_hangover_epilogue_line_05_detective_iris_d526d01f.wav',
          },
          {
            npcId: 'manya',
            speaker: 'Маня',
            speakerRole: 'npc',
            text: 'Мяу, точно! Замок простаивает, камин тёплый, а Снежок наверняка уже тасует карты. Хватит спать в таверне — поехали в замок, командир!',
            audioUrl: '/assets/aistudio/tavern_hangover_epilogue_line_06_manya_04b16762.wav',
          },
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Ладно-ладно, убедили… Хотя клянусь, на секунду мне показалось, что Aman сейчас хитро подмигнул.',
          },
        ],
        choices: [
          {
            id: 'finish_newyear_story_to_castle',
            label: 'Отправиться с отрядом в свой Замок',
            description: 'Завершает новогодний сюжет и переносит отряд в Замок героя',
            successNextStageId: null,
            successNarrative:
              'Новогоднее дело завершено! Герой, Айрис и Маня под смех Aman отправляются отдыхать в собственный Замок — правда, загадочная ухмылка трактирщика на прощание всё-таки заставляет задуматься…',
          },
        ],
      },
    },
    postCompleteHeroReset: {
      clearUnequippedInventory: true,
      setLevel: 12,
      setGold: 5000,
    },
    rewards: {
      xp: 750,
      gold: 600,
      siteCoins: 20,
      rpgItemIds: ['crown_of_arcane_spire'],
    },
  },
];
