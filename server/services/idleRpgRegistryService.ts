import crypto from 'node:crypto';
import type { AppDatabase } from '../db/database.ts';
import { AppError } from '../core/errors.ts';
import { optimizeAudioBufferToOpus } from './audioOptimizationService.ts';
import { invalidateAudioStorageStatsCache } from './audioStorageMigrationService.ts';
import {
  RPG_CONSUMABLE_LIST,
  RPG_EQUIPMENT_LIST,
} from '../../src/idleRpg/equipment.ts';
import {
  RPG_ENEMY_LIST,
  RPG_LOCATION_LIST,
  RPG_NPC_LIST,
} from '../../src/idleRpg/world.ts';
import { RPG_QUEST_LIST } from '../../src/idleRpg/quests.ts';
import {
  DEFAULT_INTERIOR_WALKABLE_BOUNDS,
  DEFAULT_PANORAMA_WALKABLE_BOUNDS,
  normalizeWalkableBounds,
} from '../../src/idleRpg/stageSpec.ts';
import type {
  EldoriaAudioUploadResponseDTO,
  EnemyDefinition,
  EquipmentClassTag,
  EquipmentSlot,
  EquipmentTemplate,
  IdleRpgEntityOrigin,
  IdleRpgEntityType,
  IdleRpgWorldRegistryDTO,
  LocationAmbientNpc,
  LocationDefinition,
  LocationZoneDefinition,
  NpcDefinition,
  QuestChoice,
  QuestDefinition,
  QuestDialogueLine,
  QuestNpcMoveAction,
  QuestStage,
  RpgCheckStatKey,
  RpgClassId,
  RpgConsumableTemplate,
  RpgLocationKind,
  RpgLocationType,
  RpgRarity,
  RpgStatsBlock,
  RpgTalismanId,
  RpgWalkableBounds,
} from '../../src/types/idleRpg.ts';

interface CustomEntityRow {
  entity_type: IdleRpgEntityType;
  entity_id: string;
  payload_json: string;
  is_deleted: number;
}

export interface EldoriaWorldRegistry {
  locations: LocationDefinition[];
  npcs: NpcDefinition[];
  enemies: EnemyDefinition[];
  equipment: EquipmentTemplate[];
  consumables: RpgConsumableTemplate[];
  quests: QuestDefinition[];
  locationMap: Record<string, LocationDefinition>;
  npcMap: Record<string, NpcDefinition>;
  enemyMap: Record<string, EnemyDefinition>;
  equipmentMap: Record<string, EquipmentTemplate>;
  consumableMap: Record<string, RpgConsumableTemplate>;
  questMap: Record<string, QuestDefinition>;
  entityOrigins: Record<IdleRpgEntityType, Record<string, IdleRpgEntityOrigin>>;
  getLocationById: (id: string) => LocationDefinition;
  getLocationByIdStrict: (id: string) => LocationDefinition | undefined;
  getEquipmentById: (id: string) => EquipmentTemplate | undefined;
  getEquipmentByIds: (ids: readonly string[]) => EquipmentTemplate[];
  getConsumableById: (id: string) => RpgConsumableTemplate | undefined;
  getQuestById: (id: string) => QuestDefinition | undefined;
  toDto: () => IdleRpgWorldRegistryDTO;
}

const VALID_ENTITY_TYPES = new Set<IdleRpgEntityType>([
  'location',
  'npc',
  'enemy',
  'equipment',
  'consumable',
  'quest',
]);

const VALID_SLOTS = new Set<EquipmentSlot>([
  'weapon',
  'offhand',
  'armor',
  'helm',
  'accessory',
]);

const VALID_RARITIES = new Set<RpgRarity>([
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
]);

const VALID_CLASS_TAGS = new Set<EquipmentClassTag>([
  'sword',
  'axe',
  'staff',
  'bow',
  'dagger',
  'shield',
  'heavy',
  'leather',
  'robe',
  'holy',
  'dark',
  'furry',
]);

const VALID_CLASS_IDS = new Set<RpgClassId>([
  'wanderer',
  'warrior',
  'barbarian',
  'mage',
  'ranger',
  'paladin',
  'rogue',
  'necromancer',
]);

const VALID_CHECK_STATS = new Set<RpgCheckStatKey>([
  'strength',
  'agility',
  'intellect',
  'charisma',
  'defense',
]);

const VALID_TALISMAN_IDS = new Set<RpgTalismanId>([
  'rooster',
  'ox',
  'snake',
  'rabbit',
  'sheep',
  'dragon',
  'rat',
  'pig',
  'horse',
  'monkey',
  'dog',
  'tiger',
]);

const VALID_SPEAKER_ROLES = new Set(['npc', 'hero', 'villain', 'narrator']);

const ENTITY_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

const BUILTIN_LOCATION_MAP = new Map<string, LocationDefinition>(
  RPG_LOCATION_LIST.map((x) => [x.id, x])
);
const BUILTIN_NPC_MAP = new Map<string, NpcDefinition>(RPG_NPC_LIST.map((x) => [x.id, x]));
const BUILTIN_ENEMY_MAP = new Map<string, EnemyDefinition>(RPG_ENEMY_LIST.map((x) => [x.id, x]));
const BUILTIN_EQUIPMENT_MAP = new Map<string, EquipmentTemplate>(
  RPG_EQUIPMENT_LIST.map((x) => [x.id, x])
);
const BUILTIN_CONSUMABLE_MAP = new Map<string, RpgConsumableTemplate>(
  RPG_CONSUMABLE_LIST.map((x) => [x.id, x])
);
const BUILTIN_QUEST_MAP = new Map<string, QuestDefinition>(RPG_QUEST_LIST.map((x) => [x.id, x]));

function isBuiltInEntity(entityType: IdleRpgEntityType, entityId: string): boolean {
  switch (entityType) {
    case 'location':
      return BUILTIN_LOCATION_MAP.has(entityId);
    case 'npc':
      return BUILTIN_NPC_MAP.has(entityId);
    case 'enemy':
      return BUILTIN_ENEMY_MAP.has(entityId);
    case 'equipment':
      return BUILTIN_EQUIPMENT_MAP.has(entityId);
    case 'consumable':
      return BUILTIN_CONSUMABLE_MAP.has(entityId);
    case 'quest':
      return BUILTIN_QUEST_MAP.has(entityId);
  }
}

function preserveBuiltInLocationSystemFields(
  override: LocationDefinition,
  builtIn?: LocationDefinition
): LocationDefinition {
  if (!builtIn) return override;

  const builtInZonesById = new Map<string, LocationZoneDefinition>(
    (builtIn.zones ?? []).map((z) => [z.id, z])
  );
  const mergedZones = Array.isArray(override.zones)
    ? override.zones.map((zone) => {
        const builtInZone = builtInZonesById.get(zone.id);
        if (!builtInZone) return zone;
        const walkableBounds =
          zone.walkableBounds ??
          (builtInZone.walkableBounds ? { ...builtInZone.walkableBounds } : undefined);
        const entryX = zone.entryX ?? builtInZone.entryX;
        const entryY = zone.entryY ?? builtInZone.entryY;
        const exitCorner = zone.exitCorner ?? builtInZone.exitCorner;
        const parentZoneId = zone.parentZoneId ?? builtInZone.parentZoneId;
        const parentDoorPosition =
          zone.parentDoorPosition ??
          (builtInZone.parentDoorPosition ? { ...builtInZone.parentDoorPosition } : undefined);
        const requiredCompletedQuestId =
          zone.requiredCompletedQuestId ?? builtInZone.requiredCompletedQuestId;
        return {
          ...zone,
          ...(walkableBounds !== undefined ? { walkableBounds } : {}),
          ...(entryX !== undefined ? { entryX } : {}),
          ...(entryY !== undefined ? { entryY } : {}),
          ...(exitCorner !== undefined ? { exitCorner } : {}),
          ...(parentZoneId !== undefined ? { parentZoneId } : {}),
          ...(parentDoorPosition !== undefined ? { parentDoorPosition } : {}),
          ...(requiredCompletedQuestId !== undefined ? { requiredCompletedQuestId } : {}),
        };
      })
    : override.zones;

  const arenaBiome = override.arenaBiome ?? builtIn.arenaBiome;
  const walkableBounds =
    override.walkableBounds ??
    (builtIn.walkableBounds ? { ...builtIn.walkableBounds } : undefined);
  const scrollableWorld =
    override.scrollableWorld ??
    (builtIn.scrollableWorld ? structuredClone(builtIn.scrollableWorld) : undefined);
  const overviewPortals =
    override.overviewPortals ??
    (builtIn.overviewPortals ? structuredClone(builtIn.overviewPortals) : undefined);
  const overviewTabLabel = override.overviewTabLabel ?? builtIn.overviewTabLabel;
  const exitCornerLabel = override.exitCornerLabel ?? builtIn.exitCornerLabel;
  const isPrivateHome = override.isPrivateHome ?? builtIn.isPrivateHome;
  const requiredCompletedQuestId =
    override.requiredCompletedQuestId ?? builtIn.requiredCompletedQuestId;
  const raidRequiredCompletedQuestId =
    override.raidRequiredCompletedQuestId ?? builtIn.raidRequiredCompletedQuestId;
  const requiresCastleVisited = override.requiresCastleVisited ?? builtIn.requiresCastleVisited;

  return {
    ...override,
    ...(arenaBiome !== undefined ? { arenaBiome } : {}),
    ...(walkableBounds !== undefined ? { walkableBounds } : {}),
    ...(scrollableWorld !== undefined ? { scrollableWorld } : {}),
    ...(overviewPortals !== undefined ? { overviewPortals } : {}),
    ...(overviewTabLabel !== undefined ? { overviewTabLabel } : {}),
    ...(exitCornerLabel !== undefined ? { exitCornerLabel } : {}),
    ...(isPrivateHome !== undefined ? { isPrivateHome } : {}),
    ...(requiredCompletedQuestId !== undefined ? { requiredCompletedQuestId } : {}),
    ...(raidRequiredCompletedQuestId !== undefined ? { raidRequiredCompletedQuestId } : {}),
    ...(requiresCastleVisited !== undefined ? { requiresCastleVisited } : {}),
    ...(mergedZones !== undefined ? { zones: mergedZones } : {}),
  };
}

function preserveBuiltInNpcSystemFields(
  override: NpcDefinition,
  builtIn?: NpcDefinition
): NpcDefinition {
  if (!builtIn) return override;
  const recruitUnlockQuestId = override.recruitUnlockQuestId ?? builtIn.recruitUnlockQuestId;
  return {
    ...override,
    ...(recruitUnlockQuestId !== undefined ? { recruitUnlockQuestId } : {}),
  };
}

function preserveBuiltInEnemySystemFields(
  override: EnemyDefinition,
  builtIn?: EnemyDefinition
): EnemyDefinition {
  if (!builtIn) return override;
  const skirmishSkillCount = override.skirmishSkillCount ?? builtIn.skirmishSkillCount;
  return {
    ...override,
    ...(skirmishSkillCount !== undefined ? { skirmishSkillCount } : {}),
  };
}

function preserveBuiltInConsumableSystemFields(
  override: RpgConsumableTemplate,
  builtIn?: RpgConsumableTemplate
): RpgConsumableTemplate {
  if (!builtIn) return override;
  const cleansesDebuffs = override.cleansesDebuffs ?? builtIn.cleansesDebuffs;
  const skirmishBuffId = override.skirmishBuffId ?? builtIn.skirmishBuffId;
  const skirmishBuffTurns = override.skirmishBuffTurns ?? builtIn.skirmishBuffTurns;
  return {
    ...override,
    ...(cleansesDebuffs !== undefined ? { cleansesDebuffs } : {}),
    ...(skirmishBuffId !== undefined ? { skirmishBuffId } : {}),
    ...(skirmishBuffTurns !== undefined ? { skirmishBuffTurns } : {}),
  };
}

function preserveBuiltInQuestSystemFields(
  override: QuestDefinition,
  builtIn?: QuestDefinition
): QuestDefinition {
  if (!builtIn) return override;

  const mergedStages: Record<string, QuestStage> = {};
  if (override.stages && typeof override.stages === 'object') {
    for (const [stageKey, stage] of Object.entries(override.stages)) {
      if (
        stageKey === '__proto__' ||
        stageKey === 'constructor' ||
        stageKey === 'prototype' ||
        !stage ||
        typeof stage !== 'object'
      ) {
        continue;
      }
      const builtInStage = builtIn.stages[stage.id] ?? builtIn.stages[stageKey];
      if (!builtInStage) {
        mergedStages[stageKey] = stage;
        continue;
      }

      const builtInChoicesById = new Map<string, QuestChoice>(
        builtInStage.choices.map((c) => [c.id, c])
      );
      const mergedChoices = Array.isArray(stage.choices)
        ? stage.choices.map((choice) => {
            const builtInChoice = builtInChoicesById.get(choice.id);
            if (!builtInChoice) return choice;
            const triggersSkirmishOnSuccess =
              choice.triggersSkirmishOnSuccess ?? builtInChoice.triggersSkirmishOnSuccess;
            const teleportHeroLocationIdOnSuccess =
              choice.teleportHeroLocationIdOnSuccess ??
              builtInChoice.teleportHeroLocationIdOnSuccess;
            return {
              ...choice,
              ...(triggersSkirmishOnSuccess !== undefined ? { triggersSkirmishOnSuccess } : {}),
              ...(teleportHeroLocationIdOnSuccess !== undefined
                ? { teleportHeroLocationIdOnSuccess }
                : {}),
            };
          })
        : stage.choices;

      const requiredSkirmishComplete =
        stage.requiredSkirmishComplete ?? builtInStage.requiredSkirmishComplete;
      const requiredFatigueZero = stage.requiredFatigueZero ?? builtInStage.requiredFatigueZero;

      mergedStages[stageKey] = {
        ...stage,
        ...(requiredSkirmishComplete !== undefined ? { requiredSkirmishComplete } : {}),
        ...(requiredFatigueZero !== undefined ? { requiredFatigueZero } : {}),
        choices: mergedChoices,
      };
    }
  }

  const skirmishChallenge =
    override.skirmishChallenge ??
    (builtIn.skirmishChallenge ? structuredClone(builtIn.skirmishChallenge) : undefined);
  const prerequisiteQuestIds =
    override.prerequisiteQuestIds ??
    (builtIn.prerequisiteQuestIds ? [...builtIn.prerequisiteQuestIds] : undefined);
  const autoRecruitNpcIdsOnComplete =
    override.autoRecruitNpcIdsOnComplete ??
    (builtIn.autoRecruitNpcIdsOnComplete ? [...builtIn.autoRecruitNpcIdsOnComplete] : undefined);
  const autoAcceptNextQuestId = override.autoAcceptNextQuestId ?? builtIn.autoAcceptNextQuestId;
  const postCompleteHeroReset =
    override.postCompleteHeroReset ??
    (builtIn.postCompleteHeroReset ? { ...builtIn.postCompleteHeroReset } : undefined);

  return {
    ...override,
    ...(skirmishChallenge !== undefined ? { skirmishChallenge } : {}),
    ...(prerequisiteQuestIds !== undefined ? { prerequisiteQuestIds } : {}),
    ...(autoRecruitNpcIdsOnComplete !== undefined ? { autoRecruitNpcIdsOnComplete } : {}),
    ...(autoAcceptNextQuestId !== undefined ? { autoAcceptNextQuestId } : {}),
    ...(postCompleteHeroReset !== undefined ? { postCompleteHeroReset } : {}),
    stages: mergedStages,
  };
}

export function assertValidEntityType(raw: unknown): IdleRpgEntityType {
  if (typeof raw !== 'string' || !VALID_ENTITY_TYPES.has(raw as IdleRpgEntityType)) {
    throw new AppError(400, 'Неизвестный тип сущности Элдории.');
  }
  return raw as IdleRpgEntityType;
}

function assertEntityId(raw: unknown, fieldName = 'id'): string {
  if (typeof raw !== 'string') {
    throw new AppError(400, `Поле "${fieldName}" должно быть строкой.`);
  }
  const clean = raw.trim().toLowerCase();
  if (!ENTITY_ID_REGEX.test(clean)) {
    throw new AppError(
      400,
      `Идентификатор "${fieldName}" должен состоять из латинских строчных букв, цифр, "_" или "-" (от 2 до 64 символов).`
    );
  }
  return clean;
}

function assertRequiredString(raw: unknown, fieldLabel: string, maxLen = 200): string {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new AppError(400, `Поле «${fieldLabel}» обязательно для заполнения.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    throw new AppError(
      400,
      `Поле «${fieldLabel}» слишком длинное (максимум ${maxLen} символов).`
    );
  }
  return trimmed;
}

function normalizeOptionalString(raw: unknown, maxLen = 200): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function assertBoundedInt(
  raw: unknown,
  fieldLabel: string,
  min: number,
  max: number,
  fallback?: number
): number {
  if (raw === undefined || raw === null || raw === '') {
    if (fallback !== undefined) return fallback;
    throw new AppError(400, `Поле «${fieldLabel}» должно быть числом.`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new AppError(400, `Поле «${fieldLabel}» должно быть числом.`);
  }
  const rounded = Math.round(num);
  if (rounded < min || rounded > max) {
    throw new AppError(
      400,
      `Поле «${fieldLabel}» должно быть в диапазоне от ${min} до ${max}.`
    );
  }
  return rounded;
}

function assertBoundedFloat(
  raw: unknown,
  fieldLabel: string,
  min: number,
  max: number,
  fallback?: number
): number {
  if (raw === undefined || raw === null || raw === '') {
    if (fallback !== undefined) return fallback;
    throw new AppError(400, `Поле «${fieldLabel}» должно быть числом.`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new AppError(400, `Поле «${fieldLabel}» должно быть числом.`);
  }
  if (num < min || num > max) {
    throw new AppError(
      400,
      `Поле «${fieldLabel}» должно быть в диапазоне от ${min} до ${max}.`
    );
  }
  return Math.round(num * 100) / 100;
}

function normalizeStringIdArray(raw: unknown, maxItems = 64): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string') {
      const clean = item.trim().toLowerCase();
      if (clean && ENTITY_ID_REGEX.test(clean)) {
        unique.add(clean);
      }
    }
    if (unique.size >= maxItems) break;
  }
  return Array.from(unique);
}

function assertSafeAssetUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  if (trimmed.length > 500) {
    throw new AppError(400, 'Ссылка на фон слишком длинная.');
  }
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/')) {
    if (trimmed.includes('..')) {
      throw new AppError(400, 'Недопустимый путь к изображению.');
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fall through to error
  }
  throw new AppError(
    400,
    'Фоновое изображение должно быть локальным путём /assets/... или ссылкой https://...'
  );
}

function assertSafeAudioUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const trimmed = raw.trim();
  if (trimmed.length > 500) {
    throw new AppError(400, 'Ссылка на аудиофайл слишком длинная.');
  }
  if (trimmed.includes('..')) {
    throw new AppError(400, 'Недопустимый путь к аудиофайлу.');
  }
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/api/v1/idle-rpg/audio/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fall through
  }
  throw new AppError(
    400,
    'Аудиодорожка должна быть локальным путём /assets/..., /api/v1/idle-rpg/audio/... или ссылкой https://...'
  );
}

function parseStatsBlock(raw: unknown): Partial<RpgStatsBlock> {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const keys: Array<keyof RpgStatsBlock> = [
    'damage',
    'defense',
    'maxHp',
    'maxFatigue',
    'critChance',
    'strength',
    'agility',
    'intellect',
    'charisma',
  ];
  const out: Partial<RpgStatsBlock> = {};
  for (const k of keys) {
    if (src[k] !== undefined && src[k] !== null && src[k] !== '') {
      const val = Math.round(Number(src[k]));
      if (Number.isFinite(val) && val !== 0) {
        out[k] = Math.max(-500, Math.min(5000, val));
      }
    }
  }
  return out;
}

function sanitizeDialogueLines(raw: unknown, maxLines = 40): QuestDialogueLine[] {
  if (!Array.isArray(raw)) return [];
  const result: QuestDialogueLine[] = [];
  for (const item of raw.slice(0, maxLines)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const speaker = typeof obj.speaker === 'string' ? obj.speaker.trim().slice(0, 80) : '';
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 1200) : '';
    if (!speaker || !text) continue;
    const roleRaw = typeof obj.speakerRole === 'string' ? obj.speakerRole : 'npc';
    const speakerRole = VALID_SPEAKER_ROLES.has(roleRaw)
      ? (roleRaw as QuestDialogueLine['speakerRole'])
      : 'npc';
    const npcId =
      typeof obj.npcId === 'string' && obj.npcId.trim()
        ? assertEntityId(obj.npcId, 'dialogue.npcId')
        : undefined;
    const audioUrl = assertSafeAudioUrl(obj.audioUrl);
    result.push({
      speaker,
      speakerRole,
      ...(npcId ? { npcId } : {}),
      text,
      ...(audioUrl ? { audioUrl } : {}),
    });
  }
  return result;
}

function sanitizeQuestNpcMoves(raw: unknown, maxMoves = 16): QuestNpcMoveAction[] {
  if (!Array.isArray(raw)) return [];
  const result: QuestNpcMoveAction[] = [];
  const seenNpcIds = new Set<string>();
  for (const item of raw.slice(0, maxMoves)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.npcId !== 'string' || !obj.npcId.trim()) continue;
    const npcId = assertEntityId(obj.npcId, 'npcMove.npcId');
    if (seenNpcIds.has(npcId)) continue;
    seenNpcIds.add(npcId);
    let locationId: string | null = null;
    if (typeof obj.locationId === 'string' && obj.locationId.trim()) {
      locationId = assertEntityId(obj.locationId, 'npcMove.locationId');
    }
    let zoneId: string | null | undefined = undefined;
    if (locationId !== null) {
      if (obj.zoneId === null) {
        zoneId = null;
      } else if (typeof obj.zoneId === 'string' && obj.zoneId.trim()) {
        zoneId = assertEntityId(obj.zoneId, 'npcMove.zoneId');
      }
    }
    const greeting = normalizeOptionalString(obj.greeting, 600);
    const setAsHome = locationId !== null && Boolean(obj.setAsHome);
    result.push({
      npcId,
      locationId,
      ...(zoneId !== undefined ? { zoneId } : {}),
      ...(greeting ? { greeting } : {}),
      ...(setAsHome ? { setAsHome: true } : {}),
    });
  }
  return result;
}

function validateLocationPayload(raw: unknown): LocationDefinition {
  if (!raw || typeof raw !== 'object') {
    throw new AppError(400, 'Некорректные данные локации.');
  }
  const src = raw as Record<string, unknown>;
  const id = assertEntityId(src.id, 'id');
  const name = assertRequiredString(src.name, 'Название локации', 80);
  const subtitle = assertRequiredString(src.subtitle ?? name, 'Подзаголовок', 120);
  const description = assertRequiredString(src.description, 'Описание', 800);
  const type: RpgLocationType = src.type === 'peaceful' ? 'peaceful' : 'hostile';
  const kindRaw = src.locationKind;
  const locationKind: RpgLocationKind =
    kindRaw === 'town' || kindRaw === 'wilds' || kindRaw === 'dungeon'
      ? kindRaw
      : type === 'peaceful'
        ? 'town'
        : 'wilds';

  const mapPosRaw = (src.mapPosition && typeof src.mapPosition === 'object'
    ? src.mapPosition
    : {}) as Record<string, unknown>;
  const mapPosition = {
    x: assertBoundedFloat(mapPosRaw.x, 'Координата X на карте', 4, 96, 50),
    y: assertBoundedFloat(mapPosRaw.y, 'Координата Y на карте', 8, 92, 50),
  };

  const minLevel = assertBoundedInt(src.minLevel, 'Мин. уровень', 1, 99, 1);
  const recommendedLevel = assertBoundedInt(
    src.recommendedLevel,
    'Рекомендуемый уровень',
    minLevel,
    99,
    minLevel
  );

  const backdropUrl = assertSafeAssetUrl(
    src.backdropUrl,
    type === 'peaceful'
      ? '/src/assets/images/oakshield_citadel_tall_1797585581328.webp'
      : '/src/assets/images/whispering_grove_tall_1797585584585.webp'
  );
  const accentHex =
    typeof src.accentHex === 'string' && HEX_COLOR_REGEX.test(src.accentHex.trim())
      ? src.accentHex.trim()
      : type === 'peaceful'
        ? '#4ADE80'
        : '#FBBF24';

  const connectedLocationIds = normalizeStringIdArray(src.connectedLocationIds, 32).filter(
    (cid) => cid !== id
  );
  const enemyIds = normalizeStringIdArray(src.enemyIds, 32);
  const npcIds = normalizeStringIdArray(src.npcIds, 32);

  const peacefulGoldPerTick =
    type === 'peaceful'
      ? assertBoundedInt(src.peacefulGoldPerTick, 'Золото за тик', 0, 500, 4)
      : undefined;
  const peacefulHealPerTick =
    type === 'peaceful'
      ? assertBoundedInt(src.peacefulHealPerTick, 'Лечение за тик', 0, 500, 14)
      : undefined;

  let zones: LocationZoneDefinition[] | undefined;
  if (Array.isArray(src.zones) && src.zones.length > 0) {
    if (src.zones.length > 32) {
      throw new AppError(400, 'Слишком много зон в локации (максимум 32).');
    }
    zones = [];
    for (const zRaw of src.zones) {
      if (!zRaw || typeof zRaw !== 'object') continue;
      const z = zRaw as Record<string, unknown>;
      const zid = assertEntityId(z.id, 'zone.id');
      const zName = assertRequiredString(z.name, 'Название зоны', 60);
      const zSub = assertRequiredString(z.subtitle ?? zName, 'Подзаголовок зоны', 100);
      const hs = (z.hotspot && typeof z.hotspot === 'object' ? z.hotspot : {}) as Record<
        string,
        unknown
      >;
      const ambientNpcs: LocationAmbientNpc[] = [];
      if (Array.isArray(z.ambientNpcs)) {
        for (const aRaw of z.ambientNpcs.slice(0, 8)) {
          if (!aRaw || typeof aRaw !== 'object') continue;
          const a = aRaw as Record<string, unknown>;
          const aId =
            typeof a.id === 'string' && a.id.trim()
              ? a.id.trim().slice(0, 64)
              : `amb_${ambientNpcs.length + 1}`;
          const aName = typeof a.name === 'string' ? a.name.trim().slice(0, 60) : '';
          const aLine = typeof a.line === 'string' ? a.line.trim().slice(0, 300) : '';
          if (!aName || !aLine) continue;
          ambientNpcs.push({
            id: aId,
            spriteKey:
              typeof a.spriteKey === 'string' && a.spriteKey.trim()
                ? a.spriteKey.trim().slice(0, 40)
                : 'shopkeeper',
            name: aName,
            roleTitle: typeof a.roleTitle === 'string' ? a.roleTitle.trim().slice(0, 60) : 'Житель',
            line: aLine,
            ...(a.quickAction === 'rest' || a.quickAction === 'open_shop'
              ? { quickAction: a.quickAction }
              : {}),
          });
        }
      }
      const zoneBackdropUrl =
        typeof z.backdropUrl === 'string' && z.backdropUrl.trim().length > 0
          ? assertSafeAssetUrl(z.backdropUrl, '')
          : undefined;
      const zoneWalkableBounds: RpgWalkableBounds | undefined =
        z.walkableBounds && typeof z.walkableBounds === 'object'
          ? normalizeWalkableBounds(
              z.walkableBounds as Partial<RpgWalkableBounds>,
              DEFAULT_INTERIOR_WALKABLE_BOUNDS
            )
          : undefined;
      zones.push({
        id: zid,
        name: zName,
        subtitle: zSub,
        focusX: assertBoundedFloat(z.focusX, 'focusX', 0, 100, 50),
        focusY: assertBoundedFloat(z.focusY, 'focusY', 0, 100, 50),
        zoom: assertBoundedFloat(z.zoom, 'zoom', 1, 3, 1.8),
        ...(zoneBackdropUrl ? { backdropUrl: zoneBackdropUrl } : {}),
        ...(zoneWalkableBounds ? { walkableBounds: zoneWalkableBounds } : {}),
        hotspot: {
          left: assertBoundedFloat(hs.left, 'hotspot.left', 0, 95, 20),
          top: assertBoundedFloat(hs.top, 'hotspot.top', 0, 95, 20),
          width: assertBoundedFloat(hs.width, 'hotspot.width', 5, 100, 25),
          height: assertBoundedFloat(hs.height, 'hotspot.height', 5, 100, 25),
        },
        ...(typeof z.entryX === 'number'
          ? { entryX: assertBoundedFloat(z.entryX, 'entryX', 0, 100, 50) }
          : {}),
        ...(typeof z.entryY === 'number'
          ? { entryY: assertBoundedFloat(z.entryY, 'entryY', 0, 100, 50) }
          : {}),
        npcIds: normalizeStringIdArray(z.npcIds, 16),
        ...(Array.isArray(z.enemyIds) && z.enemyIds.length > 0
          ? { enemyIds: normalizeStringIdArray(z.enemyIds, 16) }
          : {}),
        ...(ambientNpcs.length > 0 ? { ambientNpcs } : {}),
      });
    }
    if (zones.length === 0) zones = undefined;
  }

  const walkableBounds: RpgWalkableBounds | undefined =
    src.walkableBounds && typeof src.walkableBounds === 'object'
      ? normalizeWalkableBounds(
          src.walkableBounds as Partial<RpgWalkableBounds>,
          DEFAULT_PANORAMA_WALKABLE_BOUNDS
        )
      : undefined;

  const rawScrollable = src.scrollableWorld;
  const scrollableWorld =
    rawScrollable &&
    typeof rawScrollable === 'object' &&
    typeof (rawScrollable as Record<string, unknown>).widthScale === 'number' &&
    typeof (rawScrollable as Record<string, unknown>).heightScale === 'number'
      ? {
          widthScale: Math.max(1, Math.min(4, (rawScrollable as Record<string, number>).widthScale)),
          heightScale: Math.max(1, Math.min(4, (rawScrollable as Record<string, number>).heightScale)),
          ...(typeof (rawScrollable as Record<string, unknown>).spawnX === 'number'
            ? { spawnX: Math.max(2, Math.min(98, (rawScrollable as Record<string, number>).spawnX)) }
            : {}),
          ...(typeof (rawScrollable as Record<string, unknown>).spawnY === 'number'
            ? { spawnY: Math.max(2, Math.min(98, (rawScrollable as Record<string, number>).spawnY)) }
            : {}),
          ...(typeof (rawScrollable as Record<string, unknown>).leftExitY === 'number'
            ? { leftExitY: Math.max(5, Math.min(95, (rawScrollable as Record<string, number>).leftExitY)) }
            : {}),
          ...(Array.isArray((rawScrollable as Record<string, unknown>).landmarks)
            ? {
                landmarks: ((rawScrollable as Record<string, unknown>).landmarks as unknown[])
                  .filter(
                    (lm): lm is Record<string, unknown> =>
                      Boolean(lm) &&
                      typeof lm === 'object' &&
                      typeof (lm as Record<string, unknown>).id === 'string' &&
                      typeof (lm as Record<string, unknown>).name === 'string' &&
                      typeof (lm as Record<string, unknown>).x === 'number' &&
                      typeof (lm as Record<string, unknown>).y === 'number'
                  )
                  .slice(0, 20)
                  .map((lm) => ({
                    id: String(lm.id).slice(0, 48),
                    name: String(lm.name).slice(0, 80),
                    x: Math.max(0, Math.min(100, Number(lm.x))),
                    y: Math.max(0, Math.min(100, Number(lm.y))),
                  })),
              }
            : {}),
          ...(Array.isArray((rawScrollable as Record<string, unknown>).obstacles)
            ? {
                obstacles: ((rawScrollable as Record<string, unknown>).obstacles as unknown[])
                  .filter(
                    (ob): ob is Record<string, unknown> =>
                      Boolean(ob) &&
                      typeof ob === 'object' &&
                      typeof (ob as Record<string, unknown>).minX === 'number' &&
                      typeof (ob as Record<string, unknown>).maxX === 'number' &&
                      typeof (ob as Record<string, unknown>).minY === 'number' &&
                      typeof (ob as Record<string, unknown>).maxY === 'number'
                  )
                  .slice(0, 64)
                  .map((ob) => ({
                    minX: Math.max(0, Math.min(100, Number(ob.minX))),
                    maxX: Math.max(0, Math.min(100, Number(ob.maxX))),
                    minY: Math.max(0, Math.min(100, Number(ob.minY))),
                    maxY: Math.max(0, Math.min(100, Number(ob.maxY))),
                  })),
              }
            : {}),
        }
      : undefined;

  return preserveBuiltInLocationSystemFields(
    {
      id,
      name,
      subtitle,
      description,
      type,
      locationKind,
      mapPosition,
      connectedLocationIds,
      recommendedLevel,
      minLevel,
      backdropUrl,
      ...(walkableBounds ? { walkableBounds } : {}),
      ...(scrollableWorld ? { scrollableWorld } : {}),
      accentHex,
      enemyIds,
      npcIds,
      ...(zones ? { zones } : {}),
      ...(peacefulGoldPerTick !== undefined ? { peacefulGoldPerTick } : {}),
      ...(peacefulHealPerTick !== undefined ? { peacefulHealPerTick } : {}),
    },
    BUILTIN_LOCATION_MAP.get(id)
  );
}

function validateNpcPayload(raw: unknown): NpcDefinition {
  if (!raw || typeof raw !== 'object') {
    throw new AppError(400, 'Некорректные данные персонажа.');
  }
  const src = raw as Record<string, unknown>;
  const id = assertEntityId(src.id, 'id');
  const name = assertRequiredString(src.name, 'Имя NPC', 80);
  const roleTitle = assertRequiredString(src.roleTitle, 'Титул / роль', 100);
  const description =
    typeof src.description === 'string' && src.description.trim()
      ? src.description.trim().slice(0, 600)
      : undefined;
  const locationId =
    typeof src.locationId === 'string' && src.locationId.trim()
      ? assertEntityId(src.locationId, 'locationId')
      : '';
  const zoneId =
    typeof src.zoneId === 'string' && src.zoneId.trim()
      ? assertEntityId(src.zoneId, 'zoneId')
      : undefined;
  const homeLocationId =
    typeof src.homeLocationId === 'string' && src.homeLocationId.trim()
      ? assertEntityId(src.homeLocationId, 'homeLocationId')
      : undefined;
  const homeZoneId =
    typeof src.homeZoneId === 'string' && src.homeZoneId.trim()
      ? assertEntityId(src.homeZoneId, 'homeZoneId')
      : undefined;
  const canRoam = typeof src.canRoam === 'boolean' ? src.canRoam : undefined;
  const spriteKey = assertRequiredString(src.spriteKey ?? 'npc_roland', 'Спрайт', 60);
  const greeting = assertRequiredString(src.greeting, 'Приветствие', 600);
  const greetingAudioUrl = assertSafeAudioUrl(src.greetingAudioUrl);
  const gender = src.gender === 'female' ? 'female' : 'male';
  const equippedIds = normalizeStringIdArray(src.equippedIds, 12);
  const shopItemIds = normalizeStringIdArray(src.shopItemIds, 48);
  const shopConsumableIds = normalizeStringIdArray(src.shopConsumableIds, 24);
  const canRest = Boolean(src.canRest);
  const recruitable = Boolean(src.recruitable);
  let voiceProfile: NpcDefinition['voiceProfile'];
  if (src.voiceProfile && typeof src.voiceProfile === 'object') {
    const vp = src.voiceProfile as Record<string, unknown>;
    const vpModel = typeof vp.model === 'string' ? vp.model.trim().slice(0, 80) : '';
    const vpVoice = typeof vp.voice === 'string' ? vp.voice.trim().slice(0, 40) : '';
    const vpLang = typeof vp.language === 'string' ? vp.language.trim().slice(0, 20) : 'ru-RU';
    const vpStyle = typeof vp.style === 'string' ? vp.style.trim().slice(0, 240) : '';
    if (vpModel && vpVoice) {
      voiceProfile = {
        model: vpModel,
        voice: vpVoice,
        language: vpLang || 'ru-RU',
        style: vpStyle,
      };
    }
  }

  return preserveBuiltInNpcSystemFields(
    {
      id,
      name,
      roleTitle,
      ...(description ? { description } : {}),
      gender,
      locationId,
      ...(zoneId ? { zoneId } : {}),
      ...(homeLocationId ? { homeLocationId } : {}),
      ...(homeZoneId ? { homeZoneId } : {}),
      ...(canRoam === false ? { canRoam: false } : {}),
      spriteKey,
      greeting,
      ...(greetingAudioUrl ? { greetingAudioUrl } : {}),
      ...(voiceProfile ? { voiceProfile } : {}),
      equippedIds,
      ...(shopItemIds.length > 0 ? { shopItemIds } : {}),
      ...(shopConsumableIds.length > 0 ? { shopConsumableIds } : {}),
      ...(canRest ? { canRest: true } : {}),
      recruitable,
    },
    BUILTIN_NPC_MAP.get(id)
  );
}

function validateEnemyPayload(raw: unknown): EnemyDefinition {
  if (!raw || typeof raw !== 'object') {
    throw new AppError(400, 'Некорректные данные врага.');
  }
  const src = raw as Record<string, unknown>;
  const id = assertEntityId(src.id, 'id');
  const name = assertRequiredString(src.name, 'Имя врага', 80);
  const level = assertBoundedInt(src.level, 'Уровень', 1, 100, 1);
  const spriteKey = assertRequiredString(src.spriteKey ?? 'goblin', 'Спрайт врага', 60);
  const isBoss = Boolean(src.isBoss);
  const rawSkillCount = Number(src.skirmishSkillCount);
  const skirmishSkillCount =
    rawSkillCount === 2 || rawSkillCount === 3 || rawSkillCount === 4
      ? (rawSkillCount as 2 | 3 | 4)
      : undefined;
  const maxHp = assertBoundedInt(src.maxHp, 'Макс. HP', 10, 50000, 60);
  const damage = assertBoundedInt(src.damage, 'Урон', 1, 5000, 8);
  const defense = assertBoundedInt(src.defense, 'Защита', 0, 2000, 2);
  const xpReward = assertBoundedInt(src.xpReward, 'Награда XP', 1, 50000, 25);
  const goldMin = assertBoundedInt(src.goldMin, 'Мин. золото', 0, 100000, 5);
  const goldMax = assertBoundedInt(
    src.goldMax,
    'Макс. золото',
    goldMin,
    100000,
    Math.max(goldMin, 12)
  );
  const dropChance = assertBoundedFloat(src.dropChance, 'Шанс дропа', 0, 1, 0.25);
  const lootPoolIds = normalizeStringIdArray(src.lootPoolIds, 48);

  return preserveBuiltInEnemySystemFields(
    {
      id,
      name,
      level,
      spriteKey,
      ...(isBoss ? { isBoss: true } : {}),
      ...(skirmishSkillCount ? { skirmishSkillCount } : {}),
      maxHp,
      damage,
      defense,
      xpReward,
      goldMin,
      goldMax,
      dropChance,
      lootPoolIds,
    },
    BUILTIN_ENEMY_MAP.get(id)
  );
}

function validateEquipmentPayload(raw: unknown): EquipmentTemplate {
  if (!raw || typeof raw !== 'object') {
    throw new AppError(400, 'Некорректные данные предмета.');
  }
  const src = raw as Record<string, unknown>;
  const id = assertEntityId(src.id, 'id');
  const name = assertRequiredString(src.name, 'Название предмета', 80);
  const slotRaw = typeof src.slot === 'string' ? src.slot : '';
  if (!VALID_SLOTS.has(slotRaw as EquipmentSlot)) {
    throw new AppError(400, 'Некорректный слот снаряжения.');
  }
  const slot = slotRaw as EquipmentSlot;

  const rarityRaw = typeof src.rarity === 'string' ? src.rarity : '';
  if (!VALID_RARITIES.has(rarityRaw as RpgRarity)) {
    throw new AppError(400, 'Некорректная редкость предмета.');
  }
  const rarity = rarityRaw as RpgRarity;

  const levelReq = assertBoundedInt(src.levelReq, 'Требуемый уровень', 1, 100, 1);
  const iconKey = assertRequiredString(src.iconKey ?? 'sword', 'Иконка', 60);
  const description = assertRequiredString(src.description, 'Описание предмета', 400);
  const stats = parseStatsBlock(src.stats);
  const classTags: EquipmentClassTag[] = Array.isArray(src.classTags)
    ? Array.from(
        new Set(
          src.classTags.filter(
            (t): t is EquipmentClassTag =>
              typeof t === 'string' && VALID_CLASS_TAGS.has(t as EquipmentClassTag)
          )
        )
      )
    : [];
  const sellGold = assertBoundedInt(src.sellGold, 'Цена продажи', 0, 500000, 10);
  const buyGold =
    src.buyGold !== undefined &&
    src.buyGold !== null &&
    src.buyGold !== '' &&
    Number(src.buyGold) > 0
      ? assertBoundedInt(src.buyGold, 'Цена покупки', 1, 1000000)
      : undefined;
  const dropLocations = normalizeStringIdArray(src.dropLocations, 32);

  return {
    id,
    name,
    slot,
    rarity,
    levelReq,
    iconKey,
    description,
    stats,
    classTags,
    sellGold,
    ...(buyGold !== undefined ? { buyGold } : {}),
    ...(dropLocations.length > 0 ? { dropLocations } : {}),
  };
}

function validateConsumablePayload(raw: unknown): RpgConsumableTemplate {
  if (!raw || typeof raw !== 'object') {
    throw new AppError(400, 'Некорректные данные расходника.');
  }
  const src = raw as Record<string, unknown>;
  const id = assertEntityId(src.id, 'id');
  const name = assertRequiredString(src.name, 'Название расходника', 80);
  const rarityRaw = typeof src.rarity === 'string' ? src.rarity : 'common';
  const rarity: RpgRarity = VALID_RARITIES.has(rarityRaw as RpgRarity)
    ? (rarityRaw as RpgRarity)
    : 'common';
  const levelReq = assertBoundedInt(src.levelReq, 'Требуемый уровень', 1, 100, 1);
  const iconKey = assertRequiredString(src.iconKey ?? 'food_bread', 'Иконка', 60);
  const description = assertRequiredString(src.description, 'Описание', 400);
  const restoreFatigue = assertBoundedInt(src.restoreFatigue, 'Восстановление усталости', 0, 500, 0);
  const restoreHp =
    src.restoreHp !== undefined && src.restoreHp !== null && Number(src.restoreHp) > 0
      ? assertBoundedInt(src.restoreHp, 'Восстановление HP', 0, 5000, 0)
      : undefined;
  const sellGold = assertBoundedInt(src.sellGold, 'Цена продажи', 0, 100000, 4);
  const buyGold = assertBoundedInt(src.buyGold, 'Цена покупки', 1, 500000, 12);

  const buffName = normalizeOptionalString(src.buffName, 60);
  const buffMaxFatigue =
    buffName && src.buffMaxFatigue !== undefined && src.buffMaxFatigue !== null && Number(src.buffMaxFatigue) > 0
      ? assertBoundedInt(src.buffMaxFatigue, 'Бонус макс. усталости', 1, 200)
      : undefined;
  const buffDurationMinutes =
    buffName && buffMaxFatigue
      ? assertBoundedInt(src.buffDurationMinutes, 'Длительность баффа (мин)', 1, 1440, 30)
      : undefined;

  return preserveBuiltInConsumableSystemFields(
    {
      id,
      name,
      rarity,
      levelReq,
      iconKey,
      description,
      restoreFatigue,
      ...(restoreHp !== undefined ? { restoreHp } : {}),
      ...(buffName && buffMaxFatigue && buffDurationMinutes
        ? { buffName, buffMaxFatigue, buffDurationMinutes }
        : {}),
      sellGold,
      buyGold,
    },
    BUILTIN_CONSUMABLE_MAP.get(id)
  );
}

function validateQuestPayload(raw: unknown): QuestDefinition {
  if (!raw || typeof raw !== 'object') {
    throw new AppError(400, 'Некорректные данные квеста.');
  }
  const src = raw as Record<string, unknown>;
  const id = assertEntityId(src.id, 'id');
  const title = assertRequiredString(src.title, 'Название квеста', 120);
  const summary = assertRequiredString(src.summary, 'Краткое описание', 600);
  const npcId = assertEntityId(src.npcId, 'npcId');
  const locationId = assertEntityId(src.locationId, 'locationId');
  const minLevel = assertBoundedInt(src.minLevel, 'Мин. уровень', 1, 99, 1);
  const repeatableDaily = Boolean(src.repeatableDaily);

  const prerequisiteQuestId =
    typeof src.prerequisiteQuestId === 'string' && src.prerequisiteQuestId.trim()
      ? assertEntityId(src.prerequisiteQuestId, 'prerequisiteQuestId')
      : undefined;
  if (prerequisiteQuestId === id) {
    throw new AppError(400, 'Квест не может требовать сам себя в качестве условия.');
  }

  const storylineId = src.storylineId === 'twelve_seals' ? 'twelve_seals' : undefined;
  const storylineStep =
    storylineId &&
    src.storylineStep !== undefined &&
    src.storylineStep !== null &&
    src.storylineStep !== ''
      ? assertBoundedInt(src.storylineStep, 'Номер главы', 1, 99)
      : undefined;

  const grantsTalismanId =
    typeof src.grantsTalismanId === 'string' &&
    VALID_TALISMAN_IDS.has(src.grantsTalismanId as RpgTalismanId)
      ? (src.grantsTalismanId as RpgTalismanId)
      : undefined;
  const submitsTalismanId =
    typeof src.submitsTalismanId === 'string' &&
    VALID_TALISMAN_IDS.has(src.submitsTalismanId as RpgTalismanId)
      ? (src.submitsTalismanId as RpgTalismanId)
      : undefined;
  const equipsAllTalismansOnAccept = Boolean(src.equipsAllTalismansOnAccept);
  const sealsAllTalismansOnComplete = Boolean(src.sealsAllTalismansOnComplete);

  const introDialogue = sanitizeDialogueLines(src.introDialogue, 24);
  const npcMovesOnAccept = sanitizeQuestNpcMoves(src.npcMovesOnAccept, 16);
  const npcMovesOnComplete = sanitizeQuestNpcMoves(src.npcMovesOnComplete, 16);

  const requiredVisitLocationId =
    typeof src.requiredVisitLocationId === 'string' && src.requiredVisitLocationId.trim()
      ? assertEntityId(src.requiredVisitLocationId, 'requiredVisitLocationId')
      : undefined;
  const requiredTalkNpcId =
    typeof src.requiredTalkNpcId === 'string' && src.requiredTalkNpcId.trim()
      ? assertEntityId(src.requiredTalkNpcId, 'requiredTalkNpcId')
      : undefined;
  const requiredKills = assertBoundedInt(src.requiredKills, 'Требуемые победы', 0, 200, 0);
  const requiredBattleLocationId =
    requiredKills > 0 &&
    typeof src.requiredBattleLocationId === 'string' &&
    src.requiredBattleLocationId.trim()
      ? assertEntityId(src.requiredBattleLocationId, 'requiredBattleLocationId')
      : undefined;
  const requiredEnemyId =
    requiredKills > 0 && typeof src.requiredEnemyId === 'string' && src.requiredEnemyId.trim()
      ? assertEntityId(src.requiredEnemyId, 'requiredEnemyId')
      : undefined;

  if (requiredKills > 0 && !requiredBattleLocationId && !requiredEnemyId) {
    throw new AppError(
      400,
      'Если задано количество побед, укажите локацию боя или конкретного врага.'
    );
  }

  if (!src.stages || typeof src.stages !== 'object' || Array.isArray(src.stages)) {
    throw new AppError(400, 'Квест должен содержать хотя бы одну стадию.');
  }
  const rawStagesEntries = Object.entries(src.stages as Record<string, unknown>);
  if (rawStagesEntries.length === 0 || rawStagesEntries.length > 20) {
    throw new AppError(400, 'Квест должен содержать от 1 до 20 стадий.');
  }

  const parsedStages: Record<string, QuestStage> = {};
  const stageIds = new Set<string>();
  for (const [key, stRaw] of rawStagesEntries) {
    if (!stRaw || typeof stRaw !== 'object') {
      throw new AppError(400, `Некорректная стадия "${key}".`);
    }
    const st = stRaw as Record<string, unknown>;
    const stageId = assertEntityId(st.id ?? key, 'stage.id');
    stageIds.add(stageId);
  }

  for (const [key, stRaw] of rawStagesEntries) {
    const st = stRaw as Record<string, unknown>;
    const stageId = assertEntityId(st.id ?? key, 'stage.id');
    const stageTitle = assertRequiredString(st.title, `Название стадии (${stageId})`, 120);
    const stageNarrative = assertRequiredString(st.narrative, `Описание стадии (${stageId})`, 1500);
    const stageReqLoc =
      typeof st.requiredLocationId === 'string' && st.requiredLocationId.trim()
        ? assertEntityId(st.requiredLocationId, 'stage.requiredLocationId')
        : undefined;
    const stageReqNpc =
      typeof st.requiredNpcId === 'string' && st.requiredNpcId.trim()
        ? assertEntityId(st.requiredNpcId, 'stage.requiredNpcId')
        : undefined;
    const participantNpcIds = normalizeStringIdArray(st.participantNpcIds, 16);
    const npcMovesOnEnter = sanitizeQuestNpcMoves(st.npcMovesOnEnter, 16);
    const stageDialogue = sanitizeDialogueLines(st.dialogue, 30);

    if (!Array.isArray(st.choices) || st.choices.length === 0 || st.choices.length > 8) {
      throw new AppError(
        400,
        `Стадия «${stageTitle}» должна содержать от 1 до 8 вариантов выбора.`
      );
    }

    const choices: QuestChoice[] = [];
    const seenChoiceIds = new Set<string>();
    for (let idx = 0; idx < st.choices.length; idx += 1) {
      const chRaw = st.choices[idx];
      if (!chRaw || typeof chRaw !== 'object') {
        throw new AppError(400, 'Некорректный вариант выбора.');
      }
      const ch = chRaw as Record<string, unknown>;
      const choiceId = assertEntityId(ch.id ?? `choice_${idx + 1}`, 'choice.id');
      if (seenChoiceIds.has(choiceId)) {
        throw new AppError(
          400,
          `В стадии «${stageTitle}» повторяется ID выбора "${choiceId}".`
        );
      }
      seenChoiceIds.add(choiceId);

      const label = assertRequiredString(ch.label, 'Текст кнопки выбора', 120);
      const description = assertRequiredString(ch.description ?? label, 'Описание выбора', 400);
      const successNarrative = assertRequiredString(
        ch.successNarrative,
        `Текст исхода («${label}»)`,
        1500
      );

      let successNextStageId: string | null = null;
      if (typeof ch.successNextStageId === 'string' && ch.successNextStageId.trim()) {
        const nextId = assertEntityId(ch.successNextStageId, 'successNextStageId');
        if (!stageIds.has(nextId)) {
          throw new AppError(
            400,
            `Выбор «${label}» ссылается на несуществующую стадию "${nextId}".`
          );
        }
        successNextStageId = nextId;
      }

      const successRewardMultiplier =
        ch.successRewardMultiplier !== undefined &&
        ch.successRewardMultiplier !== null &&
        ch.successRewardMultiplier !== ''
          ? assertBoundedFloat(ch.successRewardMultiplier, 'Множитель награды (успех)', 0.1, 5, 1)
          : undefined;

      let check: QuestChoice['check'];
      if (ch.check && typeof ch.check === 'object') {
        const ck = ch.check as Record<string, unknown>;
        if (typeof ck.stat === 'string' && VALID_CHECK_STATS.has(ck.stat as RpgCheckStatKey)) {
          const favoredClasses = Array.isArray(ck.favoredClasses)
            ? Array.from(
                new Set(
                  ck.favoredClasses.filter(
                    (c): c is RpgClassId =>
                      typeof c === 'string' && VALID_CLASS_IDS.has(c as RpgClassId)
                  )
                )
              )
            : [];
          check = {
            stat: ck.stat as RpgCheckStatKey,
            dc: assertBoundedInt(ck.dc, 'Сложность проверки (DC)', 5, 60, 14),
            ...(favoredClasses.length > 0 ? { favoredClasses } : {}),
          };
        }
      }

      let failureNextStageId: string | null | undefined = undefined;
      if (ch.failureNextStageId === null) {
        failureNextStageId = null;
      } else if (typeof ch.failureNextStageId === 'string' && ch.failureNextStageId.trim()) {
        const failNext = assertEntityId(ch.failureNextStageId, 'failureNextStageId');
        if (!stageIds.has(failNext)) {
          throw new AppError(
            400,
            `Ветка провала выбора «${label}» ссылается на несуществующую стадию "${failNext}".`
          );
        }
        failureNextStageId = failNext;
      }

      const failureNarrative = normalizeOptionalString(ch.failureNarrative, 1500);
      const failureHpDamage =
        ch.failureHpDamage !== undefined &&
        ch.failureHpDamage !== null &&
        Number(ch.failureHpDamage) > 0
          ? assertBoundedInt(ch.failureHpDamage, 'Урон при провале', 0, 5000, 0)
          : undefined;
      const failureRewardMultiplier =
        ch.failureRewardMultiplier !== undefined &&
        ch.failureRewardMultiplier !== null &&
        ch.failureRewardMultiplier !== ''
          ? assertBoundedFloat(
              ch.failureRewardMultiplier,
              'Множитель награды (провал)',
              0.1,
              5,
              0.7
            )
          : undefined;

      const npcMovesOnSuccess = sanitizeQuestNpcMoves(ch.npcMovesOnSuccess, 16);
      const npcMovesOnFailure = sanitizeQuestNpcMoves(ch.npcMovesOnFailure, 16);
      const teleportHeroLocationIdOnSuccess =
        typeof ch.teleportHeroLocationIdOnSuccess === 'string' &&
        ch.teleportHeroLocationIdOnSuccess.trim()
          ? assertEntityId(ch.teleportHeroLocationIdOnSuccess, 'teleportHeroLocationIdOnSuccess')
          : undefined;
      const triggersSkirmishOnSuccess = ch.triggersSkirmishOnSuccess === true ? true : undefined;

      choices.push({
        id: choiceId,
        label,
        description,
        ...(check ? { check } : {}),
        successNextStageId,
        successNarrative,
        ...(successRewardMultiplier !== undefined ? { successRewardMultiplier } : {}),
        ...(npcMovesOnSuccess.length > 0 ? { npcMovesOnSuccess } : {}),
        ...(teleportHeroLocationIdOnSuccess ? { teleportHeroLocationIdOnSuccess } : {}),
        ...(triggersSkirmishOnSuccess ? { triggersSkirmishOnSuccess } : {}),
        ...(failureNextStageId !== undefined ? { failureNextStageId } : {}),
        ...(failureNarrative ? { failureNarrative } : {}),
        ...(failureHpDamage !== undefined ? { failureHpDamage } : {}),
        ...(failureRewardMultiplier !== undefined ? { failureRewardMultiplier } : {}),
        ...(npcMovesOnFailure.length > 0 ? { npcMovesOnFailure } : {}),
      });
    }

    parsedStages[stageId] = {
      id: stageId,
      title: stageTitle,
      narrative: stageNarrative,
      ...(stageReqLoc ? { requiredLocationId: stageReqLoc } : {}),
      ...(stageReqNpc ? { requiredNpcId: stageReqNpc } : {}),
      ...(participantNpcIds.length > 0 ? { participantNpcIds } : {}),
      ...(npcMovesOnEnter.length > 0 ? { npcMovesOnEnter } : {}),
      ...(stageDialogue.length > 0 ? { dialogue: stageDialogue } : {}),
      choices,
    };
  }

  const initialStageId = assertEntityId(
    src.initialStageId ?? Object.keys(parsedStages)[0],
    'initialStageId'
  );
  if (!parsedStages[initialStageId]) {
    throw new AppError(
      400,
      `Начальная стадия "${initialStageId}" не найдена в списке стадий.`
    );
  }

  const rew = (src.rewards && typeof src.rewards === 'object' ? src.rewards : {}) as Record<
    string,
    unknown
  >;
  const rpgItemIds = normalizeStringIdArray(rew.rpgItemIds, 10);
  const siteInventoryItemId =
    typeof rew.siteInventoryItemId === 'string' && rew.siteInventoryItemId.trim()
      ? rew.siteInventoryItemId.trim().slice(0, 80)
      : undefined;

  return preserveBuiltInQuestSystemFields(
    {
      id,
      title,
      summary,
      npcId,
      locationId,
      minLevel,
      ...(repeatableDaily ? { repeatableDaily: true } : {}),
      ...(storylineId ? { storylineId } : {}),
      ...(storylineStep !== undefined ? { storylineStep } : {}),
      ...(prerequisiteQuestId ? { prerequisiteQuestId } : {}),
      ...(grantsTalismanId ? { grantsTalismanId } : {}),
      ...(submitsTalismanId ? { submitsTalismanId } : {}),
      ...(equipsAllTalismansOnAccept ? { equipsAllTalismansOnAccept: true } : {}),
      ...(sealsAllTalismansOnComplete ? { sealsAllTalismansOnComplete: true } : {}),
      ...(introDialogue.length > 0 ? { introDialogue } : {}),
      ...(npcMovesOnAccept.length > 0 ? { npcMovesOnAccept } : {}),
      ...(npcMovesOnComplete.length > 0 ? { npcMovesOnComplete } : {}),
      ...(requiredVisitLocationId ? { requiredVisitLocationId } : {}),
      ...(requiredTalkNpcId ? { requiredTalkNpcId } : {}),
      ...(requiredKills > 0 ? { requiredKills } : {}),
      ...(requiredBattleLocationId ? { requiredBattleLocationId } : {}),
      ...(requiredEnemyId ? { requiredEnemyId } : {}),
      initialStageId,
      stages: parsedStages,
      rewards: {
        xp: assertBoundedInt(rew.xp, 'Награда XP', 0, 100000, 60),
        gold: assertBoundedInt(rew.gold, 'Награда золота', 0, 500000, 30),
        siteCoins: assertBoundedInt(rew.siteCoins, 'Награда Е-баллов', 0, 10000, 0),
        ...(rpgItemIds.length > 0 ? { rpgItemIds } : {}),
        ...(siteInventoryItemId ? { siteInventoryItemId } : {}),
      },
    },
    BUILTIN_QUEST_MAP.get(id)
  );
}

function mergeListWithOverrides<T extends { id: string }>(
  builtInList: readonly T[],
  rows: CustomEntityRow[],
  mergeBuiltInOverride?: (override: T, builtIn: T) => T
): { list: T[]; origins: Record<string, IdleRpgEntityOrigin> } {
  const orderedIds: string[] = [];
  const builtInById = new Map<string, T>();
  const byId = new Map<string, T>();
  const origins: Record<string, IdleRpgEntityOrigin> = {};

  for (const item of builtInList) {
    orderedIds.push(item.id);
    builtInById.set(item.id, item);
    byId.set(item.id, item);
    origins[item.id] = 'builtin';
  }

  for (const row of rows) {
    const builtIn = builtInById.get(row.entity_id);
    const isBuiltIn = builtIn !== undefined;
    if (row.is_deleted === 1) {
      if (!isBuiltIn) {
        byId.delete(row.entity_id);
        delete origins[row.entity_id];
      }
      continue;
    }
    try {
      const parsed = JSON.parse(row.payload_json) as T;
      if (!parsed || typeof parsed !== 'object' || parsed.id !== row.entity_id) continue;
      if (!byId.has(parsed.id)) {
        orderedIds.push(parsed.id);
      }
      const merged =
        builtIn && mergeBuiltInOverride ? mergeBuiltInOverride(parsed, builtIn) : parsed;
      byId.set(parsed.id, merged);
      origins[parsed.id] = isBuiltIn ? 'overridden' : 'custom';
    } catch {
      // Skip corrupted JSON safely
    }
  }

  const list: T[] = [];
  for (const id of orderedIds) {
    const item = byId.get(id);
    if (item) list.push(item);
  }
  return { list, origins };
}

interface CachedWorldRegistryEntry {
  versionKey: string;
  registry: EldoriaWorldRegistry;
}

const worldRegistryCache = new WeakMap<AppDatabase, CachedWorldRegistryEntry>();

export function invalidateEldoriaWorldRegistryCache(db: AppDatabase): void {
  worldRegistryCache.delete(db);
}

function getCustomEntitiesVersionKey(db: AppDatabase): string {
  const meta = db
    .prepare(
      `SELECT COUNT(*) AS cnt,
              COALESCE(MAX(rowid), 0) AS max_rowid,
              COALESCE(MAX(updated_at), '') AS max_updated,
              COALESCE(SUM(LENGTH(payload_json)), 0) AS total_len,
              COALESCE(SUM(is_deleted), 0) AS deleted_sum
       FROM idle_rpg_custom_entities`
    )
    .get() as {
    cnt: number;
    max_rowid: number;
    max_updated: string;
    total_len: number;
    deleted_sum: number;
  };
  return `${meta.cnt}|${meta.max_rowid}|${meta.max_updated}|${meta.total_len}|${meta.deleted_sum}`;
}

export function getEldoriaWorldRegistry(db: AppDatabase): EldoriaWorldRegistry {
  const versionKey = getCustomEntitiesVersionKey(db);
  const cached = worldRegistryCache.get(db);
  if (cached && cached.versionKey === versionKey) {
    return cached.registry;
  }

  const rows = db
    .prepare(
      `SELECT entity_type, entity_id, payload_json, is_deleted
       FROM idle_rpg_custom_entities
       ORDER BY created_at ASC, entity_id ASC`
    )
    .all() as CustomEntityRow[];

  const byType: Record<IdleRpgEntityType, CustomEntityRow[]> = {
    location: [],
    npc: [],
    enemy: [],
    equipment: [],
    consumable: [],
    quest: [],
  };
  for (const row of rows) {
    if (byType[row.entity_type]) {
      byType[row.entity_type].push(row);
    }
  }

  const locMerged = mergeListWithOverrides(
    RPG_LOCATION_LIST,
    byType.location,
    preserveBuiltInLocationSystemFields
  );
  const npcMerged = mergeListWithOverrides(
    RPG_NPC_LIST,
    byType.npc,
    preserveBuiltInNpcSystemFields
  );
  const enemyMerged = mergeListWithOverrides(
    RPG_ENEMY_LIST,
    byType.enemy,
    preserveBuiltInEnemySystemFields
  );
  const equipMerged = mergeListWithOverrides(RPG_EQUIPMENT_LIST, byType.equipment);
  const consMerged = mergeListWithOverrides(
    RPG_CONSUMABLE_LIST,
    byType.consumable,
    preserveBuiltInConsumableSystemFields
  );
  const questMerged = mergeListWithOverrides(
    RPG_QUEST_LIST,
    byType.quest,
    preserveBuiltInQuestSystemFields
  );

  // Auto-sync NPC -> Location & Zone membership so moving an NPC removes them from old locations/zones and places them into the new one
  const locations = locMerged.list.map((loc) => ({
    ...loc,
    npcIds: [...loc.npcIds],
    enemyIds: [...loc.enemyIds],
    connectedLocationIds: [...loc.connectedLocationIds],
    ...(loc.zones
      ? {
          zones: loc.zones.map((z) => ({
            ...z,
            npcIds: [...z.npcIds],
          })),
        }
      : {}),
  }));
  const locationMap: Record<string, LocationDefinition> = {};
  for (const loc of locations) {
    locationMap[loc.id] = loc;
  }

  for (const npc of npcMerged.list) {
    for (const loc of locations) {
      if (loc.id !== npc.locationId) {
        const idx = (loc.npcIds as string[]).indexOf(npc.id);
        if (idx !== -1) (loc.npcIds as string[]).splice(idx, 1);
        if (loc.zones) {
          for (const z of loc.zones) {
            const zIdx = (z.npcIds as string[]).indexOf(npc.id);
            if (zIdx !== -1) (z.npcIds as string[]).splice(zIdx, 1);
          }
        }
      }
    }

    const targetLoc = locationMap[npc.locationId];
    if (targetLoc) {
      if (!targetLoc.npcIds.includes(npc.id)) {
        (targetLoc.npcIds as string[]).push(npc.id);
      }
      if (targetLoc.zones && targetLoc.zones.length > 0) {
        if (npc.zoneId && targetLoc.zones.some((z) => z.id === npc.zoneId)) {
          for (const z of targetLoc.zones) {
            const zList = z.npcIds as string[];
            const existingIdx = zList.indexOf(npc.id);
            if (z.id === npc.zoneId) {
              if (existingIdx === -1) zList.push(npc.id);
            } else if (existingIdx !== -1) {
              zList.splice(existingIdx, 1);
            }
          }
        } else if (
          !targetLoc.scrollableWorld &&
          !targetLoc.isPrivateHome &&
          npc.id !== 'maid_snezhok' &&
          npc.id !== 'maid_ugolyok' &&
          !targetLoc.zones.some((z) => z.npcIds.includes(npc.id))
        ) {
          (targetLoc.zones[0].npcIds as string[]).push(npc.id);
        }
      }
    }
  }

  const npcMap: Record<string, NpcDefinition> = {};
  for (const n of npcMerged.list) npcMap[n.id] = n;

  const enemyMap: Record<string, EnemyDefinition> = {};
  for (const e of enemyMerged.list) enemyMap[e.id] = e;

  const equipmentMap: Record<string, EquipmentTemplate> = {};
  for (const eq of equipMerged.list) equipmentMap[eq.id] = eq;

  const consumableMap: Record<string, RpgConsumableTemplate> = {};
  for (const c of consMerged.list) consumableMap[c.id] = c;

  const questMap: Record<string, QuestDefinition> = {};
  for (const q of questMerged.list) questMap[q.id] = q;

  const entityOrigins: Record<IdleRpgEntityType, Record<string, IdleRpgEntityOrigin>> = {
    location: locMerged.origins,
    npc: npcMerged.origins,
    enemy: enemyMerged.origins,
    equipment: equipMerged.origins,
    consumable: consMerged.origins,
    quest: questMerged.origins,
  };

  const fallbackLocation = locations[0] ?? RPG_LOCATION_LIST[0];

  const registry: EldoriaWorldRegistry = {
    locations,
    npcs: npcMerged.list,
    enemies: enemyMerged.list,
    equipment: equipMerged.list,
    consumables: consMerged.list,
    quests: questMerged.list,
    locationMap,
    npcMap,
    enemyMap,
    equipmentMap,
    consumableMap,
    questMap,
    entityOrigins,
    getLocationById: (id: string) => locationMap[id] ?? fallbackLocation,
    getLocationByIdStrict: (id: string) => locationMap[id],
    getEquipmentById: (id: string) => equipmentMap[id],
    getEquipmentByIds: (ids: readonly string[]) =>
      ids.map((id) => equipmentMap[id]).filter((item): item is EquipmentTemplate => Boolean(item)),
    getConsumableById: (id: string) => consumableMap[id],
    getQuestById: (id: string) => questMap[id],
    toDto: () => ({
      locations,
      npcs: npcMerged.list,
      enemies: enemyMerged.list,
      equipment: equipMerged.list,
      consumables: consMerged.list,
      quests: questMerged.list,
      entity_origins: entityOrigins,
    }),
  };

  worldRegistryCache.set(db, { versionKey, registry });
  return registry;
}

export function upsertEldoriaEntity(
  db: AppDatabase,
  rawType: unknown,
  payload: unknown,
  actor: { id: number; username: string }
): { world: IdleRpgWorldRegistryDTO; entity_id: string } {
  const entityType = assertValidEntityType(rawType);
  let validated: { id: string };

  switch (entityType) {
    case 'location':
      validated = validateLocationPayload(payload);
      break;
    case 'npc':
      validated = validateNpcPayload(payload);
      break;
    case 'enemy':
      validated = validateEnemyPayload(payload);
      break;
    case 'equipment':
      validated = validateEquipmentPayload(payload);
      break;
    case 'consumable':
      validated = validateConsumablePayload(payload);
      break;
    case 'quest':
      validated = validateQuestPayload(payload);
      break;
  }

  // If quest specifies a siteInventoryItemId, verify it exists and is marked eldoria_reward = 1
  if (entityType === 'quest') {
    const q = validated as QuestDefinition;
    if (q.rewards.siteInventoryItemId) {
      const itemRow = db
        .prepare('SELECT id, eldoria_reward FROM shop_items WHERE id = ?')
        .get(q.rewards.siteInventoryItemId) as { id: string; eldoria_reward: number } | undefined;
      if (!itemRow) {
        throw new AppError(400, 'Выбранный предмет награды сайта не найден.');
      }
      if (Number(itemRow.eldoria_reward) !== 1) {
        throw new AppError(
          400,
          'В награду за квест можно назначить только предмет с флагом «Награда в Элдории».'
        );
      }
    }
  }

  db.prepare(
    `INSERT INTO idle_rpg_custom_entities (
       entity_type, entity_id, payload_json, is_deleted, updated_by_user_id, updated_by_username, updated_at
     ) VALUES (?, ?, ?, 0, ?, ?, datetime('now'))
     ON CONFLICT(entity_type, entity_id) DO UPDATE SET
       payload_json = excluded.payload_json,
       is_deleted = 0,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(entityType, validated.id, JSON.stringify(validated), actor.id, actor.username);

  invalidateEldoriaWorldRegistryCache(db);

  return {
    entity_id: validated.id,
    world: getEldoriaWorldRegistry(db).toDto(),
  };
}

export function relocateEldoriaNpcGlobal(
  db: AppDatabase,
  rawNpcId: unknown,
  payload: {
    location_id?: unknown;
    zone_id?: unknown;
    greeting?: unknown;
  },
  actor: { id: number; username: string }
): { world: IdleRpgWorldRegistryDTO; entity_id: string } {
  const npcId = assertEntityId(rawNpcId, 'npcId');
  const world = getEldoriaWorldRegistry(db);
  const npc = world.npcMap[npcId];
  if (!npc) {
    throw new AppError(404, 'Персонаж NPC не найден в каталоге.');
  }

  const locationId = assertEntityId(payload.location_id, 'location_id');
  const targetLoc = world.getLocationByIdStrict(locationId);
  if (!targetLoc) {
    throw new AppError(404, 'Указанная локация не найдена.');
  }

  let zoneId: string | undefined = undefined;
  if (typeof payload.zone_id === 'string' && payload.zone_id.trim()) {
    const cleanZoneId = assertEntityId(payload.zone_id, 'zone_id');
    if (targetLoc.zones && targetLoc.zones.length > 0) {
      if (!targetLoc.zones.some((z) => z.id === cleanZoneId)) {
        throw new AppError(400, 'Выбранная зона не принадлежит целевой локации.');
      }
      zoneId = cleanZoneId;
    }
  }

  const greetingOverride = normalizeOptionalString(payload.greeting, 600);
  const updatedNpc: NpcDefinition = {
    ...npc,
    locationId,
    ...(zoneId ? { zoneId } : { zoneId: undefined }),
    ...(greetingOverride ? { greeting: greetingOverride } : {}),
  };

  return upsertEldoriaEntity(db, 'npc', updatedNpc, actor);
}

export function deleteOrResetEldoriaEntity(
  db: AppDatabase,
  rawType: unknown,
  rawEntityId: unknown
): { world: IdleRpgWorldRegistryDTO; action: 'reset' | 'deleted' } {
  const entityType = assertValidEntityType(rawType);
  const entityId = assertEntityId(rawEntityId, 'entityId');

  if (
    entityType === 'location' &&
    entityId === 'oakshield_citadel' &&
    !isBuiltInEntity(entityType, entityId)
  ) {
    throw new AppError(400, 'Стартовую столицу удалить нельзя.');
  }

  const builtIn = isBuiltInEntity(entityType, entityId);

  if (builtIn) {
    db.prepare(
      'DELETE FROM idle_rpg_custom_entities WHERE entity_type = ? AND entity_id = ?'
    ).run(entityType, entityId);
    invalidateEldoriaWorldRegistryCache(db);
    return {
      action: 'reset',
      world: getEldoriaWorldRegistry(db).toDto(),
    };
  }

  const existing = db
    .prepare('SELECT 1 FROM idle_rpg_custom_entities WHERE entity_type = ? AND entity_id = ?')
    .get(entityType, entityId);
  if (!existing) {
    throw new AppError(404, 'Пользовательская сущность не найдена.');
  }

  if (entityType === 'location') {
    db.prepare(
      `UPDATE idle_rpg_heroes
       SET location_id = 'oakshield_citadel', active_combat_json = NULL, updated_at = datetime('now')
       WHERE location_id = ?`
    ).run(entityId);
  }
  if (entityType === 'quest') {
    db.prepare('DELETE FROM idle_rpg_quests WHERE quest_id = ?').run(entityId);
    db.prepare('DELETE FROM idle_rpg_quest_rewards WHERE quest_id = ?').run(entityId);
  }

  db.prepare(
    'DELETE FROM idle_rpg_custom_entities WHERE entity_type = ? AND entity_id = ?'
  ).run(entityType, entityId);
  invalidateEldoriaWorldRegistryCache(db);

  return {
    action: 'deleted',
    world: getEldoriaWorldRegistry(db).toDto(),
  };
}

const MAX_ELDORIA_AUDIO_BYTES = 8 * 1024 * 1024;

export async function saveUploadedEldoriaAudio(
  db: AppDatabase,
  actor: { id: number; username: string },
  buffer: Buffer,
  contentTypeHint?: string,
  originalName?: string
): Promise<EldoriaAudioUploadResponseDTO> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(400, 'Файл аудио пуст.');
  }
  if (buffer.length > MAX_ELDORIA_AUDIO_BYTES) {
    throw new AppError(400, 'Размер аудиофайла не должен превышать 8 МБ.');
  }

  const cleanName = typeof originalName === 'string' ? originalName.trim().slice(0, 140) : '';
  const optimized = await optimizeAudioBufferToOpus(buffer, {
    originalName: cleanName,
    contentTypeHint,
  });

  const audioId = `aud_${crypto.randomUUID().replace(/-/g, '')}`;

  db.prepare(
    `INSERT INTO idle_rpg_audio (id, uploaded_by_user_id, content_type, original_name, data, size_bytes, is_optimized)
     VALUES (?, ?, ?, ?, ?, ?, 1)`
  ).run(
    audioId,
    actor.id,
    optimized.contentType,
    cleanName,
    optimized.data,
    optimized.sizeBytes
  );

  invalidateAudioStorageStatsCache(db);

  return {
    id: audioId,
    url: `/api/v1/idle-rpg/audio/${audioId}`,
    content_type: optimized.contentType,
    size_bytes: optimized.sizeBytes,
  };
}

export function getEldoriaAudioById(
  db: AppDatabase,
  audioId: string
): { id: string; content_type: string; data: Buffer; size_bytes: number } {
  const cleanId = audioId.trim();
  if (!/^aud_[a-f0-9]{16,64}$/i.test(cleanId)) {
    throw new AppError(404, 'Аудиозапись не найдена.');
  }
  const row = db
    .prepare('SELECT id, content_type, data, size_bytes FROM idle_rpg_audio WHERE id = ?')
    .get(cleanId) as
    | { id: string; content_type: string; data: Buffer; size_bytes: number }
    | undefined;
  if (!row) {
    throw new AppError(404, 'Аудиозапись не найдена.');
  }
  return row;
}

