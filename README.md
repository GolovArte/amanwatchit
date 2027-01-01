# Watchlist Wheel

Локальное full-stack веб-приложение для совместного выбора фильмов, сериалов, мультфильмов и аниме с виртуальными монетами, аукционом и серверным колесом фортуны.

## Возможности MVP

- Регистрация и вход с собственными `HttpOnly`-сессиями и хешированием паролей (`scrypt`), роли `user` и `admin`.
- Одноразовая первичная настройка администратора прямо в интерфейсе (или через `ADMIN_USERNAME` / `ADMIN_PASSWORD`).
- Ежедневное идемпотентное начисление монет (`100` в сутки по умолчанию) и полный журнал транзакций (`coin_transactions`).
- Поиск фильмов и сериалов через серверный прокси TMDB (`/api/v1/metadata/search`) с кэшированием (12 мин), таймаутом и ретраями, плюс ручное добавление тайтлов при отсутствии токена TMDB.
- Единая сущность тайтла на этапах *Заявки → Каталог → Аукцион*.
- Атомарные ставки монетами в каталоге, административный возврат ставок с аудитом.
- Правило обязательного включения всех тайтлов с минимальным количеством монет выбранных категорий, настройка бонусного веса, блокировка ставок при запуске.
- Серверный weighted random с сохранением `seed`, `seed_hash` (SHA-256) и неизменяемого результата, анимированное HTML5 Canvas колесо (`WheelCanvas.tsx`).

## Переменные окружения

Скопируйте `.env.example` в `.env`:

```bash
cp .env.example .env
```

Основные переменные:
- `TMDB_API_TOKEN` или `TMDB_API_KEY` — серверный токен TMDB (опционально; без него поиск TMDB вернёт понятную ошибку, а тайтлы можно добавлять вручную).
- `ADMIN_USERNAME` и `ADMIN_PASSWORD` — опциональное создание администратора из окружения (если не заданы, при первом заходе на `/login` появится форма создания первого администратора).
- `DAILY_COINS_AMOUNT` — ежедневное начисление монет (по умолчанию `100`).
- `SQLITE_DB_PATH` — путь к файлу SQLite-базы (по умолчанию `./data/watchlist_wheel.db`).

## Команды запуска и проверки

```bash
npm install
npm run dev          # Запуск Express API + Vite SPA на http://localhost:3000
npm run seed:admin   # Создать/обновить администратора из ADMIN_USERNAME / ADMIN_PASSWORD
npm run test         # Запустить автоматические тесты (Vitest + Supertest)
npm run lint         # Проверка типов TypeScript
npm run build        # Сборка production-бандла
```

## Эмулятор ретро-консолей (EmulatorJS)

Раздел **«Ретро»** (`/retro`) запускает EmulatorJS внутри полностью изолированного `<iframe>` (`/emulator/player.html`), чтобы при выходе из игры освобождались память WebAssembly, аудиоконтекст и обработчики событий.

### Добавление игр в каталог

1. Разместите файлы игр в папке `public/roms/`:
   - для картриджных консолей (`NES` → `nes`, `SNES` → `snes`, `Sega Mega Drive` → `segaMD`, `Game Boy / Color` → `gb`, `GBA` → `gba`) используйте архивы **`.zip`**;
   - для **Nintendo 64** (`Nintendo 64` → `n64`) поддерживаются форматы **`.z64`**, **`.n64`**, **`.v64`**, но рекомендуется упаковывать картриджи в **`.zip`** в `public/roms/n64/` (образы 4–64 МБ хорошо сжимаются). **BIOS не требуется.** Ядро N64 тяжелее 8/16-битных консолей и на слабых телефонах может работать с просадками; для N64 предусмотрены раскладка клавиатуры (аналоговый стик, кнопки C, Z-триггер), маппинг аналогового стика через Gamepad API и автоматический виртуальный геймпад на мобильных устройствах;
   - для CD-образов PlayStation 1 (`PS1` → `psx`) используйте **только `.chd`** (не `.zip`);
   - для **Neo Geo** (`Neo Geo` → `fbneo`, FinalBurn Neo) разместите наборы ROM формата FBNeo в `public/roms/neogeo/` с **точным именем набора** (например, `mslug.zip`, `kof98.zip`, `samsho2.zip`, `garou.zip`). Требуется EmulatorJS **>= 4.2.3** (на `cdn.emulatorjs.org/stable/data/` включено по умолчанию). Для клонов можно задать `gameParentUrl` (`EJS_gameParentUrl`);
   - для **Sega Saturn** (`Sega Saturn` → `segaSaturn`, Yabause) используйте образы дисков в формате **`.chd`** (предпочтительно) или **`.cue` + `.bin`** в `public/roms/saturn/`. **Не используйте `.zip`** для Saturn — распаковка CD-образа в RAM ломает запуск. Эмуляция Saturn ресурсоёмкая, рекомендуется десктоп.
2. Разместите системные BIOS вручную в папке `public/bios/` (константы вынесены в `src/features/retro/emulatorConfig.ts`):
   - **Neo Geo**: `public/bios/neogeo.zip` (`/bios/neogeo.zip`) — положите **целиком как `.zip`-архив, не распаковывая**;
   - **Sega Saturn**: `public/bios/saturn_bios.bin` (`/bios/saturn_bios.bin`, MD5 `af5828fdff51384f99b3c4926be27762`). Перед запуском плеер проверяет наличие образа и BIOS `HEAD`-запросами и выводит понятную ошибку вместо чёрного экрана.
3. Зарегистрируйте игры в массиве `RETRO_GAMES` в файле `src/features/retro/games.ts`.

### Переключение на локальные файлы EmulatorJS в продакшене

По умолчанию в `src/features/retro/emulatorConfig.ts` используется CDN (EmulatorJS >= 4.2.3):
`EMULATOR_DATA_PATH = 'https://cdn.emulatorjs.org/stable/data/'`.

Чтобы перенести файлы ядра на свой сервер:
1. Распакуйте папку `data/` из релиза EmulatorJS (>= 4.2.3) в `public/static/emulatorjs/data/`.
2. Измените `EMULATOR_DATA_PATH` в `src/features/retro/emulatorConfig.ts` на `'/static/emulatorjs/data/'`.

### Заголовки COOP / COEP для многопоточности (`SharedArrayBuffer`)

Для многопоточных ядер WebAssembly (`EJS_threads` / `SharedArrayBuffer`, полезно для **Nintendo 64 (`n64`)**, **Sega Saturn (`segaSaturn`)** и **PS1 (`psx`)**) браузеру необходимы заголовки `Cross-Origin-Opener-Policy: same-origin` и `Cross-Origin-Embedder-Policy: credentialless` как на самой SPA-странице, так и на маршруте `/emulator/`. Использование `credentialless` (вместо `require-corp`) не блокирует загрузку `cdn.emulatorjs.org` и внешних обложек:

- **Через Express (`server.ts`) и Vite dev-server (`vite.config.ts`):** включены по умолчанию (отключение на `/emulator/` при необходимости через `ENABLE_EMULATOR_COOP_COEP=false`), а на `/roms/` и `/bios/` автоматически выставляется `Cross-Origin-Resource-Policy: same-origin`.
- **Через Nginx (пример):**

```nginx
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Embedder-Policy "credentialless" always;

location /emulator/ {
    add_header Cross-Origin-Opener-Policy "same-origin" always;
    add_header Cross-Origin-Embedder-Policy "credentialless" always;
    proxy_pass http://127.0.0.1:3000;
}

location /roms/ {
    add_header Cross-Origin-Resource-Policy "same-origin" always;
    proxy_pass http://127.0.0.1:3000;
}

location /bios/ {
    add_header Cross-Origin-Resource-Policy "same-origin" always;
    proxy_pass http://127.0.0.1:3000;
}
```

## Атрибуция

Данные и изображения предоставлены TMDB.

