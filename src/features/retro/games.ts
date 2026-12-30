import type { RetroGameEntry } from './emulatorConfig';

/**
 * Каталог ретро-игр, размещённых на вашем сервере (пользовательская загрузка ROM отключена).
 *
 * Как добавить свои игры:
 * 1. Поместите файлы ROM в папку `public/roms/` (например, `public/roms/nes/mario.zip`).
 * 2. Добавьте или отредактируйте запись в массиве `RETRO_GAMES` ниже.
 *
 * Соответствие платформ и ядер EmulatorJS:
 * - 'NES'              -> core: 'nes'     (формат .zip)
 * - 'SNES'             -> core: 'snes'    (формат .zip)
 * - 'Sega Mega Drive'  -> core: 'segaMD'  (формат .zip)
 * - 'Game Boy / Color' -> core: 'gb'      (формат .zip)
 * - 'GBA'              -> core: 'gba'     (формат .zip)
 * - 'PS1'              -> core: 'psx'     (строго формат .chd, не .zip)
 */
export const RETRO_GAMES: readonly RetroGameEntry[] = [
  {
    id: 'segamd-umk3-usa',
    title: 'Ultimate Mortal Kombat 3',
    platform: 'Sega Mega Drive',
    core: 'segaMD',
    romPath: '/roms/sega-md/ultimate-mortal-kombat-3.zip',
    sizeMB: 3.2,
    year: 1996,
    description:
      'Культовый 16-битный файтинг для Sega Mega Drive с расширенным ростером бойцов, комбо-системами и классическими аренами.',
  },
  {
    id: 'nes-battle-city-demo',
    title: 'Battle City (пример NES)',
    platform: 'NES',
    core: 'nes',
    romPath: '/roms/nes/battle-city.zip',
    sizeMB: 0.1,
    year: 1985,
    description:
      'Заглушка для картриджа NES. Замените путь romPath на свой .zip-файл в папке public/roms/nes/.',
  },
  {
    id: 'snes-chrono-demo',
    title: 'Super Metroid (пример SNES)',
    platform: 'SNES',
    core: 'snes',
    romPath: '/roms/snes/super-metroid.zip',
    sizeMB: 2.1,
    year: 1994,
    description:
      'Заглушка для 16-битного картриджа SNES. Поддерживаются архивы формата .zip.',
  },
  {
    id: 'segamd-sonic-demo',
    title: 'Sonic the Hedgehog 2 (пример Sega MD)',
    platform: 'Sega Mega Drive',
    core: 'segaMD',
    romPath: '/roms/sega-md/sonic-2.zip',
    sizeMB: 0.7,
    year: 1992,
    description:
      'Заглушка для Sega Mega Drive (ядро segaMD). Разместите ваш ROM-архив .zip в public/roms/sega-md/.',
  },
  {
    id: 'gb-tetris-demo',
    title: 'Tetris (пример GB)',
    platform: 'Game Boy / Color',
    core: 'gb',
    romPath: '/roms/gb/tetris.zip',
    sizeMB: 0.04,
    year: 1989,
    description:
      'Заглушка для компактного картриджа Game Boy / Color со срезанным уголком. Формат архива: .zip.',
  },
  {
    id: 'gba-metroid-fusion-demo',
    title: 'Metroid Fusion (пример GBA)',
    platform: 'GBA',
    core: 'gba',
    romPath: '/roms/gba/metroid-fusion.zip',
    sizeMB: 4.8,
    year: 2002,
    description:
      'Заглушка для картриджа Game Boy Advance (ядро gba). Разместите .zip-файл в public/roms/gba/.',
  },
  {
    id: 'ps1-symphony-demo',
    title: 'Castlevania: Symphony of the Night (пример PS1)',
    platform: 'PS1',
    core: 'psx',
    romPath: '/roms/ps1/castlevania-sotn.chd',
    // Необязательно: укажите путь к BIOS на сервере, если игра требует оригинальный BIOS PS1
    // biosPath: '/roms/bios/scph5501.bin',
    sizeMB: 345,
    year: 1997,
    description:
      'Заглушка для CD-образа PlayStation 1. Используйте только сжатый формат .chd (архивы .zip для PS1 не допускаются).',
  },
];
