import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import {
  DEN_FRAME_STYLES,
  type DenCustomImageUploadResponseDTO,
  type DenFrameStyle,
  type DenPlayerSummaryDTO,
  type DenRoomViewDTO,
  type DenRpgHeroDTO,
  type DenSettingsDTO,
  type DenStateDTO,
  type DenWallAvailableItemDTO,
  type DenWallPlacementDTO,
} from '../../src/types/den.ts';
import { resolveCharacterClass } from '../../src/idleRpg/classes.ts';
import { getEldoriaWorldRegistry } from './idleRpgRegistryService.ts';
import { optimizeRasterImageToWebp } from './imageOptimizationService.ts';
import { AppError } from '../core/errors.ts';

const VALID_FRAME_STYLES = new Set<DenFrameStyle>(DEN_FRAME_STYLES);
const VALID_ITEM_ID_RE = /^[a-z0-9_-]{1,64}$/i;
const VALID_DEN_IMAGE_ID_RE = /^[a-f0-9]{32,64}$/;
export const DEN_CUSTOM_IMAGE_PREFIX = '/api/v1/den/images/';
const MAX_DEN_CUSTOM_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_DEN_CUSTOM_IMAGES_PER_USER = 50;
const MAX_WALL_PLACEMENTS_PER_SEGMENT = 40;

const DEN_MAX_WALL_SEGMENTS_KEY = 'den_max_wall_segments';
const DEFAULT_MAX_WALL_SEGMENTS = 4;
const MIN_CONFIGURABLE_WALL_SEGMENTS = 1;
const MAX_CONFIGURABLE_WALL_SEGMENTS = 12;

const MIN_X_PERCENT = 2;
const MAX_X_PERCENT = 98;
const MIN_WIDTH_PERCENT = 8;
const MAX_WIDTH_PERCENT = 55;

function getWallYBounds(wallSegments: number): { minY: number; maxY: number } {
  const segs = Math.max(1, Math.floor(wallSegments));
  const pad = Math.max(0.5, roundToTwo(5 / segs));
  return {
    minY: pad,
    maxY: roundToTwo(100 - pad),
  };
}

function getUserWallSegments(db: AppDatabase, userId: number): number {
  const row = db
    .prepare('SELECT wall_segments FROM den_user_settings WHERE user_id = ?')
    .get(userId) as { wall_segments: number } | undefined;
  const parsed = Number(row?.wall_segments);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return 1;
  }
  return Math.min(20, parsed);
}

export function getDenSettings(db: AppDatabase): DenSettingsDTO {
  const row = db
    .prepare(
      `SELECT value, updated_by_username, updated_at
       FROM site_settings
       WHERE key = ?`
    )
    .get(DEN_MAX_WALL_SEGMENTS_KEY) as
    | { value: string; updated_by_username: string | null; updated_at: string | null }
    | undefined;

  const parsed = row ? Number.parseInt(row.value, 10) : NaN;
  const maxWallSegments =
    Number.isInteger(parsed) &&
    parsed >= MIN_CONFIGURABLE_WALL_SEGMENTS &&
    parsed <= MAX_CONFIGURABLE_WALL_SEGMENTS
      ? parsed
      : DEFAULT_MAX_WALL_SEGMENTS;

  return {
    max_wall_segments: maxWallSegments,
    updated_by_username: row?.updated_by_username ?? null,
    updated_at: row?.updated_at ?? null,
  };
}

export function updateDenSettings(
  db: AppDatabase,
  payload: { max_wall_segments?: unknown },
  actor: { id: number; username: string }
): DenSettingsDTO {
  const raw = payload.max_wall_segments;
  const parsed =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : NaN;

  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_CONFIGURABLE_WALL_SEGMENTS ||
    parsed > MAX_CONFIGURABLE_WALL_SEGMENTS
  ) {
    throw new AppError(
      400,
      `Максимальное количество сегментов стены должно быть целым числом от ${MIN_CONFIGURABLE_WALL_SEGMENTS} до ${MAX_CONFIGURABLE_WALL_SEGMENTS}.`
    );
  }

  db.prepare(
    `INSERT INTO site_settings (key, value, updated_by_user_id, updated_by_username, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(DEN_MAX_WALL_SEGMENTS_KEY, String(parsed), actor.id, actor.username);

  return getDenSettings(db);
}

function hasPlacementOnTopSegment(
  placements: ReadonlyArray<{ y_percent: number }>,
  wallSegments: number
): boolean {
  if (placements.length === 0) return false;
  if (wallSegments <= 1) return true;
  const topSegmentThreshold = 100 / wallSegments + 0.5;
  return placements.some((p) => p.y_percent <= topSegmentThreshold);
}

interface RawPlacementRow {
  id: number;
  item_id: string;
  item_name: string;
  item_description: string;
  icon_key: string;
  icon_url: string | null;
  custom_image_url: string | null;
  custom_wall_image: number;
  x_percent: number;
  y_percent: number;
  width_percent: number;
  frame_style: string;
  z_index: number;
  created_at: string;
  updated_at: string;
}

interface RawOwnedMountableRow {
  item_id: string;
  name: string;
  description: string;
  icon_key: string;
  icon_url: string | null;
  custom_wall_image: number;
  owned_quantity: number;
}

function roundToTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

function validateCoordinate(raw: unknown, min: number, max: number, label: string): number {
  if (
    raw === null ||
    raw === undefined ||
    raw === '' ||
    typeof raw === 'boolean' ||
    (typeof raw === 'string' && !raw.trim())
  ) {
    throw new AppError(400, `Некорректное значение параметра «${label}».`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new AppError(400, `Некорректное значение параметра «${label}».`);
  }
  return roundToTwo(Math.min(max, Math.max(min, num)));
}

function validateFrameStyle(raw: unknown): DenFrameStyle {
  if (raw === undefined || raw === null || raw === '') {
    return 'gold';
  }
  if (typeof raw !== 'string' || !VALID_FRAME_STYLES.has(raw as DenFrameStyle)) {
    throw new AppError(400, 'Некорректный стиль рамки.');
  }
  return raw as DenFrameStyle;
}

function extractDenCustomImageId(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !rawUrl.startsWith(DEN_CUSTOM_IMAGE_PREFIX)) {
    return null;
  }
  const id = rawUrl.slice(DEN_CUSTOM_IMAGE_PREFIX.length).trim();
  return VALID_DEN_IMAGE_ID_RE.test(id) ? id : null;
}

/**
 * Deletes `den_custom_images` rows that are no longer referenced by any `den_wall_placements` row.
 */
function cleanupUnusedDenCustomImages(
  db: AppDatabase,
  candidateUrls: ReadonlyArray<string | null | undefined>
): number {
  const uniqueIds = new Set<string>();
  for (const url of candidateUrls) {
    const id = extractDenCustomImageId(url);
    if (id) uniqueIds.add(id);
  }
  if (uniqueIds.size === 0) return 0;

  let deleted = 0;
  const countRefStmt = db.prepare(
    'SELECT COUNT(*) AS cnt FROM den_wall_placements WHERE custom_image_url = ?'
  );
  const deleteImgStmt = db.prepare('DELETE FROM den_custom_images WHERE id = ?');

  for (const id of uniqueIds) {
    const canonicalUrl = `${DEN_CUSTOM_IMAGE_PREFIX}${id}`;
    const refRow = countRefStmt.get(canonicalUrl) as { cnt: number } | undefined;
    if ((refRow?.cnt ?? 0) === 0) {
      const info = deleteImgStmt.run(id);
      deleted += Number(info.changes) || 0;
    }
  }
  return deleted;
}

function validateCustomImageUrl(
  db: AppDatabase,
  userId: number,
  rawUrl: unknown,
  supportsCustomImage: boolean,
  currentPlacementImageUrl: string | null = null
): string | null {
  if (rawUrl === undefined || rawUrl === null) {
    return null;
  }
  if (typeof rawUrl !== 'string') {
    throw new AppError(400, 'Ссылка на пользовательское изображение должна быть строкой.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (!supportsCustomImage) {
    throw new AppError(400, 'Загружать свою картинку можно только для картин «Перевёртыш».');
  }
  if (!trimmed.startsWith(DEN_CUSTOM_IMAGE_PREFIX)) {
    throw new AppError(400, 'Используйте изображение, загруженное через форму Берлоги.');
  }
  const imageId = trimmed.slice(DEN_CUSTOM_IMAGE_PREFIX.length);
  if (!VALID_DEN_IMAGE_ID_RE.test(imageId)) {
    throw new AppError(400, 'Некорректный идентификатор загруженного изображения.');
  }
  const canonicalUrl = `${DEN_CUSTOM_IMAGE_PREFIX}${imageId}`;
  const exists = db
    .prepare('SELECT id, uploaded_by_user_id FROM den_custom_images WHERE id = ?')
    .get(imageId) as { id: string; uploaded_by_user_id: number | null } | undefined;
  if (!exists) {
    throw new AppError(404, 'Загруженное изображение не найдено. Пожалуйста, загрузите его заново.');
  }
  const isOwner = exists.uploaded_by_user_id === userId;
  const isKeepingOwnExistingPlacement =
    currentPlacementImageUrl !== null && currentPlacementImageUrl === canonicalUrl;
  if (!isOwner && !isKeepingOwnExistingPlacement) {
    throw new AppError(
      403,
      'Нельзя использовать изображение, загруженное другим пользователем. Загрузите свой файл.'
    );
  }
  return canonicalUrl;
}

export async function saveUploadedDenImage(
  db: AppDatabase,
  userId: number,
  rawBuffer: Buffer
): Promise<DenCustomImageUploadResponseDTO> {
  const ownsShapeshifter = db
    .prepare(
      `SELECT 1 AS ok
       FROM user_inventory ui
       JOIN shop_items si ON si.id = ui.item_id
       WHERE ui.user_id = ?
         AND ui.quantity > 0
         AND si.category = 'collectible'
         AND si.wall_mountable = 1
         AND si.custom_wall_image = 1
       LIMIT 1`
    )
    .get(userId) as { ok: number } | undefined;

  if (!ownsShapeshifter) {
    throw new AppError(
      403,
      'Чтобы загружать свои картинки в Берлогу, сначала приобретите картину «Перевёртыш» в магазине.'
    );
  }

  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new AppError(400, 'Файл изображения пуст.');
  }
  if (rawBuffer.length > MAX_DEN_CUSTOM_IMAGE_BYTES) {
    throw new AppError(413, 'Размер изображения превышает лимит 5 МБ.');
  }

  const optimized = await optimizeRasterImageToWebp(rawBuffer);
  // Scope the content hash per uploader so each user owns and manages their own Den uploads independently
  const id = crypto
    .createHash('sha256')
    .update(`${userId}:`)
    .update(optimized.data)
    .digest('hex')
    .slice(0, 40);

  const tx = db.transaction(() => {
    const existingOwn = db
      .prepare('SELECT id FROM den_custom_images WHERE id = ?')
      .get(id) as { id: string } | undefined;

    if (!existingOwn) {
      let currentCountRow = db
        .prepare('SELECT COUNT(*) AS cnt FROM den_custom_images WHERE uploaded_by_user_id = ?')
        .get(userId) as { cnt: number };

      if ((currentCountRow?.cnt ?? 0) >= MAX_DEN_CUSTOM_IMAGES_PER_USER) {
        // Reclaim unreferenced draft uploads for this user before rejecting on quota
        const userUploadRows = db
          .prepare('SELECT id FROM den_custom_images WHERE uploaded_by_user_id = ?')
          .all(userId) as Array<{ id: string }>;
        cleanupUnusedDenCustomImages(
          db,
          userUploadRows.map((row) => `${DEN_CUSTOM_IMAGE_PREFIX}${row.id}`)
        );
        currentCountRow = db
          .prepare('SELECT COUNT(*) AS cnt FROM den_custom_images WHERE uploaded_by_user_id = ?')
          .get(userId) as { cnt: number };
      }

      if ((currentCountRow?.cnt ?? 0) >= MAX_DEN_CUSTOM_IMAGES_PER_USER) {
        throw new AppError(
          429,
          `Достигнут лимит пользовательских изображений Берлоги (${MAX_DEN_CUSTOM_IMAGES_PER_USER}). Удалите или замените старые картины.`
        );
      }

      db.prepare(
        `INSERT INTO den_custom_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized)
         VALUES (?, ?, ?, ?, ?, 1)`
      ).run(id, userId, optimized.contentType, optimized.data, optimized.sizeBytes);
    }
  });
  tx.immediate();

  return {
    id,
    url: `${DEN_CUSTOM_IMAGE_PREFIX}${id}`,
    content_type: optimized.contentType,
    size_bytes: optimized.sizeBytes,
  };
}

export function getDenCustomImageById(
  db: AppDatabase,
  imageId: string
): { id: string; content_type: string; data: Buffer; size_bytes: number } | null {
  if (typeof imageId !== 'string' || !VALID_DEN_IMAGE_ID_RE.test(imageId)) {
    return null;
  }
  const row = db
    .prepare('SELECT id, content_type, data, size_bytes FROM den_custom_images WHERE id = ?')
    .get(imageId) as
    | { id: string; content_type: string; data: Buffer; size_bytes: number }
    | undefined;
  return row ?? null;
}

function mapPlacementRow(row: RawPlacementRow): DenWallPlacementDTO {
  const frameStyle = VALID_FRAME_STYLES.has(row.frame_style as DenFrameStyle)
    ? (row.frame_style as DenFrameStyle)
    : 'gold';
  const supportsCustomImage = Boolean(row.custom_wall_image);
  return {
    id: row.id,
    item_id: row.item_id,
    item_name: row.item_name,
    item_description: row.item_description ?? '',
    icon_key: row.icon_key,
    icon_url: row.icon_url ?? null,
    custom_image_url: supportsCustomImage ? (row.custom_image_url ?? null) : null,
    supports_custom_image: supportsCustomImage,
    x_percent: row.x_percent,
    y_percent: row.y_percent,
    width_percent: row.width_percent,
    frame_style: frameStyle,
    z_index: row.z_index,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Ensures the user's hung pictures still correspond to owned collectible items
 * with `wall_mountable = 1` and do not exceed `user_inventory.quantity`.
 */
function reconcileUserDenPlacements(db: AppDatabase, userId: number): void {
  const removedCustomImageUrls: Array<string | null> = [];

  // Remove items that are no longer collectible or no longer wall-mountable
  const invalidPlacementRows = db
    .prepare(
      `SELECT custom_image_url
       FROM den_wall_placements
       WHERE user_id = ?
         AND item_id NOT IN (
           SELECT id FROM shop_items WHERE category = 'collectible' AND wall_mountable = 1
         )`
    )
    .all(userId) as Array<{ custom_image_url: string | null }>;
  for (const row of invalidPlacementRows) {
    if (row.custom_image_url) removedCustomImageUrls.push(row.custom_image_url);
  }

  db.prepare(
    `DELETE FROM den_wall_placements
     WHERE user_id = ?
       AND item_id NOT IN (
         SELECT id FROM shop_items WHERE category = 'collectible' AND wall_mountable = 1
       )`
  ).run(userId);

  // Load current owned quantities for this user
  const inventoryRows = db
    .prepare(
      `SELECT item_id, quantity
       FROM user_inventory
       WHERE user_id = ? AND quantity > 0`
    )
    .all(userId) as Array<{ item_id: string; quantity: number }>;

  const ownedByItem = new Map<string, number>();
  for (const row of inventoryRows) {
    ownedByItem.set(row.item_id, row.quantity);
  }

  // Prune placements beyond owned quantity (removing newest placements first)
  const existingPlacements = db
    .prepare(
      `SELECT id, item_id, custom_image_url
       FROM den_wall_placements
       WHERE user_id = ?
       ORDER BY id ASC`
    )
    .all(userId) as Array<{ id: number; item_id: string; custom_image_url: string | null }>;

  const keptCountByItem = new Map<string, number>();
  const toDeleteIds: number[] = [];

  for (const placement of existingPlacements) {
    const owned = ownedByItem.get(placement.item_id) ?? 0;
    const kept = keptCountByItem.get(placement.item_id) ?? 0;
    if (kept < owned) {
      keptCountByItem.set(placement.item_id, kept + 1);
    } else {
      toDeleteIds.push(placement.id);
      if (placement.custom_image_url) {
        removedCustomImageUrls.push(placement.custom_image_url);
      }
    }
  }

  if (toDeleteIds.length > 0) {
    const delStmt = db.prepare('DELETE FROM den_wall_placements WHERE id = ? AND user_id = ?');
    for (const id of toDeleteIds) {
      delStmt.run(id, userId);
    }
  }

  if (removedCustomImageUrls.length > 0) {
    cleanupUnusedDenCustomImages(db, removedCustomImageUrls);
  }

  if (invalidPlacementRows.length > 0 || toDeleteIds.length > 0) {
    compactUserDenZIndices(db, userId);
  }
}

function compactUserDenZIndices(
  db: AppDatabase,
  userId: number,
  frontPlacementId?: number
): void {
  const rows = db
    .prepare(
      `SELECT id, z_index
       FROM den_wall_placements
       WHERE user_id = ?
       ORDER BY z_index ASC, id ASC`
    )
    .all(userId) as Array<{ id: number; z_index: number }>;

  if (rows.length === 0) return;

  const ordered =
    frontPlacementId !== undefined
      ? [
          ...rows.filter((r) => r.id !== frontPlacementId),
          ...rows.filter((r) => r.id === frontPlacementId),
        ]
      : rows;

  const updateStmt = db.prepare(
    'UPDATE den_wall_placements SET z_index = ? WHERE id = ? AND user_id = ?'
  );
  ordered.forEach((row, index) => {
    const targetZ = index + 1;
    if (row.z_index !== targetZ) {
      updateStmt.run(targetZ, row.id, userId);
    }
  });
}

function readDenRpgHero(db: AppDatabase, userId: number): DenRpgHeroDTO | null {
  const heroRow = db
    .prepare(
      `SELECT character_name, gender, level, character_created
       FROM idle_rpg_heroes
       WHERE user_id = ?`
    )
    .get(userId) as
    | {
        character_name: string;
        gender: string;
        level: number;
        character_created: number;
      }
    | undefined;

  if (!heroRow || !heroRow.character_created) {
    return null;
  }

  const equippedRows = db
    .prepare(
      `SELECT template_id
       FROM idle_rpg_inventory
       WHERE user_id = ? AND equipped_slot IS NOT NULL AND companion_npc_id IS NULL`
    )
    .all(userId) as Array<{ template_id: string }>;

  const world = getEldoriaWorldRegistry(db);
  const cls = resolveCharacterClass(world.getEquipmentByIds(equippedRows.map((r) => r.template_id)));

  return {
    character_name: heroRow.character_name,
    gender: heroRow.gender === 'female' ? 'female' : 'male',
    class_id: cls.id,
    class_name: cls.name,
    class_accent_hex: cls.accentHex,
    level: heroRow.level,
  };
}

function readDenState(db: AppDatabase, userId: number): DenStateDTO {
  const placementRows = db
    .prepare(
      `SELECT
         p.id,
         p.item_id,
         si.name AS item_name,
         si.description AS item_description,
         si.icon_key,
         si.icon_url,
         p.custom_image_url,
         si.custom_wall_image,
         p.x_percent,
         p.y_percent,
         p.width_percent,
         p.frame_style,
         p.z_index,
         p.created_at,
         p.updated_at
       FROM den_wall_placements p
       JOIN shop_items si ON si.id = p.item_id
       WHERE p.user_id = ?
       ORDER BY p.z_index ASC, p.id ASC`
    )
    .all(userId) as RawPlacementRow[];

  const placements = placementRows.map(mapPlacementRow);

  const placedCountByItem = new Map<string, number>();
  for (const p of placements) {
    placedCountByItem.set(p.item_id, (placedCountByItem.get(p.item_id) ?? 0) + 1);
  }

  const ownedRows = db
    .prepare(
      `SELECT
         ui.item_id,
         si.name,
         si.description,
         si.icon_key,
         si.icon_url,
         si.custom_wall_image,
         ui.quantity AS owned_quantity
       FROM user_inventory ui
       JOIN shop_items si ON si.id = ui.item_id
       WHERE ui.user_id = ?
         AND ui.quantity > 0
         AND si.category = 'collectible'
         AND si.wall_mountable = 1
       ORDER BY si.sort_order ASC, si.name ASC`
    )
    .all(userId) as RawOwnedMountableRow[];

  const available_items: DenWallAvailableItemDTO[] = ownedRows.map((row) => ({
    item_id: row.item_id,
    name: row.name,
    description: row.description ?? '',
    icon_key: row.icon_key,
    icon_url: row.icon_url ?? null,
    supports_custom_image: Boolean(row.custom_wall_image),
    owned_quantity: row.owned_quantity,
    placed_count: placedCountByItem.get(row.item_id) ?? 0,
  }));

  const wallSegments = getUserWallSegments(db, userId);
  const denSettings = getDenSettings(db);

  return {
    placements,
    available_items,
    rpg_hero: readDenRpgHero(db, userId),
    wall_segments: wallSegments,
    max_wall_segments: denSettings.max_wall_segments,
  };
}

export function getDenState(db: AppDatabase, userId: number): DenStateDTO {
  const tx = db.transaction(() => {
    reconcileUserDenPlacements(db, userId);
    return readDenState(db, userId);
  });
  return tx.immediate();
}

export function listDenPlayers(
  db: AppDatabase,
  currentUserId: number
): DenPlayerSummaryDTO[] {
  const rows = db
    .prepare(
      `SELECT
         u.id,
         u.username,
         COUNT(p.id) AS placed_count
       FROM users u
       LEFT JOIN den_wall_placements p
         ON p.user_id = u.id
         AND p.item_id IN (
           SELECT id FROM shop_items WHERE category = 'collectible' AND wall_mountable = 1
         )
       WHERE u.is_active = 1
       GROUP BY u.id, u.username
       ORDER BY
         CASE WHEN u.id = ? THEN 0 ELSE 1 END ASC,
         placed_count DESC,
         u.username COLLATE NOCASE ASC`
    )
    .all(currentUserId) as Array<{
    id: number;
    username: string;
    placed_count: number;
  }>;

  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    placed_count: Number(row.placed_count) || 0,
    is_current_user: row.id === currentUserId,
  }));
}

export function getPlayerDenState(
  db: AppDatabase,
  viewerUserId: number,
  targetUserId: number
): DenRoomViewDTO {
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    throw new AppError(400, 'Некорректный идентификатор игрока.');
  }

  const ownerRow = db
    .prepare(
      `SELECT id, username
       FROM users
       WHERE id = ? AND is_active = 1`
    )
    .get(targetUserId) as { id: number; username: string } | undefined;

  if (!ownerRow) {
    throw new AppError(404, 'Игрок не найден.');
  }

  const isOwner = ownerRow.id === viewerUserId;

  const tx = db.transaction(() => {
    reconcileUserDenPlacements(db, ownerRow.id);
    const fullState = readDenState(db, ownerRow.id);
    return {
      owner: {
        id: ownerRow.id,
        username: ownerRow.username,
      },
      is_owner: isOwner,
      placements: fullState.placements,
      // Never expose another player's unhung private inventory items
      available_items: isOwner ? fullState.available_items : [],
      rpg_hero: fullState.rpg_hero,
      wall_segments: fullState.wall_segments,
      max_wall_segments: fullState.max_wall_segments,
    };
  });

  return tx.immediate();
}

export function addDenWallPlacement(
  db: AppDatabase,
  userId: number,
  payload: {
    item_id?: unknown;
    x_percent?: unknown;
    y_percent?: unknown;
    width_percent?: unknown;
    frame_style?: unknown;
    custom_image_url?: unknown;
  }
): DenStateDTO {
  if (typeof payload.item_id !== 'string' || !VALID_ITEM_ID_RE.test(payload.item_id.trim())) {
    throw new AppError(400, 'Некорректный идентификатор предмета.');
  }
  const itemId = payload.item_id.trim();
  const frameStyle = validateFrameStyle(payload.frame_style);

  const tx = db.transaction(() => {
    reconcileUserDenPlacements(db, userId);

    const item = db
      .prepare(
        `SELECT id, category, wall_mountable, custom_wall_image
         FROM shop_items
         WHERE id = ?`
      )
      .get(itemId) as
      | { id: string; category: string; wall_mountable: number; custom_wall_image: number }
      | undefined;

    if (!item) {
      throw new AppError(404, 'Предмет не найден.');
    }
    if (item.category !== 'collectible' || !item.wall_mountable) {
      throw new AppError(400, 'Этот предмет нельзя повесить на стену в Берлоге.');
    }

    const customImageUrl = validateCustomImageUrl(
      db,
      userId,
      payload.custom_image_url,
      Boolean(item.custom_wall_image)
    );

    const inv = db
      .prepare(
        `SELECT quantity
         FROM user_inventory
         WHERE user_id = ? AND item_id = ?`
      )
      .get(userId, itemId) as { quantity: number } | undefined;

    const ownedQuantity = inv?.quantity ?? 0;
    if (ownedQuantity <= 0) {
      throw new AppError(400, 'У вас нет этого предмета в инвентаре.');
    }

    const wallSegments = getUserWallSegments(db, userId);
    const maxWallPlacements = MAX_WALL_PLACEMENTS_PER_SEGMENT * wallSegments;
    const { minY, maxY } = getWallYBounds(wallSegments);

    const totalPlacedRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM den_wall_placements WHERE user_id = ?')
      .get(userId) as { cnt: number };
    const totalPlaced = totalPlacedRow?.cnt ?? 0;
    if (totalPlaced >= maxWallPlacements) {
      throw new AppError(
        400,
        `На стене можно разместить не более ${maxWallPlacements} картин одновременно.`
      );
    }

    const itemPlacedRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM den_wall_placements WHERE user_id = ? AND item_id = ?')
      .get(userId, itemId) as { cnt: number };
    const itemPlaced = itemPlacedRow?.cnt ?? 0;
    if (itemPlaced >= ownedQuantity) {
      throw new AppError(400, 'Все имеющиеся экземпляры этого предмета уже висят на стене.');
    }

    // Stagger default coordinates cleanly across the current top segment if omitted
    const defaultSlots: ReadonlyArray<[number, number]> = [
      [50, 48],
      [25, 48],
      [75, 48],
      [37, 28],
      [63, 28],
      [37, 70],
      [63, 70],
      [18, 30],
      [82, 30],
    ];
    const [defaultX, defaultLocalY] = defaultSlots[totalPlaced % defaultSlots.length];
    const defaultY = roundToTwo(Math.min(maxY, Math.max(minY, defaultLocalY / wallSegments)));

    const xPercent =
      payload.x_percent !== undefined && payload.x_percent !== null
        ? validateCoordinate(payload.x_percent, MIN_X_PERCENT, MAX_X_PERCENT, 'x_percent')
        : defaultX;
    const yPercent =
      payload.y_percent !== undefined && payload.y_percent !== null
        ? validateCoordinate(payload.y_percent, minY, maxY, 'y_percent')
        : defaultY;
    const widthPercent =
      payload.width_percent !== undefined && payload.width_percent !== null
        ? validateCoordinate(payload.width_percent, MIN_WIDTH_PERCENT, MAX_WIDTH_PERCENT, 'width_percent')
        : 22;

    const maxZRow = db
      .prepare('SELECT COALESCE(MAX(z_index), 0) AS max_z FROM den_wall_placements WHERE user_id = ?')
      .get(userId) as { max_z: number };
    const nextZ = (maxZRow?.max_z ?? 0) + 1;

    db.prepare(
      `INSERT INTO den_wall_placements (user_id, item_id, x_percent, y_percent, width_percent, frame_style, z_index, custom_image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(userId, itemId, xPercent, yPercent, widthPercent, frameStyle, nextZ, customImageUrl);

    if (nextZ > totalPlaced + 1) {
      compactUserDenZIndices(db, userId);
    }

    return readDenState(db, userId);
  });

  return tx.immediate();
}

export function updateDenWallPlacement(
  db: AppDatabase,
  userId: number,
  placementId: number,
  updates: {
    x_percent?: unknown;
    y_percent?: unknown;
    width_percent?: unknown;
    frame_style?: unknown;
    bring_to_front?: unknown;
    custom_image_url?: unknown;
  }
): DenStateDTO {
  if (!Number.isInteger(placementId) || placementId <= 0) {
    throw new AppError(400, 'Некорректный идентификатор размещения.');
  }

  const tx = db.transaction(() => {
    reconcileUserDenPlacements(db, userId);

    const existing = db
      .prepare(
        `SELECT
           p.id,
           p.x_percent,
           p.y_percent,
           p.width_percent,
           p.frame_style,
           p.z_index,
           p.custom_image_url,
           si.custom_wall_image
         FROM den_wall_placements p
         JOIN shop_items si ON si.id = p.item_id
         WHERE p.id = ? AND p.user_id = ?`
      )
      .get(placementId, userId) as
      | {
          id: number;
          x_percent: number;
          y_percent: number;
          width_percent: number;
          frame_style: string;
          z_index: number;
          custom_image_url: string | null;
          custom_wall_image: number;
        }
      | undefined;

    if (!existing) {
      throw new AppError(404, 'Картина не найдена на стене.');
    }

    const wallSegments = getUserWallSegments(db, userId);
    const { minY, maxY } = getWallYBounds(wallSegments);

    const nextX =
      updates.x_percent !== undefined
        ? validateCoordinate(updates.x_percent, MIN_X_PERCENT, MAX_X_PERCENT, 'x_percent')
        : existing.x_percent;
    const nextY =
      updates.y_percent !== undefined
        ? validateCoordinate(updates.y_percent, minY, maxY, 'y_percent')
        : existing.y_percent;
    const nextWidth =
      updates.width_percent !== undefined
        ? validateCoordinate(updates.width_percent, MIN_WIDTH_PERCENT, MAX_WIDTH_PERCENT, 'width_percent')
        : existing.width_percent;
    const nextFrame =
      updates.frame_style !== undefined
        ? validateFrameStyle(updates.frame_style)
        : (existing.frame_style as DenFrameStyle);
    const nextCustomImageUrl =
      updates.custom_image_url !== undefined
        ? validateCustomImageUrl(
            db,
            userId,
            updates.custom_image_url,
            Boolean(existing.custom_wall_image),
            existing.custom_image_url
          )
        : existing.custom_image_url;

    db.prepare(
      `UPDATE den_wall_placements
       SET x_percent = ?,
           y_percent = ?,
           width_percent = ?,
           frame_style = ?,
           z_index = ?,
           custom_image_url = ?,
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(nextX, nextY, nextWidth, nextFrame, existing.z_index, nextCustomImageUrl, placementId, userId);

    if (updates.bring_to_front === true) {
      compactUserDenZIndices(db, userId, placementId);
    }

    if (existing.custom_image_url && existing.custom_image_url !== nextCustomImageUrl) {
      cleanupUnusedDenCustomImages(db, [existing.custom_image_url]);
    }

    return readDenState(db, userId);
  });

  return tx.immediate();
}

export function removeDenWallPlacement(
  db: AppDatabase,
  userId: number,
  placementId: number
): DenStateDTO {
  if (!Number.isInteger(placementId) || placementId <= 0) {
    throw new AppError(400, 'Некорректный идентификатор размещения.');
  }

  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT custom_image_url FROM den_wall_placements WHERE id = ? AND user_id = ?')
      .get(placementId, userId) as { custom_image_url: string | null } | undefined;

    if (!existing) {
      throw new AppError(404, 'Картина не найдена на стене.');
    }

    db.prepare('DELETE FROM den_wall_placements WHERE id = ? AND user_id = ?').run(
      placementId,
      userId
    );

    if (existing.custom_image_url) {
      cleanupUnusedDenCustomImages(db, [existing.custom_image_url]);
    }

    reconcileUserDenPlacements(db, userId);
    compactUserDenZIndices(db, userId);
    return readDenState(db, userId);
  });

  return tx.immediate();
}

export function expandDenWallSegment(db: AppDatabase, userId: number): DenStateDTO {
  const tx = db.transaction(() => {
    reconcileUserDenPlacements(db, userId);

    const currentSegments = getUserWallSegments(db, userId);
    const settings = getDenSettings(db);

    if (currentSegments >= settings.max_wall_segments) {
      throw new AppError(
        400,
        `Достигнута максимальная высота стены (${settings.max_wall_segments}).`
      );
    }

    const currentPlacements = db
      .prepare('SELECT id, y_percent FROM den_wall_placements WHERE user_id = ?')
      .all(userId) as Array<{ id: number; y_percent: number }>;

    if (!hasPlacementOnTopSegment(currentPlacements, currentSegments)) {
      throw new AppError(
        400,
        'Чтобы надстроить стену, сначала повесьте хотя бы одну картину на текущем верхнем сегменте.'
      );
    }

    const nextSegments = currentSegments + 1;
    const { minY, maxY } = getWallYBounds(nextSegments);

    db.prepare(
      `INSERT INTO den_user_settings (user_id, wall_segments, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         wall_segments = excluded.wall_segments,
         updated_at = datetime('now')`
    ).run(userId, nextSegments);

    // Remap every existing painting's y_percent so it stays visually locked in place
    // on the lower segments while the new segment opens above it.
    const updateStmt = db.prepare(
      `UPDATE den_wall_placements
       SET y_percent = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    );
    for (const row of currentPlacements) {
      const remapped = ((1 + (row.y_percent / 100) * currentSegments) / nextSegments) * 100;
      const clamped = roundToTwo(Math.min(maxY, Math.max(minY, remapped)));
      updateStmt.run(clamped, row.id, userId);
    }

    return readDenState(db, userId);
  });

  return tx.immediate();
}
