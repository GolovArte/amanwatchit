import type { QuestDefinition } from '../types/idleRpg.ts';
import { NEW_YEAR_GNOME_QUESTS } from './newYearGnomeQuests.ts';
import { TALISMAN_STORY_QUESTS } from './talismanQuests.ts';

export { TALISMAN_STORY_QUESTS };

/**
 * Declarative registry of branching NPC quests.
 * Each quest supports:
 * - Multi-stage player choices
 * - d20 + Stat skill checks (with class advantage bonuses)
 * - Optional hostile-zone battle objectives
 * - Dual rewards: RPG XP/gold/gear + real site е-баллы + real site inventory trophy relics!
 */
export const RPG_QUEST_LIST: readonly QuestDefinition[] = [
  {
    id: 'missing_grove_caravan',
    title: 'Пропавший караван в роще',
    summary:
      'Гоблины перехватили обоз Дубового Щита. Выберите способ вернуть груз и получите первую реликвию для инвентаря сайта.',
    npcId: 'commander_roland',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    requiredKills: 2,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'ambush_camp',
    stages: {
      ambush_camp: {
        id: 'ambush_camp',
        title: 'Лагерь у рунного камня',
        narrative:
          'Вы пробились через дозорных Шепчущей Рощи и вышли к повозке у светящихся грибов. Вокруг костра суетятся пятеро гоблинов во главе с хитрым десятником.',
        choices: [
          {
            id: 'charge_front',
            label: 'Ворваться в лоб и рассеять банду',
            description: 'Проверка Силы (DC 18) · Бонус для Воина и Варвара',
            check: { stat: 'strength', dc: 18, favoredClasses: ['warrior', 'barbarian', 'paladin'] },
            successNextStageId: 'vault_chest',
            successNarrative:
              'Мощный натиск застаёт гоблинов врасплох! Десятник бросает копьё и скрывается в кустах, оставляя повозку целой.',
            successRewardMultiplier: 1.2,
            failureNextStageId: 'vault_chest',
            failureNarrative:
              'Схватка вышла жаркой: гоблины успели зацепить вас дротиками, прежде чем отступить к оврагу.',
            failureHpDamage: 16,
            failureRewardMultiplier: 0.9,
          },
          {
            id: 'stealth_cut_ropes',
            label: 'Подкрасться в тени и освободить лошадей',
            description: 'Проверка Ловкости (DC 17) · Бонус для Следопыта и Разбойника',
            check: { stat: 'agility', dc: 17, favoredClasses: ['ranger', 'rogue'] },
            successNextStageId: 'vault_chest',
            successNarrative:
              'Бесшумно перерезав верёвки, вы устраиваете переполох в лагере и уводите повозку без единой царапины.',
            successRewardMultiplier: 1.2,
            failureNextStageId: 'vault_chest',
            failureNarrative:
              'Сухая ветка хрустнула под сапогом — пришлось прорываться с боем, получив пару ушибов.',
            failureHpDamage: 14,
            failureRewardMultiplier: 0.9,
          },
          {
            id: 'bluff_patrol',
            label: 'Выдать себя за авангард королевской стражи',
            description: 'Проверка Харизмы (DC 17) · Бонус для Паладина и Странника',
            check: { stat: 'charisma', dc: 17, favoredClasses: ['paladin', 'wanderer'] },
            successNextStageId: 'vault_chest',
            successNarrative:
              'Уверенный голос и герб цитадели действуют безотказно: гоблины в панике бросают добычу и разбегаются.',
            successRewardMultiplier: 1.15,
            failureNextStageId: 'vault_chest',
            failureNarrative:
              'Десятник раскусил блеф! Пришлось отбиваться на ходу, пока повозка выбиралась на тракт.',
            failureHpDamage: 12,
            failureRewardMultiplier: 0.85,
          },
        ],
      },
      vault_chest: {
        id: 'vault_chest',
        title: 'Скрытый тайник возницы',
        narrative:
          'Повозка спасена, но среди ящиков лежит запертый сундук гильдии с треснувшей печатью. Как вы поступите перед возвращением к Роланду?',
        choices: [
          {
            id: 'return_sealed',
            label: 'Доставить сундук нетронутым командиру',
            description: 'Честная награда и благодарность гарнизона (без риска)',
            successNextStageId: null,
            successNarrative:
              'Командир Роланд салютует вашей чести и вручает вам Печать Стража Цитадели, золото и е-баллы клуба.',
            successRewardMultiplier: 1.0,
          },
          {
            id: 'inspect_runes',
            label: 'Проверить замок на магическую ловушку',
            description: 'Проверка Интеллекта (DC 19) · Бонус для Мага и Некроманта (+25% к награде)',
            check: { stat: 'intellect', dc: 19, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: null,
            successNarrative:
              'Вы вовремя замечаете и обезвреживаете ядовитую иглу гоблинов! Роланд щедро доплачивает за спасённую жизнь.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Замок щёлкнул и выпустил облачко едкого дыма, но груз доставлен в крепость в целости.',
            failureHpDamage: 10,
            failureRewardMultiplier: 0.9,
          },
        ],
      },
    },
    rewards: {
      xp: 95,
      gold: 55,
      siteCoins: 6,
      rpgItemIds: ['hunters_longbow'],
      siteInventoryItemId: 'idle_relic_iron_emblem',
    },
  },

  {
    id: 'miras_forgotten_grimoire',
    title: 'Забытый гримуар Миры',
    summary:
      'Травница Мира просит переписать светящиеся руны с древнего обелиска в Шепчущей Роще.',
    npcId: 'herbalist_mira',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    requiredKills: 1,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'runestone_choice',
    stages: {
      runestone_choice: {
        id: 'runestone_choice',
        title: 'Обелиск Янтарных Рун',
        narrative:
          'Посреди поляны стоит покрытый мхом камень. Голубые руны пульсируют в такт шёпоту листвы, но воздух вокруг потрескивает от дикой магии.',
        choices: [
          {
            id: 'decipher_glyphs',
            label: 'Расшифровать и стабилизировать рунный узор',
            description: 'Проверка Интеллекта (DC 18) · Бонус для Мага и Некроманта',
            check: { stat: 'intellect', dc: 18, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: null,
            successNarrative:
              'Символы послушно складываются в чистую формулу. Мира в восторге и дарит вам редкий Янтарь Сумрачной Рощи!',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Пара рун вспыхнула искрой, слегка обожгла пальцы, но основную часть текста вы успели зарисовать.',
            failureHpDamage: 14,
            failureRewardMultiplier: 0.85,
          },
          {
            id: 'endure_surge',
            label: 'Прикрыться бронёй и снять оттиск силой воли',
            description: 'Проверка Защиты (DC 18) · Бонус для Воина и Паладина',
            check: { stat: 'defense', dc: 18, favoredClasses: ['warrior', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Магический импульс разбивается о вашу выдержку и щит. Чистый оттиск доставлен Мире!',
            successRewardMultiplier: 1.15,
            failureNextStageId: null,
            failureNarrative:
              'Волна энергии отбросила вас на пару шагов, но скомканный пергамент всё же читаем.',
            failureHpDamage: 16,
            failureRewardMultiplier: 0.85,
          },
          {
            id: 'collect_amber_spores',
            label: 'Осторожно собрать светящуюся пыльцу вокруг камня',
            description: 'Спокойный путь без проверки (надёжная базовая награда)',
            successNextStageId: null,
            successNarrative:
              'Мира довольна добычей: пыльца помогла проявить скрытые чернила в её старом гримуаре.',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: {
      xp: 85,
      gold: 48,
      siteCoins: 5,
      rpgItemIds: ['apprentice_grimoire'],
      siteInventoryItemId: 'idle_relic_forest_amber',
    },
  },

  {
    id: 'aman_erudition_quiz',
    title: 'Кубок эрудиции от Aman',
    summary:
      'Маэстро Золотой Стойки Aman проверяет эрудицию гостей таверны. Ответьте на три вопроса — чем больше верных ответов, тем щедрее награда!',
    npcId: 'aman',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    introDialogue: [
      {
        speaker: 'Aman',
        speakerRole: 'npc',
        text: 'Хочешь доказать, что в твоей голове не только ветер Пепельного Хребта? Три вопроса на эрудицию — и за каждый верный ответ твоя награда растёт!',
        audioUrl: '/assets/audio/quests/aman_erudition_quiz/intro_01_aman.wav',
      },
    ],
    initialStageId: 'quiz_q1',
    stages: {
      quiz_q1: {
        id: 'quiz_q1',
        title: 'Вопрос 1 из 3 · Загадка алхимической стойки',
        narrative:
          'Aman протирает хрустальный бокал и с лукавой улыбкой выкладывает на барную стойку три поблёскивающих образца.',
        dialogue: [
          {
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'Начнём с разминки, знаток: какой металл остаётся жидким при обычной комнатной температуре?',
            audioUrl: '/assets/audio/quests/aman_erudition_quiz/quiz_q1_01_aman.wav',
          },
        ],
        choices: [
          {
            id: 'q1_mercury',
            label: 'Ртуть',
            description: 'Подвижный серебристый металл алхимиков',
            successNextStageId: 'quiz_q2_1',
            successNarrative:
              '«В точку!» — восклицает Aman и салютует бокалом. — «Ртуть узнаёт каждый уважающий себя алхимик! Идём дальше.»',
          },
          {
            id: 'q1_tin',
            label: 'Олово',
            description: 'Сплав для походных кружек и котлов',
            successNextStageId: 'quiz_q2_0',
            successNarrative:
              'Aman улыбается и качает головой: «Увы, олово остаётся твёрдым, пока не попадёт в горн. Правильный ответ — ртуть! Попробуй отыграться на втором вопросе.»',
          },
          {
            id: 'q1_tungsten',
            label: 'Вольфрам',
            description: 'Сверхтугоплавкий металл горных кузниц',
            successNextStageId: 'quiz_q2_0',
            successNarrative:
              '«Вольфрам выдержит даже драконье пламя!» — смеётся Aman. — «Правильный ответ — ртуть. Переходим ко второму вопросу!»',
          },
        ],
      },
      quiz_q2_1: {
        id: 'quiz_q2_1',
        title: 'Вопрос 2 из 3 · Небесная сфера таверны',
        narrative:
          'Счёт 1 из 1! Aman ставит на стойку латунный астролябий с восемью миниатюрными планетами вокруг золотого солнца.',
        dialogue: [
          {
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'Второй вопрос, звёздный скиталец: какая планета Солнечной системы — самая большая по размеру?',
            audioUrl: '/assets/audio/quests/aman_erudition_quiz/quiz_q2_1_01_aman.wav',
          },
        ],
        choices: [
          {
            id: 'q2_saturn',
            label: 'Сатурн',
            description: 'Окольцованный гигант с золотыми поясами',
            successNextStageId: 'quiz_q3_1',
            successNarrative:
              '«Кольца у Сатурна и правда королевские, но по размерам он второй!» — подмигивает Aman. — «Правильный ответ — Юпитер. Впереди решающий вопрос!»',
          },
          {
            id: 'q2_jupiter',
            label: 'Юпитер',
            description: 'Могучий газовый гигант с Большим Красным Пятном',
            successNextStageId: 'quiz_q3_2',
            successNarrative:
              '«Великолепно! Два из двух!» — хлопает по стойке Aman. — «Юпитер действительно не знает равных. Готов к финальному вопросу?»',
          },
          {
            id: 'q2_neptune',
            label: 'Нептун',
            description: 'Далёкий лазурный мир ледяных ветров',
            successNextStageId: 'quiz_q3_1',
            successNarrative:
              '«Промах, путник — Нептун куда меньше!» — усмехается Aman. — «Самая большая планета — Юпитер. Но шанс на достойный приз ещё есть!»',
          },
        ],
      },
      quiz_q2_0: {
        id: 'quiz_q2_0',
        title: 'Вопрос 2 из 3 · Небесная сфера таверны',
        narrative:
          'Aman ставит на стойку латунный астролябий с восемью миниатюрными планетами вокруг золотого солнца.',
        dialogue: [
          {
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'Второй вопрос, чтобы отыграться: какая планета Солнечной системы — самая большая по размеру?',
            audioUrl: '/assets/audio/quests/aman_erudition_quiz/quiz_q2_0_01_aman.wav',
          },
        ],
        choices: [
          {
            id: 'q2_saturn',
            label: 'Сатурн',
            description: 'Окольцованный гигант с золотыми поясами',
            successNextStageId: 'quiz_q3_0',
            successNarrative:
              '«Кольца у Сатурна роскошные, но по величине он уступает Юпитеру!» — подбадривает Aman. — «Последний шанс блеснуть в финале!»',
          },
          {
            id: 'q2_jupiter',
            label: 'Юпитер',
            description: 'Могучий газовый гигант с Большим Красным Пятном',
            successNextStageId: 'quiz_q3_1',
            successNarrative:
              '«Вот это возвращение в игру!» — одобрительно кивает Aman. — «Юпитер действительно гигант. Остался последний вопрос!»',
          },
          {
            id: 'q2_neptune',
            label: 'Нептун',
            description: 'Далёкий лазурный мир ледяных ветров',
            successNextStageId: 'quiz_q3_0',
            successNarrative:
              '«Увы, Нептун далековат от звания великана — это Юпитер!» — улыбается Aman. — «Впереди последний вопрос, удачи!»',
          },
        ],
      },
      quiz_q3_2: {
        id: 'quiz_q3_2',
        title: 'Вопрос 3 из 3 · Финал за золотой стойкой',
        narrative:
          'Вы ответили правильно на оба вопроса! На стойке появляется древний атлас странствий и компас.',
        dialogue: [
          {
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'Финальный вопрос для претендента на идеальный счёт: как называется самая длинная горная цепь на суше Земного шара?',
            audioUrl: '/assets/audio/quests/aman_erudition_quiz/quiz_q3_2_01_aman.wav',
          },
        ],
        choices: [
          {
            id: 'q3_himalayas',
            label: 'Гималаи',
            description: 'Обитель высочайших снежных вершин мира',
            successNextStageId: null,
            successNarrative:
              '«Гималаи самые высокие, но по протяжённости лидируют Анды!» — улыбается Aman. — «И всё же 2 из 3 — блестящий результат, держи щедрую награду!»',
            successRewardMultiplier: 1.2,
          },
          {
            id: 'q3_andes',
            label: 'Анды',
            description: 'Великий хребет вдоль всего запада Южной Америки',
            successNextStageId: null,
            successNarrative:
              '«Три из трёх!! Браво, маэстро эрудиции!» — Aman торжественно достаёт из-под стойки особый мешочек золота и поднимает бокал в твою честь!',
            successRewardMultiplier: 1.5,
          },
          {
            id: 'q3_alps',
            label: 'Альпы',
            description: 'Живописная горная гряда в сердце Европы',
            successNextStageId: null,
            successNarrative:
              '«Альпы прекрасны, но королева длины — Анды!» — смеётся Aman. — «Два верных ответа из трёх — весьма достойно!»',
            successRewardMultiplier: 1.2,
          },
        ],
      },
      quiz_q3_1: {
        id: 'quiz_q3_1',
        title: 'Вопрос 3 из 3 · Финал за золотой стойкой',
        narrative:
          'Сейчас у вас 1 верный ответ. На стойке появляется древний атлас странствий и компас.',
        dialogue: [
          {
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'Финальный вопрос: как называется самая длинная горная цепь на суше Земного шара?',
            audioUrl: '/assets/audio/quests/aman_erudition_quiz/quiz_q3_1_01_aman.wav',
          },
        ],
        choices: [
          {
            id: 'q3_himalayas',
            label: 'Гималаи',
            description: 'Обитель высочайших снежных вершин мира',
            successNextStageId: null,
            successNarrative:
              '«Гималаи самые высокие, а самые длинные — Анды!» — улыбается Aman. — «Один верный ответ у тебя уже был, держи заслуженную награду.»',
            successRewardMultiplier: 0.9,
          },
          {
            id: 'q3_andes',
            label: 'Анды',
            description: 'Великий хребет вдоль всего запада Южной Америки',
            successNextStageId: null,
            successNarrative:
              '«Точно в цель! Анды тянутся через целый материк!» — хвалит Aman. — «Два из трёх — достойный счёт, вот твоя щедрая награда!»',
            successRewardMultiplier: 1.2,
          },
          {
            id: 'q3_alps',
            label: 'Альпы',
            description: 'Живописная горная гряда в сердце Европы',
            successNextStageId: null,
            successNarrative:
              '«Альпы уступают Андам по длине, но за один верный ответ и приятную беседу награду ты всё равно заслужил!»',
            successRewardMultiplier: 0.9,
          },
        ],
      },
      quiz_q3_0: {
        id: 'quiz_q3_0',
        title: 'Вопрос 3 из 3 · Финал за золотой стойкой',
        narrative:
          'На стойке появляется древний атлас странствий и компас — последний вопрос викторины!',
        dialogue: [
          {
            speaker: 'Aman',
            speakerRole: 'npc',
            text: 'Решающий вопрос: как называется самая длинная горная цепь на суше Земного шара?',
            audioUrl: '/assets/audio/quests/aman_erudition_quiz/quiz_q3_0_01_aman.wav',
          },
        ],
        choices: [
          {
            id: 'q3_himalayas',
            label: 'Гималаи',
            description: 'Обитель высочайших снежных вершин мира',
            successNextStageId: null,
            successNarrative:
              '«Гималаи берут высотой, а длиной — Анды!» — добродушно смеётся Aman. — «За смелость и беседу у стойки держи утешительную награду!»',
            successRewardMultiplier: 0.7,
          },
          {
            id: 'q3_andes',
            label: 'Анды',
            description: 'Великий хребет вдоль всего запада Южной Америки',
            successNextStageId: null,
            successNarrative:
              '«Финальный аккорд звучит громче всех — Анды!» — подмигивает Aman. — «Один верный ответ у тебя в копилке, держи награду!»',
            successRewardMultiplier: 0.9,
          },
          {
            id: 'q3_alps',
            label: 'Альпы',
            description: 'Живописная горная гряда в сердце Европы',
            successNextStageId: null,
            successNarrative:
              '«Правильный ответ — Анды, но задор важнее книг!» — улыбается Aman и насыпает горсть монет за хорошую компанию.',
            successRewardMultiplier: 0.7,
          },
        ],
      },
    },
    rewards: {
      xp: 90,
      gold: 55,
      siteCoins: 4,
    },
  },

  {
    id: 'aman_skirmish_tutorial',
    title: 'Первая стычка на заднем дворе',
    summary:
      'Aman хочет доверить вам важное дело, но сперва желает проверить вас в настоящей тактической стычке на заднем дворе таверны.',
    npcId: 'aman',
    locationId: 'oakshield_citadel',
    minLevel: 1,
    prerequisiteQuestIds: ['talisman_25_dragon_finale', 'aman_erudition_quiz'],
    skirmishChallenge: {
      id: 'aman_backyard_tutorial',
      title: 'Обучающая стычка · Задний двор таверны',
      arenaId: 'test_training_courtyard',
      mode: 'sandbox',
      showTutorial: true,
      resetFatigueToZero: true,
      waveEnemyIds: [
        ['goblin_scout', 'timber_wolf', 'timber_wolf'],
        ['goblin_scout', 'timber_wolf', 'moss_ent'],
        ['goblin_scout', 'timber_wolf', 'ember_knight'],
      ],
    },
    introDialogue: [
      {
        speaker: 'Aman',
        npcId: 'aman',
        speakerRole: 'npc',
        text: 'О, как вовремя ты зашёл! Победитель Пепельного Дракона и обладатель Кубка эрудиции — прямо тот, кто мне сейчас нужен. Подойди поближе, есть разговор.',
        audioUrl: '/assets/audio/quests/aman_skirmish_tutorial/intro_01_aman.wav',
      },
    ],
    initialStageId: 'aman_important_matter',
    stages: {
      aman_important_matter: {
        id: 'aman_important_matter',
        title: 'Важный вопрос за золотой стойкой',
        participantNpcIds: ['aman'],
        narrative:
          'Aman оглядывает зал таверны «Золотой Кубок», отставляет хрустальный бокал в сторону и склоняется к вам через стойку, понизив голос.',
        dialogue: [
          {
            speaker: 'Aman',
            npcId: 'aman',
            speakerRole: 'npc',
            text: 'Слушай, у меня назрел один очень важный вопрос. Дело серьёзное, первому встречному его не доверишь. Скажи честно — ты сможешь мне помочь?',
            audioUrl: '/assets/audio/quests/aman_skirmish_tutorial/stage1_01_aman.wav',
          },
        ],
        choices: [
          {
            id: 'agree_to_help',
            label: 'Конечно, Aman. Рассказывай, в чём дело!',
            description: 'Откликнуться на просьбу и выслушать, что задумал Aman',
            successNextStageId: 'aman_wants_test',
            successNarrative:
              'Aman одобрительно усмехается, но взгляд его остаётся внимательным и оценивающим.',
          },
          {
            id: 'ask_whats_at_stake',
            label: 'Зависит от того, что на кону. Я слушаю.',
            description: 'Спокойно уточнить, с чем именно нужна помощь',
            successNextStageId: 'aman_wants_test',
            successNarrative:
              '«Осторожность мне нравится», — кивает Aman и постукивает пальцами по стойке.',
          },
        ],
      },
      aman_wants_test: {
        id: 'aman_wants_test',
        title: 'Проверка на заднем дворе',
        participantNpcIds: ['aman'],
        narrative:
          'Aman скрещивает руки на груди и с хитрой, но серьёзной улыбкой окидывает вас взглядом с головы до ног.',
        dialogue: [
          {
            speaker: 'Aman',
            npcId: 'aman',
            speakerRole: 'npc',
            text: 'Умом ты блеснул на Кубке эрудиции, да и дракона на Пепельном Хребте усмирил. Но в этом деле на одном автобое не выедешь — тут нужна холодная голова, реакция и тактика.',
            audioUrl: '/assets/audio/quests/aman_skirmish_tutorial/stage2_01_aman.wav',
          },
          {
            speaker: 'Aman',
            npcId: 'aman',
            speakerRole: 'npc',
            text: 'Если честно, я пока не уверен, что ты справишься. Хочу сначала посмотреть на тебя в деле! Выходим на задний двор — проведём твою первую стычку. Не волнуйся, правила объясню прямо перед началом, а здоровье в Элдории не пострадает.',
            audioUrl: '/assets/audio/quests/aman_skirmish_tutorial/stage2_02_aman.wav',
          },
        ],
        choices: [
          {
            id: 'go_to_backyard_skirmish',
            label: 'Выйти на задний двор на первую стычку',
            description:
              'Перейти в обучающую тестовую стычку: правила перед боем и 3 фиксированных раунда',
            successNextStageId: 'backyard_skirmish_debrief',
            successNarrative:
              'Aman распахивает тяжёлую дверь на тренировочный задний двор таверны и жестом приглашает вас в круг.',
            triggersSkirmishOnSuccess: true,
          },
        ],
      },
      backyard_skirmish_debrief: {
        id: 'backyard_skirmish_debrief',
        title: 'После первой стычки',
        participantNpcIds: ['aman'],
        requiredSkirmishComplete: true,
        narrative:
          'Пыль на тренировочном дворе оседает. Aman медленно хлопает в ладоши, искренне впечатлённый тем, как уверенно вы справились со всеми тремя раундами — от гоблина и волков до древнего энта и Рыцаря Пепла.',
        dialogue: [
          {
            speaker: 'Aman',
            npcId: 'aman',
            speakerRole: 'npc',
            text: 'Браво! Вот теперь я вижу, что не зря к тебе обратился. Инициатива, точный ввод приёмов, защита в ход врага и контроль усталости — ты всё схватываешь на лету!',
            audioUrl: '/assets/audio/quests/aman_skirmish_tutorial/stage3_01_aman.wav',
          },
          {
            speaker: 'Aman',
            npcId: 'aman',
            speakerRole: 'npc',
            text: 'Теперь ты готов к настоящим стычкам в Элдории — и я точно знаю, что могу положиться на тебя в том самом деле. Держи награду за отличную разминку!',
            audioUrl: '/assets/audio/quests/aman_skirmish_tutorial/stage3_02_aman.wav',
          },
        ],
        choices: [
          {
            id: 'finish_skirmish_tutorial',
            label: 'Принять похвалу и забрать награду',
            description: 'Завершить обучающее задание по стычке',
            successNextStageId: null,
            successNarrative:
              'Aman жмёт вам руку и отсыпает заслуженную награду. Вы освоили все основы пошаговых стычек!',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: {
      xp: 160,
      gold: 120,
      siteCoins: 6,
    },
  },

  {
    id: 'torin_daily_forge_contract',
    title: 'Заказ кузнеца Торина',
    summary:
      'Ежедневный контракт гильдии: добудьте закалённые обломки в бою и помогите кузнецу с выбором сплава.',
    npcId: 'blacksmith_torin',
    locationId: 'oakshield_citadel',
    minLevel: 2,
    repeatableDaily: true,
    requiredKills: 3,
    requiredBattleLocationId: 'whispering_grove',
    initialStageId: 'forge_tempering',
    stages: {
      forge_tempering: {
        id: 'forge_tempering',
        title: 'Закалка на наковальне',
        narrative:
          'Торин раскалил добытый вами металл добела. Нужна твёрдая рука, чтобы правильно проковать заготовку, пока жар не спал.',
        choices: [
          {
            id: 'hammer_strike',
            label: 'Ударить тяжёлым молотом в такт горну',
            description: 'Проверка Силы (DC 20) · Бонус для Воина и Варвара',
            check: { stat: 'strength', dc: 20, favoredClasses: ['warrior', 'barbarian'] },
            successNextStageId: null,
            successNarrative:
              'Сталь звенит как колокол! Торин смеётся и отсыпает двойную долю золота с бонусом е-баллов.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Удар вышел чуть кривоватым, но мастер быстро выправил кромку и оплатил вашу работу.',
            failureHpDamage: 8,
            failureRewardMultiplier: 0.9,
          },
          {
            id: 'bargain_merchants',
            label: 'Договориться с купцами о выгодной поставке угля',
            description: 'Проверка Харизмы (DC 19) · Бонус для Паладина и Разбойника',
            check: { stat: 'charisma', dc: 19, favoredClasses: ['paladin', 'rogue', 'wanderer'] },
            successNextStageId: null,
            successNarrative:
              'Купцы уступают цену втрое! Торин восхищён вашим талантом переговорщика.',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Торг затянулся, но уголь всё равно прибыл вовремя — контракт закрыт.',
            failureHpDamage: 0,
            failureRewardMultiplier: 0.9,
          },
        ],
      },
    },
    rewards: {
      xp: 110,
      gold: 70,
      siteCoins: 4,
      rpgItemIds: ['iron_barbute'],
    },
  },

  {
    id: 'echoes_of_sunken_crypt',
    title: 'Эхо затопленного склепа',
    summary:
      'Следопыт Лира обнаружила вход в древнюю усыпальницу Элдории. Преодолейте ловушки и добудьте осколок короны.',
    npcId: 'ranger_lyra',
    locationId: 'crossroads_sanctuary',
    minLevel: 3,
    requiredKills: 3,
    requiredBattleLocationId: 'sunken_ruins',
    initialStageId: 'crypt_bridge',
    stages: {
      crypt_bridge: {
        id: 'crypt_bridge',
        title: 'Мост с руническими плитами',
        narrative:
          'За спиной остались поверженные стражи Затопленных Руин. Перед входом в склеп лежит узкий каменный мост — половина плит проваливается в болотную бездну.',
        choices: [
          {
            id: 'acrobatic_crossing',
            label: 'Проскочить по карнизу арок',
            description: 'Проверка Ловкости (DC 23) · Бонус для Следопыта и Разбойника',
            check: { stat: 'agility', dc: 23, favoredClasses: ['ranger', 'rogue'] },
            successNextStageId: 'crown_altar',
            successNarrative:
              'Лёгкими прыжками вы преодолеваете обвал и приземляетесь прямо у дверей усыпальницы.',
            successRewardMultiplier: 1.2,
            failureNextStageId: 'crown_altar',
            failureNarrative:
              'Камень осыпался под ногой, пришлось цепляться за плющ — ободраны руки, но вы на той стороне.',
            failureHpDamage: 24,
            failureRewardMultiplier: 0.9,
          },
          {
            id: 'read_safe_path',
            label: 'Вычислить безопасные плиты по древним глифам',
            description: 'Проверка Интеллекта (DC 23) · Бонус для Мага и Некроманта',
            check: { stat: 'intellect', dc: 23, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: 'crown_altar',
            successNarrative:
              'Светящиеся бирюзовые знаки складываются в карту — вы проходите сквозь ловушку неспешным шагом.',
            successRewardMultiplier: 1.2,
            failureNextStageId: 'crown_altar',
            failureNarrative:
              'Одна плита дрогнула и выстрелила дротиком, но вы успели прорваться внутрь склепа.',
            failureHpDamage: 22,
            failureRewardMultiplier: 0.9,
          },
        ],
      },
      crown_altar: {
        id: 'crown_altar',
        title: 'Алтарь Обсидиановой Короны',
        narrative:
          'На пьедестале лежит расколотый обсидиановый венец, окутанный холодным сиянием. Дух старого рыцаря преграждает путь.',
        choices: [
          {
            id: 'honor_duel',
            label: 'Скрестить оружие и сокрушить призрачный барьер',
            description: 'Проверка Силы (DC 24) · Бонус для Воина, Варвара и Паладина',
            check: { stat: 'strength', dc: 24, favoredClasses: ['warrior', 'barbarian', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Удар раскалывает призрачный щит! Дух склоняет голову в знак уважения и отдаёт Осколок Обсидиановой Короны.',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Холодный клинок призрака ранит вас, но вы всё же вырываете осколок и отступаете к Лире.',
            failureHpDamage: 26,
            failureRewardMultiplier: 0.85,
          },
          {
            id: 'solemn_oath',
            label: 'Поклясться сохранить память об Элдории',
            description: 'Проверка Харизмы (DC 22) · Бонус для Паладина',
            check: { stat: 'charisma', dc: 22, favoredClasses: ['paladin', 'wanderer'] },
            successNextStageId: null,
            successNarrative:
              'Призрачный страж опускает меч и сам передаёт вам реликвию, благословляя ваш поход.',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Страж не поверил словам, но в суматохе вы сумели унести осколок с алтаря.',
            failureHpDamage: 20,
            failureRewardMultiplier: 0.85,
          },
        ],
      },
    },
    rewards: {
      xp: 220,
      gold: 135,
      siteCoins: 8,
      rpgItemIds: ['silver_longsword'],
      siteInventoryItemId: 'idle_relic_obsidian_crown',
    },
  },

  {
    id: 'vanes_shadow_pact',
    title: 'Сделка с хранителем теней',
    summary:
      'Архимаг Вейн просит запечатать разлом некромантии в Затопленных Руинах или подчинить его силу.',
    npcId: 'archmage_vane',
    locationId: 'crossroads_sanctuary',
    minLevel: 4,
    requiredKills: 2,
    requiredBattleLocationId: 'sunken_ruins',
    initialStageId: 'rift_decision',
    stages: {
      rift_decision: {
        id: 'rift_decision',
        title: 'Бирюзовый разлом',
        narrative:
          'В сердце руин воздух дрожит от тёмной эссенции. Голос из разлома предлагает мощь в обмен на ослабление печати.',
        choices: [
          {
            id: 'seal_with_arcana',
            label: 'Запечатать разлом и извлечь чистый фолиант',
            description: 'Проверка Интеллекта (DC 26) · Бонус для Мага и Некроманта',
            check: { stat: 'intellect', dc: 26, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: null,
            successNarrative:
              'Разлом схлопывается с мягким звоном, оставляя на камне древний Фолиант Забытых Теней!',
            successRewardMultiplier: 1.25,
            failureNextStageId: null,
            failureNarrative:
              'Энергия разлома больно ударила в грудь, но печать Вейна всё же удержала тьму.',
            failureHpDamage: 28,
            failureRewardMultiplier: 0.85,
          },
          {
            id: 'hold_shield_wall',
            label: 'Закрыть разлом щитом и разбить якорь рун',
            description: 'Проверка Защиты (DC 25) · Бонус для Воина и Паладина',
            check: { stat: 'defense', dc: 25, favoredClasses: ['warrior', 'paladin'] },
            successNextStageId: null,
            successNarrative:
              'Ваша броня выдерживает бурю теней, а разрушенный якорь гасит разлом навсегда.',
            successRewardMultiplier: 1.2,
            failureNextStageId: null,
            failureNarrative:
              'Осколки рун поцарапали доспех, но миссия Архимага выполнена.',
            failureHpDamage: 26,
            failureRewardMultiplier: 0.85,
          },
        ],
      },
    },
    rewards: {
      xp: 260,
      gold: 165,
      siteCoins: 9,
      rpgItemIds: ['tome_of_ashes'],
    },
  },

  {
    id: 'awakening_ashen_dragon',
    title: 'Пробуждение Пепельного Дракона',
    summary:
      'Финальный поход на Пепельный Хребет. Одолейте стражей лавы, пройдите испытание дракона и заберите легендарную реликвию.',
    npcId: 'archmage_vane',
    locationId: 'crossroads_sanctuary',
    minLevel: 6,
    requiredKills: 3,
    requiredBattleLocationId: 'ashen_citadel_peak',
    initialStageId: 'lava_ridge',
    stages: {
      lava_ridge: {
        id: 'lava_ridge',
        title: 'Пламя на базальтовом плато',
        narrative:
          'Небо над Пепельным Хребтом разрывает рёв: Древний Пепельный Дракон расправляет крылья, обрушивая волну жара на каменную арену!',
        choices: [
          {
            id: 'stand_against_fire',
            label: 'Выдержать огненное дыхание за щитом и контратаковать',
            description: 'Проверка Защиты (DC 30) · Бонус для Воина и Паладина',
            check: { stat: 'defense', dc: 30, favoredClasses: ['warrior', 'paladin'] },
            successNextStageId: 'dragon_hoard',
            successNarrative:
              'Пламя обтекает ваш доспех, и в момент вдоха дракона вы наносите сокрушительный удар!',
            successRewardMultiplier: 1.25,
            failureNextStageId: 'dragon_hoard',
            failureNarrative:
              'Жар опалил броню, но вы устояли на ногах и заставили зверя отступить к кратеру.',
            failureHpDamage: 42,
            failureRewardMultiplier: 0.9,
          },
          {
            id: 'dodge_lava_eruption',
            label: 'Уйти перекатом между трещинами и ударить в крыло',
            description: 'Проверка Ловкости (DC 30) · Бонус для Следопыта и Разбойника',
            check: { stat: 'agility', dc: 30, favoredClasses: ['ranger', 'rogue'] },
            successNextStageId: 'dragon_hoard',
            successNarrative:
              'Молниеносный рывок выводит вас из-под пламени — точный выпад сбивает дракона на базальт!',
            successRewardMultiplier: 1.25,
            failureNextStageId: 'dragon_hoard',
            failureNarrative:
              'Взрывная волна задела плечо, но зверь всё равно потерял высоту и скрылся в дыму.',
            failureHpDamage: 38,
            failureRewardMultiplier: 0.9,
          },
          {
            id: 'counterspell_inferno',
            label: 'Обратить руны вулкана против самого дракона',
            description: 'Проверка Интеллекта (DC 30) · Бонус для Мага и Некроманта',
            check: { stat: 'intellect', dc: 30, favoredClasses: ['mage', 'necromancer'] },
            successNextStageId: 'dragon_hoard',
            successNarrative:
              'Синяя дуга арканы рассекает огонь пополам! Древний ящер с рыком взмывает прочь.',
            successRewardMultiplier: 1.25,
            failureNextStageId: 'dragon_hoard',
            failureNarrative:
              'Заклинание едва выдержало напор лавы, оставив ожоги, но путь к сокровищнице открыт.',
            failureHpDamage: 40,
            failureRewardMultiplier: 0.9,
          },
        ],
      },
      dragon_hoard: {
        id: 'dragon_hoard',
        title: 'Алтарь Пепельной Чешуи',
        narrative:
          'На раскалённом алтаре осталась целая сияющая чешуя дракона и сундук древнего короля. Выберите, как завершить легенду.',
        choices: [
          {
            id: 'claim_legendary_relic',
            label: 'Забрать Чешую Пепельного Дракона и вернуться триумфатором',
            description: 'Завершить поход и получить легендарную награду для сайта',
            successNextStageId: null,
            successNarrative:
              'Весть о вашей победе облетает весь клуб! Чешуя Пепельного Дракона и легендарный трофей — ваши.',
            successRewardMultiplier: 1.0,
          },
        ],
      },
    },
    rewards: {
      xp: 480,
      gold: 290,
      siteCoins: 12,
      rpgItemIds: ['dragon_heart_pendant'],
      siteInventoryItemId: 'idle_relic_dragon_scale',
    },
  },
  ...NEW_YEAR_GNOME_QUESTS,
  ...TALISMAN_STORY_QUESTS,
];

export const RPG_QUEST_MAP: Readonly<Record<string, QuestDefinition>> = Object.fromEntries(
  RPG_QUEST_LIST.map((q) => [q.id, q])
);

export function getQuestById(id: string): QuestDefinition | undefined {
  return RPG_QUEST_MAP[id];
}

/** Returns all prerequisite quest IDs (combining legacy single `prerequisiteQuestId` and `prerequisiteQuestIds`). */
export function getQuestPrerequisiteIds(
  quest: Pick<QuestDefinition, 'prerequisiteQuestId' | 'prerequisiteQuestIds'>
): string[] {
  const result: string[] = [];
  if (quest.prerequisiteQuestId) {
    result.push(quest.prerequisiteQuestId);
  }
  if (quest.prerequisiteQuestIds?.length) {
    for (const id of quest.prerequisiteQuestIds) {
      if (id && !result.includes(id)) {
        result.push(id);
      }
    }
  }
  return result;
}

/** Checks whether all prerequisite quests for `quest` are present in `completedIds`. */
export function areQuestPrerequisitesMet(
  quest: Pick<QuestDefinition, 'prerequisiteQuestId' | 'prerequisiteQuestIds'>,
  completedIds: ReadonlySet<string> | readonly string[]
): boolean {
  const prereqs = getQuestPrerequisiteIds(quest);
  if (prereqs.length === 0) return true;
  if (Array.isArray(completedIds)) {
    return prereqs.every((id) => completedIds.includes(id));
  }
  const set = completedIds as ReadonlySet<string>;
  return prereqs.every((id) => set.has(id));
}

