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
  EQUIPMENT_SLOT_ORDER,
  type ActiveQuestProgressDTO,
  type AdminRpgQuestRewardDTO,
  type AdminRpgQuestRewardsResponseDTO,
  type AdminRpgRewardEligibleItemDTO,
  type EnemyDefinition,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgFatigueSettingsDTO,
  type IdleRpgStateDTO,
  type IdleSummaryReportDTO,
  type QuestCheckOutcomeDTO,
  type QuestCompletionRewardDTO,
  type QuestDefinition,
  type QuestEffectiveSiteRewardDTO,
  type RpgActiveCombatDTO,
  type RpgActiveFatigueBuffDTO,
  type RpgBackstoryId,
  type RpgClassId,
  type RpgCombatEffectDTO,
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
      `Герой сейчас спит в городе. До пробуждения осталось ${formatDurationRu(remMs)}.`
    );
  }
}

function requireNotExhausted(currentFatigue: number): void {
  if (currentFatigue <= 0) {
    throw new AppError(
      400,
      'Усталость героя закончилась! Отправляйтесь в мирный город, чтобы лечь спать, или используйте предмет/эликсир бодрости.'
    );
  }
}

function spendFatigue(currentFatigue: number, cost: number): number {
  return Math.max(0, currentFatigue - Math.max(0, cost));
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
  held_talismans_json: string;
  vaulted_talismans_json: string;
  fatigue: number | null;
  sleep_started_at_ms: number | null;
  sleep_ends_at_ms: number | null;
  fatigue_buffs_json: string;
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
  acquired_at: string;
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
}

function parseQuestProgress(raw: string | null | undefined): StoredQuestProgress {
  if (!raw) return { visited_location_ids: [], talked_npc_ids: [] };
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
    };
  } catch {
    return { visited_location_ids: [], talked_npc_ids: [] };
  }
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
      `SELECT instance_id, user_id, template_id, equipped_slot, acquired_at
       FROM idle_rpg_inventory
       WHERE user_id = ?
       ORDER BY equipped_slot IS NULL ASC, acquired_at DESC`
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
    .filter((i): i is RpgInventoryItemDTO & { template: EquipmentTemplate } => i.equipped_slot !== null && i.template !== null)
    .map((i) => i.template);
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
      ? stats.maxFatigue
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

  const settings = getIdleRpgFatigueSettings(db);
  const initialLogs = appendLog(
    [],
    'system',
    'Вы прибыли в Крепость Дубовый Щит. Наденьте снаряжение в инвентаре, чтобы выбрать свой класс, и поговорите с наставниками.'
  );

  db.prepare(
    `INSERT INTO idle_rpg_heroes (
       user_id, level, xp, hp, gold, location_id,
       battles_won, quests_completed_count, last_tick_at_ms, log_json, fatigue
     ) VALUES (?, 1, 0, 115, 45, 'oakshield_citadel', 0, 0, ?, ?, ?)`
  ).run(userId, nowMs, JSON.stringify(initialLogs), settings.base_fatigue + 15);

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
 * triggers new buffs & debuffs based on successes/failures, and formats a detailed battle log line.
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
  regenPerTick: number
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
        `Герой выспался в городе! Усталость (${computed.stats.maxFatigue}/${computed.stats.maxFatigue}) и здоровье (${computed.stats.maxHp}/${computed.stats.maxHp} HP) полностью восстановлены.`
      );
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET hp = ?, fatigue = ?, sleep_started_at_ms = NULL, sleep_ends_at_ms = NULL,
             fatigue_buffs_json = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = NULL,
             updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        computed.stats.maxHp,
        computed.stats.maxFatigue,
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
          healed_hp: Math.max(0, computed.stats.maxHp - hero.hp),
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

  // Ensure legacy heroes without a fatigue value get initialized cleanly
  let fatigue =
    hero.fatigue === null || hero.fatigue === undefined
      ? computed.stats.maxFatigue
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
  let activeCombat = parseActiveCombat(hero.active_combat_json, world);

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
    const recoveryCap = Math.floor(
      (computed.stats.maxFatigue * settings.idle_recovery_cap_pct) / 100
    );
    if (
      idleTicks <= 0 ||
      settings.idle_recovery_per_tick <= 0 ||
      recoveryCap <= 0 ||
      fatigue >= recoveryCap
    ) {
      return 0;
    }
    const beforeFatigue = fatigue;
    fatigue = Math.min(recoveryCap, fatigue + settings.idle_recovery_per_tick * idleTicks);
    return Math.max(0, fatigue - beforeFatigue);
  };

  if (location.type === 'peaceful') {
    activeCombat = null;
    const fatigueRecoveredIdle = applyIdleFatigueRecovery(ticksToRun);
    if (fatigue > 0) {
      const goldPerTick = location.peacefulGoldPerTick ?? 4;
      const healPerTick = location.peacefulHealPerTick ?? 18;
      const totalGold = goldPerTick * ticksToRun;
      const beforeHp = hp;
      hp = Math.min(computed.stats.maxHp, hp + healPerTick * ticksToRun);
      healedHp = Math.max(0, hp - beforeHp);
      gold += totalGold;
      goldGained = totalGold;
      if (ticksToRun >= 3) {
        logs = appendLog(
          logs,
          'travel',
          `Дозор в «${location.name}»: получено +${totalGold} з.${healedHp > 0 ? `, восстановлено +${healedHp} HP` : ''}${fatigueRecoveredIdle > 0 ? `, передышка +${fatigueRecoveredIdle} уст.` : ''}.`
        );
      }
    } else if (fatigueRecoveredIdle > 0 && ticksToRun >= 3) {
      logs = appendLog(
        logs,
        'buff',
        `Передышка в «${location.name}»: восстановлено +${fatigueRecoveredIdle} уст. (порог ${settings.idle_recovery_cap_pct}%).`
      );
    }
  } else {
    const enemies = location.enemyIds
      .map((id) => world.enemyMap[id])
      .filter((e): e is EnemyDefinition => Boolean(e));

    // Discard stale active combat if its enemy doesn't belong to this location
    if (activeCombat && !location.enemyIds.includes(activeCombat.enemy_id)) {
      activeCombat = null;
    }

    if (enemies.length === 0) {
      applyIdleFatigueRecovery(ticksToRun);
    }

    // Keep detailed per-tick battle logs for live ticks and the last 16 ticks of offline bursts
    const detailedLogStartIndex = Math.max(0, ticksToRun - 16);

    for (let t = 0; t < ticksToRun; t++) {
      if (enemies.length === 0) break;

      if (!activeCombat) {
        if (fatigue <= 0) {
          exhaustedInCombat = true;
          const exhaustedNotice =
            'Усталость закончилась — герой больше не может сражаться. Отправляйтесь в мирный город, чтобы лечь спать.';
          if (logs[0]?.text !== exhaustedNotice) {
            logs = appendLog(logs, 'debuff', exhaustedNotice);
          }
          break;
        }
        const nextEnemy = pickLocationEnemy(enemies);
        activeCombat = createCombatEncounter(nextEnemy);
        fatigue = spendFatigue(fatigue, settings.battle_cost);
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
        computed.classInfo.bonuses.regenPerTick ?? 0
      );

      healedHp += tickResult.healedHp;
      if (tickResult.fatigueRestored > 0) {
        fatigue = Math.min(computed.stats.maxFatigue, fatigue + tickResult.fatigueRestored);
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
              settings.battle_cost > 0 ? ` (−${settings.battle_cost} уст. за бой)` : ''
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

        // Camp recovery between encounters so heroes sustain multi-tick fights cleanly
        const postFightHeal = Math.max(6, Math.round(computed.stats.maxHp * 0.2));
        const beforePostHeal = hp;
        hp = Math.min(computed.stats.maxHp, hp + postFightHeal);
        healedHp += Math.max(0, hp - beforePostHeal);
      } else {
        battlesLost += 1;
        retreatedToTown = true;
        activeCombat = null;
        locationId = 'oakshield_citadel';
        hp = Math.max(15, Math.round(computed.stats.maxHp * 0.55));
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

function buildStateDto(
  db: AppDatabase,
  hero: HeroRow,
  nowMs: number,
  idleReport: IdleSummaryReportDTO | null
): IdleRpgStateDTO {
  const world = getEldoriaWorldRegistry(db);
  const settings = getIdleRpgFatigueSettings(db);
  const inventory = listRawInventory(db, hero.user_id, world);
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
      hp: Math.min(hero.hp, stats.maxHp),
      max_hp: stats.maxHp,
      fatigue: currentFatigue,
      max_fatigue: stats.maxFatigue,
      is_exhausted: !sleeping && currentFatigue <= 0,
      is_sleeping: sleeping,
      sleep_started_at_ms: sleeping ? hero.sleep_started_at_ms : null,
      sleep_ends_at_ms: sleeping ? hero.sleep_ends_at_ms : null,
      sleep_remaining_ms: sleepRemainingMs,
      active_fatigue_buffs: activeBuffs,
      gold: hero.gold,
      location_id: hero.location_id,
      class_id: classInfo.id,
      class_info: classInfo,
      stats,
      battles_won: hero.battles_won,
      quests_completed_count: hero.quests_completed_count,
      site_coins_earned_today: getSiteCoinsEarnedToday(db, hero.user_id, todayKey),
      site_coins_daily_limit: IDLE_RPG_SITE_COINS_DAILY_LIMIT,
      coins_balance: getUserCoinsBalance(db, hero.user_id),
      held_talisman_ids: heldTalismanIds,
      vaulted_talisman_ids: vaultedTalismanIds,
    },
    fatigue_settings: settings,
    active_combat: parseActiveCombat(hero.active_combat_json, world),
    inventory,
    active_quests: activeQuests,
    completed_quest_ids: completedQuestIds,
    daily_completed_quest_ids: dailyCompletedQuestIds,
    quest_rewards: buildAllQuestEffectiveSiteRewards(db, world),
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
    return buildStateDto(db, updated, nowMs, report && report.ticks_processed >= 2 ? report : null);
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
           fatigue = ?,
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
      stats.maxFatigue,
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
    const { currentFatigue } = resolveHeroFatigueState(hero, inventory, settings, nowMs);

    if (currentFatigue <= 0 && loc.type !== 'peaceful') {
      throw new AppError(
        400,
        'Усталость героя закончилась! Сейчас вы можете отправиться только в мирный город, чтобы лечь спать.'
      );
    }

    if (hero.level < loc.minLevel) {
      throw new AppError(
        400,
        `Для перехода в «${loc.name}» требуется минимум ${loc.minLevel}-й уровень.`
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

    const logs = appendLog(
      parseLog(hero.log_json),
      'travel',
      loc.type === 'peaceful'
        ? `Переход в мирную локацию «${loc.name}».`
        : `Вы отправились в поход: «${loc.name}». Автобой активирован!`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET location_id = ?, last_tick_at_ms = ?, log_json = ?, active_combat_json = NULL,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(loc.id, nowMs, JSON.stringify(logs), userId);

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
    requireNotExhausted(beforeState.currentFatigue);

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

    // Unequip previous item in the same slot
    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = NULL
       WHERE user_id = ? AND equipped_slot = ?`
    ).run(userId, template.slot);

    // Equip new item
    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = ?
       WHERE instance_id = ? AND user_id = ?`
    ).run(template.slot, itemRow.instance_id, userId);

    // Clamp HP & adjust fatigue if maxFatigue increased/decreased
    const updatedInv = listRawInventory(db, userId);
    const afterState = resolveHeroFatigueState(hero, updatedInv, settings, nowMs);
    const nextHp = Math.min(hero.hp, afterState.stats.maxHp);
    const fatigueDelta = afterState.stats.maxFatigue - beforeState.stats.maxFatigue;
    const nextFatigue =
      fatigueDelta > 0
        ? Math.min(afterState.stats.maxFatigue, beforeState.currentFatigue + fatigueDelta)
        : Math.min(beforeState.currentFatigue, afterState.stats.maxFatigue);

    const logs = appendLog(
      parseLog(hero.log_json),
      'system',
      `Экипировано «${template.name}». Текущий класс: ${afterState.classInfo.name}.${
        fatigueDelta > 0 ? ` (+${fatigueDelta} к усталости)` : ''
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
    requireNotExhausted(beforeState.currentFatigue);

    db.prepare(
      `UPDATE idle_rpg_inventory
       SET equipped_slot = NULL
       WHERE user_id = ? AND equipped_slot = ?`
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

export function useRpgConsumable(
  db: AppDatabase,
  userId: number,
  instanceId: unknown,
  nowMs = Date.now()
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

    const nextFatigue = Math.min(
      afterStats.maxFatigue,
      beforeState.currentFatigue + consumable.restoreFatigue
    );
    const gainedFatigue = Math.max(0, nextFatigue - beforeState.currentFatigue);
    const nextHp = consumable.restoreHp
      ? Math.min(afterStats.maxHp, hero.hp + consumable.restoreHp)
      : Math.min(hero.hp, afterStats.maxHp);
    const gainedHp = Math.max(0, nextHp - hero.hp);

    const effectParts: string[] = [];
    if (gainedFatigue > 0) effectParts.push(`+${gainedFatigue} уст.`);
    if (gainedHp > 0) effectParts.push(`+${gainedHp} HP`);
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
    const { currentFatigue } = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(currentFatigue);

    const world = getEldoriaWorldRegistry(db);
    const loc = world.getLocationByIdStrict(hero.location_id);
    if (!loc) {
      throw new AppError(404, 'Текущая локация не найдена.');
    }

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
      if (npc && npc.locationId === hero.location_id) {
        speakerName = npc.name;
      }
    }

    if (!speakerName) {
      throw new AppError(404, 'Этот персонаж не находится в вашей текущей локации.');
    }

    // Track talk-to-NPC quest objectives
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
            db.prepare(
              `UPDATE idle_rpg_quests SET progress_json = ?, updated_at = datetime('now')
               WHERE user_id = ? AND quest_id = ?`
            ).run(JSON.stringify(progress), userId, qRow.quest_id);
          }
        }
      }
    }

    const nextFatigue = spendFatigue(currentFatigue, settings.dialogue_cost);
    const logs = appendLog(
      parseLog(hero.log_json),
      'system',
      `Разговор с «${speakerName}»${settings.dialogue_cost > 0 ? ` (−${settings.dialogue_cost} уст.)` : ''}.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET fatigue = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nextFatigue, JSON.stringify(logs), userId);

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
    const { currentFatigue } = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(currentFatigue);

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

    const nextFatigue = spendFatigue(currentFatigue, settings.trade_cost);
    const logs = appendLog(
      parseLog(hero.log_json),
      'loot',
      `Продано «${itemName}» за +${sellGold} з.${settings.trade_cost > 0 ? ` (−${settings.trade_cost} уст.)` : ''}`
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
    const { currentFatigue } = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(currentFatigue);

    if (hero.location_id !== npc.locationId) {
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

    const nextFatigue = spendFatigue(currentFatigue, settings.trade_cost);
    const logs = appendLog(
      parseLog(hero.log_json),
      'loot',
      `Куплено у «${npc.name}»: ${itemName} за ${buyGold} з.${
        settings.trade_cost > 0 ? ` (−${settings.trade_cost} уст.)` : ''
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

    if (currentFatigue >= stats.maxFatigue && hero.hp >= stats.maxHp) {
      throw new AppError(400, 'Герой полон сил и здоровья — сон сейчас не требуется.');
    }

    const sleepDurationMs = settings.sleep_duration_minutes * 60_000;
    const sleepEndsAtMs = nowMs + sleepDurationMs;

    const logs = appendLog(
      parseLog(hero.log_json),
      'system',
      `Герой лёг спать в «${loc.name}» на ${formatDurationRu(sleepDurationMs)}. После пробуждения усталость и здоровье полностью восстановятся.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET sleep_started_at_ms = ?, sleep_ends_at_ms = ?, active_combat_json = NULL,
           last_tick_at_ms = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nowMs, sleepEndsAtMs, nowMs, JSON.stringify(logs), userId);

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
    requireNotExhausted(beforeState.currentFatigue);

    if (hero.location_id !== quest.locationId) {
      throw new AppError(400, 'Чтобы взять это задание, перейдите в локацию NPC.');
    }
    if (hero.level < quest.minLevel) {
      throw new AppError(
        400,
        `Для задания «${quest.title}» требуется ${quest.minLevel}-й уровень.`
      );
    }

    if (quest.prerequisiteQuestId) {
      const prereqDone = db
        .prepare(
          `SELECT status FROM idle_rpg_quests
           WHERE user_id = ? AND quest_id = ? AND status = 'completed'`
        )
        .get(userId, quest.prerequisiteQuestId) as { status: string } | undefined;
      if (!prereqDone) {
        const prereqQuest = world.getQuestById(quest.prerequisiteQuestId);
        throw new AppError(
          400,
          prereqQuest
            ? `Сначала завершите предыдущую главу сюжета: «${prereqQuest.title}».`
            : 'Сначала завершите предыдущую главу сюжета.'
        );
      }
    }

    const initialProgress: StoredQuestProgress = {
      visited_location_ids:
        quest.requiredVisitLocationId && hero.location_id === quest.requiredVisitLocationId
          ? [hero.location_id]
          : [],
      talked_npc_ids: [],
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
      const fatigueDelta = Math.max(0, boostedState.stats.maxFatigue - beforeState.stats.maxFatigue);
      const nextFatigue = Math.min(
        boostedState.stats.maxFatigue,
        beforeState.currentFatigue + fatigueDelta
      );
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

    if (stage.requiredLocationId && hero.location_id !== stage.requiredLocationId) {
      const stageLocName =
        world.getLocationByIdStrict(stage.requiredLocationId)?.name ?? stage.requiredLocationId;
      throw new AppError(
        400,
        `Чтобы сделать этот выбор, перейдите в локацию «${stageLocName}».`
      );
    }

    if (stage.requiredNpcId) {
      const reqNpc = world.npcMap[stage.requiredNpcId];
      if (reqNpc && hero.location_id !== reqNpc.locationId) {
        const npcLocName =
          world.getLocationByIdStrict(reqNpc.locationId)?.name ?? reqNpc.locationId;
        throw new AppError(
          400,
          `Этот выбор делается у «${reqNpc.name}» в локации «${npcLocName}».`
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
    requireNotExhausted(beforeState.currentFatigue);
    const { classInfo, stats } = beforeState;
    const spentFatigue = spendFatigue(beforeState.currentFatigue, settings.quest_cost);
    const fatigueCostSuffix = settings.quest_cost > 0 ? ` (−${settings.quest_cost} уст.)` : '';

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

    if (nextStageId && quest.stages[nextStageId]) {
      // Advance to next branching stage
      db.prepare(
        `UPDATE idle_rpg_quests
         SET stage_id = ?, last_outcome_json = ?, updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(nextStageId, JSON.stringify(outcome), userId, quest.id);

      logs = appendLog(
        logs,
        'quest',
        `Задание «${quest.title}»: ${passed ? 'проверка пройдена' : 'испытание далось нелегко'}${fatigueCostSuffix}.`
      );
      if (spentFatigue === 0) {
        logs = appendLog(
          logs,
          'system',
          'Вы полностью выбились из сил! Отправляйтесь в мирный город и ложитесь спать.'
        );
      }

      db.prepare(
        `UPDATE idle_rpg_heroes
         SET hp = ?, fatigue = ?, fatigue_buffs_json = ?, log_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        nextHp,
        spentFatigue,
        serializeFatigueBuffs(beforeState.activeBuffs),
        JSON.stringify(logs),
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

      const fatigueDelta = nextComputed.stats.maxFatigue - stats.maxFatigue;
      const nextFatigue =
        fatigueDelta > 0
          ? Math.min(nextComputed.stats.maxFatigue, spentFatigue + fatigueDelta)
          : Math.min(spentFatigue, nextComputed.stats.maxFatigue);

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
      const remainingDaily = Math.max(0, IDLE_RPG_SITE_COINS_DAILY_LIMIT - earnedToday);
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
      if (nextFatigue === 0) {
        logs = appendLog(
          logs,
          'system',
          'Вы полностью выбились из сил! Отправляйтесь в мирный город и ложитесь спать.'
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

      db.prepare(
        `UPDATE idle_rpg_heroes
         SET level = ?, xp = ?, hp = ?, fatigue = ?, fatigue_buffs_json = ?, gold = gold + ?,
             quests_completed_count = quests_completed_count + 1,
             held_talismans_json = ?, vaulted_talismans_json = ?,
             log_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        lv.level,
        lv.xp,
        nextHp,
        nextFatigue,
        serializeFatigueBuffs(beforeState.activeBuffs),
        goldGained,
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
        leveled_up: leveledUp,
        new_level: lv.level,
        rpg_items_awarded: rpgItemsAwarded,
        site_item_awarded: siteItemAwarded,
        outcome,
        talisman_granted: talismanGranted,
        talisman_submitted: talismanSubmitted,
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


