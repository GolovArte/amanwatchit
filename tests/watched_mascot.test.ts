import { describe, expect, it } from 'vitest';
import type { TitleSeasonDTO, WatchedReviewRewardProgressDTO } from '../src/types';
import {
  WATCHED_BACKLOG_ROAST_THRESHOLD,
  classifyWatchedRating,
  computeReviewRewardProgress,
  getWatchedCompletionBadgeText,
  isBacklogOverloaded,
  isLastEpisodeMarked,
  isLastReadingUnitMarked,
  pickWatchedBacklogRoast,
  pickWatchedClickLine,
  pickWatchedCollectionGuardLine,
  pickWatchedCompletionLines,
  pickWatchedDomainLines,
  pickWatchedEmptyStateLines,
  pickWatchedRatingReaction,
  pickWatchedReviewMotivatorLine,
  pickWatchedStatusChangeLines,
} from '../src/features/watched/watchedMascotLogic';

function makeRewardProgress(
  overrides: Partial<WatchedReviewRewardProgressDTO> = {}
): WatchedReviewRewardProgressDTO {
  return {
    settings: {
      enabled: true,
      min_review_length: 80,
      coins_per_review: 10,
      milestone_every: 5,
      milestone_bonus_coins: 25,
      updated_by_username: null,
      updated_at: null,
    },
    rewarded_reviews_count: 1,
    rewarded_title_ids: [42],
    current_milestone_progress: 1,
    reviews_until_milestone: 4,
    next_milestone_at: 5,
    total_coins_earned: 10,
    ...overrides,
  };
}

describe('watchedMascotLogic', () => {
  it('classifies half-star ratings (1..10) into high, mid, and low tiers', () => {
    expect(classifyWatchedRating(null)).toBeNull();
    expect(classifyWatchedRating(undefined)).toBeNull();
    expect(classifyWatchedRating(0)).toBeNull();
    expect(classifyWatchedRating(1)).toBe('low');
    expect(classifyWatchedRating(2)).toBe('low');
    expect(classifyWatchedRating(3)).toBe('low');
    expect(classifyWatchedRating(4)).toBe('mid');
    expect(classifyWatchedRating(8)).toBe('mid');
    expect(classifyWatchedRating(9)).toBe('high');
    expect(classifyWatchedRating(10)).toBe('high');
  });

  it('detects backlog overload strictly above 30 planned titles', () => {
    expect(WATCHED_BACKLOG_ROAST_THRESHOLD).toBe(30);
    expect(isBacklogOverloaded(0)).toBe(false);
    expect(isBacklogOverloaded(30)).toBe(false);
    expect(isBacklogOverloaded(31)).toBe(true);
    expect(isBacklogOverloaded(85)).toBe(true);
  });

  it('detects when the final episode of the final season is marked', () => {
    const seasons: TitleSeasonDTO[] = [
      { season_number: 1, name: 'Сезон 1', episode_count: 10 },
      { season_number: 2, name: 'Сезон 2', episode_count: 8 },
    ];
    expect(isLastEpisodeMarked(seasons, 1, 10)).toBe(false);
    expect(isLastEpisodeMarked(seasons, 2, 7)).toBe(false);
    expect(isLastEpisodeMarked(seasons, 2, 8)).toBe(true);
    expect(isLastEpisodeMarked([], 1, 1)).toBe(false);
    expect(isLastEpisodeMarked(null, 1, 1)).toBe(false);
  });

  it('detects when the final manga chapter or comic issue is marked', () => {
    expect(isLastReadingUnitMarked('manga', 138, '139', null)).toBe(false);
    expect(isLastReadingUnitMarked('manga', 139, '139', null)).toBe(true);
    expect(isLastReadingUnitMarked('manga', 50, '50.5', null)).toBe(true);
    expect(isLastReadingUnitMarked('comic', 11, null, 12)).toBe(false);
    expect(isLastReadingUnitMarked('comic', 12, null, 12)).toBe(true);
    expect(isLastReadingUnitMarked('movie', 1, '1', 1)).toBe(false);
  });

  it('computes live review reward progress accurately around min_review_length + 1', () => {
    const progress = makeRewardProgress();
    // min_review_length = 80 => requiredLen = 81
    const below = computeReviewRewardProgress('а'.repeat(80), progress, 99);
    expect(below.active).toBe(true);
    expect(below.alreadyRewarded).toBe(false);
    expect(below.qualifies).toBe(false);
    expect(below.requiredLen).toBe(81);
    expect(below.remaining).toBe(1);

    const exact = computeReviewRewardProgress('а'.repeat(81), progress, 99);
    expect(exact.qualifies).toBe(true);
    expect(exact.remaining).toBe(0);
    expect(exact.pct).toBe(100);

    const already = computeReviewRewardProgress('коротко', progress, 42);
    expect(already.alreadyRewarded).toBe(true);
    expect(already.qualifies).toBe(false);

    const disabled = computeReviewRewardProgress(
      'а'.repeat(120),
      makeRewardProgress({
        settings: {
          enabled: false,
          min_review_length: 80,
          coins_per_review: 10,
          milestone_every: 5,
          milestone_bonus_coins: 25,
          updated_by_username: null,
          updated_at: null,
        },
      }),
      99
    );
    expect(disabled.active).toBe(false);
    expect(disabled.qualifies).toBe(false);
  });

  it('returns domain-specific completion badges and lines', () => {
    expect(getWatchedCompletionBadgeText('video')).toBe('Просмотрено!');
    expect(getWatchedCompletionBadgeText('game')).toBe('Пройдено!');
    expect(getWatchedCompletionBadgeText('reading')).toBe('Прочитано!');

    for (const domain of ['video', 'game', 'reading', 'also'] as const) {
      const lines = pickWatchedDomainLines(domain, 0.2);
      expect(lines.snezhok.length).toBeGreaterThan(5);
      expect(lines.ugolyok.length).toBeGreaterThan(5);
    }
  });

  it('triggers Ugolyok backlog roast on plan_to_watch when count > 30', () => {
    const calm = pickWatchedStatusChangeLines('plan_to_watch', 'video', 12, 0.1);
    expect(calm.isBacklogRoast).toBe(false);

    const roast = pickWatchedStatusChangeLines('plan_to_watch', 'video', 42, 0.1);
    expect(roast.isBacklogRoast).toBe(true);
    expect(roast.ugolyok).toContain('42');

    const clickRoast = pickWatchedClickLine('ugolyok', 'game', 'plan_to_watch', 35, 0.1);
    expect(clickRoast).toContain('35');
    expect(pickWatchedBacklogRoast(35, 'reading', 0.2)).toContain('35');
  });

  it('returns high/low rating reactions, completion, review motivator, collection guard, and empty state lines', () => {
    const high = pickWatchedRatingReaction(10, 'video', 'Интерстеллар', 0.1);
    expect(high.tier).toBe('high');
    expect(high.snezhok).toContain('5★');

    const low = pickWatchedRatingReaction(2, 'game', 'Плохая игра', 0.1);
    expect(low.tier).toBe('low');
    expect(low.ugolyok).toContain('1★');

    const comp = pickWatchedCompletionLines('Берсерк', 'reading', 10, 15, 0.1);
    expect(comp.badgeText).toBe('Прочитано!');
    expect(comp.snezhok).toContain('+15');

    expect(pickWatchedReviewMotivatorLine('snezhok', 'celebrate', 0, 'video')).toContain('монетки');
    expect(pickWatchedReviewMotivatorLine('ugolyok', 'low_rating', 20, 'video')).toContain('жёстче');
    expect(pickWatchedCollectionGuardLine('snezhok', 'Властелин колец', 3, 'video')).toContain('Властелин');

    const empty = pickWatchedEmptyStateLines('no_search_results', 'video', 'watched', 0.1);
    expect(empty.snezhok.length).toBeGreaterThan(5);
    expect(empty.ugolyok.length).toBeGreaterThan(5);
  });
});
