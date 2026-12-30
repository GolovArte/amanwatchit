Поместите ваши серверные ROM-файлы в эту папку (структура папок свободная, главное чтобы пути совпадали с `romPath` в `src/features/retro/games.ts`):

- Картриджные консоли (NES, SNES, Sega Mega Drive, GB/GBC, GBA): формат `.zip`
  Примеры:
    public/roms/nes/battle-city.zip
    public/roms/snes/super-metroid.zip
    public/roms/sega-md/sonic-2.zip
    public/roms/gb/tetris.zip
    public/roms/gba/metroid-fusion.zip

- CD-образы PlayStation 1 (PS1): ТОЛЬКО формат `.chd` (архивы `.zip` для PS1 не допускаются)
  Пример:
    public/roms/ps1/castlevania-sotn.chd

- Необязательные BIOS-файлы (если нужны конкретным играм PS1):
  Пример:
    public/roms/bios/scph5501.bin
