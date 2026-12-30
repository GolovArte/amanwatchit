/**
 * Server-only anti-cheat rules and validation logic for Earn Coins mini-games.
 * Intentionally kept outside `src/` so thresholds, tolerances, and validation
 * heuristics are never shipped in the frontend JavaScript bundle.
 */

export interface MiniGameAntiCheatRule {
  /** Minimum authoritative server elapsed time (ms) required for any non-zero score / coin payout. */
  min_duration_ms: number;
  /** Hard session TTL (ms) after which a session can no longer submit a run. */
  max_session_age_ms: number;
  /** Maximum plausible average score gain per second across a run. */
  max_plausible_score_per_second: number;
  /** Minimal score grace buffer applied ONLY after min_duration_ms is met (and after checkpoints for bursty games). */
  plausible_score_grace: number;
  /** Optional tighter score/sec cap applied during the opening window (before checkpoints / <= checkpoint_required_after_ms). */
  early_max_score_per_second?: number;
  /** Optional tighter startup grace buffer applied during the opening window (separate from cascade/burst grace). */
  startup_score_grace?: number;
  /** Per-interval burst buffer for combo cascades / wave clears between checkpoints. */
  interval_burst_grace: number;
  /** Realistic upper score cap for a single legitimate session. */
  max_score_cap: number;
  /** Runs longer than this duration (ms) with non-zero score must include server checkpoints. */
  checkpoint_required_after_ms: number;
  /** Maximum tolerated server-time gap (ms) between consecutive checkpoints on long runs. */
  max_checkpoint_gap_ms: number;
  /** Whether game-specific telemetry is required for non-zero score runs. */
  require_telemetry: boolean;
  /** Allowed small downward score dip between checkpoints (e.g. Solitaire undo, Memory hint). */
  allow_score_decrease_tolerance: number;
  /** Optional fraction (0..1) of previous score allowed to drop on the final run (e.g. Minesweeper 50% loss retention). */
  allow_final_score_drop_ratio?: number;
}

export const DEFAULT_CHECKPOINT_INTERVAL_MS = 4_500;

/** Rate-limit & repeat-offender cooldown thresholds (server-only). */
export const MINIGAME_RATE_LIMITS = {
  min_session_start_gap_ms: 2_000,
  max_session_starts_per_minute: 24,
  max_run_submits_per_minute: 20,
  max_checkpoints_per_session: 1_600,
  min_checkpoint_gap_ms: 800,
  cooldown_window_ms: 10 * 60_000, // 10 minutes
  cooldown_strike_threshold: 5,
  cooldown_duration_ms: 15 * 60_000, // 15 minutes
} as const;

const DEFAULT_RULE: MiniGameAntiCheatRule = {
  min_duration_ms: 4_000,
  max_session_age_ms: 30 * 60_000,
  max_plausible_score_per_second: 150,
  plausible_score_grace: 50,
  interval_burst_grace: 200,
  max_score_cap: 50_000,
  checkpoint_required_after_ms: 10_000,
  max_checkpoint_gap_ms: 22_000,
  require_telemetry: false,
  allow_score_decrease_tolerance: 0,
};

export const MINI_GAME_ANTI_CHEAT_RULES: Readonly<Record<string, MiniGameAntiCheatRule>> = {
  dino: {
    // Physical max speed ~60.86 pts/sec at MAX_SPEED=14.2.
    min_duration_ms: 1_500,
    max_session_age_ms: 30 * 60_000,
    max_plausible_score_per_second: 75,
    plausible_score_grace: 35,
    interval_burst_grace: 180,
    max_score_cap: 150_000,
    checkpoint_required_after_ms: 10_000,
    max_checkpoint_gap_ms: 30_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 0,
  },
  stack: {
    // Physical max drop cadence at top speed is ~2.1 floors/sec.
    min_duration_ms: 1_500,
    max_session_age_ms: 30 * 60_000,
    max_plausible_score_per_second: 2.8,
    plausible_score_grace: 2,
    interval_burst_grace: 6,
    max_score_cap: 500,
    checkpoint_required_after_ms: 10_000,
    max_checkpoint_gap_ms: 30_000,
    require_telemetry: true,
    allow_score_decrease_tolerance: 0,
  },
  zuma: {
    // Spiral marble shooter: ~30-90 pts/match + 2x-6x chain combos + 150 wave bonus.
    min_duration_ms: 2_000,
    max_session_age_ms: 45 * 60_000,
    max_plausible_score_per_second: 220,
    plausible_score_grace: 120,
    interval_burst_grace: 1_200,
    max_score_cap: 250_000,
    checkpoint_required_after_ms: 10_000,
    max_checkpoint_gap_ms: 30_000,
    require_telemetry: true,
    allow_score_decrease_tolerance: 0,
  },
  tetris: {
    // High-level Tetris clears award 800 * level + combo * 50 * level (e.g. 8,000+ pts per clear at lvl 10+).
    // Opening 6s at lvl 1 is capped tightly to prevent 3-6s max-coin farming without checkpoints.
    min_duration_ms: 3_500,
    max_session_age_ms: 45 * 60_000,
    max_plausible_score_per_second: 1_600,
    plausible_score_grace: 900,
    early_max_score_per_second: 500,
    startup_score_grace: 400,
    interval_burst_grace: 18_000,
    max_score_cap: 2_000_000,
    checkpoint_required_after_ms: 6_000,
    max_checkpoint_gap_ms: 30_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 0,
  },
  subway: {
    // Distance + coins with x2 multiplier + magnet bursts (~300 pts/sec peak).
    min_duration_ms: 1_500,
    max_session_age_ms: 45 * 60_000,
    max_plausible_score_per_second: 420,
    plausible_score_grace: 200,
    interval_burst_grace: 1_600,
    max_score_cap: 600_000,
    checkpoint_required_after_ms: 10_000,
    max_checkpoint_gap_ms: 30_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 0,
  },
  doom: {
    // Enemy kills + key pickups (+150) + instant level clear (+600).
    min_duration_ms: 2_000,
    max_session_age_ms: 45 * 60_000,
    max_plausible_score_per_second: 380,
    plausible_score_grace: 400,
    interval_burst_grace: 2_500,
    max_score_cap: 300_000,
    checkpoint_required_after_ms: 10_000,
    max_checkpoint_gap_ms: 35_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 0,
  },
  minesweeper: {
    // Fast wins add up to +1,260 victory/speed bonus on Expert; hitting a mine keeps 50% of score.
    // Opening 6s stays below 15-coin cap (1,800 pts) while allowing fast Beginner wins (~650-850 pts).
    min_duration_ms: 1_500,
    max_session_age_ms: 90 * 60_000,
    max_plausible_score_per_second: 480,
    plausible_score_grace: 650,
    early_max_score_per_second: 150,
    startup_score_grace: 650,
    interval_burst_grace: 2_200,
    max_score_cap: 20_000,
    checkpoint_required_after_ms: 6_000,
    max_checkpoint_gap_ms: 35_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 0,
    allow_final_score_drop_ratio: 0.55,
  },
  flappy_dino: {
    // Gates award 10 pts (+5 amber) every ~1.0-1.3s (~15 pts/sec max).
    min_duration_ms: 1_500,
    max_session_age_ms: 30 * 60_000,
    max_plausible_score_per_second: 28,
    plausible_score_grace: 20,
    interval_burst_grace: 90,
    max_score_cap: 8_000,
    checkpoint_required_after_ms: 10_000,
    max_checkpoint_gap_ms: 30_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 0,
  },
  solitaire: {
    // Auto-complete cascades cards at 85ms/card (+588 pts/sec) plus up to +800 victory/speed bonus; Undo lowers score.
    min_duration_ms: 2_500,
    max_session_age_ms: 90 * 60_000,
    max_plausible_score_per_second: 250,
    plausible_score_grace: 900,
    interval_burst_grace: 3_600,
    max_score_cap: 10_000,
    checkpoint_required_after_ms: 12_000,
    max_checkpoint_gap_ms: 35_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 2500,
  },
  dino_memory: {
    // Hard 6x4 perfect streak awards up to +1,000 accuracy/speed bonus on final match; hints deduct 60-100 pts.
    min_duration_ms: 3_500,
    max_session_age_ms: 30 * 60_000,
    max_plausible_score_per_second: 420,
    plausible_score_grace: 1_100,
    early_max_score_per_second: 250,
    startup_score_grace: 700,
    interval_burst_grace: 2_800,
    max_score_cap: 15_000,
    checkpoint_required_after_ms: 6_000,
    max_checkpoint_gap_ms: 35_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 600,
  },
  dino_arkanoid: {
    min_duration_ms: 2_000,
    max_session_age_ms: 30 * 60_000,
    max_plausible_score_per_second: 350,
    plausible_score_grace: 200,
    interval_burst_grace: 1_200,
    max_score_cap: 250_000,
    checkpoint_required_after_ms: 10_000,
    max_checkpoint_gap_ms: 30_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 0,
  },
  sector13_match3: {
    // High-scoring match-3: Frenzy x5 + radius-4 diamond bombs + upgraded totems + remainingSec * 65 time bonus.
    // Opening 6s without checkpoints is tightly bounded to block instant 15-coin farming (18,000 pts).
    min_duration_ms: 4_000,
    max_session_age_ms: 90 * 60_000,
    max_plausible_score_per_second: 5_500,
    plausible_score_grace: 18_000,
    early_max_score_per_second: 1_200,
    startup_score_grace: 1_200,
    interval_burst_grace: 75_000,
    max_score_cap: 20_000_000,
    checkpoint_required_after_ms: 6_000,
    max_checkpoint_gap_ms: 35_000,
    require_telemetry: false,
    allow_score_decrease_tolerance: 0,
  },
};

export function getMiniGameAntiCheatRule(gameId: string): MiniGameAntiCheatRule {
  return MINI_GAME_ANTI_CHEAT_RULES[gameId] ?? DEFAULT_RULE;
}

export interface SessionCheckpointRecord {
  score: number;
  events_count: number;
  received_at_ms: number;
}

export interface AntiCheatVerdict {
  ok: true;
}

export interface AntiCheatFailure {
  ok: false;
  reason: string;
  userMessage: string;
  softReject?: boolean;
}

export type AntiCheatResult = AntiCheatVerdict | AntiCheatFailure;

export function validateDurationAndCaps(params: {
  gameId?: string;
  rule: MiniGameAntiCheatRule;
  score: number;
  serverElapsedMs: number;
  clientDurationMs: number | null;
  hasCheckpoints?: boolean;
}): AntiCheatResult {
  const { gameId, rule, score, serverElapsedMs, clientDurationMs, hasCheckpoints = true } = params;

  if (serverElapsedMs < 0) {
    return {
      ok: false,
      reason: 'negative_elapsed_time',
      userMessage: 'Некорректное время игровой сессии. Начните игру заново.',
    };
  }

  if (serverElapsedMs > rule.max_session_age_ms) {
    return {
      ok: false,
      reason: 'session_expired_ttl',
      userMessage: 'Игровая сессия устарела. Начните новый забег.',
    };
  }

  if (score > rule.max_score_cap) {
    return {
      ok: false,
      reason: `score_exceeds_cap:${score}>${rule.max_score_cap}`,
      userMessage: 'Счёт превышает допустимый максимум для этой игры.',
    };
  }

  if (score > 0 && serverElapsedMs < rule.min_duration_ms) {
    // Beginner Minesweeper lucky clears (~650-850 pts) or early mine hits (< 1.5s) are soft-rejected without a strike
    const isMinesweeperEarlyFinish = gameId === 'minesweeper' && score <= 900;
    const isSubwayEarlyLoss = gameId === 'subway' && score <= 150;
    const isStackEarlyLoss = (gameId === 'stack' || gameId === 'stack_tower') && score <= 5;
    const isSoftEarlyLoss = isMinesweeperEarlyFinish || isSubwayEarlyLoss || isStackEarlyLoss;
    return {
      ok: false,
      reason: `duration_too_short:${serverElapsedMs}ms<${rule.min_duration_ms}ms`,
      userMessage: isMinesweeperEarlyFinish
        ? 'Партия в Сапёре завершилась слишком быстро для начисления очков. Попробуйте ещё раз!'
        : 'Забег завершился слишком быстро для начисления очков. Сыграйте полноценную партию.',
      ...(isSoftEarlyLoss ? { softReject: true } : {}),
    };
  }

  // Client-reported duration must not contradict server clock by a wide margin
  if (clientDurationMs !== null && clientDurationMs > 0) {
    if (clientDurationMs > serverElapsedMs + 4_000) {
      return {
        ok: false,
        reason: `client_duration_ahead:${clientDurationMs}ms>${serverElapsedMs}ms`,
        userMessage: 'Обнаружено расхождение времени забега. Начните игру заново.',
      };
    }
    const maxDrift = Math.max(10_000, Math.round(serverElapsedMs * 0.55));
    if (score > 0 && serverElapsedMs > 15_000 && Math.abs(clientDurationMs - serverElapsedMs) > maxDrift) {
      return {
        ok: false,
        reason: `client_duration_drift:client=${clientDurationMs}ms,server=${serverElapsedMs}ms`,
        userMessage: 'Время игровой сессии не совпадает с сервером. Начните игру заново.',
      };
    }
  }

  if (score > 0) {
    const elapsedSec = Math.max(0.001, serverElapsedMs / 1000);
    const inOpeningWindow = !hasCheckpoints || serverElapsedMs <= rule.checkpoint_required_after_ms;
    const effectiveRate = inOpeningWindow
      ? (rule.early_max_score_per_second ?? rule.max_plausible_score_per_second)
      : rule.max_plausible_score_per_second;
    const effectiveGrace = inOpeningWindow
      ? (rule.startup_score_grace ?? rule.plausible_score_grace)
      : rule.plausible_score_grace;
    const maxPlausibleScore = Math.ceil(elapsedSec * effectiveRate) + effectiveGrace;
    if (score > maxPlausibleScore) {
      return {
        ok: false,
        reason: `score_rate_exceeded:${score}>${maxPlausibleScore}(${elapsedSec.toFixed(1)}s)`,
        userMessage: 'Счёт не прошёл проверку скорости набора очков. Попробуйте сыграть заново.',
      };
    }
  }

  return { ok: true };
}

export function validateCheckpointUpdate(params: {
  rule: MiniGameAntiCheatRule;
  score: number;
  sessionStartedAtMs: number;
  nowMs: number;
  previousCheckpoints: SessionCheckpointRecord[];
}): AntiCheatResult {
  const { rule, score, sessionStartedAtMs, nowMs, previousCheckpoints } = params;
  const elapsedMs = Math.max(0, nowMs - sessionStartedAtMs);

  if (elapsedMs > rule.max_session_age_ms) {
    return {
      ok: false,
      reason: 'checkpoint_session_expired',
      userMessage: 'Игровая сессия устарела.',
      softReject: true,
    };
  }

  if (score > rule.max_score_cap) {
    return {
      ok: false,
      reason: `checkpoint_score_cap:${score}>${rule.max_score_cap}`,
      userMessage: 'Некорректный прогресс сессии.',
    };
  }

  const prev = previousCheckpoints.length > 0 ? previousCheckpoints[previousCheckpoints.length - 1] : null;
  const prevScore = prev ? prev.score : 0;
  const prevTimeMs = prev ? prev.received_at_ms : sessionStartedAtMs;

  if (score + rule.allow_score_decrease_tolerance < prevScore) {
    return {
      ok: false,
      reason: `checkpoint_non_monotonic:${score}<${prevScore}`,
      userMessage: 'Некорректный прогресс счёта в сессии.',
    };
  }

  const gapMs = Math.max(0, nowMs - prevTimeMs);
  const deltaScore = Math.max(0, score - prevScore);
  if (deltaScore > 0) {
    if (gapMs > rule.max_checkpoint_gap_ms) {
      return {
        ok: false,
        reason: `checkpoint_gap_exceeded:gap=${gapMs}ms,delta=+${deltaScore}`,
        userMessage: 'Слишком большой неподтверждённый интервал между контрольными точками.',
      };
    }
    const cappedGapMs = Math.min(gapMs, rule.max_checkpoint_gap_ms);
    const dtSec = Math.max(1, cappedGapMs / 1000);
    const inOpeningWindow = elapsedMs <= rule.checkpoint_required_after_ms;
    const effectiveRate = inOpeningWindow
      ? (rule.early_max_score_per_second ?? rule.max_plausible_score_per_second)
      : rule.max_plausible_score_per_second;
    const effectiveBurst = inOpeningWindow
      ? (rule.startup_score_grace ?? rule.interval_burst_grace)
      : rule.interval_burst_grace;
    const maxIntervalDelta = Math.ceil(dtSec * effectiveRate * 1.5) + effectiveBurst;
    if (deltaScore > maxIntervalDelta) {
      return {
        ok: false,
        reason: `checkpoint_jump_exceeded:+${deltaScore}>${maxIntervalDelta}(${dtSec.toFixed(1)}s)`,
        userMessage: 'Подозрительный скачок счёта в сессии.',
      };
    }
  }

  return { ok: true };
}

export function validateRunCheckpointsProgression(params: {
  rule: MiniGameAntiCheatRule;
  score: number;
  sessionStartedAtMs: number;
  nowMs: number;
  checkpoints: SessionCheckpointRecord[];
}): AntiCheatResult {
  const { rule, score, sessionStartedAtMs, nowMs, checkpoints } = params;
  if (score <= 0) {
    return { ok: true };
  }

  const elapsedMs = Math.max(0, nowMs - sessionStartedAtMs);

  // Require at least one checkpoint on runs longer than threshold
  if (elapsedMs > rule.checkpoint_required_after_ms && checkpoints.length === 0) {
    return {
      ok: false,
      reason: `missing_checkpoints:elapsed=${elapsedMs}ms,score=${score}`,
      userMessage: 'Не получены контрольные точки игрового процесса. Попробуйте сыграть заново.',
    };
  }

  if (checkpoints.length === 0) {
    return { ok: true };
  }

  // Validate monotonicity, plausible score gain, and active checkpoint cadence across every server-timestamped segment
  let prevScore = 0;
  let prevTimeMs = sessionStartedAtMs;
  let activeElapsedMs = 0;

  const segments: Array<{ score: number; timeMs: number; isFinal: boolean }> = [
    ...checkpoints.map((cp) => ({
      score: cp.score,
      timeMs: cp.received_at_ms,
      isFinal: false,
    })),
    { score, timeMs: nowMs, isFinal: true },
  ];

  for (const seg of segments) {
    const allowedDrop = seg.isFinal
      ? Math.max(
          rule.allow_score_decrease_tolerance,
          rule.allow_final_score_drop_ratio
            ? Math.ceil(prevScore * rule.allow_final_score_drop_ratio)
            : 0
        )
      : rule.allow_score_decrease_tolerance;

    if (seg.score + allowedDrop < prevScore) {
      return {
        ok: false,
        reason: `run_non_monotonic_progression:${seg.score}<${prevScore}`,
        userMessage: 'Нарушена последовательность счёта в игровой сессии.',
      };
    }

    const gapMs = Math.max(0, seg.timeMs - prevTimeMs);
    const deltaScore = Math.max(0, seg.score - prevScore);

    // Pause / background tab tolerance: only collapse long idle gaps where score did NOT grow.
    // Long unconfirmed gaps WITH score growth stay fully counted against expectedMinCheckpoints.
    if (deltaScore === 0 && gapMs > rule.max_checkpoint_gap_ms) {
      activeElapsedMs += rule.max_checkpoint_gap_ms;
    } else {
      activeElapsedMs += gapMs;
    }

    if (deltaScore > 0) {
      if (gapMs > rule.max_checkpoint_gap_ms) {
        return {
          ok: false,
          reason: seg.isFinal
            ? `final_checkpoint_gap_too_large:gap=${gapMs}ms,delta=+${deltaScore}`
            : `checkpoint_gap_too_large:gap=${gapMs}ms,delta=+${deltaScore}`,
          userMessage: 'Слишком большой неподтверждённый интервал набора очков.',
        };
      }

      const cappedGapMs = Math.min(gapMs, rule.max_checkpoint_gap_ms);
      const dtSec = Math.max(1, cappedGapMs / 1000);
      const maxIntervalDelta =
        Math.ceil(dtSec * rule.max_plausible_score_per_second * 1.5) + rule.interval_burst_grace;
      if (deltaScore > maxIntervalDelta) {
        return {
          ok: false,
          reason: `interval_score_spike:+${deltaScore}>${maxIntervalDelta}(${dtSec.toFixed(1)}s)`,
          userMessage: 'Счёт вырос слишком резко за короткий промежуток времени.',
        };
      }
    }

    prevScore = seg.score;
    prevTimeMs = seg.timeMs;
  }

  // On longer active sessions (> 30s), verify checkpoint cadence using unique time buckets from started_at_ms
  if (activeElapsedMs > 30_000) {
    const expectedMinCheckpoints = Math.max(
      1,
      Math.floor((activeElapsedMs - rule.checkpoint_required_after_ms) / rule.max_checkpoint_gap_ms)
    );
    const bucketSizeMs = Math.max(
      DEFAULT_CHECKPOINT_INTERVAL_MS,
      Math.floor(rule.max_checkpoint_gap_ms / 2)
    );
    const uniqueBuckets = new Set<number>();
    for (const cp of checkpoints) {
      const offsetMs = Math.max(0, cp.received_at_ms - sessionStartedAtMs);
      uniqueBuckets.add(Math.floor(offsetMs / bucketSizeMs));
    }
    if (uniqueBuckets.size < expectedMinCheckpoints) {
      return {
        ok: false,
        reason: `insufficient_checkpoints:buckets=${uniqueBuckets.size}<${expectedMinCheckpoints}(elapsed=${elapsedMs}ms,active=${activeElapsedMs}ms)`,
        userMessage: 'Недостаточно подтверждённых этапов забега. Попробуйте сыграть заново.',
      };
    }
  }

  return { ok: true };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFiniteNumberArray(raw: unknown, maxLen: number): number[] | null {
  if (!Array.isArray(raw) || raw.length > maxLen) {
    return null;
  }
  const out: number[] = [];
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      return null;
    }
    out.push(Math.round(item));
  }
  return out;
}

export function validateStackTelemetry(params: {
  score: number;
  serverElapsedMs: number;
  telemetry: unknown;
}): AntiCheatResult {
  const { score, serverElapsedMs, telemetry } = params;
  if (score <= 0) {
    return { ok: true };
  }

  if (!isPlainRecord(telemetry) || telemetry.kind !== 'stack') {
    return {
      ok: false,
      reason: 'stack_missing_telemetry',
      userMessage: 'Отсутствуют данные о ходе партии «Башни». Обновите страницу и сыграйте заново.',
    };
  }

  const floorsBuilt = Number(telemetry.floors_built);
  const perfectDrops = Number(telemetry.perfect_drops ?? 0);
  const maxCombo = Number(telemetry.max_combo ?? 0);
  const dropTimestamps = parseFiniteNumberArray(telemetry.drop_timestamps_ms, 600);

  if (!Number.isInteger(floorsBuilt) || floorsBuilt !== score) {
    return {
      ok: false,
      reason: `stack_floors_mismatch:floors=${floorsBuilt},score=${score}`,
      userMessage: 'Данные этажей «Башни» не совпадают со счётом.',
    };
  }

  if (
    !Number.isInteger(perfectDrops) ||
    perfectDrops < 0 ||
    perfectDrops > score ||
    !Number.isInteger(maxCombo) ||
    maxCombo < 0 ||
    maxCombo > perfectDrops
  ) {
    return {
      ok: false,
      reason: `stack_combo_invalid:perfect=${perfectDrops},combo=${maxCombo},score=${score}`,
      userMessage: 'Некорректные показатели комбо в «Башне».',
    };
  }

  if (!dropTimestamps || dropTimestamps.length !== score) {
    return {
      ok: false,
      reason: `stack_drop_count_mismatch:len=${dropTimestamps?.length ?? -1},score=${score}`,
      userMessage: 'Количество поставленных блоков не совпадает со счётом.',
    };
  }

  const maxAllowedTimestamp = serverElapsedMs + 3_500;
  const intervals: number[] = [];

  for (let i = 0; i < dropTimestamps.length; i++) {
    const t = dropTimestamps[i];
    if (t < 0 || t > maxAllowedTimestamp) {
      return {
        ok: false,
        reason: `stack_timestamp_out_of_bounds:t=${t},elapsed=${serverElapsedMs}`,
        userMessage: 'Временные метки блоков выходят за пределы длительности партии.',
      };
    }
    if (i > 0) {
      const dt = t - dropTimestamps[i - 1];
      if (dt < 140) {
        return {
          ok: false,
          reason: `stack_drop_interval_too_fast:dt=${dt}ms`,
          userMessage: 'Интервал между установкой блоков физически невозможен.',
        };
      }
      intervals.push(dt);
    }
  }

  if (intervals.length >= 3) {
    const avgInterval = intervals.reduce((acc, v) => acc + v, 0) / intervals.length;
    if (avgInterval < 280) {
      return {
        ok: false,
        reason: `stack_avg_interval_too_fast:avg=${avgInterval.toFixed(1)}ms`,
        userMessage: 'Средняя скорость установки блоков превышает допустимую.',
      };
    }

    // Reject trivially scripted constant-interval drops (e.g., exact 500ms, 500ms, 500ms...)
    if (intervals.length >= 7) {
      const variance =
        intervals.reduce((acc, v) => acc + (v - avgInterval) ** 2, 0) / intervals.length;
      const stdDev = Math.sqrt(variance);
      if (stdDev < 3.5) {
        return {
          ok: false,
          reason: `stack_robotic_cadence:stddev=${stdDev.toFixed(2)}ms`,
          userMessage: 'Обнаружен неестественно равномерный автоматический ритм нажатий.',
        };
      }
    }
  }

  return { ok: true };
}

export function validateZumaTelemetry(params: {
  score: number;
  serverElapsedMs: number;
  telemetry: unknown;
}): AntiCheatResult {
  const { score, serverElapsedMs, telemetry } = params;
  if (score <= 0) {
    return { ok: true };
  }

  if (!isPlainRecord(telemetry) || telemetry.kind !== 'zuma') {
    return {
      ok: false,
      reason: 'zuma_missing_telemetry',
      userMessage: 'Отсутствуют данные о ходе партии «Зумы». Обновите страницу и сыграйте заново.',
    };
  }

  const shotsFired = Number(telemetry.shots_fired);
  const matchesCleared = Number(telemetry.matches_cleared);
  const maxCombo = Number(telemetry.max_combo);
  const wavesCleared = Number(telemetry.waves_cleared);
  const milestones = parseFiniteNumberArray(telemetry.milestone_timestamps_ms, 500);

  if (
    !Number.isInteger(shotsFired) ||
    shotsFired < 1 ||
    !Number.isInteger(matchesCleared) ||
    matchesCleared < 1 ||
    !Number.isInteger(maxCombo) ||
    maxCombo < 1 ||
    maxCombo > 25 ||
    !Number.isInteger(wavesCleared) ||
    wavesCleared < 0 ||
    wavesCleared > 100
  ) {
    return {
      ok: false,
      reason: `zuma_invalid_counters:shots=${shotsFired},matches=${matchesCleared},combo=${maxCombo},waves=${wavesCleared}`,
      userMessage: 'Некорректная статистика партии «Зумы».',
    };
  }

  // Zuma shot cooldown is 0.18s (~5.56 shots/sec max physical ceiling). Allow 8.0/sec + 4 grace.
  const elapsedSec = Math.max(1, serverElapsedMs / 1000);
  const maxPossibleShots = Math.ceil(elapsedSec * 8.0) + 4;
  if (shotsFired > maxPossibleShots) {
    return {
      ok: false,
      reason: `zuma_shots_rate_exceeded:shots=${shotsFired}>${maxPossibleShots}`,
      userMessage: 'Число выстрелов превышает физически возможное за время игры.',
    };
  }

  // Every match removes >= 3 marbles (+30 pts min), every wave clear adds +150 pts.
  const minConsistentScore = matchesCleared * 30 + wavesCleared * 150;
  // Upper bound: generous per-match max (up to 16 marbles * 10 * maxCombo) + wave bonuses.
  const effectiveMaxCombo = Math.max(1, Math.min(maxCombo, 15));
  const maxConsistentScore =
    matchesCleared * 160 * effectiveMaxCombo + wavesCleared * 150 + 200;

  if (score < minConsistentScore || score > maxConsistentScore) {
    return {
      ok: false,
      reason: `zuma_score_inconsistent:score=${score},range=[${minConsistentScore},${maxConsistentScore}]`,
      userMessage: 'Счёт не согласуется с количеством комбинаций и волн в «Зуме».',
    };
  }

  // Each wave spawns >= 28 marbles -> needs at least 3 matches per cleared wave even with giant chains
  if (wavesCleared > 0 && matchesCleared < wavesCleared * 3) {
    return {
      ok: false,
      reason: `zuma_waves_matches_mismatch:waves=${wavesCleared},matches=${matchesCleared}`,
      userMessage: 'Некорректное соотношение пройденных волн и комбинаций.',
    };
  }

  // Must have at least 1 shot per ~5 matches (even with huge chain reactions)
  if (shotsFired * 6 < matchesCleared) {
    return {
      ok: false,
      reason: `zuma_shots_matches_mismatch:shots=${shotsFired},matches=${matchesCleared}`,
      userMessage: 'Количество выстрелов не соответствует количеству комбинаций.',
    };
  }

  if (!milestones) {
    return {
      ok: false,
      reason: 'zuma_invalid_milestones',
      userMessage: 'Некорректные временные отметки партии «Зумы».',
    };
  }

  const expectedMinMilestones = Math.min(matchesCleared, 60);
  if (matchesCleared >= 2 && milestones.length < Math.min(expectedMinMilestones, 2)) {
    return {
      ok: false,
      reason: `zuma_missing_milestones:got=${milestones.length},matches=${matchesCleared}`,
      userMessage: 'Недостаточно отметок игровых событий «Зумы».',
    };
  }

  const maxAllowedTimestamp = serverElapsedMs + 3_500;
  for (let i = 0; i < milestones.length; i++) {
    const t = milestones[i];
    if (t < 0 || t > maxAllowedTimestamp) {
      return {
        ok: false,
        reason: `zuma_milestone_out_of_bounds:t=${t},elapsed=${serverElapsedMs}`,
        userMessage: 'Временные отметки событий «Зумы» выходят за пределы партии.',
      };
    }
    if (i > 0 && t < milestones[i - 1]) {
      return {
        ok: false,
        reason: 'zuma_milestones_not_monotonic',
        userMessage: 'Нарушен порядок временных отметок в «Зуме».',
      };
    }
  }

  return { ok: true };
}

export function validateGameTelemetry(params: {
  gameId: string;
  rule: MiniGameAntiCheatRule;
  score: number;
  serverElapsedMs: number;
  telemetry: unknown;
}): AntiCheatResult {
  const { gameId, rule, score, serverElapsedMs, telemetry } = params;
  if (!rule.require_telemetry || score <= 0) {
    return { ok: true };
  }
  if (gameId === 'stack') {
    return validateStackTelemetry({ score, serverElapsedMs, telemetry });
  }
  if (gameId === 'zuma') {
    return validateZumaTelemetry({ score, serverElapsedMs, telemetry });
  }
  return { ok: true };
}
