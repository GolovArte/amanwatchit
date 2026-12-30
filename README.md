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
   - для CD-образов PlayStation 1 (`PS1` → `psx`) используйте **только `.chd`** (не `.zip`).
2. Зарегистрируйте игры в массиве `RETRO_GAMES` в файле `src/features/retro/games.ts`.

### Переключение на локальные файлы EmulatorJS в продакшене

По умолчанию в `src/features/retro/emulatorConfig.ts` используется CDN:
`EMULATOR_DATA_PATH = 'https://cdn.emulatorjs.org/stable/data/'`.

Чтобы перенести файлы ядра на свой сервер:
1. Распакуйте папку `data/` из релиза EmulatorJS в `public/static/emulatorjs/data/`.
2. Измените `EMULATOR_DATA_PATH` в `src/features/retro/emulatorConfig.ts` на `'/static/emulatorjs/data/'`.

### Заголовки COOP / COEP для тяжёлых ядер (PS1 / N64)

Для многопоточных ядер WebAssembly (PS1, N64) браузеру требуются заголовки `Cross-Origin-Opener-Policy: same-origin` и `Cross-Origin-Embedder-Policy: require-corp`. **Включайте их строго только для маршрута `/emulator/`**, а не для всего сайта (иначе на остальных страницах перестанут загружаться внешние постеры и встроенные медиа):

- **Через Express (`server.ts`):** задайте `ENABLE_EMULATOR_COOP_COEP=true` в `.env` (рекомендуется использовать вместе с локальной папкой `/static/emulatorjs/data/`).
- **Через Nginx (пример):**

```nginx
location /emulator/ {
    add_header Cross-Origin-Opener-Policy "same-origin" always;
    add_header Cross-Origin-Embedder-Policy "require-corp" always;
    proxy_pass http://127.0.0.1:3000;
}
```

## Атрибуция

Данные и изображения предоставлены TMDB.

