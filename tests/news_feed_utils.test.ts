import { describe, expect, it } from 'vitest';
import type { TimelineNewsPostEntry } from '../src/features/news/NewsPostTimelineCard';
import {
  buildNewsFeedSegments,
  buildNewsStoriesQueue,
  formatNewsDayDividerLabel,
  getLocalDayKey,
  getStoryProgressWindow,
  getStorySlideDurationMs,
} from '../src/features/news/newsFeedUtils';
import { isStoryInteractiveTarget } from '../src/features/news/NewsStoriesViewer';

function makeEntry(
  id: number,
  localDate: Date,
  isPinned = false,
  overrides?: Partial<TimelineNewsPostEntry['post']>
): TimelineNewsPostEntry {
  const iso = localDate.toISOString();
  return {
    post: {
      id,
      author_id: 2,
      author_username: 'author',
      author_role: 'user',
      title: `Post ${id}`,
      body: `Body ${id}`,
      image_urls: [],
      is_pinned: isPinned,
      collapsed_by_me: false,
      likes_count: 0,
      liked_by_me: false,
      comments_count: 0,
      views_count: 0,
      viewer_usernames: [],
      created_at: iso,
      updated_at: iso,
      ...overrides,
    },
    date: localDate,
    formattedDate: '',
    formattedTime: '',
  };
}

describe('newsFeedUtils', () => {
  const now = new Date(2026, 11, 24, 15, 0, 0); // 24 Dec 2026 local

  it('форматирует разделители дат для сегодня, вчера, текущего и прошлого года', () => {
    expect(formatNewsDayDividerLabel(new Date(2026, 11, 24, 10, 0), now)).toMatch(/^Сегодня · 24 /);
    expect(formatNewsDayDividerLabel(new Date(2026, 11, 23, 18, 0), now)).toMatch(/^Вчера · 23 /);
    expect(formatNewsDayDividerLabel(new Date(2026, 11, 20, 12, 0), now)).not.toContain('2026');
    expect(formatNewsDayDividerLabel(new Date(2025, 11, 20, 12, 0), now)).toContain('2025');
    expect(getLocalDayKey(new Date(2026, 11, 24, 10, 0))).toBe('2026-12-24');
  });

  it('вставляет линию даты между постами разных дней и не смешивает дни в одном блоке', () => {
    const regular = [
      makeEntry(3, new Date(2026, 11, 24, 14, 0)),
      makeEntry(2, new Date(2026, 11, 24, 9, 0)),
      makeEntry(1, new Date(2026, 11, 22, 18, 0)),
    ];

    const segments = buildNewsFeedSegments([], regular, new Set(), now);
    expect(segments.map((s) => s.type)).toEqual([
      'date-divider',
      'posts',
      'date-divider',
      'posts',
    ]);
    expect(segments[0].type === 'date-divider' && segments[0].dayKey).toBe('2026-12-24');
    expect(segments[1].type === 'posts' && segments[1].entries.map((e) => e.post.id)).toEqual([
      3, 2,
    ]);
    expect(segments[2].type === 'date-divider' && segments[2].dayKey).toBe('2026-12-22');
    expect(segments[3].type === 'posts' && segments[3].entries.map((e) => e.post.id)).toEqual([1]);
  });

  it('вставляет линию новых и просмотренных постов внутри одного дня', () => {
    const regular = [
      makeEntry(4, new Date(2026, 11, 24, 14, 0)), // unread
      makeEntry(3, new Date(2026, 11, 24, 12, 0)), // unread
      makeEntry(2, new Date(2026, 11, 24, 9, 0)), // seen
      makeEntry(1, new Date(2026, 11, 23, 20, 0)), // seen
    ];

    const segments = buildNewsFeedSegments([], regular, new Set([4, 3]), now);
    expect(segments.map((s) => s.type)).toEqual([
      'date-divider',
      'posts',
      'unread-divider',
      'posts',
      'date-divider',
      'posts',
    ]);
    expect(segments[1].type === 'posts' && segments[1].entries.map((e) => e.post.id)).toEqual([
      4, 3,
    ]);
    expect(segments[2].type === 'unread-divider' && segments[2].unreadCount).toBe(2);
    expect(segments[3].type === 'posts' && segments[3].entries.map((e) => e.post.id)).toEqual([2]);
  });

  it('вставляет линию новых постов перед разделителем следующего дня, если новые и старые посты в разных днях', () => {
    const regular = [
      makeEntry(2, new Date(2026, 11, 24, 14, 0)), // unread
      makeEntry(1, new Date(2026, 11, 23, 20, 0)), // seen
    ];

    const segments = buildNewsFeedSegments([], regular, new Set([2]), now);
    expect(segments.map((s) => s.type)).toEqual([
      'date-divider',
      'posts',
      'unread-divider',
      'date-divider',
      'posts',
    ]);
  });

  it('не показывает линию новых постов, если все посты новые или все уже просмотрены, но показывает после закреплённого нового поста', () => {
    const regular = [
      makeEntry(2, new Date(2026, 11, 24, 14, 0)),
      makeEntry(1, new Date(2026, 11, 23, 20, 0)),
    ];

    const allUnread = buildNewsFeedSegments([], regular, new Set([2, 1]), now);
    expect(allUnread.some((s) => s.type === 'unread-divider')).toBe(false);

    const pinnedUnread = [makeEntry(10, new Date(2026, 11, 24, 15, 0), true)];
    const withPinnedUnread = buildNewsFeedSegments(pinnedUnread, regular, new Set([10]), now);
    expect(withPinnedUnread.map((s) => s.type)).toEqual([
      'posts',
      'unread-divider',
      'date-divider',
      'posts',
      'date-divider',
      'posts',
    ]);
  });

  it('Stories: всегда показывает все несвёрнутые закреплённые посты первыми, затем всю остальную ленту без дублей', () => {
    const pinned = [
      // Uncollapsed & unread in session -> FIRST
      makeEntry(103, new Date(2026, 11, 24, 14, 0), true, {
        collapsed_by_me: false,
        viewer_usernames: ['alice'],
      }),
      // Collapsed -> skipped from pinned priority block, falls into chronological feed
      makeEntry(102, new Date(2026, 11, 24, 13, 0), true, {
        collapsed_by_me: true,
        viewer_usernames: [],
      }),
      // Uncollapsed & already viewed -> STILL stays in pinned priority block (with isUnseen: false)
      makeEntry(101, new Date(2026, 11, 24, 12, 0), true, {
        collapsed_by_me: false,
        viewer_usernames: ['alice'],
      }),
      // Uncollapsed & unseen via viewer_usernames -> stays in pinned priority block
      makeEntry(100, new Date(2026, 11, 24, 11, 0), true, {
        collapsed_by_me: false,
        viewer_usernames: ['bob'],
      }),
    ];

    const regular = [
      makeEntry(5, new Date(2026, 11, 24, 10, 0), false, { viewer_usernames: ['alice'] }),
      makeEntry(4, new Date(2026, 11, 23, 18, 0), false, { viewer_usernames: ['alice'] }),
      makeEntry(3, new Date(2026, 11, 22, 16, 0), false, { viewer_usernames: ['bob'] }),
    ];

    const queue = buildNewsStoriesQueue(
      pinned,
      regular,
      new Set([103, 102, 5]),
      'alice',
      new Set([101])
    );

    expect(
      queue.map((item) => ({ id: item.entry.post.id, section: item.section, isUnseen: item.isUnseen }))
    ).toEqual([
      { id: 103, section: 'pinned_unseen', isUnseen: true },
      { id: 101, section: 'pinned_unseen', isUnseen: false },
      { id: 100, section: 'pinned_unseen', isUnseen: true },
      { id: 102, section: 'feed', isUnseen: true },
      { id: 5, section: 'feed', isUnseen: true },
      { id: 4, section: 'feed', isUnseen: false },
      { id: 3, section: 'feed', isUnseen: true },
    ]);
  });

  it('Stories: сохраняет несвёрнутый закреплённый пост первым даже после повторного открытия Stories', () => {
    const pinned = [
      makeEntry(201, new Date(2026, 11, 14, 14, 0), true, {
        collapsed_by_me: false,
        viewer_usernames: ['alice'],
      }),
    ];
    const regular = [
      makeEntry(20, new Date(2026, 11, 24, 12, 0), false, { viewer_usernames: ['alice'] }),
    ];

    const queue = buildNewsStoriesQueue(
      pinned,
      regular,
      new Set(),
      'alice',
      new Set([201])
    );

    expect(queue.map((item) => ({ id: item.entry.post.id, section: item.section, isUnseen: item.isUnseen }))).toEqual([
      { id: 201, section: 'pinned_unseen', isUnseen: false },
      { id: 20, section: 'feed', isUnseen: false },
    ]);
  });

  it('Stories: при отсутствии обычных постов показывает несвёрнутые закрепы первыми, а свёрнутые далее', () => {
    const pinned = [
      makeEntry(302, new Date(2026, 11, 24, 14, 0), true, {
        collapsed_by_me: true,
        viewer_usernames: ['alice'],
      }),
      makeEntry(301, new Date(2026, 11, 24, 13, 0), true, {
        collapsed_by_me: false,
        viewer_usernames: ['alice'],
      }),
    ];

    const queue = buildNewsStoriesQueue(pinned, [], new Set(), 'alice', new Set());
    expect(queue.map((item) => ({ id: item.entry.post.id, section: item.section, isUnseen: item.isUnseen }))).toEqual([
      { id: 301, section: 'pinned_unseen', isUnseen: false },
      { id: 302, section: 'feed', isUnseen: false },
    ]);
  });

  it('Stories: рассчитывает длительность слайда и скользящее окно индикатора прогресса', () => {
    expect(getStorySlideDurationMs({ title: 'Hi', body: 'Short', image_urls: [] }, 0)).toBe(7000);
    expect(
      getStorySlideDurationMs({ title: 'Title', body: 'a'.repeat(1000), image_urls: [] }, 0)
    ).toBe(14000);
    expect(
      getStorySlideDurationMs({ title: 'Title', body: 'a'.repeat(1000), image_urls: ['1.jpg', '2.jpg'] }, 1)
    ).toBe(6500);

    expect(getStoryProgressWindow(8, 3, 16)).toEqual({ startIndex: 0, endIndex: 8 });
    expect(getStoryProgressWindow(40, 20, 16)).toEqual({ startIndex: 12, endIndex: 28 });
    expect(getStoryProgressWindow(40, 39, 16)).toEqual({ startIndex: 24, endIndex: 40 });
  });

  it('Stories: распознаёт SVG-иконки внутри кнопок (например, лайк) как интерактивные цели, чтобы не переключать слайд назад', () => {
    // Simulates an SVGPathElement inside the Heart icon button (which is an Element, NOT an HTMLElement)
    const fakeSvgPathInsideLikeButton = {
      closest: (selector: string) =>
        selector.includes('button') || selector.includes('data-story-interactive')
          ? ({ tagName: 'BUTTON' } as unknown as Element)
          : null,
    } as unknown as EventTarget;

    const fakeStageImage = {
      closest: () => null,
    } as unknown as EventTarget;

    expect(isStoryInteractiveTarget(fakeSvgPathInsideLikeButton)).toBe(true);
    expect(isStoryInteractiveTarget(fakeStageImage)).toBe(false);
    expect(isStoryInteractiveTarget(null)).toBe(false);
  });
});

