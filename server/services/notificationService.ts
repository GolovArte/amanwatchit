import type { ShopAnnouncementDTO, SiteNotificationsDTO } from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import type { AppDatabase } from '../db/database.ts';

interface ShopAnnouncementRow {
  id: number;
  message: string;
  is_active: number;
  created_by_user_id: number;
  created_by_username: string;
  created_at: string;
}

interface NotificationReadRow {
  last_seen_shop_announcement_id: number;
  last_seen_trade_id: number;
}

interface PendingIncomingTradeRow {
  id: number;
  sender_username: string;
}

interface UnreadNewsCommentNotificationRow {
  id: number;
  post_id: number;
  comment_id: number;
  kind: 'post_comment' | 'comment_reply';
  actor_username: string;
  post_title: string;
}

interface UnreadInventoryGrantNotificationRow {
  id: number;
  item_id: string;
  item_name: string;
  quantity: number;
  actor_username: string | null;
}

interface LatestRevealedYearRow {
  year: number;
  revealed_at: string | null;
  revealed_by_username: string | null;
}

const MAX_SHOP_ANNOUNCEMENT_LENGTH = 280;

function mapAnnouncementRow(row: ShopAnnouncementRow): ShopAnnouncementDTO {
  return {
    id: row.id,
    message: row.message,
    is_active: Boolean(row.is_active),
    created_by_user_id: row.created_by_user_id,
    created_by_username: row.created_by_username,
    created_at: row.created_at,
  };
}

function getLatestActiveShopAnnouncementRow(db: AppDatabase): ShopAnnouncementRow | undefined {
  return db
    .prepare(
      `SELECT sa.id, sa.message, sa.is_active, sa.created_by_user_id,
              u.username AS created_by_username, sa.created_at
       FROM shop_announcements sa
       JOIN users u ON u.id = sa.created_by_user_id
       WHERE sa.is_active = 1
       ORDER BY sa.id DESC
       LIMIT 1`
    )
    .get() as ShopAnnouncementRow | undefined;
}

function getUserReadState(db: AppDatabase, userId: number): NotificationReadRow {
  const row = db
    .prepare(
      `SELECT last_seen_shop_announcement_id, last_seen_trade_id
       FROM user_notification_reads
       WHERE user_id = ?`
    )
    .get(userId) as NotificationReadRow | undefined;

  return {
    last_seen_shop_announcement_id: row?.last_seen_shop_announcement_id ?? 0,
    last_seen_trade_id: row?.last_seen_trade_id ?? 0,
  };
}

function buildTradeNotificationMessage(pendingCount: number, senderUsernames: string[]): string {
  if (pendingCount <= 0) {
    return '';
  }

  const uniqueSenders = Array.from(new Set(senderUsernames)).filter(Boolean);
  if (pendingCount === 1 && uniqueSenders.length === 1) {
    return `Новое предложение обмена от ${uniqueSenders[0]} — откройте вкладку «Обмены»`;
  }

  const senderPreview =
    uniqueSenders.length > 0
      ? ` от ${uniqueSenders.slice(0, 3).join(', ')}${uniqueSenders.length > 3 ? ' и др.' : ''}`
      : '';

  return `У вас входящие предложения обмена (${pendingCount})${senderPreview} — откройте вкладку «Обмены»`;
}

function formatCompactPostTitle(rawTitle: string): string {
  const clean = rawTitle.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > 42 ? `${clean.slice(0, 41)}…` : clean;
}

function buildNewsCommentNotificationMessage(
  rows: UnreadNewsCommentNotificationRow[]
): string {
  if (rows.length === 0) {
    return '';
  }

  const latest = rows[0];
  if (rows.length === 1) {
    const titleSnippet = formatCompactPostTitle(latest.post_title);
    if (latest.kind === 'comment_reply') {
      return titleSnippet
        ? `${latest.actor_username} ответил(а) на ваш комментарий под постом «${titleSnippet}»`
        : `${latest.actor_username} ответил(а) на ваш комментарий в новостях`;
    }
    return titleSnippet
      ? `${latest.actor_username} прокомментировал(а) ваш пост «${titleSnippet}»`
      : `${latest.actor_username} оставил(а) новый комментарий под вашим постом`;
  }

  const uniqueActors = Array.from(new Set(rows.map((r) => r.actor_username))).filter(Boolean);
  const actorPreview =
    uniqueActors.length > 0
      ? ` от ${uniqueActors.slice(0, 3).join(', ')}${uniqueActors.length > 3 ? ' и др.' : ''}`
      : '';

  const hasReplies = rows.some((r) => r.kind === 'comment_reply');
  const hasPostComments = rows.some((r) => r.kind === 'post_comment');

  if (hasReplies && !hasPostComments) {
    return `Новые ответы на ваши комментарии (${rows.length})${actorPreview} — откройте «Новости»`;
  }
  if (hasPostComments && !hasReplies) {
    return `Новые комментарии под вашими постами (${rows.length})${actorPreview} — откройте «Новости»`;
  }
  return `Новые комментарии и ответы (${rows.length})${actorPreview} — откройте «Новости»`;
}

function buildInventoryGrantNotificationMessage(
  rows: UnreadInventoryGrantNotificationRow[]
): string {
  if (rows.length === 0) {
    return '';
  }

  const latest = rows[0];
  if (rows.length === 1) {
    const qtyLabel = latest.quantity > 1 ? ` ×${latest.quantity}` : '';
    return `Вам добавлен предмет «${latest.item_name}»${qtyLabel} — откройте «Инвентарь»`;
  }

  const uniqueItemIds = new Set(rows.map((r) => r.item_id));
  const totalUnits = rows.reduce((sum, r) => sum + r.quantity, 0);

  if (uniqueItemIds.size === 1) {
    return `В инвентарь добавлен предмет «${latest.item_name}» ×${totalUnits} — откройте «Инвентарь»`;
  }

  const latestQtyLabel = latest.quantity > 1 ? ` ×${latest.quantity}` : '';
  return `В инвентарь добавлены предметы (${totalUnits} шт.), последнее: «${latest.item_name}»${latestQtyLabel} — откройте «Инвентарь»`;
}

export function getUserNotifications(db: AppDatabase, userId: number): SiteNotificationsDTO {
  const readState = getUserReadState(db, userId);

  const pendingIncoming = db
    .prepare(
      `SELECT it.id, u.username AS sender_username
       FROM item_trades it
       JOIN users u ON u.id = it.sender_id
       WHERE it.recipient_id = ? AND it.status = 'pending'
       ORDER BY it.id DESC`
    )
    .all(userId) as PendingIncomingTradeRow[];

  const latestTradeId = pendingIncoming.length > 0 ? pendingIncoming[0].id : null;
  const tradeActive = latestTradeId !== null && latestTradeId > readState.last_seen_trade_id;
  const senderUsernames = Array.from(new Set(pendingIncoming.map((row) => row.sender_username)));

  const latestShopRow = getLatestActiveShopAnnouncementRow(db);
  const latestShopAnnouncement = latestShopRow ? mapAnnouncementRow(latestShopRow) : null;
  const shopActive =
    latestShopAnnouncement !== null &&
    latestShopAnnouncement.id > readState.last_seen_shop_announcement_id;

  const unreadCommentRows = db
    .prepare(
      `SELECT n.id, n.post_id, n.comment_id, n.kind,
              u.username AS actor_username,
              COALESCE(p.title, '') AS post_title
       FROM news_comment_notifications n
       INNER JOIN users u ON u.id = n.actor_user_id
       INNER JOIN news_posts p ON p.id = n.post_id
       WHERE n.recipient_user_id = ? AND n.is_read = 0
       ORDER BY n.id DESC`
    )
    .all(userId) as UnreadNewsCommentNotificationRow[];

  const commentActive = unreadCommentRows.length > 0;
  const latestCommentNotif = commentActive ? unreadCommentRows[0] : null;
  const commentActorUsernames = Array.from(
    new Set(unreadCommentRows.map((row) => row.actor_username))
  );
  const unreadPostIds = Array.from(new Set(unreadCommentRows.map((row) => row.post_id)));

  const unreadInventoryGrantRows = db
    .prepare(
      `SELECT n.id, n.item_id, si.name AS item_name, n.quantity, u.username AS actor_username
       FROM inventory_grant_notifications n
       INNER JOIN shop_items si ON si.id = n.item_id
       LEFT JOIN users u ON u.id = n.actor_user_id
       WHERE n.recipient_user_id = ? AND n.is_read = 0
       ORDER BY n.id DESC`
    )
    .all(userId) as UnreadInventoryGrantNotificationRow[];

  const inventoryGrantActive = unreadInventoryGrantRows.length > 0;
  const latestInventoryGrant = inventoryGrantActive ? unreadInventoryGrantRows[0] : null;

  const latestRevealedYearRow = db
    .prepare(
      `SELECT y.year, y.revealed_at, u.username AS revealed_by_username
       FROM year_recap_years y
       LEFT JOIN users u ON u.id = y.revealed_by_user_id
       WHERE y.is_revealed = 1
       ORDER BY y.year DESC
       LIMIT 1`
    )
    .get() as LatestRevealedYearRow | undefined;

  let yearRecapRevealActive = false;
  let yearRecapParticipantsCount = 0;
  let yearRecapEntriesCount = 0;
  const latestRevealedToken = latestRevealedYearRow
    ? (latestRevealedYearRow.revealed_at ?? 'revealed')
    : null;

  if (latestRevealedYearRow && latestRevealedToken) {
    const seenRow = db
      .prepare(
        `SELECT revealed_at
         FROM year_recap_reveal_seen
         WHERE user_id = ? AND year = ?`
      )
      .get(userId, latestRevealedYearRow.year) as { revealed_at: string } | undefined;

    yearRecapRevealActive = !seenRow || seenRow.revealed_at !== latestRevealedToken;

    if (yearRecapRevealActive) {
      const statsRow = db
        .prepare(
          `SELECT COUNT(DISTINCT user_id) AS participants_count, COUNT(*) AS entries_count
           FROM year_recap_entries
           WHERE year = ?`
        )
        .get(latestRevealedYearRow.year) as
        | { participants_count: number; entries_count: number }
        | undefined;
      yearRecapParticipantsCount = statsRow?.participants_count ?? 0;
      yearRecapEntriesCount = statsRow?.entries_count ?? 0;
    }
  }

  return {
    trade_notification: {
      active: tradeActive,
      pending_count: pendingIncoming.length,
      latest_trade_id: latestTradeId,
      sender_usernames: senderUsernames,
      message: tradeActive
        ? buildTradeNotificationMessage(pendingIncoming.length, senderUsernames)
        : '',
    },
    shop_notification: {
      active: shopActive,
      announcement: shopActive ? latestShopAnnouncement : null,
    },
    news_comment_notification: {
      active: commentActive,
      unread_count: unreadCommentRows.length,
      latest_notification_id: latestCommentNotif?.id ?? null,
      latest_post_id: latestCommentNotif?.post_id ?? null,
      latest_kind: latestCommentNotif?.kind ?? null,
      unread_post_ids: unreadPostIds,
      actor_usernames: commentActorUsernames,
      message: commentActive ? buildNewsCommentNotificationMessage(unreadCommentRows) : '',
    },
    inventory_grant_notification: {
      active: inventoryGrantActive,
      unread_count: unreadInventoryGrantRows.length,
      latest_notification_id: latestInventoryGrant?.id ?? null,
      latest_item_id: latestInventoryGrant?.item_id ?? null,
      latest_item_name: latestInventoryGrant?.item_name ?? null,
      latest_quantity: latestInventoryGrant?.quantity ?? 0,
      message: inventoryGrantActive
        ? buildInventoryGrantNotificationMessage(unreadInventoryGrantRows)
        : '',
    },
    year_recap_reveal_notification: {
      active: yearRecapRevealActive,
      year: yearRecapRevealActive && latestRevealedYearRow ? latestRevealedYearRow.year : null,
      revealed_at:
        yearRecapRevealActive && latestRevealedYearRow
          ? (latestRevealedYearRow.revealed_at ?? 'revealed')
          : null,
      revealed_by_username:
        yearRecapRevealActive && latestRevealedYearRow
          ? latestRevealedYearRow.revealed_by_username
          : null,
      participants_count: yearRecapParticipantsCount,
      entries_count: yearRecapEntriesCount,
    },
  };
}

export function markTradesNotificationSeen(db: AppDatabase, userId: number): SiteNotificationsDTO {
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(id), 0) AS max_id
       FROM item_trades
       WHERE recipient_id = ?`
    )
    .get(userId) as { max_id: number } | undefined;

  const maxTradeId = row?.max_id ?? 0;

  db.prepare(
    `INSERT INTO user_notification_reads (user_id, last_seen_shop_announcement_id, last_seen_trade_id, updated_at)
     VALUES (?, 0, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       last_seen_trade_id = MAX(user_notification_reads.last_seen_trade_id, excluded.last_seen_trade_id),
       updated_at = datetime('now')`
  ).run(userId, maxTradeId);

  return getUserNotifications(db, userId);
}

export function markShopNotificationSeen(db: AppDatabase, userId: number): SiteNotificationsDTO {
  const latestShopRow = getLatestActiveShopAnnouncementRow(db);
  const latestId = latestShopRow?.id ?? 0;

  if (latestId > 0) {
    db.prepare(
      `INSERT INTO user_notification_reads (user_id, last_seen_shop_announcement_id, last_seen_trade_id, updated_at)
       VALUES (?, ?, 0, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         last_seen_shop_announcement_id = MAX(user_notification_reads.last_seen_shop_announcement_id, excluded.last_seen_shop_announcement_id),
         updated_at = datetime('now')`
    ).run(userId, latestId);
  }

  return getUserNotifications(db, userId);
}

export function markNewsCommentsNotificationSeen(
  db: AppDatabase,
  userId: number,
  postId?: number | null
): SiteNotificationsDTO {
  if (postId !== undefined && postId !== null) {
    if (!Number.isInteger(postId) || postId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор поста.');
    }
    db.prepare(
      `UPDATE news_comment_notifications
       SET is_read = 1, read_at = datetime('now')
       WHERE recipient_user_id = ? AND post_id = ? AND is_read = 0`
    ).run(userId, postId);
  } else {
    db.prepare(
      `UPDATE news_comment_notifications
       SET is_read = 1, read_at = datetime('now')
       WHERE recipient_user_id = ? AND is_read = 0`
    ).run(userId);
  }

  return getUserNotifications(db, userId);
}

export function markInventoryGrantsNotificationSeen(
  db: AppDatabase,
  userId: number
): SiteNotificationsDTO {
  db.prepare(
    `UPDATE inventory_grant_notifications
     SET is_read = 1, read_at = datetime('now')
     WHERE recipient_user_id = ? AND is_read = 0`
  ).run(userId);

  return getUserNotifications(db, userId);
}

export function markYearRecapRevealNotificationSeen(
  db: AppDatabase,
  userId: number,
  rawYear?: number | null
): SiteNotificationsDTO {
  let targetRow: { year: number; revealed_at: string | null } | undefined;

  if (rawYear !== undefined && rawYear !== null) {
    if (!Number.isInteger(rawYear) || rawYear < 2000 || rawYear > 2100) {
      throw new AppError(400, 'Некорректный год итогов.');
    }
    targetRow = db
      .prepare(
        `SELECT year, revealed_at
         FROM year_recap_years
         WHERE year = ? AND is_revealed = 1`
      )
      .get(rawYear) as { year: number; revealed_at: string | null } | undefined;
  } else {
    targetRow = db
      .prepare(
        `SELECT year, revealed_at
         FROM year_recap_years
         WHERE is_revealed = 1
         ORDER BY year DESC
         LIMIT 1`
      )
      .get() as { year: number; revealed_at: string | null } | undefined;
  }

  if (targetRow) {
    const token = targetRow.revealed_at ?? 'revealed';
    db.prepare(
      `INSERT INTO year_recap_reveal_seen (user_id, year, revealed_at, seen_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, year) DO UPDATE SET
         revealed_at = excluded.revealed_at,
         seen_at = datetime('now')`
    ).run(userId, targetRow.year, token);
  }

  return getUserNotifications(db, userId);
}

export function getActiveShopAnnouncement(db: AppDatabase): ShopAnnouncementDTO | null {
  const row = getLatestActiveShopAnnouncementRow(db);
  return row ? mapAnnouncementRow(row) : null;
}

export function publishShopAnnouncement(
  db: AppDatabase,
  adminUserId: number,
  rawMessage: unknown
): ShopAnnouncementDTO {
  if (typeof rawMessage !== 'string') {
    throw new AppError(400, 'Введите текст уведомления для магазина.');
  }

  // Collapse newlines and repeated whitespace for clean single-line marquee display
  const normalized = rawMessage.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

  if (normalized.length === 0) {
    throw new AppError(400, 'Текст уведомления не может быть пустым.');
  }
  if (normalized.length > MAX_SHOP_ANNOUNCEMENT_LENGTH) {
    throw new AppError(
      400,
      `Текст уведомления не должен превышать ${MAX_SHOP_ANNOUNCEMENT_LENGTH} символов.`
    );
  }

  const tx = db.transaction(() => {
    db.prepare(`UPDATE shop_announcements SET is_active = 0 WHERE is_active = 1`).run();
    const inserted = db
      .prepare(
        `INSERT INTO shop_announcements (message, is_active, created_by_user_id)
         VALUES (?, 1, ?)`
      )
      .run(normalized, adminUserId);
    return Number(inserted.lastInsertRowid);
  });

  const newId = tx();
  const created = db
    .prepare(
      `SELECT sa.id, sa.message, sa.is_active, sa.created_by_user_id,
              u.username AS created_by_username, sa.created_at
       FROM shop_announcements sa
       JOIN users u ON u.id = sa.created_by_user_id
       WHERE sa.id = ?`
    )
    .get(newId) as ShopAnnouncementRow | undefined;

  if (!created) {
    throw new AppError(500, 'Не удалось сохранить уведомление магазина.');
  }

  return mapAnnouncementRow(created);
}

export function clearShopAnnouncement(db: AppDatabase): { cleared: boolean } {
  const result = db.prepare(`UPDATE shop_announcements SET is_active = 0 WHERE is_active = 1`).run();
  return { cleared: result.changes > 0 };
}
