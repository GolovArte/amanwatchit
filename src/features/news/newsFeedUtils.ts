import type { TimelineNewsPostEntry } from './NewsPostTimelineCard';

export type NewsFeedScale = 'large' | 'medium' | 'compact';

export function isNewsVideoUrl(url: string): boolean {
  if (!url) return false;
  const clean = url.split(/[?#]/)[0].trim().toLowerCase();
  return clean.endsWith('.mp4');
}

export const NEWS_FEED_SCALE_STORAGE_KEY = 'watchlist_news_feed_scale';

export const NEWS_FEED_SCALE_OPTIONS: Array<{
  value: NewsFeedScale;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'large',
    label: '1 пост',
    shortLabel: '1',
    description: 'Крупный масштаб — примерно 1 пост на экране, большие фото',
  },
  {
    value: 'medium',
    label: '2 поста',
    shortLabel: '2',
    description: 'Средний масштаб — примерно 2 поста на экране',
  },
  {
    value: 'compact',
    label: '3–4 поста',
    shortLabel: '3–4',
    description: 'Компактная лента — 3–4 поста на экране, плотная сетка',
  },
];

export function loadSavedNewsFeedScale(): NewsFeedScale {
  if (typeof window === 'undefined') return 'large';
  try {
    const raw = window.localStorage.getItem(NEWS_FEED_SCALE_STORAGE_KEY);
    if (raw === 'large' || raw === 'medium' || raw === 'compact') {
      return raw;
    }
  } catch {
    // ignore storage access errors
  }
  return 'large';
}

export function saveNewsFeedScale(scale: NewsFeedScale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NEWS_FEED_SCALE_STORAGE_KEY, scale);
  } catch {
    // ignore storage access errors
  }
}

export function getLocalDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatNewsDayDividerLabel(date: Date, now = new Date()): string {
  const targetKey = getLocalDayKey(date);
  const todayKey = getLocalDayKey(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = getLocalDayKey(yesterday);

  const sameYear = date.getFullYear() === now.getFullYear();
  const dayMonth = date
    .toLocaleDateString('ru-RU', {
      day: 'numeric',
      month: 'long',
      ...(sameYear ? {} : { year: 'numeric' }),
    })
    .replace(/\s*г\.?$/, '');

  if (targetKey === todayKey) {
    return `Сегодня · ${dayMonth}`;
  }
  if (targetKey === yesterdayKey) {
    return `Вчера · ${dayMonth}`;
  }
  return dayMonth;
}

export type NewsFeedSegment =
  | {
      type: 'posts';
      key: string;
      isPinnedGroup?: boolean;
      entries: TimelineNewsPostEntry[];
    }
  | {
      type: 'date-divider';
      key: string;
      dayKey: string;
      label: string;
    }
  | {
      type: 'unread-divider';
      key: string;
      unreadCount: number;
    };

/**
 * Splits pinned and chronological news posts into render segments with:
 * - Date divider lines separating posts from different local calendar days.
 * - An unread/seen divider line placed at the boundary between new (unseen on entry)
 *   posts and previously seen posts.
 */
export function buildNewsFeedSegments(
  pinnedEntries: TimelineNewsPostEntry[],
  regularEntries: TimelineNewsPostEntry[],
  unreadPostIds: ReadonlySet<number>,
  now = new Date()
): NewsFeedSegment[] {
  const segments: NewsFeedSegment[] = [];

  const unreadPinnedCount = pinnedEntries.filter((e) => unreadPostIds.has(e.post.id)).length;
  const unreadRegularCount = regularEntries.filter((e) => unreadPostIds.has(e.post.id)).length;
  const totalUnreadCount = unreadPinnedCount + unreadRegularCount;

  if (pinnedEntries.length > 0) {
    segments.push({
      type: 'posts',
      key: 'pinned-posts',
      isPinnedGroup: true,
      entries: pinnedEntries,
    });
  }

  // Locate the last unread post in the chronological feed so the divider separates
  // new posts above from previously seen posts below.
  let lastUnreadRegularIndex = -1;
  for (let i = 0; i < regularEntries.length; i += 1) {
    if (unreadPostIds.has(regularEntries[i].post.id)) {
      lastUnreadRegularIndex = i;
    }
  }

  const hasSeenRegularAfterUnread =
    lastUnreadRegularIndex >= 0 && lastUnreadRegularIndex < regularEntries.length - 1;
  const onlyPinnedAreUnreadAndRegularAreSeen =
    lastUnreadRegularIndex === -1 && unreadPinnedCount > 0 && regularEntries.length > 0;

  if (onlyPinnedAreUnreadAndRegularAreSeen) {
    segments.push({
      type: 'unread-divider',
      key: 'unread-divider-after-pinned',
      unreadCount: totalUnreadCount,
    });
  }

  let currentDayKey: string | null = null;
  let currentChunk: TimelineNewsPostEntry[] = [];
  let chunkSeq = 0;

  const flushChunk = () => {
    if (currentChunk.length === 0) return;
    segments.push({
      type: 'posts',
      key: `posts-chunk-${currentDayKey ?? 'all'}-${chunkSeq}`,
      entries: currentChunk,
    });
    currentChunk = [];
    chunkSeq += 1;
  };

  for (let i = 0; i < regularEntries.length; i += 1) {
    const entry = regularEntries[i];
    const dayKey = getLocalDayKey(entry.date);

    if (dayKey !== currentDayKey) {
      flushChunk();
      currentDayKey = dayKey;
      segments.push({
        type: 'date-divider',
        key: `date-divider-${dayKey}`,
        dayKey,
        label: formatNewsDayDividerLabel(entry.date, now),
      });
    }

    currentChunk.push(entry);

    if (hasSeenRegularAfterUnread && i === lastUnreadRegularIndex) {
      flushChunk();
      segments.push({
        type: 'unread-divider',
        key: `unread-divider-after-${entry.post.id}`,
        unreadCount: totalUnreadCount,
      });
    }
  }

  flushChunk();

  return segments;
}
