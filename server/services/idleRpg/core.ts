import crypto from 'crypto';
import type { AppDatabase } from '../../db/database.ts';
import {
  computeHeroStats,
  getXpRequiredForNextLevel,
} from '../../../src/idleRpg/classes.ts';
import { getBackstoryById } from '../../../src/idleRpg/characterCreation.ts';
import { isValidTalismanId } from '../../../src/idleRpg/talismans.ts';
import {
  getEldoriaWorldRegistry,
  type EldoriaWorldRegistry,
} from '../idleRpgRegistryService.ts';
import {
  EQUIPMENT_SLOT_ORDER,
  type AdminRpgRewardEligibleItemDTO,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgFatigueSettingsDTO,
  type QuestDefinition,
  type QuestEffectiveSiteRewardDTO,
  type QuestNpcMoveAction,
  type RpgActiveCombatDTO,
  type RpgBackstoryId,
  type RpgCompanionDTO,
  type RpgCompanionEquippedSlotDTO,
  type RpgConsumableTemplate,
  type RpgInventoryItemDTO,
  type RpgLogEntryDTO,
  type RpgTalismanId,
} from '../../../src/types/idleRpg.ts';
import {
  IDLE_RPG_MAX_INVENTORY_SIZE,
  IDLE_RPG_GAME_ID,
  MAX_LOG_ENTRIES,
  parseActiveFatigueBuffs,
  clampNumber,
} from './settings.ts';

export interface QuestRewardOverrideRow {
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

export function loadQuestRewardOverridesMap(db: AppDatabase): Map<string, QuestRewardOverrideRow> {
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

export function loadEligibleRewardShopItems(db: AppDatabase): AdminRpgRewardEligibleItemDTO[] {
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

export function buildAllQuestEffectiveSiteRewards(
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

export interface HeroRow {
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
  castle_unlocked?: number | null;
  created_at: string;
  updated_at: string;
}

export function parseTalismanIds(raw: string | null | undefined): RpgTalismanId[] {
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

export function getEffectiveBackstoryId(hero: HeroRow): RpgBackstoryId | null {
  if (!hero.character_created) return null;
  return getBackstoryById(hero.backstory_id).id;
}

export interface InventoryRow {
  instance_id: string;
  user_id: number;
  template_id: string;
  equipped_slot: string | null;
  companion_npc_id: string | null;
  acquired_at: string;
}

export interface CompanionRow {
  user_id: number;
  npc_id: string;
  slot_index: number;
  hp: number;
  recruited_at: string;
  updated_at: string;
}

export interface QuestRow {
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

export interface StoredQuestProgress {
  visited_location_ids: string[];
  talked_npc_ids: string[];
  skirmish_completed?: boolean;
  rested_to_zero?: boolean;
  skirmish_session_token?: string | null;
  skirmish_started_at_ms?: number | null;
  skirmish_pending_next_stage_id?: string | null;
  skirmish_pending_choice_outcome_json?: string | null;
  skirmish_pending_teleport_location_id?: string | null;
  skirmish_pending_choice_npc_moves?: readonly QuestNpcMoveAction[] | null;
}

export function parseQuestProgress(raw: string | null | undefined): StoredQuestProgress {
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
    const sessionToken =
      typeof parsed.skirmish_session_token === 'string' && parsed.skirmish_session_token.length > 0
        ? parsed.skirmish_session_token
        : null;
    const startedAtMs =
      typeof parsed.skirmish_started_at_ms === 'number' &&
      Number.isFinite(parsed.skirmish_started_at_ms) &&
      parsed.skirmish_started_at_ms > 0
        ? Math.floor(parsed.skirmish_started_at_ms)
        : null;
    const pendingNextStageId =
      typeof parsed.skirmish_pending_next_stage_id === 'string' &&
      parsed.skirmish_pending_next_stage_id.length > 0
        ? parsed.skirmish_pending_next_stage_id
        : null;
    const pendingOutcomeJson =
      typeof parsed.skirmish_pending_choice_outcome_json === 'string' &&
      parsed.skirmish_pending_choice_outcome_json.length > 0
        ? parsed.skirmish_pending_choice_outcome_json
        : null;
    const pendingTeleportLocId =
      typeof parsed.skirmish_pending_teleport_location_id === 'string' &&
      parsed.skirmish_pending_teleport_location_id.length > 0
        ? parsed.skirmish_pending_teleport_location_id
        : null;
    const pendingChoiceNpcMoves =
      Array.isArray(parsed.skirmish_pending_choice_npc_moves) &&
      parsed.skirmish_pending_choice_npc_moves.length > 0
        ? parsed.skirmish_pending_choice_npc_moves.filter(
            (m): m is QuestNpcMoveAction =>
              Boolean(m && typeof m === 'object' && typeof m.npcId === 'string' && m.npcId.length > 0)
          )
        : null;
    return {
      visited_location_ids: Array.from(new Set(visited)),
      talked_npc_ids: Array.from(new Set(talked)),
      skirmish_completed: Boolean(parsed.skirmish_completed),
      rested_to_zero: Boolean(parsed.rested_to_zero),
      ...(sessionToken ? { skirmish_session_token: sessionToken } : {}),
      ...(startedAtMs !== null ? { skirmish_started_at_ms: startedAtMs } : {}),
      ...(pendingNextStageId ? { skirmish_pending_next_stage_id: pendingNextStageId } : {}),
      ...(pendingOutcomeJson ? { skirmish_pending_choice_outcome_json: pendingOutcomeJson } : {}),
      ...(pendingTeleportLocId ? { skirmish_pending_teleport_location_id: pendingTeleportLocId } : {}),
      ...(pendingChoiceNpcMoves && pendingChoiceNpcMoves.length > 0
        ? { skirmish_pending_choice_npc_moves: pendingChoiceNpcMoves }
        : {}),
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

export function isCompanionInParty(db: AppDatabase, userId: number, npcId: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS ok FROM idle_rpg_companions WHERE user_id = ? AND npc_id = ? LIMIT 1`)
    .get(userId, npcId) as { ok: number } | undefined;
  return Boolean(row);
}

export function syncFatigueZeroQuestProgressInTx(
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


export function randomIntInclusive(min: number, max: number): number {
  if (max <= min) return min;
  return crypto.randomInt(min, max + 1);
}

export function parseLog(raw: string | null | undefined): RpgLogEntryDTO[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RpgLogEntryDTO[]).slice(0, MAX_LOG_ENTRIES) : [];
  } catch {
    return [];
  }
}

export function appendLog(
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

export function parseActiveCombat(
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

export function formatTickCountRu(n: number): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${n} тиков`;
  if (mod10 === 1) return `${n} тик`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} тика`;
  return `${n} тиков`;
}

export function getSiteCoinsEarnedToday(db: AppDatabase, userId: number, todayKey: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM coin_transactions
       WHERE user_id = ? AND reason = 'minigame_reward' AND related_game_id = ? AND granted_date = ?`
    )
    .get(userId, IDLE_RPG_GAME_ID, todayKey) as { total: number };
  return Math.max(0, Number(row?.total ?? 0));
}

export function getUserCoinsBalance(db: AppDatabase, userId: number): number {
  const row = db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(userId) as
    | { coins_balance: number }
    | undefined;
  return Number(row?.coins_balance ?? 0);
}

export function listRawInventory(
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

export function getEquippedTemplates(inventory: readonly RpgInventoryItemDTO[]): EquipmentTemplate[] {
  return inventory
    .filter(
      (i): i is RpgInventoryItemDTO & { template: EquipmentTemplate } =>
        i.equipped_slot !== null && i.companion_npc_id === null && i.template !== null
    )
    .map((i) => i.template);
}

export function buildCompanionList(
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

export function addRpgItemToInventory(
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

export function addRpgConsumableToInventory(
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

export function resolveHeroFatigueState(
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
      : Math.max(0, Math.round(hero.fatigue));
  return { classInfo, stats, activeBuffs, buffBonus, currentFatigue };
}

export function ensureHeroExists(db: AppDatabase, userId: number, nowMs: number): HeroRow {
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

export function applyLevelUps(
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
