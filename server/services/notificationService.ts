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
