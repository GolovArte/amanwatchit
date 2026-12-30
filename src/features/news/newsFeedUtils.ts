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

export type NewsStorySection = 'pinned_unseen' | 'feed';

export interface NewsStoryItem {
  entry: TimelineNewsPostEntry;
  section: NewsStorySection;
  isUnseen: boolean;
}

const NEWS_STORIES_SEEN_STORAGE_PREFIX = 'watchlist_news_stories_seen_v1_';
const MAX_STORED_STORIES_SEEN_IDS = 500;

export function getStoriesSeenStorageKey(userId?: number | null): string {
  return `${NEWS_STORIES_SEEN_STORAGE_PREFIX}${userId ?? 'guest'}`;
}

export function loadStoriesSeenPostIds(userId?: number | null): Set<number> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(getStoriesSeenStorageKey(userId));
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    const result = new Set<number>();
    for (const item of parsed) {
      const id = Number(item);
      if (Number.isInteger(id) && id > 0) {
        result.add(id);
      }
    }
    return result;
  } catch {
    return new Set();
  }
}

export function saveStoriesSeenPostIds(
  userId: number | null | undefined,
  ids: ReadonlySet<number>
): void {
  if (typeof window === 'undefined') return;
  try {
    const list = Array.from(ids)
      .filter((id) => Number.isInteger(id) && id > 0)
      .slice(-MAX_STORED_STORIES_SEEN_IDS);
    window.localStorage.setItem(getStoriesSeenStorageKey(userId), JSON.stringify(list));
  } catch {
    // ignore storage quota/access errors
  }
}

export function isNewsPostUnseenForStories(
  post: TimelineNewsPostEntry['post'],
  unseenPostIds: ReadonlySet<number>,
  currentUsername?: string | null,
  alreadyViewedInStoriesIds?: ReadonlySet<number>
): boolean {
  if (alreadyViewedInStoriesIds?.has(post.id)) {
    return false;
  }
  if (unseenPostIds.has(post.id)) {
    return true;
  }
  if (currentUsername && !post.viewer_usernames.includes(currentUsername)) {
    return true;
  }
  return false;
}

/**
 * Builds the ordered Stories playback queue for the News feed:
 * 1. All pinned posts that the user has NOT collapsed (newest-first) ALWAYS appear first.
 * 2. The full remaining chronological feed (regular posts plus any collapsed pinned posts,
 *    newest-first), without duplicates.
 */
export function buildNewsStoriesQueue(
  pinnedEntries: TimelineNewsPostEntry[],
  regularEntries: TimelineNewsPostEntry[],
  unseenPostIds: ReadonlySet<number>,
  currentUsername?: string | null,
  alreadyViewedInStoriesIds?: ReadonlySet<number>
): NewsStoryItem[] {
  const queue: NewsStoryItem[] = [];
  const addedIds = new Set<number>();

  // Stage 1: All uncollapsed pinned posts always go first (newest-first as already sorted)
  for (const entry of pinnedEntries) {
    if (entry.post.collapsed_by_me) continue;
    if (addedIds.has(entry.post.id)) continue;
    addedIds.add(entry.post.id);
    const isUnseen = isNewsPostUnseenForStories(
      entry.post,
      unseenPostIds,
      currentUsername,
      alreadyViewedInStoriesIds
    );
    queue.push({
      entry,
      section: 'pinned_unseen',
      isUnseen,
    });
  }

  // Stage 2: Full remaining chronological feed (regular posts + collapsed pinned posts)
  const remainingFeed = [...regularEntries, ...pinnedEntries].filter(
    (entry) => !addedIds.has(entry.post.id)
  );
  remainingFeed.sort((a, b) => b.date.getTime() - a.date.getTime() || b.post.id - a.post.id);

  for (const entry of remainingFeed) {
    if (addedIds.has(entry.post.id)) continue;
    addedIds.add(entry.post.id);
    const isUnseen = isNewsPostUnseenForStories(
      entry.post,
      unseenPostIds,
      currentUsername,
      alreadyViewedInStoriesIds
    );
    queue.push({
      entry,
      section: 'feed',
      isUnseen,
    });
  }

  return queue;
}

/**
 * Calculates a comfortable auto-advance duration (ms) for a Story slide
 * based on text length on the opening slide or media slide index.
 */
export function getStorySlideDurationMs(
  post: Pick<TimelineNewsPostEntry['post'], 'title' | 'body' | 'image_urls'>,
  mediaIndex = 0
): number {
  if (mediaIndex > 0) {
    return 6500;
  }
  const textLength = (post.title?.trim().length ?? 0) + (post.body?.trim().length ?? 0);
  if (textLength <= 120) {
    return 7000;
  }
  return Math.min(14000, Math.max(7000, 7000 + Math.round((textLength - 120) * 18)));
}

/**
 * Computes a bounded sliding window of progress segments so the Stories progress
 * bar remains crisp even when dozens of feed posts are loaded.
 */
export function getStoryProgressWindow(
  total: number,
  currentIndex: number,
  maxVisible = 16
): { startIndex: number; endIndex: number } {
  if (total <= 0) return { startIndex: 0, endIndex: 0 };
  if (total <= maxVisible) {
    return { startIndex: 0, endIndex: total };
  }
  const clampedCurrent = Math.max(0, Math.min(total - 1, currentIndex));
  const half = Math.floor(maxVisible / 2);
  let startIndex = Math.max(0, clampedCurrent - half);
  let endIndex = startIndex + maxVisible;
  if (endIndex > total) {
    endIndex = total;
    startIndex = Math.max(0, endIndex - maxVisible);
  }
  return { startIndex, endIndex };
}

