import type { AppDatabase } from '../../db/database.ts';
import { AppError } from '../../core/errors.ts';
import { computeHeroStats } from '../../../src/idleRpg/classes.ts';
import { getEldoriaWorldRegistry } from '../idleRpgRegistryService.ts';
import {
  isNpcRecruitable,
  MAX_PARTY_COMPANIONS,
} from '../../../src/idleRpg/stageSpec.ts';
import { pickRandomBattleArena } from '../../../src/idleRpg/battleArenas.ts';
import { resolveNpcHome } from '../../../src/idleRpg/npcMobility.ts';
import { isLocationUnlocked } from '../../../src/idleRpg/world.ts';
import {
  EQUIPMENT_SLOT_ORDER,
  type EnemyDefinition,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgStateDTO,
} from '../../../src/types/idleRpg.ts';
import {
  IDLE_RPG_MAX_INVENTORY_SIZE,
  getIdleRpgFatigueSettings,
  serializeFatigueBuffs,
  formatDurationRu,
  isHeroSleeping,
  requireCharacterCreated,
  requireNotSleeping,
  requireNotExhausted,
  addFatigue,
  computeSleepSnapshot,
} from './settings.ts';
import {
  type HeroRow,
  parseTalismanIds,
  getEffectiveBackstoryId,
  type InventoryRow,
  type CompanionRow,
  parseQuestProgress,
  isCompanionInParty,
  syncFatigueZeroQuestProgressInTx,
  parseLog,
  appendLog,
  listRawInventory,
  getEquippedTemplates,
  buildCompanionList,
  addRpgItemToInventory,
  addRpgConsumableToInventory,
  resolveHeroFatigueState,
  ensureHeroExists,
} from './core.ts';
import {
  getUserNpcPlacements,
  getUserNpcHomes,
  upsertNpcJourneyInTx,
  buildUserNpcRuntimeMap,
  resolveEffectiveNpcLocation,
} from './npcMobility.ts';
import {
  pickLocationEnemy,
  createCombatEncounter,
  settleIdleTicksInTx,
} from './combatEngine.ts';
import { buildStateDto } from './stateBuilder.ts';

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
    requireCharacterCreated(initial);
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

    const hasDirectCastleUnlock =
      loc.id === 'player_castle' && Boolean(hero.castle_unlocked);
    if (loc.requiredCompletedQuestId && !hasDirectCastleUnlock) {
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
    requireCharacterCreated(initial);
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
    requireCharacterCreated(initial);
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
    requireCharacterCreated(initial);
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

    // Clamp HP to new max value, but preserve fatigue as-is so swapping +maxFatigue gear cannot shave off fatigue
    const updatedInv = listRawInventory(db, userId);
    const afterState = resolveHeroFatigueState(hero, updatedInv, settings, nowMs);
    const nextHp = Math.min(hero.hp, afterState.stats.maxHp);
    const fatigueDelta = afterState.stats.maxFatigue - beforeState.stats.maxFatigue;
    const nextFatigue = beforeState.currentFatigue;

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
    requireCharacterCreated(initial);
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
    const nextFatigue = beforeState.currentFatigue;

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
    requireCharacterCreated(initial);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const world = getEldoriaWorldRegistry(db);
    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId, world);
    const fatigueState = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(fatigueState.currentFatigue, fatigueState.stats.maxFatigue);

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

    const placements = getUserNpcPlacements(db, userId);
    const npcRuntime = buildUserNpcRuntimeMap(db, userId, world, hero.level, nowMs, placements);
    const effectiveLoc = resolveEffectiveNpcLocation(world, placements, npc.id, npcRuntime);
    if (effectiveLoc?.locationId) {
      const npcLoc = world.getLocationByIdStrict(effectiveLoc.locationId);
      if (
        npcLoc &&
        (hero.level < npcLoc.minLevel ||
          !isLocationUnlocked(
            npcLoc,
            completedQuestIds,
            Boolean(hero.castle_visited),
            Boolean(hero.castle_unlocked)
          ))
      ) {
        throw new AppError(
          403,
          `«${npc.name}» находится в ещё не открытой локации «${npcLoc.name}».`
        );
      }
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
    requireCharacterCreated(initial);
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
    requireCharacterCreated(initial);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const world = getEldoriaWorldRegistry(db);
    const settings = getIdleRpgFatigueSettings(db);
    const beforeInv = listRawInventory(db, userId, world);
    const beforeHeroState = resolveHeroFatigueState(hero, beforeInv, settings, nowMs);
    requireNotExhausted(beforeHeroState.currentFatigue, beforeHeroState.stats.maxFatigue);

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
      beforeHeroState.currentFatigue,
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
    requireCharacterCreated(initial);
    const world = getEldoriaWorldRegistry(db);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs, world);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const beforeInv = listRawInventory(db, userId, world);
    const beforeHeroState = resolveHeroFatigueState(hero, beforeInv, settings, nowMs);
    requireNotExhausted(beforeHeroState.currentFatigue, beforeHeroState.stats.maxFatigue);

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
    return buildStateDto(db, updatedHero, nowMs, null, world);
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
    requireCharacterCreated(initial);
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
    const beforeInv = listRawInventory(db, userId, world);
    const beforeState = resolveHeroFatigueState(hero, beforeInv, settings, nowMs);
    const hasBuffEffect = Boolean(
      consumable.buffName &&
        consumable.buffMaxFatigue &&
        consumable.buffMaxFatigue > 0 &&
        consumable.buffDurationMinutes &&
        consumable.buffDurationMinutes > 0
    );
    const hasHpRestore = Boolean(consumable.restoreHp && consumable.restoreHp > 0);
    const hasFatigueRestore = consumable.restoreFatigue > 0;
    const cleanTargetNpcId =
      typeof targetNpcId === 'string' && targetNpcId.trim() ? targetNpcId.trim() : null;

    let targetComp: ReturnType<typeof buildCompanionList>[number] | null = null;
    if (cleanTargetNpcId) {
      if (!hasHpRestore) {
        throw new AppError(
          400,
          `Предмет «${consumable.name}» нельзя применить к спутнику — он не восстанавливает здоровье.`
        );
      }
      const companions = buildCompanionList(
        db,
        userId,
        hero.level,
        beforeInv,
        world,
        settings.base_fatigue
      );
      targetComp = companions.find((c) => c.npc_id === cleanTargetNpcId) ?? null;
      if (!targetComp) {
        throw new AppError(404, 'Выбранный спутник не найден в вашем отряде.');
      }
    } else if (!hasHpRestore && !hasFatigueRestore && !hasBuffEffect) {
      throw new AppError(400, `Предмет «${consumable.name}» нельзя применить вне боя.`);
    }

    db.prepare('DELETE FROM idle_rpg_inventory WHERE instance_id = ? AND user_id = ?').run(
      itemRow.instance_id,
      userId
    );

    // Apply/refresh timed fatigue buff if present on the consumable
    let nextBuffs = [...beforeState.activeBuffs];
    if (hasBuffEffect) {
      const durationMs = consumable.buffDurationMinutes! * 60_000;
      const buffId = `consumable_${consumable.id}`;
      nextBuffs = nextBuffs.filter((b) => b.id !== buffId);
      nextBuffs.push({
        id: buffId,
        name: consumable.buffName!,
        max_fatigue_bonus: consumable.buffMaxFatigue!,
        expires_at_ms: nowMs + durationMs,
        remaining_ms: durationMs,
      });
    }

    const nextBuffBonus = nextBuffs.reduce((acc, b) => acc + b.max_fatigue_bonus, 0);
    const updatedInv = listRawInventory(db, userId, world);
    const { stats: afterStats } = computeHeroStats(
      hero.level,
      getEquippedTemplates(updatedInv),
      getEffectiveBackstoryId(hero),
      parseTalismanIds(hero.held_talismans_json),
      settings.base_fatigue,
      nextBuffBonus
    );

    const nextFatigue = Math.max(0, beforeState.currentFatigue - consumable.restoreFatigue);
    const reducedFatigue = Math.max(0, beforeState.currentFatigue - nextFatigue);

    let nextHp = Math.min(hero.hp, afterStats.maxHp);
    let gainedHp = 0;
    let healedTargetLabel: string | null = null;

    if (targetComp && consumable.restoreHp) {
      const compNextHp = Math.min(targetComp.max_hp, targetComp.hp + consumable.restoreHp);
      gainedHp = Math.max(0, compNextHp - targetComp.hp);
      healedTargetLabel = targetComp.name;
      db.prepare(
        `UPDATE idle_rpg_companions SET hp = ?, updated_at = datetime('now') WHERE user_id = ? AND npc_id = ?`
      ).run(compNextHp, userId, targetComp.npc_id);
    } else if (!cleanTargetNpcId) {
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
    if (hasBuffEffect) {
      effectParts.push(
        `бафф «${consumable.buffName}» (+${consumable.buffMaxFatigue} макс. уст. на ${formatDurationRu(
          consumable.buffDurationMinutes! * 60_000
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

    if (nextFatigue <= 0) {
      syncFatigueZeroQuestProgressInTx(db, userId, world, nextFatigue);
    }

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
    requireCharacterCreated(initial);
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
    requireCharacterCreated(initial);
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
    requireCharacterCreated(initial);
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
    requireCharacterCreated(initial);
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
    requireCharacterCreated(initial);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireNotSleeping(hero, nowMs);

    const world = getEldoriaWorldRegistry(db);
    const loc = world.getLocationByIdStrict(hero.location_id);
    if (!loc || loc.type !== 'peaceful') {
      throw new AppError(400, 'Лечь спать можно только в мирном городе.');
    }

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId, world);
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
    requireCharacterCreated(initial);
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

    if (snap.liveFatigue <= 0) {
      syncFatigueZeroQuestProgressInTx(db, userId, world, snap.liveFatigue);
    }

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}
