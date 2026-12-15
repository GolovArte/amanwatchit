export type MiniGameId =
  | 'dino'
  | 'stack'
  | 'zuma'
  | 'tetris'
  | 'subway'
  | 'doom'
  | 'minesweeper'
  | 'flappy_dino'
  | 'solitaire'
  | 'dino_memory'
  | 'dino_arkanoid'
  | (string & {});

export interface MiniGameCatalogMetadata {
  game_id: MiniGameId;
  title: string;
  subtitle: string;
  description: string;
  controls_hint: string;
  desktop_only?: boolean;
  /** When true, hidden from player & admin UIs and blocked on backend, while keeping source files intact for easy restoration. */
  archived?: boolean;
  default_score_per_coin: number;
  default_coins_per_step: number;
  default_min_score_for_reward: number;
  default_max_coins_per_run: number;
  default_daily_coins_limit: number;
  /** Generous anti-cheat ceiling: maximum plausible score points gained per second of gameplay. */
  max_plausible_score_per_second: number;
  /** Grace score buffer for very short runs. */
  plausible_score_grace: number;
}

export const MINI_GAME_CATALOG: readonly MiniGameCatalogMetadata[] = [
  {
    game_id: 'dino',
    title: 'Динозаврик',
    subtitle: 'Классический раннер из Chrome',
    description:
      'Перепрыгивайте кактусы, уклоняйтесь от птеродактилей и набирайте очки — чем дольше забег, тем больше е-баллов на аукцион.',
    controls_hint: 'Пробел / ↑ — прыжок · ↓ — присесть · На телефоне — тап или кнопки под полем',
    default_score_per_coin: 100,
    default_coins_per_step: 1,
    default_min_score_for_reward: 100,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // DinoRunnerGame max physical rate: MAX_SPEED (14.2) * 60fps / 14px = ~60.86 pts/sec.
    // 75 pts/sec + 200 grace leaves safe margin for network latency / frame jitter while still blocking instant faked scores.
    max_plausible_score_per_second: 75,
    plausible_score_grace: 200,
  },
  {
    game_id: 'stack',
    title: 'Башня',
    subtitle: 'Изометрическая аркада на точность',
    description:
      'Останавливайте движущиеся блоки точно друг на друге. Лишние края отрезаются, а серия из 5 идеальных попаданий подряд слегка расширяет платформу.',
    controls_hint: 'Пробел / клик / тап — поставить блок',
    default_score_per_coin: 5,
    default_coins_per_step: 1,
    default_min_score_for_reward: 5,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // StackTowerGame max physical block-drop rate at peak speed is ~2.1 floors/sec.
    // 5 floors/sec + 12 grace prevents false positives on fast runs while still blocking instant faked scores.
    max_plausible_score_per_second: 5,
    plausible_score_grace: 12,
  },
  {
    game_id: 'zuma',
    title: 'Зума (Zuma)',
    subtitle: 'Спиральный шутер с шарами и комбо',
    description:
      'Стреляйте цветными шарами из центрального идола, собирайте комбинации от 3 в ряд и запускайте цепные реакции, пока цепочка не добралась до портала.',
    controls_hint: 'Мышь / палец — прицел · Клик / тап / Пробел — выстрел · ПКМ / Shift — сменить шар',
    default_score_per_coin: 150,
    default_coins_per_step: 1,
    default_min_score_for_reward: 150,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // Generous ceiling covering rapid multi-combo chain reactions + wave clear bonuses while blocking instant fake scores.
    max_plausible_score_per_second: 220,
    plausible_score_grace: 500,
  },
  {
    game_id: 'tetris',
    title: 'Тетрис',
    subtitle: 'Классическая головоломка с фигурами',
    description:
      'Собирайте полные горизонтальные линии из падающих фигур, используйте удержание (Hold) и очищайте по 4 линии сразу ради максимальных очков.',
    controls_hint: '← → — сдвиг · ↑ — поворот · ↓ — ускорить · Пробел — сброс · C / Shift — удержать',
    default_score_per_coin: 400,
    default_coins_per_step: 1,
    default_min_score_for_reward: 400,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // Generous ceiling covering high-level back-to-back Tetrises while still blocking instant faked scores.
    max_plausible_score_per_second: 1200,
    plausible_score_grace: 2500,
  },
  {
    game_id: 'subway',
    title: 'Сабвей Дино',
    subtitle: 'Трёхполосный пиксельный раннер с динозавриком',
    description:
      'Бегите вперёд по трём пустынным дорожкам, обходите и перепрыгивайте кактусы и птеродактилей, собирайте монетки и бонусы: щит, магнит и множитель ×2.',
    controls_hint: '← → / A D — сменить линию · ↑ / W / Пробел — прыжок · Свайпы или кнопки',
    default_score_per_coin: 300,
    default_coins_per_step: 1,
    default_min_score_for_reward: 300,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // Generous ceiling covering high-speed distance + magnet coin streams + x2 multiplier while blocking instant faked scores.
    max_plausible_score_per_second: 500,
    plausible_score_grace: 1200,
  },
  {
    game_id: 'doom',
    title: 'DOOM (1993)',
    subtitle: 'Классический 3D-шутер от первого лица',
    description:
      'Зачищайте базы Фобоса (E1M1–E1M3) от зомби, импов, пинки и какодемонов, собирайте дробовик и пулемёт, находите красную ключ-карту и добирайтесь до выхода.',
    controls_hint: 'WASD — движение · Q E / ← → / мышь — поворот · Клик / Пробел — огонь · F — дверь · 1–4 — оружие · Tab — карта',
    default_score_per_coin: 300,
    default_coins_per_step: 1,
    default_min_score_for_reward: 300,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // Generous ceiling covering chain barrel explosions + fast enemy kills + E1M1-E1M3 level clear bonuses while blocking instant fake scores.
    max_plausible_score_per_second: 350,
    plausible_score_grace: 1200,
  },
  {
    game_id: 'minesweeper',
    title: 'Дино-Сапёр',
    subtitle: 'Классический сапёр для ПК с динозавриком-зрителем',
    description:
      'Очищайте минные поля на трёх уровнях сложности (Новичок, Любитель, Профи), расставляйте флажки, пользуйтесь быстрым аккордом и наблюдайте за реакциями динозаврика.',
    controls_hint:
      'ЛКМ — открыть клетку · ПКМ — флаг · СКМ / клик по цифре — открыть соседей · R — новая игра · 1–3 — сложность',
    desktop_only: true,
    default_score_per_coin: 120,
    default_coins_per_step: 1,
    default_min_score_for_reward: 120,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // Generous ceiling covering instant large flood-fill cascades + difficulty/speed victory bonuses while blocking instant fake scores.
    max_plausible_score_per_second: 180,
    plausible_score_grace: 1400,
  },
  {
    game_id: 'flappy_dino',
    title: 'Флаппи Дино',
    subtitle: 'Полёт птеродактиля через древний лес',
    description:
      'Удерживайте птеродактиля в воздухе, пролетайте между древними деревьями и собирайте золотой янтарь — чем дальше полёт, тем больше е-баллов.',
    controls_hint: 'Пробел / ↑ / W / клик / тап — взмах крыльями',
    default_score_per_coin: 30,
    default_coins_per_step: 1,
    default_min_score_for_reward: 30,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // Gates award 10 pts (+5 optional amber) roughly every 1.1-1.3s (~14 pts/sec max).
    // 35 pts/sec + 80 grace leaves safe margin for jitter while blocking instant fake scores.
    max_plausible_score_per_second: 35,
    plausible_score_grace: 80,
  },
  {
    game_id: 'solitaire',
    title: 'Дино Пасьянс',
    subtitle: 'Классическая «Косынка» с колодой динозавров',
    description:
      'Раскладывайте классический пасьянс «Косынка» с картами легендарных динозавров — от Ти-Рекса и Раптора до Трицератопса и Спинозавра. Собирайте все 4 масти от туза до короля и зарабатывайте е-баллы.',
    controls_hint:
      'Перетаскивание или клик — переложить карту · Двойной клик — отправить в дом · Ctrl+Z — отмена хода',
    default_score_per_coin: 250,
    default_coins_per_step: 1,
    default_min_score_for_reward: 250,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // Generous ceiling covering rapid auto-complete cascades + victory/speed bonuses while still blocking instant fake scores.
    max_plausible_score_per_second: 160,
    plausible_score_grace: 1500,
  },
  {
    game_id: 'dino_memory',
    title: 'Найди пару',
    subtitle: 'Мемори с динозаврами и сериями комбо',
    description:
      'Открывайте карточки с доисторическими ящерами — от Ти-Рекса и Трицератопса до Плезиозавра и Карнотавра. Запоминайте пары, собирайте серии без промахов на трёх уровнях сложности и зарабатывайте е-баллы.',
    controls_hint:
      'Клик / тап — открыть карту · Стрелки + Пробел — выбор с клавиатуры · R — новая игра',
    default_score_per_coin: 250,
    default_coins_per_step: 1,
    default_min_score_for_reward: 250,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    // Generous ceiling covering fast perfect 6x4 memory runs + accuracy/speed victory bonuses while blocking instant fake scores.
    max_plausible_score_per_second: 320,
    plausible_score_grace: 1600,
  },
  {
    // Archived & hidden from all UIs (source file DinoArkanoidGame.tsx preserved for easy restoration).
    // To restore: remove `archived: true` here and uncomment `dino_arkanoid` in `src/features/minigames/registry.ts`.
    game_id: 'dino_arkanoid',
    title: 'Дино-Арканоид',
    subtitle: 'Разбивайте доисторические блоки и ловите бонусы динозавров',
    description:
      'Отбивайте огненный метеор-яйцо костяным дино-щитом, разрушайте древние окаменелости и ловите падающие бонусы: тройной шар, метеор, широкий хвост и янтарь.',
    controls_hint: 'Мышь / палец / ← → / A D — щит · Клик / тап / Пробел — запуск шара',
    archived: true,
    default_score_per_coin: 250,
    default_coins_per_step: 1,
    default_min_score_for_reward: 250,
    default_max_coins_per_run: 15,
    default_daily_coins_limit: 30,
    max_plausible_score_per_second: 450,
    plausible_score_grace: 1200,
  },
];

export function getMiniGameMetadata(gameId: string): MiniGameCatalogMetadata | undefined {
  return MINI_GAME_CATALOG.find((g) => g.game_id === gameId);
}

export interface MiniGameConfigDTO {
  game_id: string;
  title: string;
  subtitle: string;
  description: string;
  controls_hint: string;
  desktop_only?: boolean;
  enabled: boolean;
  score_per_coin: number;
  coins_per_step: number;
  min_score_for_reward: number;
  max_coins_per_run: number;
  daily_coins_limit: number;
  updated_by_username: string | null;
  updated_at: string | null;
}

export interface MiniGameUserProgressDTO {
  game_id: string;
  earned_today: number;
  remaining_today: number | null;
  best_score: number;
  total_runs: number;
  total_coins_earned: number;
}

export interface MiniGameLeaderboardEntryDTO {
  user_id: number;
  username: string;
  best_score: number;
  achieved_at: string;
}

export interface MiniGameSummaryDTO {
  config: MiniGameConfigDTO;
  user_progress: MiniGameUserProgressDTO;
  leaderboard: MiniGameLeaderboardEntryDTO[];
}

export interface MiniGameSessionStartDTO {
  session_token: string;
  game_id: string;
  started_at: string;
}

export interface MiniGameRunResultDTO {
  run_id: number;
  game_id: string;
  score: number;
  duration_ms: number;
  coins_awarded: number;
  coins_balance: number;
  earned_today: number;
  remaining_today: number | null;
  is_new_best: boolean;
  best_score: number;
  capped_by_daily_limit: boolean;
  capped_by_run_limit: boolean;
}

export interface MiniGameRewardCalculation {
  raw_coins: number;
  run_capped_coins: number;
  coins_awarded: number;
  capped_by_run_limit: boolean;
  capped_by_daily_limit: boolean;
  remaining_today_after: number | null;
}

/**
 * Deterministic reward calculator shared between the frontend HUD preview
 * and the server-authoritative reward service.
 */
export function calculateMiniGameReward(
  score: number,
  config: Pick<
    MiniGameConfigDTO,
    | 'enabled'
    | 'score_per_coin'
    | 'coins_per_step'
    | 'min_score_for_reward'
    | 'max_coins_per_run'
    | 'daily_coins_limit'
  >,
  earnedToday: number
): MiniGameRewardCalculation {
  const safeScore = Number.isFinite(score) && score > 0 ? Math.floor(score) : 0;
  const safeEarnedToday = Math.max(0, Math.floor(earnedToday));
  const hasDailyLimit = config.daily_coins_limit > 0;
  const remainingBefore = hasDailyLimit
    ? Math.max(0, config.daily_coins_limit - safeEarnedToday)
    : null;

  if (
    !config.enabled ||
    safeScore < config.min_score_for_reward ||
    config.score_per_coin <= 0 ||
    config.coins_per_step <= 0
  ) {
    return {
      raw_coins: 0,
      run_capped_coins: 0,
      coins_awarded: 0,
      capped_by_run_limit: false,
      capped_by_daily_limit: false,
      remaining_today_after: remainingBefore,
    };
  }

  const steps = Math.floor(safeScore / config.score_per_coin);
  const rawCoins = steps * config.coins_per_step;
  const hasRunLimit = config.max_coins_per_run > 0;
  const runCappedCoins = hasRunLimit ? Math.min(rawCoins, config.max_coins_per_run) : rawCoins;
  const cappedByRunLimit = hasRunLimit && rawCoins > config.max_coins_per_run;

  const coinsAwarded =
    remainingBefore !== null ? Math.min(runCappedCoins, remainingBefore) : runCappedCoins;
  const cappedByDailyLimit = remainingBefore !== null && runCappedCoins > remainingBefore;
  const remainingAfter = remainingBefore !== null ? Math.max(0, remainingBefore - coinsAwarded) : null;

  return {
    raw_coins: rawCoins,
    run_capped_coins: runCappedCoins,
    coins_awarded: coinsAwarded,
    capped_by_run_limit: cappedByRunLimit,
    capped_by_daily_limit: cappedByDailyLimit,
    remaining_today_after: remainingAfter,
  };
}
