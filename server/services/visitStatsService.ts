import type {
  AdminDailyVisitPointDTO,
  AdminOnlineUserDTO,
  AdminUserVisitRowDTO,
  AdminVisitStatsDTO,
  OnlinePresenceDTO,
  OnlinePresenceUserDTO,
} from '../../src/types/index.ts';
import type { AppDatabase } from '../db/database.ts';
import { getTodayDateKey } from './coinService.ts';
import type { RealtimeHub } from './realtimeHub.ts';

const ACTIVITY_THROTTLE_MS = 60_000;
const RECENT_ONLINE_WINDOW_MS = 5 * 60_000;

// WeakMap scoped per AppDatabase instance so in-memory test DBs never share throttle state.
const lastWriteByDb = new WeakMap<AppDatabase, Map<number, number>>();

function getThrottleMap(db: AppDatabase): Map<number, number> {
  let map = lastWriteByDb.get(db);
  if (!map) {
    map = new Map<number, number>();
    lastWriteByDb.set(db, map);
  }
  return map;
}

function toSqliteUtcDateTime(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}

function parseSqliteUtcMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function recordUserActivity(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now(),
  force = false
): void {
  if (!Number.isInteger(userId) || userId <= 0) return;

  const throttle = getThrottleMap(db);
  const prevMs = throttle.get(userId) ?? 0;
  if (!force && nowMs - prevMs < ACTIVITY_THROTTLE_MS) {
    return;
  }

  throttle.set(userId, nowMs);
  const dateKey = getTodayDateKey(new Date(nowMs));
  const nowSql = toSqliteUtcDateTime(nowMs);

  try {
    db.prepare(
      `INSERT INTO user_daily_visits (user_id, date_key, first_seen_at, last_seen_at, hits_count)
       VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(user_id, date_key) DO UPDATE SET
         last_seen_at = excluded.last_seen_at,
         hits_count = user_daily_visits.hits_count + 1`
    ).run(userId, dateKey, nowSql, nowSql);

    db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(nowSql, userId);
  } catch {
    // Visit tracking must never break user requests.
    throttle.delete(userId);
  }
}

interface UserRow {
  id: number;
  username: string;
  role: 'user' | 'premium' | 'admin';
  is_active: number;
  last_seen_at: string | null;
  created_at: string;
}

interface DailyAggRow {
  date_key: string;
  unique_users: number;
  total_hits: number;
}

interface UserVisitAggRow {
  user_id: number;
  total_visit_days: number;
  visits_days_30d: number;
  visits_days_7d: number;
  total_hits: number;
  hits_today: number;
}

export function getAdminVisitStats(
  db: AppDatabase,
  realtimeHub: RealtimeHub,
  rawDays = 14,
  nowMs = Date.now()
): AdminVisitStatsDTO {
  const days = Math.max(7, Math.min(30, Math.floor(Number.isFinite(rawDays) ? rawDays : 14)));
  const todayKey = getTodayDateKey(new Date(nowMs));
  const startSeriesKey = shiftDateKey(todayKey, -(days - 1));
  const start7dKey = shiftDateKey(todayKey, -6);
  const start30dKey = shiftDateKey(todayKey, -29);

  const users = db
    .prepare(
      `SELECT id, username, role, is_active, last_seen_at, created_at
       FROM users
       ORDER BY LOWER(username) ASC, id ASC`
    )
    .all() as UserRow[];

  const dailyRows = db
    .prepare(
      `SELECT date_key, COUNT(DISTINCT user_id) AS unique_users, COALESCE(SUM(hits_count), 0) AS total_hits
       FROM user_daily_visits
       WHERE date_key >= ? AND date_key <= ?
       GROUP BY date_key
       ORDER BY date_key ASC`
    )
    .all(startSeriesKey, todayKey) as DailyAggRow[];
  const dailyMap = new Map(dailyRows.map((r) => [r.date_key, r]));

  const dailySeries: AdminDailyVisitPointDTO[] = [];
  for (let i = 0; i < days; i += 1) {
    const key = shiftDateKey(startSeriesKey, i);
    const agg = dailyMap.get(key);
    dailySeries.push({
      date_key: key,
      unique_users: Number(agg?.unique_users ?? 0),
      total_hits: Number(agg?.total_hits ?? 0),
    });
  }

  const periodCounts = db
    .prepare(
      `SELECT
         COUNT(DISTINCT CASE WHEN date_key = ? THEN user_id END) AS unique_today,
         COUNT(DISTINCT CASE WHEN date_key >= ? AND date_key <= ? THEN user_id END) AS unique_7d,
         COUNT(DISTINCT CASE WHEN date_key >= ? AND date_key <= ? THEN user_id END) AS unique_30d
       FROM user_daily_visits`
    )
    .get(todayKey, start7dKey, todayKey, start30dKey, todayKey) as {
    unique_today: number;
    unique_7d: number;
    unique_30d: number;
  };

  const perUserRows = db
    .prepare(
      `SELECT
         user_id,
         COUNT(*) AS total_visit_days,
         SUM(CASE WHEN date_key >= ? AND date_key <= ? THEN 1 ELSE 0 END) AS visits_days_30d,
         SUM(CASE WHEN date_key >= ? AND date_key <= ? THEN 1 ELSE 0 END) AS visits_days_7d,
         COALESCE(SUM(hits_count), 0) AS total_hits,
         COALESCE(SUM(CASE WHEN date_key = ? THEN hits_count ELSE 0 END), 0) AS hits_today
       FROM user_daily_visits
       GROUP BY user_id`
    )
    .all(start30dKey, todayKey, start7dKey, todayKey, todayKey) as UserVisitAggRow[];
  const perUserMap = new Map(perUserRows.map((r) => [r.user_id, r]));

  const sseSummary = realtimeHub.getOnlineSummary();
  const sseByUser = new Map(sseSummary.authenticatedUsers.map((entry) => [entry.userId, entry]));

  const onlineUsers: AdminOnlineUserDTO[] = [];
  const allUserRows: AdminUserVisitRowDTO[] = [];

  for (const u of users) {
    const agg = perUserMap.get(u.id);
    const sse = sseByUser.get(u.id);
    const lastSeenMs = parseSqliteUtcMs(u.last_seen_at);
    const isLiveSse = Boolean(sse && sse.connectionsCount > 0);
    const isRecentlyActive =
      lastSeenMs !== null && nowMs - lastSeenMs >= 0 && nowMs - lastSeenMs <= RECENT_ONLINE_WINDOW_MS;
    const isOnline = isLiveSse || isRecentlyActive;

    const hitsToday = Number(agg?.hits_today ?? 0);

    if (isOnline) {
      onlineUsers.push({
        user_id: u.id,
        username: u.username,
        role: u.role,
        is_active: Boolean(u.is_active),
        is_live_sse: isLiveSse,
        connections_count: sse?.connectionsCount ?? 0,
        connected_since_at: sse ? new Date(sse.earliestConnectedAtMs).toISOString() : null,
        last_seen_at: u.last_seen_at,
        hits_today: hitsToday,
      });
    }

    allUserRows.push({
      user_id: u.id,
      username: u.username,
      role: u.role,
      is_active: Boolean(u.is_active),
      is_online: isOnline,
      is_live_sse: isLiveSse,
      last_seen_at: u.last_seen_at,
      visits_days_7d: Number(agg?.visits_days_7d ?? 0),
      visits_days_30d: Number(agg?.visits_days_30d ?? 0),
      total_visit_days: Number(agg?.total_visit_days ?? 0),
      hits_today: hitsToday,
      total_hits: Number(agg?.total_hits ?? 0),
      created_at: u.created_at,
    });
  }

  onlineUsers.sort((a, b) => {
    if (a.is_live_sse !== b.is_live_sse) return a.is_live_sse ? -1 : 1;
    const am = parseSqliteUtcMs(a.last_seen_at) ?? 0;
    const bm = parseSqliteUtcMs(b.last_seen_at) ?? 0;
    if (bm !== am) return bm - am;
    return a.username.localeCompare(b.username, 'ru', { sensitivity: 'base' });
  });

  allUserRows.sort((a, b) => {
    if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
    const am = parseSqliteUtcMs(a.last_seen_at) ?? 0;
    const bm = parseSqliteUtcMs(b.last_seen_at) ?? 0;
    if (bm !== am) return bm - am;
    return a.username.localeCompare(b.username, 'ru', { sensitivity: 'base' });
  });

  return {
    online_count: onlineUsers.length,
    online_connections: sseSummary.authenticatedConnections,
    guest_connections: sseSummary.guestConnections,
    unique_today: Number(periodCounts?.unique_today ?? 0),
    unique_7d: Number(periodCounts?.unique_7d ?? 0),
    unique_30d: Number(periodCounts?.unique_30d ?? 0),
    total_users: users.length,
    active_users: users.filter((u) => u.is_active).length,
    days,
    daily_series: dailySeries,
    online_users: onlineUsers,
    users: allUserRows,
    generated_at: new Date(nowMs).toISOString(),
  };
}

export function getOnlinePresence(
  db: AppDatabase,
  realtimeHub: RealtimeHub,
  nowMs = Date.now()
): OnlinePresenceDTO {
  const users = db
    .prepare(
      `SELECT id, username, role, last_seen_at
       FROM users
       WHERE is_active = 1
       ORDER BY LOWER(username) ASC, id ASC`
    )
    .all() as Array<{
    id: number;
    username: string;
    role: 'user' | 'premium' | 'admin';
    last_seen_at: string | null;
  }>;

  const sseSummary = realtimeHub.getOnlineSummary();
  const sseByUser = new Map(sseSummary.authenticatedUsers.map((entry) => [entry.userId, entry]));

  const onlineUsers: OnlinePresenceUserDTO[] = [];

  for (const u of users) {
    const sse = sseByUser.get(u.id);
    const lastSeenMs = parseSqliteUtcMs(u.last_seen_at);
    const isLiveSse = Boolean(sse && sse.connectionsCount > 0);
    const isRecentlyActive =
      lastSeenMs !== null && nowMs - lastSeenMs >= 0 && nowMs - lastSeenMs <= RECENT_ONLINE_WINDOW_MS;
    if (!isLiveSse && !isRecentlyActive) continue;

    onlineUsers.push({
      user_id: u.id,
      username: u.username,
      role: u.role,
      is_live_sse: isLiveSse,
      connections_count: sse?.connectionsCount ?? 0,
      last_seen_at: u.last_seen_at,
    });
  }

  onlineUsers.sort((a, b) => {
    if (a.is_live_sse !== b.is_live_sse) return a.is_live_sse ? -1 : 1;
    const am = parseSqliteUtcMs(a.last_seen_at) ?? 0;
    const bm = parseSqliteUtcMs(b.last_seen_at) ?? 0;
    if (bm !== am) return bm - am;
    return a.username.localeCompare(b.username, 'ru', { sensitivity: 'base' });
  });

  return {
    online_count: onlineUsers.length,
    online_connections: sseSummary.authenticatedConnections,
    online_users: onlineUsers,
    generated_at: new Date(nowMs).toISOString(),
  };
}
