export type MiniGameId = 'dino' | (string & {});

export interface MiniGameCatalogMetadata {
  game_id: MiniGameId;
  title: string;
  subtitle: string;
  description: string;
  controls_hint: string;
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
