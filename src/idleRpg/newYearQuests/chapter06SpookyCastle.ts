import type { QuestDefinition } from '../../types/idleRpg.ts';

// =========================================================================
// ГЛАВА 6 (ФИНАЛЬНАЯ, ЧАСТЬ 1): ЗАПЕРТАЯ ДВЕРЬ, ЖУТКИЙ ЗАМОК И ЗНАКОМЫЙ ЗАЛ
// =========================================================================
export const CHAPTER_06_SPOOKY_CASTLE: QuestDefinition = {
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
          audioUrl: '/assets/aistudio/spooky_castle_foyer_dialogue_line_01_detective_iris_7426d143.ogg',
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
          audioUrl: '/assets/aistudio/spooky_castle_foyer_dialogue_line_03_manya_f2f747d7.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Тс-с-с! Слышите?! В соседней комнате за той приоткрытой дверью кто-то ходит! Мелкие шаги, возня и приглушённый смешок…',
          audioUrl: '/assets/aistudio/spooky_castle_foyer_dialogue_line_04_detective_iris_0bc98a5a.ogg',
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
          audioUrl: '/assets/aistudio/mirrored_den_aman_reveal_line_02_detective_iris_5290d726.ogg',
        },
        {
          npcId: 'manya',
          speaker: 'Маня',
          speakerRole: 'npc',
          text: 'Мяу?! Трактирщик?! Ты как сюда раньше нас телепортировался, ещё и без подноса с элем?!',
          audioUrl: '/assets/aistudio/mirrored_den_aman_reveal_line_03_manya_911a569d.ogg',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'villain',
          text: 'Приветствую, друзья. Честно говоря, я очень надеялся, что вы всё-таки окажетесь здесь и попробуете меня остановить. Иначе весь этот новогодний детектив вышел бы скучноватым.',
          audioUrl: '/assets/aistudio/mirrored_den_aman_reveal_line_04_aman_37a9f8b1.ogg',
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
          audioUrl: '/assets/aistudio/mirrored_den_aman_reveal_line_06_aman_4bab4d48.ogg',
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
          audioUrl: '/assets/aistudio/before_boss_cliffhanger_line_01_manya_d3b5c52f.ogg',
        },
        {
          npcId: 'aman',
          speaker: 'Aman',
          speakerRole: 'villain',
          text: 'Отличная разминка! Право слово, вы даже превзошли ожидания. Догоняйте — вверху вид гораздо интереснее, чем у этого камина.',
          audioUrl: '/assets/aistudio/before_boss_cliffhanger_line_02_aman_61a6d325.ogg',
        },
        {
          npcId: 'detective_iris',
          speaker: 'Айрис',
          speakerRole: 'npc',
          text: 'Эй! Стой! Смотрите — он шагнул прямо в тайный проход в стене и исчез! Вот же театрал!',
          audioUrl: '/assets/aistudio/before_boss_cliffhanger_line_03_detective_iris_e1761c64.ogg',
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
};
