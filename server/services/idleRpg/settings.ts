import type { AppDatabase } from '../../db/database.ts';
import { AppError } from '../../core/errors.ts';
import type {
  IdleRpgFatigueSettingsDTO,
  IdleRpgSiteCoinsLimitSettingsDTO,
  RpgActiveFatigueBuffDTO,
} from '../../../src/types/idleRpg.ts';
import type { HeroRow } from './core.ts';

export const IDLE_RPG_TICK_INTERVAL_MS = 6_000;
export const IDLE_RPG_MAX_OFFLINE_TICKS = 180; // Up to 18 minutes of dense combat/idle bursts per catch-up (capped for balanced progression)
export const IDLE_RPG_MAX_INVENTORY_SIZE = 48;
export const IDLE_RPG_SITE_COINS_DAILY_LIMIT = 30;
export const MAX_SITE_COINS_DAILY_LIMIT = 100_000;
const IDLE_RPG_SITE_COINS_LIMIT_SETTINGS_KEY = 'idle_rpg_site_coins_limit_settings';
export const IDLE_RPG_GAME_ID = 'idle_rpg';
export const IDLE_RPG_MIN_BATTLE_TICKS = 2;
export const IDLE_RPG_MAX_BATTLE_TICKS = 8;
export const MAX_ADMIN_QUEST_SITE_COINS = 10_000;
export const MAX_LOG_ENTRIES = 60;

const IDLE_RPG_FATIGUE_SETTINGS_KEY = 'idle_rpg_fatigue_settings';
export const DEFAULT_IDLE_RPG_FATIGUE_SETTINGS = {
  base_fatigue: 100,
  dialogue_cost: 5,
  quest_cost: 15,
  battle_cost: 10,
  trade_cost: 5,
  sleep_duration_minutes: 480, // 8 real hours by default
  idle_recovery_per_tick: 2, // +2 fatigue per idle tick while doing nothing
  idle_recovery_cap_pct: 50, // partial recovery cap (% of max fatigue)
} as const;

interface StoredFatigueSettings {
  base_fatigue: number;
  dialogue_cost: number;
  quest_cost: number;
  battle_cost: number;
  trade_cost: number;
  sleep_duration_minutes: number;
  idle_recovery_per_tick: number;
  idle_recovery_cap_pct: number;
}

interface StoredFatigueBuff {
  id: string;
  name: string;
  max_fatigue_bonus: number;
  expires_at_ms: number;
}

function parseBoundedIntSetting(
  raw: unknown,
  fieldLabel: string,
  min: number,
  max: number
): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
    throw new AppError(400, `Поле «${fieldLabel}» должно быть целым числом от ${min} до ${max}.`);
  }
  return num;
}

export function getIdleRpgFatigueSettings(db: AppDatabase): IdleRpgFatigueSettingsDTO {
  const row = db
    .prepare(
      `SELECT value, updated_by_username, updated_at
       FROM site_settings
       WHERE key = ?`
    )
    .get(IDLE_RPG_FATIGUE_SETTINGS_KEY) as
    | { value: string; updated_by_username: string | null; updated_at: string | null }
    | undefined;

  if (!row) {
    return {
      ...DEFAULT_IDLE_RPG_FATIGUE_SETTINGS,
      updated_by_username: null,
      updated_at: null,
    };
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<StoredFatigueSettings>;
    const clampInt = (v: unknown, def: number, min: number, max: number) =>
      typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : def;

    return {
      base_fatigue: clampInt(parsed.base_fatigue, DEFAULT_IDLE_RPG_FATIGUE_SETTINGS.base_fatigue, 10, 1000),
      dialogue_cost: clampInt(parsed.dialogue_cost, DEFAULT_IDLE_RPG_FATIGUE_SETTINGS.dialogue_cost, 0, 200),
      quest_cost: clampInt(parsed.quest_cost, DEFAULT_IDLE_RPG_FATIGUE_SETTINGS.quest_cost, 0, 200),
      battle_cost: clampInt(parsed.battle_cost, DEFAULT_IDLE_RPG_FATIGUE_SETTINGS.battle_cost, 0, 200),
      trade_cost: clampInt(parsed.trade_cost, DEFAULT_IDLE_RPG_FATIGUE_SETTINGS.trade_cost, 0, 200),
      sleep_duration_minutes: clampInt(
        parsed.sleep_duration_minutes,
        DEFAULT_IDLE_RPG_FATIGUE_SETTINGS.sleep_duration_minutes,
        1,
        4320
      ),
      idle_recovery_per_tick: clampInt(
        parsed.idle_recovery_per_tick,
        DEFAULT_IDLE_RPG_FATIGUE_SETTINGS.idle_recovery_per_tick,
        0,
        100
      ),
      idle_recovery_cap_pct: clampInt(
        parsed.idle_recovery_cap_pct,
        DEFAULT_IDLE_RPG_FATIGUE_SETTINGS.idle_recovery_cap_pct,
        0,
        100
      ),
      updated_by_username: row.updated_by_username ?? null,
      updated_at: row.updated_at ?? null,
    };
  } catch {
    return {
      ...DEFAULT_IDLE_RPG_FATIGUE_SETTINGS,
      updated_by_username: row.updated_by_username ?? null,
      updated_at: row.updated_at ?? null,
    };
  }
}

export function updateIdleRpgFatigueSettings(
  db: AppDatabase,
  payload: {
    base_fatigue?: unknown;
    dialogue_cost?: unknown;
    quest_cost?: unknown;
    battle_cost?: unknown;
    trade_cost?: unknown;
    sleep_duration_minutes?: unknown;
    idle_recovery_per_tick?: unknown;
    idle_recovery_cap_pct?: unknown;
  },
  actor: { id: number; username: string }
): IdleRpgFatigueSettingsDTO {
  const existing = getIdleRpgFatigueSettings(db);
  const next: StoredFatigueSettings = {
    base_fatigue: parseBoundedIntSetting(payload.base_fatigue, 'Изначальная усталость', 10, 1000),
    dialogue_cost: parseBoundedIntSetting(payload.dialogue_cost, 'Затраты на разговор', 0, 200),
    quest_cost: parseBoundedIntSetting(payload.quest_cost, 'Затраты на задание', 0, 200),
    battle_cost: parseBoundedIntSetting(payload.battle_cost, 'Затраты на битву', 0, 200),
    trade_cost: parseBoundedIntSetting(payload.trade_cost, 'Затраты на торговлю', 0, 200),
    sleep_duration_minutes: parseBoundedIntSetting(
      payload.sleep_duration_minutes,
      'Длительность сна (мин)',
      1,
      4320
    ),
    idle_recovery_per_tick: parseBoundedIntSetting(
      payload.idle_recovery_per_tick ?? existing.idle_recovery_per_tick,
      'Восстановление усталости за ход простоя',
      0,
      100
    ),
    idle_recovery_cap_pct: parseBoundedIntSetting(
      payload.idle_recovery_cap_pct ?? existing.idle_recovery_cap_pct,
      'Порог восстановления при простое (%)',
      0,
      100
    ),
  };

  const safeUsername = actor.username.trim().slice(0, 64) || 'Admin';
  db.prepare(
    `INSERT INTO site_settings (key, value, updated_by_user_id, updated_by_username, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(IDLE_RPG_FATIGUE_SETTINGS_KEY, JSON.stringify(next), actor.id, safeUsername);

  return getIdleRpgFatigueSettings(db);
}

export function getIdleRpgSiteCoinsLimitSettings(
  db: AppDatabase
): IdleRpgSiteCoinsLimitSettingsDTO {
  const row = db
    .prepare(
      `SELECT value, updated_by_username, updated_at
       FROM site_settings
       WHERE key = ?`
    )
    .get(IDLE_RPG_SITE_COINS_LIMIT_SETTINGS_KEY) as
    | { value: string; updated_by_username: string | null; updated_at: string | null }
    | undefined;

  if (!row) {
    return {
      daily_limit: IDLE_RPG_SITE_COINS_DAILY_LIMIT,
      default_daily_limit: IDLE_RPG_SITE_COINS_DAILY_LIMIT,
      updated_by_username: null,
      updated_at: null,
    };
  }

  try {
    const parsed = JSON.parse(row.value) as { daily_limit?: unknown };
    const dailyLimit =
      typeof parsed.daily_limit === 'number' &&
      Number.isInteger(parsed.daily_limit) &&
      parsed.daily_limit >= 0 &&
      parsed.daily_limit <= MAX_SITE_COINS_DAILY_LIMIT
        ? parsed.daily_limit
        : IDLE_RPG_SITE_COINS_DAILY_LIMIT;
    return {
      daily_limit: dailyLimit,
      default_daily_limit: IDLE_RPG_SITE_COINS_DAILY_LIMIT,
      updated_by_username: row.updated_by_username ?? null,
      updated_at: row.updated_at ?? null,
    };
  } catch {
    return {
      daily_limit: IDLE_RPG_SITE_COINS_DAILY_LIMIT,
      default_daily_limit: IDLE_RPG_SITE_COINS_DAILY_LIMIT,
      updated_by_username: row.updated_by_username ?? null,
      updated_at: row.updated_at ?? null,
    };
  }
}

export function updateIdleRpgSiteCoinsLimitSettings(
  db: AppDatabase,
  payload: { daily_limit?: unknown },
  actor: { id: number; username: string }
): IdleRpgSiteCoinsLimitSettingsDTO {
  const dailyLimit = parseBoundedIntSetting(
    payload.daily_limit,
    'Дневной лимит е-баллов в Элдории',
    0,
    MAX_SITE_COINS_DAILY_LIMIT
  );

  const safeUsername = actor.username.trim().slice(0, 64) || 'Admin';
  db.prepare(
    `INSERT INTO site_settings (key, value, updated_by_user_id, updated_by_username, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(
    IDLE_RPG_SITE_COINS_LIMIT_SETTINGS_KEY,
    JSON.stringify({ daily_limit: dailyLimit }),
    actor.id,
    safeUsername
  );

  return getIdleRpgSiteCoinsLimitSettings(db);
}

export function parseActiveFatigueBuffs(
  raw: string | null | undefined,
  nowMs: number
): RpgActiveFatigueBuffDTO[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const active: RpgActiveFatigueBuffDTO[] = [];
    for (const item of parsed as Partial<StoredFatigueBuff>[]) {
      if (
        !item ||
        typeof item.id !== 'string' ||
        typeof item.name !== 'string' ||
        typeof item.max_fatigue_bonus !== 'number' ||
        typeof item.expires_at_ms !== 'number'
      ) {
        continue;
      }
      const remainingMs = item.expires_at_ms - nowMs;
      if (remainingMs <= 0 || item.max_fatigue_bonus <= 0) continue;
      active.push({
        id: item.id,
        name: item.name,
        max_fatigue_bonus: Math.floor(item.max_fatigue_bonus),
        expires_at_ms: item.expires_at_ms,
        remaining_ms: remainingMs,
      });
    }
    return active;
  } catch {
    return [];
  }
}

export function serializeFatigueBuffs(buffs: readonly RpgActiveFatigueBuffDTO[]): string {
  const stored: StoredFatigueBuff[] = buffs.map((b) => ({
    id: b.id,
    name: b.name,
    max_fatigue_bonus: b.max_fatigue_bonus,
    expires_at_ms: b.expires_at_ms,
  }));
  return JSON.stringify(stored);
}

export function formatDurationRu(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} ч ${minutes} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${minutes} мин`;
}

export function isHeroSleeping(hero: HeroRow, nowMs: number): boolean {
  return typeof hero.sleep_ends_at_ms === 'number' && hero.sleep_ends_at_ms > nowMs;
}

export function requireCharacterCreated(hero: HeroRow): void {
  if (!hero.character_created) {
    throw new AppError(400, 'Сначала создайте персонажа в «Эльдории».');
  }
}

export function requireNotSleeping(hero: HeroRow, nowMs: number): void {
  if (isHeroSleeping(hero, nowMs)) {
    const remMs = (hero.sleep_ends_at_ms ?? nowMs) - nowMs;
    throw new AppError(
      400,
      `Герой сейчас спит в городе. До пробуждения осталось ${formatDurationRu(remMs)} (можно проснуться досрочно).`
    );
  }
}

export function requireNotExhausted(currentFatigue: number, maxFatigue: number): void {
  if (currentFatigue >= maxFatigue) {
    throw new AppError(
      400,
      'Шкала усталости заполнена! Отправляйтесь в мирный город, чтобы лечь спать или передохнуть, либо используйте предмет бодрости.'
    );
  }
}

export function addFatigue(currentFatigue: number, cost: number, maxFatigue: number): number {
  const safeCurrent = Math.max(0, currentFatigue);
  const safeCost = Math.max(0, cost);
  if (safeCurrent >= maxFatigue) {
    return safeCurrent;
  }
  return Math.min(maxFatigue, safeCurrent + safeCost);
}

export function computeSleepSnapshot(
  hero: HeroRow,
  maxHp: number,
  maxFatigue: number,
  nowMs: number
): {
  progress: number;
  startFatigue: number;
  startHp: number;
  liveFatigue: number;
  fatigueShed: number;
  liveHp: number;
  hpRestored: number;
} {
  const endMs = hero.sleep_ends_at_ms ?? nowMs;
  const startMs = hero.sleep_started_at_ms ?? Math.min(nowMs, endMs - 1000);
  const totalMs = Math.max(1000, endMs - startMs);
  const progress = clampNumber((nowMs - startMs) / totalMs, 0, 1);
  const startFatigue = Math.max(0, Math.round(hero.sleep_start_fatigue ?? hero.fatigue ?? 0));
  const startHp = clampNumber(hero.sleep_start_hp ?? hero.hp, 0, maxHp);
  const fatigueShed = Math.round(startFatigue * progress);
  const liveFatigue = Math.max(0, startFatigue - fatigueShed);
  const hpRestored = Math.round(Math.max(0, maxHp - startHp) * progress);
  const liveHp = Math.min(maxHp, startHp + hpRestored);
  return { progress, startFatigue, startHp, liveFatigue, fatigueShed, liveHp, hpRestored };
}


export function clampNumber(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}
