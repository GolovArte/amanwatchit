import type { QuestDefinition } from '../../types/idleRpg.ts';

// =========================================================================
// ЧАСТЬ 2 · ГЛАВА II: НОРА В ГЛУБИНЕ РОЩИ (Новый проход → Лесная стычка → Пленный гномик)
// =========================================================================
export const CHAPTER_04_GROVE_BURROW: QuestDefinition = {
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
};
