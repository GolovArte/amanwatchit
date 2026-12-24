import type { QuestDefinition } from '../../types/idleRpg.ts';

// =========================================================================
// ЧАСТЬ 1 · ГЛАВА II: ЗАСАДА У ЗАРКА И СПАСЕНИЕ МАНИ (Ярмарка Перекрёстка)
// =========================================================================
export const CHAPTER_02_ZARK_AMBUSH: QuestDefinition = {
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
      audioUrl: '/assets/aistudio/intro_01_peddler_zark_c25f993e.ogg',
    },
    {
      npcId: 'detective_iris',
      speaker: 'Айрис',
      speakerRole: 'npc',
      text: 'А мы ещё даже ни в чём тебя не обвинили, Зарк. Очень интересная реакция. Давай поговорим начистоту!',
      audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/intro_02_detective_iris.ogg',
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
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_01_detective_iris.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Колпачки?! Какие колпачки?! Ну ладно, купил! А вдруг я открываю кукольный театр для зимней ярмарки?! Это что, преступление?!',
          audioUrl: '/assets/aistudio/zark_confrontation_02_peddler_zark_acf1b933.ogg',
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
          audioUrl: '/assets/aistudio/zark_confrontation_03_peddler_zark_351bba6f.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Оговорка засчитана, Зарк! А вот ещё две вещи: серебряный бубенчик из таверны «Золотой Кубок» и записка с гениальным планом — «Этап 1: Украсть трусы. Этап 2: ??? Этап 3: Прибыль!».',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_04_detective_iris.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Э-э-э… Это просто древний торговый трактат! Очень редкий, между прочим! Хотите купить за полсотни золотых и разойтись по-хорошему?',
          audioUrl: '/assets/aistudio/zark_confrontation_05_peddler_zark_b13ba7ff.ogg',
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
          audioUrl: '/assets/aistudio/zark_confrontation_06_peddler_zark_057bc137.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Самовар, который матерится на кошачьем и скребёт стальную решётку? Зарк, у тебя там заперт пленник!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_07_detective_iris.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Ладно, хватит! Надоели вы мне со своими лупами, бубенчиками и праведными речами! Ни слова я вам не скажу — мои зимние клиенты платят слишком хорошо!',
          audioUrl: '/assets/aistudio/zark_confrontation_08_peddler_zark_c39f686f.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Думали, старый Зарк ездит по перекрёсткам без охраны?! Эй, парни! Вылезайте из-за телег! У нас тут слишком любопытные гости!',
          audioUrl: '/assets/aistudio/zark_confrontation_09_peddler_zark_485c2e2b.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Классика жанра: когда кончаются аргументы, контрабандист зовёт головорезов. Три волны, вижу головорезов, вышибалу и стрелка с арбалетом!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_10_detective_iris.ogg',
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
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_confrontation_11_detective_iris.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Взять их, ребята! Только повозку не трясите, а то этот пушистый зверь внутри точно вырвется!',
          audioUrl: '/assets/aistudio/zark_confrontation_12_peddler_zark_810626e6.ogg',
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
          audioUrl: '/assets/aistudio/zark_legend_and_manya_01_peddler_zark_2f188dc9.ogg',
        },
        {
          npcId: 'manya',
          speaker: 'Маня',
          speakerRole: 'npc',
          text: 'Мяу. Зарк… Я же предупреждал: когда выйду из этой коробки, мы с тобой очень тесно пообщаемся.',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_02_manya_3b67df36.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Караул! Спасите от пушистого берсерка! Я всё расскажу! До последнего словечка, только держите этого кота подальше от моей бороды!',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_03_peddler_zark_4221f0b8.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Ого… Впечатляющее появление! Погоди секунду, приятель — сначала пусть Зарк выложит нам всю правду, а потом решим, что с ним делать.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_04_detective_iris.ogg',
        },
        {
          npcId: 'manya',
          speaker: 'Маня',
          speakerRole: 'npc',
          text: 'Ладно. Пока постою, когти разомну. Говори, торгаш, пока я добрый.',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_05_manya_fc481335.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Слушайте… Вы ведь думали, это обычные воришки? Нет! Это древняя и совершенно безумная легенда Элдории — новогодние Гномики-Трусокрады!',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_06_peddler_zark_266cbe63.ogg',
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
          audioUrl: '/assets/aistudio/zark_legend_and_manya_07_peddler_zark_57b934d8.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Они выбирают один город, проникают сквозь дымоходы и щели под полами и методично утаскивают самое лучшее нижнее бельё жителей — от шёлка до кузнечной кольчуги!',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_08_peddler_zark_ed986f4d.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'А при чём тут та нелепая записка? «Этап 1: Украсть трусы. Этап 2: ??? Этап 3: Новогодняя прибыль»?! Что скрывается за Этапом 2?!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_09_detective_iris.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Да если б я знал! У них строжайшая конспирация! Когда я спросил главного гнома, зачем им горы чужих кальсон, он важно надул щёки и сказал: «Сначала Этап 1, потом… ну, Этап 2, а потом — Прибыль!»',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_10_peddler_zark_8b39a0e2.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'Я всего лишь поставлял им праздничные колпачки, смазку для санок и мешки! Где их главное зимнее логово, я не видел — они ушли с добычей куда-то к северным заснеженным тропам!',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_11_peddler_zark_c09c6910.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Так вот за кем я гонялась все эти годы! Гномики-трусокрады! Звучит так нелепо, что может быть только чистой правдой.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_12_detective_iris.ogg',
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
          audioUrl: '/assets/aistudio/zark_legend_and_manya_13_peddler_zark_e9379554.ogg',
        },
        {
          npcId: 'manya',
          speaker: 'Маня',
          speakerRole: 'npc',
          text: 'Подлая сеть. Неспортивно. Зато теперь я свободен — и всё благодаря вам двоим.',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_14_manya_c007ddc1.ogg',
        },
        {
          npcId: 'manya',
          speaker: 'Маня',
          speakerRole: 'npc',
          text: 'Меня зовут Маня. По ремеслу — берсерк. Говорю мало, бью сильно, клетки и жуликов на дух не переношу.',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_15_manya_ceacc343.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Приятно познакомиться, Маня! Скажи честно — эти гномики-трусокрады у тебя тоже что-нибудь утащили?',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_16_detective_iris.ogg',
        },
        {
          npcId: 'manya',
          speaker: 'Маня',
          speakerRole: 'npc',
          text: 'Я кот, сыщица. Трусов не ношу. Но один наглый бородач в красном колпаке стащил мой любимый шерстяной зимний пояс — и ещё показал мне язык.',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_17_manya_d0a9f1c7.ogg',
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
          audioUrl: '/assets/aistudio/zark_legend_and_manya_18_manya_93c3c6eb.ogg',
        },
        {
          npcId: 'manya',
          speaker: 'Маня',
          speakerRole: 'npc',
          text: 'Хочу присоединиться к твоему отряду, герой. Если впереди охота на гномиков-трусокрадов — мой тесак и ярость берсерка вам точно не помешают.',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_19_manya_72ddc1fe.ogg',
        },
        {
          npcId: 'peddler_zark',
          speaker: 'Странник Зарк',
          speakerRole: 'villain',
          text: 'А меня, может, отпустите? Я честное слово завязываю с колпачками! Перехожу исключительно на легальные еловые шишки!',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_20_peddler_zark_d59fc7fd.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Сиди тут и не рыпайся, Зарк — ты нам ещё пригодишься, когда выйдем на зимнее логово гномиков. И если сбежишь, Маня найдёт тебя по запаху.',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_21_detective_iris.ogg',
        },
        {
          npcId: 'manya',
          speaker: 'Маня',
          speakerRole: 'npc',
          text: 'Мррр. Надёжнее любой ищейки.',
          audioUrl: '/assets/aistudio/zark_legend_and_manya_22_manya_6029ac94.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Отличная работа, напарник! Мы раскрыли заговор, проучили бандитов Зарка, узнали легенду о гномиках-трусокрадах и собрали команду мечты — сыщицу и кота-берсерка!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_23_detective_iris.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Первая часть этого новогоднего приключения завершена. Передохнём, окрепнем в новых стычках — а впереди нас ждёт разгадка великого «Этапа 2» и поиск тайного логова трусокрадов!',
          audioUrl: '/assets/audio/quests/newyear_gnomes_02_zark_ambush/zark_legend_and_manya_24_detective_iris.ogg',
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
};
