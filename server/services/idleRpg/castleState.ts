import type { AppDatabase } from '../../db/database.ts';
import {
  CASTLE_CONSTRUCTION_BLUEPRINTS,
  CASTLE_INITIAL_UNLOCKED_ROOM_IDS,
  isCastleBuildableRoomId,
} from '../../../src/idleRpg/castleConstruction.ts';
import type {
  CastleActiveBuildDTO,
  CastleConstructionStateDTO,
  CastleMaterialsStockDTO,
  CastleRoomConstructionStatus,
  CastleRoomProgressDTO,
} from '../../../src/types/idleRpg.ts';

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

export function getOrCreateCastleMaterialsStock(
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

export function finalizeCompletedCastleRooms(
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

export function syncAndBuildCastleState(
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
