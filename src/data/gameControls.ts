import { useEffect, useState } from 'react';
import type { EmulatorCore, RetroGameEntry, RetroPlatform } from '../features/retro/emulatorConfig';
import {
  GUEST_KEYMAP_STORAGE_KEY,
  formatKeyboardCodeLabel,
  type GuestKeyMap,
} from '../features/retro/webrtcConfig';

export const CONTROL_BUTTON_KEYS = [
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'A',
  'B',
  'X',
  'Y',
  'L',
  'R',
  'L2',
  'R2',
  'START',
  'SELECT',
] as const;

export type ControlButtonKey = (typeof CONTROL_BUTTON_KEYS)[number];

export type ControlsPlatformKey =
  | 'nes'
  | 'snes'
  | 'megadrive'
  | 'gb'
  | 'gba'
  | 'neogeo'
  | 'cps'
  | 'n64'
  | 'psx'
  | 'saturn';

export type GameControlsMap = Partial<Record<ControlButtonKey, string>>;

export const DPAD_KEYS: readonly ControlButtonKey[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'] as const;

export const RETROPAD_INDEX_TO_BUTTON_KEY: Readonly<Record<number, ControlButtonKey>> = {
  0: 'B',
  1: 'Y',
  2: 'SELECT',
  3: 'START',
  4: 'UP',
  5: 'DOWN',
  6: 'LEFT',
  7: 'RIGHT',
  8: 'A',
  9: 'X',
  10: 'L',
  11: 'R',
  12: 'L2',
  13: 'R2',
};

export const BUTTON_KEY_TO_RETROPAD_INDEX: Readonly<Record<ControlButtonKey, number>> = {
  B: 0,
  Y: 1,
  SELECT: 2,
  START: 3,
  UP: 4,
  DOWN: 5,
  LEFT: 6,
  RIGHT: 7,
  A: 8,
  X: 9,
  L: 10,
  R: 11,
  L2: 12,
  R2: 13,
};

export const VALID_CONTROL_BUTTON_SET = new Set<string>(CONTROL_BUTTON_KEYS);

export const EJS_CONTROLS_STORAGE_PREFIX = 'gameflix_ejs_controls_v1:';
export const CONTROLS_UPDATED_EVENT = 'gameflix:controls-updated';

/**
 * Default keyboard bindings (human-readable keycap labels) aligned with RetroPad indices.
 * Used as fallback whenever no custom user remapping is stored in localStorage.
 */
export const DEFAULT_KEYBOARD_BINDINGS: Readonly<Record<ControlButtonKey, string>> = {
  UP: '↑',
  DOWN: '↓',
  LEFT: '←',
  RIGHT: '→',
  B: 'Z',
  A: 'X',
  Y: 'A',
  X: 'S',
  L: 'Q',
  R: 'E',
  L2: '1',
  R2: '3',
  START: 'Enter',
  SELECT: 'Shift',
};

export interface PlatformControlsSpec {
  key: ControlsPlatformKey;
  label: string;
  dpadLabel: string;
  /** Strictly the buttons that exist on this console in display order. */
  buttons: readonly ControlButtonKey[];
  /** Console-native button badge labels (e.g. PS1 ✕/○/□/△, Neo Geo A/B/C/D, CPS LP/MP/HP/LK/MK/HK). */
  consoleLabels: Partial<Record<ControlButtonKey, string>>;
  /** Default Russian action labels when a game does not provide custom controls. */
  defaults: GameControlsMap;
}

export const PLATFORM_CONTROL_SPECS: Readonly<Record<ControlsPlatformKey, PlatformControlsSpec>> = {
  nes: {
    key: 'nes',
    label: 'NES',
    dpadLabel: 'Крестовина',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'B', 'A', 'SELECT', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      B: 'B',
      A: 'A',
      SELECT: 'Select',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх',
      DOWN: 'Вниз',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      B: 'Действие / Бег',
      A: 'Прыжок / Подтвердить',
      SELECT: 'Выбор режима',
      START: 'Старт / Пауза',
    },
  },
  snes: {
    key: 'snes',
    label: 'SNES',
    dpadLabel: 'Крестовина',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'B', 'A', 'Y', 'X', 'L', 'R', 'SELECT', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      B: 'B',
      A: 'A',
      Y: 'Y',
      X: 'X',
      L: 'L',
      R: 'R',
      SELECT: 'Select',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх',
      DOWN: 'Вниз',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      B: 'Прыжок / Подтвердить',
      A: 'Действие / Отмена',
      Y: 'Атака / Бег',
      X: 'Доп. действие / Меню',
      L: 'Левый шифт',
      R: 'Правый шифт',
      SELECT: 'Выбор',
      START: 'Старт / Пауза',
    },
  },
  megadrive: {
    key: 'megadrive',
    label: 'Sega Mega Drive',
    dpadLabel: 'Крестовина',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'Y', 'B', 'A', 'L', 'X', 'R', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      Y: 'A',
      B: 'B',
      A: 'C',
      L: 'X',
      X: 'Y',
      R: 'Z',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх',
      DOWN: 'Вниз',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      Y: 'Кнопка A (действие)',
      B: 'Кнопка B (удар / действие)',
      A: 'Кнопка C (прыжок)',
      L: 'Кнопка X (6-кн. геймпад)',
      X: 'Кнопка Y (6-кн. геймпад)',
      R: 'Кнопка Z (6-кн. геймпад)',
      START: 'Старт / Пауза',
    },
  },
  gb: {
    key: 'gb',
    label: 'Game Boy / Color',
    dpadLabel: 'Крестовина',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'B', 'A', 'SELECT', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      B: 'B',
      A: 'A',
      SELECT: 'Select',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх',
      DOWN: 'Вниз',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      B: 'Отмена / Действие',
      A: 'Подтвердить / Прыжок',
      SELECT: 'Выбор',
      START: 'Старт / Пауза',
    },
  },
  gba: {
    key: 'gba',
    label: 'GBA',
    dpadLabel: 'Крестовина',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'B', 'A', 'L', 'R', 'SELECT', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      B: 'B',
      A: 'A',
      L: 'L',
      R: 'R',
      SELECT: 'Select',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх',
      DOWN: 'Вниз',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      B: 'Атака / Отмена',
      A: 'Прыжок / Подтвердить',
      L: 'Левый шифт (L)',
      R: 'Правый шифт (R)',
      SELECT: 'Выбор',
      START: 'Старт / Пауза',
    },
  },
  neogeo: {
    key: 'neogeo',
    label: 'Neo Geo',
    dpadLabel: 'Джойстик',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'B', 'A', 'Y', 'X', 'SELECT', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      B: 'A',
      A: 'B',
      Y: 'C',
      X: 'D',
      SELECT: 'Coin',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх / Прыжок',
      DOWN: 'Вниз / Присесть',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      B: 'Кнопка A (основная атака)',
      A: 'Кнопка B (прыжок / удар)',
      Y: 'Кнопка C (сильная атака / граната)',
      X: 'Кнопка D (доп. действие)',
      SELECT: 'Монета / Coin',
      START: 'Старт / Вступить в игру',
    },
  },
  cps: {
    key: 'cps',
    label: 'Capcom Arcade',
    dpadLabel: 'Джойстик',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'Y', 'X', 'L', 'B', 'A', 'R', 'SELECT', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      Y: 'LP',
      X: 'MP',
      L: 'HP',
      B: 'LK',
      A: 'MK',
      R: 'HK',
      SELECT: 'Coin',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх',
      DOWN: 'Вниз',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      Y: 'Лёгкий удар рукой / Атака',
      X: 'Средний удар рукой',
      L: 'Сильный удар рукой',
      B: 'Лёгкий удар ногой / Прыжок',
      A: 'Средний удар ногой',
      R: 'Сильный удар ногой',
      SELECT: 'Монета / Coin',
      START: 'Старт / Вступить в игру',
    },
  },
  n64: {
    key: 'n64',
    label: 'Nintendo 64',
    dpadLabel: 'Стик / Крестовина',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'B', 'Y', 'L2', 'L', 'R', 'X', 'A', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      B: 'A',
      Y: 'B',
      L2: 'Z',
      L: 'L',
      R: 'R',
      X: 'C↑/↓',
      A: 'C←/→',
      START: 'Start',
    },
    defaults: {
      UP: 'Вперёд',
      DOWN: 'Назад',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      B: 'Прыжок / Действие (A)',
      Y: 'Атака / Отмена (B)',
      L2: 'Z-триггер (присед / прицел)',
      L: 'Левый шифт (L)',
      R: 'Правый шифт (R)',
      X: 'Кнопки C (камера ↑/↓)',
      A: 'Кнопки C (камера ←/→)',
      START: 'Старт / Пауза',
    },
  },
  psx: {
    key: 'psx',
    label: 'PlayStation 1',
    dpadLabel: 'Крестовина',
    buttons: [
      'UP',
      'DOWN',
      'LEFT',
      'RIGHT',
      'B',
      'A',
      'Y',
      'X',
      'L',
      'R',
      'L2',
      'R2',
      'SELECT',
      'START',
    ],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      B: '✕',
      A: '○',
      Y: '□',
      X: '△',
      L: 'L1',
      R: 'R1',
      L2: 'L2',
      R2: 'R2',
      SELECT: 'Select',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх',
      DOWN: 'Вниз',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      B: 'Подтвердить / Прыжок',
      A: 'Отмена / Действие',
      Y: 'Атака / Использовать',
      X: 'Меню / Доп. действие',
      L: 'Левый шифт (L1)',
      R: 'Правый шифт (R1)',
      L2: 'Левый триггер (L2)',
      R2: 'Правый триггер (R2)',
      SELECT: 'Выбор / Карта',
      START: 'Старт / Пауза',
    },
  },
  saturn: {
    key: 'saturn',
    label: 'Sega Saturn',
    dpadLabel: 'Крестовина',
    buttons: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'Y', 'B', 'A', 'L', 'X', 'R', 'L2', 'R2', 'START'],
    consoleLabels: {
      UP: '↑',
      DOWN: '↓',
      LEFT: '←',
      RIGHT: '→',
      Y: 'A',
      B: 'B',
      A: 'C',
      L: 'X',
      X: 'Y',
      R: 'Z',
      L2: 'L',
      R2: 'R',
      START: 'Start',
    },
    defaults: {
      UP: 'Вверх',
      DOWN: 'Вниз',
      LEFT: 'Влево',
      RIGHT: 'Вправо',
      Y: 'Кнопка A',
      B: 'Кнопка B',
      A: 'Кнопка C',
      L: 'Кнопка X',
      X: 'Кнопка Y',
      R: 'Кнопка Z',
      L2: 'Левый триггер (L)',
      R2: 'Правый триггер (R)',
      START: 'Старт / Пауза',
    },
  },
};

export const DEFAULT_PLATFORM_CONTROLS: Readonly<Record<ControlsPlatformKey, GameControlsMap>> = {
  nes: PLATFORM_CONTROL_SPECS.nes.defaults,
  snes: PLATFORM_CONTROL_SPECS.snes.defaults,
  megadrive: PLATFORM_CONTROL_SPECS.megadrive.defaults,
  gb: PLATFORM_CONTROL_SPECS.gb.defaults,
  gba: PLATFORM_CONTROL_SPECS.gba.defaults,
  neogeo: PLATFORM_CONTROL_SPECS.neogeo.defaults,
  cps: PLATFORM_CONTROL_SPECS.cps.defaults,
  n64: PLATFORM_CONTROL_SPECS.n64.defaults,
  psx: PLATFORM_CONTROL_SPECS.psx.defaults,
  saturn: PLATFORM_CONTROL_SPECS.saturn.defaults,
};

/**
 * Per-game custom controls keyed by `game.id`, `game.romSet`, or ROM slug.
 */
export const GAME_CONTROLS_BY_ID: Readonly<Record<string, GameControlsMap>> = {
  // === Sega Mega Drive ===
  'segamd-umk3-usa': {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Влево / Блок от ударов',
    RIGHT: 'Вправо',
    Y: 'Низкий удар рукой (LP)',
    B: 'Блок',
    A: 'Низкий удар ногой (LK)',
    L: 'Высокий удар рукой (HP)',
    X: 'Бег (Run)',
    R: 'Высокий удар ногой (HK)',
    START: 'Старт / Пауза',
  },
  umk3: {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    Y: 'Низкий удар рукой (LP)',
    B: 'Блок',
    A: 'Низкий удар ногой (LK)',
    L: 'Высокий удар рукой (HP)',
    X: 'Бег (Run)',
    R: 'Высокий удар ногой (HK)',
    START: 'Старт / Пауза',
  },
  'segamd-sonic-demo': {
    UP: 'Посмотреть вверх',
    DOWN: 'Присесть / Клубок на бегу',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    Y: 'Прыжок / Спин-дэш (↓ + кнопка)',
    B: 'Прыжок / Спин-дэш',
    A: 'Прыжок / Спин-дэш',
    START: 'Старт / Пауза',
  },
  sonic2: {
    UP: 'Посмотреть вверх',
    DOWN: 'Присесть / Клубок на бегу',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    Y: 'Прыжок / Спин-дэш (↓ + кнопка)',
    B: 'Прыжок / Спин-дэш',
    A: 'Прыжок / Спин-дэш',
    START: 'Старт / Пауза',
  },

  // === NES ===
  'nes-battle-city-demo': {
    UP: 'Ехать вверх',
    DOWN: 'Ехать вниз',
    LEFT: 'Ехать влево',
    RIGHT: 'Ехать вправо',
    A: 'Выстрел',
    B: 'Быстрый выстрел (турбо)',
    SELECT: 'Выбор режима (1P / 2P / Редактор)',
    START: 'Старт / Пауза',
  },
  'battle-city': {
    UP: 'Ехать вверх',
    DOWN: 'Ехать вниз',
    LEFT: 'Ехать влево',
    RIGHT: 'Ехать вправо',
    A: 'Выстрел',
    B: 'Быстрый выстрел (турбо)',
    SELECT: 'Выбор режима',
    START: 'Старт / Пауза',
  },
  contra: {
    UP: 'Прицел вверх',
    DOWN: 'Лечь / Спрыгнуть вниз',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    B: 'Выстрел',
    A: 'Прыжок',
    SELECT: 'Выбор (1P / 2P)',
    START: 'Старт / Пауза',
  },
  'super-mario-bros': {
    UP: 'Вход в трубу / дверь',
    DOWN: 'Присесть / В трубу',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    B: 'Ускорение / Огненный шар',
    A: 'Прыжок / Плавание',
    SELECT: 'Выбор (1P / 2P)',
    START: 'Старт / Пауза',
  },

  // === SNES ===
  'snes-chrono-demo': {
    UP: 'Прицел вверх / Дверь',
    DOWN: 'Присесть / Морфошар (дважды)',
    LEFT: 'Движение влево',
    RIGHT: 'Движение вправо',
    B: 'Прыжок',
    A: 'Бег / Ускорение',
    Y: 'Выстрел',
    X: 'Сброс выбора оружия',
    L: 'Прицел по диагонали вниз',
    R: 'Прицел по диагонали вверх',
    SELECT: 'Переключение ракет и бомб',
    START: 'Карта и экипировка',
  },
  'super-metroid': {
    UP: 'Прицел вверх',
    DOWN: 'Присесть / Морфошар',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    B: 'Прыжок',
    A: 'Бег / Ускорение',
    Y: 'Выстрел',
    X: 'Сброс выбора оружия',
    L: 'Прицел по диагонали вниз',
    R: 'Прицел по диагонали вверх',
    SELECT: 'Переключение ракет и бомб',
    START: 'Карта и экипировка',
  },

  // === Game Boy / Color ===
  'gb-tetris-demo': {
    UP: 'Выбор в меню',
    DOWN: 'Ускорить падение фигуры',
    LEFT: 'Сдвинуть фигуру влево',
    RIGHT: 'Сдвинуть фигуру вправо',
    A: 'Поворот по часовой стрелке',
    B: 'Поворот против часовой',
    SELECT: 'Выбор режима / мелодии',
    START: 'Старт / Пауза',
  },
  tetris: {
    UP: 'Выбор в меню',
    DOWN: 'Ускорить падение фигуры',
    LEFT: 'Сдвинуть влево',
    RIGHT: 'Сдвинуть вправо',
    A: 'Поворот по часовой',
    B: 'Поворот против часовой',
    SELECT: 'Выбор режима',
    START: 'Старт / Пауза',
  },

  // === Game Boy Advance ===
  'gba-metroid-fusion-demo': {
    UP: 'Прицел вверх',
    DOWN: 'Присесть / Морфошар',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    A: 'Прыжок',
    B: 'Выстрел',
    L: 'Прицел по диагонали',
    R: 'Зажать: переключить на ракеты',
    SELECT: 'Переключение режима оружия',
    START: 'Карта и цели миссии',
  },
  'metroid-fusion': {
    UP: 'Прицел вверх',
    DOWN: 'Присесть / Морфошар',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    A: 'Прыжок',
    B: 'Выстрел',
    L: 'Прицел по диагонали',
    R: 'Зажать: режим ракет',
    SELECT: 'Переключение оружия',
    START: 'Карта и цели',
  },

  // === PlayStation 1 ===
  'ps1-symphony-demo': {
    UP: 'Вверх / Вход / Доп. оружие (↑ + □)',
    DOWN: 'Присесть / Подкат (↓ + ✕)',
    LEFT: 'Движение влево',
    RIGHT: 'Движение вправо',
    B: 'Прыжок',
    Y: 'Атака левой рукой',
    A: 'Атака правой рукой',
    X: 'Отскок назад (Backdash)',
    L: 'Облик тумана',
    R: 'Облик летучей мыши',
    L2: 'Облик волка',
    R2: 'Особый приём / предмет',
    SELECT: 'Карта замка',
    START: 'Инвентарь и экипировка',
  },

  // === Neo Geo (Arcade FBNeo) ===
  'neogeo-mslug': {
    UP: 'Прицел вверх',
    DOWN: 'Присесть / Прицел вниз в прыжке',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    B: 'Выстрел / Нож вблизи',
    A: 'Прыжок',
    Y: 'Бросить гранату',
    X: 'Катапультироваться из танка',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  mslug: {
    UP: 'Прицел вверх',
    DOWN: 'Присесть / Прицел вниз в прыжке',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    B: 'Выстрел / Нож вблизи',
    A: 'Прыжок',
    Y: 'Бросить гранату',
    X: 'Катапультироваться из танка',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  mslug2: {
    UP: 'Прицел вверх',
    DOWN: 'Присесть',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    B: 'Выстрел / Нож вблизи',
    A: 'Прыжок',
    Y: 'Бросить гранату',
    X: 'Выйти из техники',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  mslugx: {
    UP: 'Прицел вверх',
    DOWN: 'Присесть',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    B: 'Выстрел / Нож вблизи',
    A: 'Прыжок',
    Y: 'Бросить гранату',
    X: 'Выйти из техники',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  mslug3: {
    UP: 'Прицел вверх',
    DOWN: 'Присесть',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    B: 'Выстрел / Нож вблизи',
    A: 'Прыжок',
    Y: 'Бросить гранату',
    X: 'Выйти из техники',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  'neogeo-kof98': {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    B: 'Лёгкий удар рукой',
    A: 'Лёгкий удар ногой',
    Y: 'Сильный удар рукой / Бросок',
    X: 'Сильный удар ногой',
    SELECT: 'Монета / Coin',
    START: 'Старт / Насмешка',
  },
  kof98: {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    B: 'Лёгкий удар рукой',
    A: 'Лёгкий удар ногой',
    Y: 'Сильный удар рукой / Бросок',
    X: 'Сильный удар ногой',
    SELECT: 'Монета / Coin',
    START: 'Старт / Насмешка',
  },
  'neogeo-samsho2': {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    B: 'Лёгкий удар оружием',
    A: 'Средний удар оружием',
    Y: 'Лёгкий пинок (A+B — сильный удар)',
    X: 'Сильный пинок / Подсечка',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },
  samsho2: {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    B: 'Лёгкий удар оружием',
    A: 'Средний удар оружием',
    Y: 'Лёгкий пинок (A+B — сильный удар)',
    X: 'Сильный пинок / Подсечка',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },
  'neogeo-garou': {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    B: 'Лёгкий удар рукой',
    A: 'Лёгкий удар ногой',
    Y: 'Сильный удар рукой',
    X: 'Сильный удар ногой (A+B — финт)',
    SELECT: 'Монета / Coin',
    START: 'Старт / Насмешка',
  },
  garou: {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    B: 'Лёгкий удар рукой',
    A: 'Лёгкий удар ногой',
    Y: 'Сильный удар рукой',
    X: 'Сильный удар ногой (A+B — финт)',
    SELECT: 'Монета / Coin',
    START: 'Старт / Насмешка',
  },

  // === Capcom Arcade (CPS-1 / CPS-2 / CPS-3) ===
  'cps-cadillacs-and-dinosaurs': {
    UP: 'Вверх по арене',
    DOWN: 'Вниз по арене',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    Y: 'Удар / Поднять оружие',
    B: 'Прыжок',
    X: 'Спецудар (тратит часть HP)',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  dino: {
    UP: 'Вверх по арене',
    DOWN: 'Вниз по арене',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    Y: 'Удар / Поднять оружие',
    B: 'Прыжок',
    X: 'Спецудар (тратит часть HP)',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  'cps-alien-vs-predator': {
    UP: 'Вверх по арене',
    DOWN: 'Вниз по арене',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    Y: 'Ближний бой / Поднять предмет',
    B: 'Прыжок',
    X: 'Выстрел из оружия',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  avsp: {
    UP: 'Вверх по арене',
    DOWN: 'Вниз по арене',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    Y: 'Ближний бой / Поднять предмет',
    B: 'Прыжок',
    X: 'Выстрел из оружия',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  'cps-dd-shadow-over-mystara': {
    UP: 'Вверх по арене',
    DOWN: 'Вниз по арене',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    Y: 'Атака / Поднять предмет',
    B: 'Прыжок',
    X: 'Применить предмет или магию',
    A: 'Колесо предметов и заклинаний',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  ddsom: {
    UP: 'Вверх по арене',
    DOWN: 'Вниз по арене',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    Y: 'Атака / Поднять предмет',
    B: 'Прыжок',
    X: 'Применить предмет или магию',
    A: 'Колесо предметов и заклинаний',
    SELECT: 'Монета / Coin',
    START: 'Старт / Вступить в игру',
  },
  'cps-marvel-vs-capcom': {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    Y: 'Лёгкий удар рукой',
    X: 'Средний удар рукой',
    L: 'Сильный удар рукой',
    B: 'Лёгкий удар ногой',
    A: 'Средний удар ногой',
    R: 'Сильный удар ногой',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },
  mvsc: {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    Y: 'Лёгкий удар рукой',
    X: 'Средний удар рукой',
    L: 'Сильный удар рукой',
    B: 'Лёгкий удар ногой',
    A: 'Средний удар ногой',
    R: 'Сильный удар ногой',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },
  'cps-street-fighter-iii-3rd-strike': {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд / Парирование',
    Y: 'Лёгкий удар рукой',
    X: 'Средний удар рукой',
    L: 'Сильный удар рукой',
    B: 'Лёгкий удар ногой',
    A: 'Средний удар ногой',
    R: 'Сильный удар ногой',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },
  sfiii3: {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд / Парирование',
    Y: 'Лёгкий удар рукой',
    X: 'Средний удар рукой',
    L: 'Сильный удар рукой',
    B: 'Лёгкий удар ногой',
    A: 'Средний удар ногой',
    R: 'Сильный удар ногой',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },
  'cps-jojo-heritage-for-the-future': {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    Y: 'Лёгкая атака',
    X: 'Средняя атака',
    L: 'Сильная атака',
    B: 'Вызвать / убрать Стенд (Stand)',
    A: 'Рывок / Уклонение',
    R: 'Суперкомбо (3 атаки)',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },
  jojoba: {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    Y: 'Лёгкая атака',
    X: 'Средняя атака',
    L: 'Сильная атака',
    B: 'Вызвать / убрать Стенд (Stand)',
    A: 'Рывок / Уклонение',
    R: 'Суперкомбо (3 атаки)',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },
  jojoban: {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад / Блок',
    RIGHT: 'Вперёд',
    Y: 'Лёгкая атака',
    X: 'Средняя атака',
    L: 'Сильная атака',
    B: 'Вызвать / убрать Стенд (Stand)',
    A: 'Рывок / Уклонение',
    R: 'Суперкомбо (3 атаки)',
    SELECT: 'Монета / Coin',
    START: 'Старт / Пауза',
  },

  // === Nintendo 64 ===
  'n64-super-mario-64': {
    UP: 'Бег вперёд',
    DOWN: 'Бег назад',
    LEFT: 'Бег влево',
    RIGHT: 'Бег вправо',
    B: 'Прыжок / Плавание',
    Y: 'Удар / Захват / Бросок',
    L2: 'Присесть / Удар в падении',
    R: 'Режим камеры (Марио / Лакиту)',
    X: 'Приблизить / отдалить камеру',
    A: 'Поворот камеры',
    START: 'Пауза и звёзды',
  },
  'n64-mario-kart-64': {
    UP: 'Вперёд / Цель',
    DOWN: 'Назад',
    LEFT: 'Поворот влево',
    RIGHT: 'Поворот вправо',
    B: 'Газ',
    Y: 'Тормоз / Задний ход',
    L2: 'Использовать предмет',
    R: 'Прыжок и дрифт',
    L: 'Вкл / выкл музыку',
    X: 'Вид камеры / мини-карта',
    START: 'Пауза',
  },
  'n64-goldeneye-007': {
    UP: 'Шаг вперёд',
    DOWN: 'Шаг назад',
    LEFT: 'Поворот влево',
    RIGHT: 'Поворот вправо',
    L2: 'Выстрел',
    B: 'Смена оружия',
    Y: 'Действие / Перезарядка',
    R: 'Точное прицеливание',
    A: 'Стрейф влево / вправо',
    X: 'Взгляд вверх / вниз',
    START: 'Часы-меню и задания',
  },
  'n64-zelda-ocarina-of-time': {
    UP: 'Вперёд',
    DOWN: 'Назад',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    B: 'Действие / Кувырок / Разговор',
    Y: 'Удар мечом',
    L2: 'Захват цели (Z-Targeting)',
    R: 'Щит',
    L: 'Показать / скрыть карту',
    X: 'Нави / Вид от 1-го лица',
    A: 'Предметы на кнопках C',
    START: 'Инвентарь и карта',
  },
  'n64-super-smash-bros': {
    UP: 'Вверх / Прыжок',
    DOWN: 'Присесть / Спуститься',
    LEFT: 'Движение влево',
    RIGHT: 'Движение вправо',
    B: 'Обычная атака / Смэш',
    Y: 'Спецприём',
    L2: 'Щит / Блок',
    R: 'Захват противника',
    L: 'Насмешка',
    X: 'Прыжок',
    START: 'Пауза',
  },
  'n64-banjo-kazooie': {
    UP: 'Вперёд',
    DOWN: 'Назад',
    LEFT: 'Влево',
    RIGHT: 'Вправо',
    B: 'Прыжок / Взмах крыльев',
    Y: 'Удар / Кувырок',
    L2: 'Присесть / Стойка Казуи',
    R: 'Центрировать камеру',
    X: 'Вид от 1-го лица / Яйца',
    A: 'Поворот камеры',
    START: 'Пауза',
  },

  // === Sega Saturn ===
  'saturn-nights-into-dreams': {
    UP: 'Полёт вверх',
    DOWN: 'Полёт вниз',
    LEFT: 'Полёт влево',
    RIGHT: 'Полёт вправо',
    Y: 'Ускорение (Drill Dash)',
    B: 'Ускорение / Паралуп',
    A: 'Ускорение / Захват',
    L2: 'Акробатический трюк (влево)',
    R2: 'Акробатический трюк (вправо)',
    START: 'Старт / Пауза',
  },
  'saturn-virtua-fighter-2': {
    UP: 'Прыжок',
    DOWN: 'Присесть',
    LEFT: 'Назад',
    RIGHT: 'Вперёд',
    Y: 'Защита / Блок (Guard)',
    B: 'Удар рукой (Punch)',
    A: 'Удар ногой (Kick)',
    L: 'Бросок (P + G)',
    X: 'Комбо-удар (P + K)',
    R: 'Защита + нога (K + G)',
    START: 'Старт / Пауза',
  },
  'saturn-sega-rally': {
    UP: 'Вверх в меню',
    DOWN: 'Вниз в меню',
    LEFT: 'Руль влево',
    RIGHT: 'Руль вправо',
    B: 'Газ',
    Y: 'Тормоз',
    A: 'Смена камеры',
    L2: 'Понизить передачу',
    R2: 'Повысить передачу',
    START: 'Старт / Пауза',
  },
  'saturn-radiant-silvergun': {
    UP: 'Корабль вверх',
    DOWN: 'Корабль вниз',
    LEFT: 'Корабль влево',
    RIGHT: 'Корабль вправо',
    Y: 'Пулемёт (Vulcan)',
    B: 'Самонаводящийся лазер (Homing)',
    A: 'Разбросной выстрел (Spread)',
    L: 'Плазменный луч (A + B)',
    X: 'Энергомеч (B + C)',
    R: 'Самонаводящаяся плазма (A + C)',
    L2: 'Гипермеч (A + B + C)',
    START: 'Старт / Пауза',
  },
};

export function resolveControlsPlatformKey(
  platform?: RetroPlatform | string,
  core?: EmulatorCore | string
): ControlsPlatformKey {
  const p = String(platform ?? '')
    .trim()
    .toLowerCase();
  if (p === 'nes') return 'nes';
  if (p === 'snes') return 'snes';
  if (p === 'sega mega drive' || p === 'segamd' || p === 'megadrive' || p === 'genesis') {
    return 'megadrive';
  }
  if (p === 'game boy / color' || p === 'gb' || p === 'gbc') return 'gb';
  if (p === 'gba' || p === 'game boy advance') return 'gba';
  if (p === 'neo geo' || p === 'neogeo') return 'neogeo';
  if (p === 'capcom arcade' || p === 'cps' || p === 'cps1' || p === 'cps2' || p === 'cps3') {
    return 'cps';
  }
  if (p === 'nintendo 64' || p === 'n64') return 'n64';
  if (p === 'ps1' || p === 'psx' || p === 'playstation 1' || p === 'playstation') return 'psx';
  if (p === 'sega saturn' || p === 'segasaturn' || p === 'saturn') return 'saturn';

  const c = String(core ?? '')
    .trim()
    .toLowerCase();
  if (c === 'nes') return 'nes';
  if (c === 'snes') return 'snes';
  if (c === 'segamd') return 'megadrive';
  if (c === 'gb') return 'gb';
  if (c === 'gba') return 'gba';
  if (c === 'n64') return 'n64';
  if (c === 'psx') return 'psx';
  if (c === 'segasaturn') return 'saturn';
  if (c === 'fbneo') return 'neogeo';
  return 'snes';
}

export interface ResolvedControlEntry {
  button: ControlButtonKey;
  consoleLabel: string;
  action: string;
  isDpad: boolean;
  /** True when the description comes from an explicit per-game profile (`game.controls` or `GAME_CONTROLS_BY_ID`), false when falling back to platform defaults. */
  isCustomAction: boolean;
}

export interface ResolvedGameControls {
  platformKey: ControlsPlatformKey;
  platformLabel: string;
  dpadLabel: string;
  hasCustomDescriptions: boolean;
  dpad: ResolvedControlEntry[];
  actions: ResolvedControlEntry[];
}

function extractRomStem(romPath?: string): string {
  if (!romPath) return '';
  const clean = romPath.split(/[?#]/)[0];
  const file = clean.split('/').pop() ?? '';
  return file.replace(/\.[^.]+$/, '').trim().toLowerCase();
}

function sanitizeCustomControlsRecord(
  raw?: Record<string, string> | null
): GameControlsMap | null {
  if (!raw || typeof raw !== 'object') return null;
  const cleaned: GameControlsMap = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    const upper = k.trim().toUpperCase();
    if (!VALID_CONTROL_BUTTON_SET.has(upper)) continue;
    const text = typeof v === 'string' ? v.trim() : '';
    if (!text) continue;
    cleaned[upper as ControlButtonKey] = text;
    count += 1;
  }
  return count > 0 ? cleaned : null;
}

/**
 * Resolves the exact list of D-pad and action buttons to display for a game:
 * - Strictly respects the platform's available buttons (no extra buttons for NES/GB/GBA/etc.)
 * - Uses per-game custom descriptions from `game.controls` (DB/catalog) -> `GAME_CONTROLS_BY_ID` -> platform defaults
 */
export function resolveGameControls(
  game: Pick<RetroGameEntry, 'id' | 'platform' | 'core' | 'romSet' | 'romPath' | 'controls'>
): ResolvedGameControls {
  const platformKey = resolveControlsPlatformKey(game.platform, game.core);
  const spec = PLATFORM_CONTROL_SPECS[platformKey];

  const idKey = (game.id || '').trim().toLowerCase();
  const romSetKey = (game.romSet || '').trim().toLowerCase();
  const romStemKey = extractRomStem(game.romPath);

  const presetControls =
    GAME_CONTROLS_BY_ID[idKey] ??
    (romSetKey ? GAME_CONTROLS_BY_ID[romSetKey] : undefined) ??
    (romStemKey ? GAME_CONTROLS_BY_ID[romStemKey] : undefined) ??
    null;

  const customControls = sanitizeCustomControlsRecord(game.controls);
  const hasCustomDescriptions = Boolean(customControls || presetControls);

  const dpad: ResolvedControlEntry[] = [];
  const actions: ResolvedControlEntry[] = [];

  // Check whether the preset defines its own subset of non-dpad buttons (e.g. 3-button Sonic or 3-button CPS beat-em-up)
  const presetHasActionButtons = Boolean(
    presetControls &&
      Object.keys(presetControls).some(
        (key) => !DPAD_KEYS.includes(key as ControlButtonKey) && key !== 'START' && key !== 'SELECT'
      )
  );

  for (const btn of spec.buttons) {
    const isDpad = DPAD_KEYS.includes(btn);
    const consoleLabel = spec.consoleLabels[btn] ?? btn;

    if (isDpad) {
      const fromExplicit = customControls?.[btn] ?? presetControls?.[btn];
      const action = fromExplicit ?? spec.defaults[btn];
      if (action) {
        dpad.push({
          button: btn,
          consoleLabel,
          action,
          isDpad: true,
          isCustomAction: Boolean(fromExplicit),
        });
      }
      continue;
    }

    const fromCustom = customControls?.[btn];
    const fromPreset = presetControls?.[btn];
    const fromDefault = spec.defaults[btn];

    let action: string | undefined;
    let isCustomAction = false;
    if (fromCustom) {
      action = fromCustom;
      isCustomAction = true;
    } else if (fromPreset) {
      action = fromPreset;
      isCustomAction = true;
    } else if (presetHasActionButtons && btn !== 'START' && btn !== 'SELECT') {
      // Skip unused face/shoulder buttons when a curated game profile explicitly documents the active buttons
      action = undefined;
    } else {
      action = fromDefault;
    }

    if (action) {
      actions.push({ button: btn, consoleLabel, action, isDpad: false, isCustomAction });
    }
  }

  return {
    platformKey,
    platformLabel: spec.label,
    dpadLabel: spec.dpadLabel,
    hasCustomDescriptions,
    dpad,
    actions,
  };
}

const KEYCODE_TO_LABEL: Readonly<Record<number, string>> = {
  8: 'Backspace',
  9: 'Tab',
  13: 'Enter',
  16: 'Shift',
  17: 'Ctrl',
  18: 'Alt',
  27: 'Esc',
  32: 'Пробел',
  33: 'PgUp',
  34: 'PgDn',
  35: 'End',
  36: 'Home',
  37: '←',
  38: '↑',
  39: '→',
  40: '↓',
  45: 'Ins',
  46: 'Del',
  186: ';',
  187: '=',
  188: ',',
  189: '-',
  190: '.',
  191: '/',
  192: '`',
  219: '[',
  220: '\\',
  221: ']',
  222: "'",
};

/**
 * Formats any keyboard binding representation (KeyboardEvent.code, numeric keyCode, or EmulatorJS key name)
 * into a compact keycap label (e.g. "Z", "X", "↑", "Enter", "Shift").
 */
export function formatKeyBindingLabel(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const code = Math.trunc(raw);
    if (KEYCODE_TO_LABEL[code]) return KEYCODE_TO_LABEL[code];
    if (code >= 65 && code <= 90) return String.fromCharCode(code);
    if (code >= 48 && code <= 57) return String.fromCharCode(code);
    if (code >= 96 && code <= 105) return `Num${code - 96}`;
    if (code >= 112 && code <= 123) return `F${code - 111}`;
    return null;
  }

  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    return formatKeyBindingLabel(Number(trimmed));
  }

  // KeyboardEvent.code formats (KeyZ, Digit1, ArrowUp, ShiftRight, etc.)
  if (
    trimmed.startsWith('Key') ||
    trimmed.startsWith('Digit') ||
    trimmed.startsWith('Arrow') ||
    trimmed.startsWith('Shift') ||
    trimmed.startsWith('Control') ||
    trimmed === 'Enter' ||
    trimmed === 'Space' ||
    trimmed === 'Backspace' ||
    trimmed === 'Tab'
  ) {
    const formatted = formatKeyboardCodeLabel(trimmed);
    if (formatted === 'R-Shift' || formatted === 'L-Shift') return 'Shift';
    if (formatted === 'R-Ctrl' || formatted === 'L-Ctrl') return 'Ctrl';
    return formatted;
  }

  const lower = trimmed.toLowerCase();
  const ejsAliases: Record<string, string> = {
    'up arrow': '↑',
    'down arrow': '↓',
    'left arrow': '←',
    'right arrow': '→',
    up: '↑',
    down: '↓',
    left: '←',
    right: '→',
    enter: 'Enter',
    return: 'Enter',
    shift: 'Shift',
    'left shift': 'Shift',
    'right shift': 'Shift',
    ctrl: 'Ctrl',
    control: 'Ctrl',
    'left ctrl': 'Ctrl',
    'right ctrl': 'Ctrl',
    alt: 'Alt',
    space: 'Пробел',
    'space bar': 'Пробел',
    ' ': 'Пробел',
    backspace: 'Backspace',
    tab: 'Tab',
    escape: 'Esc',
    esc: 'Esc',
  };
  if (ejsAliases[lower]) return ejsAliases[lower];
  if (trimmed.length === 1) return trimmed.toUpperCase();
  return trimmed.slice(0, 10);
}

function applyRawControlSlotObject(
  target: Record<ControlButtonKey, string>,
  slotObj: unknown
): boolean {
  if (!slotObj || typeof slotObj !== 'object') return false;
  const record = slotObj as Record<string, unknown>;
  let appliedAny = false;

  for (const [k, rawVal] of Object.entries(record)) {
    let btnKey: ControlButtonKey | undefined;
    const upper = k.toUpperCase();
    if (VALID_CONTROL_BUTTON_SET.has(upper)) {
      btnKey = upper as ControlButtonKey;
    } else if (/^\d+$/.test(k)) {
      btnKey = RETROPAD_INDEX_TO_BUTTON_KEY[Number(k)];
    }
    if (!btnKey) continue;

    let rawBinding: unknown = rawVal;
    if (rawVal && typeof rawVal === 'object' && 'value' in (rawVal as Record<string, unknown>)) {
      rawBinding = (rawVal as Record<string, unknown>).value;
    }
    const label = formatKeyBindingLabel(rawBinding);
    if (label) {
      target[btnKey] = label;
      appliedAny = true;
    }
  }
  return appliedAny;
}

function tryReadEjsNativeStorage(
  core: string | undefined,
  target: Record<ControlButtonKey, string>
): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;

  const candidateKeys: string[] = [];
  if (core) {
    candidateKeys.push(
      `ejs-${core}-settings`,
      `ejs_${core}_settings`,
      `ejs-${core}-controls`,
      `ejs_${core}_controls`
    );
  }
  candidateKeys.push('ejs-settings', 'ejs_settings', 'ejs-controls', 'ejs_control_settings');

  // Also scan any other EmulatorJS control/settings keys in localStorage
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const storageKey = window.localStorage.key(i);
      if (!storageKey) continue;
      if (
        /^ejs[-_]/i.test(storageKey) &&
        /(setting|control)/i.test(storageKey) &&
        !candidateKeys.includes(storageKey)
      ) {
        candidateKeys.push(storageKey);
      }
    }
  } catch {
    // Ignore storage enumeration errors
  }

  for (const key of candidateKeys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') continue;

      const controlRoot =
        (parsed.controlSettings as Record<string, unknown> | undefined) ??
        (parsed.controls as Record<string, unknown> | undefined) ??
        parsed;

      const player0 =
        (Array.isArray(controlRoot) ? controlRoot[0] : (controlRoot as Record<string, unknown>)[0]) ??
        (controlRoot as Record<string, unknown>)['0'] ??
        controlRoot;

      if (applyRawControlSlotObject(target, player0)) {
        return true;
      }
    } catch {
      // Ignore malformed JSON entries
    }
  }

  return false;
}

/**
 * Reads the user's current keyboard bindings for either EmulatorJS host or WebRTC guest mode.
 * Falls back cleanly to `DEFAULT_KEYBOARD_BINDINGS` for any unbound button.
 */
export function readCurrentKeyboardBindings(options?: {
  core?: EmulatorCore | string;
  mode?: 'emulator' | 'guest';
  guestKeyMapOverride?: GuestKeyMap | null;
  liveEmulatorControls?: Partial<Record<ControlButtonKey, string>> | null;
}): Record<ControlButtonKey, string> {
  const result: Record<ControlButtonKey, string> = { ...DEFAULT_KEYBOARD_BINDINGS };
  const mode = options?.mode ?? 'emulator';

  if (mode === 'guest') {
    if (options?.guestKeyMapOverride) {
      applyRawControlSlotObject(result, options.guestKeyMapOverride);
      return result;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(GUEST_KEYMAP_STORAGE_KEY);
        if (raw) {
          applyRawControlSlotObject(result, JSON.parse(raw));
        }
      } catch {
        // fallback to defaults
      }
    }
    return result;
  }

  // Emulator mode priority:
  // 1) Live snapshot pushed from EmulatorJS iframe via postMessage
  // 2) Synced localStorage snapshot written by player.html (`gameflix_ejs_controls_v1:{core}`)
  // 3) Native EmulatorJS localStorage settings (`ejs-{core}-settings` / `ejs-settings`)
  // 4) Default mapping
  let loadedFromStorage = false;
  if (typeof window !== 'undefined' && window.localStorage) {
    const coreKey = options?.core ? `${EJS_CONTROLS_STORAGE_PREFIX}${options.core}` : null;
    const syncedKeys = [coreKey, `${EJS_CONTROLS_STORAGE_PREFIX}default`].filter(
      (k): k is string => Boolean(k)
    );
    for (const sk of syncedKeys) {
      try {
        const raw = window.localStorage.getItem(sk);
        if (!raw) continue;
        if (applyRawControlSlotObject(result, JSON.parse(raw))) {
          loadedFromStorage = true;
          break;
        }
      } catch {
        // ignore invalid snapshot
      }
    }

    if (!loadedFromStorage) {
      tryReadEjsNativeStorage(options?.core, result);
    }
  }

  if (options?.liveEmulatorControls) {
    applyRawControlSlotObject(result, options.liveEmulatorControls);
  }

  return result;
}

export function notifyControlsBindingUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(CONTROLS_UPDATED_EVENT));
  } catch {
    // ignore
  }
}

/**
 * Reactive hook that stays in sync with localStorage changes, EmulatorJS postMessage updates,
 * and Guest keymap remapping without needing a page reload.
 */
export function useRetroKeybindings(options?: {
  core?: EmulatorCore | string;
  mode?: 'emulator' | 'guest';
  guestKeyMapOverride?: GuestKeyMap | null;
  liveEmulatorControls?: Partial<Record<ControlButtonKey, string>> | null;
}): Record<ControlButtonKey, string> {
  const core = options?.core;
  const mode = options?.mode ?? 'emulator';
  const guestOverride = options?.guestKeyMapOverride ?? null;
  const liveControls = options?.liveEmulatorControls ?? null;

  const [bindings, setBindings] = useState<Record<ControlButtonKey, string>>(() =>
    readCurrentKeyboardBindings({
      core,
      mode,
      guestKeyMapOverride: guestOverride,
      liveEmulatorControls: liveControls,
    })
  );

  useEffect(() => {
    const refresh = () => {
      const next = readCurrentKeyboardBindings({
        core,
        mode,
        guestKeyMapOverride: guestOverride,
        liveEmulatorControls: liveControls,
      });
      setBindings((prev) => {
        for (const k of CONTROL_BUTTON_KEYS) {
          if (prev[k] !== next[k]) return next;
        }
        return prev;
      });
    };

    refresh();

    if (typeof window === 'undefined') return undefined;
    window.addEventListener('storage', refresh);
    window.addEventListener(CONTROLS_UPDATED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener(CONTROLS_UPDATED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [core, mode, guestOverride, liveControls]);

  return bindings;
}
