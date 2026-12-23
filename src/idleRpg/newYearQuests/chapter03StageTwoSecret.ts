import type { QuestDefinition } from '../../types/idleRpg.ts';

// =========================================================================
// ЧАСТЬ 2 · ГЛАВА I: ТАЙНА ЭТАПА 2 (Отдых до 0 усталости → Маня → Мэр Олдрик)
// =========================================================================
export const CHAPTER_03_STAGE_TWO_SECRET: QuestDefinition = {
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
};
