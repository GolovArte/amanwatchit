import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import { AppError } from '../core/errors.ts';
import { getTodayDateKey } from './coinService.ts';
import {
  getEffectiveItemLimit,
  getUserItemLimitUsage,
  recordUserItemAcquisition,
} from './shopService.ts';
import {
  computeHeroStats,
  getXpRequiredForNextLevel,
  resolveCharacterClass,
} from '../../src/idleRpg/classes.ts';
import {
  getBackstoryById,
  resolveBackstoryForGender,
  RPG_BACKSTORY_MAP,
  RPG_STARTER_CLASS_MAP,
} from '../../src/idleRpg/characterCreation.ts';
import {
  getTalismanById,
  isValidTalismanId,
  RPG_TALISMAN_IDS,
} from '../../src/idleRpg/talismans.ts';
import {
  getEldoriaWorldRegistry,
  type EldoriaWorldRegistry,
} from './idleRpgRegistryService.ts';
import {
  isNpcRecruitable,
  MAX_PARTY_COMPANIONS,
} from '../../src/idleRpg/stageSpec.ts';
import { pickRandomBattleArena } from '../../src/idleRpg/battleArenas.ts';
import {
  computeNpcRuntimeMap,
  resolveNpcHome,
} from '../../src/idleRpg/npcMobility.ts';
import { getQuestPrerequisiteIds } from '../../src/idleRpg/quests.ts';
import {
  CASTLE_CONSTRUCTION_BLUEPRINTS,
  CASTLE_INITIAL_UNLOCKED_ROOM_IDS,
  CASTLE_MATERIAL_IDS,
  CASTLE_MATERIAL_META,
  formatCastleDurationLabel,
  getCastleRoomBlueprint,
  isCastleBuildableRoomId,
} from '../../src/idleRpg/castleConstruction.ts';
import {
  EQUIPMENT_SLOT_ORDER,
  type ActiveQuestProgressDTO,
  type AdminRpgQuestRewardDTO,
  type AdminRpgQuestRewardsResponseDTO,
  type AdminRpgRewardEligibleItemDTO,
  type BlackjackCardDTO,
  type BlackjackOutcome,
  type BlackjackRank,
  type BlackjackSuit,
  type CastleActiveBuildDTO,
  type CastleBlackjackAction,
  type CastleBlackjackHandDTO,
  type CastleBlackjackResponseDTO,
  type CastleConstructionStateDTO,
  type CastleMaterialsStockDTO,
  type CastleRoomConstructionStatus,
  type CastleRoomProgressDTO,
  type EnemyDefinition,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgFatigueSettingsDTO,
  type IdleRpgSiteCoinsLimitSettingsDTO,
  type IdleRpgStateDTO,
  type IdleSummaryReportDTO,
  type NpcHomeDTO,
  type NpcJourneyDTO,
  type NpcPlacementDTO,
  type NpcRuntimeLocationDTO,
  type QuestCheckOutcomeDTO,
  type QuestCompletionRewardDTO,
  type QuestDefinition,
  type QuestEffectiveSiteRewardDTO,
  type QuestNpcMoveAction,
  type RpgActiveCombatDTO,
  type RpgActiveFatigueBuffDTO,
  type RpgBackstoryId,
  type RpgClassId,
  type RpgCombatEffectDTO,
  type RpgCompanionCombatActionDTO,
  type RpgCompanionDTO,
  type RpgCompanionEquippedSlotDTO,
  type RpgConsumableTemplate,
  type RpgHeroGender,
  type RpgInventoryItemDTO,
  type RpgLogEntryDTO,
  type RpgStarterClassId,
  type RpgTalismanId,
  type TavernPatronDTO,
  type TavernPatronsResponseDTO,
} from '../../src/types/idleRpg.ts';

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
const MAX_LOG_ENTRIES = 60;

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

function parseActiveFatigueBuffs(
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

function serializeFatigueBuffs(buffs: readonly RpgActiveFatigueBuffDTO[]): string {
  const stored: StoredFatigueBuff[] = buffs.map((b) => ({
    id: b.id,
    name: b.name,
    max_fatigue_bonus: b.max_fatigue_bonus,
    expires_at_ms: b.expires_at_ms,
  }));
  return JSON.stringify(stored);
}

function formatDurationRu(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} ч ${minutes} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${minutes} мин`;
}

function isHeroSleeping(hero: HeroRow, nowMs: number): boolean {
  return typeof hero.sleep_ends_at_ms === 'number' && hero.sleep_ends_at_ms > nowMs;
}

function requireNotSleeping(hero: HeroRow, nowMs: number): void {
  if (isHeroSleeping(hero, nowMs)) {
    const remMs = (hero.sleep_ends_at_ms ?? nowMs) - nowMs;
    throw new AppError(
      400,
      `Герой сейчас спит в городе. До пробуждения осталось ${formatDurationRu(remMs)} (можно проснуться досрочно).`
    );
  }
}

function requireNotExhausted(currentFatigue: number, maxFatigue: number): void {
  if (currentFatigue >= maxFatigue) {
    throw new AppError(
      400,
      'Шкала усталости заполнена! Отправляйтесь в мирный город, чтобы лечь спать или передохнуть, либо используйте предмет бодрости.'
    );
  }
}

function addFatigue(currentFatigue: number, cost: number, maxFatigue: number): number {
  return Math.min(maxFatigue, Math.max(0, currentFatigue) + Math.max(0, cost));
}

function computeSleepSnapshot(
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
  const startFatigue = clampNumber(hero.sleep_start_fatigue ?? hero.fatigue ?? 0, 0, maxFatigue);
  const startHp = clampNumber(hero.sleep_start_hp ?? hero.hp, 0, maxHp);
  const fatigueShed = Math.round(startFatigue * progress);
  const liveFatigue = Math.max(0, startFatigue - fatigueShed);
  const hpRestored = Math.round(Math.max(0, maxHp - startHp) * progress);
  const liveHp = Math.min(maxHp, startHp + hpRestored);
  return { progress, startFatigue, startHp, liveFatigue, fatigueShed, liveHp, hpRestored };
}

interface QuestRewardOverrideRow {
  quest_id: string;
  site_coins: number;
  site_inventory_item_id: string | null;
  updated_by_username: string | null;
  updated_at: string;
}

interface EligibleRewardShopItemRow {
  id: string;
  name: string;
  category: string;
  icon_key: string;
  icon_url: string | null;
  is_active: number;
  sell_price: number;
}

function loadQuestRewardOverridesMap(db: AppDatabase): Map<string, QuestRewardOverrideRow> {
  const rows = db
    .prepare(
      `SELECT quest_id, site_coins, site_inventory_item_id, updated_by_username, updated_at
       FROM idle_rpg_quest_rewards`
    )
    .all() as QuestRewardOverrideRow[];
  const map = new Map<string, QuestRewardOverrideRow>();
  for (const row of rows) {
    map.set(row.quest_id, row);
  }
  return map;
}

function loadEligibleRewardShopItems(db: AppDatabase): AdminRpgRewardEligibleItemDTO[] {
  const rows = db
    .prepare(
      `SELECT id, name, category, icon_key, icon_url, is_active, sell_price
       FROM shop_items
       WHERE eldoria_reward = 1
       ORDER BY sort_order ASC, name ASC`
    )
    .all() as EligibleRewardShopItemRow[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    icon_key: row.icon_key,
    icon_url: row.icon_url ?? null,
    is_active: Boolean(row.is_active),
    sell_price: row.sell_price ?? 0,
  }));
}

function resolveEffectiveQuestSiteReward(
  quest: QuestDefinition,
  override: QuestRewardOverrideRow | undefined,
  eligibleById: Map<string, AdminRpgRewardEligibleItemDTO>
): QuestEffectiveSiteRewardDTO {
  const siteCoins = override ? override.site_coins : quest.rewards.siteCoins;
  const candidateItemId = override
    ? override.site_inventory_item_id
    : (quest.rewards.siteInventoryItemId ?? null);
  const eligibleItem = candidateItemId ? eligibleById.get(candidateItemId) ?? null : null;

  return {
    site_coins: Math.max(0, siteCoins),
    site_inventory_item_id: eligibleItem ? eligibleItem.id : null,
    site_inventory_item_name: eligibleItem ? eligibleItem.name : null,
  };
}

function buildAllQuestEffectiveSiteRewards(
  db: AppDatabase,
  world?: EldoriaWorldRegistry
): Record<string, QuestEffectiveSiteRewardDTO> {
  const reg = world ?? getEldoriaWorldRegistry(db);
  const overrides = loadQuestRewardOverridesMap(db);
  const eligibleItems = loadEligibleRewardShopItems(db);
  const eligibleById = new Map(eligibleItems.map((item) => [item.id, item]));
  const result: Record<string, QuestEffectiveSiteRewardDTO> = {};
  for (const quest of reg.quests) {
    result[quest.id] = resolveEffectiveQuestSiteReward(
      quest,
      overrides.get(quest.id),
      eligibleById
    );
  }
  return result;
}

interface HeroRow {
  user_id: number;
  character_name: string;
  gender: string;
  backstory_id: string;
  character_created: number;
  level: number;
  xp: number;
  hp: number;
  gold: number;
  location_id: string;
  battles_won: number;
  quests_completed_count: number;
  last_tick_at_ms: number;
  log_json: string;
  active_combat_json: string | null;
  in_battle_arena?: number | null;
  location_arena_id?: string | null;
  held_talismans_json: string;
  vaulted_talismans_json: string;
  fatigue: number | null;
  sleep_started_at_ms: number | null;
  sleep_ends_at_ms: number | null;
  sleep_start_fatigue: number | null;
  sleep_start_hp: number | null;
  fatigue_buffs_json: string;
  castle_visited?: number | null;
  created_at: string;
  updated_at: string;
}

function parseTalismanIds(raw: string | null | undefined): RpgTalismanId[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<RpgTalismanId>();
    const out: RpgTalismanId[] = [];
    for (const item of parsed) {
      if (isValidTalismanId(item) && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function getEffectiveBackstoryId(hero: HeroRow): RpgBackstoryId | null {
  if (!hero.character_created) return null;
  return getBackstoryById(hero.backstory_id).id;
}

interface InventoryRow {
  instance_id: string;
  user_id: number;
  template_id: string;
  equipped_slot: string | null;
  companion_npc_id: string | null;
  acquired_at: string;
}

interface CompanionRow {
  user_id: number;
  npc_id: string;
  slot_index: number;
  hp: number;
  recruited_at: string;
  updated_at: string;
}

interface QuestRow {
  user_id: number;
  quest_id: string;
  status: 'active' | 'completed';
  stage_id: string;
  kills_done: number;
  progress_json?: string | null;
  last_outcome_json: string | null;
  completed_date: string | null;
  accepted_at: string;
  updated_at: string;
}

interface StoredQuestProgress {
  visited_location_ids: string[];
  talked_npc_ids: string[];
  skirmish_completed?: boolean;
  rested_to_zero?: boolean;
}

function parseQuestProgress(raw: string | null | undefined): StoredQuestProgress {
  if (!raw) {
    return {
      visited_location_ids: [],
      talked_npc_ids: [],
      skirmish_completed: false,
      rested_to_zero: false,
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<StoredQuestProgress>;
    const visited = Array.isArray(parsed.visited_location_ids)
      ? parsed.visited_location_ids.filter((x): x is string => typeof x === 'string')
      : [];
    const talked = Array.isArray(parsed.talked_npc_ids)
      ? parsed.talked_npc_ids.filter((x): x is string => typeof x === 'string')
      : [];
    return {
      visited_location_ids: Array.from(new Set(visited)),
      talked_npc_ids: Array.from(new Set(talked)),
      skirmish_completed: Boolean(parsed.skirmish_completed),
      rested_to_zero: Boolean(parsed.rested_to_zero),
    };
  } catch {
    return {
      visited_location_ids: [],
      talked_npc_ids: [],
      skirmish_completed: false,
      rested_to_zero: false,
    };
  }
}

function isCompanionInParty(db: AppDatabase, userId: number, npcId: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS ok FROM idle_rpg_companions WHERE user_id = ? AND npc_id = ? LIMIT 1`)
    .get(userId, npcId) as { ok: number } | undefined;
  return Boolean(row);
}

function syncFatigueZeroQuestProgressInTx(
  db: AppDatabase,
  userId: number,
  world: EldoriaWorldRegistry,
  currentFatigue: number
): void {
  if (currentFatigue > 0) return;
  const activeRows = db
    .prepare(
      `SELECT quest_id, stage_id, progress_json FROM idle_rpg_quests WHERE user_id = ? AND status = 'active'`
    )
    .all(userId) as Array<{ quest_id: string; stage_id: string; progress_json?: string | null }>;
  for (const qRow of activeRows) {
    const qDef = world.getQuestById(qRow.quest_id);
    const stage = qDef?.stages[qRow.stage_id];
    if (!stage?.requiredFatigueZero) continue;
    const progress = parseQuestProgress(qRow.progress_json);
    if (!progress.rested_to_zero) {
      progress.rested_to_zero = true;
      db.prepare(
        `UPDATE idle_rpg_quests SET progress_json = ?, updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ? AND status = 'active'`
      ).run(JSON.stringify(progress), userId, qRow.quest_id);
    }
  }
}

function syncAutoAcceptedQuestsInTx(
  db: AppDatabase,
  userId: number,
  world: EldoriaWorldRegistry,
  heroLocationId: string,
  logs: RpgLogEntryDTO[],
  nowMs: number
): { logs: RpgLogEntryDTO[]; activatedCount: number } {
  const existingRows = db
    .prepare(`SELECT quest_id, status FROM idle_rpg_quests WHERE user_id = ?`)
    .all(userId) as Array<{ quest_id: string; status: string }>;
  const existingById = new Map<string, string>(existingRows.map((r) => [r.quest_id, r.status]));
  const completedIds = new Set<string>(
    existingRows.filter((r) => r.status === 'completed').map((r) => r.quest_id)
  );

  let nextLogs = logs;
  let activatedCount = 0;

  for (const qDef of world.quests) {
    if (!qDef.autoAcceptNextQuestId) continue;
    if (!completedIds.has(qDef.id)) continue;
    const nextQuest = world.getQuestById(qDef.autoAcceptNextQuestId);
    if (!nextQuest) continue;
    if (existingById.has(nextQuest.id)) continue;

    const initialProgress: StoredQuestProgress = {
      visited_location_ids:
        nextQuest.requiredVisitLocationId && heroLocationId === nextQuest.requiredVisitLocationId
          ? [heroLocationId]
          : [],
      talked_npc_ids: [],
      skirmish_completed: false,
      rested_to_zero: false,
    };

    db.prepare(
      `INSERT INTO idle_rpg_quests (user_id, quest_id, status, stage_id, kills_done, progress_json)
       VALUES (?, ?, 'active', ?, 0, ?)`
    ).run(userId, nextQuest.id, nextQuest.initialStageId, JSON.stringify(initialProgress));

    existingById.set(nextQuest.id, 'active');
    activatedCount += 1;
    nextLogs = appendLog(nextLogs, 'quest', `Новое сюжетное задание: «${nextQuest.title}»!`);

    if (nextQuest.npcMovesOnAccept?.length) {
      nextLogs = applyQuestNpcMovesInTx(
        db,
        userId,
        world,
        nextQuest.npcMovesOnAccept,
        nextQuest.id,
        nextLogs,
        nowMs
      );
    }
  }

  return { logs: nextLogs, activatedCount };
}

function randomIntInclusive(min: number, max: number): number {
  if (max <= min) return min;
  return crypto.randomInt(min, max + 1);
}

function parseLog(raw: string | null | undefined): RpgLogEntryDTO[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RpgLogEntryDTO[]).slice(0, MAX_LOG_ENTRIES) : [];
  } catch {
    return [];
  }
}

function appendLog(
  logs: RpgLogEntryDTO[],
  kind: RpgLogEntryDTO['kind'],
  text: string
): RpgLogEntryDTO[] {
  const entry: RpgLogEntryDTO = {
    id: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    kind,
    text,
  };
  return [entry, ...logs].slice(0, MAX_LOG_ENTRIES);
}

function parseActiveCombat(
  raw: string | null | undefined,
  world: EldoriaWorldRegistry
): RpgActiveCombatDTO | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RpgActiveCombatDTO>;
    if (
      !parsed ||
      typeof parsed.enemy_id !== 'string' ||
      typeof parsed.enemy_hp !== 'number' ||
      typeof parsed.enemy_max_hp !== 'number' ||
      parsed.enemy_hp <= 0 ||
      parsed.enemy_max_hp <= 0
    ) {
      return null;
    }
    const def = world.enemyMap[parsed.enemy_id];
    if (!def) return null;
    return {
      enemy_id: def.id,
      enemy_name: def.name,
      enemy_level: def.level,
      enemy_sprite_key: def.spriteKey,
      enemy_is_boss: Boolean(def.isBoss),
      enemy_hp: Math.min(parsed.enemy_hp, parsed.enemy_max_hp),
      enemy_max_hp: parsed.enemy_max_hp,
      round: typeof parsed.round === 'number' && parsed.round >= 0 ? parsed.round : 0,
      hero_effects: Array.isArray(parsed.hero_effects) ? parsed.hero_effects : [],
      enemy_effects: Array.isArray(parsed.enemy_effects) ? parsed.enemy_effects : [],
    };
  } catch {
    return null;
  }
}

function formatTickCountRu(n: number): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${n} тиков`;
  if (mod10 === 1) return `${n} тик`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} тика`;
  return `${n} тиков`;
}

function getSiteCoinsEarnedToday(db: AppDatabase, userId: number, todayKey: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM coin_transactions
       WHERE user_id = ? AND reason = 'minigame_reward' AND related_game_id = ? AND granted_date = ?`
    )
    .get(userId, IDLE_RPG_GAME_ID, todayKey) as { total: number };
  return Math.max(0, Number(row?.total ?? 0));
}

function getUserCoinsBalance(db: AppDatabase, userId: number): number {
  const row = db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(userId) as
    | { coins_balance: number }
    | undefined;
  return Number(row?.coins_balance ?? 0);
}

function listRawInventory(
  db: AppDatabase,
  userId: number,
  world?: EldoriaWorldRegistry
): RpgInventoryItemDTO[] {
  const reg = world ?? getEldoriaWorldRegistry(db);
  const rows = db
    .prepare(
      `SELECT instance_id, user_id, template_id, equipped_slot, companion_npc_id, acquired_at
       FROM idle_rpg_inventory
       WHERE user_id = ?
       ORDER BY equipped_slot IS NULL ASC, companion_npc_id IS NOT NULL ASC, acquired_at DESC`
    )
    .all(userId) as InventoryRow[];

  const result: RpgInventoryItemDTO[] = [];
  for (const row of rows) {
    const template = reg.getEquipmentById(row.template_id);
    if (template) {
      result.push({
        instance_id: row.instance_id,
        template_id: row.template_id,
        item_kind: 'equipment',
        equipped_slot: (row.equipped_slot as EquipmentSlot | null) ?? null,
        companion_npc_id: row.companion_npc_id ?? null,
        acquired_at: row.acquired_at,
        template,
        consumable: null,
      });
      continue;
    }
    const consumable = reg.getConsumableById(row.template_id);
    if (consumable) {
      result.push({
        instance_id: row.instance_id,
        template_id: row.template_id,
        item_kind: 'consumable',
        equipped_slot: null,
        companion_npc_id: null,
        acquired_at: row.acquired_at,
        template: null,
        consumable,
      });
    }
  }
  return result;
}

function getEquippedTemplates(inventory: readonly RpgInventoryItemDTO[]): EquipmentTemplate[] {
  return inventory
    .filter(
      (i): i is RpgInventoryItemDTO & { template: EquipmentTemplate } =>
        i.equipped_slot !== null && i.companion_npc_id === null && i.template !== null
    )
    .map((i) => i.template);
}

function buildCompanionList(
  db: AppDatabase,
  userId: number,
  heroLevel: number,
  inventory: readonly RpgInventoryItemDTO[],
  world: EldoriaWorldRegistry,
  baseFatigue: number
): RpgCompanionDTO[] {
  const rows = db
    .prepare(
      `SELECT user_id, npc_id, slot_index, hp, recruited_at, updated_at
       FROM idle_rpg_companions
       WHERE user_id = ?
       ORDER BY slot_index ASC, recruited_at ASC`
    )
    .all(userId) as CompanionRow[];

  const companions: RpgCompanionDTO[] = [];
  for (const row of rows) {
    const npc = world.npcMap[row.npc_id];
    if (!npc) continue;

    // Resolve each equipment slot: player-assigned item overrides NPC's default gear
    const defaultBySlot: Partial<Record<EquipmentSlot, EquipmentTemplate>> = {};
    for (const eqId of npc.equippedIds) {
      const tpl = world.getEquipmentById(eqId);
      if (tpl && !defaultBySlot[tpl.slot]) {
        defaultBySlot[tpl.slot] = tpl;
      }
    }

    const equippedRecord = {} as Record<EquipmentSlot, RpgCompanionEquippedSlotDTO>;
    const effectiveTemplates: EquipmentTemplate[] = [];

    for (const slot of EQUIPMENT_SLOT_ORDER) {
      const playerItem = inventory.find(
        (item) =>
          item.companion_npc_id === npc.id &&
          item.equipped_slot === slot &&
          item.template !== null
      );
      if (playerItem && playerItem.template) {
        equippedRecord[slot] = {
          slot,
          template: playerItem.template,
          instance_id: playerItem.instance_id,
          is_default: false,
        };
        effectiveTemplates.push(playerItem.template);
      } else {
        const defTpl = defaultBySlot[slot] ?? null;
        equippedRecord[slot] = {
          slot,
          template: defTpl,
          instance_id: null,
          is_default: Boolean(defTpl),
        };
        if (defTpl) {
          effectiveTemplates.push(defTpl);
        }
      }
    }

    const rawComputed = computeHeroStats(heroLevel, effectiveTemplates, null, [], baseFatigue, 0);
    const scaledStats = {
      ...rawComputed.stats,
      maxHp: Math.max(40, Math.round(rawComputed.stats.maxHp * 0.85)),
      damage: Math.max(4, Math.round(rawComputed.stats.damage * 0.78)),
      defense: Math.max(1, Math.round(rawComputed.stats.defense * 0.85)),
    };
    const clampedHp = clampNumber(row.hp, 0, scaledStats.maxHp);

    companions.push({
      npc_id: npc.id,
      slot_index: row.slot_index,
      name: npc.name,
      role_title: npc.roleTitle,
      sprite_key: npc.spriteKey,
      gender: npc.gender === 'female' ? 'female' : 'male',
      level: heroLevel,
      hp: clampedHp,
      max_hp: scaledStats.maxHp,
      is_knocked_out: clampedHp <= 0,
      class_id: rawComputed.classInfo.id,
      class_info: rawComputed.classInfo,
      stats: scaledStats,
      equipped: equippedRecord,
      recruited_at: row.recruited_at,
    });
  }

  return companions;
}

function addRpgItemToInventory(
  db: AppDatabase,
  userId: number,
  templateId: string,
  equippedSlot: EquipmentSlot | null = null,
  world?: EldoriaWorldRegistry
): EquipmentTemplate | null {
  const reg = world ?? getEldoriaWorldRegistry(db);
  const template = reg.getEquipmentById(templateId);
  if (!template) return null;

  const countRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM idle_rpg_inventory WHERE user_id = ?')
    .get(userId) as { cnt: number };

  // If inventory is full (for random drops), still allow guaranteed quest items up to +6 overflow
  if (countRow.cnt >= IDLE_RPG_MAX_INVENTORY_SIZE + 6) {
    return null;
  }

  const instanceId = `item_${crypto.randomBytes(8).toString('hex')}`;
  db.prepare(
    `INSERT INTO idle_rpg_inventory (instance_id, user_id, template_id, equipped_slot)
     VALUES (?, ?, ?, ?)`
  ).run(instanceId, userId, templateId, equippedSlot);
  return template;
}

function addRpgConsumableToInventory(
  db: AppDatabase,
  userId: number,
  consumableId: string,
  world?: EldoriaWorldRegistry
): RpgConsumableTemplate | null {
  const reg = world ?? getEldoriaWorldRegistry(db);
  const consumable = reg.getConsumableById(consumableId);
  if (!consumable) return null;

  const countRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM idle_rpg_inventory WHERE user_id = ?')
    .get(userId) as { cnt: number };

  if (countRow.cnt >= IDLE_RPG_MAX_INVENTORY_SIZE + 6) {
    return null;
  }

  const instanceId = `cons_${crypto.randomBytes(8).toString('hex')}`;
  db.prepare(
    `INSERT INTO idle_rpg_inventory (instance_id, user_id, template_id, equipped_slot)
     VALUES (?, ?, ?, NULL)`
  ).run(instanceId, userId, consumableId);
  return consumable;
}

function resolveHeroFatigueState(
  hero: HeroRow,
  inventory: readonly RpgInventoryItemDTO[],
  settings: IdleRpgFatigueSettingsDTO,
  nowMs: number,
  overrideLevel?: number,
  overrideTalismans?: readonly RpgTalismanId[]
) {
  const activeBuffs = parseActiveFatigueBuffs(hero.fatigue_buffs_json, nowMs);
  const buffBonus = activeBuffs.reduce((acc, b) => acc + b.max_fatigue_bonus, 0);
  const { classInfo, stats } = computeHeroStats(
    overrideLevel ?? hero.level,
    getEquippedTemplates(inventory),
    getEffectiveBackstoryId(hero),
    overrideTalismans ?? parseTalismanIds(hero.held_talismans_json),
    settings.base_fatigue,
    buffBonus
  );
  const currentFatigue =
    hero.fatigue === null || hero.fatigue === undefined
      ? 0
      : clampNumber(hero.fatigue, 0, stats.maxFatigue);
  return { classInfo, stats, activeBuffs, buffBonus, currentFatigue };
}

function ensureHeroExists(db: AppDatabase, userId: number, nowMs: number): HeroRow {
  const existing = db
    .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
    .get(userId) as HeroRow | undefined;

  if (existing) {
    return existing;
  }

  const initialLogs = appendLog(
    [],
    'system',
    'Вы прибыли в Крепость Дубовый Щит. Наденьте снаряжение в инвентаре, чтобы выбрать свой класс, и поговорите с наставниками.'
  );

  db.prepare(
    `INSERT INTO idle_rpg_heroes (
       user_id, level, xp, hp, gold, location_id,
       battles_won, quests_completed_count, last_tick_at_ms, log_json, fatigue
     ) VALUES (?, 1, 0, 115, 45, 'oakshield_citadel', 0, 0, ?, ?, 0)`
  ).run(userId, nowMs, JSON.stringify(initialLogs));

  // Grant starter kit: equipped iron sword + traveler's tunic, plus unequipped axe & oak staff in bag so player can immediately experiment with classes!
  addRpgItemToInventory(db, userId, 'rusty_shortsword', 'weapon');
  addRpgItemToInventory(db, userId, 'travelers_tunic', 'armor');
  addRpgItemToInventory(db, userId, 'wooden_buckler', 'offhand');
  addRpgItemToInventory(db, userId, 'iron_greataxe', null);
  addRpgItemToInventory(db, userId, 'oak_runestaff', null);
  addRpgConsumableToInventory(db, userId, 'travellers_bread');

  return db.prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?').get(userId) as HeroRow;
}

function applyLevelUps(
  level: number,
  xp: number
): { level: number; xp: number; levelsGained: number } {
  let curLevel = level;
  let curXp = xp;
  let levelsGained = 0;

  while (curXp >= getXpRequiredForNextLevel(curLevel) && curLevel < 50) {
    curXp -= getXpRequiredForNextLevel(curLevel);
    curLevel += 1;
    levelsGained += 1;
  }
  return { level: curLevel, xp: curXp, levelsGained };
}

function clampNumber(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function upsertCombatEffect(
  list: RpgCombatEffectDTO[],
  effect: RpgCombatEffectDTO
): RpgCombatEffectDTO[] {
  const filtered = list.filter((e) => e.id !== effect.id);
  return [...filtered, effect];
}

function tickDownEffects(list: RpgCombatEffectDTO[]): RpgCombatEffectDTO[] {
  const next: RpgCombatEffectDTO[] = [];
  for (const eff of list) {
    if (eff.remaining_ticks > 1) {
      next.push({ ...eff, remaining_ticks: eff.remaining_ticks - 1 });
    }
  }
  return next;
}

function sumEffectModifiers(list: readonly RpgCombatEffectDTO[]): {
  damagePct: number;
  defensePct: number;
  critFlat: number;
  dotDamage: number;
  hotHeal: number;
} {
  let damagePct = 0;
  let defensePct = 0;
  let critFlat = 0;
  let dotDamage = 0;
  let hotHeal = 0;
  for (const eff of list) {
    damagePct += eff.damage_pct ?? 0;
    defensePct += eff.defense_pct ?? 0;
    critFlat += eff.crit_flat ?? 0;
    dotDamage += eff.dot_damage ?? 0;
    hotHeal += eff.hot_heal ?? 0;
  }
  return { damagePct, defensePct, critFlat, dotDamage, hotHeal };
}

function pickLocationEnemy(enemies: readonly EnemyDefinition[]): EnemyDefinition {
  const nonBosses = enemies.filter((e) => !e.isBoss);
  const bosses = enemies.filter((e) => e.isBoss);
  if (bosses.length > 0 && nonBosses.length > 0 && randomIntInclusive(1, 100) <= 18) {
    return bosses[randomIntInclusive(0, bosses.length - 1)];
  }
  const pool = nonBosses.length > 0 ? nonBosses : enemies;
  return pool[randomIntInclusive(0, pool.length - 1)];
}

function createCombatEncounter(enemy: EnemyDefinition): RpgActiveCombatDTO {
  const hpMultiplier = enemy.isBoss ? 2.6 : 2.2;
  const scaledMaxHp = Math.max(24, Math.round(enemy.maxHp * hpMultiplier));
  return {
    enemy_id: enemy.id,
    enemy_name: enemy.name,
    enemy_level: enemy.level,
    enemy_sprite_key: enemy.spriteKey,
    enemy_is_boss: Boolean(enemy.isBoss),
    enemy_hp: scaledMaxHp,
    enemy_max_hp: scaledMaxHp,
    round: 0,
    hero_effects: [],
    enemy_effects: [],
  };
}

interface CompanionCombatActor {
  npc_id: string;
  name: string;
  class_id: RpgClassId;
  hp: number;
  max_hp: number;
  damage: number;
  defense: number;
  critChance: number;
  intellect: number;
}

interface CombatTickResolution {
  outcome: 'ongoing' | 'victory' | 'defeat';
  nextHeroHp: number;
  healedHp: number;
  fatigueRestored: number;
  combat: RpgActiveCombatDTO;
  logKind: 'combat' | 'buff' | 'debuff';
  logText: string;
}

/**
 * Resolves a single combat tick (1 round of a 2–8 tick multi-round encounter).
 * Applies existing buffs/debuffs, rolls luck/crits/evasions/glancing blows,
 * resolves active party companion strikes/heals, and formats a detailed battle log line.
 */
function resolveCombatTick(
  combat: RpgActiveCombatDTO,
  enemy: EnemyDefinition,
  heroName: string,
  heroClassId: string,
  heroStats: {
    damage: number;
    defense: number;
    maxHp: number;
    critChance: number;
    agility: number;
    intellect: number;
  },
  heroHp: number,
  lifestealPct: number,
  regenPerTick: number,
  partyCompanions: CompanionCombatActor[] = []
): CombatTickResolution {
  const round = combat.round + 1;
  let hHp = heroHp;
  let eHp = combat.enemy_hp;
  let healedHp = 0;
  let fatigueRestored = 0;

  const existingHeroMods = sumEffectModifiers(combat.hero_effects);
  const existingEnemyMods = sumEffectModifiers(combat.enemy_effects);

  // Decrement old effects at end of tick; keep newly applied effects at full duration
  let nextHeroEffects = tickDownEffects(combat.hero_effects);
  let nextEnemyEffects = tickDownEffects(combat.enemy_effects);

  const notes: string[] = [];
  let triggeredPositive = false;
  let triggeredNegative = false;

  // 1. Periodic regeneration & DoTs at start of round
  const periodicHeal = regenPerTick + existingHeroMods.hotHeal;
  if (periodicHeal > 0 && hHp < heroStats.maxHp) {
    const before = hHp;
    hHp = Math.min(heroStats.maxHp, hHp + periodicHeal);
    const gained = hHp - before;
    if (gained > 0) {
      healedHp += gained;
      notes.push(`реген +${gained} HP`);
    }
  }

  if (existingHeroMods.dotDamage > 0) {
    const dotTaken = Math.min(Math.max(1, hHp - 1), existingHeroMods.dotDamage);
    if (dotTaken > 0) {
      hHp -= dotTaken;
      notes.push(`периодический урон по герою −${dotTaken} HP`);
    }
  }

  let enemyDotDealt = 0;
  if (existingEnemyMods.dotDamage > 0) {
    enemyDotDealt = existingEnemyMods.dotDamage;
    eHp = Math.max(round === 1 ? 1 : 0, eHp - enemyDotDealt);
    notes.push(`эффекты нанесли врагу ${enemyDotDealt} урона`);
  }

  // 2. Hero attack calculation with buffs/debuffs & luck variance
  const heroDmgMult = clampNumber(1 + existingHeroMods.damagePct / 100, 0.45, 2.0);
  const heroDefMult = clampNumber(1 + existingHeroMods.defensePct / 100, 0.45, 2.0);
  const effectiveCrit = clampNumber(heroStats.critChance + existingHeroMods.critFlat, 2, 85);
  const enemyDmgMult = clampNumber(1 + existingEnemyMods.damagePct / 100, 0.45, 2.0);
  const enemyDefMult = clampNumber(1 + existingEnemyMods.defensePct / 100, 0.45, 2.0);

  const heroLuckRoll = randomIntInclusive(84, 118) / 100;
  const glancingChance = clampNumber(
    12 - Math.floor((heroStats.agility + heroStats.intellect) / 6),
    5,
    12
  );
  const strikeRoll = randomIntInclusive(1, 100);
  const isGlancing = round < IDLE_RPG_MAX_BATTLE_TICKS && strikeRoll <= glancingChance;
  const isHeroCrit = !isGlancing && randomIntInclusive(1, 100) <= effectiveCrit;

  const baseHeroRaw = Math.max(
    3,
    heroStats.damage * heroDmgMult - enemy.defense * enemyDefMult * 0.5
  );
  let heroDealt = Math.max(2, Math.round(baseHeroRaw * heroLuckRoll));
  let heroActionDesc: string;

  if (isHeroCrit) {
    heroDealt = Math.max(4, Math.round(heroDealt * 1.65));
    const effectRoll = randomIntInclusive(1, 100);
    if (effectRoll <= 45) {
      nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
        id: 'battle_momentum',
        name: 'Боевой кураж',
        type: 'buff',
        target: 'hero',
        description: '+25% урон, +10% крит',
        remaining_ticks: 2,
        damage_pct: 25,
        crit_flat: 10,
      });
      triggeredPositive = true;
      heroActionDesc = `${heroName} нанёс ${heroDealt} урона (КРИТ! +бафф «Боевой кураж»)`;
    } else if (effectRoll <= 75) {
      const bleedDmg = Math.max(4, Math.round(combat.enemy_max_hp * 0.09));
      nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
        id: 'enemy_bleed',
        name: 'Кровотечение',
        type: 'debuff',
        target: 'enemy',
        description: `−${bleedDmg} HP/тик`,
        remaining_ticks: 2,
        dot_damage: bleedDmg,
      });
      triggeredPositive = true;
      heroActionDesc = `${heroName} нанёс ${heroDealt} урона (КРИТ! на врага: «Кровотечение»)`;
    } else {
      nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
        id: 'armor_sunder',
        name: 'Пробитая броня',
        type: 'debuff',
        target: 'enemy',
        description: '−30% защиты врага',
        remaining_ticks: 2,
        defense_pct: -30,
      });
      triggeredPositive = true;
      heroActionDesc = `${heroName} нанёс ${heroDealt} урона (КРИТ! на врага: «Пробитая броня»)`;
    }
  } else if (isGlancing) {
    heroDealt = Math.max(2, Math.round(heroDealt * 0.45));
    if (randomIntInclusive(1, 100) <= 58) {
      nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
        id: 'off_balance',
        name: 'Потеря ритма',
        type: 'debuff',
        target: 'hero',
        description: '−18% урона',
        remaining_ticks: 2,
        damage_pct: -18,
      });
      triggeredNegative = true;
      heroActionDesc = `${heroName} ударил вскользь: ${heroDealt} урона (неудача → дебафф «Потеря ритма»)`;
    } else {
      nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
        id: 'enemy_frenzy',
        name: 'Хищный азарт',
        type: 'buff',
        target: 'enemy',
        description: '+22% урона врага',
        remaining_ticks: 2,
        damage_pct: 22,
      });
      triggeredNegative = true;
      heroActionDesc = `${heroName} ударил вскользь: ${heroDealt} урона (враг получил бафф «Хищный азарт»)`;
    }
  } else {
    // Normal hit: lucky high roll can stagger or burn the enemy
    if (heroLuckRoll >= 1.1 && randomIntInclusive(1, 100) <= 45) {
      if (heroClassId === 'mage' || heroClassId === 'necromancer' || heroClassId === 'paladin') {
        const burnDmg = Math.max(4, Math.round(combat.enemy_max_hp * 0.08));
        nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
          id: 'arcane_burn',
          name: 'Рунический ожог',
          type: 'debuff',
          target: 'enemy',
          description: `−${burnDmg} HP/тик, −15% защ`,
          remaining_ticks: 2,
          dot_damage: burnDmg,
          defense_pct: -15,
        });
        triggeredPositive = true;
        heroActionDesc = `${heroName} нанёс ${heroDealt} урона (на врага: «Рунический ожог»)`;
      } else {
        nextEnemyEffects = upsertCombatEffect(nextEnemyEffects, {
          id: 'enemy_stagger',
          name: 'Ошеломление',
          type: 'debuff',
          target: 'enemy',
          description: '−25% урона врага',
          remaining_ticks: 2,
          damage_pct: -25,
        });
        triggeredPositive = true;
        heroActionDesc = `${heroName} нанёс ${heroDealt} урона (на врага: «Ошеломление»)`;
      }
    } else {
      heroActionDesc = `${heroName} нанёс ${heroDealt} урона`;
    }
  }

  // Decisive 8th-tick clash surge to guarantee every battle finishes within 2–8 ticks
  let decisiveEnd = false;
  if (round >= IDLE_RPG_MAX_BATTLE_TICKS) {
    heroDealt = Math.round(heroDealt * 1.45);
    decisiveEnd = true;
  }

  eHp -= heroDealt;

  // 2b. Active party companions strike or support alongside the hero
  const companionActions: RpgCompanionCombatActionDTO[] = [];
  for (const comp of partyCompanions) {
    if (comp.hp <= 0) continue;
    const isHealerClass = comp.class_id === 'paladin' || comp.class_id === 'mage';
    if (isHealerClass && hHp < heroStats.maxHp * 0.78 && randomIntInclusive(1, 100) <= 40) {
      const healAmt = Math.max(5, Math.round(heroStats.maxHp * 0.1 + comp.intellect * 0.45));
      const before = hHp;
      hHp = Math.min(heroStats.maxHp, hHp + healAmt);
      const gained = hHp - before;
      if (gained > 0) {
        healedHp += gained;
        triggeredPositive = true;
        companionActions.push({ npc_id: comp.npc_id, name: comp.name, kind: 'heal', amount: gained });
        notes.push(`${comp.name} +${gained} HP`);
        continue;
      }
    }
    if (eHp > 0) {
      const compLuck = randomIntInclusive(85, 115) / 100;
      const baseCompDmg = Math.max(
        2,
        (comp.damage - enemy.defense * enemyDefMult * 0.42) * 0.58
      );
      const compCrit = randomIntInclusive(1, 100) <= clampNumber(comp.critChance, 5, 50);
      const dealt = Math.max(2, Math.round(baseCompDmg * compLuck * (compCrit ? 1.5 : 1)));
      eHp -= dealt;
      companionActions.push({
        npc_id: comp.npc_id,
        name: comp.name,
        kind: compCrit ? 'crit' : 'attack',
        amount: dealt,
      });
      notes.push(`${comp.name}: ${dealt}${compCrit ? ' КРИТ' : ''}`);
    }
  }

  // Guarantee minimum 2 ticks per battle (enemy clings on at round 1)
  let clungOnFirstTick = false;
  if (round < IDLE_RPG_MIN_BATTLE_TICKS && eHp <= 0) {
    eHp = Math.max(1, Math.round(combat.enemy_max_hp * 0.14));
    clungOnFirstTick = true;
  }

  // If still alive on final 8th round and hero is ahead by HP%, hero lands the finisher
  if (decisiveEnd && eHp > 0) {
    const heroRatio = hHp / Math.max(1, heroStats.maxHp);
    const enemyRatio = eHp / Math.max(1, combat.enemy_max_hp);
    if (heroRatio >= enemyRatio * 0.85) {
      heroDealt += eHp;
      eHp = 0;
      heroActionDesc = `${heroName} нанёс решающий удар на ${heroDealt} урона`;
    }
  }

  if (lifestealPct > 0 && heroDealt > 0 && hHp < heroStats.maxHp) {
    const stolen = Math.max(1, Math.round((heroDealt * lifestealPct) / 100));
    const before = hHp;
    hHp = Math.min(heroStats.maxHp, hHp + stolen);
    const gained = hHp - before;
    if (gained > 0) {
      healedHp += gained;
      notes.push(`вампиризм +${gained} HP`);
    }
  }

  const nextCombatBase: RpgActiveCombatDTO = {
    ...combat,
    enemy_hp: Math.max(0, eHp),
    round,
    hero_effects: nextHeroEffects,
    enemy_effects: nextEnemyEffects,
    last_companion_actions: companionActions,
  };

  const prefix = `[Тик ${round} · ${enemy.name}]`;
  const notesSuffix = notes.length > 0 ? ` (${notes.join(', ')})` : '';

  if (eHp <= 0) {
    return {
      outcome: 'victory',
      nextHeroHp: Math.max(1, hHp),
      healedHp,
      fatigueRestored,
      combat: { ...nextCombatBase, enemy_hp: 0 },
      logKind: triggeredPositive ? 'buff' : 'combat',
      logText: `${prefix} ${heroActionDesc}${notesSuffix} — враг повержен!`,
    };
  }

  // 3. Enemy counterattack (only if enemy survived this tick)
  const dodgeChance = clampNumber(
    10 + Math.floor(heroStats.agility * 0.65 + heroStats.defense * 0.25),
    10,
    32
  );
  const enemyCritChance = enemy.isBoss ? 20 : 14;
  const enemyLuckRoll = randomIntInclusive(85, 116) / 100;
  const baseEnemyRaw = Math.max(
    2,
    (enemy.damage * enemyDmgMult - heroStats.defense * heroDefMult * 0.52) * 0.58
  );

  let enemyActionDesc: string;
  if (!decisiveEnd && randomIntInclusive(1, 100) <= dodgeChance) {
    // Successful evasion/parry -> 0 damage + Hero buff
    if (randomIntInclusive(1, 100) <= 55) {
      const hotAmt = Math.max(5, Math.round(heroStats.maxHp * 0.06));
      nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
        id: 'second_wind',
        name: 'Второе дыхание',
        type: 'buff',
        target: 'hero',
        description: `+25% защ, +${hotAmt} HP/тик, +4 уст.`,
        remaining_ticks: 2,
        defense_pct: 25,
        hot_heal: hotAmt,
      });
      fatigueRestored += 4;
      triggeredPositive = true;
      enemyActionDesc = `${heroName} уклонился (0 урона → бафф «Второе дыхание», +4 уст.)`;
    } else {
      nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
        id: 'counter_stance',
        name: 'Контратака',
        type: 'buff',
        target: 'hero',
        description: '+22% урон, +12% крит',
        remaining_ticks: 2,
        damage_pct: 22,
        crit_flat: 12,
      });
      triggeredPositive = true;
      enemyActionDesc = `${heroName} парировал удар (0 урона → бафф «Контратака»)`;
    }
  } else {
    const isEnemyCrit = decisiveEnd || randomIntInclusive(1, 100) <= enemyCritChance;
    let incoming = Math.max(2, Math.round(baseEnemyRaw * enemyLuckRoll));
    if (isEnemyCrit) {
      incoming = Math.max(3, Math.round(incoming * 1.45));
    }

    // If active living companions are present, they can intercept ~35% of enemy strikes
    const livingCompanions = partyCompanions.filter((c) => c.hp > 0);
    if (!decisiveEnd && livingCompanions.length > 0 && randomIntInclusive(1, 100) <= 35) {
      const targetComp = livingCompanions[randomIntInclusive(0, livingCompanions.length - 1)];
      const compIncoming = Math.max(
        2,
        Math.round(
          Math.max(2, (enemy.damage * enemyDmgMult - targetComp.defense * 0.48) * 0.55) *
            enemyLuckRoll *
            (isEnemyCrit ? 1.35 : 1)
        )
      );
      targetComp.hp = Math.max(0, targetComp.hp - compIncoming);
      enemyActionDesc =
        targetComp.hp <= 0
          ? `${enemy.name} выбил из строя спутника «${targetComp.name}» (−${compIncoming} HP)`
          : `${targetComp.name} прикрыл героя и принял ${compIncoming} урона`;
    } else {
      if (decisiveEnd) {
        // On tick 8 if hero lost the HP comparison, enemy finishes the standoff
        incoming = Math.max(incoming, hHp);
      }

      hHp = Math.max(0, hHp - incoming);

      if (isEnemyCrit && hHp > 0) {
        const debuffRoll = randomIntInclusive(1, 100);
        if (debuffRoll <= 40) {
          const bleedDmg = Math.max(3, Math.round(enemy.damage * 0.35));
          nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
            id: 'hero_bleed',
            name: 'Рассечение',
            type: 'debuff',
            target: 'hero',
            description: `−${bleedDmg} HP/тик`,
            remaining_ticks: 2,
            dot_damage: bleedDmg,
          });
          triggeredNegative = true;
          enemyActionDesc = `${enemy.name} ответил сильным ударом на ${incoming} урона (дебафф «Рассечение»)`;
        } else if (debuffRoll <= 75) {
          nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
            id: 'hero_daze',
            name: 'Оглушение',
            type: 'debuff',
            target: 'hero',
            description: '−22% защ, −10% крит',
            remaining_ticks: 2,
            defense_pct: -22,
            crit_flat: -10,
          });
          triggeredNegative = true;
          enemyActionDesc = `${enemy.name} ответил сильным ударом на ${incoming} урона (дебафф «Оглушение»)`;
        } else {
          nextHeroEffects = upsertCombatEffect(nextHeroEffects, {
            id: 'hero_weakness',
            name: 'Слабость',
            type: 'debuff',
            target: 'hero',
            description: '−20% урона',
            remaining_ticks: 2,
            damage_pct: -20,
          });
          triggeredNegative = true;
          enemyActionDesc = `${enemy.name} ответил сильным ударом на ${incoming} урона (дебафф «Слабость»)`;
        }
      } else {
        enemyActionDesc = `${enemy.name} ответил на ${incoming} урона`;
      }
    }
  }

  const finalCombat: RpgActiveCombatDTO = {
    ...nextCombatBase,
    hero_effects: nextHeroEffects,
    enemy_effects: nextEnemyEffects,
  };

  const clungSuffix = clungOnFirstTick ? ', враг едва устоял' : '';
  const hpStatus = `HP врага: ${eHp}/${combat.enemy_max_hp}`;
  const logKind: 'combat' | 'buff' | 'debuff' =
    triggeredNegative && !triggeredPositive
      ? 'debuff'
      : triggeredPositive && !triggeredNegative
        ? 'buff'
        : 'combat';

  if (hHp <= 0) {
    return {
      outcome: 'defeat',
      nextHeroHp: 0,
      healedHp,
      fatigueRestored,
      combat: finalCombat,
      logKind: 'debuff',
      logText: `${prefix} ${heroActionDesc}; ${enemyActionDesc} — герой выбит из строя!`,
    };
  }

  return {
    outcome: 'ongoing',
    nextHeroHp: hHp,
    healedHp,
    fatigueRestored,
    combat: finalCombat,
    logKind,
    logText: `${prefix} ${heroActionDesc}${clungSuffix}; ${enemyActionDesc}${notesSuffix} · ${hpStatus}.`,
  };
}

/**
 * Processes server-authoritative idle ticks since `last_tick_at_ms`.
 * Must be invoked inside an IMMEDIATE transaction.
 */
function settleIdleTicksInTx(
  db: AppDatabase,
  hero: HeroRow,
  nowMs: number
): { hero: HeroRow; report: IdleSummaryReportDTO | null } {
  const settings = getIdleRpgFatigueSettings(db);
  const inventory = listRawInventory(db, hero.user_id);
  const equipped = getEquippedTemplates(inventory);
  const activeBackstoryId = getEffectiveBackstoryId(hero);
  const heldTalismanIds = parseTalismanIds(hero.held_talismans_json);
  const activeBuffs = parseActiveFatigueBuffs(hero.fatigue_buffs_json, nowMs);
  const buffBonus = activeBuffs.reduce((acc, b) => acc + b.max_fatigue_bonus, 0);

  let computed = computeHeroStats(
    hero.level,
    equipped,
    activeBackstoryId,
    heldTalismanIds,
    settings.base_fatigue,
    buffBonus
  );

  // 1. Handle active sleep completion or ongoing sleep first (real-time clock)
  if (typeof hero.sleep_ends_at_ms === 'number') {
    if (nowMs >= hero.sleep_ends_at_ms) {
      const wokenLogs = appendLog(
        parseLog(hero.log_json),
        'system',
        `Герой выспался в городе! Усталость полностью снята (0/${computed.stats.maxFatigue}), здоровье (${computed.stats.maxHp}/${computed.stats.maxHp} HP) восстановлено.`
      );
      const sleepWorld = getEldoriaWorldRegistry(db);
      const sleepCompanions = buildCompanionList(
        db,
        hero.user_id,
        hero.level,
        inventory,
        sleepWorld,
        settings.base_fatigue
      );
      for (const comp of sleepCompanions) {
        db.prepare(
          `UPDATE idle_rpg_companions SET hp = ?, updated_at = datetime('now') WHERE user_id = ? AND npc_id = ?`
        ).run(comp.max_hp, hero.user_id, comp.npc_id);
      }
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET hp = ?, fatigue = 0, sleep_started_at_ms = NULL, sleep_ends_at_ms = NULL,
             sleep_start_fatigue = NULL, sleep_start_hp = NULL,
             fatigue_buffs_json = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = NULL,
             updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        computed.stats.maxHp,
        serializeFatigueBuffs(activeBuffs),
        nowMs,
        JSON.stringify(wokenLogs),
        hero.user_id
      );
      const updatedHero = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(hero.user_id) as HeroRow;
      return {
        hero: updatedHero,
        report: {
          ticks_processed: 0,
          elapsed_seconds: 0,
          battles_won: 0,
          battles_lost: 0,
          xp_gained: 0,
          gold_gained: 0,
          items_found: [],
          healed_hp: Math.max(0, computed.stats.maxHp - (hero.sleep_start_hp ?? hero.hp)),
          retreated_to_town: false,
          woke_up_from_sleep: true,
        },
      };
    }

    // Still sleeping: freeze combat/idle ticks and keep timestamp fresh
    if (nowMs - hero.last_tick_at_ms >= IDLE_RPG_TICK_INTERVAL_MS) {
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET last_tick_at_ms = ?, fatigue_buffs_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(nowMs, serializeFatigueBuffs(activeBuffs), hero.user_id);
      const updatedHero = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(hero.user_id) as HeroRow;
      return { hero: updatedHero, report: null };
    }
    return { hero, report: null };
  }

  // Ensure legacy heroes without a fatigue value get initialized cleanly to 0 (rested)
  let fatigue =
    hero.fatigue === null || hero.fatigue === undefined
      ? 0
      : clampNumber(hero.fatigue, 0, computed.stats.maxFatigue);

  const elapsedMs = Math.max(0, nowMs - hero.last_tick_at_ms);
  const rawTicks = Math.floor(elapsedMs / IDLE_RPG_TICK_INTERVAL_MS);
  if (rawTicks <= 0) {
    if (hero.fatigue === null || hero.fatigue === undefined || hero.fatigue !== fatigue) {
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET fatigue = ?, fatigue_buffs_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(fatigue, serializeFatigueBuffs(activeBuffs), hero.user_id);
      const updatedHero = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(hero.user_id) as HeroRow;
      return { hero: updatedHero, report: null };
    }
    return { hero, report: null };
  }

  const world = getEldoriaWorldRegistry(db);
  const ticksToRun = Math.min(rawTicks, IDLE_RPG_MAX_OFFLINE_TICKS);
  const location = world.getLocationById(hero.location_id);

  let level = hero.level;
  let xp = hero.xp;
  let hp = Math.min(hero.hp, computed.stats.maxHp);
  let gold = hero.gold;
  let battlesWonTotal = hero.battles_won;
  let locationId = location.id;
  let logs = parseLog(hero.log_json);
  let inBattleArena = location.type === 'hostile' && Boolean(hero.in_battle_arena);
  if (inBattleArena && location.raidRequiredCompletedQuestId) {
    const raidUnlocked = db
      .prepare(
        `SELECT 1 FROM idle_rpg_quests
         WHERE user_id = ? AND quest_id = ? AND status = 'completed'
         LIMIT 1`
      )
      .get(hero.user_id, location.raidRequiredCompletedQuestId);
    if (!raidUnlocked) {
      inBattleArena = false;
    }
  }
  let locationArenaId = hero.location_arena_id ?? null;
  let activeCombat = inBattleArena ? parseActiveCombat(hero.active_combat_json, world) : null;

  const partyDtos = buildCompanionList(
    db,
    hero.user_id,
    level,
    inventory,
    world,
    settings.base_fatigue
  );
  const partyActors: CompanionCombatActor[] = partyDtos.map((c) => ({
    npc_id: c.npc_id,
    name: c.name,
    class_id: c.class_id,
    hp: c.hp,
    max_hp: c.max_hp,
    damage: c.stats.damage,
    defense: c.stats.defense,
    critChance: c.stats.critChance,
    intellect: c.stats.intellect,
  }));

  const heroDisplayName = hero.character_name || computed.classInfo.name;

  let battlesWon = 0;
  let battlesLost = 0;
  let xpGained = 0;
  let goldGained = 0;
  let healedHp = 0;
  let retreatedToTown = false;
  let exhaustedInCombat = false;
  const itemsFound: EquipmentTemplate[] = [];
  let bagCount = inventory.length;

  const activeQuestsForLocation = db
    .prepare(
      `SELECT quest_id, kills_done FROM idle_rpg_quests
       WHERE user_id = ? AND status = 'active'`
    )
    .all(hero.user_id) as Array<{ quest_id: string; kills_done: number }>;

  const questKillIncrements = new Map<string, number>();

  const applyIdleFatigueRecovery = (idleTicks: number): number => {
    const idleFloor = Math.floor(
      (computed.stats.maxFatigue * Math.max(0, 100 - settings.idle_recovery_cap_pct)) / 100
    );
    if (
      idleTicks <= 0 ||
      settings.idle_recovery_per_tick <= 0 ||
      settings.idle_recovery_cap_pct <= 0 ||
      fatigue <= idleFloor
    ) {
      return 0;
    }
    const beforeFatigue = fatigue;
    fatigue = Math.max(idleFloor, fatigue - settings.idle_recovery_per_tick * idleTicks);
    return Math.max(0, beforeFatigue - fatigue);
  };

  if (location.type === 'peaceful') {
    inBattleArena = false;
    activeCombat = null;
    const fatigueRecoveredIdle = applyIdleFatigueRecovery(ticksToRun);
    if (fatigue < computed.stats.maxFatigue) {
      const goldPerTick = location.peacefulGoldPerTick ?? 4;
      const healPerTick = location.peacefulHealPerTick ?? 18;
      const totalGold = goldPerTick * ticksToRun;
      const beforeHp = hp;
      hp = Math.min(computed.stats.maxHp, hp + healPerTick * ticksToRun);
      healedHp = Math.max(0, hp - beforeHp);
      for (const comp of partyActors) {
        comp.hp = Math.min(comp.max_hp, comp.hp + healPerTick * ticksToRun);
      }
      gold += totalGold;
      goldGained = totalGold;
      if (ticksToRun >= 3) {
        logs = appendLog(
          logs,
          'travel',
          `Дозор в «${location.name}»: получено +${totalGold} з.${healedHp > 0 ? `, восстановлено +${healedHp} HP` : ''}${fatigueRecoveredIdle > 0 ? `, передышка −${fatigueRecoveredIdle} уст.` : ''}.`
        );
      }
    } else if (fatigueRecoveredIdle > 0 && ticksToRun >= 3) {
      logs = appendLog(
        logs,
        'buff',
        `Передышка в «${location.name}»: снято −${fatigueRecoveredIdle} уст. (нижний порог простоя ${Math.max(0, 100 - settings.idle_recovery_cap_pct)}%).`
      );
    }
  } else if (!inBattleArena) {
    // Standing on the general hostile location outside a battle arena: combat does NOT run automatically.
    activeCombat = null;
  } else {
    const enemies = location.enemyIds
      .map((id) => world.enemyMap[id])
      .filter((e): e is EnemyDefinition => Boolean(e));

    // Discard stale active combat if its enemy doesn't belong to this location
    if (activeCombat && !location.enemyIds.includes(activeCombat.enemy_id)) {
      activeCombat = null;
    }

    if (enemies.length === 0) {
      inBattleArena = false;
      activeCombat = null;
      applyIdleFatigueRecovery(ticksToRun);
    }

    // Keep detailed per-tick battle logs for live ticks and the last 16 ticks of offline bursts
    const detailedLogStartIndex = Math.max(0, ticksToRun - 16);

    for (let t = 0; t < ticksToRun; t++) {
      if (enemies.length === 0) break;

      if (!activeCombat) {
        if (fatigue >= computed.stats.maxFatigue) {
          exhaustedInCombat = true;
          const exhaustedNotice =
            'Шкала усталости заполнена — герой больше не может сражаться. Покиньте арену и отправляйтесь в мирный город для отдыха.';
          if (logs[0]?.text !== exhaustedNotice) {
            logs = appendLog(logs, 'debuff', exhaustedNotice);
          }
          break;
        }
        const nextEnemy = pickLocationEnemy(enemies);
        activeCombat = createCombatEncounter(nextEnemy);
        fatigue = addFatigue(fatigue, settings.battle_cost, computed.stats.maxFatigue);
      }

      const enemy = world.enemyMap[activeCombat.enemy_id];
      if (!enemy) {
        activeCombat = null;
        continue;
      }

      const tickResult = resolveCombatTick(
        activeCombat,
        enemy,
        heroDisplayName,
        computed.classInfo.id,
        computed.stats,
        hp,
        computed.classInfo.bonuses.lifestealPct ?? 0,
        computed.classInfo.bonuses.regenPerTick ?? 0,
        partyActors
      );

      healedHp += tickResult.healedHp;
      if (tickResult.fatigueRestored > 0) {
        fatigue = Math.max(0, fatigue - tickResult.fatigueRestored);
      }
      const shouldLogDetail = t >= detailedLogStartIndex;

      if (shouldLogDetail) {
        logs = appendLog(logs, tickResult.logKind, tickResult.logText);
      }

      if (tickResult.outcome === 'ongoing') {
        hp = tickResult.nextHeroHp;
        activeCombat = tickResult.combat;
      } else if (tickResult.outcome === 'victory') {
        const ticksTaken = tickResult.combat.round;
        battlesWon += 1;
        battlesWonTotal += 1;
        hp = tickResult.nextHeroHp;
        activeCombat = null;

        const g = randomIntInclusive(enemy.goldMin, enemy.goldMax);
        gold += g;
        goldGained += g;
        xp += enemy.xpReward;
        xpGained += enemy.xpReward;

        if (shouldLogDetail) {
          logs = appendLog(
            logs,
            'combat',
            `Победа над «${enemy.name}» за ${formatTickCountRu(ticksTaken)}! +${enemy.xpReward} XP, +${g} з.${
              settings.battle_cost > 0 ? ` (+${settings.battle_cost} уст. за бой)` : ''
            }`
          );
        }

        // Track quest kill objectives for this location or specific enemy
        for (const aq of activeQuestsForLocation) {
          const qDef = world.getQuestById(aq.quest_id);
          const matchesLoc =
            !qDef?.requiredBattleLocationId || qDef.requiredBattleLocationId === locationId;
          const matchesEnemy = !qDef?.requiredEnemyId || qDef.requiredEnemyId === enemy.id;
          if (
            qDef &&
            qDef.requiredKills &&
            matchesLoc &&
            matchesEnemy &&
            aq.kills_done + (questKillIncrements.get(aq.quest_id) ?? 0) < qDef.requiredKills
          ) {
            questKillIncrements.set(aq.quest_id, (questKillIncrements.get(aq.quest_id) ?? 0) + 1);
          }
        }

        // Level up check
        const lv = applyLevelUps(level, xp);
        if (lv.levelsGained > 0) {
          level = lv.level;
          xp = lv.xp;
          computed = computeHeroStats(
            level,
            equipped,
            activeBackstoryId,
            heldTalismanIds,
            settings.base_fatigue,
            buffBonus
          );
          hp = computed.stats.maxHp;
          for (const comp of partyActors) {
            comp.hp = comp.max_hp;
          }
          logs = appendLog(logs, 'level', `Уровень повышен! Теперь вы ${level}-го уровня.`);
        }

        // Loot roll
        if (
          enemy.lootPoolIds.length > 0 &&
          bagCount < IDLE_RPG_MAX_INVENTORY_SIZE &&
          randomIntInclusive(1, 1000) <= Math.round(enemy.dropChance * 1000)
        ) {
          const dropId = enemy.lootPoolIds[randomIntInclusive(0, enemy.lootPoolIds.length - 1)];
          const dropped = addRpgItemToInventory(db, hero.user_id, dropId, null);
          if (dropped) {
            bagCount += 1;
            itemsFound.push(dropped);
            logs = appendLog(logs, 'loot', `Добыча с «${enemy.name}»: ${dropped.name}!`);
          }
        }

        // Camp recovery between encounters so heroes and companions sustain multi-tick fights cleanly
        const postFightHeal = Math.max(6, Math.round(computed.stats.maxHp * 0.2));
        const beforePostHeal = hp;
        hp = Math.min(computed.stats.maxHp, hp + postFightHeal);
        healedHp += Math.max(0, hp - beforePostHeal);
        for (const comp of partyActors) {
          const compHeal = Math.max(6, Math.round(comp.max_hp * 0.25));
          comp.hp = comp.hp <= 0
            ? Math.max(10, Math.round(comp.max_hp * 0.3))
            : Math.min(comp.max_hp, comp.hp + compHeal);
        }
      } else {
        battlesLost += 1;
        retreatedToTown = true;
        inBattleArena = false;
        locationArenaId = null;
        activeCombat = null;
        locationId = 'oakshield_citadel';
        hp = Math.max(15, Math.round(computed.stats.maxHp * 0.55));
        for (const comp of partyActors) {
          comp.hp = Math.max(12, Math.round(comp.max_hp * 0.6));
        }
        logs = appendLog(
          logs,
          'debuff',
          `«${enemy.name}» оказался слишком силён — герой отступил в Крепость Дубовый Щит для передышки.`
        );
        break;
      }
    }

    if (ticksToRun >= 3 && battlesWon > 0) {
      logs = appendLog(
        logs,
        'combat',
        `Итоги похода в «${location.name}»: побед ${battlesWon}, +${xpGained} XP, +${goldGained} з.${
          itemsFound.length > 0 ? `, трофеев: ${itemsFound.length}` : ''
        }.`
      );
    }
  }

  for (const comp of partyActors) {
    db.prepare(
      `UPDATE idle_rpg_companions
       SET hp = ?, updated_at = datetime('now')
       WHERE user_id = ? AND npc_id = ?`
    ).run(Math.max(0, Math.min(comp.max_hp, Math.round(comp.hp))), hero.user_id, comp.npc_id);
  }

  for (const [questId, inc] of questKillIncrements.entries()) {
    db.prepare(
      `UPDATE idle_rpg_quests
       SET kills_done = kills_done + ?, updated_at = datetime('now')
       WHERE user_id = ? AND quest_id = ? AND status = 'active'`
    ).run(inc, hero.user_id, questId);
  }

  // Advance timestamp cleanly preserving partial tick remainder if live, or snapping to now if capped
  const nextLastTickMs =
    rawTicks > IDLE_RPG_MAX_OFFLINE_TICKS
      ? nowMs
      : hero.last_tick_at_ms + ticksToRun * IDLE_RPG_TICK_INTERVAL_MS;

  db.prepare(
    `UPDATE idle_rpg_heroes
     SET level = ?, xp = ?, hp = ?, fatigue = ?, fatigue_buffs_json = ?, gold = ?, location_id = ?,
         battles_won = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = ?,
         in_battle_arena = ?, location_arena_id = ?,
         updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    level,
    xp,
    hp,
    fatigue,
    serializeFatigueBuffs(activeBuffs),
    gold,
    locationId,
    battlesWonTotal,
    nextLastTickMs,
    JSON.stringify(logs),
    activeCombat ? JSON.stringify(activeCombat) : null,
    inBattleArena ? 1 : 0,
    locationArenaId,
    hero.user_id
  );

  const updatedHero = db
    .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
    .get(hero.user_id) as HeroRow;

  const report: IdleSummaryReportDTO = {
    ticks_processed: ticksToRun,
    elapsed_seconds: Math.round(elapsedMs / 1000),
    battles_won: battlesWon,
    battles_lost: battlesLost,
    xp_gained: xpGained,
    gold_gained: goldGained,
    items_found: itemsFound,
    healed_hp: healedHp,
    retreated_to_town: retreatedToTown,
    exhausted_in_combat: exhaustedInCombat,
  };

  return { hero: updatedHero, report };
}

interface NpcPlacementRow {
  user_id: number;
  npc_id: string;
  location_id: string;
  zone_id: string | null;
  greeting_override: string | null;
  source: 'manual' | 'quest';
  source_quest_id: string | null;
  updated_at: string;
}

function getUserNpcPlacements(
  db: AppDatabase,
  userId: number
): Record<string, NpcPlacementDTO> {
  const rows = db
    .prepare(
      `SELECT npc_id, location_id, zone_id, greeting_override, source, source_quest_id, updated_at
       FROM idle_rpg_npc_placements
       WHERE user_id = ?`
    )
    .all(userId) as NpcPlacementRow[];

  const map: Record<string, NpcPlacementDTO> = {};
  for (const row of rows) {
    map[row.npc_id] = {
      npc_id: row.npc_id,
      location_id: row.location_id,
      zone_id: row.zone_id ?? null,
      greeting_override: row.greeting_override ?? null,
      source: row.source === 'quest' ? 'quest' : 'manual',
      source_quest_id: row.source_quest_id ?? null,
      updated_at: row.updated_at,
    };
  }
  return map;
}

interface NpcHomeRow {
  npc_id: string;
  home_location_id: string;
  home_zone_id: string | null;
  greeting_override: string | null;
  source_quest_id: string | null;
  updated_at: string;
}

function getUserNpcHomes(
  db: AppDatabase,
  userId: number
): Record<string, NpcHomeDTO> {
  const rows = db
    .prepare(
      `SELECT npc_id, home_location_id, home_zone_id, greeting_override, source_quest_id, updated_at
       FROM idle_rpg_npc_homes
       WHERE user_id = ?`
    )
    .all(userId) as NpcHomeRow[];

  const map: Record<string, NpcHomeDTO> = {};
  for (const row of rows) {
    map[row.npc_id] = {
      npc_id: row.npc_id,
      home_location_id: row.home_location_id,
      home_zone_id: row.home_zone_id ?? null,
      greeting_override: row.greeting_override ?? null,
      source_quest_id: row.source_quest_id ?? null,
      updated_at: row.updated_at,
    };
  }
  return map;
}

interface NpcJourneyRow {
  npc_id: string;
  from_location_id: string;
  from_zone_id: string | null;
  to_location_id: string;
  to_zone_id: string | null;
  started_at_ms: number;
}

function getUserNpcJourneys(
  db: AppDatabase,
  userId: number
): Record<string, NpcJourneyDTO> {
  const rows = db
    .prepare(
      `SELECT npc_id, from_location_id, from_zone_id, to_location_id, to_zone_id, started_at_ms
       FROM idle_rpg_npc_journeys
       WHERE user_id = ?`
    )
    .all(userId) as NpcJourneyRow[];

  const map: Record<string, NpcJourneyDTO> = {};
  for (const row of rows) {
    map[row.npc_id] = {
      npc_id: row.npc_id,
      from_location_id: row.from_location_id,
      from_zone_id: row.from_zone_id ?? null,
      to_location_id: row.to_location_id,
      to_zone_id: row.to_zone_id ?? null,
      started_at_ms: row.started_at_ms,
    };
  }
  return map;
}

function upsertNpcJourneyInTx(
  db: AppDatabase,
  userId: number,
  npcId: string,
  fromLocationId: string,
  fromZoneId: string | null,
  toLocationId: string,
  toZoneId: string | null,
  startedAtMs: number
): void {
  if (fromLocationId === toLocationId && (fromZoneId ?? null) === (toZoneId ?? null)) {
    db.prepare('DELETE FROM idle_rpg_npc_journeys WHERE user_id = ? AND npc_id = ?').run(
      userId,
      npcId
    );
    return;
  }
  db.prepare(
    `INSERT INTO idle_rpg_npc_journeys (
       user_id, npc_id, from_location_id, from_zone_id, to_location_id, to_zone_id, started_at_ms, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, npc_id) DO UPDATE SET
       from_location_id = excluded.from_location_id,
       from_zone_id = excluded.from_zone_id,
       to_location_id = excluded.to_location_id,
       to_zone_id = excluded.to_zone_id,
       started_at_ms = excluded.started_at_ms,
       updated_at = datetime('now')`
  ).run(userId, npcId, fromLocationId, fromZoneId ?? null, toLocationId, toZoneId ?? null, startedAtMs);
}

function buildUserNpcRuntimeMap(
  db: AppDatabase,
  userId: number,
  world: EldoriaWorldRegistry,
  heroLevel: number,
  nowMs: number,
  placements?: Record<string, NpcPlacementDTO>,
  homes?: Record<string, NpcHomeDTO>,
  journeys?: Record<string, NpcJourneyDTO>
): Record<string, NpcRuntimeLocationDTO> {
  const resolvedPlacements = placements ?? getUserNpcPlacements(db, userId);
  const resolvedHomes = homes ?? getUserNpcHomes(db, userId);
  const resolvedJourneys = journeys ?? getUserNpcJourneys(db, userId);
  const todayKey = getTodayDateKey();

  const questRows = db
    .prepare('SELECT quest_id, status, stage_id, kills_done, progress_json, accepted_at, completed_date FROM idle_rpg_quests WHERE user_id = ?')
    .all(userId) as Array<{
      quest_id: string;
      status: string;
      stage_id: string;
      kills_done: number;
      progress_json?: string | null;
      accepted_at: string;
      completed_date?: string | null;
    }>;

  const activeQuests: ActiveQuestProgressDTO[] = [];
  const completedQuestIds: string[] = [];
  const dailyCompletedQuestIds: string[] = [];

  for (const qRow of questRows) {
    const qDef = world.getQuestById(qRow.quest_id);
    if (!qDef) continue;
    if (qRow.status === 'active') {
      const progress = parseQuestProgress(qRow.progress_json);
      activeQuests.push({
        quest_id: qRow.quest_id,
        stage_id: qRow.stage_id,
        kills_done: qRow.kills_done,
        kills_required: qDef.requiredKills ?? 0,
        visited_location_ids: progress.visited_location_ids,
        talked_npc_ids: progress.talked_npc_ids,
        skirmish_completed: Boolean(progress.skirmish_completed),
        rested_to_zero: Boolean(progress.rested_to_zero),
        accepted_at: qRow.accepted_at,
        last_outcome: null,
      });
    } else if (qRow.status === 'completed') {
      if (qDef.repeatableDaily) {
        if (qRow.completed_date === todayKey) {
          dailyCompletedQuestIds.push(qRow.quest_id);
        }
      } else {
        completedQuestIds.push(qRow.quest_id);
      }
    }
  }

  const companionRows = db
    .prepare('SELECT npc_id FROM idle_rpg_companions WHERE user_id = ?')
    .all(userId) as Array<{ npc_id: string }>;

  return computeNpcRuntimeMap({
    npcs: world.npcs,
    locations: world.locations,
    locationMap: world.locationMap,
    quests: world.quests,
    heroLevel,
    activeQuests,
    completedQuestIds,
    dailyCompletedQuestIds,
    placements: resolvedPlacements,
    homes: resolvedHomes,
    journeys: resolvedJourneys,
    companionIds: companionRows.map((c) => c.npc_id),
    nowMs,
    userId,
  });
}

function resolveEffectiveNpcLocation(
  world: EldoriaWorldRegistry,
  placements: Record<string, NpcPlacementDTO>,
  npcId: string,
  npcRuntime?: Record<string, NpcRuntimeLocationDTO>
): { locationId: string; zoneId: string | null } | null {
  const npc = world.npcMap[npcId];
  if (!npc) return null;
  const placement = placements[npcId];
  if (placement && world.getLocationByIdStrict(placement.location_id)) {
    return {
      locationId: placement.location_id,
      zoneId: placement.zone_id ?? null,
    };
  }
  const rt = npcRuntime?.[npcId];
  if (rt && world.getLocationByIdStrict(rt.location_id)) {
    return {
      locationId: rt.location_id,
      zoneId: rt.zone_id ?? null,
    };
  }
  return {
    locationId: npc.homeLocationId ?? npc.locationId,
    zoneId: npc.homeZoneId ?? npc.zoneId ?? null,
  };
}

function applyQuestNpcMovesInTx(
  db: AppDatabase,
  userId: number,
  world: EldoriaWorldRegistry,
  moves: readonly QuestNpcMoveAction[] | undefined,
  questId: string,
  logs: RpgLogEntryDTO[],
  nowMs = Date.now()
): RpgLogEntryDTO[] {
  if (!moves || moves.length === 0) return logs;
  let nextLogs = logs;
  const homes = getUserNpcHomes(db, userId);
  const placements = getUserNpcPlacements(db, userId);
  const heroRow = db
    .prepare('SELECT level FROM idle_rpg_heroes WHERE user_id = ?')
    .get(userId) as { level: number } | undefined;
  const currentRuntime = buildUserNpcRuntimeMap(
    db,
    userId,
    world,
    heroRow?.level ?? 1,
    nowMs,
    placements,
    homes
  );

  for (const move of moves) {
    const npc = world.npcMap[move.npcId];
    if (!npc) continue;
    const curLocId = currentRuntime[npc.id]?.location_id ?? npc.homeLocationId ?? npc.locationId;
    const curZoneId = currentRuntime[npc.id]?.zone_id ?? npc.homeZoneId ?? npc.zoneId ?? null;

    if (move.locationId === null) {
      const deleted = db
        .prepare('DELETE FROM idle_rpg_npc_placements WHERE user_id = ? AND npc_id = ?')
        .run(userId, npc.id);
      if (deleted.changes > 0) {
        const home = resolveNpcHome(npc, homes, world.locationMap);
        upsertNpcJourneyInTx(
          db,
          userId,
          npc.id,
          curLocId,
          curZoneId,
          home.locationId,
          home.zoneId,
          nowMs
        );
        const homeLoc = world.getLocationByIdStrict(home.locationId);
        const homeLocName = homeLoc?.name ?? home.locationId;
        const homeZoneObj = home.zoneId
          ? homeLoc?.zones?.find((z) => z.id === home.zoneId)
          : undefined;
        const homeZoneLabel = homeZoneObj ? ` (${homeZoneObj.name})` : '';
        nextLogs = appendLog(
          nextLogs,
          'travel',
          `«${npc.name}» отправился обратно в базовую локацию «${homeLocName}»${homeZoneLabel}.`
        );
      }
      continue;
    }

    const destLoc = world.getLocationByIdStrict(move.locationId);
    if (!destLoc) continue;

    let resolvedZoneId: string | null = null;
    let zoneLabel = '';
    if (move.zoneId && destLoc.zones?.some((z) => z.id === move.zoneId)) {
      resolvedZoneId = move.zoneId;
      const zObj = destLoc.zones.find((z) => z.id === move.zoneId);
      if (zObj) zoneLabel = ` (${zObj.name})`;
    }

    const greetingOverride =
      typeof move.greeting === 'string' && move.greeting.trim()
        ? move.greeting.trim().slice(0, 600)
        : null;

    // Quest scenes teleport summoned NPCs directly into the target location/zone
    // instead of making them walk across intermediate locations mid-dialogue.
    db.prepare('DELETE FROM idle_rpg_npc_journeys WHERE user_id = ? AND npc_id = ?').run(
      userId,
      npc.id
    );

    if (move.setAsHome) {
      db.prepare(
        `INSERT INTO idle_rpg_npc_homes (
           user_id, npc_id, home_location_id, home_zone_id, greeting_override, source_quest_id, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id, npc_id) DO UPDATE SET
           home_location_id = excluded.home_location_id,
           home_zone_id = excluded.home_zone_id,
           greeting_override = excluded.greeting_override,
           source_quest_id = excluded.source_quest_id,
           updated_at = datetime('now')`
      ).run(userId, npc.id, destLoc.id, resolvedZoneId, greetingOverride, questId);

      // Clear temporary placement since this is now the NPC's persistent base home
      db.prepare('DELETE FROM idle_rpg_npc_placements WHERE user_id = ? AND npc_id = ?').run(
        userId,
        npc.id
      );

      homes[npc.id] = {
        npc_id: npc.id,
        home_location_id: destLoc.id,
        home_zone_id: resolvedZoneId,
        greeting_override: greetingOverride,
        source_quest_id: questId,
        updated_at: new Date().toISOString(),
      };

      nextLogs = appendLog(
        nextLogs,
        'travel',
        `«${npc.name}» сменил базовую локацию и появился в «${destLoc.name}»${zoneLabel}.`
      );
      continue;
    }

    db.prepare(
      `INSERT INTO idle_rpg_npc_placements (
         user_id, npc_id, location_id, zone_id, greeting_override, source, source_quest_id, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'quest', ?, datetime('now'))
       ON CONFLICT(user_id, npc_id) DO UPDATE SET
         location_id = excluded.location_id,
         zone_id = excluded.zone_id,
         greeting_override = excluded.greeting_override,
         source = 'quest',
         source_quest_id = excluded.source_quest_id,
         updated_at = datetime('now')`
    ).run(userId, npc.id, destLoc.id, resolvedZoneId, greetingOverride, questId);

    nextLogs = appendLog(
      nextLogs,
      'travel',
      `«${npc.name}» появился в локации «${destLoc.name}»${zoneLabel}.`
    );
  }

  return nextLogs;
}

function buildStateDto(
  db: AppDatabase,
  hero: HeroRow,
  nowMs: number,
  idleReport: IdleSummaryReportDTO | null
): IdleRpgStateDTO {
  const world = getEldoriaWorldRegistry(db);
  const settings = getIdleRpgFatigueSettings(db);
  const inventory = listRawInventory(db, hero.user_id, world);
  const npcPlacements = getUserNpcPlacements(db, hero.user_id);
  const npcHomes = getUserNpcHomes(db, hero.user_id);
  const npcJourneys = getUserNpcJourneys(db, hero.user_id);
  const normalizedGender: RpgHeroGender = hero.gender === 'female' ? 'female' : 'male';
  const backstory = resolveBackstoryForGender(hero.backstory_id, normalizedGender);
  const heldTalismanIds = parseTalismanIds(hero.held_talismans_json);
  const vaultedTalismanIds = parseTalismanIds(hero.vaulted_talismans_json);
  const { classInfo, stats, activeBuffs, currentFatigue } = resolveHeroFatigueState(
    hero,
    inventory,
    settings,
    nowMs
  );
  const sleeping = isHeroSleeping(hero, nowMs);
  const sleepRemainingMs = sleeping ? Math.max(0, (hero.sleep_ends_at_ms ?? nowMs) - nowMs) : 0;
  const sleepSnap = sleeping
    ? computeSleepSnapshot(hero, stats.maxHp, stats.maxFatigue, nowMs)
    : null;
  const displayedHp = sleepSnap ? sleepSnap.liveHp : Math.min(hero.hp, stats.maxHp);
  const displayedFatigue = sleepSnap ? sleepSnap.liveFatigue : currentFatigue;
  const todayKey = getTodayDateKey();

  const questRows = db
    .prepare('SELECT * FROM idle_rpg_quests WHERE user_id = ?')
    .all(hero.user_id) as QuestRow[];

  const activeQuests: ActiveQuestProgressDTO[] = [];
  const completedQuestIds: string[] = [];
  const dailyCompletedQuestIds: string[] = [];

  for (const qRow of questRows) {
    const qDef = world.getQuestById(qRow.quest_id);
    if (!qDef) continue;
    if (qRow.status === 'active') {
      let parsedOutcome: QuestCheckOutcomeDTO | null = null;
      if (qRow.last_outcome_json) {
        try {
          parsedOutcome = JSON.parse(qRow.last_outcome_json) as QuestCheckOutcomeDTO;
        } catch {
          parsedOutcome = null;
        }
      }
      const progress = parseQuestProgress(qRow.progress_json);
      activeQuests.push({
        quest_id: qRow.quest_id,
        stage_id: qRow.stage_id,
        kills_done: qRow.kills_done,
        kills_required: qDef.requiredKills ?? 0,
        visited_location_ids: progress.visited_location_ids,
        talked_npc_ids: progress.talked_npc_ids,
        skirmish_completed: Boolean(progress.skirmish_completed),
        rested_to_zero: Boolean(progress.rested_to_zero) || (!sleeping && displayedFatigue <= 0),
        accepted_at: qRow.accepted_at,
        last_outcome: parsedOutcome,
      });
    } else if (qRow.status === 'completed') {
      if (qDef.repeatableDaily) {
        if (qRow.completed_date === todayKey) {
          dailyCompletedQuestIds.push(qRow.quest_id);
        }
      } else {
        completedQuestIds.push(qRow.quest_id);
      }
    }
  }

  const currentLocDef = world.getLocationById(hero.location_id);
  const raidUnlockedForCurrentLoc =
    !currentLocDef.raidRequiredCompletedQuestId ||
    completedQuestIds.includes(currentLocDef.raidRequiredCompletedQuestId);
  const inBattleArena =
    currentLocDef.type === 'hostile' &&
    raidUnlockedForCurrentLoc &&
    Boolean(hero.in_battle_arena) &&
    !sleeping;

  const companions = buildCompanionList(
    db,
    hero.user_id,
    hero.level,
    inventory,
    world,
    settings.base_fatigue
  );
  const npcRuntime = computeNpcRuntimeMap({
    npcs: world.npcs,
    locations: world.locations,
    locationMap: world.locationMap,
    quests: world.quests,
    heroLevel: hero.level,
    activeQuests,
    completedQuestIds,
    dailyCompletedQuestIds,
    placements: npcPlacements,
    homes: npcHomes,
    journeys: npcJourneys,
    companionIds: companions.map((c) => c.npc_id),
    nowMs,
    userId: hero.user_id,
  });

  return {
    hero: {
      character_created: Boolean(hero.character_created),
      character_name: hero.character_name,
      gender: normalizedGender,
      backstory_id: backstory.id,
      backstory_info: backstory,
      level: hero.level,
      xp: hero.xp,
      xp_to_next: getXpRequiredForNextLevel(hero.level),
      hp: displayedHp,
      max_hp: stats.maxHp,
      fatigue: displayedFatigue,
      max_fatigue: stats.maxFatigue,
      is_exhausted: !sleeping && currentFatigue >= stats.maxFatigue,
      is_sleeping: sleeping,
      sleep_started_at_ms: sleeping ? hero.sleep_started_at_ms : null,
      sleep_ends_at_ms: sleeping ? hero.sleep_ends_at_ms : null,
      sleep_remaining_ms: sleepRemainingMs,
      active_fatigue_buffs: activeBuffs,
      gold: hero.gold,
      location_id: hero.location_id,
      in_battle_arena: inBattleArena,
      location_arena_id: hero.location_arena_id ?? null,
      class_id: classInfo.id,
      class_info: classInfo,
      stats,
      battles_won: hero.battles_won,
      quests_completed_count: hero.quests_completed_count,
      site_coins_earned_today: getSiteCoinsEarnedToday(db, hero.user_id, todayKey),
      site_coins_daily_limit: getIdleRpgSiteCoinsLimitSettings(db).daily_limit,
      coins_balance: getUserCoinsBalance(db, hero.user_id),
      held_talisman_ids: heldTalismanIds,
      vaulted_talisman_ids: vaultedTalismanIds,
      castle_visited: Boolean(hero.castle_visited),
    },
    companions,
    max_companions: MAX_PARTY_COMPANIONS,
    fatigue_settings: settings,
    active_combat: inBattleArena ? parseActiveCombat(hero.active_combat_json, world) : null,
    inventory,
    active_quests: activeQuests,
    completed_quest_ids: completedQuestIds,
    daily_completed_quest_ids: dailyCompletedQuestIds,
    quest_rewards: buildAllQuestEffectiveSiteRewards(db, world),
    npc_placements: npcPlacements,
    npc_homes: npcHomes,
    npc_runtime: npcRuntime,
    castle: syncAndBuildCastleState(db, hero.user_id, nowMs),
    recent_log: parseLog(hero.log_json),
    idle_report: idleReport,
    server_time_ms: nowMs,
    tick_interval_ms: IDLE_RPG_TICK_INTERVAL_MS,
  };
}

export function getIdleRpgState(db: AppDatabase, userId: number, nowMs = Date.now()): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const hero = ensureHeroExists(db, userId, nowMs);
    if (!hero.character_created) {
      return buildStateDto(db, hero, nowMs, null);
    }
    const { hero: updated, report } = settleIdleTicksInTx(db, hero, nowMs);
    const world = getEldoriaWorldRegistry(db);
    const syncedAuto = syncAutoAcceptedQuestsInTx(
      db,
      userId,
      world,
      updated.location_id,
      parseLog(updated.log_json),
      nowMs
    );
    let finalHero = updated;
    if (syncedAuto.activatedCount > 0) {
      db.prepare(`UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
        JSON.stringify(syncedAuto.logs),
        userId
      );
      finalHero = { ...updated, log_json: JSON.stringify(syncedAuto.logs) };
    }
    if (!isHeroSleeping(finalHero, nowMs)) {
      const settings = getIdleRpgFatigueSettings(db);
      const inventory = listRawInventory(db, userId, world);
      const fatState = resolveHeroFatigueState(finalHero, inventory, settings, nowMs);
      syncFatigueZeroQuestProgressInTx(db, userId, world, fatState.currentFatigue);
    }
    return buildStateDto(db, finalHero, nowMs, report && report.ticks_processed >= 2 ? report : null);
  });
  return tx.immediate();
}

export function createIdleRpgCharacter(
  db: AppDatabase,
  userId: number,
  payload: {
    character_name?: unknown;
    gender?: unknown;
    starting_class?: unknown;
    backstory_id?: unknown;
  },
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof payload.character_name !== 'string') {
    throw new AppError(400, 'Укажите имя персонажа.');
  }
  const cleanName = payload.character_name
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanName.length < 2 || cleanName.length > 24) {
    throw new AppError(400, 'Имя персонажа должно содержать от 2 до 24 символов.');
  }
  if (!/^[\p{L}\p{N}\s'-]+$/u.test(cleanName)) {
    throw new AppError(400, 'Имя может содержать только буквы, цифры, пробел, дефис или апостроф.');
  }

  if (payload.gender !== 'male' && payload.gender !== 'female') {
    throw new AppError(400, 'Выберите корректный пол персонажа.');
  }
  const gender: RpgHeroGender = payload.gender;

  if (
    typeof payload.starting_class !== 'string' ||
    !Object.hasOwn(RPG_STARTER_CLASS_MAP, payload.starting_class)
  ) {
    throw new AppError(400, 'Выберите корректный стартовый класс.');
  }
  const starterPreset = RPG_STARTER_CLASS_MAP[payload.starting_class as RpgStarterClassId];

  if (
    typeof payload.backstory_id !== 'string' ||
    !Object.hasOwn(RPG_BACKSTORY_MAP, payload.backstory_id)
  ) {
    throw new AppError(400, 'Выберите корректную предысторию персонажа.');
  }
  const backstory = RPG_BACKSTORY_MAP[payload.backstory_id as RpgBackstoryId];
  if (backstory.classId !== starterPreset.classId) {
    throw new AppError(400, 'Выбранная предыстория не подходит для этого стартового класса.');
  }
  const localizedBackstory = resolveBackstoryForGender(backstory, gender);

  const tx = db.transaction(() => {
    const hero = ensureHeroExists(db, userId, nowMs);
    if (hero.character_created) {
      throw new AppError(409, 'Персонаж уже создан.');
    }

    const isFreshHero =
      hero.level === 1 && hero.battles_won === 0 && hero.quests_completed_count === 0;

    const world = getEldoriaWorldRegistry(db);
    let nextGold = hero.gold;
    if (isFreshHero) {
      db.prepare('DELETE FROM idle_rpg_inventory WHERE user_id = ?').run(userId);
      for (const eqId of starterPreset.equippedIds) {
        const tpl = world.getEquipmentById(eqId);
        if (tpl) {
          addRpgItemToInventory(db, userId, tpl.id, tpl.slot, world);
        }
      }
      for (const bagId of starterPreset.bagIds) {
        addRpgItemToInventory(db, userId, bagId, null, world);
      }
      addRpgConsumableToInventory(db, userId, 'travellers_bread', world);
      nextGold = 45 + backstory.bonusGold;
    } else {
      nextGold = hero.gold + backstory.bonusGold;
    }

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId);
    const { classInfo, stats } = computeHeroStats(
      hero.level,
      getEquippedTemplates(inventory),
      backstory.id,
      parseTalismanIds(hero.held_talismans_json),
      settings.base_fatigue,
      0
    );

    const welcomeLogs = appendLog(
      isFreshHero ? [] : parseLog(hero.log_json),
      'system',
      `${cleanName} (${localizedBackstory.name}, класс ${classInfo.name}) прибывает в Крепость Дубовый Щит! Поговорите с наставниками или откройте карту мира.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET character_name = ?,
           gender = ?,
           backstory_id = ?,
           character_created = 1,
           hp = ?,
           fatigue = 0,
           gold = ?,
           last_tick_at_ms = ?,
           log_json = ?,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      cleanName,
      gender,
      backstory.id,
      stats.maxHp,
      nextGold,
      nowMs,
      JSON.stringify(welcomeLogs),
      userId
    );

    const updated = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updated, nowMs, null);
  });

  return tx.immediate();
}

export function tickIdleRpg(db: AppDatabase, userId: number, nowMs = Date.now()): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const hero = ensureHeroExists(db, userId, nowMs);
    const { hero: updated, report } = settleIdleTicksInTx(db, hero, nowMs);
    return buildStateDto(db, updated, nowMs, report);
  });
  return tx.immediate();
}

export function travelToLocation(
  db: AppDatabase,
  userId: number,
  locationId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof locationId !== 'string' || !locationId.trim()) {
    throw new AppError(400, 'Укажите корректную локацию.');
  }
  const world = getEldoriaWorldRegistry(db);
  const loc = world.getLocationByIdStrict(locationId.trim());
  if (!loc) {
    throw new AppError(404, 'Указанная локация не найдена.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId, world);
    const { currentFatigue, stats } = resolveHeroFatigueState(hero, inventory, settings, nowMs);

    if (currentFatigue >= stats.maxFatigue && loc.type !== 'peaceful') {
      throw new AppError(
        400,
        'Шкала усталости заполнена! Сейчас вы можете отправиться только в мирный город, чтобы лечь спать или передохнуть.'
      );
    }

    if (hero.level < loc.minLevel) {
      throw new AppError(
        400,
        `Для перехода в «${loc.name}» требуется минимум ${loc.minLevel}-й уровень.`
      );
    }

    if (loc.requiredCompletedQuestId) {
      const doneRow = db
        .prepare(
          `SELECT 1 FROM idle_rpg_quests
           WHERE user_id = ? AND quest_id = ? AND status = 'completed'
           LIMIT 1`
        )
        .get(userId, loc.requiredCompletedQuestId);
      if (!doneRow) {
        const lockMessage =
          loc.requiredCompletedQuestId === 'newyear_gnomes_07_observatory_finale'
            ? `Локация «${loc.name}» откроется после завершения финала новогодней сюжетной цепочки.`
            : `Локация «${loc.name}» пока закрыта — завершите требуемое сюжетное задание.`;
        throw new AppError(403, lockMessage);
      }
    }

    if (loc.requiresCastleVisited && !hero.castle_visited) {
      throw new AppError(
        403,
        `Локация «${loc.name}» откроется после первого попадания в Замок в финале новогодней сюжетной цепочки.`
      );
    }

    // Track visit-location quest objectives
    const activeQuestRows = db
      .prepare(`SELECT quest_id, progress_json FROM idle_rpg_quests WHERE user_id = ? AND status = 'active'`)
      .all(userId) as Array<{ quest_id: string; progress_json?: string | null }>;
    for (const qRow of activeQuestRows) {
      const qDef = world.getQuestById(qRow.quest_id);
      if (qDef?.requiredVisitLocationId === loc.id) {
        const progress = parseQuestProgress(qRow.progress_json);
        if (!progress.visited_location_ids.includes(loc.id)) {
          progress.visited_location_ids.push(loc.id);
          db.prepare(
            `UPDATE idle_rpg_quests SET progress_json = ?, updated_at = datetime('now')
             WHERE user_id = ? AND quest_id = ?`
          ).run(JSON.stringify(progress), userId, qRow.quest_id);
        }
      }
    }

    const changedLocation = loc.id !== hero.location_id;
    const logs = appendLog(
      parseLog(hero.log_json),
      'travel',
      loc.type === 'peaceful'
        ? `Переход в мирную локацию «${loc.name}».`
        : `Вы прибыли в опасную локацию «${loc.name}». Нажмите на врага, чтобы вступить в бой.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET location_id = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = NULL,
           in_battle_arena = 0,
           location_arena_id = CASE WHEN ? = 1 THEN NULL ELSE location_arena_id END,
           castle_visited = CASE WHEN ? = 'player_castle' THEN 1 ELSE castle_visited END,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(loc.id, nowMs, JSON.stringify(logs), changedLocation ? 1 : 0, loc.id, userId);

    const updated = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updated, nowMs, null);
  });

  return tx.immediate();
}

export function enterBattleArena(
  db: AppDatabase,
  userId: number,
  enemyId?: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const world = getEldoriaWorldRegistry(db);
    const loc = world.getLocationById(hero.location_id);
    if (loc.type !== 'hostile') {
      throw new AppError(400, 'В мирной локации нельзя начать бой.');
    }

    if (loc.raidRequiredCompletedQuestId) {
      const doneRow = db
        .prepare(
          `SELECT 1 FROM idle_rpg_quests
           WHERE user_id = ? AND quest_id = ? AND status = 'completed'
           LIMIT 1`
        )
        .get(userId, loc.raidRequiredCompletedQuestId);
      if (!doneRow) {
        const lockMessage =
          loc.raidRequiredCompletedQuestId === 'newyear_gnomes_07_observatory_finale'
            ? `Рейд в «${loc.name}» откроется после прохождения новогоднего сюжета.`
            : `Рейд в «${loc.name}» пока закрыт — завершите требуемое сюжетное задание.`;
        throw new AppError(403, lockMessage);
      }
    }

    const enemies = loc.enemyIds
      .map((id) => world.enemyMap[id])
      .filter((e): e is EnemyDefinition => Boolean(e));
    if (enemies.length === 0) {
      throw new AppError(400, 'В этой локации нет врагов для сражения.');
    }

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId, world);
    const { currentFatigue, stats } = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(currentFatigue, stats.maxFatigue);

    const requestedEnemyId = typeof enemyId === 'string' ? enemyId.trim() : '';
    const chosenEnemy =
      (requestedEnemyId && enemies.find((e) => e.id === requestedEnemyId)) ||
      pickLocationEnemy(enemies);

    const arena = pickRandomBattleArena(hero.location_arena_id);
    const nextCombat = createCombatEncounter(chosenEnemy);
    const nextFatigue = addFatigue(currentFatigue, settings.battle_cost, stats.maxFatigue);

    const logs = appendLog(
      parseLog(hero.log_json),
      'combat',
      `Отряд вышел на боевую арену «${arena.name}» против «${chosenEnemy.name}»!`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET fatigue = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = ?,
           in_battle_arena = 1, location_arena_id = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      nextFatigue,
      nowMs,
      JSON.stringify(logs),
      JSON.stringify(nextCombat),
      arena.id,
      userId
    );

    const updated = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updated, nowMs, null);
  });

  return tx.immediate();
}

export function leaveBattleArena(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);

    const world = getEldoriaWorldRegistry(db);
    const loc = world.getLocationById(hero.location_id);

    const logs = hero.in_battle_arena
      ? appendLog(
          parseLog(hero.log_json),
          'travel',
          `Отряд покинул боевую арену и вернулся в локацию «${loc.name}». Бой остановлен.`
        )
      : parseLog(hero.log_json);

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET last_tick_at_ms = ?, log_json = ?, active_combat_json = NULL,
           in_battle_arena = 0, location_arena_id = NULL, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nowMs, JSON.stringify(logs), userId);

    const updated = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updated, nowMs, null);
  });

  return tx.immediate();
}

export function equipRpgItem(
  db: AppDatabase,
  userId: number,
  instanceId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof instanceId !== 'string' || !instanceId.trim()) {
    throw new AppError(400, 'Некорректный предмет для экипировки.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const beforeInv = listRawInventory(db, userId);
    const beforeState = resolveHeroFatigueState(hero, beforeInv, settings, nowMs);
    requireNotExhausted(beforeState.currentFatigue, beforeState.stats.maxFatigue);

    const itemRow = db
      .prepare('SELECT * FROM idle_rpg_inventory WHERE instance_id = ? AND user_id = ?')
      .get(instanceId.trim(), userId) as InventoryRow | undefined;

    if (!itemRow) {
      throw new AppError(404, 'Предмет не найден в вашем игровом инвентаре.');
    }

    const world = getEldoriaWorldRegistry(db);
    const template = world.getEquipmentById(itemRow.template_id);
    if (!template) {
      throw new AppError(400, 'Этот предмет нельзя надеть — используйте его из рюкзака.');
    }

    if (hero.level < template.levelReq) {
      throw new AppError(
        400,
        `Для экипировки «${template.name}» нужен ${template.levelReq}-й уровень.`
      );
    }

    // Unequip previous hero item in the same slot (leave companion gear untouched)
    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = NULL, companion_npc_id = NULL
       WHERE user_id = ? AND equipped_slot = ? AND companion_npc_id IS NULL`
    ).run(userId, template.slot);

    // Equip new item onto the Hero (clear companion_npc_id if it was worn by a companion)
    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = ?, companion_npc_id = NULL
       WHERE instance_id = ? AND user_id = ?`
    ).run(template.slot, itemRow.instance_id, userId);

    // Clamp HP & fatigue to new max values
    const updatedInv = listRawInventory(db, userId);
    const afterState = resolveHeroFatigueState(hero, updatedInv, settings, nowMs);
    const nextHp = Math.min(hero.hp, afterState.stats.maxHp);
    const fatigueDelta = afterState.stats.maxFatigue - beforeState.stats.maxFatigue;
    const nextFatigue = Math.min(beforeState.currentFatigue, afterState.stats.maxFatigue);

    const logs = appendLog(
      parseLog(hero.log_json),
      'system',
      `Экипировано «${template.name}». Текущий класс: ${afterState.classInfo.name}.${
        fatigueDelta > 0 ? ` (+${fatigueDelta} к запасу бодрости)` : ''
      }`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET hp = ?, fatigue = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nextHp, nextFatigue, JSON.stringify(logs), userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function unequipRpgSlot(
  db: AppDatabase,
  userId: number,
  slot: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof slot !== 'string' || !EQUIPMENT_SLOT_ORDER.includes(slot as EquipmentSlot)) {
    throw new AppError(400, 'Некорректный слот снаряжения.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const beforeInv = listRawInventory(db, userId);
    const beforeState = resolveHeroFatigueState(hero, beforeInv, settings, nowMs);
    requireNotExhausted(beforeState.currentFatigue, beforeState.stats.maxFatigue);

    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = NULL, companion_npc_id = NULL
       WHERE user_id = ? AND equipped_slot = ? AND companion_npc_id IS NULL`
    ).run(userId, slot);

    const updatedInv = listRawInventory(db, userId);
    const afterState = resolveHeroFatigueState(hero, updatedInv, settings, nowMs);
    const nextHp = Math.min(hero.hp, afterState.stats.maxHp);
    const nextFatigue = Math.min(beforeState.currentFatigue, afterState.stats.maxFatigue);

    db.prepare(
      `UPDATE idle_rpg_heroes SET hp = ?, fatigue = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(nextHp, nextFatigue, userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function recruitCompanion(
  db: AppDatabase,
  userId: number,
  npcId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof npcId !== 'string' || !npcId.trim()) {
    throw new AppError(400, 'Укажите спутника для приглашения в отряд.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const world = getEldoriaWorldRegistry(db);
    const npc = world.npcMap[npcId.trim()];
    if (!npc) {
      throw new AppError(404, 'Персонаж не найден в Элдории.');
    }
    const completedQuestRows = db
      .prepare(`SELECT quest_id FROM idle_rpg_quests WHERE user_id = ? AND status = 'completed'`)
      .all(userId) as { quest_id: string }[];
    const completedQuestIds = new Set(completedQuestRows.map((r) => r.quest_id));
    if (!isNpcRecruitable(npc, completedQuestIds)) {
      throw new AppError(400, `«${npc.name}» не может присоединиться к отряду героя.`);
    }

    const existing = db
      .prepare(
        `SELECT user_id, npc_id, slot_index, hp, recruited_at, updated_at
         FROM idle_rpg_companions
         WHERE user_id = ?
         ORDER BY slot_index ASC`
      )
      .all(userId) as CompanionRow[];

    if (existing.some((c) => c.npc_id === npc.id)) {
      throw new AppError(400, `«${npc.name}» уже путешествует в вашем отряде.`);
    }
    if (existing.length >= MAX_PARTY_COMPANIONS) {
      throw new AppError(
        400,
        `В отряде уже максимум спутников (${MAX_PARTY_COMPANIONS}). Сначала отпустите кого-то из отряда.`
      );
    }

    const usedSlots = new Set(existing.map((c) => c.slot_index));
    let freeSlot = 0;
    while (usedSlots.has(freeSlot) && freeSlot < MAX_PARTY_COMPANIONS) {
      freeSlot += 1;
    }

    const settings = getIdleRpgFatigueSettings(db);
    const defaultTemplates = npc.equippedIds
      .map((id) => world.getEquipmentById(id))
      .filter((t): t is EquipmentTemplate => Boolean(t));
    const rawComputed = computeHeroStats(hero.level, defaultTemplates, null, [], settings.base_fatigue, 0);
    const initialMaxHp = Math.max(40, Math.round(rawComputed.stats.maxHp * 0.85));

    db.prepare(
      `INSERT INTO idle_rpg_companions (user_id, npc_id, slot_index, hp)
       VALUES (?, ?, ?, ?)`
    ).run(userId, npc.id, freeSlot, initialMaxHp);

    const logs = appendLog(
      parseLog(hero.log_json),
      'buff',
      `«${npc.name}» присоединился к отряду героя! Теперь он путешествует и сражается рядом с вами.`
    );
    db.prepare(
      `UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(JSON.stringify(logs), userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function dismissCompanion(
  db: AppDatabase,
  userId: number,
  npcId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof npcId !== 'string' || !npcId.trim()) {
    throw new AppError(400, 'Укажите спутника для исключения из отряда.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const cleanNpcId = npcId.trim();
    const row = db
      .prepare('SELECT * FROM idle_rpg_companions WHERE user_id = ? AND npc_id = ?')
      .get(userId, cleanNpcId) as CompanionRow | undefined;

    if (!row) {
      throw new AppError(404, 'Этот спутник сейчас не состоит в вашем отряде.');
    }

    const world = getEldoriaWorldRegistry(db);
    const npcName = world.npcMap[cleanNpcId]?.name ?? cleanNpcId;

    // Return any player-owned items equipped on this companion back to the shared bag
    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = NULL, companion_npc_id = NULL
       WHERE user_id = ? AND companion_npc_id = ?`
    ).run(userId, cleanNpcId);

    db.prepare('DELETE FROM idle_rpg_companions WHERE user_id = ? AND npc_id = ?').run(
      userId,
      cleanNpcId
    );

    // Re-pack remaining slot_index values neatly 0..N-1
    const remaining = db
      .prepare(
        `SELECT npc_id FROM idle_rpg_companions WHERE user_id = ? ORDER BY slot_index ASC, recruited_at ASC`
      )
      .all(userId) as Array<{ npc_id: string }>;
    remaining.forEach((rem, idx) => {
      db.prepare('UPDATE idle_rpg_companions SET slot_index = ? WHERE user_id = ? AND npc_id = ?').run(
        idx,
        userId,
        rem.npc_id
      );
    });

    const logs = appendLog(
      parseLog(hero.log_json),
      'system',
      `«${npcName}» покинул отряд героя (выданная экипировка возвращена в рюкзак).`
    );
    db.prepare(
      `UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(JSON.stringify(logs), userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function equipCompanionItem(
  db: AppDatabase,
  userId: number,
  npcId: unknown,
  instanceId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof npcId !== 'string' || !npcId.trim()) {
    throw new AppError(400, 'Укажите спутника для экипировки.');
  }
  if (typeof instanceId !== 'string' || !instanceId.trim()) {
    throw new AppError(400, 'Укажите предмет для экипировки.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const cleanNpcId = npcId.trim();
    const compRow = db
      .prepare('SELECT * FROM idle_rpg_companions WHERE user_id = ? AND npc_id = ?')
      .get(userId, cleanNpcId) as CompanionRow | undefined;
    if (!compRow) {
      throw new AppError(404, 'Спутник не найден в вашем отряде.');
    }

    const itemRow = db
      .prepare('SELECT * FROM idle_rpg_inventory WHERE instance_id = ? AND user_id = ?')
      .get(instanceId.trim(), userId) as InventoryRow | undefined;
    if (!itemRow) {
      throw new AppError(404, 'Предмет не найден в вашем игровом инвентаре.');
    }

    const world = getEldoriaWorldRegistry(db);
    const template = world.getEquipmentById(itemRow.template_id);
    if (!template) {
      throw new AppError(400, 'Этот предмет нельзя надеть на спутника.');
    }
    if (hero.level < template.levelReq) {
      throw new AppError(
        400,
        `Для экипировки «${template.name}» нужен ${template.levelReq}-й уровень отряда.`
      );
    }

    // Unequip any previous player item in this slot on this companion
    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = NULL, companion_npc_id = NULL
       WHERE user_id = ? AND companion_npc_id = ? AND equipped_slot = ?`
    ).run(userId, cleanNpcId, template.slot);

    // Equip item onto companion (if it was worn by hero or another companion, cleanly reassigns)
    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = ?, companion_npc_id = ?
       WHERE instance_id = ? AND user_id = ?`
    ).run(template.slot, cleanNpcId, itemRow.instance_id, userId);

    const settings = getIdleRpgFatigueSettings(db);
    const updatedInv = listRawInventory(db, userId, world);
    const afterHeroState = resolveHeroFatigueState(hero, updatedInv, settings, nowMs);
    const companions = buildCompanionList(
      db,
      userId,
      hero.level,
      updatedInv,
      world,
      settings.base_fatigue
    );
    const updatedComp = companions.find((c) => c.npc_id === cleanNpcId);
    if (updatedComp) {
      db.prepare(
        `UPDATE idle_rpg_companions SET hp = ?, updated_at = datetime('now') WHERE user_id = ? AND npc_id = ?`
      ).run(Math.min(compRow.hp, updatedComp.max_hp), userId, cleanNpcId);
    }

    const compName = world.npcMap[cleanNpcId]?.name ?? cleanNpcId;
    const logs = appendLog(
      parseLog(hero.log_json),
      'system',
      `Спутнику «${compName}» выдано «${template.name}»${
        updatedComp ? ` (класс: ${updatedComp.class_info.name})` : ''
      }.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET hp = ?, fatigue = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      Math.min(hero.hp, afterHeroState.stats.maxHp),
      Math.min(afterHeroState.currentFatigue, afterHeroState.stats.maxFatigue),
      JSON.stringify(logs),
      userId
    );

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function unequipCompanionSlot(
  db: AppDatabase,
  userId: number,
  npcId: unknown,
  slot: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof npcId !== 'string' || !npcId.trim()) {
    throw new AppError(400, 'Укажите спутника.');
  }
  if (typeof slot !== 'string' || !EQUIPMENT_SLOT_ORDER.includes(slot as EquipmentSlot)) {
    throw new AppError(400, 'Некорректный слот снаряжения.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const cleanNpcId = npcId.trim();
    const compRow = db
      .prepare('SELECT * FROM idle_rpg_companions WHERE user_id = ? AND npc_id = ?')
      .get(userId, cleanNpcId) as CompanionRow | undefined;
    if (!compRow) {
      throw new AppError(404, 'Спутник не найден в вашем отряде.');
    }

    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = NULL, companion_npc_id = NULL
       WHERE user_id = ? AND companion_npc_id = ? AND equipped_slot = ?`
    ).run(userId, cleanNpcId, slot);

    const world = getEldoriaWorldRegistry(db);
    const settings = getIdleRpgFatigueSettings(db);
    const updatedInv = listRawInventory(db, userId, world);
    const companions = buildCompanionList(
      db,
      userId,
      hero.level,
      updatedInv,
      world,
      settings.base_fatigue
    );
    const updatedComp = companions.find((c) => c.npc_id === cleanNpcId);
    if (updatedComp) {
      db.prepare(
        `UPDATE idle_rpg_companions SET hp = ?, updated_at = datetime('now') WHERE user_id = ? AND npc_id = ?`
      ).run(Math.min(compRow.hp, updatedComp.max_hp), userId, cleanNpcId);
    }

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function useRpgConsumable(
  db: AppDatabase,
  userId: number,
  instanceId: unknown,
  nowMs = Date.now(),
  targetNpcId?: unknown
): IdleRpgStateDTO {
  if (typeof instanceId !== 'string' || !instanceId.trim()) {
    throw new AppError(400, 'Укажите предмет для использования.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const itemRow = db
      .prepare('SELECT * FROM idle_rpg_inventory WHERE instance_id = ? AND user_id = ?')
      .get(instanceId.trim(), userId) as InventoryRow | undefined;

    if (!itemRow) {
      throw new AppError(404, 'Предмет не найден в вашем игровом инвентаре.');
    }

    const world = getEldoriaWorldRegistry(db);
    const consumable = world.getConsumableById(itemRow.template_id);
    if (!consumable) {
      throw new AppError(400, 'Этот предмет нельзя использовать как расходуемый.');
    }

    if (hero.level < consumable.levelReq) {
      throw new AppError(
        400,
        `Для использования «${consumable.name}» нужен ${consumable.levelReq}-й уровень.`
      );
    }

    const settings = getIdleRpgFatigueSettings(db);
    const beforeInv = listRawInventory(db, userId);
    const beforeState = resolveHeroFatigueState(hero, beforeInv, settings, nowMs);

    db.prepare('DELETE FROM idle_rpg_inventory WHERE instance_id = ? AND user_id = ?').run(
      itemRow.instance_id,
      userId
    );

    // Apply/refresh timed fatigue buff if present on the consumable
    let nextBuffs = [...beforeState.activeBuffs];
    if (
      consumable.buffName &&
      consumable.buffMaxFatigue &&
      consumable.buffMaxFatigue > 0 &&
      consumable.buffDurationMinutes &&
      consumable.buffDurationMinutes > 0
    ) {
      const durationMs = consumable.buffDurationMinutes * 60_000;
      const buffId = `consumable_${consumable.id}`;
      nextBuffs = nextBuffs.filter((b) => b.id !== buffId);
      nextBuffs.push({
        id: buffId,
        name: consumable.buffName,
        max_fatigue_bonus: consumable.buffMaxFatigue,
        expires_at_ms: nowMs + durationMs,
        remaining_ms: durationMs,
      });
    }

    const nextBuffBonus = nextBuffs.reduce((acc, b) => acc + b.max_fatigue_bonus, 0);
    const updatedInv = listRawInventory(db, userId);
    const { stats: afterStats } = computeHeroStats(
      hero.level,
      getEquippedTemplates(updatedInv),
      getEffectiveBackstoryId(hero),
      parseTalismanIds(hero.held_talismans_json),
      settings.base_fatigue,
      nextBuffBonus
    );

    const clampedBeforeFatigue = Math.min(beforeState.currentFatigue, afterStats.maxFatigue);
    const nextFatigue = Math.max(0, clampedBeforeFatigue - consumable.restoreFatigue);
    const reducedFatigue = Math.max(0, clampedBeforeFatigue - nextFatigue);
    const cleanTargetNpcId =
      typeof targetNpcId === 'string' && targetNpcId.trim() ? targetNpcId.trim() : null;

    let nextHp = Math.min(hero.hp, afterStats.maxHp);
    let gainedHp = 0;
    let healedTargetLabel: string | null = null;

    if (cleanTargetNpcId) {
      const companions = buildCompanionList(
        db,
        userId,
        hero.level,
        updatedInv,
        world,
        settings.base_fatigue
      );
      const targetComp = companions.find((c) => c.npc_id === cleanTargetNpcId);
      if (targetComp && consumable.restoreHp) {
        const compNextHp = Math.min(targetComp.max_hp, targetComp.hp + consumable.restoreHp);
        gainedHp = Math.max(0, compNextHp - targetComp.hp);
        healedTargetLabel = targetComp.name;
        db.prepare(
          `UPDATE idle_rpg_companions SET hp = ?, updated_at = datetime('now') WHERE user_id = ? AND npc_id = ?`
        ).run(compNextHp, userId, cleanTargetNpcId);
      }
    } else {
      nextHp = consumable.restoreHp
        ? Math.min(afterStats.maxHp, hero.hp + consumable.restoreHp)
        : Math.min(hero.hp, afterStats.maxHp);
      gainedHp = Math.max(0, nextHp - hero.hp);
    }

    const effectParts: string[] = [];
    if (reducedFatigue > 0) effectParts.push(`−${reducedFatigue} уст.`);
    if (gainedHp > 0) {
      effectParts.push(
        healedTargetLabel ? `+${gainedHp} HP (${healedTargetLabel})` : `+${gainedHp} HP`
      );
    }
    if (consumable.buffName && consumable.buffMaxFatigue && consumable.buffDurationMinutes) {
      effectParts.push(
        `бафф «${consumable.buffName}» (+${consumable.buffMaxFatigue} макс. уст. на ${formatDurationRu(
          consumable.buffDurationMinutes * 60_000
        )})`
      );
    }

    const logs = appendLog(
      parseLog(hero.log_json),
      'buff',
      `Использовано «${consumable.name}»${effectParts.length > 0 ? `: ${effectParts.join(', ')}` : ''}.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET hp = ?, fatigue = ?, fatigue_buffs_json = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nextHp, nextFatigue, serializeFatigueBuffs(nextBuffs), JSON.stringify(logs), userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function talkToNpc(
  db: AppDatabase,
  userId: number,
  npcId: unknown,
  isAmbient = false,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof npcId !== 'string' || !npcId.trim()) {
    throw new AppError(400, 'Укажите собеседника.');
  }
  const cleanNpcId = npcId.trim();

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId);
    const { currentFatigue, stats } = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(currentFatigue, stats.maxFatigue);

    const world = getEldoriaWorldRegistry(db);
    syncFatigueZeroQuestProgressInTx(db, userId, world, currentFatigue);
    const loc = world.getLocationByIdStrict(hero.location_id);
    if (!loc) {
      throw new AppError(404, 'Текущая локация не найдена.');
    }

    const placements = getUserNpcPlacements(db, userId);
    const npcRuntime = buildUserNpcRuntimeMap(db, userId, world, hero.level, nowMs, placements);
    let speakerName: string | null = null;
    if (isAmbient) {
      for (const zone of loc.zones ?? []) {
        const amb = zone.ambientNpcs?.find((a) => a.id === cleanNpcId);
        if (amb) {
          speakerName = amb.name;
          break;
        }
      }
    } else {
      const npc = world.npcMap[cleanNpcId];
      const effectiveLoc = resolveEffectiveNpcLocation(world, placements, cleanNpcId, npcRuntime);
      if (
        npc &&
        (isCompanionInParty(db, userId, cleanNpcId) ||
          (effectiveLoc && effectiveLoc.locationId === hero.location_id))
      ) {
        speakerName = npc.name;
      }
    }

    if (!speakerName) {
      throw new AppError(404, 'Этот персонаж не находится в вашей текущей локации.');
    }

    // Track talk-to-NPC quest objectives
    let didAdvanceQuestDialogue = false;
    if (!isAmbient) {
      const activeQuestRows = db
        .prepare(`SELECT quest_id, progress_json FROM idle_rpg_quests WHERE user_id = ? AND status = 'active'`)
        .all(userId) as Array<{ quest_id: string; progress_json?: string | null }>;
      for (const qRow of activeQuestRows) {
        const qDef = world.getQuestById(qRow.quest_id);
        if (qDef?.requiredTalkNpcId === cleanNpcId) {
          const progress = parseQuestProgress(qRow.progress_json);
          if (!progress.talked_npc_ids.includes(cleanNpcId)) {
            progress.talked_npc_ids.push(cleanNpcId);
            didAdvanceQuestDialogue = true;
            db.prepare(
              `UPDATE idle_rpg_quests SET progress_json = ?, updated_at = datetime('now')
               WHERE user_id = ? AND quest_id = ?`
            ).run(JSON.stringify(progress), userId, qRow.quest_id);
          }
        }
      }
    }

    if (didAdvanceQuestDialogue) {
      const nextFatigue = addFatigue(currentFatigue, settings.dialogue_cost, stats.maxFatigue);
      const logs = appendLog(
        parseLog(hero.log_json),
        'system',
        `Разговор с «${speakerName}»${settings.dialogue_cost > 0 ? ` (+${settings.dialogue_cost} уст.)` : ''}.`
      );

      db.prepare(
        `UPDATE idle_rpg_heroes
         SET fatigue = ?, log_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(nextFatigue, JSON.stringify(logs), userId);
    }

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function relocateNpcForPlayer(
  db: AppDatabase,
  userId: number,
  payload: {
    npc_id?: unknown;
    location_id?: unknown;
    zone_id?: unknown;
    greeting?: unknown;
  },
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof payload.npc_id !== 'string' || !payload.npc_id.trim()) {
    throw new AppError(400, 'Укажите персонажа для перемещения.');
  }
  const cleanNpcId = payload.npc_id.trim();

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    const world = getEldoriaWorldRegistry(db);
    const npc = world.npcMap[cleanNpcId];
    if (!npc) {
      throw new AppError(404, 'Персонаж NPC не найден.');
    }

    const rawLoc = payload.location_id;
    const isResetHome =
      rawLoc === null ||
      rawLoc === undefined ||
      (typeof rawLoc === 'string' && rawLoc.trim() === '');

    let logs = parseLog(hero.log_json);
    const homes = getUserNpcHomes(db, userId);
    const currentPlacements = getUserNpcPlacements(db, userId);
    const currentRuntime = buildUserNpcRuntimeMap(
      db,
      userId,
      world,
      hero.level,
      nowMs,
      currentPlacements,
      homes
    );
    const curLocId = currentRuntime[npc.id]?.location_id ?? npc.homeLocationId ?? npc.locationId;
    const curZoneId = currentRuntime[npc.id]?.zone_id ?? npc.homeZoneId ?? npc.zoneId ?? null;

    if (isResetHome) {
      db.prepare('DELETE FROM idle_rpg_npc_placements WHERE user_id = ? AND npc_id = ?').run(
        userId,
        npc.id
      );
      const home = resolveNpcHome(npc, homes, world.locationMap);
      upsertNpcJourneyInTx(
        db,
        userId,
        npc.id,
        curLocId,
        curZoneId,
        home.locationId,
        home.zoneId,
        nowMs
      );
      const homeLocName = world.getLocationByIdStrict(home.locationId)?.name ?? home.locationId;
      logs = appendLog(
        logs,
        'travel',
        `«${npc.name}» отправился обратно в базовую локацию «${homeLocName}».`
      );
    } else {
      if (typeof rawLoc !== 'string') {
        throw new AppError(400, 'Укажите корректную целевую локацию.');
      }
      const cleanLocId = rawLoc.trim();
      const destLoc = world.getLocationByIdStrict(cleanLocId);
      if (!destLoc) {
        throw new AppError(404, 'Указанная локация не найдена.');
      }

      let resolvedZoneId: string | null = null;
      let zoneLabel = '';
      if (typeof payload.zone_id === 'string' && payload.zone_id.trim()) {
        const cleanZoneId = payload.zone_id.trim();
        if (destLoc.zones && destLoc.zones.length > 0) {
          const zObj = destLoc.zones.find((z) => z.id === cleanZoneId);
          if (!zObj) {
            throw new AppError(400, 'Выбранная зона не принадлежит целевой локации.');
          }
          resolvedZoneId = zObj.id;
          zoneLabel = ` (${zObj.name})`;
        }
      }

      const greetingOverride =
        typeof payload.greeting === 'string' && payload.greeting.trim()
          ? payload.greeting.trim().slice(0, 600)
          : null;

      upsertNpcJourneyInTx(
        db,
        userId,
        npc.id,
        curLocId,
        curZoneId,
        destLoc.id,
        resolvedZoneId,
        nowMs
      );

      // If moved back to native location & native zone with no custom greeting, clean up override row
      const nativeZone = npc.zoneId ?? null;
      if (
        destLoc.id === npc.locationId &&
        (resolvedZoneId === nativeZone || (!resolvedZoneId && !nativeZone)) &&
        !greetingOverride
      ) {
        db.prepare('DELETE FROM idle_rpg_npc_placements WHERE user_id = ? AND npc_id = ?').run(
          userId,
          npc.id
        );
      } else {
        db.prepare(
          `INSERT INTO idle_rpg_npc_placements (
             user_id, npc_id, location_id, zone_id, greeting_override, source, source_quest_id, updated_at
           ) VALUES (?, ?, ?, ?, ?, 'manual', NULL, datetime('now'))
           ON CONFLICT(user_id, npc_id) DO UPDATE SET
             location_id = excluded.location_id,
             zone_id = excluded.zone_id,
             greeting_override = excluded.greeting_override,
             source = 'manual',
             source_quest_id = NULL,
             updated_at = datetime('now')`
        ).run(userId, npc.id, destLoc.id, resolvedZoneId, greetingOverride);
      }

      logs = appendLog(
        logs,
        'travel',
        `«${npc.name}» отправился в локацию «${destLoc.name}»${zoneLabel}.`
      );
    }

    db.prepare(
      `UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(JSON.stringify(logs), userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function sellRpgItem(
  db: AppDatabase,
  userId: number,
  instanceId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof instanceId !== 'string' || !instanceId.trim()) {
    throw new AppError(400, 'Укажите предмет для продажи.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId);
    const { currentFatigue, stats } = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(currentFatigue, stats.maxFatigue);

    const itemRow = db
      .prepare('SELECT * FROM idle_rpg_inventory WHERE instance_id = ? AND user_id = ?')
      .get(instanceId.trim(), userId) as InventoryRow | undefined;

    if (!itemRow) {
      throw new AppError(404, 'Предмет не найден в игровом инвентаре.');
    }
    if (itemRow.equipped_slot !== null) {
      throw new AppError(400, 'Сначала снимите экипированный предмет перед продажей.');
    }

    const world = getEldoriaWorldRegistry(db);
    const template = world.getEquipmentById(itemRow.template_id);
    const consumable = !template ? world.getConsumableById(itemRow.template_id) : undefined;
    const itemName = template?.name ?? consumable?.name;
    const sellGold = template?.sellGold ?? consumable?.sellGold;
    if (!itemName || typeof sellGold !== 'number') {
      throw new AppError(404, 'Шаблон предмета не найден.');
    }

    db.prepare('DELETE FROM idle_rpg_inventory WHERE instance_id = ? AND user_id = ?').run(
      itemRow.instance_id,
      userId
    );

    const nextFatigue = addFatigue(currentFatigue, settings.trade_cost, stats.maxFatigue);
    const logs = appendLog(
      parseLog(hero.log_json),
      'loot',
      `Продано «${itemName}» за +${sellGold} з.${settings.trade_cost > 0 ? ` (+${settings.trade_cost} уст.)` : ''}`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET gold = gold + ?, fatigue = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(sellGold, nextFatigue, JSON.stringify(logs), userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function buyNpcShopItem(
  db: AppDatabase,
  userId: number,
  npcId: unknown,
  templateId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof npcId !== 'string' || typeof templateId !== 'string') {
    throw new AppError(400, 'Укажите торговца и предмет.');
  }
  const cleanNpcId = npcId.trim();
  const cleanTemplateId = templateId.trim();
  const world = getEldoriaWorldRegistry(db);
  const npc = world.npcMap[cleanNpcId];
  if (!npc) {
    throw new AppError(404, 'Торговец не найден.');
  }

  const sellsEquipment = Boolean(npc.shopItemIds?.includes(cleanTemplateId));
  const sellsConsumable = Boolean(npc.shopConsumableIds?.includes(cleanTemplateId));
  if (!sellsEquipment && !sellsConsumable) {
    throw new AppError(404, 'Этот торговец не продаёт выбранный предмет.');
  }

  const equipmentTpl = sellsEquipment ? world.getEquipmentById(cleanTemplateId) : undefined;
  const consumableTpl = sellsConsumable ? world.getConsumableById(cleanTemplateId) : undefined;
  const itemName = equipmentTpl?.name ?? consumableTpl?.name;
  const buyGold = equipmentTpl?.buyGold ?? consumableTpl?.buyGold;

  if (!itemName || !buyGold || buyGold <= 0) {
    throw new AppError(400, 'Предмет недоступен для покупки.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId);
    const { currentFatigue, stats } = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(currentFatigue, stats.maxFatigue);

    const placements = getUserNpcPlacements(db, userId);
    const npcRuntime = buildUserNpcRuntimeMap(db, userId, world, hero.level, nowMs, placements);
    const effectiveNpcLoc = resolveEffectiveNpcLocation(world, placements, cleanNpcId, npcRuntime);
    if (!effectiveNpcLoc || hero.location_id !== effectiveNpcLoc.locationId) {
      throw new AppError(400, 'Перейдите в локацию торговца, чтобы совершить покупку.');
    }
    if (hero.gold < buyGold) {
      throw new AppError(400, `Недостаточно золота (нужно ${buyGold} з.).`);
    }

    const bagCount = (
      db
        .prepare('SELECT COUNT(*) AS cnt FROM idle_rpg_inventory WHERE user_id = ?')
        .get(userId) as { cnt: number }
    ).cnt;
    if (bagCount >= IDLE_RPG_MAX_INVENTORY_SIZE) {
      throw new AppError(400, 'Игровой инвентарь заполнен. Продайте лишние предметы.');
    }

    if (equipmentTpl) {
      addRpgItemToInventory(db, userId, equipmentTpl.id, null);
    } else if (consumableTpl) {
      addRpgConsumableToInventory(db, userId, consumableTpl.id);
    }

    const nextFatigue = addFatigue(currentFatigue, settings.trade_cost, stats.maxFatigue);
    const logs = appendLog(
      parseLog(hero.log_json),
      'loot',
      `Куплено у «${npc.name}»: ${itemName} за ${buyGold} з.${
        settings.trade_cost > 0 ? ` (+${settings.trade_cost} уст.)` : ''
      }`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET gold = gold - ?, fatigue = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(buyGold, nextFatigue, JSON.stringify(logs), userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function restAtPeacefulLocation(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const world = getEldoriaWorldRegistry(db);
    const loc = world.getLocationByIdStrict(hero.location_id);
    if (!loc || loc.type !== 'peaceful') {
      throw new AppError(400, 'Лечь спать можно только в мирном городе.');
    }

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId);
    const { stats, currentFatigue } = resolveHeroFatigueState(hero, inventory, settings, nowMs);

    if (currentFatigue <= 0 && hero.hp >= stats.maxHp) {
      throw new AppError(400, 'Герой полностью отдохнул и здоров — сон сейчас не требуется.');
    }

    const sleepDurationMs = settings.sleep_duration_minutes * 60_000;
    const sleepEndsAtMs = nowMs + sleepDurationMs;
    const startHp = Math.min(hero.hp, stats.maxHp);

    const logs = appendLog(
      parseLog(hero.log_json),
      'system',
      `Герой лёг спать в «${loc.name}» на ${formatDurationRu(sleepDurationMs)}. Усталость будет постепенно сниматься во сне — проснуться можно в любой момент.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET sleep_started_at_ms = ?, sleep_ends_at_ms = ?, sleep_start_fatigue = ?, sleep_start_hp = ?,
           active_combat_json = NULL, in_battle_arena = 0, last_tick_at_ms = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nowMs, sleepEndsAtMs, currentFatigue, startHp, nowMs, JSON.stringify(logs), userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function wakeUpFromSleep(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero, report } = settleIdleTicksInTx(db, initial, nowMs);
    if (!isHeroSleeping(hero, nowMs)) {
      return buildStateDto(db, hero, nowMs, report);
    }

    const world = getEldoriaWorldRegistry(db);
    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId, world);
    const { stats, activeBuffs } = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    const snap = computeSleepSnapshot(hero, stats.maxHp, stats.maxFatigue, nowMs);

    const companions = buildCompanionList(
      db,
      userId,
      hero.level,
      inventory,
      world,
      settings.base_fatigue
    );
    for (const comp of companions) {
      const compHeal = Math.round(Math.max(0, comp.max_hp - comp.hp) * snap.progress);
      if (compHeal > 0) {
        db.prepare(
          `UPDATE idle_rpg_companions SET hp = ?, updated_at = datetime('now') WHERE user_id = ? AND npc_id = ?`
        ).run(Math.min(comp.max_hp, comp.hp + compHeal), userId, comp.npc_id);
      }
    }

    const logs = appendLog(
      parseLog(hero.log_json),
      'system',
      `Герой проснулся досрочно! За время сна снято −${snap.fatigueShed} уст. (текущая усталость: ${snap.liveFatigue}/${stats.maxFatigue})${
        snap.hpRestored > 0 ? `, восстановлено +${snap.hpRestored} HP` : ''
      }.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET hp = ?, fatigue = ?, sleep_started_at_ms = NULL, sleep_ends_at_ms = NULL,
           sleep_start_fatigue = NULL, sleep_start_hp = NULL,
           fatigue_buffs_json = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = NULL,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      snap.liveHp,
      snap.liveFatigue,
      serializeFatigueBuffs(activeBuffs),
      nowMs,
      JSON.stringify(logs),
      userId
    );

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function acceptQuest(
  db: AppDatabase,
  userId: number,
  questId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof questId !== 'string' || !questId.trim()) {
    throw new AppError(400, 'Укажите задание.');
  }
  const world = getEldoriaWorldRegistry(db);
  const quest = world.getQuestById(questId.trim());
  if (!quest) {
    throw new AppError(404, 'Задание не найдено.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId, world);
    const beforeState = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(beforeState.currentFatigue, beforeState.stats.maxFatigue);

    const placements = getUserNpcPlacements(db, userId);
    const npcRuntime = buildUserNpcRuntimeMap(db, userId, world, hero.level, nowMs, placements);
    const giverEffectiveLoc = resolveEffectiveNpcLocation(world, placements, quest.npcId, npcRuntime);
    const allowedLocationIds = new Set<string>([quest.locationId]);
    if (giverEffectiveLoc) {
      allowedLocationIds.add(giverEffectiveLoc.locationId);
    }
    const isGiverCompanion = isCompanionInParty(db, userId, quest.npcId);
    if (!isGiverCompanion && !allowedLocationIds.has(hero.location_id)) {
      throw new AppError(400, 'Чтобы взять это задание, перейдите в локацию NPC.');
    }
    if (hero.level < quest.minLevel) {
      throw new AppError(
        400,
        `Для задания «${quest.title}» требуется ${quest.minLevel}-й уровень.`
      );
    }

    const requiredPrereqIds = getQuestPrerequisiteIds(quest);
    if (requiredPrereqIds.length > 0) {
      const missingTitles: string[] = [];
      for (const prereqId of requiredPrereqIds) {
        const prereqDone = db
          .prepare(
            `SELECT status FROM idle_rpg_quests
             WHERE user_id = ? AND quest_id = ? AND status = 'completed'`
          )
          .get(userId, prereqId) as { status: string } | undefined;
        if (!prereqDone) {
          const prereqQuest = world.getQuestById(prereqId);
          missingTitles.push(prereqQuest ? `«${prereqQuest.title}»` : `«${prereqId}»`);
        }
      }
      if (missingTitles.length > 0) {
        throw new AppError(
          400,
          missingTitles.length === 1
            ? `Сначала завершите обязательное задание: ${missingTitles[0]}.`
            : `Сначала завершите обязательные задания: ${missingTitles.join(' и ')}.`
        );
      }
    }

    const initialProgress: StoredQuestProgress = {
      visited_location_ids:
        quest.requiredVisitLocationId && hero.location_id === quest.requiredVisitLocationId
          ? [hero.location_id]
          : [],
      talked_npc_ids: [],
      skirmish_completed: false,
    };
    const initialProgressJson = JSON.stringify(initialProgress);

    const todayKey = getTodayDateKey();
    const existing = db
      .prepare('SELECT * FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ?')
      .get(userId, quest.id) as QuestRow | undefined;

    if (existing) {
      if (existing.status === 'active') {
        throw new AppError(409, 'Это задание уже активно.');
      }
      if (!quest.repeatableDaily) {
        throw new AppError(409, 'Это сюжетное задание уже выполнено.');
      }
      if (existing.completed_date === todayKey) {
        throw new AppError(409, 'Ежедневный контракт уже выполнен сегодня. Приходите завтра!');
      }

      db.prepare(
        `UPDATE idle_rpg_quests
         SET status = 'active', stage_id = ?, kills_done = 0, progress_json = ?, last_outcome_json = NULL,
             accepted_at = datetime('now'), updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(quest.initialStageId, initialProgressJson, userId, quest.id);
    } else {
      db.prepare(
        `INSERT INTO idle_rpg_quests (user_id, quest_id, status, stage_id, kills_done, progress_json)
         VALUES (?, ?, 'active', ?, 0, ?)`
      ).run(userId, quest.id, quest.initialStageId, initialProgressJson);
    }

    let logs = appendLog(
      parseLog(hero.log_json),
      'quest',
      `Принято задание: «${quest.title}».`
    );

    logs = applyQuestNpcMovesInTx(db, userId, world, quest.npcMovesOnAccept, quest.id, logs, nowMs);
    const initialStage = quest.stages[quest.initialStageId];
    if (initialStage?.npcMovesOnEnter?.length) {
      logs = applyQuestNpcMovesInTx(db, userId, world, initialStage.npcMovesOnEnter, quest.id, logs, nowMs);
    }

    if (quest.equipsAllTalismansOnAccept) {
      const allTalismans = [...RPG_TALISMAN_IDS];
      const boostedState = resolveHeroFatigueState(
        hero,
        inventory,
        settings,
        nowMs,
        hero.level,
        allTalismans
      );
      const nextFatigue = Math.min(beforeState.currentFatigue, boostedState.stats.maxFatigue);
      logs = appendLog(
        logs,
        'buff',
        'Все 12 Печатей Зверей сняты с Хранилища! Вы обрели колоссальную мощь Двенадцати Зверей перед схваткой с Пепельным Императором Шэнем!'
      );
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET held_talismans_json = ?, hp = ?, fatigue = ?, log_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        JSON.stringify(allTalismans),
        boostedState.stats.maxHp,
        nextFatigue,
        JSON.stringify(logs),
        userId
      );
    } else {
      db.prepare(
        `UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
      ).run(JSON.stringify(logs), userId);
    }

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function completeQuestSkirmish(
  db: AppDatabase,
  userId: number,
  questId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof questId !== 'string' || !questId.trim()) {
    throw new AppError(400, 'Укажите идентификатор задания.');
  }
  const world = getEldoriaWorldRegistry(db);
  const quest = world.getQuestById(questId.trim());
  if (!quest || !quest.skirmishChallenge) {
    throw new AppError(404, 'Задание со стычкой не найдено.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);

    const qRow = db
      .prepare(`SELECT * FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ? AND status = 'active'`)
      .get(userId, quest.id) as QuestRow | undefined;

    if (!qRow) {
      throw new AppError(404, 'Задание не активно.');
    }

    const progress = parseQuestProgress(qRow.progress_json);
    if (!progress.skirmish_completed) {
      const nextProgress: StoredQuestProgress = {
        ...progress,
        skirmish_completed: true,
      };
      db.prepare(
        `UPDATE idle_rpg_quests
         SET progress_json = ?, updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(JSON.stringify(nextProgress), userId, quest.id);

      let nextLogs = appendLog(
        parseLog(hero.log_json),
        'quest',
        quest.skirmishChallenge!.victoryNotice ??
          `Победа в стычке «${quest.skirmishChallenge!.title}»! Вернитесь к NPC, чтобы завершить задание «${quest.title}».`
      );
      if (quest.skirmishChallenge!.npcMovesOnSkirmishComplete?.length) {
        nextLogs = applyQuestNpcMovesInTx(
          db,
          userId,
          world,
          quest.skirmishChallenge!.npcMovesOnSkirmishComplete,
          quest.id,
          nextLogs,
          nowMs
        );
      }
      db.prepare(
        `UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
      ).run(JSON.stringify(nextLogs), userId);
    }

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function resolveQuestChoice(
  db: AppDatabase,
  userId: number,
  questId: unknown,
  choiceId: unknown,
  nowMs = Date.now()
): { state: IdleRpgStateDTO; completion: QuestCompletionRewardDTO | null; outcome: QuestCheckOutcomeDTO } {
  if (typeof questId !== 'string' || typeof choiceId !== 'string') {
    throw new AppError(400, 'Укажите задание и выбранное действие.');
  }
  const world = getEldoriaWorldRegistry(db);
  const quest = world.getQuestById(questId.trim());
  if (!quest) {
    throw new AppError(404, 'Задание не найдено.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);
    const settings = getIdleRpgFatigueSettings(db);

    const qRow = db
      .prepare(`SELECT * FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ? AND status = 'active'`)
      .get(userId, quest.id) as QuestRow | undefined;

    if (!qRow) {
      throw new AppError(404, 'Задание не активно.');
    }

    const progress = parseQuestProgress(qRow.progress_json);

    if (
      quest.requiredVisitLocationId &&
      hero.location_id !== quest.requiredVisitLocationId &&
      !progress.visited_location_ids.includes(quest.requiredVisitLocationId)
    ) {
      const visitLocName =
        world.getLocationByIdStrict(quest.requiredVisitLocationId)?.name ??
        quest.requiredVisitLocationId;
      throw new AppError(
        400,
        `Сначала отправьтесь в локацию «${visitLocName}», чтобы выполнить цель похода.`
      );
    }

    if (
      quest.requiredTalkNpcId &&
      !progress.talked_npc_ids.includes(quest.requiredTalkNpcId)
    ) {
      const talkNpcName = world.npcMap[quest.requiredTalkNpcId]?.name ?? quest.requiredTalkNpcId;
      throw new AppError(
        400,
        `Сначала поговорите с персонажем «${talkNpcName}», чтобы продолжить задание.`
      );
    }

    if (quest.requiredKills && qRow.kills_done < quest.requiredKills) {
      const reqEnemy = quest.requiredEnemyId ? world.enemyMap[quest.requiredEnemyId]?.name : null;
      const reqLoc = quest.requiredBattleLocationId
        ? world.getLocationByIdStrict(quest.requiredBattleLocationId)?.name ??
          quest.requiredBattleLocationId
        : null;
      const targetText = reqEnemy
        ? `«${reqEnemy}»${reqLoc ? ` в «${reqLoc}»` : ''}`
        : `врагов в «${reqLoc ?? 'враждебной локации'}»`;
      throw new AppError(
        400,
        `Сначала победите ${targetText} (${qRow.kills_done}/${quest.requiredKills}).`
      );
    }

    const stage = quest.stages[qRow.stage_id];
    if (!stage) {
      throw new AppError(500, 'Этап задания не найден.');
    }

    if (stage.requiredSkirmishComplete && !progress.skirmish_completed) {
      throw new AppError(
        400,
        quest.skirmishChallenge
          ? `Сначала одержите победу в стычке «${quest.skirmishChallenge.title}».`
          : 'Сначала одержите победу в сюжетной стычке.'
      );
    }

    const placements = getUserNpcPlacements(db, userId);
    const effectiveNpcId =
      stage.requiredNpcId ?? (!stage.requiredLocationId ? quest.npcId : undefined);
    const effectiveLocId =
      stage.requiredLocationId ?? (!effectiveNpcId ? quest.locationId : undefined);

    if (effectiveLocId && hero.location_id !== effectiveLocId) {
      const stageLocName =
        world.getLocationByIdStrict(effectiveLocId)?.name ?? effectiveLocId;
      throw new AppError(
        400,
        `Чтобы сделать этот выбор, перейдите в локацию «${stageLocName}».`
      );
    }

    if (effectiveNpcId && !isCompanionInParty(db, userId, effectiveNpcId)) {
      const reqNpc = world.npcMap[effectiveNpcId];
      const npcRuntime = buildUserNpcRuntimeMap(db, userId, world, hero.level, nowMs, placements);
      const reqNpcLoc = resolveEffectiveNpcLocation(world, placements, effectiveNpcId, npcRuntime);
      const expectedLocId = reqNpcLoc?.locationId ?? reqNpc?.locationId ?? quest.locationId;
      if (expectedLocId && hero.location_id !== expectedLocId) {
        const npcLocName =
          world.getLocationByIdStrict(expectedLocId)?.name ?? expectedLocId;
        throw new AppError(
          400,
          reqNpc
            ? `Этот выбор делается у «${reqNpc.name}» в локации «${npcLocName}».`
            : `Чтобы сделать этот выбор, перейдите в локацию «${npcLocName}».`
        );
      }
    }

    const choice = stage.choices.find((c) => c.id === choiceId.trim());
    if (!choice) {
      throw new AppError(400, 'Недопустимый вариант выбора для текущего этапа.');
    }

    const inventory = listRawInventory(db, userId);
    const activeBackstoryId = getEffectiveBackstoryId(hero);
    const currentHeldTalismans = parseTalismanIds(hero.held_talismans_json);
    const beforeState = resolveHeroFatigueState(
      hero,
      inventory,
      settings,
      nowMs,
      hero.level,
      currentHeldTalismans
    );
    if (stage.requiredFatigueZero && !progress.rested_to_zero && beforeState.currentFatigue > 0) {
      throw new AppError(
        400,
        `Сначала полностью отдохните до 0 усталости (сейчас ${beforeState.currentFatigue}/${beforeState.stats.maxFatigue}). Поспите в городе или замке либо используйте припасы.`
      );
    }
    requireNotExhausted(beforeState.currentFatigue, beforeState.stats.maxFatigue);
    const { classInfo, stats } = beforeState;
    const spentFatigue = addFatigue(beforeState.currentFatigue, settings.quest_cost, stats.maxFatigue);
    const fatigueCostSuffix = settings.quest_cost > 0 ? ` (+${settings.quest_cost} уст.)` : '';

    let passed = true;
    let roll: number | null = null;
    let statBonus: number | null = null;
    let classBonus: number | null = null;
    let total: number | null = null;
    let dc: number | null = null;
    let hpLost = 0;

    if (choice.check) {
      roll = randomIntInclusive(1, 20);
      const statVal = stats[choice.check.stat];
      statBonus = statVal * 2;
      classBonus = choice.check.favoredClasses?.includes(classInfo.id) ? 4 : 0;
      total = roll + statBonus + classBonus;
      dc = choice.check.dc;
      // Natural 20 always succeeds; natural 1 always fails
      passed = roll === 20 ? true : roll === 1 ? false : total >= dc;
      if (!passed && choice.failureHpDamage && choice.failureHpDamage > 0) {
        hpLost = Math.min(Math.max(1, hero.hp - 1), choice.failureHpDamage);
      }
    }

    const narrative = passed
      ? choice.successNarrative
      : choice.failureNarrative ?? choice.successNarrative;

    const outcome: QuestCheckOutcomeDTO = {
      choice_label: choice.label,
      passed,
      stat: choice.check?.stat ?? null,
      roll,
      stat_bonus: statBonus,
      class_bonus: classBonus,
      total,
      dc,
      narrative,
      hp_lost: hpLost,
    };

    const nextStageId = passed
      ? choice.successNextStageId
      : choice.failureNextStageId !== undefined
        ? choice.failureNextStageId
        : choice.successNextStageId;

    let nextHp = Math.max(1, hero.hp - hpLost);
    let logs = parseLog(hero.log_json);
    let completion: QuestCompletionRewardDTO | null = null;

    const choiceNpcMoves = passed ? choice.npcMovesOnSuccess : choice.npcMovesOnFailure;
    if (choiceNpcMoves?.length) {
      logs = applyQuestNpcMovesInTx(db, userId, world, choiceNpcMoves, quest.id, logs, nowMs);
    }

    if (nextStageId && quest.stages[nextStageId]) {
      // Advance to next branching stage
      db.prepare(
        `UPDATE idle_rpg_quests
         SET stage_id = ?, last_outcome_json = ?, updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(nextStageId, JSON.stringify(outcome), userId, quest.id);

      const nextStageDef = quest.stages[nextStageId];
      if (nextStageDef?.npcMovesOnEnter?.length) {
        logs = applyQuestNpcMovesInTx(
          db,
          userId,
          world,
          nextStageDef.npcMovesOnEnter,
          quest.id,
          logs,
          nowMs
        );
      }

      logs = appendLog(
        logs,
        'quest',
        `Задание «${quest.title}»: ${passed ? 'проверка пройдена' : 'испытание далось нелегко'}${fatigueCostSuffix}.`
      );
      if (spentFatigue >= stats.maxFatigue) {
        logs = appendLog(
          logs,
          'system',
          'Шкала усталости заполнена! Отправляйтесь в мирный город и ложитесь спать или передохните.'
        );
      }

      const teleportLocationId =
        passed &&
        choice.teleportHeroLocationIdOnSuccess &&
        world.getLocationByIdStrict(choice.teleportHeroLocationIdOnSuccess)
          ? choice.teleportHeroLocationIdOnSuccess
          : hero.location_id;

      db.prepare(
        `UPDATE idle_rpg_heroes
         SET hp = ?, fatigue = ?, fatigue_buffs_json = ?, log_json = ?, location_id = ?, in_battle_arena = 0, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        nextHp,
        spentFatigue,
        serializeFatigueBuffs(beforeState.activeBuffs),
        JSON.stringify(logs),
        teleportLocationId,
        userId
      );
    } else {
      // Complete quest and award RPG + Site rewards atomically!
      const todayKey = getTodayDateKey();
      const mult = passed
        ? choice.successRewardMultiplier ?? 1
        : choice.failureRewardMultiplier ?? 0.85;

      const xpGained = Math.round(quest.rewards.xp * mult);
      const goldGained = Math.round(quest.rewards.gold * mult);

      const lv = applyLevelUps(hero.level, hero.xp + xpGained);
      const leveledUp = lv.levelsGained > 0;

      // Update held/vaulted talisman state when completing storyline chapters
      let nextHeldTalismans = [...currentHeldTalismans];
      let nextVaultedTalismans = parseTalismanIds(hero.vaulted_talismans_json);
      let talismanGranted: RpgTalismanId | null = null;
      let talismanSubmitted: RpgTalismanId | null = null;

      if (quest.grantsTalismanId) {
        if (!nextHeldTalismans.includes(quest.grantsTalismanId)) {
          nextHeldTalismans.push(quest.grantsTalismanId);
        }
        talismanGranted = quest.grantsTalismanId;
      }
      if (quest.submitsTalismanId) {
        nextHeldTalismans = nextHeldTalismans.filter((id) => id !== quest.submitsTalismanId);
        if (!nextVaultedTalismans.includes(quest.submitsTalismanId)) {
          nextVaultedTalismans.push(quest.submitsTalismanId);
        }
        talismanSubmitted = quest.submitsTalismanId;
      }
      if (quest.sealsAllTalismansOnComplete) {
        nextHeldTalismans = [];
        nextVaultedTalismans = [...RPG_TALISMAN_IDS];
      }

      const nextComputed = computeHeroStats(
        lv.level,
        getEquippedTemplates(inventory),
        activeBackstoryId,
        nextHeldTalismans,
        settings.base_fatigue,
        beforeState.buffBonus
      );
      if (leveledUp) {
        nextHp = nextComputed.stats.maxHp;
      } else if (nextComputed.stats.maxHp > stats.maxHp) {
        nextHp = Math.min(
          nextComputed.stats.maxHp,
          nextHp + (nextComputed.stats.maxHp - stats.maxHp)
        );
      } else {
        nextHp = Math.min(nextHp, nextComputed.stats.maxHp);
      }

      const nextFatigue = Math.min(spentFatigue, nextComputed.stats.maxFatigue);

      // 1. Grant RPG equipment items
      const rpgItemsAwarded: EquipmentTemplate[] = [];
      for (const tplId of quest.rewards.rpgItemIds ?? []) {
        const added = addRpgItemToInventory(db, userId, tplId, null);
        if (added) rpgItemsAwarded.push(added);
      }

      const rewardOverride = db
        .prepare(
          `SELECT quest_id, site_coins, site_inventory_item_id, updated_by_username, updated_at
           FROM idle_rpg_quest_rewards
           WHERE quest_id = ?`
        )
        .get(quest.id) as QuestRewardOverrideRow | undefined;

      const effectiveSiteCoins = rewardOverride
        ? rewardOverride.site_coins
        : quest.rewards.siteCoins;
      const effectiveSiteItemId = rewardOverride
        ? rewardOverride.site_inventory_item_id
        : (quest.rewards.siteInventoryItemId ?? null);

      // 2. Grant real site е-баллы (subject to daily cap)
      const earnedToday = getSiteCoinsEarnedToday(db, userId, todayKey);
      const dailyLimit = getIdleRpgSiteCoinsLimitSettings(db).daily_limit;
      const remainingDaily = Math.max(0, dailyLimit - earnedToday);
      const rawSiteCoins =
        effectiveSiteCoins > 0
          ? Math.max(1, Math.round(effectiveSiteCoins * (passed ? 1 : 0.75)))
          : 0;
      const siteCoinsAwarded = Math.min(rawSiteCoins, remainingDaily);
      const siteCoinsCapped = rawSiteCoins > remainingDaily;

      if (siteCoinsAwarded > 0) {
        db.prepare(
          `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
           VALUES (?, ?, 'minigame_reward', ?, ?)`
        ).run(userId, siteCoinsAwarded, IDLE_RPG_GAME_ID, todayKey);

        db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
          siteCoinsAwarded,
          userId
        );
      }

      // 3. Grant real site inventory reward item into `user_inventory` (STRICTLY gated by `eldoria_reward = 1` and unified per-user limit)
      let siteItemAwarded: QuestCompletionRewardDTO['site_item_awarded'] = null;
      let siteItemSkippedDueToLimit: { name: string; limit: number } | null = null;
      if (effectiveSiteItemId) {
        const shopItem = db
          .prepare(
            'SELECT id, name, stackable, max_per_user FROM shop_items WHERE id = ? AND eldoria_reward = 1'
          )
          .get(effectiveSiteItemId) as
          | { id: string; name: string; stackable: number; max_per_user: number | null }
          | undefined;

        if (shopItem) {
          const effectiveLimit = getEffectiveItemLimit(shopItem);
          const { used } = getUserItemLimitUsage(db, userId, shopItem.id);
          const canGrant = effectiveLimit === null || used + 1 <= effectiveLimit;

          if (canGrant) {
            db.prepare(
              `INSERT INTO user_inventory (user_id, item_id, quantity)
               VALUES (?, ?, 1)
               ON CONFLICT(user_id, item_id) DO UPDATE SET
                 quantity = quantity + 1,
                 updated_at = datetime('now')`
            ).run(userId, shopItem.id);

            recordUserItemAcquisition(db, userId, shopItem.id, 1, 'eldoria_quest');

            siteItemAwarded = {
              item_id: shopItem.id,
              name: shopItem.name,
              quantity: 1,
            };
          } else if (effectiveLimit !== null) {
            siteItemSkippedDueToLimit = {
              name: shopItem.name,
              limit: effectiveLimit,
            };
          }
        }
      }

      db.prepare(
        `UPDATE idle_rpg_quests
         SET status = 'completed', last_outcome_json = ?, completed_date = ?, updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(JSON.stringify(outcome), todayKey, userId, quest.id);

      const rewardParts: string[] = [`+${xpGained} XP`, `+${goldGained} з.`];
      if (siteCoinsAwarded > 0) rewardParts.push(`+${siteCoinsAwarded} Е на сайт`);
      if (siteItemAwarded) rewardParts.push(`предмет «${siteItemAwarded.name}» в инвентарь сайта`);

      logs = appendLog(
        logs,
        'quest',
        `Задание «${quest.title}» завершено${fatigueCostSuffix}! Награда: ${rewardParts.join(', ')}.`
      );
      if (siteItemSkippedDueToLimit) {
        logs = appendLog(
          logs,
          'system',
          `Предмет «${siteItemSkippedDueToLimit.name}» не выдан: достигнут лимит получения на игрока (${siteItemSkippedDueToLimit.limit} шт.).`
        );
      }
      if (nextFatigue >= nextComputed.stats.maxFatigue) {
        logs = appendLog(
          logs,
          'system',
          'Шкала усталости заполнена! Отправляйтесь в мирный город и ложитесь спать или передохните.'
        );
      }

      if (talismanGranted) {
        const tDef = getTalismanById(talismanGranted);
        if (tDef) {
          logs = appendLog(
            logs,
            'buff',
            `Получена ${tDef.name} (${tDef.powerName})! Сильный бафф активен: ${tDef.buffSummary}.`
          );
        }
      }
      if (talismanSubmitted) {
        const tDef = getTalismanById(talismanSubmitted);
        if (tDef) {
          logs = appendLog(
            logs,
            'quest',
            `${tDef.name} запечатана в Хранилище (${nextVaultedTalismans.length}/12). Пора искать следующую Печать!`
          );
        }
      }
      if (quest.sealsAllTalismansOnComplete) {
        logs = appendLog(
          logs,
          'quest',
          'Пепельный Император Шэнь вновь обращён в камень! Все 12 Печатей Зверей заперты в Хранилище Элдории.'
        );
      }

      if (quest.npcMovesOnComplete?.length) {
        logs = applyQuestNpcMovesInTx(db, userId, world, quest.npcMovesOnComplete, quest.id, logs, nowMs);
      }

      const autoRecruitedCompanions: { npc_id: string; name: string }[] = [];
      const unlockedRecruitCompanions: { npc_id: string; name: string }[] = [];
      if (quest.autoRecruitNpcIdsOnComplete?.length) {
        const existingCompanions = db
          .prepare(
            `SELECT user_id, npc_id, slot_index, hp, recruited_at, updated_at
             FROM idle_rpg_companions
             WHERE user_id = ?
             ORDER BY slot_index ASC`
          )
          .all(userId) as CompanionRow[];
        const usedSlots = new Set(existingCompanions.map((c) => c.slot_index));

        for (const recruitNpcId of quest.autoRecruitNpcIdsOnComplete) {
          const targetNpc = world.npcMap[recruitNpcId];
          if (!targetNpc) continue;
          if (existingCompanions.some((c) => c.npc_id === targetNpc.id)) continue;

          if (existingCompanions.length < MAX_PARTY_COMPANIONS) {
            let freeSlot = 0;
            while (usedSlots.has(freeSlot) && freeSlot < MAX_PARTY_COMPANIONS) {
              freeSlot += 1;
            }
            const defaultTemplates = targetNpc.equippedIds
              .map((id) => world.getEquipmentById(id))
              .filter((t): t is EquipmentTemplate => Boolean(t));
            const rawCompComputed = computeHeroStats(
              lv.level,
              defaultTemplates,
              null,
              [],
              settings.base_fatigue,
              0
            );
            const initialCompHp = Math.max(40, Math.round(rawCompComputed.stats.maxHp * 0.85));

            db.prepare(
              `INSERT INTO idle_rpg_companions (user_id, npc_id, slot_index, hp)
               VALUES (?, ?, ?, ?)`
            ).run(userId, targetNpc.id, freeSlot, initialCompHp);

            usedSlots.add(freeSlot);
            existingCompanions.push({
              user_id: userId,
              npc_id: targetNpc.id,
              slot_index: freeSlot,
              hp: initialCompHp,
              recruited_at: '',
              updated_at: '',
            });
            autoRecruitedCompanions.push({ npc_id: targetNpc.id, name: targetNpc.name });
            logs = appendLog(
              logs,
              'buff',
              `«${targetNpc.name}» присоединился к вашему отряду! Теперь он путешествует и сражается рядом с вами.`
            );
          } else {
            unlockedRecruitCompanions.push({ npc_id: targetNpc.id, name: targetNpc.name });
            logs = appendLog(
              logs,
              'quest',
              `«${targetNpc.name}» готов присоединиться к отряду! Освободите место и пригласите его через «Взять в отряд».`
            );
          }
        }
      }

      const autoNext = syncAutoAcceptedQuestsInTx(
        db,
        userId,
        world,
        hero.location_id,
        logs,
        nowMs
      );
      logs = autoNext.logs;

      let finalLevel = lv.level;
      let finalXp = lv.xp;
      let finalGoldValue = hero.gold + goldGained;
      let finalHp = nextHp;
      let finalFatigue = nextFatigue;
      let finalLeveledUp = leveledUp;
      const finalRpgItemsAwarded = quest.postCompleteHeroReset?.clearUnequippedInventory
        ? []
        : rpgItemsAwarded;

      if (quest.postCompleteHeroReset) {
        const resetCfg = quest.postCompleteHeroReset;
        if (resetCfg.clearUnequippedInventory) {
          db.prepare(
            `DELETE FROM idle_rpg_inventory
             WHERE user_id = ? AND equipped_slot IS NULL AND companion_npc_id IS NULL`
          ).run(userId);
        }
        if (typeof resetCfg.setLevel === 'number') {
          finalLevel = Math.max(1, Math.floor(resetCfg.setLevel));
          finalXp = 0;
          finalLeveledUp = finalLevel > hero.level;
          const resetComputed = computeHeroStats(
            finalLevel,
            getEquippedTemplates(inventory),
            activeBackstoryId,
            nextHeldTalismans,
            settings.base_fatigue,
            beforeState.buffBonus
          );
          finalHp = resetComputed.stats.maxHp;
          finalFatigue = Math.min(spentFatigue, resetComputed.stats.maxFatigue);
        }
        if (typeof resetCfg.setGold === 'number') {
          finalGoldValue = Math.max(0, Math.floor(resetCfg.setGold));
        }
        logs = appendLog(
          logs,
          'system',
          `После пробуждения: инвентарь очищен (надетая экипировка сохранена), уровень установлен на ${finalLevel}, золото — ${finalGoldValue} з.`
        );
      }

      db.prepare(
        `UPDATE idle_rpg_heroes
         SET level = ?, xp = ?, hp = ?, fatigue = ?, fatigue_buffs_json = ?, gold = ?,
             quests_completed_count = quests_completed_count + 1,
             held_talismans_json = ?, vaulted_talismans_json = ?,
             log_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        finalLevel,
        finalXp,
        finalHp,
        finalFatigue,
        serializeFatigueBuffs(beforeState.activeBuffs),
        finalGoldValue,
        JSON.stringify(nextHeldTalismans),
        JSON.stringify(nextVaultedTalismans),
        JSON.stringify(logs),
        userId
      );

      completion = {
        quest_id: quest.id,
        quest_title: quest.title,
        xp_gained: xpGained,
        gold_gained: goldGained,
        site_coins_awarded: siteCoinsAwarded,
        site_coins_capped: siteCoinsCapped,
        leveled_up: finalLeveledUp,
        new_level: finalLevel,
        rpg_items_awarded: finalRpgItemsAwarded,
        site_item_awarded: siteItemAwarded,
        outcome,
        talisman_granted: talismanGranted,
        talisman_submitted: talismanSubmitted,
        ...(autoRecruitedCompanions.length > 0
          ? { auto_recruited_companions: autoRecruitedCompanions }
          : {}),
        ...(unlockedRecruitCompanions.length > 0
          ? { unlocked_recruit_companions: unlockedRecruitCompanions }
          : {}),
      };
    }

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;

    return {
      state: buildStateDto(db, updatedHero, nowMs, null),
      completion,
      outcome,
    };
  });

  return tx.immediate();
}

function buildAdminQuestRewardDto(
  world: EldoriaWorldRegistry,
  quest: QuestDefinition,
  override: QuestRewardOverrideRow | undefined,
  eligibleById: Map<string, AdminRpgRewardEligibleItemDTO>,
  allShopItemNames: Map<string, string>
): AdminRpgQuestRewardDTO {
  const npc = world.npcMap[quest.npcId];
  const loc = world.getLocationByIdStrict(quest.locationId);
  const siteCoins = override ? override.site_coins : quest.rewards.siteCoins;
  const siteInventoryItemId = override
    ? override.site_inventory_item_id
    : (quest.rewards.siteInventoryItemId ?? null);
  const isEligible = siteInventoryItemId !== null && eligibleById.has(siteInventoryItemId);
  const itemName = siteInventoryItemId
    ? (eligibleById.get(siteInventoryItemId)?.name ?? allShopItemNames.get(siteInventoryItemId) ?? null)
    : null;

  return {
    quest_id: quest.id,
    title: quest.title,
    summary: quest.summary,
    npc_id: quest.npcId,
    npc_name: npc?.name ?? quest.npcId,
    location_id: quest.locationId,
    location_name: loc?.name ?? quest.locationId,
    min_level: quest.minLevel,
    repeatable_daily: Boolean(quest.repeatableDaily),
    storyline_id: quest.storylineId ?? null,
    storyline_step: quest.storylineStep ?? null,
    default_site_coins: quest.rewards.siteCoins,
    default_site_inventory_item_id: quest.rewards.siteInventoryItemId ?? null,
    site_coins: siteCoins,
    site_inventory_item_id: siteInventoryItemId,
    site_inventory_item_name: itemName,
    site_inventory_item_eligible: isEligible,
    is_customized: Boolean(override),
    updated_by_username: override?.updated_by_username ?? null,
    updated_at: override?.updated_at ?? null,
  };
}

function loadAllShopItemNamesMap(db: AppDatabase): Map<string, string> {
  const rows = db.prepare('SELECT id, name FROM shop_items').all() as Array<{
    id: string;
    name: string;
  }>;
  return new Map(rows.map((r) => [r.id, r.name]));
}

export function listIdleRpgQuestRewardsForAdmin(db: AppDatabase): AdminRpgQuestRewardsResponseDTO {
  const world = getEldoriaWorldRegistry(db);
  const overrides = loadQuestRewardOverridesMap(db);
  const eligibleItems = loadEligibleRewardShopItems(db);
  const eligibleById = new Map(eligibleItems.map((item) => [item.id, item]));
  const allShopItemNames = loadAllShopItemNamesMap(db);

  const quests = world.quests.map((quest) =>
    buildAdminQuestRewardDto(world, quest, overrides.get(quest.id), eligibleById, allShopItemNames)
  );

  return {
    quests,
    eligible_items: eligibleItems,
    site_coins_limit_settings: getIdleRpgSiteCoinsLimitSettings(db),
  };
}

export function updateIdleRpgQuestRewardsForAdmin(
  db: AppDatabase,
  rawQuestId: unknown,
  payload: {
    site_coins?: unknown;
    site_inventory_item_id?: unknown;
  },
  adminUser: { id: number; username: string }
): AdminRpgQuestRewardDTO {
  const world = getEldoriaWorldRegistry(db);
  const questId = typeof rawQuestId === 'string' ? rawQuestId.trim() : '';
  const quest = world.getQuestById(questId);
  if (!quest) {
    throw new AppError(404, 'Квест Элдории не найден.');
  }

  const parsedSiteCoins =
    payload.site_coins === undefined || payload.site_coins === null || payload.site_coins === ''
      ? quest.rewards.siteCoins
      : Number(payload.site_coins);

  if (
    !Number.isInteger(parsedSiteCoins) ||
    parsedSiteCoins < 0 ||
    parsedSiteCoins > MAX_ADMIN_QUEST_SITE_COINS
  ) {
    throw new AppError(
      400,
      `Награда в е-баллах должна быть целым числом от 0 до ${MAX_ADMIN_QUEST_SITE_COINS}.`
    );
  }

  let nextItemId: string | null = null;
  if (
    payload.site_inventory_item_id !== undefined &&
    payload.site_inventory_item_id !== null &&
    payload.site_inventory_item_id !== ''
  ) {
    if (typeof payload.site_inventory_item_id !== 'string') {
      throw new AppError(400, 'Некорректный идентификатор предмета-награды.');
    }
    const trimmedItemId = payload.site_inventory_item_id.trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(trimmedItemId)) {
      throw new AppError(400, 'Некорректный идентификатор предмета-награды.');
    }
    nextItemId = trimmedItemId;
  }

  const tx = db.transaction(() => {
    if (nextItemId !== null) {
      const shopItem = db
        .prepare('SELECT id, eldoria_reward FROM shop_items WHERE id = ?')
        .get(nextItemId) as { id: string; eldoria_reward: number } | undefined;

      if (!shopItem) {
        throw new AppError(404, 'Указанный предмет не найден в магазине.');
      }
      if (!shopItem.eldoria_reward) {
        throw new AppError(
          400,
          'Этот предмет нельзя выдать в качестве награды в Элдории. Включите переключатель «Награда в Элдории» в настройках предмета магазина.'
        );
      }
    }

    db.prepare(
      `INSERT INTO idle_rpg_quest_rewards (
         quest_id, site_coins, site_inventory_item_id,
         updated_by_user_id, updated_by_username, updated_at
       )
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(quest_id) DO UPDATE SET
         site_coins = excluded.site_coins,
         site_inventory_item_id = excluded.site_inventory_item_id,
         updated_by_user_id = excluded.updated_by_user_id,
         updated_by_username = excluded.updated_by_username,
         updated_at = datetime('now')`
    ).run(quest.id, parsedSiteCoins, nextItemId, adminUser.id, adminUser.username);

    const override = db
      .prepare(
        `SELECT quest_id, site_coins, site_inventory_item_id, updated_by_username, updated_at
         FROM idle_rpg_quest_rewards
         WHERE quest_id = ?`
      )
      .get(quest.id) as QuestRewardOverrideRow | undefined;

    const eligibleItems = loadEligibleRewardShopItems(db);
    const eligibleById = new Map(eligibleItems.map((item) => [item.id, item]));
    const allShopItemNames = loadAllShopItemNamesMap(db);
    return buildAdminQuestRewardDto(world, quest, override, eligibleById, allShopItemNames);
  });

  return tx.immediate();
}

export function resetIdleRpgQuestRewardsForAdmin(
  db: AppDatabase,
  rawQuestId: unknown
): AdminRpgQuestRewardDTO {
  const world = getEldoriaWorldRegistry(db);
  const questId = typeof rawQuestId === 'string' ? rawQuestId.trim() : '';
  const quest = world.getQuestById(questId);
  if (!quest) {
    throw new AppError(404, 'Квест Элдории не найден.');
  }

  db.prepare('DELETE FROM idle_rpg_quest_rewards WHERE quest_id = ?').run(quest.id);

  const eligibleItems = loadEligibleRewardShopItems(db);
  const eligibleById = new Map(eligibleItems.map((item) => [item.id, item]));
  const allShopItemNames = loadAllShopItemNamesMap(db);
  return buildAdminQuestRewardDto(world, quest, undefined, eligibleById, allShopItemNames);
}

const TAVERN_PATRON_TOASTS_BY_CLASS: Readonly<Record<RpgClassId, readonly string[]>> = {
  warrior: [
    'Щит в царапинах, зато кружка полная! Садись, отдохни от дозора.',
    'После охоты в роще эль Брама восстанавливает силы лучше любого зелья.',
    'За крепкую сталь и надёжное плечо рядом!',
  ],
  barbarian: [
    'Две кружки медовухи! Моя секира сегодня хорошо поработала.',
    'У огня тепло, похлёбка густая — чего ещё желать путнику?',
    'Гоблины в роще шумели громко, но в таверне музыка куда приятнее!',
  ],
  mage: [
    'Изучаю старые заметки при свете свечей. Чашка пряного напитка отлично проясняет ум.',
    'Магия требует покоя — и немного горячего ужина в «Золотом Кубке».',
    'Говорят, в подвале таверны когда-то спрятали редкую руну... но я просто пью чай.',
  ],
  ranger: [
    'Тропы сегодня неспокойные. Заглянул на кружку эля перед новым походом.',
    'На ярмарке полно слухов, но самые точные всегда слышны за столиками здесь.',
    'Тетива ослаблена, плащ сохнет у очага — редкий час тишины.',
  ],
  paladin: [
    'Да осветит твой путь добрый свет, странник. Присоединяйся к нашему столу!',
    'Даже стражам света нужен привал в тёплой таверне.',
    'За мир в Дубовом Щите и удачу всем искателям приключений!',
  ],
  rogue: [
    'Тсс... присаживайся. Я здесь просто греюсь и считаю монеты, честно.',
    'Люблю угловые столики: отсюда видно и барную стойку, и каждого гостя.',
    'Если услышишь звон монет — это не я, это ветер в дымоходе.',
  ],
  necromancer: [
    'Не пугайся, тени сегодня отдыхают снаружи. Внутри — только похлёбка и эль.',
    'В Затопленных Руинах сыро, а здесь очаг трещит так уютно...',
    'Поднимем кружки за тех, кто возвращается из походов живым и с добычей.',
  ],
  wanderer: [
    'Дороги Элдории длинные, но все они рано или поздно ведут в «Золотой Кубок».',
    'Заглянул перевести дух перед следующим заданием. Удачной дороги!',
    'Лучшая часть любого приключения — истории за кружкой эля в конце дня.',
  ],
};

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

interface TavernCandidateRow {
  user_id: number;
  username: string;
  character_name: string;
  gender: string;
  level: number;
  battles_won: number;
  quests_completed_count: number;
  location_id: string;
}

/**
 * Selects 1–3 random created heroes of other users to appear seated at tables
 * inside the «Золотой Кубок» tavern whenever a player enters.
 * Users who have not created a hero in Eldoria are strictly excluded.
 */
export function getTavernPatrons(
  db: AppDatabase,
  currentUserId: number
): TavernPatronsResponseDTO {
  const world = getEldoriaWorldRegistry(db);
  const rows = db
    .prepare(
      `SELECT
         u.id AS user_id,
         u.username AS username,
         h.character_name AS character_name,
         h.gender AS gender,
         h.level AS level,
         h.battles_won AS battles_won,
         h.quests_completed_count AS quests_completed_count,
         h.location_id AS location_id
       FROM users u
       INNER JOIN idle_rpg_heroes h ON h.user_id = u.id
       WHERE u.id != ?
         AND COALESCE(u.is_active, 1) = 1
         AND h.character_created = 1`
    )
    .all(currentUserId) as TavernCandidateRow[];

  if (rows.length === 0) {
    return { patrons: [], total_other_players: 0 };
  }

  const shuffledHeroes = shuffleInPlace([...rows]);
  const desiredCount = 1 + crypto.randomInt(3); // 1, 2, or 3
  const selectedRows = shuffledHeroes.slice(0, Math.min(desiredCount, shuffledHeroes.length));
  const seatSlots = shuffleInPlace<0 | 1 | 2>([0, 1, 2]);

  const patrons: TavernPatronDTO[] = selectedRows.map((row, idx) => {
    const inventory = listRawInventory(db, row.user_id, world);
    const equippedTemplates = getEquippedTemplates(inventory);
    const classInfo = resolveCharacterClass(equippedTemplates);

    const equippedWeapon =
      inventory.find((i) => i.equipped_slot === 'weapon' && i.template)?.template ?? null;

    const resolvedGender: RpgHeroGender = row.gender === 'female' ? 'female' : 'male';
    const resolvedName =
      row.character_name && row.character_name.trim().length > 0
        ? row.character_name.trim()
        : row.username;

    const locDef = row.location_id ? world.getLocationById(row.location_id) : null;
    const classToasts =
      TAVERN_PATRON_TOASTS_BY_CLASS[classInfo.id] ?? TAVERN_PATRON_TOASTS_BY_CLASS.wanderer;
    const toastLine = classToasts[crypto.randomInt(classToasts.length)];

    return {
      user_id: row.user_id,
      username: row.username,
      character_name: resolvedName,
      gender: resolvedGender,
      level: Math.max(1, row.level),
      class_id: classInfo.id,
      class_name: classInfo.name,
      class_accent_hex: classInfo.accentHex,
      battles_won: Math.max(0, row.battles_won),
      quests_completed_count: Math.max(0, row.quests_completed_count),
      equipped_weapon_name: equippedWeapon?.name ?? null,
      location_name: locDef?.name ?? 'Крепость Дубовый Щит',
      has_hero: true,
      table_slot: seatSlots[idx] ?? (idx as 0 | 1 | 2),
      toast_line: toastLine,
    };
  });

  return {
    patrons,
    total_other_players: rows.length,
  };
}

// ============================================================================
// CASTLE GAMBLING — SERVER-AUTHORITATIVE BLACKJACK VS. CROUPIER "СНЕЖОК"
// ============================================================================

const CASTLE_BLACKJACK_MIN_BET = 10;
const CASTLE_BLACKJACK_MAX_BET = 5000;
const BLACKJACK_SUITS: readonly BlackjackSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const BLACKJACK_RANKS: readonly BlackjackRank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

interface ServerBlackjackSession {
  shoe: BlackjackCardDTO[];
  handId: string | null;
  status: 'idle' | 'player_turn' | 'resolved';
  bet: number;
  playerCards: BlackjackCardDTO[];
  dealerCards: BlackjackCardDTO[];
  outcome: BlackjackOutcome;
  payout: number;
  netDelta: number;
  handsPlayed: number;
  handsWon: number;
  netSessionGold: number;
  cardSeq: number;
}

const castleBlackjackSessions = new Map<number, ServerBlackjackSession>();

function buildShuffledBlackjackShoe(decks = 6, startSeq = 1): {
  cards: BlackjackCardDTO[];
  nextSeq: number;
} {
  const cards: BlackjackCardDTO[] = [];
  let seq = startSeq;
  for (let d = 0; d < decks; d += 1) {
    for (const suit of BLACKJACK_SUITS) {
      for (const rank of BLACKJACK_RANKS) {
        cards.push({ id: `bj_${seq}`, suit, rank });
        seq += 1;
      }
    }
  }
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = cards[i];
    cards[i] = cards[j];
    cards[j] = tmp;
  }
  return { cards, nextSeq: seq };
}

function getOrCreateBlackjackSession(userId: number): ServerBlackjackSession {
  let session = castleBlackjackSessions.get(userId);
  if (!session) {
    const built = buildShuffledBlackjackShoe(6, 1);
    session = {
      shoe: built.cards,
      handId: null,
      status: 'idle',
      bet: 0,
      playerCards: [],
      dealerCards: [],
      outcome: null,
      payout: 0,
      netDelta: 0,
      handsPlayed: 0,
      handsWon: 0,
      netSessionGold: 0,
      cardSeq: built.nextSeq,
    };
    castleBlackjackSessions.set(userId, session);
  }
  return session;
}

function drawShoeCard(session: ServerBlackjackSession): BlackjackCardDTO {
  if (session.shoe.length < 30) {
    const rebuilt = buildShuffledBlackjackShoe(6, session.cardSeq);
    session.shoe = rebuilt.cards;
    session.cardSeq = rebuilt.nextSeq;
  }
  const card = session.shoe.pop();
  if (!card) {
    const rebuilt = buildShuffledBlackjackShoe(6, session.cardSeq);
    session.shoe = rebuilt.cards;
    session.cardSeq = rebuilt.nextSeq;
    return session.shoe.pop()!;
  }
  return card;
}

function evaluateBlackjackHand(cards: readonly BlackjackCardDTO[]): {
  total: number;
  soft: boolean;
  isNatural: boolean;
} {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 'A') {
      total += 11;
      aces += 1;
    } else if (c.rank === 'K' || c.rank === 'Q' || c.rank === 'J') {
      total += 10;
    } else {
      total += Number(c.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return {
    total,
    soft: aces > 0,
    isNatural: cards.length === 2 && total === 21,
  };
}

function toBlackjackHandDto(
  session: ServerBlackjackSession,
  heroGold: number
): CastleBlackjackHandDTO {
  const playerEval = evaluateBlackjackHand(session.playerCards);
  const hideHoleCard = session.status === 'player_turn' && session.dealerCards.length >= 2;
  const visibleDealerCards: BlackjackCardDTO[] = session.dealerCards.map((card, idx) =>
    hideHoleCard && idx === 1
      ? { id: card.id, suit: 'spades', rank: 'A', hidden: true }
      : { id: card.id, suit: card.suit, rank: card.rank, hidden: false }
  );
  const dealerEval = hideHoleCard
    ? evaluateBlackjackHand(session.dealerCards.slice(0, 1))
    : evaluateBlackjackHand(session.dealerCards);

  const isPlayerTurn = session.status === 'player_turn';
  return {
    hand_id: session.handId,
    status: session.status,
    bet: session.bet,
    player_cards: session.playerCards.map((c) => ({ ...c, hidden: false })),
    dealer_cards: visibleDealerCards,
    player_total: playerEval.total,
    player_soft: playerEval.soft,
    dealer_total: dealerEval.total,
    dealer_soft: dealerEval.soft,
    can_hit: isPlayerTurn && playerEval.total < 21,
    can_stand: isPlayerTurn,
    can_double:
      isPlayerTurn &&
      session.playerCards.length === 2 &&
      session.bet > 0 &&
      heroGold >= session.bet,
    outcome: session.outcome,
    payout: session.payout,
    net_delta: session.netDelta,
    min_bet: CASTLE_BLACKJACK_MIN_BET,
    max_bet: CASTLE_BLACKJACK_MAX_BET,
    hands_played: session.handsPlayed,
    hands_won: session.handsWon,
    net_session_gold: session.netSessionGold,
  };
}

function finalizeBlackjackRoundInTx(
  db: AppDatabase,
  userId: number,
  hero: HeroRow,
  session: ServerBlackjackSession,
  nowMs: number
): HeroRow {
  const playerEval = evaluateBlackjackHand(session.playerCards);
  let dealerEval = evaluateBlackjackHand(session.dealerCards);

  // If player hasn't busted and doesn't already have a settled natural blackjack, dealer draws to 17
  if (playerEval.total <= 21 && !(playerEval.isNatural && session.playerCards.length === 2)) {
    while (dealerEval.total < 17) {
      session.dealerCards.push(drawShoeCard(session));
      dealerEval = evaluateBlackjackHand(session.dealerCards);
    }
  }

  let outcome: Exclude<BlackjackOutcome, null>;
  let payout = 0;

  if (playerEval.total > 21) {
    outcome = 'bust';
    payout = 0;
  } else if (playerEval.isNatural && !dealerEval.isNatural) {
    outcome = 'blackjack';
    payout = Math.floor(session.bet * 2.5);
  } else if (dealerEval.isNatural && !playerEval.isNatural) {
    outcome = 'lose';
    payout = 0;
  } else if (dealerEval.total > 21) {
    outcome = 'dealer_bust';
    payout = session.bet * 2;
  } else if (playerEval.total > dealerEval.total) {
    outcome = 'win';
    payout = session.bet * 2;
  } else if (playerEval.total < dealerEval.total) {
    outcome = 'lose';
    payout = 0;
  } else {
    outcome = 'push';
    payout = session.bet;
  }

  const netDelta = payout - session.bet;
  session.status = 'resolved';
  session.outcome = outcome;
  session.payout = payout;
  session.netDelta = netDelta;
  session.handsPlayed += 1;
  if (outcome === 'blackjack' || outcome === 'win' || outcome === 'dealer_bust') {
    session.handsWon += 1;
  }
  session.netSessionGold += netDelta;

  let nextGold = hero.gold;
  const nowIso = new Date(nowMs).toISOString();
  if (payout > 0) {
    nextGold = hero.gold + payout;
    db.prepare(
      `UPDATE idle_rpg_heroes SET gold = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(nextGold, userId);
  }

  return {
    ...hero,
    gold: nextGold,
    updated_at: nowIso,
  };
}

export function getCastleBlackjackState(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): CastleBlackjackResponseDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    const session = getOrCreateBlackjackSession(userId);
    return {
      hand: toBlackjackHandDto(session, hero.gold),
      state: buildStateDto(db, hero, nowMs, null),
    };
  });
  return tx.immediate();
}

export function dealCastleBlackjackHand(
  db: AppDatabase,
  userId: number,
  rawBet: unknown,
  nowMs = Date.now()
): CastleBlackjackResponseDTO {
  const bet = typeof rawBet === 'number' ? rawBet : Number(rawBet);
  if (
    !Number.isFinite(bet) ||
    !Number.isInteger(bet) ||
    bet < CASTLE_BLACKJACK_MIN_BET ||
    bet > CASTLE_BLACKJACK_MAX_BET
  ) {
    throw new AppError(
      400,
      `Ставка должна быть целым числом от ${CASTLE_BLACKJACK_MIN_BET} до ${CASTLE_BLACKJACK_MAX_BET} золота.`
    );
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Сыграть в блэкджек со Снежком можно только в вашем замке.');
    }
    if (hero.active_combat_json) {
      throw new AppError(400, 'Завершите бой, прежде чем садиться за карточный стол.');
    }

    const session = getOrCreateBlackjackSession(userId);
    if (session.status === 'player_turn') {
      throw new AppError(400, 'Сначала завершите текущую раздачу.');
    }
    if (hero.gold < bet) {
      throw new AppError(400, 'Недостаточно золота для этой ставки.');
    }

    const nowIso = new Date(nowMs).toISOString();
    let updatedHero: HeroRow = {
      ...hero,
      gold: hero.gold - bet,
      updated_at: nowIso,
    };
    db.prepare(
      `UPDATE idle_rpg_heroes SET gold = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(updatedHero.gold, userId);

    session.handId = `hand_${nowMs}_${crypto.randomInt(100000)}`;
    session.status = 'player_turn';
    session.bet = bet;
    session.outcome = null;
    session.payout = 0;
    session.netDelta = -bet;
    session.playerCards = [drawShoeCard(session), drawShoeCard(session)];
    session.dealerCards = [drawShoeCard(session), drawShoeCard(session)];

    const playerEval = evaluateBlackjackHand(session.playerCards);
    const dealerEval = evaluateBlackjackHand(session.dealerCards);

    // Resolve natural 21 immediately
    if (playerEval.isNatural || dealerEval.isNatural) {
      updatedHero = finalizeBlackjackRoundInTx(db, userId, updatedHero, session, nowMs);
    }

    return {
      hand: toBlackjackHandDto(session, updatedHero.gold),
      state: buildStateDto(db, updatedHero, nowMs, null),
    };
  });

  return tx.immediate();
}

export function actCastleBlackjackHand(
  db: AppDatabase,
  userId: number,
  rawAction: unknown,
  nowMs = Date.now()
): CastleBlackjackResponseDTO {
  if (rawAction !== 'hit' && rawAction !== 'stand' && rawAction !== 'double') {
    throw new AppError(400, 'Неизвестное действие за карточным столом.');
  }
  const action: CastleBlackjackAction = rawAction;

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Карточный стол доступен только в вашем замке.');
    }

    const session = getOrCreateBlackjackSession(userId);
    if (session.status !== 'player_turn') {
      throw new AppError(400, 'Сейчас нет активной раздачи — сделайте ставку.');
    }

    let updatedHero = hero;

    if (action === 'hit') {
      session.playerCards.push(drawShoeCard(session));
      const evalNow = evaluateBlackjackHand(session.playerCards);
      if (evalNow.total >= 21) {
        updatedHero = finalizeBlackjackRoundInTx(db, userId, updatedHero, session, nowMs);
      }
    } else if (action === 'double') {
      if (session.playerCards.length !== 2) {
        throw new AppError(400, 'Удвоить ставку можно только при первых двух картах.');
      }
      if (updatedHero.gold < session.bet) {
        throw new AppError(400, 'Недостаточно золота для удвоения ставки.');
      }
      const extraBet = session.bet;
      updatedHero = {
        ...updatedHero,
        gold: updatedHero.gold - extraBet,
        updated_at: new Date(nowMs).toISOString(),
      };
      db.prepare(
        `UPDATE idle_rpg_heroes SET gold = ?, updated_at = datetime('now') WHERE user_id = ?`
      ).run(updatedHero.gold, userId);
      session.bet += extraBet;
      session.netDelta = -session.bet;
      session.playerCards.push(drawShoeCard(session));
      updatedHero = finalizeBlackjackRoundInTx(db, userId, updatedHero, session, nowMs);
    } else {
      updatedHero = finalizeBlackjackRoundInTx(db, userId, updatedHero, session, nowMs);
    }

    return {
      hand: toBlackjackHandDto(session, updatedHero.gold),
      state: buildStateDto(db, updatedHero, nowMs, null),
    };
  });

  return tx.immediate();
}

// ============================================================================
// Castle Sequential Room Construction & Materials Warehouse
// ============================================================================

interface CastleMaterialsRow {
  user_id: number;
  wood: number;
  metal: number;
  stone: number;
  luxury: number;
  updated_at: string;
}

interface CastleRoomRow {
  user_id: number;
  room_id: string;
  status: 'building' | 'built';
  started_at_ms: number | null;
  completes_at_ms: number | null;
  built_at: string | null;
  updated_at: string;
}

function getOrCreateCastleMaterialsStock(
  db: AppDatabase,
  userId: number
): CastleMaterialsStockDTO {
  db.prepare(
    `INSERT OR IGNORE INTO idle_rpg_castle_materials (user_id, wood, metal, stone, luxury, updated_at)
     VALUES (?, 0, 0, 0, 0, datetime('now'))`
  ).run(userId);

  const row = db
    .prepare(
      'SELECT user_id, wood, metal, stone, luxury, updated_at FROM idle_rpg_castle_materials WHERE user_id = ?'
    )
    .get(userId) as CastleMaterialsRow | undefined;

  return {
    wood: Math.max(0, Number(row?.wood ?? 0)),
    metal: Math.max(0, Number(row?.metal ?? 0)),
    stone: Math.max(0, Number(row?.stone ?? 0)),
    luxury: Math.max(0, Number(row?.luxury ?? 0)),
  };
}

function finalizeCompletedCastleRooms(
  db: AppDatabase,
  userId: number,
  nowMs: number
): string[] {
  const readyRows = db
    .prepare(
      `SELECT room_id FROM idle_rpg_castle_rooms
       WHERE user_id = ? AND status = 'building' AND completes_at_ms IS NOT NULL AND completes_at_ms <= ?`
    )
    .all(userId, nowMs) as Array<{ room_id: string }>;

  if (readyRows.length === 0) return [];

  const updateStmt = db.prepare(
    `UPDATE idle_rpg_castle_rooms
     SET status = 'built', built_at = COALESCE(built_at, datetime('now')), updated_at = datetime('now')
     WHERE user_id = ? AND room_id = ? AND status = 'building'`
  );

  const newlyCompleted: string[] = [];
  for (const row of readyRows) {
    if (!isCastleBuildableRoomId(row.room_id)) continue;
    const result = updateStmt.run(userId, row.room_id);
    if (result.changes > 0) {
      newlyCompleted.push(row.room_id);
    }
  }
  return newlyCompleted;
}

function syncAndBuildCastleState(
  db: AppDatabase,
  userId: number,
  nowMs: number
): CastleConstructionStateDTO {
  const materials = getOrCreateCastleMaterialsStock(db, userId);
  finalizeCompletedCastleRooms(db, userId, nowMs);

  const roomRows = db
    .prepare(
      `SELECT user_id, room_id, status, started_at_ms, completes_at_ms, built_at, updated_at
       FROM idle_rpg_castle_rooms
       WHERE user_id = ?`
    )
    .all(userId) as CastleRoomRow[];

  const rowMap = new Map<string, CastleRoomRow>();
  for (const r of roomRows) {
    if (isCastleBuildableRoomId(r.room_id)) {
      rowMap.set(r.room_id, r);
    }
  }

  const builtRoomIds: string[] = [];
  let activeBuild: CastleActiveBuildDTO | null = null;

  for (const bp of CASTLE_CONSTRUCTION_BLUEPRINTS) {
    const row = rowMap.get(bp.roomId);
    if (row?.status === 'built') {
      builtRoomIds.push(bp.roomId);
    } else if (row?.status === 'building' && row.started_at_ms != null && row.completes_at_ms != null) {
      const remainingMs = Math.max(0, row.completes_at_ms - nowMs);
      const durationMs = Math.max(1000, row.completes_at_ms - row.started_at_ms);
      if (!activeBuild) {
        activeBuild = {
          room_id: bp.roomId,
          started_at_ms: row.started_at_ms,
          completes_at_ms: row.completes_at_ms,
          remaining_ms: remainingMs,
          duration_ms: durationMs,
        };
      }
    }
  }

  const builtSet = new Set<string>(builtRoomIds);
  const rooms: CastleRoomProgressDTO[] = CASTLE_CONSTRUCTION_BLUEPRINTS.map((bp) => {
    const row = rowMap.get(bp.roomId);
    let status: CastleRoomConstructionStatus;
    let startedAtMs: number | null = null;
    let completesAtMs: number | null = null;
    let remainingMs = 0;
    let builtAt: string | null = null;

    if (row?.status === 'built') {
      status = 'built';
      startedAtMs = row.started_at_ms;
      completesAtMs = row.completes_at_ms;
      builtAt = row.built_at;
    } else if (row?.status === 'building' && row.completes_at_ms != null) {
      status = 'building';
      startedAtMs = row.started_at_ms;
      completesAtMs = row.completes_at_ms;
      remainingMs = Math.max(0, row.completes_at_ms - nowMs);
    } else if (!bp.prerequisiteRoomId || builtSet.has(bp.prerequisiteRoomId)) {
      status = 'available';
    } else {
      status = 'locked';
    }

    return {
      room_id: bp.roomId,
      status,
      started_at_ms: startedAtMs,
      completes_at_ms: completesAtMs,
      remaining_ms: remainingMs,
      built_at: builtAt,
    };
  });

  const unlockedRoomIds = [...CASTLE_INITIAL_UNLOCKED_ROOM_IDS, ...builtRoomIds];

  return {
    materials,
    unlocked_room_ids: unlockedRoomIds,
    built_room_ids: builtRoomIds,
    rooms,
    active_build: activeBuild,
  };
}

export function startCastleRoomConstruction(
  db: AppDatabase,
  userId: number,
  rawRoomId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (!isCastleBuildableRoomId(rawRoomId)) {
    throw new AppError(400, 'Неизвестная комната замка для строительства.');
  }
  const blueprint = getCastleRoomBlueprint(rawRoomId);
  if (!blueprint) {
    throw new AppError(400, 'Неизвестная комната замка для строительства.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Начинать строительство можно только находясь в своём замке.');
    }

    const justCompleted = finalizeCompletedCastleRooms(db, userId, nowMs);
    let logs = parseLog(hero.log_json);
    for (const doneId of justCompleted) {
      const doneBp = getCastleRoomBlueprint(doneId);
      if (doneBp) {
        logs = appendLog(
          logs,
          'quest',
          `Строительство завершено! Комната «${doneBp.name}» в замке теперь открыта.`
        );
      }
    }

    const materials = getOrCreateCastleMaterialsStock(db, userId);

    const existingRows = db
      .prepare('SELECT room_id, status, completes_at_ms FROM idle_rpg_castle_rooms WHERE user_id = ?')
      .all(userId) as Array<{ room_id: string; status: string; completes_at_ms: number | null }>;

    const targetRow = existingRows.find((r) => r.room_id === blueprint.roomId);
    if (targetRow?.status === 'built') {
      throw new AppError(400, `Комната «${blueprint.name}» уже построена.`);
    }
    if (targetRow?.status === 'building') {
      throw new AppError(400, `Комната «${blueprint.name}» уже строится.`);
    }

    const otherBuilding = existingRows.find((r) => r.status === 'building');
    if (otherBuilding) {
      const otherBp = getCastleRoomBlueprint(otherBuilding.room_id);
      throw new AppError(
        400,
        otherBp
          ? `Сначала дождитесь завершения строительства комнаты «${otherBp.name}».`
          : 'Сейчас в замке уже идёт строительство другой комнаты.'
      );
    }

    if (blueprint.prerequisiteRoomId) {
      const prereqDone = existingRows.some(
        (r) => r.room_id === blueprint.prerequisiteRoomId && r.status === 'built'
      );
      if (!prereqDone) {
        const prereqBp = getCastleRoomBlueprint(blueprint.prerequisiteRoomId);
        throw new AppError(
          400,
          prereqBp
            ? `Сначала необходимо построить комнату «${prereqBp.name}».`
            : 'Не выполнены требования по предыдущей комнате.'
        );
      }
    }

    if (hero.level < blueprint.minHeroLevel) {
      throw new AppError(
        400,
        `Для строительства комнаты «${blueprint.name}» требуется ${blueprint.minHeroLevel}-й уровень героя.`
      );
    }

    if (hero.gold < blueprint.goldCost) {
      throw new AppError(
        400,
        `Недостаточно золота: нужно ${blueprint.goldCost} зол., в наличии ${hero.gold} зол.`
      );
    }

    for (const matId of CASTLE_MATERIAL_IDS) {
      const required = blueprint.materials[matId];
      if (required > 0 && materials[matId] < required) {
        const meta = CASTLE_MATERIAL_META[matId];
        throw new AppError(
          400,
          `Недостаточно ресурса «${meta.name}»: нужно ${required}, на складе замка ${materials[matId]}.`
        );
      }
    }

    const nextGold = hero.gold - blueprint.goldCost;
    const nextWood = materials.wood - blueprint.materials.wood;
    const nextMetal = materials.metal - blueprint.materials.metal;
    const nextStone = materials.stone - blueprint.materials.stone;
    const nextLuxury = materials.luxury - blueprint.materials.luxury;

    db.prepare(
      `UPDATE idle_rpg_castle_materials
       SET wood = ?, metal = ?, stone = ?, luxury = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nextWood, nextMetal, nextStone, nextLuxury, userId);

    const startedAtMs = nowMs;
    const completesAtMs = nowMs + blueprint.buildDurationSeconds * 1000;

    db.prepare(
      `INSERT INTO idle_rpg_castle_rooms (user_id, room_id, status, started_at_ms, completes_at_ms, built_at, updated_at)
       VALUES (?, ?, 'building', ?, ?, NULL, datetime('now'))
       ON CONFLICT(user_id, room_id) DO UPDATE SET
         status = 'building',
         started_at_ms = excluded.started_at_ms,
         completes_at_ms = excluded.completes_at_ms,
         built_at = NULL,
         updated_at = datetime('now')`
    ).run(userId, blueprint.roomId, startedAtMs, completesAtMs);

    logs = appendLog(
      logs,
      'quest',
      `Начато строительство комнаты «${blueprint.name}» (${formatCastleDurationLabel(blueprint.buildDurationSeconds)}).`
    );

    const updatedHero: HeroRow = {
      ...hero,
      gold: nextGold,
      log_json: JSON.stringify(logs),
      updated_at: new Date(nowMs).toISOString(),
    };

    db.prepare(
      `UPDATE idle_rpg_heroes SET gold = ?, log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(updatedHero.gold, updatedHero.log_json, userId);

    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function syncCastleConstruction(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);

    const newlyCompleted = finalizeCompletedCastleRooms(db, userId, nowMs);
    let updatedHero = hero;

    if (newlyCompleted.length > 0) {
      let logs = parseLog(hero.log_json);
      for (const doneId of newlyCompleted) {
        const doneBp = getCastleRoomBlueprint(doneId);
        if (doneBp) {
          logs = appendLog(
            logs,
            'quest',
            `Строительство завершено! Комната «${doneBp.name}» в замке теперь открыта.`
          );
        }
      }
      updatedHero = {
        ...hero,
        log_json: JSON.stringify(logs),
        updated_at: new Date(nowMs).toISOString(),
      };
      db.prepare(
        `UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
      ).run(updatedHero.log_json, userId);
    }

    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}



