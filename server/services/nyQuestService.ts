import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import type {
  MascotPresetId,
  NyQuestAdminOverviewDTO,
  NyQuestAdminUserProgressDTO,
  NyQuestClaimResponseDTO,
  NyQuestClueCatalogEntry,
  NyQuestClueDTO,
  NyQuestConfigDTO,
  NyQuestSolveResponseDTO,
  NyQuestSpawnResponseDTO,
  NyQuestStateDTO,
  UserDTO,
  UserRole,
} from '../../src/types/index.ts';
import {
  DEFAULT_MASCOT_HOME_PRESET,
  MASCOT_PRESETS,
  NY_MISSING_SNEZHOK_PRESET,
  NY_QUEST_BADGE_META,
  NY_QUEST_CLUE_CATALOG,
  NY_QUEST_CORRECT_HYPOTHESIS_ID,
  NY_QUEST_DEFAULT_DAILY_CLUE_LIMIT,
  NY_QUEST_DEFAULT_REQUIRED_CLUES,
  NY_QUEST_DEFAULT_REWARD_COINS,
  NY_QUEST_HYPOTHESES,
  NY_QUEST_MAX_DAILY_CLUE_LIMIT,
  NY_QUEST_MAX_REQUIRED_CLUES,
  NY_QUEST_MIN_DAILY_CLUE_LIMIT,
  NY_QUEST_MIN_REQUIRED_CLUES,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';

const SETTING_ACTIVE_PRESET = 'ny_quest_active_preset';
const SETTING_HOME_PRESET = 'ny_quest_home_preset';
const SETTING_REQUIRED_CLUES = 'ny_quest_required_clues';
const SETTING_DAILY_CLUE_LIMIT = 'ny_quest_daily_clue_limit';
const SETTING_REWARD_COINS = 'ny_quest_reward_coins';
const SETTING_CYCLE_VERSION = 'ny_quest_cycle_version';

const CLUE_SPAWN_TOKEN_TTL_MS = 5 * 60 * 1000;
const CLUE_CLAIM_COOLDOWN_MS = 10 * 1000;
const MAX_REWARD_COINS = 5000;

const CLUE_CATALOG_BY_KEY = new Map<string, NyQuestClueCatalogEntry>(
  NY_QUEST_CLUE_CATALOG.map((entry) => [entry.key, entry])
);

const VALID_PRESETS = new Set<MascotPresetId>([
  DEFAULT_MASCOT_HOME_PRESET,
  NY_MISSING_SNEZHOK_PRESET,
]);

function isValidPresetId(value: unknown): value is MascotPresetId {
  return typeof value === 'string' && VALID_PRESETS.has(value as MascotPresetId);
}

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function toSqliteUtcTimestamp(nowMs: number): string {
  return new Date(nowMs).toISOString().replace('T', ' ').slice(0, 19);
}

function toUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function countCluesFoundOnUtcDay(
  db: AppDatabase,
  userId: number,
  cycleVersion: number,
  utcDayKey: string
): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM ny_quest_clues
       WHERE user_id = ? AND cycle_version = ? AND substr(found_at, 1, 10) = ?`
    )
    .get(userId, cycleVersion, utcDayKey) as { cnt: number } | undefined;
  return row?.cnt ?? 0;
}

function getSettingRow(
  db: AppDatabase,
  key: string
): { value: string; updated_at: string | null; updated_by_username: string | null } | undefined {
  return db
    .prepare(
      `SELECT value, updated_at, updated_by_username
       FROM site_settings
       WHERE key = ?`
    )
    .get(key) as
    | { value: string; updated_at: string | null; updated_by_username: string | null }
    | undefined;
}

function upsertSetting(
  db: AppDatabase,
  key: string,
  value: string,
  adminUser: Pick<UserDTO, 'id' | 'username'>
): void {
  db.prepare(
    `INSERT INTO site_settings (key, value, updated_by_user_id, updated_by_username, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(key, value, adminUser.id, adminUser.username);
}

export function getNyQuestConfig(db: AppDatabase): NyQuestConfigDTO {
  const activeRow = getSettingRow(db, SETTING_ACTIVE_PRESET);
  const homeRow = getSettingRow(db, SETTING_HOME_PRESET);
  const reqRow = getSettingRow(db, SETTING_REQUIRED_CLUES);
  const dailyLimitRow = getSettingRow(db, SETTING_DAILY_CLUE_LIMIT);
  const rewardRow = getSettingRow(db, SETTING_REWARD_COINS);
  const cycleRow = getSettingRow(db, SETTING_CYCLE_VERSION);

  const active_preset: MascotPresetId = isValidPresetId(activeRow?.value)
    ? activeRow.value
    : NY_MISSING_SNEZHOK_PRESET;

  const home_preset: MascotPresetId =
    isValidPresetId(homeRow?.value) && homeRow.value !== NY_MISSING_SNEZHOK_PRESET
      ? homeRow.value
      : DEFAULT_MASCOT_HOME_PRESET;

  const parsedRequired = Number(reqRow?.value);
  const required_clues =
    Number.isInteger(parsedRequired) &&
    parsedRequired >= NY_QUEST_MIN_REQUIRED_CLUES &&
    parsedRequired <= NY_QUEST_MAX_REQUIRED_CLUES
      ? parsedRequired
      : NY_QUEST_DEFAULT_REQUIRED_CLUES;

  const parsedDailyLimit = Number(dailyLimitRow?.value);
  const daily_clue_limit =
    Number.isInteger(parsedDailyLimit) &&
    parsedDailyLimit >= NY_QUEST_MIN_DAILY_CLUE_LIMIT &&
    parsedDailyLimit <= NY_QUEST_MAX_DAILY_CLUE_LIMIT
      ? parsedDailyLimit
      : NY_QUEST_DEFAULT_DAILY_CLUE_LIMIT;

  const parsedReward = Number(rewardRow?.value);
  const reward_coins =
    Number.isInteger(parsedReward) && parsedReward >= 0 && parsedReward <= MAX_REWARD_COINS
      ? parsedReward
      : NY_QUEST_DEFAULT_REWARD_COINS;

  const parsedCycle = Number(cycleRow?.value);
  const cycle_version =
    Number.isInteger(parsedCycle) && parsedCycle >= 1 ? parsedCycle : 1;

  const rowsWithTime = [activeRow, homeRow, reqRow, dailyLimitRow, rewardRow, cycleRow].filter(
    (row): row is { value: string; updated_at: string | null; updated_by_username: string | null } =>
      Boolean(row?.updated_at)
  );
  rowsWithTime.sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''));
  const latest = rowsWithTime[0];

  return {
    active_preset,
    home_preset,
    required_clues,
    daily_clue_limit,
    reward_coins,
    cycle_version,
    updated_at: latest?.updated_at ?? null,
    updated_by_username: latest?.updated_by_username ?? null,
  };
}

interface ClueDbRow {
  id: number;
  clue_key: string;
  source_type: 'page' | 'modal' | 'eldoria';
  surface_id: string;
  surface_label: string;
  found_at: string;
}

function mapClueRowToDto(row: ClueDbRow): NyQuestClueDTO {
  const meta = CLUE_CATALOG_BY_KEY.get(row.clue_key) ?? NY_QUEST_CLUE_CATALOG[0];
  return {
    id: row.id,
    clue_key: row.clue_key,
    title: meta.title,
    description: meta.description,
    hint_text: meta.hintText,
    icon_key: meta.iconKey,
    category: meta.category,
    source_type: row.source_type,
    surface_id: row.surface_id,
    surface_label: row.surface_label,
    found_at: row.found_at,
  };
}

interface UserQuestStateRow {
  user_id: number;
  cycle_version: number;
  completed_at: string | null;
  coins_awarded: number;
  badge_awarded_at: string | null;
}

export function getNyQuestStateForUser(
  db: AppDatabase,
  userId: number,
  nowMs: number = Date.now()
): NyQuestStateDTO {
  const config = getNyQuestConfig(db);
  const userState = db
    .prepare(
      `SELECT user_id, cycle_version, completed_at, coins_awarded, badge_awarded_at
       FROM ny_quest_user_state
       WHERE user_id = ?`
    )
    .get(userId) as UserQuestStateRow | undefined;

  const completedInCurrentCycle = Boolean(
    userState &&
      userState.cycle_version === config.cycle_version &&
      userState.completed_at !== null
  );

  const clueRows = db
    .prepare(
      `SELECT id, clue_key, source_type, surface_id, surface_label, found_at
       FROM ny_quest_clues
       WHERE user_id = ? AND cycle_version = ?
       ORDER BY found_at ASC, id ASC`
    )
    .all(userId, config.cycle_version) as ClueDbRow[];

  const clues = clueRows.map(mapClueRowToDto);
  const collected_count = clues.length;
  const remaining_clues = Math.max(0, config.required_clues - collected_count);
  const todayUtcKey = toUtcDayKey(nowMs);
  const found_today_count = clues.filter((c) => c.found_at.slice(0, 10) === todayUtcKey).length;
  const daily_clue_limit = config.daily_clue_limit;
  const daily_limit_reached = daily_clue_limit > 0 && found_today_count >= daily_clue_limit;

  const quest_active_for_user =
    config.active_preset === NY_MISSING_SNEZHOK_PRESET && !completedInCurrentCycle;

  const effective_preset: MascotPresetId = quest_active_for_user
    ? NY_MISSING_SNEZHOK_PRESET
    : config.home_preset;

  const snezhok_missing = effective_preset === NY_MISSING_SNEZHOK_PRESET;
  const ugolyok_crying = effective_preset === NY_MISSING_SNEZHOK_PRESET;

  const can_access_rescue_page =
    completedInCurrentCycle ||
    (config.active_preset === NY_MISSING_SNEZHOK_PRESET &&
      collected_count >= config.required_clues);

  return {
    config,
    effective_preset,
    quest_active_for_user,
    snezhok_missing,
    ugolyok_crying,
    collected_count,
    required_clues: config.required_clues,
    remaining_clues,
    found_today_count,
    daily_clue_limit,
    daily_limit_reached,
    can_access_rescue_page,
    completed: completedInCurrentCycle,
    completed_at: completedInCurrentCycle ? (userState?.completed_at ?? null) : null,
    coins_awarded: completedInCurrentCycle ? (userState?.coins_awarded ?? 0) : 0,
    has_badge: Boolean(userState?.badge_awarded_at),
    badge_awarded_at: userState?.badge_awarded_at ?? null,
    clues,
  };
}

function pickNextUnfoundClue(
  collectedKeys: Set<string>,
  preferredCategory: 'site' | 'modal' | 'eldoria',
  randomFn: () => number
): NyQuestClueCatalogEntry | null {
  const unfoundAll = NY_QUEST_CLUE_CATALOG.filter((c) => !collectedKeys.has(c.key));
  if (unfoundAll.length === 0) return null;

  const preferred = unfoundAll.filter((c) => c.category === preferredCategory);
  const pool = preferred.length > 0 ? preferred : unfoundAll;
  const index = Math.min(pool.length - 1, Math.floor(randomFn() * pool.length));
  return pool[index];
}

export interface RequestClueSpawnOptions {
  nowMs?: number;
  randomFn?: () => number;
  cooldownMs?: number;
}

export function requestNyQuestClueSpawn(
  db: AppDatabase,
  userId: number,
  input: {
    surface_id?: unknown;
    surface_label?: unknown;
    source_type?: unknown;
  },
  options: RequestClueSpawnOptions = {}
): NyQuestSpawnResponseDTO {
  const nowMs = options.nowMs ?? Date.now();
  const randomFn = options.randomFn ?? Math.random;
  const cooldownMs = options.cooldownMs ?? CLUE_CLAIM_COOLDOWN_MS;

  const state = getNyQuestStateForUser(db, userId, nowMs);
  if (state.config.active_preset !== NY_MISSING_SNEZHOK_PRESET) {
    return { spawned: false, reason: 'inactive', clue_spawn: null };
  }
  if (state.completed) {
    return { spawned: false, reason: 'completed', clue_spawn: null };
  }
  if (state.collected_count >= state.required_clues) {
    return { spawned: false, reason: 'enough_clues', clue_spawn: null };
  }
  if (state.daily_limit_reached) {
    return { spawned: false, reason: 'daily_limit', clue_spawn: null };
  }

  const source_type: 'page' | 'modal' = input.source_type === 'modal' ? 'modal' : 'page';
  const surface_id = sanitizeText(input.surface_id, 80, 'page:catalog');
  const surface_label = sanitizeText(input.surface_label, 120, 'Страница сайта');

  // If the user already has an active unexpired spawn token on this exact surface, return it
  const existingOnSurface = db
    .prepare(
      `SELECT token, clue_key, surface_id, surface_label, source_type, expires_at_ms
       FROM ny_quest_spawn_tokens
       WHERE user_id = ?
         AND cycle_version = ?
         AND surface_id = ?
         AND claimed_at IS NULL
         AND expires_at_ms > ?
       ORDER BY created_at_ms DESC
       LIMIT 1`
    )
    .get(userId, state.config.cycle_version, surface_id, nowMs) as
    | {
        token: string;
        clue_key: string;
        surface_id: string;
        surface_label: string;
        source_type: 'page' | 'modal';
        expires_at_ms: number;
      }
    | undefined;

  const collectedKeys = new Set(state.clues.map((c) => c.clue_key));
  if (existingOnSurface && !collectedKeys.has(existingOnSurface.clue_key)) {
    const meta = CLUE_CATALOG_BY_KEY.get(existingOnSurface.clue_key) ?? NY_QUEST_CLUE_CATALOG[0];
    return {
      spawned: true,
      clue_spawn: {
        token: existingOnSurface.token,
        clue_key: existingOnSurface.clue_key,
        icon_key: meta.iconKey,
        label: meta.title,
        surface_id: existingOnSurface.surface_id,
        surface_label: existingOnSurface.surface_label,
        source_type: existingOnSurface.source_type,
        expires_at_ms: existingOnSurface.expires_at_ms,
      },
    };
  }

  // Anti-spam cooldown based on most recently claimed spawn token
  if (cooldownMs > 0) {
    const lastClaimRow = db
      .prepare(
        `SELECT MAX(created_at_ms) AS last_claimed_token_ms
         FROM ny_quest_spawn_tokens
         WHERE user_id = ? AND cycle_version = ? AND claimed_at IS NOT NULL`
      )
      .get(userId, state.config.cycle_version) as
      | { last_claimed_token_ms: number | null }
      | undefined;

    const lastClaimTsRow = db
      .prepare(
        `SELECT CAST(strftime('%s', found_at) AS INTEGER) * 1000 AS last_found_ms
         FROM ny_quest_clues
         WHERE user_id = ? AND cycle_version = ? AND source_type IN ('page', 'modal')
         ORDER BY id DESC
         LIMIT 1`
      )
      .get(userId, state.config.cycle_version) as { last_found_ms: number | null } | undefined;

    const latestMs = Math.max(
      lastClaimRow?.last_claimed_token_ms ?? 0,
      lastClaimTsRow?.last_found_ms ?? 0
    );
    if (latestMs > 0 && nowMs - latestMs < cooldownMs) {
      return {
        spawned: false,
        reason: 'cooldown',
        cooldown_remaining_ms: Math.max(0, cooldownMs - (nowMs - latestMs)),
        clue_spawn: null,
      };
    }
  }

  // Randomized spawn chance (higher inside modals & for first clue)
  const spawnProbability =
    state.collected_count === 0
      ? source_type === 'modal'
        ? 0.95
        : 0.82
      : source_type === 'modal'
        ? 0.8
        : 0.56;

  if (randomFn() > spawnProbability) {
    return { spawned: false, reason: 'no_roll', clue_spawn: null };
  }

  const picked = pickNextUnfoundClue(
    collectedKeys,
    source_type === 'modal' ? 'modal' : 'site',
    randomFn
  );
  if (!picked) {
    return { spawned: false, reason: 'pool_exhausted', clue_spawn: null };
  }

  const token = crypto.randomBytes(18).toString('base64url');
  const expiresAtMs = nowMs + CLUE_SPAWN_TOKEN_TTL_MS;

  // Prune expired unclaimed tokens for this user to keep table tidy
  db.prepare(
    `DELETE FROM ny_quest_spawn_tokens
     WHERE user_id = ? AND claimed_at IS NULL AND expires_at_ms <= ?`
  ).run(userId, nowMs);

  db.prepare(
    `INSERT INTO ny_quest_spawn_tokens (
       token, user_id, cycle_version, clue_key, source_type, surface_id, surface_label, created_at_ms, expires_at_ms
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    token,
    userId,
    state.config.cycle_version,
    picked.key,
    source_type,
    surface_id,
    surface_label,
    nowMs,
    expiresAtMs
  );

  return {
    spawned: true,
    clue_spawn: {
      token,
      clue_key: picked.key,
      icon_key: picked.iconKey,
      label: picked.title,
      surface_id,
      surface_label,
      source_type,
      expires_at_ms: expiresAtMs,
    },
  };
}

export function claimNyQuestClueSpawn(
  db: AppDatabase,
  userId: number,
  rawToken: unknown,
  nowMs: number = Date.now()
): NyQuestClaimResponseDTO {
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token || token.length > 128) {
    throw new AppError(400, 'Некорректный токен улики.');
  }

  const tx = db.transaction(() => {
    const config = getNyQuestConfig(db);
    if (config.active_preset !== NY_MISSING_SNEZHOK_PRESET) {
      throw new AppError(409, 'Новогодний квест сейчас не активен.');
    }

    const userState = db
      .prepare(
        `SELECT cycle_version, completed_at
         FROM ny_quest_user_state
         WHERE user_id = ?`
      )
      .get(userId) as { cycle_version: number; completed_at: string | null } | undefined;

    if (userState && userState.cycle_version === config.cycle_version && userState.completed_at) {
      throw new AppError(409, 'Вы уже раскрыли дело о пропаже Снежка!');
    }

    const tokenRow = db
      .prepare(
        `SELECT token, user_id, cycle_version, clue_key, source_type, surface_id, surface_label, expires_at_ms, claimed_at
         FROM ny_quest_spawn_tokens
         WHERE token = ?`
      )
      .get(token) as
      | {
          token: string;
          user_id: number;
          cycle_version: number;
          clue_key: string;
          source_type: 'page' | 'modal';
          surface_id: string;
          surface_label: string;
          expires_at_ms: number;
          claimed_at: string | null;
        }
      | undefined;

    if (!tokenRow || tokenRow.user_id !== userId || tokenRow.cycle_version !== config.cycle_version) {
      throw new AppError(404, 'Улика уже исчезла или принадлежит другому исследователю.');
    }
    if (tokenRow.claimed_at) {
      throw new AppError(409, 'Эта улика уже собрана.');
    }
    if (tokenRow.expires_at_ms < nowMs) {
      throw new AppError(410, 'Снежная метель успела замести эту улику — поищите другую.');
    }

    const currentClues = db
      .prepare(
        `SELECT clue_key FROM ny_quest_clues WHERE user_id = ? AND cycle_version = ?`
      )
      .all(userId, config.cycle_version) as Array<{ clue_key: string }>;

    if (currentClues.length >= config.required_clues) {
      throw new AppError(409, 'Все необходимые улики уже собраны! Откройте страницу спасения Снежка.');
    }

    if (config.daily_clue_limit > 0) {
      const foundToday = countCluesFoundOnUtcDay(
        db,
        userId,
        config.cycle_version,
        toUtcDayKey(nowMs)
      );
      if (foundToday >= config.daily_clue_limit) {
        throw new AppError(
          429,
          `На сегодня лимит улик исчерпан (${config.daily_clue_limit} в день). Продолжите поиски завтра!`
        );
      }
    }

    const collectedKeys = new Set(currentClues.map((c) => c.clue_key));
    let clueKeyToInsert = tokenRow.clue_key;
    if (collectedKeys.has(clueKeyToInsert)) {
      const replacement = pickNextUnfoundClue(
        collectedKeys,
        tokenRow.source_type === 'modal' ? 'modal' : 'site',
        Math.random
      );
      if (!replacement) {
        throw new AppError(409, 'Все доступные улики уже собраны.');
      }
      clueKeyToInsert = replacement.key;
    }

    const nowSqliteUtc = toSqliteUtcTimestamp(nowMs);

    db.prepare(
      `UPDATE ny_quest_spawn_tokens
       SET claimed_at = ?
       WHERE token = ?`
    ).run(nowSqliteUtc, token);

    const insertRes = db
      .prepare(
        `INSERT INTO ny_quest_clues (
           user_id, cycle_version, clue_key, source_type, surface_id, surface_label, found_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        config.cycle_version,
        clueKeyToInsert,
        tokenRow.source_type,
        tokenRow.surface_id,
        tokenRow.surface_label,
        nowSqliteUtc
      );

    const insertedRow = db
      .prepare(
        `SELECT id, clue_key, source_type, surface_id, surface_label, found_at
         FROM ny_quest_clues
         WHERE id = ?`
      )
      .get(Number(insertRes.lastInsertRowid)) as ClueDbRow;

    const updatedState = getNyQuestStateForUser(db, userId, nowMs);

    return {
      claimed: true,
      clue: mapClueRowToDto(insertedRow),
      state: updatedState,
    };
  });

  return tx.immediate();
}

/**
 * Safely awards an Eldoria big-win clue inside an existing SQLite transaction
 * (called from castle Blackjack, Runic Slots, and Dice Poker handlers).
 */
export function awardEldoriaBigWinClueInTx(
  db: AppDatabase,
  userId: number,
  surfaceId: string,
  surfaceLabel: string,
  randomFn: () => number = Math.random,
  nowMs: number = Date.now()
): NyQuestClueDTO | null {
  const config = getNyQuestConfig(db);
  if (config.active_preset !== NY_MISSING_SNEZHOK_PRESET) {
    return null;
  }

  const userState = db
    .prepare(
      `SELECT cycle_version, completed_at
       FROM ny_quest_user_state
       WHERE user_id = ?`
    )
    .get(userId) as { cycle_version: number; completed_at: string | null } | undefined;

  if (userState && userState.cycle_version === config.cycle_version && userState.completed_at) {
    return null;
  }

  const existing = db
    .prepare(
      `SELECT clue_key FROM ny_quest_clues WHERE user_id = ? AND cycle_version = ?`
    )
    .all(userId, config.cycle_version) as Array<{ clue_key: string }>;

  if (existing.length >= config.required_clues) {
    return null;
  }

  if (config.daily_clue_limit > 0) {
    const foundToday = countCluesFoundOnUtcDay(
      db,
      userId,
      config.cycle_version,
      toUtcDayKey(nowMs)
    );
    if (foundToday >= config.daily_clue_limit) {
      return null;
    }
  }

  const collectedKeys = new Set(existing.map((c) => c.clue_key));
  const picked = pickNextUnfoundClue(collectedKeys, 'eldoria', randomFn);
  if (!picked) {
    return null;
  }

  const safeSurfaceId = sanitizeText(surfaceId, 80, 'eldoria:castle_game');
  const safeSurfaceLabel = sanitizeText(surfaceLabel, 120, 'Игры Уголька в Элдории');
  const nowSqliteUtc = toSqliteUtcTimestamp(nowMs);

  const insertRes = db
    .prepare(
      `INSERT INTO ny_quest_clues (
         user_id, cycle_version, clue_key, source_type, surface_id, surface_label, found_at
       ) VALUES (?, ?, ?, 'eldoria', ?, ?, ?)`
    )
    .run(userId, config.cycle_version, picked.key, safeSurfaceId, safeSurfaceLabel, nowSqliteUtc);

  const insertedRow = db
    .prepare(
      `SELECT id, clue_key, source_type, surface_id, surface_label, found_at
       FROM ny_quest_clues
       WHERE id = ?`
    )
    .get(Number(insertRes.lastInsertRowid)) as ClueDbRow;

  return mapClueRowToDto(insertedRow);
}

export function solveNyQuest(
  db: AppDatabase,
  userId: number,
  rawHypothesisId: unknown
): NyQuestSolveResponseDTO {
  const hypothesisId = typeof rawHypothesisId === 'string' ? rawHypothesisId.trim() : '';
  const hypothesis = NY_QUEST_HYPOTHESES.find((h) => h.id === hypothesisId);
  if (!hypothesis) {
    throw new AppError(400, 'Выберите одну из версий расследования.');
  }

  const currentState = getNyQuestStateForUser(db, userId);
  if (currentState.completed) {
    return {
      solved: true,
      already_completed: true,
      coins_awarded: currentState.coins_awarded,
      badge_awarded: false,
      state: currentState,
    };
  }

  if (currentState.config.active_preset !== NY_MISSING_SNEZHOK_PRESET) {
    throw new AppError(409, 'Новогодний квест сейчас отключён администратором.');
  }

  if (currentState.collected_count < currentState.required_clues) {
    throw new AppError(
      400,
      `Соберите все необходимые улики (${currentState.collected_count}/${currentState.required_clues}), чтобы раскрыть дело.`
    );
  }

  if (hypothesis.id !== NY_QUEST_CORRECT_HYPOTHESIS_ID) {
    return {
      solved: false,
      hint: hypothesis.wrongHint,
      coins_awarded: 0,
      badge_awarded: false,
      state: currentState,
    };
  }

  const tx = db.transaction(() => {
    const config = getNyQuestConfig(db);
    const prevState = db
      .prepare(
        `SELECT cycle_version, completed_at, coins_awarded, badge_awarded_at
         FROM ny_quest_user_state
         WHERE user_id = ?`
      )
      .get(userId) as
      | {
          cycle_version: number;
          completed_at: string | null;
          coins_awarded: number;
          badge_awarded_at: string | null;
        }
      | undefined;

    if (prevState && prevState.cycle_version === config.cycle_version && prevState.completed_at) {
      const updatedState = getNyQuestStateForUser(db, userId);
      return {
        solved: true,
        already_completed: true,
        coins_awarded: prevState.coins_awarded,
        badge_awarded: false,
        state: updatedState,
      };
    }

    const clueCountRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM ny_quest_clues WHERE user_id = ? AND cycle_version = ?`
      )
      .get(userId, config.cycle_version) as { cnt: number };
    if (clueCountRow.cnt < config.required_clues) {
      throw new AppError(400, 'Недостаточно улик для завершения расследования.');
    }

    const rewardCoins = config.reward_coins;
    const isNewBadge = !prevState?.badge_awarded_at;

    db.prepare(
      `INSERT INTO ny_quest_user_state (
         user_id, cycle_version, completed_at, coins_awarded, badge_awarded_at, updated_at
       ) VALUES (?, ?, datetime('now'), ?, datetime('now'), datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         cycle_version = excluded.cycle_version,
         completed_at = datetime('now'),
         coins_awarded = excluded.coins_awarded,
         badge_awarded_at = COALESCE(ny_quest_user_state.badge_awarded_at, datetime('now')),
         updated_at = datetime('now')`
    ).run(userId, config.cycle_version, rewardCoins);

    let coinsBalance: number | undefined;
    if (rewardCoins > 0) {
      db.prepare(
        `UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?`
      ).run(rewardCoins, userId);
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason)
         VALUES (?, ?, 'ny_quest_reward')`
      ).run(userId, rewardCoins);
    }

    // Grant commemorative badge directly into the user's inventory (idempotent across cycles)
    const badgeItemExists = db
      .prepare('SELECT id FROM shop_items WHERE id = ?')
      .get(NY_QUEST_BADGE_META.id) as { id: string } | undefined;
    if (badgeItemExists) {
      db.prepare(
        `INSERT OR IGNORE INTO user_inventory (user_id, item_id, quantity)
         VALUES (?, ?, 1)`
      ).run(userId, NY_QUEST_BADGE_META.id);
      const existingAcq = db
        .prepare(
          `SELECT id FROM user_item_acquisitions WHERE user_id = ? AND item_id = ? LIMIT 1`
        )
        .get(userId, NY_QUEST_BADGE_META.id) as { id: number } | undefined;
      if (!existingAcq) {
        db.prepare(
          `INSERT INTO user_item_acquisitions (user_id, item_id, quantity, source)
           VALUES (?, ?, 1, 'legacy_sync')`
        ).run(userId, NY_QUEST_BADGE_META.id);
      }
    }

    const balanceRow = db
      .prepare(`SELECT coins_balance FROM users WHERE id = ?`)
      .get(userId) as { coins_balance: number } | undefined;
    coinsBalance = balanceRow?.coins_balance;

    const updatedState = getNyQuestStateForUser(db, userId);
    return {
      solved: true,
      already_completed: false,
      coins_awarded: rewardCoins,
      coins_balance: coinsBalance,
      badge_awarded: isNewBadge || true,
      state: updatedState,
    };
  });

  return tx.immediate();
}

export function getNyQuestAdminOverview(
  db: AppDatabase,
  nowMs: number = Date.now()
): NyQuestAdminOverviewDTO {
  const config = getNyQuestConfig(db);
  const todayUtcKey = toUtcDayKey(nowMs);

  const userRows = db
    .prepare(
      `SELECT
         u.id AS user_id,
         u.username,
         u.role,
         COALESCE(c.cnt, 0) AS collected_count,
         COALESCE(c.today_cnt, 0) AS found_today_count,
         s.cycle_version AS state_cycle_version,
         s.completed_at,
         COALESCE(s.coins_awarded, 0) AS coins_awarded,
         s.badge_awarded_at
       FROM users u
       LEFT JOIN (
         SELECT
           user_id,
           COUNT(*) AS cnt,
           SUM(CASE WHEN substr(found_at, 1, 10) = ? THEN 1 ELSE 0 END) AS today_cnt
         FROM ny_quest_clues
         WHERE cycle_version = ?
         GROUP BY user_id
       ) c ON c.user_id = u.id
       LEFT JOIN ny_quest_user_state s ON s.user_id = u.id
       WHERE u.is_active = 1
       ORDER BY
         CASE WHEN s.cycle_version = ? AND s.completed_at IS NOT NULL THEN 0 ELSE 1 END,
         COALESCE(c.cnt, 0) DESC,
         u.username COLLATE NOCASE ASC`
    )
    .all(todayUtcKey, config.cycle_version, config.cycle_version) as Array<{
    user_id: number;
    username: string;
    role: UserRole;
    collected_count: number;
    found_today_count: number;
    state_cycle_version: number | null;
    completed_at: string | null;
    coins_awarded: number;
    badge_awarded_at: string | null;
  }>;

  const users: NyQuestAdminUserProgressDTO[] = userRows.map((row) => {
    const completed = Boolean(
      row.state_cycle_version === config.cycle_version && row.completed_at !== null
    );
    return {
      user_id: row.user_id,
      username: row.username,
      role: row.role,
      collected_count: row.collected_count,
      found_today_count: row.found_today_count,
      required_clues: config.required_clues,
      completed,
      completed_at: completed ? row.completed_at : null,
      coins_awarded: completed ? row.coins_awarded : 0,
      has_badge: Boolean(row.badge_awarded_at),
      badge_awarded_at: row.badge_awarded_at,
    };
  });

  return {
    config,
    presets: [MASCOT_PRESETS.classic_duo_v1, MASCOT_PRESETS.ny_missing_snezhok],
    stats: {
      total_users: users.length,
      participants_count: users.filter((u) => u.collected_count > 0 || u.completed).length,
      completed_count: users.filter((u) => u.completed).length,
      badges_awarded_count: users.filter((u) => u.has_badge).length,
    },
    users,
  };
}

export function updateNyQuestConfig(
  db: AppDatabase,
  adminUser: Pick<UserDTO, 'id' | 'username'>,
  patch: {
    active_preset?: unknown;
    home_preset?: unknown;
    required_clues?: unknown;
    daily_clue_limit?: unknown;
    reward_coins?: unknown;
  }
): NyQuestAdminOverviewDTO {
  const tx = db.transaction(() => {
    if (patch.active_preset !== undefined) {
      if (!isValidPresetId(patch.active_preset)) {
        throw new AppError(400, 'Неизвестный пресет расстановки маскотов.');
      }
      upsertSetting(db, SETTING_ACTIVE_PRESET, patch.active_preset, adminUser);
    }

    if (patch.home_preset !== undefined) {
      if (typeof patch.home_preset !== 'string' || patch.home_preset !== DEFAULT_MASCOT_HOME_PRESET) {
        throw new AppError(400, 'Некорректный базовый пресет для возврата после квеста.');
      }
      upsertSetting(db, SETTING_HOME_PRESET, patch.home_preset, adminUser);
    }

    if (patch.required_clues !== undefined) {
      const val = Number(patch.required_clues);
      if (
        !Number.isInteger(val) ||
        val < NY_QUEST_MIN_REQUIRED_CLUES ||
        val > NY_QUEST_MAX_REQUIRED_CLUES
      ) {
        throw new AppError(
          400,
          `Количество улик должно быть целым числом от ${NY_QUEST_MIN_REQUIRED_CLUES} до ${NY_QUEST_MAX_REQUIRED_CLUES}.`
        );
      }
      upsertSetting(db, SETTING_REQUIRED_CLUES, String(val), adminUser);
    }

    if (patch.daily_clue_limit !== undefined) {
      const val = Number(patch.daily_clue_limit);
      if (
        !Number.isInteger(val) ||
        val < NY_QUEST_MIN_DAILY_CLUE_LIMIT ||
        val > NY_QUEST_MAX_DAILY_CLUE_LIMIT
      ) {
        throw new AppError(
          400,
          `Лимит улик в день должен быть целым числом от ${NY_QUEST_MIN_DAILY_CLUE_LIMIT} до ${NY_QUEST_MAX_DAILY_CLUE_LIMIT} (0 — без лимита).`
        );
      }
      upsertSetting(db, SETTING_DAILY_CLUE_LIMIT, String(val), adminUser);
    }

    if (patch.reward_coins !== undefined) {
      const val = Number(patch.reward_coins);
      if (!Number.isInteger(val) || val < 0 || val > MAX_REWARD_COINS) {
        throw new AppError(
          400,
          `Награда в е-баллах должна быть целым числом от 0 до ${MAX_REWARD_COINS}.`
        );
      }
      upsertSetting(db, SETTING_REWARD_COINS, String(val), adminUser);
    }
  });

  tx.immediate();
  return getNyQuestAdminOverview(db);
}

export function resetNyQuestForUser(
  db: AppDatabase,
  targetUserId: number,
  options: { clearBadge?: boolean } = {}
): NyQuestAdminOverviewDTO {
  const targetUser = db
    .prepare(`SELECT id FROM users WHERE id = ?`)
    .get(targetUserId) as { id: number } | undefined;
  if (!targetUser) {
    throw new AppError(404, 'Пользователь не найден.');
  }

  const config = getNyQuestConfig(db);
  const tx = db.transaction(() => {
    db.prepare(
      `DELETE FROM ny_quest_clues WHERE user_id = ? AND cycle_version = ?`
    ).run(targetUserId, config.cycle_version);
    db.prepare(
      `DELETE FROM ny_quest_spawn_tokens WHERE user_id = ? AND cycle_version = ?`
    ).run(targetUserId, config.cycle_version);

    if (options.clearBadge) {
      db.prepare(`DELETE FROM ny_quest_user_state WHERE user_id = ?`).run(targetUserId);
    } else {
      db.prepare(
        `UPDATE ny_quest_user_state
         SET completed_at = NULL,
             coins_awarded = 0,
             updated_at = datetime('now')
         WHERE user_id = ? AND cycle_version = ?`
      ).run(targetUserId, config.cycle_version);
    }
  });

  tx.immediate();
  return getNyQuestAdminOverview(db);
}

export function startNewNyQuestCycle(
  db: AppDatabase,
  adminUser: Pick<UserDTO, 'id' | 'username'>
): NyQuestAdminOverviewDTO {
  const current = getNyQuestConfig(db);
  const nextCycle = current.cycle_version + 1;

  const tx = db.transaction(() => {
    upsertSetting(db, SETTING_CYCLE_VERSION, String(nextCycle), adminUser);
    upsertSetting(db, SETTING_ACTIVE_PRESET, NY_MISSING_SNEZHOK_PRESET, adminUser);
  });

  tx.immediate();
  return getNyQuestAdminOverview(db);
}
