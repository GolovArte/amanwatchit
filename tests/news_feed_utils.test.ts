import { describe, expect, it } from 'vitest';
import type { TimelineNewsPostEntry } from '../src/features/news/NewsPostTimelineCard';
import {
  buildNewsFeedSegments,
  formatNewsDayDividerLabel,
  getLocalDayKey,
} from '../src/features/news/newsFeedUtils';

function makeEntry(id: number, localDate: Date, isPinned = false): TimelineNewsPostEntry {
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
      likes_count: 0,
      liked_by_me: false,
      comments_count: 0,
      views_count: 0,
      viewer_usernames: [],
      created_at: iso,
      updated_at: iso,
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
});
