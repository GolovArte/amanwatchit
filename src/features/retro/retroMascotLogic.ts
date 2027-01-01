import type { RetroPlatform } from './emulatorConfig';

export type RetroMascotFilter = RetroPlatform | 'all';
export type RetroMascotCharacter = 'snezhok' | 'ugolyok';

function pickLine(pool: readonly string[], random01 = Math.random()): string {
  if (pool.length === 0) return '';
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(random01) ? random01 : 0));
  return pool[Math.floor(clamped * pool.length)] ?? pool[0];
}

const PLATFORM_LINES: Record<
  RetroMascotFilter,
  { snezhok: readonly string[]; ugolyok: readonly string[] }
> = {
  all: {
    snezhok: [
      'Вся ретро-полка открыта! Какой картридж вставляем первым?',
      'Геймпад наготове! Я болею за твоё прохождение!',
    ],
    ugolyok: [
      'Классика не прощает слабых. Посмотрим, на что ты способен.',
      'Картриджи и диски на месте — проверяю твой скилл.',
    ],
  },
  NES: {
    snezhok: [
      '8-битная магия! Подула на картридж — точно запустится!',
      'NES — классика на все времена! Жми «Играть»!',
    ],
    ugolyok: [
      'NES не знает жалости и автосохранений. Настоящая проверка нервов.',
      'Две кнопки и крестовина — а сложности больше, чем в современных RPG.',
    ],
  },
  SNES: {
    snezhok: [
      '16 бит и тёплый пиксель-арт SNES! Обожаю этот звук!',
      'Золотая эпоха 16-битных приключений!',
    ],
    ugolyok: [
      'SNES — выбор ценителей. Надеюсь, не будешь злоупотреблять сейвстейтами.',
      'Шесть кнопок и великие саундтреки. Уважаю.',
    ],
  },
  'Sega Mega Drive': {
    snezhok: [
      'Sega Mega Drive! Готовимся разгоняться на полную!',
      'Этот фирменный басовый чиптюн ни с чем не перепутаешь!',
    ],
    ugolyok: [
      'Mega Drive — скорость, драйв и никакой пощады на боссах.',
      'Проверим, помнят ли твои пальцы старые комбо.',
    ],
  },
  'Game Boy / Color': {
    snezhok: [
      'Карманная классика! Даже фонарик на экран не нужен!',
      'Уютный Game Boy — идеально для пары партий!',
    ],
    ugolyok: [
      'Четыре оттенка, но затягивает намертво. Одобряю.',
      'Компактный формат, серьёзные рекорды.',
    ],
  },
  GBA: {
    snezhok: [
      'Game Boy Advance — сочные спрайты прямо в браузере!',
      'На GBA столько шедевров — глаза разбегаются!',
    ],
    ugolyok: [
      'GBA держит планку спустя десятилетия. Отличный выбор.',
      'Портативная классика с шикарной пиксельной анимацией.',
    ],
  },
  'Nintendo 64': {
    snezhok: [
      'Nintendo 64! Первое настоящее 3D, серые картриджи и незабываемый замок Пич!',
      'Готовь аналоговый стик и жёлтые кнопки C — впереди великие приключения!',
    ],
    ugolyok: [
      '64 бита, три рукоятки и никакой пощады в GoldenEye и Mario Kart.',
      'Ядро N64 серьёзное — лучше запускать на ПК или хорошем устройстве с геймпадом.',
    ],
  },
  PS1: {
    snezhok: [
      'PlayStation 1! Слышишь этот легендарный звук запуска диска?!',
      'CD-образы в формате .chd готовы к бою!',
    ],
    ugolyok: [
      'Раннее 3D и великие шедевры PS1. Только не забудь сохранить карту памяти.',
      'Первая PlayStation — тут начинается тяжёлая артиллерия.',
    ],
  },
  'Neo Geo': {
    snezhok: [
      'Настоящий аркадный автомат SNK Neo Geo! Готовь жетоны!',
      'Огромные картриджи AES и легендарные спрайты Metal Slug и KOF!',
    ],
    ugolyok: [
      'Neo Geo создан вытягивать монеты из зазевавшихся игроков. Не подведи.',
      'Аркадная классика без пощады — покажи, как держишь темп в 60 FPS.',
    ],
  },
  'Capcom Arcade': {
    snezhok: [
      'Capcom Arcade CPS! Шесть кнопок, жетон в слот — и погнали в зал игровых автоматов!',
      'Cadillacs and Dinosaurs, AvP и 3rd Strike — золотые аркадные платы Capcom на полке!',
    ],
    ugolyok: [
      'Платы CPS-1, CPS-2 и CPS-3 не прощают зевак. Готовь парирования и комбо.',
      'Один жетон — один шанс дойти до финального босса без продолжений.',
    ],
  },
  'Sega Saturn': {
    snezhok: [
      'Sega Saturn! Японские диски с красной полоской и золотая аркадная 3D-эпоха!',
      'NiGHTS, Sega Rally и Radiant Silvergun — редкие сокровища на полке!',
    ],
    ugolyok: [
      'Sega Saturn — консоль для истинных ценителей и мощного ПК.',
      'Два процессора SH-2 и культовые шмапы. Лучше запускать на десктопе.',
    ],
  },
};

export function pickRetroPlatformLine(
  who: RetroMascotCharacter,
  filter: RetroMascotFilter,
  random01 = Math.random()
): string {
  const bucket = PLATFORM_LINES[filter];
  return pickLine(who === 'ugolyok' ? bucket.ugolyok : bucket.snezhok, random01);
}

export function pickRetroClickLine(
  who: RetroMascotCharacter,
  filter: RetroMascotFilter,
  gamepadCount: number,
  random01 = Math.random()
): string {
  if (gamepadCount > 0) {
    return who === 'snezhok'
      ? 'Ого, геймпад подключён! Теперь играть ещё удобнее!'
      : 'Геймпад на месте — значит, отговорки про клавиатуру не принимаются.';
  }
  if (who === 'snezhok') {
    return pickLine(
      [
        'Хи-хи, я чур играю за второго игрока!',
        'Нажми «Играть» — и звук сразу оживёт!',
        pickRetroPlatformLine('snezhok', filter, random01),
      ],
      random01
    );
  }
  return pickLine(
    [
      'Не жми на меня, жми «Старт» в игре.',
      'Настоящий ретро-геймер проходит уровень с первой жизни.',
      pickRetroPlatformLine('ugolyok', filter, random01),
    ],
    random01
  );
}
