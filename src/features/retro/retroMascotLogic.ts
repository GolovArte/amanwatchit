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
