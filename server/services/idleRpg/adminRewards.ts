import type { AppDatabase } from '../../db/database.ts';
import { AppError } from '../../core/errors.ts';
import {
  getEldoriaWorldRegistry,
  type EldoriaWorldRegistry,
} from '../idleRpgRegistryService.ts';
import type {
  AdminRpgQuestRewardDTO,
  AdminRpgQuestRewardsResponseDTO,
  AdminRpgRewardEligibleItemDTO,
  QuestDefinition,
} from '../../../src/types/idleRpg.ts';
import {
  MAX_ADMIN_QUEST_SITE_COINS,
  getIdleRpgSiteCoinsLimitSettings,
} from './settings.ts';
import {
  type QuestRewardOverrideRow,
  loadQuestRewardOverridesMap,
  loadEligibleRewardShopItems,
} from './core.ts';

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
