import type { QuestDefinition } from '../../types/idleRpg.ts';

// =========================================================================
// ЧАСТЬ 2 · ГЛАВА III: ПРОВОКАЦИЯ В КАНАЛИЗАЦИИ (Канализация → Вальмонт → Стычка → Пощада)
// =========================================================================
export const CHAPTER_05_SEWER_VALMONT: QuestDefinition = {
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
};
