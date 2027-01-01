import type { AppDatabase } from '../db/database.ts';
import { getMiniGameMetadata, type CoinTransactionDTO } from '../../src/types/index.ts';
import { RETRO_GAMES } from '../../src/features/retro/games.ts';
import { AppError } from '../core/errors.ts';

const BUILTIN_RETRO_GAME_TITLE_BY_ID = new Map<string, string>(
  RETRO_GAMES.map((g) => [g.id, g.title])
);

export function getDailyCoinsAmount(): number {
  const parsed = Number(process.env.DAILY_COINS_AMOUNT ?? '10');
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 10;
}

export function getTodayDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Idempotently grants the daily coin bonus to a single active user.
 * Protected by both a SQLite IMMEDIATE transaction and a unique index on
 * (user_id, reason, granted_date).
 */
export function grantDailyBonusIfEligible(
  db: AppDatabase,
  userId: number,
  dateKey = getTodayDateKey(),
  knownCoinsBalance?: number
): { granted: boolean; amount: number; coins_balance: number; claimed_today: boolean } {
  // Fast read-only pre-check avoids taking a SQLite BEGIN IMMEDIATE write lock
  // on every authenticated GET/media request once today's bonus is already claimed.
  const existingBeforeTx = db
    .prepare(
      `SELECT 1 AS ok FROM coin_transactions
       WHERE user_id = ? AND reason = 'daily_bonus' AND granted_date = ?`
    )
    .get(userId, dateKey) as { ok: number } | undefined;

  if (existingBeforeTx) {
    let coinsBalance = knownCoinsBalance;
    if (coinsBalance === undefined) {
      const userRow = db
        .prepare('SELECT coins_balance FROM users WHERE id = ?')
        .get(userId) as { coins_balance: number } | undefined;
      coinsBalance = userRow?.coins_balance ?? 0;
    }
    return {
      granted: false,
      amount: 0,
      coins_balance: coinsBalance,
      claimed_today: true,
    };
  }

  const bonusAmount = getDailyCoinsAmount();

  const tx = db.transaction(() => {
    const user = db
      .prepare('SELECT id, coins_balance, is_active FROM users WHERE id = ?')
      .get(userId) as { id: number; coins_balance: number; is_active: number } | undefined;

    if (!user || !user.is_active) {
      return {
        granted: false,
        amount: 0,
        coins_balance: user?.coins_balance ?? 0,
        claimed_today: false,
      };
    }

    const existing = db
      .prepare(
        `SELECT id FROM coin_transactions
         WHERE user_id = ? AND reason = 'daily_bonus' AND granted_date = ?`
      )
      .get(userId, dateKey);

    if (existing) {
      return {
        granted: false,
        amount: 0,
        coins_balance: user.coins_balance,
        claimed_today: true,
      };
    }

    try {
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, granted_date)
         VALUES (?, ?, 'daily_bonus', ?)`
      ).run(userId, bonusAmount, dateKey);

      db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
        bonusAmount,
        userId
      );

      const updated = db
        .prepare('SELECT coins_balance FROM users WHERE id = ?')
        .get(userId) as { coins_balance: number };

      return {
        granted: true,
        amount: bonusAmount,
        coins_balance: updated.coins_balance,
        claimed_today: true,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('UNIQUE constraint failed')) {
        return {
          granted: false,
          amount: 0,
          coins_balance: user.coins_balance,
          claimed_today: true,
        };
      }
      throw err;
    }
  });

  return tx.immediate();
}

/**
 * Grants daily coins to all active users who have not yet received today's bonus.
 * Safe to execute multiple times per day (idempotent).
 */
export function grantDailyBonusToAllActiveUsers(
  db: AppDatabase,
  dateKey = getTodayDateKey()
): { processedUsers: number; grantedCount: number } {
  const activeUsers = db
    .prepare('SELECT id FROM users WHERE is_active = 1')
    .all() as Array<{ id: number }>;

  let grantedCount = 0;
  for (const row of activeUsers) {
    const res = grantDailyBonusIfEligible(db, row.id, dateKey);
    if (res.granted) {
      grantedCount += 1;
    }
  }

  return { processedUsers: activeUsers.length, grantedCount };
}

/**
 * Admin-only coin adjustment creating an audited coin_transactions record and updating balance atomically.
 * Positive amount credits coins; negative amount deducts coins (cannot drop below 0).
 */
export function adminGrantCoins(
  db: AppDatabase,
  targetUserId: number,
  amount: number
): { user_id: number; coins_balance: number; amount: number } {
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 100000) {
    throw new AppError(
      400,
      'Сумма должна быть ненулевым целым числом от -100 000 до 100 000.'
    );
  }

  const tx = db.transaction(() => {
    const user = db
      .prepare('SELECT id, coins_balance FROM users WHERE id = ?')
      .get(targetUserId) as { id: number; coins_balance: number } | undefined;

    if (!user) {
      throw new AppError(404, 'Пользователь не найден.');
    }

    if (amount < 0 && user.coins_balance + amount < 0) {
      throw new AppError(
        400,
        `Нельзя списать больше текущего баланса (${user.coins_balance.toLocaleString('ru-RU')} е-баллов).`
      );
    }

    db.prepare(
      `INSERT INTO coin_transactions (user_id, amount, reason)
       VALUES (?, ?, 'admin_grant')`
    ).run(targetUserId, amount);

    db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
      amount,
      targetUserId
    );

    const updated = db
      .prepare('SELECT coins_balance FROM users WHERE id = ?')
      .get(targetUserId) as { coins_balance: number };

    return {
      user_id: targetUserId,
      coins_balance: updated.coins_balance,
      amount,
    };
  });

  return tx.immediate();
}

type RawCoinTransactionRow = CoinTransactionDTO & {
  related_retro_game_title?: string | null;
};

function enrichTransactionRow(rawRow: RawCoinTransactionRow): CoinTransactionDTO {
  const { related_retro_game_title: retroTitleFromDb, ...row } = rawRow;
  if (!row.related_game_id) {
    return {
      ...row,
      related_game_id: null,
      related_game_title: null,
    };
  }
  if (row.reason === 'retro_playtime' || row.reason === 'retro_challenge') {
    const resolvedRetroTitle =
      retroTitleFromDb ?? BUILTIN_RETRO_GAME_TITLE_BY_ID.get(row.related_game_id) ?? row.related_game_id;
    return {
      ...row,
      related_game_title: resolvedRetroTitle,
    };
  }
  if (row.related_game_id === 'idle_rpg') {
    return {
      ...row,
      related_game_title: 'Хроники Элдории (Idle RPG)',
    };
  }
  const meta = getMiniGameMetadata(row.related_game_id);
  return {
    ...row,
    related_game_title: meta?.title ?? retroTitleFromDb ?? row.related_game_id,
  };
}

export function listUserTransactions(db: AppDatabase, userId: number, limit = 100): CoinTransactionDTO[] {
  const rows = db
    .prepare(
      `SELECT
         ct.id,
         ct.user_id,
         u.username,
         ct.amount,
         ct.reason,
         ct.related_lot_id,
         ct.related_catalog_item_id,
         ct.related_game_id,
         rg.title AS related_retro_game_title,
         ct.related_shop_item_id,
         si.name AS related_shop_item_name,
         ct.related_news_post_id,
         np.title AS related_news_post_title,
         COALESCE(t.name, t_direct.name) AS related_title_name,
         ct.granted_date,
         ct.created_at
       FROM coin_transactions ct
       JOIN users u ON u.id = ct.user_id
       LEFT JOIN catalog_items ci ON ci.id = ct.related_catalog_item_id
       LEFT JOIN titles t ON t.id = ci.title_id
       LEFT JOIN titles t_direct ON t_direct.id = ct.related_title_id
       LEFT JOIN shop_items si ON si.id = ct.related_shop_item_id
       LEFT JOIN news_posts np ON np.id = ct.related_news_post_id
       LEFT JOIN retro_games rg ON rg.id = ct.related_game_id
       WHERE ct.user_id = ?
       ORDER BY ct.id DESC
       LIMIT ?`
    )
    .all(userId, limit) as RawCoinTransactionRow[];

  return rows.map(enrichTransactionRow);
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toSqliteUtcTimestamp(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}

function resolveDayUtcBounds(
  dateStr: string,
  tzOffsetMinutes: number
): { startUtc: string; endUtc: string } {
  const match = ISO_DATE_RE.exec(dateStr.trim());
  if (!match) {
    throw new AppError(400, 'Некорректный формат даты. Используйте ГГГГ-ММ-ДД.');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new AppError(400, 'Указана несуществующая календарная дата.');
  }
  if (!Number.isInteger(tzOffsetMinutes) || tzOffsetMinutes < -840 || tzOffsetMinutes > 840) {
    throw new AppError(400, 'Некорректное смещение часового пояса.');
  }

  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0) + tzOffsetMinutes * 60_000;
  const endMs = startMs + 24 * 60 * 60 * 1000;
  return {
    startUtc: toSqliteUtcTimestamp(startMs),
    endUtc: toSqliteUtcTimestamp(endMs),
  };
}

export interface ListAllTransactionsOptions {
  limit?: number;
  date?: string;
  tzOffsetMinutes?: number;
}

export function listAllTransactions(
  db: AppDatabase,
  limitOrOptions: number | ListAllTransactionsOptions = 500
): CoinTransactionDTO[] {
  const options: ListAllTransactionsOptions =
    typeof limitOrOptions === 'number' ? { limit: limitOrOptions } : limitOrOptions;

  const hasDate = typeof options.date === 'string' && options.date.trim().length > 0;
  const limit = options.limit ?? (hasDate ? 1000 : 500);

  if (hasDate) {
    const { startUtc, endUtc } = resolveDayUtcBounds(
      options.date!,
      options.tzOffsetMinutes ?? 0
    );
    const rows = db
      .prepare(
        `SELECT
           ct.id,
           ct.user_id,
           u.username,
           ct.amount,
           ct.reason,
           ct.related_lot_id,
           ct.related_catalog_item_id,
           ct.related_game_id,
           rg.title AS related_retro_game_title,
           ct.related_shop_item_id,
           si.name AS related_shop_item_name,
           ct.related_news_post_id,
           np.title AS related_news_post_title,
           COALESCE(t.name, t_direct.name) AS related_title_name,
           ct.granted_date,
           ct.created_at
         FROM coin_transactions ct
         JOIN users u ON u.id = ct.user_id
         LEFT JOIN catalog_items ci ON ci.id = ct.related_catalog_item_id
         LEFT JOIN titles t ON t.id = ci.title_id
         LEFT JOIN titles t_direct ON t_direct.id = ct.related_title_id
         LEFT JOIN shop_items si ON si.id = ct.related_shop_item_id
         LEFT JOIN news_posts np ON np.id = ct.related_news_post_id
         LEFT JOIN retro_games rg ON rg.id = ct.related_game_id
         WHERE ct.created_at >= ? AND ct.created_at < ?
         ORDER BY ct.id DESC
         LIMIT ?`
      )
      .all(startUtc, endUtc, limit) as RawCoinTransactionRow[];

    return rows.map(enrichTransactionRow);
  }

  const rows = db
    .prepare(
      `SELECT
         ct.id,
         ct.user_id,
         u.username,
         ct.amount,
         ct.reason,
         ct.related_lot_id,
         ct.related_catalog_item_id,
         ct.related_game_id,
         rg.title AS related_retro_game_title,
         ct.related_shop_item_id,
         si.name AS related_shop_item_name,
         ct.related_news_post_id,
         np.title AS related_news_post_title,
         COALESCE(t.name, t_direct.name) AS related_title_name,
         ct.granted_date,
         ct.created_at
       FROM coin_transactions ct
       JOIN users u ON u.id = ct.user_id
       LEFT JOIN catalog_items ci ON ci.id = ct.related_catalog_item_id
       LEFT JOIN titles t ON t.id = ci.title_id
       LEFT JOIN titles t_direct ON t_direct.id = ct.related_title_id
       LEFT JOIN shop_items si ON si.id = ct.related_shop_item_id
       LEFT JOIN news_posts np ON np.id = ct.related_news_post_id
       LEFT JOIN retro_games rg ON rg.id = ct.related_game_id
       ORDER BY ct.id DESC
       LIMIT ?`
    )
    .all(limit) as RawCoinTransactionRow[];

  return rows.map(enrichTransactionRow);
}
