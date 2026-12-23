import type { QuestDefinition } from '../../types/idleRpg.ts';

// =========================================================================
// ГЛАВА 7 (ГРАНД-ФИНАЛ): БОЛЬШАЯ ОБСЕРВАТОРИЯ, ТРЕТЬЯ ЛИЧНОСТЬ И ПРОБУЖДЕНИЕ
// =========================================================================
export const CHAPTER_07_OBSERVATORY_FINALE: QuestDefinition = {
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
};
