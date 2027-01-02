import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { syncShopCatalog } from '../services/shopService.ts';
import { NY_QUEST_BADGE_META } from '../../src/types/nyQuest.ts';

export type AppDatabase = Database.Database;

/**
 * Initialize a SQLite database connection with WAL mode, strict foreign keys,
 * and complete Watchlist Wheel relational schema + indexes.
 */
export function createDatabase(dbPath?: string): AppDatabase {
  const targetPath = dbPath ?? process.env.SQLITE_DB_PATH ?? './data/watchlist_wheel.db';

  if (targetPath !== ':memory:') {
    const dir = path.dirname(path.resolve(targetPath));
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(targetPath);
  db.pragma('busy_timeout = 5000');

  if (targetPath !== ':memory:') {
    const currentMode = String(db.pragma('journal_mode', { simple: true }) ?? '').toLowerCase();
    if (currentMode === 'wal') {
      db.pragma('wal_checkpoint(TRUNCATE)');
    }
    db.pragma('journal_mode = DELETE');
    db.pragma('synchronous = FULL');
  }

  db.pragma('foreign_keys = ON');

  runMigrations(db);
  return db;
}

/**
 * Idempotent schema migration creating all core tables, foreign keys,
 * check constraints, and unique indexes.
 */
export function runMigrations(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'premium', 'admin')),
      premium_active INTEGER NOT NULL DEFAULT 0,
      coins_balance INTEGER NOT NULL DEFAULT 0 CHECK (coins_balance >= 0),
      is_active INTEGER NOT NULL DEFAULT 1,
      terms_accepted INTEGER NOT NULL DEFAULT 1,
      news_post_terms_accepted INTEGER NOT NULL DEFAULT 0,
      new_year_theme_enabled INTEGER NOT NULL DEFAULT 1,
      last_seen_release_id TEXT,
      acknowledged_release_ids TEXT NOT NULL DEFAULT '[]',
      can_post_news INTEGER NOT NULL DEFAULT 0,
      passive_bonus_require_prev_day_visit INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS user_daily_visits (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date_key TEXT NOT NULL,
      first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      hits_count INTEGER NOT NULL DEFAULT 1 CHECK (hits_count >= 1),
      PRIMARY KEY (user_id, date_key)
    );
    CREATE INDEX IF NOT EXISTS idx_user_daily_visits_date ON user_daily_visits(date_key DESC);
    CREATE INDEX IF NOT EXISTS idx_user_daily_visits_last_seen ON user_daily_visits(last_seen_at DESC);

    CREATE TABLE IF NOT EXISTS titles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tmdb_id INTEGER,
      igdb_id INTEGER,
      mangadex_id TEXT,
      comicvine_id INTEGER,
      media_type TEXT NOT NULL DEFAULT 'movie',
      name TEXT NOT NULL,
      original_name TEXT,
      overview TEXT,
      why_watch TEXT,
      poster_url TEXT,
      backdrop_url TEXT,
      release_date TEXT,
      tmdb_rating REAL,
      imdb_id TEXT,
      igdb_url TEXT,
      steam_url TEXT,
      mangadex_url TEXT,
      comicvine_url TEXT,
      publisher TEXT,
      total_issues INTEGER,
      genres TEXT NOT NULL DEFAULT '[]',
      platforms TEXT NOT NULL DEFAULT '[]',
      raw_payload TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS title_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_id INTEGER NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
      proposed_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      proposed_why_watch TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_title_requests_status ON title_requests(status);
    CREATE INDEX IF NOT EXISTS idx_title_requests_title_id ON title_requests(title_id);

    CREATE TABLE IF NOT EXISTS catalog_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_id INTEGER NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
      category TEXT NOT NULL CHECK (category IN ('movie', 'series', 'cartoon', 'anime', 'game', 'manga', 'comic', 'other')),
      coins_total INTEGER NOT NULL DEFAULT 0 CHECK (coins_total >= 0),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
      added_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_catalog_items_category ON catalog_items(category);
    CREATE INDEX IF NOT EXISTS idx_catalog_items_status ON catalog_items(status);
    CREATE INDEX IF NOT EXISTS idx_catalog_items_title_id ON catalog_items(title_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_items_active_title
      ON catalog_items(title_id)
      WHERE status = 'active';

    CREATE TABLE IF NOT EXISTS auctions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      auction_type TEXT NOT NULL DEFAULT 'elimination',
      categories TEXT NOT NULL DEFAULT '["movie"]',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'completed')),
      created_by_admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_auctions_status ON auctions(status);

    CREATE TABLE IF NOT EXISTS auction_lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      auction_id INTEGER NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
      catalog_item_id INTEGER NOT NULL REFERENCES catalog_items(id) ON DELETE RESTRICT,
      coins_total INTEGER NOT NULL DEFAULT 0 CHECK (coins_total >= 0),
      admin_bonus_weight INTEGER NOT NULL DEFAULT 0 CHECK (admin_bonus_weight >= 0),
      elimination_order INTEGER,
      eliminated_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(auction_id, catalog_item_id)
    );
    CREATE INDEX IF NOT EXISTS idx_auction_lots_auction_id ON auction_lots(auction_id);
    CREATE INDEX IF NOT EXISTS idx_auction_lots_catalog_item_id ON auction_lots(catalog_item_id);

    CREATE TABLE IF NOT EXISTS lot_bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      auction_id INTEGER REFERENCES auctions(id) ON DELETE SET NULL,
      catalog_item_id INTEGER NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
      lot_id INTEGER REFERENCES auction_lots(id) ON DELETE SET NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount INTEGER NOT NULL CHECK (amount >= 0),
      is_lucky INTEGER NOT NULL DEFAULT 0 CHECK (is_lucky IN (0, 1)),
      staked_amount INTEGER CHECK (staked_amount IS NULL OR staked_amount > 0),
      luck_multiplier REAL CHECK (luck_multiplier IS NULL OR luck_multiplier >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_lot_bets_catalog_item_id ON lot_bets(catalog_item_id);
    CREATE INDEX IF NOT EXISTS idx_lot_bets_user_id ON lot_bets(user_id);

    CREATE TABLE IF NOT EXISTS coin_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount INTEGER NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN (
        'daily_bonus',
        'bet',
        'refund',
        'admin_grant',
        'minigame_reward',
        'watched_review_reward',
        'watched_milestone_bonus',
        'shop_purchase',
        'shop_sell',
        'inventory_passive_bonus',
        'item_trade',
        'news_like_reward',
        'year_recap_fill_reward',
        'year_recap_view_reward',
        'ny_quest_reward',
        'retro_playtime',
        'retro_challenge'
      )),
      related_lot_id INTEGER REFERENCES auction_lots(id) ON DELETE SET NULL,
      related_catalog_item_id INTEGER REFERENCES catalog_items(id) ON DELETE SET NULL,
      related_title_id INTEGER REFERENCES titles(id) ON DELETE SET NULL,
      related_game_id TEXT,
      related_shop_item_id TEXT REFERENCES shop_items(id) ON DELETE SET NULL,
      related_news_post_id INTEGER REFERENCES news_posts(id) ON DELETE SET NULL,
      granted_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_coin_transactions_user_id ON coin_transactions(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_coin_transactions_daily_unique
      ON coin_transactions(user_id, reason, granted_date)
      WHERE reason = 'daily_bonus' AND granted_date IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_coin_transactions_passive_daily_unique
      ON coin_transactions(user_id, reason, granted_date)
      WHERE reason = 'inventory_passive_bonus' AND granted_date IS NOT NULL;

    CREATE TABLE IF NOT EXISTS watched_review_rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title_id INTEGER NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
      watched_entry_id INTEGER REFERENCES watched_entries(id) ON DELETE SET NULL,
      review_coins INTEGER NOT NULL DEFAULT 0 CHECK (review_coins >= 0),
      milestone_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (milestone_bonus_coins >= 0),
      counts_for_milestone INTEGER NOT NULL DEFAULT 1 CHECK (counts_for_milestone IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, title_id)
    );
    CREATE INDEX IF NOT EXISTS idx_watched_review_rewards_user ON watched_review_rewards(user_id);

    CREATE TABLE IF NOT EXISTS watched_review_milestones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      milestone_count INTEGER NOT NULL CHECK (milestone_count > 0),
      coins_awarded INTEGER NOT NULL CHECK (coins_awarded >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, milestone_count)
    );
    CREATE INDEX IF NOT EXISTS idx_watched_review_milestones_user ON watched_review_milestones(user_id);

    CREATE TABLE IF NOT EXISTS spins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      auction_id INTEGER NOT NULL UNIQUE REFERENCES auctions(id) ON DELETE RESTRICT,
      created_by_admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed')),
      total_weight INTEGER NOT NULL CHECK (total_weight > 0),
      seed_hash TEXT NOT NULL,
      seed TEXT NOT NULL,
      winner_lot_id INTEGER NOT NULL REFERENCES auction_lots(id) ON DELETE RESTRICT,
      result_payload TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS auction_spin_rounds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      auction_id INTEGER NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
      round_number INTEGER NOT NULL CHECK (round_number >= 1),
      auction_type TEXT NOT NULL DEFAULT 'elimination',
      created_by_admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      total_weight INTEGER NOT NULL CHECK (total_weight > 0),
      seed_hash TEXT NOT NULL,
      seed TEXT NOT NULL,
      picked_lot_id INTEGER NOT NULL REFERENCES auction_lots(id) ON DELETE RESTRICT,
      eliminated_lot_id INTEGER REFERENCES auction_lots(id) ON DELETE RESTRICT,
      winner_lot_id INTEGER REFERENCES auction_lots(id) ON DELETE RESTRICT,
      remaining_lots_count INTEGER NOT NULL CHECK (remaining_lots_count >= 0),
      is_final INTEGER NOT NULL DEFAULT 0,
      result_payload TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(auction_id, round_number)
    );
    CREATE INDEX IF NOT EXISTS idx_auction_spin_rounds_auction_id
      ON auction_spin_rounds(auction_id, round_number ASC);

    CREATE TABLE IF NOT EXISTS watched_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_id INTEGER REFERENCES titles(id) ON DELETE SET NULL,
      custom_name TEXT,
      category TEXT NOT NULL DEFAULT 'movie' CHECK (category IN ('movie', 'series', 'cartoon', 'anime', 'game', 'manga', 'comic', 'other')),
      watch_status TEXT NOT NULL DEFAULT 'watched' CHECK (watch_status IN ('watched', 'watching', 'plan_to_watch')),
      watched_season INTEGER NOT NULL DEFAULT 0 CHECK (watched_season >= 0),
      watched_episode INTEGER NOT NULL DEFAULT 0 CHECK (watched_episode >= 0),
      watched_date TEXT NOT NULL,
      rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 10)),
      notes TEXT,
      added_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_watched_entries_date ON watched_entries(watched_date DESC);
    CREATE INDEX IF NOT EXISTS idx_watched_entries_title_id ON watched_entries(title_id);

    CREATE TABLE IF NOT EXISTS watched_collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      media_domain TEXT NOT NULL DEFAULT 'video' CHECK (media_domain IN ('video', 'game', 'reading')),
      name TEXT NOT NULL,
      rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 10)),
      notes TEXT,
      sort_order TEXT NOT NULL DEFAULT 'release_asc' CHECK (sort_order IN ('release_asc', 'release_desc')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_watched_collections_user_id ON watched_collections(user_id);

    CREATE TABLE IF NOT EXISTS watched_collection_items (
      collection_id INTEGER NOT NULL REFERENCES watched_collections(id) ON DELETE CASCADE,
      watched_entry_id INTEGER NOT NULL UNIQUE REFERENCES watched_entries(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (collection_id, watched_entry_id)
    );
    CREATE INDEX IF NOT EXISTS idx_watched_collection_items_collection_id
      ON watched_collection_items(collection_id);

    CREATE TABLE IF NOT EXISTS watch_recommendations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL DEFAULT 'youtube' CHECK (kind IN ('youtube', 'blogger', 'stream', 'other')),
      url TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      comment TEXT,
      thumbnail_url TEXT,
      channel_name TEXT,
      channel_url TEXT,
      youtube_video_id TEXT,
      duration_seconds INTEGER,
      view_count INTEGER,
      published_at TEXT,
      added_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_watch_recommendations_created_at
      ON watch_recommendations(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watch_recommendations_user_id
      ON watch_recommendations(added_by_user_id);

    CREATE TABLE IF NOT EXISTS watch_recommendation_likes (
      recommendation_id INTEGER NOT NULL REFERENCES watch_recommendations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (recommendation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      calendar_scope TEXT NOT NULL DEFAULT 'personal' CHECK (calendar_scope IN ('personal', 'auction')),
      source_kind TEXT,
      event_date TEXT NOT NULL,
      event_time TEXT,
      title TEXT NOT NULL,
      title_id INTEGER REFERENCES titles(id) ON DELETE SET NULL,
      description TEXT,
      created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_calendar_events_date ON calendar_events(event_date ASC);

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by_username TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS minigame_configs (
      game_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      score_per_coin INTEGER NOT NULL DEFAULT 100 CHECK (score_per_coin >= 1),
      coins_per_step INTEGER NOT NULL DEFAULT 1 CHECK (coins_per_step >= 0),
      min_score_for_reward INTEGER NOT NULL DEFAULT 100 CHECK (min_score_for_reward >= 0),
      max_coins_per_run INTEGER NOT NULL DEFAULT 15 CHECK (max_coins_per_run >= 0),
      daily_coins_limit INTEGER NOT NULL DEFAULT 30 CHECK (daily_coins_limit >= 0),
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by_username TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS minigame_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL,
      session_seed TEXT,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at_ms INTEGER NOT NULL,
      completed_at TEXT,
      invalidated_at TEXT,
      final_score INTEGER,
      sector13_progress_recorded_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_minigame_sessions_user_game
      ON minigame_sessions(user_id, game_id);

    CREATE TABLE IF NOT EXISTS minigame_session_checkpoints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_token TEXT NOT NULL REFERENCES minigame_sessions(token) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL,
      score INTEGER NOT NULL CHECK (score >= 0),
      events_count INTEGER NOT NULL DEFAULT 0 CHECK (events_count >= 0),
      received_at_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_minigame_checkpoints_session_time
      ON minigame_session_checkpoints(session_token, received_at_ms ASC);

    CREATE TABLE IF NOT EXISTS minigame_security_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      username TEXT NOT NULL,
      game_id TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      elapsed_ms INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      ip TEXT NOT NULL DEFAULT '',
      created_at_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_minigame_security_user_time
      ON minigame_security_events(user_id, created_at_ms DESC);
    CREATE INDEX IF NOT EXISTS idx_minigame_security_time
      ON minigame_security_events(created_at_ms DESC);

    CREATE TABLE IF NOT EXISTS minigame_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL,
      score INTEGER NOT NULL CHECK (score >= 0),
      duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
      coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
      played_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_minigame_runs_user_game_date
      ON minigame_runs(user_id, game_id, played_date);
    CREATE INDEX IF NOT EXISTS idx_minigame_runs_game_score
      ON minigame_runs(game_id, score DESC);

    CREATE TABLE IF NOT EXISTS sector13_match3_progress (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      unlocked_gate INTEGER NOT NULL DEFAULT 1 CHECK (unlocked_gate >= 1 AND unlocked_gate <= 8),
      gates_json TEXT NOT NULL DEFAULT '{}',
      totem_levels_json TEXT NOT NULL DEFAULT '{}',
      equipped_totems_json TEXT NOT NULL DEFAULT '["po_kong"]',
      bonus_levels_json TEXT NOT NULL DEFAULT '{}',
      total_stars_earned INTEGER NOT NULL DEFAULT 0 CHECK (total_stars_earned >= 0),
      stars_spent INTEGER NOT NULL DEFAULT 0 CHECK (stars_spent >= 0),
      endless_best_wave INTEGER NOT NULL DEFAULT 0 CHECK (endless_best_wave >= 0),
      endless_best_score INTEGER NOT NULL DEFAULT 0 CHECK (endless_best_score >= 0),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shop_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price INTEGER NOT NULL CHECK (price >= 0),
      category TEXT NOT NULL DEFAULT 'collectible',
      icon_key TEXT NOT NULL,
      icon_url TEXT,
      stackable INTEGER NOT NULL DEFAULT 1 CHECK (stackable IN (0, 1)),
      max_per_user INTEGER CHECK (max_per_user IS NULL OR max_per_user >= 1),
      stock_remaining INTEGER CHECK (stock_remaining IS NULL OR stock_remaining >= 0),
      effect_type TEXT NOT NULL DEFAULT 'none',
      effect_payload TEXT NOT NULL DEFAULT '{}',
      usable INTEGER NOT NULL DEFAULT 0 CHECK (usable IN (0, 1)),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      sellable INTEGER NOT NULL DEFAULT 1 CHECK (sellable IN (0, 1)),
      sell_price INTEGER NOT NULL DEFAULT 0 CHECK (sell_price >= 0),
      daily_passive_bonus INTEGER NOT NULL DEFAULT 0 CHECK (daily_passive_bonus >= 0),
      tradable INTEGER NOT NULL DEFAULT 1 CHECK (tradable IN (0, 1)),
      wall_mountable INTEGER NOT NULL DEFAULT 0 CHECK (wall_mountable IN (0, 1)),
      custom_wall_image INTEGER NOT NULL DEFAULT 0 CHECK (custom_wall_image IN (0, 1)),
      eldoria_reward INTEGER NOT NULL DEFAULT 0 CHECK (eldoria_reward IN (0, 1)),
      admin_customized INTEGER NOT NULL DEFAULT 0 CHECK (admin_customized IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 100,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE RESTRICT,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      acquired_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, item_id)
    );
    CREATE INDEX IF NOT EXISTS idx_user_inventory_user_id ON user_inventory(user_id);

    CREATE TABLE IF NOT EXISTS shop_purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE RESTRICT,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
      total_price INTEGER NOT NULL CHECK (total_price >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_shop_purchases_user_id ON shop_purchases(user_id);

    CREATE TABLE IF NOT EXISTS user_item_acquisitions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE RESTRICT,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      source TEXT NOT NULL CHECK (source IN ('purchase', 'craft', 'eldoria_quest', 'legacy_sync')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_user_item_acquisitions_user_item
      ON user_item_acquisitions(user_id, item_id);

    CREATE TABLE IF NOT EXISTS item_trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      offered_item_id TEXT REFERENCES shop_items(id) ON DELETE RESTRICT,
      offered_quantity INTEGER NOT NULL DEFAULT 0 CHECK (offered_quantity >= 0),
      offered_coins INTEGER NOT NULL DEFAULT 0 CHECK (offered_coins >= 0),
      requested_item_id TEXT REFERENCES shop_items(id) ON DELETE RESTRICT,
      requested_quantity INTEGER NOT NULL DEFAULT 0 CHECK (requested_quantity >= 0),
      requested_coins INTEGER NOT NULL DEFAULT 0 CHECK (requested_coins >= 0),
      note TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT,
      CHECK (sender_id != recipient_id)
    );
    CREATE INDEX IF NOT EXISTS idx_item_trades_sender_status ON item_trades(sender_id, status);
    CREATE INDEX IF NOT EXISTS idx_item_trades_recipient_status ON item_trades(recipient_id, status);

    CREATE TABLE IF NOT EXISTS shop_cached_images (
      id TEXT PRIMARY KEY,
      source_url TEXT NOT NULL,
      content_type TEXT NOT NULL,
      data BLOB NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
      is_optimized INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_shop_cached_images_source_url
      ON shop_cached_images(source_url);

    CREATE TABLE IF NOT EXISTS shop_announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_shop_announcements_active_id
      ON shop_announcements(is_active, id DESC);

    CREATE TABLE IF NOT EXISTS user_notification_reads (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      last_seen_shop_announcement_id INTEGER NOT NULL DEFAULT 0,
      last_seen_trade_id INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_minigame_cosmetics (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      dino_skin TEXT NOT NULL DEFAULT 'default',
      subway_dino_color TEXT NOT NULL DEFAULT 'default',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shop_craft_recipes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      result_item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
      result_quantity INTEGER NOT NULL DEFAULT 1 CHECK (result_quantity >= 1),
      ingredients_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 100,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_shop_craft_recipes_result_item
      ON shop_craft_recipes(result_item_id);

    CREATE TABLE IF NOT EXISTS den_wall_placements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
      x_percent REAL NOT NULL DEFAULT 50 CHECK (x_percent >= 2 AND x_percent <= 98),
      y_percent REAL NOT NULL DEFAULT 50 CHECK (y_percent >= 0.5 AND y_percent <= 99.5),
      width_percent REAL NOT NULL DEFAULT 22 CHECK (width_percent >= 8 AND width_percent <= 55),
      frame_style TEXT NOT NULL DEFAULT 'gold' CHECK (frame_style IN ('gold', 'wood', 'none')),
      z_index INTEGER NOT NULL DEFAULT 1,
      custom_image_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_den_wall_placements_user
      ON den_wall_placements(user_id, z_index);

    CREATE TABLE IF NOT EXISTS den_custom_images (
      id TEXT PRIMARY KEY,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content_type TEXT NOT NULL,
      data BLOB NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
      is_optimized INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_den_custom_images_uploader
      ON den_custom_images(uploaded_by_user_id);

    CREATE TABLE IF NOT EXISTS den_user_settings (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      wall_segments INTEGER NOT NULL DEFAULT 1 CHECK (wall_segments >= 1 AND wall_segments <= 20),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    UPDATE shop_items
    SET category = 'cosmetic', usable = 1, updated_at = datetime('now')
    WHERE effect_type IN ('cosmetic_dino_nyan_cat', 'cosmetic_subway_dino_color')
      AND category = 'consumable';

    UPDATE catalog_items
    SET status = 'archived'
    WHERE status = 'active'
      AND id IN (
        SELECT al.catalog_item_id
        FROM spins s
        JOIN auction_lots al ON al.id = s.winner_lot_id
      );

    DELETE FROM auction_lots
    WHERE auction_id IN (SELECT id FROM auctions WHERE status = 'draft')
      AND catalog_item_id IN (
        SELECT al.catalog_item_id
        FROM spins s
        JOIN auction_lots al ON al.id = s.winner_lot_id
      );
  `);

  // Idempotent column migrations for existing SQLite databases created before why_watch / IGDB game metadata
  const titleCols = db.prepare('PRAGMA table_info(titles)').all() as Array<{ name: string }>;
  if (!titleCols.some((c) => c.name === 'why_watch')) {
    db.exec('ALTER TABLE titles ADD COLUMN why_watch TEXT');
  }
  if (!titleCols.some((c) => c.name === 'igdb_id')) {
    db.exec('ALTER TABLE titles ADD COLUMN igdb_id INTEGER');
  }
  if (!titleCols.some((c) => c.name === 'igdb_url')) {
    db.exec('ALTER TABLE titles ADD COLUMN igdb_url TEXT');
  }
  if (!titleCols.some((c) => c.name === 'steam_url')) {
    db.exec('ALTER TABLE titles ADD COLUMN steam_url TEXT');
  }
  if (!titleCols.some((c) => c.name === 'platforms')) {
    db.exec("ALTER TABLE titles ADD COLUMN platforms TEXT NOT NULL DEFAULT '[]'");
  }
  if (!titleCols.some((c) => c.name === 'mangadex_id')) {
    db.exec('ALTER TABLE titles ADD COLUMN mangadex_id TEXT');
  }
  if (!titleCols.some((c) => c.name === 'comicvine_id')) {
    db.exec('ALTER TABLE titles ADD COLUMN comicvine_id INTEGER');
  }
  if (!titleCols.some((c) => c.name === 'mangadex_url')) {
    db.exec('ALTER TABLE titles ADD COLUMN mangadex_url TEXT');
  }
  if (!titleCols.some((c) => c.name === 'comicvine_url')) {
    db.exec('ALTER TABLE titles ADD COLUMN comicvine_url TEXT');
  }
  if (!titleCols.some((c) => c.name === 'publisher')) {
    db.exec('ALTER TABLE titles ADD COLUMN publisher TEXT');
  }
  if (!titleCols.some((c) => c.name === 'total_issues')) {
    db.exec('ALTER TABLE titles ADD COLUMN total_issues INTEGER');
  }
  // Migrate existing SQLite databases that had single-column `tmdb_id INTEGER UNIQUE`
  // so TMDB movie and TV titles can share the same numeric tmdb_id under distinct media_type.
  const titlesSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'titles'")
    .get() as { sql: string } | undefined;
  if (titlesSchemaRow && /\btmdb_id\s+INTEGER\s+UNIQUE\b/i.test(titlesSchemaRow.sql)) {
    db.pragma('foreign_keys = OFF');
    try {
      const migrateTitles = db.transaction(() => {
        db.exec(`
          CREATE TABLE titles_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tmdb_id INTEGER,
            igdb_id INTEGER,
            mangadex_id TEXT,
            comicvine_id INTEGER,
            media_type TEXT NOT NULL DEFAULT 'movie',
            name TEXT NOT NULL,
            original_name TEXT,
            overview TEXT,
            why_watch TEXT,
            poster_url TEXT,
            backdrop_url TEXT,
            release_date TEXT,
            tmdb_rating REAL,
            imdb_id TEXT,
            igdb_url TEXT,
            steam_url TEXT,
            mangadex_url TEXT,
            comicvine_url TEXT,
            publisher TEXT,
            total_issues INTEGER,
            genres TEXT NOT NULL DEFAULT '[]',
            platforms TEXT NOT NULL DEFAULT '[]',
            raw_payload TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO titles_new (
            id, tmdb_id, igdb_id, mangadex_id, comicvine_id, media_type,
            name, original_name, overview, why_watch, poster_url, backdrop_url,
            release_date, tmdb_rating, imdb_id, igdb_url, steam_url, mangadex_url,
            comicvine_url, publisher, total_issues, genres, platforms, raw_payload,
            created_at, updated_at
          )
          SELECT
            id, tmdb_id, igdb_id, mangadex_id, comicvine_id, media_type,
            name, original_name, overview, why_watch, poster_url, backdrop_url,
            release_date, tmdb_rating, imdb_id, igdb_url, steam_url, mangadex_url,
            comicvine_url, publisher, total_issues, genres, platforms, raw_payload,
            created_at, updated_at
          FROM titles;
          DROP TABLE titles;
          ALTER TABLE titles_new RENAME TO titles;
        `);
      });
      migrateTitles.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_titles_tmdb_id_media_type ON titles(tmdb_id, media_type) WHERE tmdb_id IS NOT NULL'
  );
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_titles_igdb_id ON titles(igdb_id) WHERE igdb_id IS NOT NULL'
  );
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_titles_mangadex_id ON titles(mangadex_id) WHERE mangadex_id IS NOT NULL'
  );
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_titles_comicvine_id ON titles(comicvine_id) WHERE comicvine_id IS NOT NULL'
  );

  // Idempotent column migrations for auction types and elimination tracking
  const auctionCols = db.prepare('PRAGMA table_info(auctions)').all() as Array<{ name: string }>;
  if (!auctionCols.some((c) => c.name === 'auction_type')) {
    db.exec("ALTER TABLE auctions ADD COLUMN auction_type TEXT NOT NULL DEFAULT 'elimination'");
    db.exec("UPDATE auctions SET auction_type = 'classic' WHERE status = 'completed'");
  }
  const auctionLotCols = db
    .prepare('PRAGMA table_info(auction_lots)')
    .all() as Array<{ name: string }>;
  if (!auctionLotCols.some((c) => c.name === 'elimination_order')) {
    db.exec('ALTER TABLE auction_lots ADD COLUMN elimination_order INTEGER');
  }
  if (!auctionLotCols.some((c) => c.name === 'eliminated_at')) {
    db.exec('ALTER TABLE auction_lots ADD COLUMN eliminated_at TEXT');
  }

  // Idempotent migration for existing SQLite databases created before 'premium' role
  const usersTableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql: string } | undefined;

  if (usersTableRow?.sql && !usersTableRow.sql.includes("'premium'")) {
    db.pragma('foreign_keys = OFF');
    try {
      const migrateUsers = db.transaction(() => {
        db.exec(`
          CREATE TABLE users_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'premium', 'admin')),
            coins_balance INTEGER NOT NULL DEFAULT 0 CHECK (coins_balance >= 0),
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO users_new (id, username, password_hash, role, coins_balance, is_active, created_at)
          SELECT id, username, password_hash, role, coins_balance, is_active, created_at FROM users;
          DROP TABLE users;
          ALTER TABLE users_new RENAME TO users;
        `);
      });
      migrateUsers.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent migration: allow multiple archived rounds per title_id in catalog_items
  // while keeping at most one active lot per title_id via partial unique index.
  const catalogSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'catalog_items'")
    .get() as { sql: string } | undefined;
  if (
    catalogSchemaRow &&
    (/title_id\s+INTEGER\s+NOT\s+NULL\s+UNIQUE/i.test(catalogSchemaRow.sql) ||
      !catalogSchemaRow.sql.includes("'game'") ||
      !catalogSchemaRow.sql.includes("'manga'") ||
      !catalogSchemaRow.sql.includes("'comic'"))
  ) {
    db.pragma('foreign_keys = OFF');
    try {
      const migrateCatalog = db.transaction(() => {
        db.exec(`
          CREATE TABLE catalog_items_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title_id INTEGER NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
            category TEXT NOT NULL CHECK (category IN ('movie', 'series', 'cartoon', 'anime', 'game', 'manga', 'comic', 'other')),
            coins_total INTEGER NOT NULL DEFAULT 0 CHECK (coins_total >= 0),
            status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
            added_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO catalog_items_new (id, title_id, category, coins_total, status, added_by_user_id, created_at)
          SELECT id, title_id, category, coins_total, status, added_by_user_id, created_at FROM catalog_items;
          DROP TABLE catalog_items;
          ALTER TABLE catalog_items_new RENAME TO catalog_items;
          CREATE INDEX IF NOT EXISTS idx_catalog_items_category ON catalog_items(category);
          CREATE INDEX IF NOT EXISTS idx_catalog_items_status ON catalog_items(status);
          CREATE INDEX IF NOT EXISTS idx_catalog_items_title_id ON catalog_items(title_id);
          CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_items_active_title
            ON catalog_items(title_id)
            WHERE status = 'active';
        `);
      });
      migrateCatalog.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent column migrations for existing SQLite databases created before premium_active / terms_accepted
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'premium_active')) {
    db.exec('ALTER TABLE users ADD COLUMN premium_active INTEGER NOT NULL DEFAULT 1');
  }
  if (!userCols.some((c) => c.name === 'terms_accepted')) {
    db.exec('ALTER TABLE users ADD COLUMN terms_accepted INTEGER NOT NULL DEFAULT 1');
  }
  if (!userCols.some((c) => c.name === 'new_year_theme_enabled')) {
    db.exec('ALTER TABLE users ADD COLUMN new_year_theme_enabled INTEGER NOT NULL DEFAULT 1');
  }
  if (!userCols.some((c) => c.name === 'last_seen_release_id')) {
    db.exec('ALTER TABLE users ADD COLUMN last_seen_release_id TEXT');
  }
  if (!userCols.some((c) => c.name === 'acknowledged_release_ids')) {
    db.exec("ALTER TABLE users ADD COLUMN acknowledged_release_ids TEXT NOT NULL DEFAULT '[]'");
  }
  const usersWithRelease = db
    .prepare(
      `SELECT id, last_seen_release_id, acknowledged_release_ids
       FROM users
       WHERE last_seen_release_id IS NOT NULL AND TRIM(last_seen_release_id) != ''`
    )
    .all() as Array<{
    id: number;
    last_seen_release_id: string;
    acknowledged_release_ids: string | null;
  }>;
  if (usersWithRelease.length > 0) {
    const updateAckStmt = db.prepare(
      'UPDATE users SET acknowledged_release_ids = ? WHERE id = ?'
    );
    for (const row of usersWithRelease) {
      let list: string[] = [];
      try {
        const parsed = JSON.parse(row.acknowledged_release_ids || '[]');
        if (Array.isArray(parsed)) {
          list = parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
        }
      } catch {
        list = [];
      }
      if (!list.includes(row.last_seen_release_id)) {
        list.push(row.last_seen_release_id);
        updateAckStmt.run(JSON.stringify(list), row.id);
      }
    }
  }
  if (!userCols.some((c) => c.name === 'last_seen_at')) {
    db.exec('ALTER TABLE users ADD COLUMN last_seen_at TEXT');
  }
  if (!userCols.some((c) => c.name === 'can_post_news')) {
    db.exec('ALTER TABLE users ADD COLUMN can_post_news INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.some((c) => c.name === 'passive_bonus_require_prev_day_visit')) {
    db.exec(
      'ALTER TABLE users ADD COLUMN passive_bonus_require_prev_day_visit INTEGER NOT NULL DEFAULT 1'
    );
  }
  if (!userCols.some((c) => c.name === 'news_post_terms_accepted')) {
    db.exec('ALTER TABLE users ADD COLUMN news_post_terms_accepted INTEGER NOT NULL DEFAULT 0');
  }

  const titleRequestCols = db
    .prepare("PRAGMA table_info('title_requests')")
    .all() as Array<{ name: string }>;
  if (!titleRequestCols.some((c) => c.name === 'proposed_why_watch')) {
    db.exec('ALTER TABLE title_requests ADD COLUMN proposed_why_watch TEXT');
  }

  // News feed posts & server-stored raster image attachments
  db.exec(`
    CREATE TABLE IF NOT EXISTS news_images (
      id TEXT PRIMARY KEY,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content_type TEXT NOT NULL,
      data BLOB NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
      is_optimized INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS news_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      image_urls_json TEXT NOT NULL DEFAULT '[]',
      censored_image_urls_json TEXT NOT NULL DEFAULT '[]',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_news_posts_pinned_created
      ON news_posts(is_pinned DESC, id DESC);

    CREATE TABLE IF NOT EXISTS news_post_likes (
      post_id INTEGER NOT NULL REFERENCES news_posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (post_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_news_post_likes_user
      ON news_post_likes(user_id);

    CREATE TABLE IF NOT EXISTS news_post_like_rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER REFERENCES news_posts(id) ON DELETE SET NULL,
      liker_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_news_post_like_rewards_post_liker
      ON news_post_like_rewards(post_id, liker_user_id)
      WHERE post_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_news_post_like_rewards_author
      ON news_post_like_rewards(author_id);
    CREATE INDEX IF NOT EXISTS idx_news_post_like_rewards_pair_created
      ON news_post_like_rewards(author_id, liker_user_id, created_at);

    CREATE TABLE IF NOT EXISTS news_post_views (
      post_id INTEGER NOT NULL REFERENCES news_posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (post_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_news_post_views_user
      ON news_post_views(user_id);

    CREATE TABLE IF NOT EXISTS news_post_collapsed (
      post_id INTEGER NOT NULL REFERENCES news_posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      collapsed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (post_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_news_post_collapsed_user
      ON news_post_collapsed(user_id);

    CREATE TABLE IF NOT EXISTS news_post_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES news_posts(id) ON DELETE CASCADE,
      parent_comment_id INTEGER REFERENCES news_post_comments(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_news_post_comments_post_id
      ON news_post_comments(post_id, id ASC);
    CREATE INDEX IF NOT EXISTS idx_news_post_comments_parent_id
      ON news_post_comments(parent_comment_id);

    CREATE TABLE IF NOT EXISTS news_post_comment_likes (
      comment_id INTEGER NOT NULL REFERENCES news_post_comments(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (comment_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_news_post_comment_likes_user
      ON news_post_comment_likes(user_id);

    CREATE TABLE IF NOT EXISTS news_comment_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id INTEGER NOT NULL REFERENCES news_posts(id) ON DELETE CASCADE,
      comment_id INTEGER NOT NULL REFERENCES news_post_comments(id) ON DELETE CASCADE,
      actor_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('post_comment', 'comment_reply')),
      is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      read_at TEXT,
      UNIQUE (recipient_user_id, comment_id)
    );
    CREATE INDEX IF NOT EXISTS idx_news_comment_notifications_recipient_unread
      ON news_comment_notifications(recipient_user_id, is_read, id DESC);

    CREATE TABLE IF NOT EXISTS inventory_grant_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      read_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_inventory_grant_notifications_recipient_unread
      ON inventory_grant_notifications(recipient_user_id, is_read, id DESC);
  `);

  // Idempotent migration: keep news_post_like_rewards history when posts are deleted (ON DELETE SET NULL)
  const newsLikeRewardsSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'news_post_like_rewards'")
    .get() as { sql: string } | undefined;

  if (
    newsLikeRewardsSchemaRow?.sql &&
    (!newsLikeRewardsSchemaRow.sql.includes('ON DELETE SET NULL') ||
      !newsLikeRewardsSchemaRow.sql.includes('PRIMARY KEY AUTOINCREMENT'))
  ) {
    db.pragma('foreign_keys = OFF');
    try {
      const migrateNewsLikeRewards = db.transaction(() => {
        db.exec(`
          CREATE TABLE news_post_like_rewards_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            post_id INTEGER REFERENCES news_posts(id) ON DELETE SET NULL,
            liker_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO news_post_like_rewards_new (
            post_id, liker_user_id, author_id, coins_awarded, created_at
          )
          SELECT
            post_id, liker_user_id, author_id, coins_awarded, created_at
          FROM news_post_like_rewards;
          DROP TABLE news_post_like_rewards;
          ALTER TABLE news_post_like_rewards_new RENAME TO news_post_like_rewards;
          CREATE UNIQUE INDEX IF NOT EXISTS idx_news_post_like_rewards_post_liker
            ON news_post_like_rewards(post_id, liker_user_id)
            WHERE post_id IS NOT NULL;
          CREATE INDEX IF NOT EXISTS idx_news_post_like_rewards_author
            ON news_post_like_rewards(author_id);
          CREATE INDEX IF NOT EXISTS idx_news_post_like_rewards_pair_created
            ON news_post_like_rewards(author_id, liker_user_id, created_at);
        `);
      });
      migrateNewsLikeRewards.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent column migrations for existing SQLite databases created before calendar_scope / source_kind
  const calendarCols = db.prepare('PRAGMA table_info(calendar_events)').all() as Array<{ name: string }>;
  if (!calendarCols.some((c) => c.name === 'calendar_scope')) {
    db.exec("ALTER TABLE calendar_events ADD COLUMN calendar_scope TEXT NOT NULL DEFAULT 'personal'");
  }
  if (!calendarCols.some((c) => c.name === 'source_kind')) {
    db.exec('ALTER TABLE calendar_events ADD COLUMN source_kind TEXT');
  }

  // Idempotent column migrations for existing SQLite databases created before watch_status / episode progress
  const watchedCols = db.prepare('PRAGMA table_info(watched_entries)').all() as Array<{ name: string }>;
  if (!watchedCols.some((c) => c.name === 'watch_status')) {
    db.exec("ALTER TABLE watched_entries ADD COLUMN watch_status TEXT NOT NULL DEFAULT 'watched'");
  }
  if (!watchedCols.some((c) => c.name === 'watched_season')) {
    db.exec('ALTER TABLE watched_entries ADD COLUMN watched_season INTEGER NOT NULL DEFAULT 0');
  }
  if (!watchedCols.some((c) => c.name === 'watched_episode')) {
    db.exec('ALTER TABLE watched_entries ADD COLUMN watched_episode INTEGER NOT NULL DEFAULT 0');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_watched_entries_status ON watched_entries(watch_status)');

  // Idempotent migration for existing SQLite databases created before 'game'/'manga'/'comic' categories in watched_entries CHECK constraint
  const watchedSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'watched_entries'")
    .get() as { sql: string } | undefined;

  if (
    watchedSchemaRow?.sql &&
    (!watchedSchemaRow.sql.includes("'game'") ||
      !watchedSchemaRow.sql.includes("'manga'") ||
      !watchedSchemaRow.sql.includes("'comic'"))
  ) {
    db.pragma('foreign_keys = OFF');
    try {
      const migrateWatched = db.transaction(() => {
        db.exec(`
          CREATE TABLE watched_entries_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title_id INTEGER REFERENCES titles(id) ON DELETE SET NULL,
            custom_name TEXT,
            category TEXT NOT NULL DEFAULT 'movie' CHECK (category IN ('movie', 'series', 'cartoon', 'anime', 'game', 'manga', 'comic', 'other')),
            watch_status TEXT NOT NULL DEFAULT 'watched' CHECK (watch_status IN ('watched', 'watching', 'plan_to_watch')),
            watched_season INTEGER NOT NULL DEFAULT 0 CHECK (watched_season >= 0),
            watched_episode INTEGER NOT NULL DEFAULT 0 CHECK (watched_episode >= 0),
            watched_date TEXT NOT NULL,
            rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 10)),
            notes TEXT,
            added_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO watched_entries_new (
            id, title_id, custom_name, category, watch_status,
            watched_season, watched_episode, watched_date, rating,
            notes, added_by_user_id, created_at
          )
          SELECT
            id, title_id, custom_name, category, COALESCE(watch_status, 'watched'),
            COALESCE(watched_season, 0), COALESCE(watched_episode, 0), watched_date, rating,
            notes, added_by_user_id, created_at
          FROM watched_entries;
          DROP TABLE watched_entries;
          ALTER TABLE watched_entries_new RENAME TO watched_entries;
          CREATE INDEX IF NOT EXISTS idx_watched_entries_date ON watched_entries(watched_date DESC);
          CREATE INDEX IF NOT EXISTS idx_watched_entries_status ON watched_entries(watch_status);
        `);
      });
      migrateWatched.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent migration for watched_collections media_domain CHECK constraint to include 'reading'
  const watchedCollectionsSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'watched_collections'")
    .get() as { sql: string } | undefined;

  if (watchedCollectionsSchemaRow?.sql && !watchedCollectionsSchemaRow.sql.includes("'reading'")) {
    db.pragma('foreign_keys = OFF');
    try {
      const migrateCollections = db.transaction(() => {
        db.exec(`
          CREATE TABLE watched_collections_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            media_domain TEXT NOT NULL DEFAULT 'video' CHECK (media_domain IN ('video', 'game', 'reading')),
            name TEXT NOT NULL,
            rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 10)),
            notes TEXT,
            sort_order TEXT NOT NULL DEFAULT 'release_asc' CHECK (sort_order IN ('release_asc', 'release_desc')),
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO watched_collections_new (
            id, user_id, media_domain, name, rating, notes, sort_order, created_at, updated_at
          )
          SELECT
            id, user_id, media_domain, name, rating, notes, sort_order, created_at, updated_at
          FROM watched_collections;
          DROP TABLE watched_collections;
          ALTER TABLE watched_collections_new RENAME TO watched_collections;
          CREATE INDEX IF NOT EXISTS idx_watched_collections_user_id ON watched_collections(user_id);
        `);
      });
      migrateCollections.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent migration for existing SQLite databases created before 'minigame_reward',
  // 'watched_review_reward', 'watched_milestone_bonus', and 'shop_purchase' in coin_transactions
  const coinTxSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'coin_transactions'")
    .get() as { sql: string } | undefined;

  if (
    coinTxSchemaRow?.sql &&
    (!coinTxSchemaRow.sql.includes("'minigame_reward'") ||
      !coinTxSchemaRow.sql.includes("'watched_review_reward'") ||
      !coinTxSchemaRow.sql.includes("'watched_milestone_bonus'") ||
      !coinTxSchemaRow.sql.includes("'shop_purchase'") ||
      !coinTxSchemaRow.sql.includes("'shop_sell'") ||
      !coinTxSchemaRow.sql.includes("'inventory_passive_bonus'") ||
      !coinTxSchemaRow.sql.includes("'item_trade'") ||
      !coinTxSchemaRow.sql.includes("'news_like_reward'") ||
      !coinTxSchemaRow.sql.includes("'year_recap_fill_reward'") ||
      !coinTxSchemaRow.sql.includes("'year_recap_view_reward'") ||
      !coinTxSchemaRow.sql.includes("'ny_quest_reward'") ||
      !coinTxSchemaRow.sql.includes("'retro_playtime'") ||
      !coinTxSchemaRow.sql.includes("'retro_challenge'"))
  ) {
    const existingCoinTxCols = db
      .prepare('PRAGMA table_info(coin_transactions)')
      .all() as Array<{ name: string }>;
    const hasRelatedLotCol = existingCoinTxCols.some((c) => c.name === 'related_lot_id');
    const hasRelatedCatalogItemCol = existingCoinTxCols.some(
      (c) => c.name === 'related_catalog_item_id'
    );
    const hasRelatedGameCol = existingCoinTxCols.some((c) => c.name === 'related_game_id');
    const hasRelatedTitleCol = existingCoinTxCols.some((c) => c.name === 'related_title_id');
    const hasRelatedShopItemCol = existingCoinTxCols.some(
      (c) => c.name === 'related_shop_item_id'
    );
    const hasRelatedNewsPostCol = existingCoinTxCols.some(
      (c) => c.name === 'related_news_post_id'
    );

    db.pragma('foreign_keys = OFF');
    try {
      const migrateCoinTx = db.transaction(() => {
        db.exec(`
          CREATE TABLE coin_transactions_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            amount INTEGER NOT NULL,
            reason TEXT NOT NULL CHECK (reason IN (
              'daily_bonus',
              'bet',
              'refund',
              'admin_grant',
              'minigame_reward',
              'watched_review_reward',
              'watched_milestone_bonus',
              'shop_purchase',
              'shop_sell',
              'inventory_passive_bonus',
              'item_trade',
              'news_like_reward',
              'year_recap_fill_reward',
              'year_recap_view_reward',
              'ny_quest_reward',
              'retro_playtime',
              'retro_challenge'
            )),
            related_lot_id INTEGER REFERENCES auction_lots(id) ON DELETE SET NULL,
            related_catalog_item_id INTEGER REFERENCES catalog_items(id) ON DELETE SET NULL,
            related_title_id INTEGER REFERENCES titles(id) ON DELETE SET NULL,
            related_game_id TEXT,
            related_shop_item_id TEXT REFERENCES shop_items(id) ON DELETE SET NULL,
            related_news_post_id INTEGER REFERENCES news_posts(id) ON DELETE SET NULL,
            granted_date TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO coin_transactions_new (
            id, user_id, amount, reason, related_lot_id, related_catalog_item_id,
            related_title_id, related_game_id, related_shop_item_id, related_news_post_id, granted_date, created_at
          )
          SELECT
            id,
            user_id,
            amount,
            reason,
            ${hasRelatedLotCol ? 'related_lot_id' : 'NULL'},
            ${hasRelatedCatalogItemCol ? 'related_catalog_item_id' : 'NULL'},
            ${hasRelatedTitleCol ? 'related_title_id' : 'NULL'},
            ${hasRelatedGameCol ? 'related_game_id' : 'NULL'},
            ${hasRelatedShopItemCol ? 'related_shop_item_id' : 'NULL'},
            ${hasRelatedNewsPostCol ? 'related_news_post_id' : 'NULL'},
            granted_date,
            created_at
          FROM coin_transactions;
          DROP TABLE coin_transactions;
          ALTER TABLE coin_transactions_new RENAME TO coin_transactions;
          CREATE INDEX IF NOT EXISTS idx_coin_transactions_user_id ON coin_transactions(user_id);
          CREATE UNIQUE INDEX IF NOT EXISTS idx_coin_transactions_daily_unique
            ON coin_transactions(user_id, reason, granted_date)
            WHERE reason = 'daily_bonus' AND granted_date IS NOT NULL;
          CREATE UNIQUE INDEX IF NOT EXISTS idx_coin_transactions_passive_daily_unique
            ON coin_transactions(user_id, reason, granted_date)
            WHERE reason = 'inventory_passive_bonus' AND granted_date IS NOT NULL;
        `);
      });
      migrateCoinTx.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent column migrations for coin_transactions
  const coinTxCols = db
    .prepare('PRAGMA table_info(coin_transactions)')
    .all() as Array<{ name: string }>;
  if (!coinTxCols.some((c) => c.name === 'related_game_id')) {
    db.exec('ALTER TABLE coin_transactions ADD COLUMN related_game_id TEXT');
  }
  if (!coinTxCols.some((c) => c.name === 'related_title_id')) {
    db.exec('ALTER TABLE coin_transactions ADD COLUMN related_title_id INTEGER REFERENCES titles(id) ON DELETE SET NULL');
  }
  if (!coinTxCols.some((c) => c.name === 'related_shop_item_id')) {
    db.exec('ALTER TABLE coin_transactions ADD COLUMN related_shop_item_id TEXT REFERENCES shop_items(id) ON DELETE SET NULL');
  }
  if (!coinTxCols.some((c) => c.name === 'related_news_post_id')) {
    db.exec('ALTER TABLE coin_transactions ADD COLUMN related_news_post_id INTEGER REFERENCES news_posts(id) ON DELETE SET NULL');
  }

  const newsPostCols = db
    .prepare('PRAGMA table_info(news_posts)')
    .all() as Array<{ name: string }>;
  if (!newsPostCols.some((c) => c.name === 'censored_image_urls_json')) {
    db.exec(
      "ALTER TABLE news_posts ADD COLUMN censored_image_urls_json TEXT NOT NULL DEFAULT '[]'"
    );
  }

  // Idempotent migration for WebP optimization tracking across all DB image tables
  for (const imageTable of ['news_images', 'shop_cached_images', 'den_custom_images'] as const) {
    const imgCols = db
      .prepare(`PRAGMA table_info(${imageTable})`)
      .all() as Array<{ name: string }>;
    if (!imgCols.some((c) => c.name === 'is_optimized')) {
      db.exec(
        `ALTER TABLE ${imageTable} ADD COLUMN is_optimized INTEGER NOT NULL DEFAULT 0`
      );
    }
  }

  // Idempotent column migration for watched_review_rewards (separate milestone credit for 'watched' tab only)
  const watchedRewardCols = db
    .prepare('PRAGMA table_info(watched_review_rewards)')
    .all() as Array<{ name: string }>;
  if (!watchedRewardCols.some((c) => c.name === 'counts_for_milestone')) {
    db.exec(
      'ALTER TABLE watched_review_rewards ADD COLUMN counts_for_milestone INTEGER NOT NULL DEFAULT 1'
    );
    db.exec(`
      UPDATE watched_review_rewards
      SET counts_for_milestone = 0
      WHERE watched_entry_id IN (
        SELECT id FROM watched_entries WHERE watch_status != 'watched'
      )
    `);
  }

  // Idempotent backfill of related_game_id for historical minigame_reward transactions
  db.exec(`
    UPDATE coin_transactions
    SET related_game_id = (
      SELECT mr.game_id
      FROM minigame_runs mr
      WHERE mr.user_id = coin_transactions.user_id
        AND mr.coins_awarded = coin_transactions.amount
        AND mr.played_date = coin_transactions.granted_date
        AND ABS(strftime('%s', mr.created_at) - strftime('%s', coin_transactions.created_at)) <= 2
      ORDER BY ABS(strftime('%s', mr.created_at) - strftime('%s', coin_transactions.created_at)) ASC, mr.id DESC
      LIMIT 1
    )
    WHERE reason = 'minigame_reward' AND related_game_id IS NULL;
  `);

  // Idempotent backfill: ensure every watched entry belongs to the shared `titles` catalog
  const unlinkedWatched = db
    .prepare(
      `SELECT id, custom_name, category
       FROM watched_entries
       WHERE title_id IS NULL AND custom_name IS NOT NULL AND TRIM(custom_name) != ''`
    )
    .all() as Array<{ id: number; custom_name: string; category: string }>;

  if (unlinkedWatched.length > 0) {
    const backfillTx = db.transaction(() => {
      const findTitle = db.prepare(
        'SELECT id FROM titles WHERE LOWER(name) = LOWER(?) AND tmdb_id IS NULL LIMIT 1'
      );
      const insertTitle = db.prepare(
        `INSERT INTO titles (
          tmdb_id, media_type, name, original_name, overview, why_watch,
          poster_url, backdrop_url, release_date, tmdb_rating,
          imdb_id, genres, raw_payload
        ) VALUES (NULL, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '[]', '{}')`
      );
      const linkWatched = db.prepare('UPDATE watched_entries SET title_id = ? WHERE id = ?');

      for (const row of unlinkedWatched) {
        const cleanName = row.custom_name.trim().slice(0, 200);
        const existing = findTitle.get(cleanName) as { id: number } | undefined;
        const resolvedId = existing
          ? existing.id
          : Number(insertTitle.run(row.category || 'movie', cleanName).lastInsertRowid);
        linkWatched.run(resolvedId, row.id);
      }
    });
    backfillTx.immediate();
  }

  // Idempotent column migration for watched_collections.sort_order
  const watchedCollectionCols = db
    .prepare('PRAGMA table_info(watched_collections)')
    .all() as Array<{ name: string }>;
  if (!watchedCollectionCols.some((c) => c.name === 'sort_order')) {
    db.exec(
      "ALTER TABLE watched_collections ADD COLUMN sort_order TEXT NOT NULL DEFAULT 'release_asc'"
    );
  }

  // Idempotent column migrations for shop_items
  const shopItemCols = db
    .prepare('PRAGMA table_info(shop_items)')
    .all() as Array<{ name: string }>;
  if (!shopItemCols.some((c) => c.name === 'admin_customized')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN admin_customized INTEGER NOT NULL DEFAULT 0 CHECK (admin_customized IN (0, 1))'
    );
  }
  if (!shopItemCols.some((c) => c.name === 'sellable')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN sellable INTEGER NOT NULL DEFAULT 1 CHECK (sellable IN (0, 1))'
    );
  }
  if (!shopItemCols.some((c) => c.name === 'sell_price')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN sell_price INTEGER NOT NULL DEFAULT 0 CHECK (sell_price >= 0)'
    );
  }
  if (!shopItemCols.some((c) => c.name === 'daily_passive_bonus')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN daily_passive_bonus INTEGER NOT NULL DEFAULT 0 CHECK (daily_passive_bonus >= 0)'
    );
  }
  if (!shopItemCols.some((c) => c.name === 'tradable')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN tradable INTEGER NOT NULL DEFAULT 1 CHECK (tradable IN (0, 1))'
    );
  }
  if (!shopItemCols.some((c) => c.name === 'stock_remaining')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN stock_remaining INTEGER CHECK (stock_remaining IS NULL OR stock_remaining >= 0)'
    );
  }
  if (!shopItemCols.some((c) => c.name === 'wall_mountable')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN wall_mountable INTEGER NOT NULL DEFAULT 0 CHECK (wall_mountable IN (0, 1))'
    );
  }
  if (!shopItemCols.some((c) => c.name === 'custom_wall_image')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN custom_wall_image INTEGER NOT NULL DEFAULT 0 CHECK (custom_wall_image IN (0, 1))'
    );
  }
  const denPlacementCols = db
    .prepare('PRAGMA table_info(den_wall_placements)')
    .all() as Array<{ name: string }>;
  if (!denPlacementCols.some((c) => c.name === 'custom_image_url')) {
    db.exec('ALTER TABLE den_wall_placements ADD COLUMN custom_image_url TEXT');
  }
  if (!shopItemCols.some((c) => c.name === 'eldoria_reward')) {
    db.exec(
      'ALTER TABLE shop_items ADD COLUMN eldoria_reward INTEGER NOT NULL DEFAULT 0 CHECK (eldoria_reward IN (0, 1))'
    );
    db.exec(`
      UPDATE shop_items
      SET eldoria_reward = 1
      WHERE id IN (
        'idle_relic_iron_emblem',
        'idle_relic_forest_amber',
        'idle_relic_obsidian_crown',
        'idle_relic_dragon_scale'
      )
    `);
  }

  // Migrate legacy count-multiplier items to configurable percentage bonus (default +10%)
  db.prepare(
    `UPDATE shop_items
     SET effect_type = 'passive_percent_total_income',
         effect_payload = '{"percent":10}'
     WHERE effect_type = 'passive_multiply_by_total_items'`
  ).run();

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_coin_transactions_passive_daily_unique
      ON coin_transactions(user_id, reason, granted_date)
      WHERE reason = 'inventory_passive_bonus' AND granted_date IS NOT NULL;
  `);

  // Idempotent migration for item_trades: support coins-for-items trades (nullable offered_item_id + offered_coins / requested_coins)
  const itemTradesSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'item_trades'")
    .get() as { sql: string } | undefined;

  if (
    itemTradesSchemaRow?.sql &&
    (!itemTradesSchemaRow.sql.includes('offered_coins') ||
      !itemTradesSchemaRow.sql.includes('requested_coins') ||
      /offered_item_id\s+TEXT\s+NOT\s+NULL/i.test(itemTradesSchemaRow.sql))
  ) {
    const tradeCols = db
      .prepare('PRAGMA table_info(item_trades)')
      .all() as Array<{ name: string }>;
    const hasOfferedCoins = tradeCols.some((c) => c.name === 'offered_coins');
    const hasRequestedCoins = tradeCols.some((c) => c.name === 'requested_coins');

    db.pragma('foreign_keys = OFF');
    try {
      const migrateItemTrades = db.transaction(() => {
        db.exec(`
          CREATE TABLE item_trades_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            offered_item_id TEXT REFERENCES shop_items(id) ON DELETE RESTRICT,
            offered_quantity INTEGER NOT NULL DEFAULT 0 CHECK (offered_quantity >= 0),
            offered_coins INTEGER NOT NULL DEFAULT 0 CHECK (offered_coins >= 0),
            requested_item_id TEXT REFERENCES shop_items(id) ON DELETE RESTRICT,
            requested_quantity INTEGER NOT NULL DEFAULT 0 CHECK (requested_quantity >= 0),
            requested_coins INTEGER NOT NULL DEFAULT 0 CHECK (requested_coins >= 0),
            note TEXT,
            status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            resolved_at TEXT,
            CHECK (sender_id != recipient_id)
          );
          INSERT INTO item_trades_new (
            id, sender_id, recipient_id,
            offered_item_id, offered_quantity, offered_coins,
            requested_item_id, requested_quantity, requested_coins,
            note, status, created_at, resolved_at
          )
          SELECT
            id, sender_id, recipient_id,
            offered_item_id, offered_quantity, ${hasOfferedCoins ? 'COALESCE(offered_coins, 0)' : '0'},
            requested_item_id, requested_quantity, ${hasRequestedCoins ? 'COALESCE(requested_coins, 0)' : '0'},
            note, status, created_at, resolved_at
          FROM item_trades;
          DROP TABLE item_trades;
          ALTER TABLE item_trades_new RENAME TO item_trades;
          CREATE INDEX IF NOT EXISTS idx_item_trades_sender_status ON item_trades(sender_id, status);
          CREATE INDEX IF NOT EXISTS idx_item_trades_recipient_status ON item_trades(recipient_id, status);
        `);
      });
      migrateItemTrades.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent migration for lot_bets: store lucky bet metadata and allow amount = 0 (×0 burns)
  const lotBetsSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'lot_bets'")
    .get() as { sql: string } | undefined;

  if (
    lotBetsSchemaRow?.sql &&
    (!lotBetsSchemaRow.sql.includes('is_lucky') ||
      /CHECK\s*\(\s*amount\s*>\s*0\s*\)/i.test(lotBetsSchemaRow.sql))
  ) {
    const lotBetCols = db
      .prepare('PRAGMA table_info(lot_bets)')
      .all() as Array<{ name: string }>;
    const hasIsLucky = lotBetCols.some((c) => c.name === 'is_lucky');
    const hasStaked = lotBetCols.some((c) => c.name === 'staked_amount');
    const hasMult = lotBetCols.some((c) => c.name === 'luck_multiplier');

    db.pragma('foreign_keys = OFF');
    try {
      const migrateLotBets = db.transaction(() => {
        db.exec(`
          CREATE TABLE lot_bets_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            auction_id INTEGER REFERENCES auctions(id) ON DELETE SET NULL,
            catalog_item_id INTEGER NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
            lot_id INTEGER REFERENCES auction_lots(id) ON DELETE SET NULL,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            amount INTEGER NOT NULL CHECK (amount >= 0),
            is_lucky INTEGER NOT NULL DEFAULT 0 CHECK (is_lucky IN (0, 1)),
            staked_amount INTEGER CHECK (staked_amount IS NULL OR staked_amount > 0),
            luck_multiplier REAL CHECK (luck_multiplier IS NULL OR luck_multiplier >= 0),
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO lot_bets_new (
            id, auction_id, catalog_item_id, lot_id, user_id, amount,
            is_lucky, staked_amount, luck_multiplier, created_at
          )
          SELECT
            id, auction_id, catalog_item_id, lot_id, user_id, CAST(ROUND(amount) AS INTEGER),
            ${hasIsLucky ? 'COALESCE(is_lucky, 0)' : '0'},
            ${hasStaked ? 'staked_amount' : 'NULL'},
            ${hasMult ? 'luck_multiplier' : 'NULL'},
            created_at
          FROM lot_bets;
          DROP TABLE lot_bets;
          ALTER TABLE lot_bets_new RENAME TO lot_bets;
          CREATE INDEX IF NOT EXISTS idx_lot_bets_catalog_item_id ON lot_bets(catalog_item_id);
          CREATE INDEX IF NOT EXISTS idx_lot_bets_user_id ON lot_bets(user_id);
        `);
      });
      migrateLotBets.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Ensure no fractional weights exist on catalog items, auction lots, or bet records
  db.exec(`
    UPDATE catalog_items
    SET coins_total = CAST(ROUND(coins_total) AS INTEGER)
    WHERE coins_total != CAST(ROUND(coins_total) AS INTEGER);

    UPDATE auction_lots
    SET coins_total = CAST(ROUND(coins_total) AS INTEGER)
    WHERE coins_total != CAST(ROUND(coins_total) AS INTEGER);

    UPDATE lot_bets
    SET amount = CAST(ROUND(amount) AS INTEGER)
    WHERE amount != CAST(ROUND(amount) AS INTEGER);
  `);

  // Pixel Fantasy Idle RPG tables (separate hero state, in-game RPG equipment inventory, and quest progress)
  db.exec(`
    CREATE TABLE IF NOT EXISTS idle_rpg_heroes (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      character_name TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female')),
      backstory_id TEXT NOT NULL DEFAULT 'warrior_citadel_oath',
      character_created INTEGER NOT NULL DEFAULT 0 CHECK (character_created IN (0, 1)),
      level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
      xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
      hp INTEGER NOT NULL DEFAULT 100 CHECK (hp >= 0),
      gold INTEGER NOT NULL DEFAULT 45 CHECK (gold >= 0),
      location_id TEXT NOT NULL DEFAULT 'oakshield_citadel',
      battles_won INTEGER NOT NULL DEFAULT 0 CHECK (battles_won >= 0),
      quests_completed_count INTEGER NOT NULL DEFAULT 0 CHECK (quests_completed_count >= 0),
      last_tick_at_ms INTEGER NOT NULL DEFAULT 0,
      log_json TEXT NOT NULL DEFAULT '[]',
      active_combat_json TEXT,
      held_talismans_json TEXT NOT NULL DEFAULT '[]',
      vaulted_talismans_json TEXT NOT NULL DEFAULT '[]',
      fatigue INTEGER,
      sleep_started_at_ms INTEGER,
      sleep_ends_at_ms INTEGER,
      fatigue_buffs_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS idle_rpg_inventory (
      instance_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      template_id TEXT NOT NULL,
      equipped_slot TEXT CHECK (equipped_slot IS NULL OR equipped_slot IN ('weapon', 'offhand', 'armor', 'helm', 'accessory')),
      acquired_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_inventory_user ON idle_rpg_inventory(user_id);

    CREATE TABLE IF NOT EXISTS idle_rpg_quests (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      quest_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
      stage_id TEXT NOT NULL,
      kills_done INTEGER NOT NULL DEFAULT 0 CHECK (kills_done >= 0),
      last_outcome_json TEXT,
      completed_date TEXT,
      accepted_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, quest_id)
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_quests_user ON idle_rpg_quests(user_id, status);

    CREATE TABLE IF NOT EXISTS idle_rpg_quest_rewards (
      quest_id TEXT PRIMARY KEY,
      site_coins INTEGER NOT NULL DEFAULT 0 CHECK (site_coins >= 0),
      site_inventory_item_id TEXT REFERENCES shop_items(id) ON DELETE SET NULL,
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by_username TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS idle_rpg_custom_entities (
      entity_type TEXT NOT NULL CHECK (entity_type IN ('location', 'npc', 'enemy', 'equipment', 'consumable', 'quest')),
      entity_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by_username TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (entity_type, entity_id)
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_custom_entities_type ON idle_rpg_custom_entities(entity_type, is_deleted);

    CREATE TABLE IF NOT EXISTS idle_rpg_audio (
      id TEXT PRIMARY KEY,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content_type TEXT NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      data BLOB NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
      is_optimized INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Idempotent migration for Opus optimization tracking on existing idle_rpg_audio tables
  const idleRpgAudioCols = db
    .prepare('PRAGMA table_info(idle_rpg_audio)')
    .all() as Array<{ name: string }>;
  if (!idleRpgAudioCols.some((c) => c.name === 'is_optimized')) {
    db.exec('ALTER TABLE idle_rpg_audio ADD COLUMN is_optimized INTEGER NOT NULL DEFAULT 0');
  }

  db.exec(`

    CREATE TABLE IF NOT EXISTS idle_rpg_npc_placements (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      npc_id TEXT NOT NULL,
      location_id TEXT NOT NULL,
      zone_id TEXT,
      greeting_override TEXT,
      source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'quest')),
      source_quest_id TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, npc_id)
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_npc_placements_user ON idle_rpg_npc_placements(user_id);

    CREATE TABLE IF NOT EXISTS idle_rpg_npc_homes (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      npc_id TEXT NOT NULL,
      home_location_id TEXT NOT NULL,
      home_zone_id TEXT,
      greeting_override TEXT,
      source_quest_id TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, npc_id)
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_npc_homes_user ON idle_rpg_npc_homes(user_id);

    CREATE TABLE IF NOT EXISTS idle_rpg_npc_journeys (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      npc_id TEXT NOT NULL,
      from_location_id TEXT NOT NULL,
      from_zone_id TEXT,
      to_location_id TEXT NOT NULL,
      to_zone_id TEXT,
      started_at_ms INTEGER NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, npc_id)
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_npc_journeys_user ON idle_rpg_npc_journeys(user_id);

    CREATE TABLE IF NOT EXISTS idle_rpg_companions (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      npc_id TEXT NOT NULL,
      slot_index INTEGER NOT NULL DEFAULT 0 CHECK (slot_index >= 0 AND slot_index <= 2),
      hp INTEGER NOT NULL DEFAULT 100 CHECK (hp >= 0),
      recruited_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, npc_id)
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_companions_user ON idle_rpg_companions(user_id);

    CREATE TABLE IF NOT EXISTS idle_rpg_castle_materials (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      wood INTEGER NOT NULL DEFAULT 0 CHECK (wood >= 0),
      metal INTEGER NOT NULL DEFAULT 0 CHECK (metal >= 0),
      stone INTEGER NOT NULL DEFAULT 0 CHECK (stone >= 0),
      luxury INTEGER NOT NULL DEFAULT 0 CHECK (luxury >= 0),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS idle_rpg_castle_rooms (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      room_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('building', 'built')),
      started_at_ms INTEGER,
      completes_at_ms INTEGER,
      built_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, room_id)
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_castle_rooms_user ON idle_rpg_castle_rooms(user_id);

    CREATE TABLE IF NOT EXISTS idle_rpg_castle_sessions (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_type TEXT NOT NULL CHECK (game_type IN ('blackjack', 'dice_poker', 'slots')),
      state_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, game_type)
    );
    CREATE INDEX IF NOT EXISTS idx_idle_rpg_castle_sessions_updated ON idle_rpg_castle_sessions(updated_at);
  `);

  // Idempotent migration adding 'slots' to idle_rpg_castle_sessions.game_type CHECK
  const castleSessionsSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'idle_rpg_castle_sessions'")
    .get() as { sql?: string } | undefined;
  if (castleSessionsSqlRow?.sql && !castleSessionsSqlRow.sql.includes("'slots'")) {
    db.pragma('foreign_keys = OFF');
    try {
      const migrateCastleSessionsTx = db.transaction(() => {
        db.exec(`
          CREATE TABLE idle_rpg_castle_sessions_new (
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            game_type TEXT NOT NULL CHECK (game_type IN ('blackjack', 'dice_poker', 'slots')),
            state_json TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (user_id, game_type)
          );
          INSERT INTO idle_rpg_castle_sessions_new (user_id, game_type, state_json, updated_at)
          SELECT user_id, game_type, state_json, updated_at
          FROM idle_rpg_castle_sessions;
          DROP TABLE idle_rpg_castle_sessions;
          ALTER TABLE idle_rpg_castle_sessions_new RENAME TO idle_rpg_castle_sessions;
          CREATE INDEX IF NOT EXISTS idx_idle_rpg_castle_sessions_updated
            ON idle_rpg_castle_sessions(updated_at);
        `);
      });
      migrateCastleSessionsTx.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Idempotent column migrations for existing idle_rpg_heroes tables created before character creation
  const rpgHeroCols = db
    .prepare('PRAGMA table_info(idle_rpg_heroes)')
    .all() as Array<{ name: string }>;
  if (!rpgHeroCols.some((c) => c.name === 'character_name')) {
    db.exec("ALTER TABLE idle_rpg_heroes ADD COLUMN character_name TEXT NOT NULL DEFAULT ''");
  }
  if (!rpgHeroCols.some((c) => c.name === 'gender')) {
    db.exec("ALTER TABLE idle_rpg_heroes ADD COLUMN gender TEXT NOT NULL DEFAULT 'male'");
  }
  if (!rpgHeroCols.some((c) => c.name === 'backstory_id')) {
    db.exec(
      "ALTER TABLE idle_rpg_heroes ADD COLUMN backstory_id TEXT NOT NULL DEFAULT 'warrior_citadel_oath'"
    );
  }
  if (!rpgHeroCols.some((c) => c.name === 'character_created')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN character_created INTEGER NOT NULL DEFAULT 0');
  }
  if (!rpgHeroCols.some((c) => c.name === 'active_combat_json')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN active_combat_json TEXT');
  }
  if (!rpgHeroCols.some((c) => c.name === 'held_talismans_json')) {
    db.exec("ALTER TABLE idle_rpg_heroes ADD COLUMN held_talismans_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!rpgHeroCols.some((c) => c.name === 'vaulted_talismans_json')) {
    db.exec("ALTER TABLE idle_rpg_heroes ADD COLUMN vaulted_talismans_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!rpgHeroCols.some((c) => c.name === 'fatigue')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN fatigue INTEGER');
  }
  if (!rpgHeroCols.some((c) => c.name === 'sleep_started_at_ms')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN sleep_started_at_ms INTEGER');
  }
  if (!rpgHeroCols.some((c) => c.name === 'sleep_ends_at_ms')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN sleep_ends_at_ms INTEGER');
  }
  if (!rpgHeroCols.some((c) => c.name === 'fatigue_buffs_json')) {
    db.exec("ALTER TABLE idle_rpg_heroes ADD COLUMN fatigue_buffs_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!rpgHeroCols.some((c) => c.name === 'sleep_start_fatigue')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN sleep_start_fatigue INTEGER');
  }
  if (!rpgHeroCols.some((c) => c.name === 'sleep_start_hp')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN sleep_start_hp INTEGER');
  }
  if (!rpgHeroCols.some((c) => c.name === 'in_battle_arena')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN in_battle_arena INTEGER NOT NULL DEFAULT 0');
  }
  if (!rpgHeroCols.some((c) => c.name === 'location_arena_id')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN location_arena_id TEXT');
  }
  if (!rpgHeroCols.some((c) => c.name === 'castle_visited')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN castle_visited INTEGER NOT NULL DEFAULT 0');
  }
  if (!rpgHeroCols.some((c) => c.name === 'castle_unlocked')) {
    db.exec('ALTER TABLE idle_rpg_heroes ADD COLUMN castle_unlocked INTEGER NOT NULL DEFAULT 0');
  }

  // One-time idempotent migration: invert legacy remaining-stamina fatigue (100=rested, 0=exhausted)
  // into accumulated fatigue (0=rested, max=exhausted).
  const fatigueInvertedFlag = db
    .prepare("SELECT value FROM site_settings WHERE key = 'idle_rpg_fatigue_inverted_v1'")
    .get() as { value: string } | undefined;
  if (!fatigueInvertedFlag) {
    db.exec(
      `UPDATE idle_rpg_heroes
       SET fatigue = CASE
         WHEN fatigue IS NULL THEN 0
         ELSE MAX(0, 100 - fatigue)
       END`
    );
    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ('idle_rpg_fatigue_inverted_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  }

  // Idempotent column migration for idle_rpg_quests objective progress (visit locations / talk to NPCs)
  const rpgQuestCols = db
    .prepare('PRAGMA table_info(idle_rpg_quests)')
    .all() as Array<{ name: string }>;
  if (!rpgQuestCols.some((c) => c.name === 'progress_json')) {
    db.exec("ALTER TABLE idle_rpg_quests ADD COLUMN progress_json TEXT NOT NULL DEFAULT '{}'");
  }

  // Idempotent column migration for companion-equipped items in shared party inventory
  const rpgInventoryCols = db
    .prepare('PRAGMA table_info(idle_rpg_inventory)')
    .all() as Array<{ name: string }>;
  if (!rpgInventoryCols.some((c) => c.name === 'companion_npc_id')) {
    db.exec('ALTER TABLE idle_rpg_inventory ADD COLUMN companion_npc_id TEXT');
  }

  // Idempotent column migrations for minigame anti-cheat session tracking
  const minigameSessionCols = db
    .prepare('PRAGMA table_info(minigame_sessions)')
    .all() as Array<{ name: string }>;
  if (!minigameSessionCols.some((c) => c.name === 'session_seed')) {
    db.exec('ALTER TABLE minigame_sessions ADD COLUMN session_seed TEXT');
  }
  if (!minigameSessionCols.some((c) => c.name === 'invalidated_at')) {
    db.exec('ALTER TABLE minigame_sessions ADD COLUMN invalidated_at TEXT');
  }
  if (!minigameSessionCols.some((c) => c.name === 'final_score')) {
    db.exec('ALTER TABLE minigame_sessions ADD COLUMN final_score INTEGER');
  }
  if (!minigameSessionCols.some((c) => c.name === 'sector13_progress_recorded_at')) {
    db.exec('ALTER TABLE minigame_sessions ADD COLUMN sector13_progress_recorded_at TEXT');
  }

  // Idempotent migration relaxing den_wall_placements.y_percent CHECK for multi-segment walls
  const denWallTableSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'den_wall_placements'")
    .get() as { sql?: string } | undefined;
  if (
    denWallTableSqlRow?.sql &&
    denWallTableSqlRow.sql.includes('y_percent >= 5') &&
    denWallTableSqlRow.sql.includes('y_percent <= 95')
  ) {
    const existingCols = db
      .prepare('PRAGMA table_info(den_wall_placements)')
      .all() as Array<{ name: string }>;
    const hasCustomImageUrl = existingCols.some((c) => c.name === 'custom_image_url');
    const customImageSelect = hasCustomImageUrl ? 'custom_image_url' : 'NULL';
    db.pragma('foreign_keys = OFF');
    try {
      const migrateDenWallTx = db.transaction(() => {
        db.exec(`
          CREATE TABLE den_wall_placements_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
            x_percent REAL NOT NULL DEFAULT 50 CHECK (x_percent >= 2 AND x_percent <= 98),
            y_percent REAL NOT NULL DEFAULT 50 CHECK (y_percent >= 0.5 AND y_percent <= 99.5),
            width_percent REAL NOT NULL DEFAULT 22 CHECK (width_percent >= 8 AND width_percent <= 55),
            frame_style TEXT NOT NULL DEFAULT 'gold' CHECK (frame_style IN ('gold', 'wood', 'none')),
            z_index INTEGER NOT NULL DEFAULT 1,
            custom_image_url TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO den_wall_placements_new (
            id, user_id, item_id, x_percent, y_percent, width_percent, frame_style, z_index, custom_image_url, created_at, updated_at
          )
          SELECT
            id, user_id, item_id, x_percent, y_percent, width_percent, frame_style, z_index, ${customImageSelect}, created_at, updated_at
          FROM den_wall_placements;
          DROP TABLE den_wall_placements;
          ALTER TABLE den_wall_placements_new RENAME TO den_wall_placements;
          CREATE INDEX IF NOT EXISTS idx_den_wall_placements_user
            ON den_wall_placements(user_id, z_index);
        `);
      });
      migrateDenWallTx.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  // Table tracking items received via trade on a given UTC day so they cannot be
  // double-claimed for inventory passive bonus on the same day across multiple accounts.
  db.exec(`
    CREATE TABLE IF NOT EXISTS inventory_trade_passive_cooldown (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
      date_key TEXT NOT NULL,
      locked_quantity INTEGER NOT NULL DEFAULT 0 CHECK (locked_quantity >= 0),
      PRIMARY KEY (user_id, item_id, date_key)
    );
    CREATE INDEX IF NOT EXISTS idx_inventory_trade_passive_cooldown_date
      ON inventory_trade_passive_cooldown(date_key);

    CREATE TABLE IF NOT EXISTS year_recap_years (
      year INTEGER PRIMARY KEY CHECK (year >= 2000 AND year <= 2100),
      is_revealed INTEGER NOT NULL DEFAULT 0 CHECK (is_revealed IN (0, 1)),
      revealed_at TEXT,
      revealed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS year_recap_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER NOT NULL REFERENCES year_recap_years(year) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK (category IN ('movie', 'series', 'cartoon', 'game', 'reading')),
      rank INTEGER NOT NULL CHECK (rank >= 1 AND rank <= 5),
      club_title_id INTEGER REFERENCES titles(id) ON DELETE SET NULL,
      title_name TEXT NOT NULL,
      normalized_title TEXT NOT NULL,
      release_year INTEGER CHECK (release_year IS NULL OR (release_year >= 1880 AND release_year <= 2100)),
      cover_url TEXT,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(year, user_id, category, rank)
    );
    CREATE INDEX IF NOT EXISTS idx_year_recap_entries_year_user
      ON year_recap_entries(year, user_id);
    CREATE INDEX IF NOT EXISTS idx_year_recap_entries_year_cat
      ON year_recap_entries(year, category);

    CREATE TABLE IF NOT EXISTS year_recap_images (
      id TEXT PRIMARY KEY,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content_type TEXT NOT NULL,
      data BLOB NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
      is_optimized INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS year_recap_category_settings (
      year INTEGER NOT NULL REFERENCES year_recap_years(year) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK (category IN ('movie', 'series', 'cartoon', 'game', 'reading')),
      allow_partial INTEGER NOT NULL DEFAULT 0 CHECK (allow_partial IN (0, 1)),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (year, user_id, category)
    );

    CREATE TABLE IF NOT EXISTS year_recap_entry_views (
      year INTEGER NOT NULL REFERENCES year_recap_years(year) ON DELETE CASCADE,
      viewer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK (category IN ('movie', 'series', 'cartoon', 'game', 'reading')),
      rank INTEGER NOT NULL CHECK (rank >= 1 AND rank <= 5),
      viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (year, viewer_user_id, target_user_id, category, rank)
    );
    CREATE INDEX IF NOT EXISTS idx_year_recap_entry_views_viewer
      ON year_recap_entry_views(year, viewer_user_id);

    CREATE TABLE IF NOT EXISTS year_recap_rewards (
      year INTEGER NOT NULL REFERENCES year_recap_years(year) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reward_type TEXT NOT NULL CHECK (reward_type IN ('fill_all', 'view_all')),
      coins_awarded INTEGER NOT NULL CHECK (coins_awarded > 0),
      claimed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (year, user_id, reward_type)
    );

    CREATE TABLE IF NOT EXISTS year_recap_reveal_seen (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      year INTEGER NOT NULL REFERENCES year_recap_years(year) ON DELETE CASCADE,
      revealed_at TEXT NOT NULL,
      seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, year)
    );

    CREATE TABLE IF NOT EXISTS ny_quest_user_state (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      cycle_version INTEGER NOT NULL DEFAULT 1,
      completed_at TEXT,
      coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
      badge_awarded_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ny_quest_clues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cycle_version INTEGER NOT NULL DEFAULT 1,
      clue_key TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK (source_type IN ('page', 'modal', 'eldoria')),
      surface_id TEXT NOT NULL,
      surface_label TEXT NOT NULL,
      found_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, cycle_version, clue_key)
    );
    CREATE INDEX IF NOT EXISTS idx_ny_quest_clues_user_cycle
      ON ny_quest_clues(user_id, cycle_version);

    CREATE TABLE IF NOT EXISTS ny_quest_spawn_tokens (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cycle_version INTEGER NOT NULL DEFAULT 1,
      clue_key TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK (source_type IN ('page', 'modal')),
      surface_id TEXT NOT NULL,
      surface_label TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      expires_at_ms INTEGER NOT NULL,
      claimed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_ny_quest_spawn_tokens_user
      ON ny_quest_spawn_tokens(user_id, cycle_version, created_at_ms);

    CREATE TABLE IF NOT EXISTS retro_games (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      platform TEXT NOT NULL CHECK (platform IN ('NES', 'SNES', 'Sega Mega Drive', 'Game Boy / Color', 'GBA', 'Nintendo 64', 'PS1', 'Neo Geo', 'Capcom Arcade', 'Sega Saturn')),
      core TEXT NOT NULL CHECK (core IN ('nes', 'snes', 'segaMD', 'gb', 'gba', 'n64', 'psx', 'fbneo', 'segaSaturn')),
      rom_path TEXT NOT NULL,
      cover_url TEXT,
      bios_path TEXT,
      size_mb REAL CHECK (size_mb IS NULL OR size_mb >= 0),
      release_year INTEGER CHECK (release_year IS NULL OR (release_year >= 1970 AND release_year <= 2100)),
      description TEXT,
      max_players INTEGER NOT NULL DEFAULT 1 CHECK (max_players >= 1 AND max_players <= 8),
      netplay_supported INTEGER NOT NULL DEFAULT 0 CHECK (netplay_supported IN (0, 1)),
      cover_name TEXT,
      game_parent_url TEXT,
      controls_json TEXT,
      is_uploaded_rom INTEGER NOT NULL DEFAULT 1 CHECK (is_uploaded_rom IN (0, 1)),
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_retro_games_created_at
      ON retro_games(created_at DESC);

    CREATE TABLE IF NOT EXISTS retro_cover_images (
      id TEXT PRIMARY KEY,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content_type TEXT NOT NULL,
      data BLOB NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS emulator_save_states (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL,
      game_title TEXT NOT NULL,
      platform TEXT NOT NULL,
      slot INTEGER NOT NULL CHECK (slot IN (1, 2)),
      file_path TEXT NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, game_id, slot)
    );
    CREATE INDEX IF NOT EXISTS idx_emulator_save_states_user_id
      ON emulator_save_states(user_id);
  `);

  // Idempotent migration to expand retro_games CHECK constraints for Neo Geo (fbneo), Capcom Arcade (fbneo), Sega Saturn (segaSaturn) & Nintendo 64 (n64)
  const retroGamesSchemaRow = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'retro_games'`)
    .get() as { sql?: string } | undefined;
  if (
    retroGamesSchemaRow?.sql &&
    (!retroGamesSchemaRow.sql.includes("'fbneo'") ||
      !retroGamesSchemaRow.sql.includes("'n64'") ||
      !retroGamesSchemaRow.sql.includes("'Capcom Arcade'"))
  ) {
    const existingRetroCols = new Set(
      (db.prepare(`PRAGMA table_info(retro_games)`).all() as Array<{ name: string }>).map(
        (col) => col.name
      )
    );
    const targetRetroCols = [
      'id',
      'title',
      'platform',
      'core',
      'rom_path',
      'cover_url',
      'bios_path',
      'size_mb',
      'release_year',
      'description',
      'max_players',
      'netplay_supported',
      'cover_name',
      'game_parent_url',
      'controls_json',
      'is_uploaded_rom',
      'created_by_user_id',
      'created_at',
      'updated_at',
    ];
    const sharedRetroColsSql = targetRetroCols.filter((c) => existingRetroCols.has(c)).join(', ');

    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE retro_games_new (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        platform TEXT NOT NULL CHECK (platform IN ('NES', 'SNES', 'Sega Mega Drive', 'Game Boy / Color', 'GBA', 'Nintendo 64', 'PS1', 'Neo Geo', 'Capcom Arcade', 'Sega Saturn')),
        core TEXT NOT NULL CHECK (core IN ('nes', 'snes', 'segaMD', 'gb', 'gba', 'n64', 'psx', 'fbneo', 'segaSaturn')),
        rom_path TEXT NOT NULL,
        cover_url TEXT,
        bios_path TEXT,
        size_mb REAL CHECK (size_mb IS NULL OR size_mb >= 0),
        release_year INTEGER CHECK (release_year IS NULL OR (release_year >= 1970 AND release_year <= 2100)),
        description TEXT,
        max_players INTEGER NOT NULL DEFAULT 1 CHECK (max_players >= 1 AND max_players <= 8),
        netplay_supported INTEGER NOT NULL DEFAULT 0 CHECK (netplay_supported IN (0, 1)),
        cover_name TEXT,
        game_parent_url TEXT,
        controls_json TEXT,
        is_uploaded_rom INTEGER NOT NULL DEFAULT 1 CHECK (is_uploaded_rom IN (0, 1)),
        created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO retro_games_new (${sharedRetroColsSql}) SELECT ${sharedRetroColsSql} FROM retro_games;
      DROP TABLE retro_games;
      ALTER TABLE retro_games_new RENAME TO retro_games;
      CREATE INDEX IF NOT EXISTS idx_retro_games_created_at
        ON retro_games(created_at DESC);
      COMMIT;
    `);
  }

  // Idempotent column migrations for retro_games (max_players, netplay_supported, cover_name, game_parent_url)
  const retroGamesColumns = new Set(
    (
      db.prepare(`PRAGMA table_info(retro_games)`).all() as Array<{ name: string }>
    ).map((col) => col.name)
  );
  if (!retroGamesColumns.has('max_players')) {
    db.exec(
      `ALTER TABLE retro_games ADD COLUMN max_players INTEGER NOT NULL DEFAULT 1 CHECK (max_players >= 1 AND max_players <= 8);`
    );
  }
  if (!retroGamesColumns.has('netplay_supported')) {
    db.exec(
      `ALTER TABLE retro_games ADD COLUMN netplay_supported INTEGER NOT NULL DEFAULT 0 CHECK (netplay_supported IN (0, 1));`
    );
  }
  if (!retroGamesColumns.has('cover_name')) {
    db.exec(`ALTER TABLE retro_games ADD COLUMN cover_name TEXT;`);
  }
  if (!retroGamesColumns.has('game_parent_url')) {
    db.exec(`ALTER TABLE retro_games ADD COLUMN game_parent_url TEXT;`);
  }
  if (!retroGamesColumns.has('controls_json')) {
    db.exec(`ALTER TABLE retro_games ADD COLUMN controls_json TEXT;`);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS retro_play_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_heartbeat_at TEXT NOT NULL DEFAULT (datetime('now')),
      active_seconds INTEGER NOT NULL DEFAULT 0,
      coins_awarded INTEGER NOT NULL DEFAULT 0,
      last_frame_hash TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended'))
    );
    CREATE INDEX IF NOT EXISTS idx_retro_play_sessions_user_started
      ON retro_play_sessions(user_id, started_at);
    CREATE INDEX IF NOT EXISTS idx_retro_play_sessions_user_status
      ON retro_play_sessions(user_id, status);
  `);

  // Deduplicate any historical duplicate (added_by_user_id, title_id) rows in watched_entries
  // before enforcing the partial unique index.
  db.exec(`
    DELETE FROM watched_entries
    WHERE title_id IS NOT NULL
      AND id NOT IN (
        SELECT MAX(id)
        FROM watched_entries
        WHERE title_id IS NOT NULL
        GROUP BY added_by_user_id, title_id
      );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_watched_entries_user_title_unique
      ON watched_entries(added_by_user_id, title_id)
      WHERE title_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_watched_entries_title_id
      ON watched_entries(title_id);
    CREATE INDEX IF NOT EXISTS idx_coin_transactions_created_at
      ON coin_transactions(created_at);
    CREATE INDEX IF NOT EXISTS idx_coin_transactions_user_reason_created
      ON coin_transactions(user_id, reason, created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
      ON sessions(expires_at);
  `);

  // Idempotent migration adding is_optimized to year_recap_images for unified WebP storage stats
  const yearRecapImgCols = db
    .prepare('PRAGMA table_info(year_recap_images)')
    .all() as Array<{ name: string }>;
  if (!yearRecapImgCols.some((c) => c.name === 'is_optimized')) {
    db.exec('ALTER TABLE year_recap_images ADD COLUMN is_optimized INTEGER NOT NULL DEFAULT 0');
    db.exec("UPDATE year_recap_images SET is_optimized = 1 WHERE content_type = 'image/webp'");
  }

  // Safely migrate legacy news_images & den_custom_images from ON DELETE CASCADE to ON DELETE SET NULL
  // so deleting an uploader never wipes deduplicated media referenced by other users.
  const migrateImageUploaderFkToSetNull = (
    tableName: 'news_images' | 'den_custom_images',
    recreateIndexSql?: string
  ) => {
    const fks = db.pragma(`foreign_key_list(${tableName})`) as Array<{
      table: string;
      from: string;
      on_delete: string;
    }>;
    const hasCascadeOnUploader = fks.some(
      (fk) =>
        fk.table === 'users' &&
        fk.from === 'uploaded_by_user_id' &&
        fk.on_delete.toUpperCase() === 'CASCADE'
    );
    if (!hasCascadeOnUploader) return;

    const tempTable = `${tableName}_fk_mig`;
    db.pragma('foreign_keys = OFF');
    try {
      const migrateTx = db.transaction(() => {
        db.exec(`
          CREATE TABLE ${tempTable} (
            id TEXT PRIMARY KEY,
            uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            content_type TEXT NOT NULL,
            data BLOB NOT NULL,
            size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
            is_optimized INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO ${tempTable} (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized, created_at)
          SELECT id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized, created_at
          FROM ${tableName};
          DROP TABLE ${tableName};
          ALTER TABLE ${tempTable} RENAME TO ${tableName};
        `);
        if (recreateIndexSql) {
          db.exec(recreateIndexSql);
        }
      });
      migrateTx.immediate();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  };

  migrateImageUploaderFkToSetNull('news_images');
  migrateImageUploaderFkToSetNull(
    'den_custom_images',
    'CREATE INDEX IF NOT EXISTS idx_den_custom_images_uploader ON den_custom_images(uploaded_by_user_id);'
  );

  // Idempotent sync of built-in declarative shop items (e.g., 'pepega' and RPG site relics)
  syncShopCatalog(db);

  // Idempotent backfill: ensure users who already earned the NY Quest badge hold it in their inventory
  db.prepare(
    `INSERT OR IGNORE INTO user_inventory (user_id, item_id, quantity)
     SELECT s.user_id, ?, 1
     FROM ny_quest_user_state s
     WHERE s.badge_awarded_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM shop_items si WHERE si.id = ?)`
  ).run(NY_QUEST_BADGE_META.id, NY_QUEST_BADGE_META.id);

  // One-time backfill of historical purchases & existing inventory into user_item_acquisitions
  const backfillDone = db
    .prepare("SELECT key FROM site_settings WHERE key = 'shop_item_acquisitions_backfill_v1'")
    .get() as { key: string } | undefined;
  if (!backfillDone) {
    const backfillTx = db.transaction(() => {
      const legacyRows = db
        .prepare(
          `SELECT
             pairs.user_id,
             pairs.item_id,
             MAX(COALESCE(p.purchased_qty, 0), COALESCE(inv.quantity, 0)) AS initial_qty
           FROM (
             SELECT user_id, item_id FROM shop_purchases
             UNION
             SELECT user_id, item_id FROM user_inventory
           ) AS pairs
           LEFT JOIN (
             SELECT user_id, item_id, SUM(quantity) AS purchased_qty
             FROM shop_purchases
             GROUP BY user_id, item_id
           ) AS p ON p.user_id = pairs.user_id AND p.item_id = pairs.item_id
           LEFT JOIN user_inventory AS inv
             ON inv.user_id = pairs.user_id AND inv.item_id = pairs.item_id`
        )
        .all() as Array<{ user_id: number; item_id: string; initial_qty: number }>;

      const insertStmt = db.prepare(
        `INSERT INTO user_item_acquisitions (user_id, item_id, quantity, source)
         VALUES (?, ?, ?, 'legacy_sync')`
      );
      for (const row of legacyRows) {
        if (row.initial_qty > 0) {
          insertStmt.run(row.user_id, row.item_id, row.initial_qty);
        }
      }

      db.prepare(
        `INSERT OR IGNORE INTO site_settings (key, value, updated_at)
         VALUES ('shop_item_acquisitions_backfill_v1', '1', datetime('now'))`
      ).run();
    });
    backfillTx.immediate();
  }

  runAdminHeroMigrations(db);
  ensureLockedCastleAndUpperDistrictRelocated(db);
  ensureTestlohHeroAndNewYearCh12(db);
}

/**
 * Runs one-time idempotent admin hero migrations. Safe to call both during
 * `runMigrations` and right after `syncEnvAdmin(db)` on server startup.
 */
export function runAdminHeroMigrations(db: AppDatabase): void {
  ensureAdminChapter25Completed(db);
  ensureAdminStarterLegendaryGrant(db);
  ensureAdminLevel7(db);
  ensureAdminNewYearActsAndLevel12(db);
  ensureAdminCastleUnlocked(db);
}

/**
 * One-time idempotent migration marking Chapter 25 ('talisman_25_dragon_finale')
 * as completed for the `admin` hero without altering stats, gold, location,
 * inventory, or other quests. Gated by `site_settings` so it runs once per DB.
 */
export function ensureAdminChapter25Completed(db: AppDatabase): void {
  const alreadyApplied = db
    .prepare("SELECT value FROM site_settings WHERE key = 'idle_rpg_admin_ch25_complete_v1'")
    .get() as { value: string } | undefined;
  if (alreadyApplied) {
    return;
  }

  const adminUser = db
    .prepare("SELECT id, username FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1")
    .get() as { id: number; username: string } | undefined;
  if (!adminUser) {
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO idle_rpg_heroes (user_id, character_name, character_created)
       VALUES (?, 'admin', 0)`
    ).run(adminUser.id);

    const existingQuest = db
      .prepare(
        `SELECT status FROM idle_rpg_quests
         WHERE user_id = ? AND quest_id = 'talisman_25_dragon_finale'
         LIMIT 1`
      )
      .get(adminUser.id) as { status: string } | undefined;

    if (existingQuest?.status !== 'completed') {
      db.prepare(
        `INSERT INTO idle_rpg_quests (
           user_id, quest_id, status, stage_id, kills_done, completed_date, accepted_at, updated_at
         ) VALUES (?, 'talisman_25_dragon_finale', 'completed', 'finale_clash', 2, date('now'), datetime('now'), datetime('now'))
         ON CONFLICT(user_id, quest_id) DO UPDATE SET
           status = 'completed',
           stage_id = 'finale_clash',
           kills_done = MAX(kills_done, 2),
           completed_date = COALESCE(completed_date, date('now')),
           updated_at = datetime('now')`
      ).run(adminUser.id);

      db.prepare(
        `UPDATE idle_rpg_heroes
         SET quests_completed_count = quests_completed_count + 1,
             updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(adminUser.id);
    }

    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ('idle_rpg_admin_ch25_complete_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  });

  tx.immediate();
}

const ADMIN_LEGENDARY_GRANT_ITEMS: readonly string[] = [
  'obsidian_sunblade',
  'dragonscale_bulwark',
  'dragon_heart_pendant',
];

/**
 * One-time idempotent migration placing the three requested legendary items
 * (unequipped) into the `admin` hero's inventory and adding 10,000 gold.
 * Gated by `site_settings` so it executes once per DB.
 */
export function ensureAdminStarterLegendaryGrant(db: AppDatabase): void {
  const alreadyApplied = db
    .prepare("SELECT value FROM site_settings WHERE key = 'idle_rpg_admin_legendary_grant_v1'")
    .get() as { value: string } | undefined;
  if (alreadyApplied) {
    return;
  }

  const adminUser = db
    .prepare("SELECT id, username FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1")
    .get() as { id: number; username: string } | undefined;
  if (!adminUser) {
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO idle_rpg_heroes (user_id, character_name, character_created)
       VALUES (?, 'admin', 0)`
    ).run(adminUser.id);

    const hasItemStmt = db.prepare(
      `SELECT 1 FROM idle_rpg_inventory WHERE user_id = ? AND template_id = ? LIMIT 1`
    );
    const insertItemStmt = db.prepare(
      `INSERT INTO idle_rpg_inventory (instance_id, user_id, template_id, equipped_slot)
       VALUES (?, ?, ?, NULL)`
    );

    for (const templateId of ADMIN_LEGENDARY_GRANT_ITEMS) {
      const exists = hasItemStmt.get(adminUser.id, templateId);
      if (!exists) {
        const instanceId = `item_${crypto.randomBytes(8).toString('hex')}`;
        insertItemStmt.run(instanceId, adminUser.id, templateId);
      }
    }

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET gold = gold + 10000,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(adminUser.id);

    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ('idle_rpg_admin_legendary_grant_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  });

  tx.immediate();
}

/**
 * One-time idempotent migration raising the `admin` hero to at least level 7.
 * Resets per-level XP to 0 only if upgraded from a lower level so XP stays valid.
 */
export function ensureAdminLevel7(db: AppDatabase): void {
  const alreadyApplied = db
    .prepare("SELECT value FROM site_settings WHERE key = 'idle_rpg_admin_level_7_v1'")
    .get() as { value: string } | undefined;
  if (alreadyApplied) {
    return;
  }

  const adminUser = db
    .prepare("SELECT id, username FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1")
    .get() as { id: number; username: string } | undefined;
  if (!adminUser) {
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO idle_rpg_heroes (user_id, character_name, character_created)
       VALUES (?, 'admin', 0)`
    ).run(adminUser.id);

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET xp = CASE WHEN level < 7 THEN 0 ELSE xp END,
           level = MAX(level, 7),
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(adminUser.id);

    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ('idle_rpg_admin_level_7_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  });

  tx.immediate();
}

const ADMIN_NEW_YEAR_ACTS12_COMPLETED_QUESTS: ReadonlyArray<{
  questId: string;
  stageId: string;
}> = [
  { questId: 'aman_skirmish_tutorial', stageId: 'backyard_skirmish_debrief' },
  { questId: 'newyear_gnomes_01_silk_case', stageId: 'report_to_aman_and_iris' },
  { questId: 'newyear_gnomes_02_zark_ambush', stageId: 'zark_legend_and_manya' },
  { questId: 'newyear_gnomes_03_stage_two_secret', stageId: 'mayor_secret_admission' },
  { questId: 'newyear_gnomes_04_grove_burrow', stageId: 'grove_gnome_interrogation' },
  { questId: 'newyear_gnomes_05_sewer_valmont', stageId: 'sewer_valmont_mercy' },
];

/**
 * One-time idempotent migration setting the `admin` hero to level 12,
 * marking Acts 1 & 2 of the New Year gnome storyline (and its tutorial prerequisite)
 * as completed, activating the finale quest (`newyear_gnomes_06_spooky_castle`),
 * and adding Detective Iris (`detective_iris`) and Manya (`manya`) to the party.
 */
export function ensureAdminNewYearActsAndLevel12(db: AppDatabase): void {
  const alreadyApplied = db
    .prepare("SELECT value FROM site_settings WHERE key = 'idle_rpg_admin_ny_acts12_lv12_v1'")
    .get() as { value: string } | undefined;
  if (alreadyApplied) {
    return;
  }

  const adminUser = db
    .prepare("SELECT id, username FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1")
    .get() as { id: number; username: string } | undefined;
  if (!adminUser) {
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO idle_rpg_heroes (user_id, character_name, character_created)
       VALUES (?, 'admin', 0)`
    ).run(adminUser.id);

    // Raise admin hero to level 12 (resetting XP if upgraded from lower level, and topping up HP)
    db.prepare(
      `UPDATE idle_rpg_heroes
       SET xp = CASE WHEN level < 12 THEN 0 ELSE xp END,
           level = MAX(level, 12),
           hp = MAX(hp, 360),
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(adminUser.id);

    // Mark tutorial + New Year Acts 1 & 2 quests completed
    let newlyCompletedCount = 0;
    const selectQuestStmt = db.prepare(
      `SELECT status FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ? LIMIT 1`
    );
    const upsertCompletedQuestStmt = db.prepare(
      `INSERT INTO idle_rpg_quests (
         user_id, quest_id, status, stage_id, kills_done, completed_date, accepted_at, updated_at, progress_json
       ) VALUES (?, ?, 'completed', ?, 0, date('now'), datetime('now'), datetime('now'), '{"visited_location_ids":[],"talked_npc_ids":[],"skirmish_completed":true,"rested_to_zero":true}')
       ON CONFLICT(user_id, quest_id) DO UPDATE SET
         status = 'completed',
         stage_id = excluded.stage_id,
         completed_date = COALESCE(completed_date, date('now')),
         updated_at = datetime('now')`
    );

    for (const q of ADMIN_NEW_YEAR_ACTS12_COMPLETED_QUESTS) {
      const existing = selectQuestStmt.get(adminUser.id, q.questId) as
        | { status: string }
        | undefined;
      if (existing?.status !== 'completed') {
        upsertCompletedQuestStmt.run(adminUser.id, q.questId, q.stageId);
        newlyCompletedCount += 1;
      }
    }

    if (newlyCompletedCount > 0) {
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET quests_completed_count = quests_completed_count + ?,
             updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(newlyCompletedCount, adminUser.id);
    }

    // Activate Chapter 6 (Finale Part 1) if not already present
    const ch6Existing = selectQuestStmt.get(
      adminUser.id,
      'newyear_gnomes_06_spooky_castle'
    ) as { status: string } | undefined;
    if (!ch6Existing) {
      db.prepare(
        `INSERT INTO idle_rpg_quests (
           user_id, quest_id, status, stage_id, kills_done, progress_json, accepted_at, updated_at
         ) VALUES (?, 'newyear_gnomes_06_spooky_castle', 'active', 'sewer_locked_door_stage', 0, '{"visited_location_ids":[],"talked_npc_ids":[],"skirmish_completed":false,"rested_to_zero":false}', datetime('now'), datetime('now'))`
      ).run(adminUser.id);
    }

    // Sync world NPC placements resulting from Act 2 completion
    db.prepare(
      `INSERT INTO idle_rpg_npc_placements (
         user_id, npc_id, location_id, zone_id, greeting_override, source, source_quest_id, updated_at
       ) VALUES (?, 'valmont', 'oakshield_sewers', 'sewer_valmont_chamber', ?, 'quest', 'newyear_gnomes_04_grove_burrow', datetime('now'))
       ON CONFLICT(user_id, npc_id) DO UPDATE SET
         location_id = excluded.location_id,
         zone_id = excluded.zone_id,
         greeting_override = excluded.greeting_override,
         source = excluded.source,
         source_quest_id = excluded.source_quest_id,
         updated_at = datetime('now')`
    ).run(
      adminUser.id,
      'Неужели вы действительно притащились в эту сырость ради чужих кальсон? Восхитительное упрямство — и совершенно напрасное!'
    );

    db.prepare(
      `INSERT INTO idle_rpg_npc_placements (
         user_id, npc_id, location_id, zone_id, greeting_override, source, source_quest_id, updated_at
       ) VALUES (?, 'gnome_scout_captive', 'oakshield_citadel', 'garrison', ?, 'quest', 'newyear_gnomes_04_grove_burrow', datetime('now'))
       ON CONFLICT(user_id, npc_id) DO UPDATE SET
         location_id = excluded.location_id,
         zone_id = excluded.zone_id,
         greeting_override = excluded.greeting_override,
         source = excluded.source,
         source_quest_id = excluded.source_quest_id,
         updated_at = datetime('now')`
    ).run(
      adminUser.id,
      'Я честно сдался и всё рассказал! Передайте коту с тесаком, чтобы не смотрел на меня так пристально!'
    );

    // Ensure Detective Iris and Manya are in admin's party
    const currentCompanions = db
      .prepare(
        `SELECT npc_id, slot_index FROM idle_rpg_companions WHERE user_id = ? ORDER BY slot_index ASC`
      )
      .all(adminUser.id) as Array<{ npc_id: string; slot_index: number }>;

    const usedSlots = new Set<number>(currentCompanions.map((c) => c.slot_index));
    const existingNpcIds = new Set<string>(currentCompanions.map((c) => c.npc_id));

    const partyAdditions: ReadonlyArray<{ npcId: string; hp: number }> = [
      { npcId: 'detective_iris', hp: 260 },
      { npcId: 'manya', hp: 300 },
    ];

    for (const comp of partyAdditions) {
      if (existingNpcIds.has(comp.npcId)) continue;
      let freeSlot = 0;
      while (usedSlots.has(freeSlot)) {
        freeSlot += 1;
      }
      db.prepare(
        `INSERT INTO idle_rpg_companions (user_id, npc_id, slot_index, hp, recruited_at, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`
      ).run(adminUser.id, comp.npcId, freeSlot, comp.hp);
      usedSlots.add(freeSlot);
      existingNpcIds.add(comp.npcId);
    }

    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ('idle_rpg_admin_ny_acts12_lv12_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  });

  tx.immediate();
}

/**
 * Ensures that no hero remains stranded inside `player_castle` or `oakshield_upper_district`
 * if they have not completed the New Year finale quest (`newyear_gnomes_07_observatory_finale`).
 */
export function ensureLockedCastleAndUpperDistrictRelocated(db: AppDatabase): void {
  const alreadyApplied = db
    .prepare("SELECT value FROM site_settings WHERE key = 'idle_rpg_castle_upper_lock_v1'")
    .get() as { value: string } | undefined;
  if (alreadyApplied) {
    return;
  }

  const tx = db.transaction(() => {
    db.exec(`
      UPDATE idle_rpg_heroes
      SET location_id = 'oakshield_citadel',
          castle_visited = 0,
          updated_at = datetime('now')
      WHERE user_id NOT IN (
        SELECT user_id FROM idle_rpg_quests
        WHERE quest_id = 'newyear_gnomes_07_observatory_finale' AND status = 'completed'
      )
      AND castle_unlocked = 0
      AND (location_id IN ('player_castle', 'oakshield_upper_district') OR castle_visited != 0);
    `);

    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ('idle_rpg_castle_upper_lock_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  });

  tx.immediate();
}

/**
 * One-time idempotent migration unlocking direct access to `player_castle`
 * for the `admin` hero without altering active/completed quests, stats, gold, or location.
 */
export function ensureAdminCastleUnlocked(db: AppDatabase): void {
  const alreadyApplied = db
    .prepare("SELECT value FROM site_settings WHERE key = 'idle_rpg_admin_castle_unlocked_v1'")
    .get() as { value: string } | undefined;
  if (alreadyApplied) {
    return;
  }

  const tx = db.transaction(() => {
    const adminUser = db
      .prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1")
      .get() as { id: number } | undefined;

    if (!adminUser) {
      return;
    }

    const updateRes = db
      .prepare(
        `UPDATE idle_rpg_heroes
         SET castle_unlocked = 1,
             updated_at = datetime('now')
         WHERE user_id = ?`
      )
      .run(adminUser.id);

    if (updateRes.changes > 0) {
      db.prepare(
        `INSERT INTO site_settings (key, value, updated_at)
         VALUES ('idle_rpg_admin_castle_unlocked_v1', '1', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
      ).run();
    }
  });

  tx.immediate();
}

const TESTLOH_COMPLETED_QUESTS: ReadonlyArray<{
  questId: string;
  stageId: string;
}> = [
  { questId: 'talisman_01_rooster_find', stageId: 'rooster_alley' },
  { questId: 'talisman_02_rooster_deliver', stageId: 'rooster_vault' },
  { questId: 'talisman_03_ox_find', stageId: 'ox_ring' },
  { questId: 'talisman_04_ox_deliver', stageId: 'ox_deliver' },
  { questId: 'talisman_05_snake_find', stageId: 'snake_market' },
  { questId: 'talisman_06_snake_deliver', stageId: 'snake_deliver' },
  { questId: 'talisman_07_rabbit_find', stageId: 'rabbit_chase' },
  { questId: 'talisman_08_rabbit_deliver', stageId: 'rabbit_deliver' },
  { questId: 'talisman_09_sheep_find', stageId: 'sheep_tavern' },
  { questId: 'talisman_10_sheep_deliver', stageId: 'sheep_deliver' },
  { questId: 'talisman_11_dragon_find', stageId: 'dragon_caravan' },
  { questId: 'talisman_12_dragon_deliver', stageId: 'dragon_deliver' },
  { questId: 'talisman_13_rat_find', stageId: 'rat_toy' },
  { questId: 'talisman_14_rat_deliver', stageId: 'rat_deliver' },
  { questId: 'talisman_15_pig_find', stageId: 'pig_clocktower' },
  { questId: 'talisman_16_pig_deliver', stageId: 'pig_deliver' },
  { questId: 'talisman_17_horse_find', stageId: 'horse_shrine' },
  { questId: 'talisman_18_horse_deliver', stageId: 'horse_deliver' },
  { questId: 'talisman_19_monkey_find', stageId: 'monkey_chaos' },
  { questId: 'talisman_20_monkey_deliver', stageId: 'monkey_deliver' },
  { questId: 'talisman_21_dog_find', stageId: 'dog_windmill' },
  { questId: 'talisman_22_dog_deliver', stageId: 'dog_deliver' },
  { questId: 'talisman_23_tiger_find', stageId: 'tiger_split' },
  { questId: 'talisman_24_tiger_deliver', stageId: 'tiger_deliver' },
  { questId: 'talisman_25_dragon_finale', stageId: 'finale_clash' },
  { questId: 'aman_erudition_quiz', stageId: 'quiz_q3_0' },
  { questId: 'aman_skirmish_tutorial', stageId: 'backyard_skirmish_debrief' },
  { questId: 'newyear_gnomes_01_silk_case', stageId: 'report_to_aman_and_iris' },
  { questId: 'newyear_gnomes_02_zark_ambush', stageId: 'zark_legend_and_manya' },
];

/**
 * One-time idempotent migration initializing the `testloh` hero as created (Lv 8),
 * marking all 25 Seal quests, Aman's erudition quiz, the skirmish tutorial, and
 * New Year Chapters 1 & 2 as completed, activating Chapter 3, recruiting Detective Iris
 * and Manya into the party, and sealing all 12 talismans in the Vault.
 */
export function ensureTestlohHeroAndNewYearCh12(db: AppDatabase): void {
  if (process.env.ENABLE_DEV_TESTLOH_SEED !== '1') {
    return;
  }
  const alreadyApplied = db
    .prepare("SELECT value FROM site_settings WHERE key = 'idle_rpg_testloh_ny_ch12_v1'")
    .get() as { value: string } | undefined;
  if (alreadyApplied) {
    return;
  }

  const user = db
    .prepare("SELECT id FROM users WHERE LOWER(username) = 'testloh' LIMIT 1")
    .get() as { id: number } | undefined;
  if (!user) {
    return;
  }

  const tx = db.transaction(() => {
    const allTalismansJson = JSON.stringify([
      'rooster',
      'ox',
      'snake',
      'rabbit',
      'sheep',
      'dragon',
      'rat',
      'pig',
      'horse',
      'monkey',
      'dog',
      'tiger',
    ]);

    db.prepare(
      `INSERT OR IGNORE INTO idle_rpg_heroes (
         user_id, character_name, gender, backstory_id, character_created,
         level, xp, hp, gold, location_id, castle_visited
       ) VALUES (?, 'testloh', 'male', 'warrior_citadel_oath', 1, 8, 294, 218, 3335, 'oakshield_citadel', 0)`
    ).run(user.id);

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET character_name = CASE WHEN TRIM(character_name) = '' THEN 'testloh' ELSE character_name END,
           character_created = 1,
           level = MAX(level, 8),
           xp = CASE WHEN level < 8 THEN 294 ELSE xp END,
           hp = MAX(hp, 218),
           gold = MAX(gold, 3335),
           location_id = 'oakshield_citadel',
           castle_visited = 0,
           held_talismans_json = '[]',
           vaulted_talismans_json = ?,
           fatigue = 0,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(allTalismansJson, user.id);

    const selectQuestStmt = db.prepare(
      `SELECT status FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ? LIMIT 1`
    );
    const upsertCompletedQuestStmt = db.prepare(
      `INSERT INTO idle_rpg_quests (
         user_id, quest_id, status, stage_id, kills_done, completed_date, accepted_at, updated_at, progress_json
       ) VALUES (?, ?, 'completed', ?, 0, date('now'), datetime('now'), datetime('now'), '{"visited_location_ids":[],"talked_npc_ids":[],"skirmish_completed":true,"rested_to_zero":true}')
       ON CONFLICT(user_id, quest_id) DO UPDATE SET
         status = 'completed',
         stage_id = excluded.stage_id,
         completed_date = COALESCE(completed_date, date('now')),
         updated_at = datetime('now')`
    );

    let newlyCompletedCount = 0;
    for (const q of TESTLOH_COMPLETED_QUESTS) {
      const existing = selectQuestStmt.get(user.id, q.questId) as { status: string } | undefined;
      if (existing?.status !== 'completed') {
        upsertCompletedQuestStmt.run(user.id, q.questId, q.stageId);
        newlyCompletedCount += 1;
      }
    }

    if (newlyCompletedCount > 0) {
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET quests_completed_count = quests_completed_count + ?,
             updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(newlyCompletedCount, user.id);
    }

    // Activate Chapter 3 (auto-accepted upon completing Chapter 2)
    const ch3Existing = selectQuestStmt.get(
      user.id,
      'newyear_gnomes_03_stage_two_secret'
    ) as { status: string } | undefined;
    if (!ch3Existing) {
      db.prepare(
        `INSERT INTO idle_rpg_quests (
           user_id, quest_id, status, stage_id, kills_done, progress_json, accepted_at, updated_at
         ) VALUES (?, 'newyear_gnomes_03_stage_two_secret', 'active', 'manya_stage_two_reveal', 0, '{"visited_location_ids":[],"talked_npc_ids":[],"skirmish_completed":false,"rested_to_zero":false}', datetime('now'), datetime('now'))`
      ).run(user.id);
    }

    // Set Iris & Manya home/placement to Oakshield tavern (Chapter 2 completion state)
    const tavernMoves: ReadonlyArray<{ npcId: string; greeting: string }> = [
      {
        npcId: 'detective_iris',
        greeting:
          'Первая часть дела закрыта блестяще! Заглядывай в таверну, когда позовёшь в новый поход — я всегда готова идти по следу трусокрадов.',
      },
      {
        npcId: 'manya',
        greeting:
          'Мяу. Эль у Амана тёплый, а мой тесак наточен. Понадобится берсерк в отряд — просто позови.',
      },
    ];
    for (const move of tavernMoves) {
      db.prepare(
        `INSERT INTO idle_rpg_npc_homes (
           user_id, npc_id, home_location_id, home_zone_id, greeting_override, source_quest_id, updated_at
         ) VALUES (?, ?, 'oakshield_citadel', 'tavern', ?, 'newyear_gnomes_02_zark_ambush', datetime('now'))
         ON CONFLICT(user_id, npc_id) DO UPDATE SET
           home_location_id = excluded.home_location_id,
           home_zone_id = excluded.home_zone_id,
           greeting_override = excluded.greeting_override,
           source_quest_id = excluded.source_quest_id,
           updated_at = datetime('now')`
      ).run(user.id, move.npcId, move.greeting);

      db.prepare(
        `INSERT INTO idle_rpg_npc_placements (
           user_id, npc_id, location_id, zone_id, greeting_override, source, source_quest_id, updated_at
         ) VALUES (?, ?, 'oakshield_citadel', 'tavern', ?, 'quest', 'newyear_gnomes_02_zark_ambush', datetime('now'))
         ON CONFLICT(user_id, npc_id) DO UPDATE SET
           location_id = excluded.location_id,
           zone_id = excluded.zone_id,
           greeting_override = excluded.greeting_override,
           source = excluded.source,
           source_quest_id = excluded.source_quest_id,
           updated_at = datetime('now')`
      ).run(user.id, move.npcId, move.greeting);
    }

    // Recruit Detective Iris & Manya into testloh's party
    const currentCompanions = db
      .prepare(
        `SELECT npc_id, slot_index FROM idle_rpg_companions WHERE user_id = ? ORDER BY slot_index ASC`
      )
      .all(user.id) as Array<{ npc_id: string; slot_index: number }>;
    const usedSlots = new Set<number>(currentCompanions.map((c) => c.slot_index));
    const existingNpcIds = new Set<string>(currentCompanions.map((c) => c.npc_id));

    const partyAdditions: ReadonlyArray<{ npcId: string; hp: number }> = [
      { npcId: 'detective_iris', hp: 185 },
      { npcId: 'manya', hp: 205 },
    ];
    for (const comp of partyAdditions) {
      if (existingNpcIds.has(comp.npcId)) continue;
      let freeSlot = 0;
      while (usedSlots.has(freeSlot)) {
        freeSlot += 1;
      }
      db.prepare(
        `INSERT INTO idle_rpg_companions (user_id, npc_id, slot_index, hp, recruited_at, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`
      ).run(user.id, comp.npcId, freeSlot, comp.hp);
      usedSlots.add(freeSlot);
      existingNpcIds.add(comp.npcId);
    }

    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ('idle_rpg_testloh_ny_ch12_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  });

  tx.immediate();
}

