import crypto from 'crypto';
import type { AppDatabase } from '../../db/database.ts';
import { getTodayDateKey } from '../coinService.ts';
import { resolveCharacterClass } from '../../../src/idleRpg/classes.ts';
import {
  getEldoriaWorldRegistry,
  type EldoriaWorldRegistry,
} from '../idleRpgRegistryService.ts';
import {
  computeNpcRuntimeMap,
  resolveNpcHome,
} from '../../../src/idleRpg/npcMobility.ts';
import type {
  ActiveQuestProgressDTO,
  NpcHomeDTO,
  NpcJourneyDTO,
  NpcPlacementDTO,
  NpcRuntimeLocationDTO,
  QuestNpcMoveAction,
  RpgClassId,
  RpgHeroGender,
  RpgLogEntryDTO,
  TavernPatronDTO,
  TavernPatronsResponseDTO,
} from '../../../src/types/idleRpg.ts';
import { RPG_TALISMAN_IDS } from '../../../src/idleRpg/talismans.ts';
import {
  type HeroRow,
  type StoredQuestProgress,
  parseQuestProgress,
  appendLog,
  listRawInventory,
  getEquippedTemplates,
  resolveHeroFatigueState,
} from './core.ts';
import { getIdleRpgFatigueSettings } from './settings.ts';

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

export function getUserNpcPlacements(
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

export function getUserNpcHomes(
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

export function getUserNpcJourneys(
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

export function upsertNpcJourneyInTx(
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

export function buildUserNpcRuntimeMap(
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

export function resolveEffectiveNpcLocation(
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

export function applyQuestNpcMovesInTx(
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


export function syncAutoAcceptedQuestsInTx(
  db: AppDatabase,
  userId: number,
  world: EldoriaWorldRegistry,
  heroLocationId: string,
  logs: RpgLogEntryDTO[],
  nowMs: number
): { logs: RpgLogEntryDTO[]; activatedCount: number; equippedAllTalismans: boolean } {
  const existingRows = db
    .prepare(`SELECT quest_id, status FROM idle_rpg_quests WHERE user_id = ?`)
    .all(userId) as Array<{ quest_id: string; status: string }>;
  const existingById = new Map<string, string>(existingRows.map((r) => [r.quest_id, r.status]));
  const completedIds = new Set<string>(
    existingRows.filter((r) => r.status === 'completed').map((r) => r.quest_id)
  );

  let nextLogs = logs;
  let activatedCount = 0;
  let equippedAllTalismans = false;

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

    const initialStage = nextQuest.stages[nextQuest.initialStageId];
    if (initialStage?.npcMovesOnEnter?.length) {
      nextLogs = applyQuestNpcMovesInTx(
        db,
        userId,
        world,
        initialStage.npcMovesOnEnter,
        nextQuest.id,
        nextLogs,
        nowMs
      );
    }

    if (nextQuest.equipsAllTalismansOnAccept) {
      equippedAllTalismans = true;
      const allTalismans = [...RPG_TALISMAN_IDS];
      const heroRow = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(userId) as HeroRow | undefined;
      nextLogs = appendLog(
        nextLogs,
        'buff',
        'Все 12 Печатей Зверей сняты с Хранилища! Вы обрели колоссальную мощь Двенадцати Зверей перед схваткой с Пепельным Императором Шэнем!'
      );
      if (heroRow) {
        const settings = getIdleRpgFatigueSettings(db);
        const inventory = listRawInventory(db, userId, world);
        const beforeState = resolveHeroFatigueState(heroRow, inventory, settings, nowMs);
        const boostedState = resolveHeroFatigueState(
          heroRow,
          inventory,
          settings,
          nowMs,
          heroRow.level,
          allTalismans
        );
        const nextFatigue = Math.min(beforeState.currentFatigue, boostedState.stats.maxFatigue);
        db.prepare(
          `UPDATE idle_rpg_heroes
           SET held_talismans_json = ?, hp = ?, fatigue = ?, updated_at = datetime('now')
           WHERE user_id = ?`
        ).run(JSON.stringify(allTalismans), boostedState.stats.maxHp, nextFatigue, userId);
      }
    }
  }

  return { logs: nextLogs, activatedCount, equippedAllTalismans };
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
