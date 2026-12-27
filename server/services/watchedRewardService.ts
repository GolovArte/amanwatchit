import type { AppDatabase } from '../db/database.ts';
import type {
  WatchedReviewRewardAwardDTO,
  WatchedReviewRewardProgressDTO,
  WatchedReviewRewardSettingsDTO,
  WatchStatus,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';

const WATCHED_REVIEW_REWARD_SETTINGS_KEY = 'watched_review_rewards';

export const DEFAULT_WATCHED_REVIEW_REWARD_SETTINGS = {
  enabled: true,
  min_review_length: 30,
  coins_per_review: 1,
  milestone_every: 10,
  milestone_bonus_coins: 5,
} as const;

export const MAX_DAILY_WATCHED_REWARDED_TITLES = 50;

interface StoredRewardConfig {
  enabled: boolean;
  min_review_length: number;
  coins_per_review: number;
  milestone_every: number;
  milestone_bonus_coins: number;
}

function parseBoundedInt(
  raw: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    return fallback;
  }
  return num;
}

function assertBoundedInt(
  raw: unknown,
  label: string,
  min: number,
  max: number
): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    throw new AppError(400, `Поле «${label}» должно быть целым числом от ${min} до ${max}.`);
  }
  return raw;
}

export function getWatchedReviewRewardSettings(db: AppDatabase): WatchedReviewRewardSettingsDTO {
  const row = db
    .prepare(
      `SELECT value, updated_by_username, updated_at
       FROM site_settings
       WHERE key = ?`
    )
    .get(WATCHED_REVIEW_REWARD_SETTINGS_KEY) as
    | { value: string; updated_by_username: string | null; updated_at: string | null }
    | undefined;

  if (!row) {
    return {
      ...DEFAULT_WATCHED_REVIEW_REWARD_SETTINGS,
      updated_by_username: null,
      updated_at: null,
    };
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<StoredRewardConfig>;
    return {
      enabled:
        typeof parsed.enabled === 'boolean'
          ? parsed.enabled
          : DEFAULT_WATCHED_REVIEW_REWARD_SETTINGS.enabled,
      min_review_length: parseBoundedInt(
        parsed.min_review_length,
        DEFAULT_WATCHED_REVIEW_REWARD_SETTINGS.min_review_length,
        0,
        500
      ),
      coins_per_review: parseBoundedInt(
        parsed.coins_per_review,
        DEFAULT_WATCHED_REVIEW_REWARD_SETTINGS.coins_per_review,
        0,
        1000
      ),
      milestone_every: parseBoundedInt(
        parsed.milestone_every,
        DEFAULT_WATCHED_REVIEW_REWARD_SETTINGS.milestone_every,
        0,
        1000
      ),
      milestone_bonus_coins: parseBoundedInt(
        parsed.milestone_bonus_coins,
        DEFAULT_WATCHED_REVIEW_REWARD_SETTINGS.milestone_bonus_coins,
        0,
        10000
      ),
      updated_by_username: row.updated_by_username,
      updated_at: row.updated_at,
    };
  } catch {
    return {
      ...DEFAULT_WATCHED_REVIEW_REWARD_SETTINGS,
      updated_by_username: row.updated_by_username,
      updated_at: row.updated_at,
    };
  }
}

export function updateWatchedReviewRewardSettings(
  db: AppDatabase,
  adminUserId: number,
  adminUsername: string,
  payload: {
    enabled?: unknown;
    min_review_length?: unknown;
    coins_per_review?: unknown;
    milestone_every?: unknown;
    milestone_bonus_coins?: unknown;
  }
): WatchedReviewRewardSettingsDTO {
  const current = getWatchedReviewRewardSettings(db);

  const nextEnabled =
    payload.enabled !== undefined
      ? (() => {
          if (typeof payload.enabled !== 'boolean') {
            throw new AppError(400, 'Поле «enabled» должно быть булевым значением.');
          }
          return payload.enabled;
        })()
      : current.enabled;

  const nextMinReviewLength =
    payload.min_review_length !== undefined
      ? assertBoundedInt(payload.min_review_length, 'Минимальная длина отзыва', 0, 500)
      : current.min_review_length;

  const nextCoinsPerReview =
    payload.coins_per_review !== undefined
      ? assertBoundedInt(payload.coins_per_review, 'Е-баллов за тайтл', 0, 1000)
      : current.coins_per_review;

  const nextMilestoneEvery =
    payload.milestone_every !== undefined
      ? assertBoundedInt(payload.milestone_every, 'Тайтлов до бонуса', 0, 1000)
      : current.milestone_every;

  const nextMilestoneBonusCoins =
    payload.milestone_bonus_coins !== undefined
      ? assertBoundedInt(payload.milestone_bonus_coins, 'Бонус за серию', 0, 10000)
      : current.milestone_bonus_coins;

  const serialized = JSON.stringify({
    enabled: nextEnabled,
    min_review_length: nextMinReviewLength,
    coins_per_review: nextCoinsPerReview,
    milestone_every: nextMilestoneEvery,
    milestone_bonus_coins: nextMilestoneBonusCoins,
  } satisfies StoredRewardConfig);

  db.prepare(
    `INSERT INTO site_settings (key, value, updated_by_user_id, updated_by_username, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(WATCHED_REVIEW_REWARD_SETTINGS_KEY, serialized, adminUserId, adminUsername);

  const updated = getWatchedReviewRewardSettings(db);
  if (updated.enabled) {
    backfillAllWatchedReviewRewards(db);
  }
  return updated;
}

function computeNextMilestone(milestoneCount: number, milestoneEvery: number): number | null {
  if (milestoneEvery <= 0) return null;
  return (Math.floor(milestoneCount / milestoneEvery) + 1) * milestoneEvery;
}

export interface WatchedReviewBackfillSummary {
  awarded_reviews: number;
  total_coins_awarded: number;
}

function getTodayWatchedRewardCount(db: AppDatabase, userId: number): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM watched_review_rewards
       WHERE user_id = ? AND date(created_at) = date('now')`
    )
    .get(userId) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

/**
 * Idempotently credits previously added titles for a specific user:
 * - In 'watching' and 'plan_to_watch': any title without a reward record receives base per-title coins (no review length check, no milestone credit).
 * - In 'watched': entries with notes > `min_review_length` receive base per-title coins (if not yet paid) and count toward the 'watched' milestone bonus.
 */
export function backfillWatchedReviewRewardsForUser(
  db: AppDatabase,
  userId: number
): WatchedReviewBackfillSummary {
  const settings = getWatchedReviewRewardSettings(db);
  const hasMilestoneProgram =
    settings.milestone_every > 0 && settings.milestone_bonus_coins > 0;
  const hasAnyReward =
    settings.enabled && (settings.coins_per_review > 0 || hasMilestoneProgram);
  if (!hasAnyReward) {
    return { awarded_reviews: 0, total_coins_awarded: 0 };
  }

  let todayCount = getTodayWatchedRewardCount(db, userId);

  const candidates = db
    .prepare(
      `SELECT
         we.id,
         we.title_id,
         we.watch_status,
         we.notes,
         EXISTS (
           SELECT 1 FROM watched_review_rewards wr
           WHERE wr.user_id = we.added_by_user_id AND wr.title_id = we.title_id
         ) AS has_existing_reward
       FROM watched_entries we
       JOIN users u ON u.id = we.added_by_user_id
       JOIN titles t ON t.id = we.title_id
       WHERE we.added_by_user_id = ?
         AND u.is_active = 1
         AND (
           t.tmdb_id IS NOT NULL
           OR t.igdb_id IS NOT NULL
           OR t.mangadex_id IS NOT NULL
           OR t.comicvine_id IS NOT NULL
           OR EXISTS (SELECT 1 FROM catalog_items ci WHERE ci.title_id = t.id)
         )
         AND (
           (we.watch_status != 'watched' AND NOT EXISTS (
             SELECT 1 FROM watched_review_rewards wr
             WHERE wr.user_id = we.added_by_user_id AND wr.title_id = we.title_id
           ))
           OR
           (we.watch_status = 'watched'
            AND we.notes IS NOT NULL
            AND TRIM(we.notes) != ''
            AND NOT EXISTS (
              SELECT 1 FROM watched_review_rewards wr
              WHERE wr.user_id = we.added_by_user_id
                AND wr.title_id = we.title_id
                AND wr.counts_for_milestone = 1
            ))
         )
       ORDER BY we.created_at ASC, we.id ASC`
    )
    .all(userId) as Array<{
    id: number;
    title_id: number;
    watch_status: WatchStatus;
    notes: string | null;
    has_existing_reward: number;
  }>;

  if (candidates.length === 0) {
    return { awarded_reviews: 0, total_coins_awarded: 0 };
  }

  let awardedReviews = 0;
  let totalCoinsAwarded = 0;

  for (const row of candidates) {
    const isNewReward = row.has_existing_reward === 0;
    if (isNewReward && todayCount >= MAX_DAILY_WATCHED_REWARDED_TITLES) {
      continue;
    }
    if (
      row.watch_status === 'watched' &&
      (row.notes ?? '').trim().length <= settings.min_review_length
    ) {
      continue;
    }
    if (row.watch_status !== 'watched' && settings.coins_per_review <= 0) {
      continue;
    }

    const award = evaluateWatchedReviewReward(
      db,
      userId,
      row.title_id,
      row.id,
      row.watch_status,
      row.notes
    );
    if (isNewReward && award && award.review_coins >= 0) {
      todayCount += 1;
    }
    if (award && award.coins_awarded > 0) {
      awardedReviews += 1;
      totalCoinsAwarded += award.coins_awarded;
    }
  }

  return {
    awarded_reviews: awardedReviews,
    total_coins_awarded: totalCoinsAwarded,
  };
}

/**
 * Idempotently credits previously added qualifying entries across all active users.
 * Safe to invoke on every server startup or after reward settings are updated.
 */
export function backfillAllWatchedReviewRewards(db: AppDatabase): WatchedReviewBackfillSummary {
  const settings = getWatchedReviewRewardSettings(db);
  const hasMilestoneProgram =
    settings.milestone_every > 0 && settings.milestone_bonus_coins > 0;
  const hasAnyReward =
    settings.enabled && (settings.coins_per_review > 0 || hasMilestoneProgram);
  if (!hasAnyReward) {
    return { awarded_reviews: 0, total_coins_awarded: 0 };
  }

  const todayCountByUser = new Map<number, number>();
  const todayRows = db
    .prepare(
      `SELECT user_id, COUNT(*) AS cnt
       FROM watched_review_rewards
       WHERE date(created_at) = date('now')
       GROUP BY user_id`
    )
    .all() as Array<{ user_id: number; cnt: number }>;
  for (const r of todayRows) {
    todayCountByUser.set(r.user_id, Number(r.cnt ?? 0));
  }

  const candidates = db
    .prepare(
      `SELECT
         we.id,
         we.added_by_user_id AS user_id,
         we.title_id,
         we.watch_status,
         we.notes,
         EXISTS (
           SELECT 1 FROM watched_review_rewards wr
           WHERE wr.user_id = we.added_by_user_id AND wr.title_id = we.title_id
         ) AS has_existing_reward
       FROM watched_entries we
       JOIN users u ON u.id = we.added_by_user_id
       JOIN titles t ON t.id = we.title_id
       WHERE u.is_active = 1
         AND (
           t.tmdb_id IS NOT NULL
           OR t.igdb_id IS NOT NULL
           OR t.mangadex_id IS NOT NULL
           OR t.comicvine_id IS NOT NULL
           OR EXISTS (SELECT 1 FROM catalog_items ci WHERE ci.title_id = t.id)
         )
         AND (
           (we.watch_status != 'watched' AND NOT EXISTS (
             SELECT 1 FROM watched_review_rewards wr
             WHERE wr.user_id = we.added_by_user_id AND wr.title_id = we.title_id
           ))
           OR
           (we.watch_status = 'watched'
            AND we.notes IS NOT NULL
            AND TRIM(we.notes) != ''
            AND NOT EXISTS (
              SELECT 1 FROM watched_review_rewards wr
              WHERE wr.user_id = we.added_by_user_id
                AND wr.title_id = we.title_id
                AND wr.counts_for_milestone = 1
            ))
         )
       ORDER BY we.added_by_user_id ASC, we.created_at ASC, we.id ASC`
    )
    .all() as Array<{
    id: number;
    user_id: number;
    title_id: number;
    watch_status: WatchStatus;
    notes: string | null;
    has_existing_reward: number;
  }>;

  if (candidates.length === 0) {
    return { awarded_reviews: 0, total_coins_awarded: 0 };
  }

  let awardedReviews = 0;
  let totalCoinsAwarded = 0;

  for (const row of candidates) {
    const isNewReward = row.has_existing_reward === 0;
    const currentUserTodayCount = todayCountByUser.get(row.user_id) ?? 0;
    if (isNewReward && currentUserTodayCount >= MAX_DAILY_WATCHED_REWARDED_TITLES) {
      continue;
    }
    if (
      row.watch_status === 'watched' &&
      (row.notes ?? '').trim().length <= settings.min_review_length
    ) {
      continue;
    }
    if (row.watch_status !== 'watched' && settings.coins_per_review <= 0) {
      continue;
    }

    const award = evaluateWatchedReviewReward(
      db,
      row.user_id,
      row.title_id,
      row.id,
      row.watch_status,
      row.notes
    );
    if (isNewReward && award && award.review_coins >= 0) {
      todayCountByUser.set(row.user_id, currentUserTodayCount + 1);
    }
    if (award && award.coins_awarded > 0) {
      awardedReviews += 1;
      totalCoinsAwarded += award.coins_awarded;
    }
  }

  return {
    awarded_reviews: awardedReviews,
    total_coins_awarded: totalCoinsAwarded,
  };
}

export function getUserWatchedRewardProgress(
  db: AppDatabase,
  userId: number
): WatchedReviewRewardProgressDTO {
  const backfill = backfillWatchedReviewRewardsForUser(db, userId);
  const settings = getWatchedReviewRewardSettings(db);

  const rows = db
    .prepare(
      `SELECT title_id, review_coins, milestone_bonus_coins, counts_for_milestone
       FROM watched_review_rewards
       WHERE user_id = ?
       ORDER BY id ASC`
    )
    .all(userId) as Array<{
    title_id: number;
    review_coins: number;
    milestone_bonus_coins: number;
    counts_for_milestone: number;
  }>;

  const userBalanceRow = db
    .prepare('SELECT coins_balance FROM users WHERE id = ?')
    .get(userId) as { coins_balance: number } | undefined;

  const rewardedTitleIds = rows.map((r) => r.title_id);
  const milestoneTitleIds = rows
    .filter((r) => r.counts_for_milestone === 1)
    .map((r) => r.title_id);
  const milestoneCount = milestoneTitleIds.length;
  const totalCoinsEarned = rows.reduce(
    (sum, r) => sum + r.review_coins + r.milestone_bonus_coins,
    0
  );

  const hasMilestone = settings.milestone_every > 0 && settings.milestone_bonus_coins > 0;
  const nextMilestoneAt = hasMilestone
    ? computeNextMilestone(milestoneCount, settings.milestone_every)
    : null;
  const currentMilestoneProgress = hasMilestone
    ? milestoneCount % settings.milestone_every
    : 0;
  const reviewsUntilMilestone =
    hasMilestone && nextMilestoneAt !== null ? nextMilestoneAt - milestoneCount : 0;

  return {
    settings,
    rewarded_reviews_count: milestoneCount,
    rewarded_title_ids: rewardedTitleIds,
    milestone_title_ids: milestoneTitleIds,
    current_milestone_progress: currentMilestoneProgress,
    reviews_until_milestone: reviewsUntilMilestone,
    next_milestone_at: nextMilestoneAt,
    total_coins_earned: totalCoinsEarned,
    coins_balance: userBalanceRow?.coins_balance,
    newly_awarded_coins: backfill.total_coins_awarded,
    newly_awarded_reviews: backfill.awarded_reviews,
  };
}

/**
 * Atomically evaluates and awards coins for a user's title on the Watched page:
 * - In 'watching' / 'plan_to_watch': awards `coins_per_review` (+1) once per `(user_id, title_id)`
 *   with no review length requirement, and does NOT count toward the milestone streak (`counts_for_milestone = 0`).
 * - In 'watched': requires `notes.trim().length > min_review_length` (default > 30).
 *   Awards `coins_per_review` (if not already awarded in another tab) AND counts toward the
 *   'watched' milestone streak (`counts_for_milestone = 1`), granting `milestone_bonus_coins`
 *   every `milestone_every` qualifying 'watched' reviews.
 */
export function evaluateWatchedReviewReward(
  db: AppDatabase,
  userId: number,
  titleId: number | null,
  watchedEntryId: number,
  watchStatus: WatchStatus,
  notes: string | null
): WatchedReviewRewardAwardDTO | null {
  if (!titleId || titleId <= 0) {
    return null;
  }

  const isWatchedTab = watchStatus === 'watched';
  const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';

  const runEval = (): WatchedReviewRewardAwardDTO | null => {
    const settings = getWatchedReviewRewardSettings(db);
    if (!settings.enabled) {
      return null;
    }

    const hasMilestoneProgram =
      settings.milestone_every > 0 && settings.milestone_bonus_coins > 0;

    if (isWatchedTab) {
      if (settings.coins_per_review <= 0 && !hasMilestoneProgram) {
        return null;
      }
      // "отзыв больше 30 символов" => strictly greater than min_review_length (only in 'watched')
      if (trimmedNotes.length <= settings.min_review_length) {
        return null;
      }
    } else {
      // In 'watching' and 'plan_to_watch', only base per-title coins apply (no milestone, no length check)
      if (settings.coins_per_review <= 0) {
        return null;
      }
    }

    const userRow = db
      .prepare('SELECT id, coins_balance, is_active FROM users WHERE id = ?')
      .get(userId) as { id: number; coins_balance: number; is_active: number } | undefined;

    if (!userRow || !userRow.is_active) {
      return null;
    }

    // Only titles backed by verified external metadata (TMDB/IGDB/MangaDex/ComicVine)
    // or present in the club catalog are eligible for coin rewards — arbitrary manual
    // title strings cannot be farmed for coins.
    const eligibleTitle = db
      .prepare(
        `SELECT t.id
         FROM titles t
         WHERE t.id = ?
           AND (
             t.tmdb_id IS NOT NULL
             OR t.igdb_id IS NOT NULL
             OR t.mangadex_id IS NOT NULL
             OR t.comicvine_id IS NOT NULL
             OR EXISTS (SELECT 1 FROM catalog_items ci WHERE ci.title_id = t.id)
           )
         LIMIT 1`
      )
      .get(titleId) as { id: number } | undefined;

    if (!eligibleTitle) {
      return null;
    }

    const existingReward = db
      .prepare(
        `SELECT id, counts_for_milestone
         FROM watched_review_rewards
         WHERE user_id = ? AND title_id = ?`
      )
      .get(userId, titleId) as { id: number; counts_for_milestone: number } | undefined;

    let reviewCoins = 0;

    if (existingReward) {
      // If not in 'watched' tab, or already counted for milestone in 'watched', nothing more to award
      if (!isWatchedTab || existingReward.counts_for_milestone === 1) {
        return null;
      }
      // Title already earned +1 in 'watching'/'plan_to_watch'; now upgrade it to count for 'watched' milestone
      db.prepare(
        `UPDATE watched_review_rewards
         SET counts_for_milestone = 1, watched_entry_id = ?
         WHERE id = ?`
      ).run(watchedEntryId, existingReward.id);
    } else {
      const todayRewardsRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM watched_review_rewards
           WHERE user_id = ? AND date(created_at) = date('now')`
        )
        .get(userId) as { cnt: number };

      if ((todayRewardsRow?.cnt ?? 0) >= MAX_DAILY_WATCHED_REWARDED_TITLES) {
        return null;
      }

      reviewCoins = settings.coins_per_review;
      try {
        db.prepare(
          `INSERT INTO watched_review_rewards (
             user_id, title_id, watched_entry_id, review_coins, milestone_bonus_coins, counts_for_milestone
           ) VALUES (?, ?, ?, ?, 0, ?)`
        ).run(userId, titleId, watchedEntryId, reviewCoins, isWatchedTab ? 1 : 0);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('UNIQUE constraint failed')) {
          return null;
        }
        throw err;
      }
    }

    const countRow = db
      .prepare(
        'SELECT COUNT(*) AS cnt FROM watched_review_rewards WHERE user_id = ? AND counts_for_milestone = 1'
      )
      .get(userId) as { cnt: number };
    const totalMilestoneCount = countRow.cnt;

    let milestoneBonusCoins = 0;
    let milestoneReached: number | null = null;

    if (
      isWatchedTab &&
      hasMilestoneProgram &&
      totalMilestoneCount > 0 &&
      totalMilestoneCount % settings.milestone_every === 0
    ) {
      const existingMilestone = db
        .prepare(
          `SELECT id FROM watched_review_milestones
           WHERE user_id = ? AND milestone_count = ?`
        )
        .get(userId, totalMilestoneCount) as { id: number } | undefined;

      if (!existingMilestone) {
        db.prepare(
          `INSERT INTO watched_review_milestones (user_id, milestone_count, coins_awarded)
           VALUES (?, ?, ?)`
        ).run(userId, totalMilestoneCount, settings.milestone_bonus_coins);

        milestoneBonusCoins = settings.milestone_bonus_coins;
        milestoneReached = totalMilestoneCount;

        db.prepare(
          `UPDATE watched_review_rewards
           SET milestone_bonus_coins = ?
           WHERE user_id = ? AND title_id = ?`
        ).run(milestoneBonusCoins, userId, titleId);
      }
    }

    const totalAwarded = reviewCoins + milestoneBonusCoins;

    if (reviewCoins > 0) {
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_title_id)
         VALUES (?, ?, 'watched_review_reward', ?)`
      ).run(userId, reviewCoins, titleId);
    }

    if (milestoneBonusCoins > 0) {
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_title_id)
         VALUES (?, ?, 'watched_milestone_bonus', ?)`
      ).run(userId, milestoneBonusCoins, titleId);
    }

    if (totalAwarded > 0) {
      db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
        totalAwarded,
        userId
      );
    }

    if (totalAwarded <= 0) {
      return null;
    }

    const updatedUser = db
      .prepare('SELECT coins_balance FROM users WHERE id = ?')
      .get(userId) as { coins_balance: number };

    const nextMilestoneAt = hasMilestoneProgram
      ? computeNextMilestone(totalMilestoneCount, settings.milestone_every)
      : null;

    return {
      coins_awarded: totalAwarded,
      review_coins: reviewCoins,
      milestone_bonus_coins: milestoneBonusCoins,
      milestone_reached: milestoneReached,
      rewarded_reviews_count: totalMilestoneCount,
      next_milestone_at: nextMilestoneAt,
      coins_balance: updatedUser.coins_balance,
      watch_status: watchStatus,
    };
  };

  if (db.inTransaction) {
    return runEval();
  }
  const tx = db.transaction(runEval);
  return tx.immediate();
}
