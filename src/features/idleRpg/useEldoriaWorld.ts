import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { RPG_CONSUMABLE_LIST, RPG_EQUIPMENT_LIST } from '../../idleRpg/equipment';
import { RPG_QUEST_LIST } from '../../idleRpg/quests';
import { RPG_ENEMY_LIST, RPG_LOCATION_LIST, RPG_NPC_LIST } from '../../idleRpg/world';
import type {
  EnemyDefinition,
  EquipmentTemplate,
  IdleRpgEntityOrigin,
  IdleRpgEntityType,
  IdleRpgWorldRegistryDTO,
  LocationDefinition,
  NpcDefinition,
  QuestDefinition,
  RpgConsumableTemplate,
} from '../../types/idleRpg';

export interface EldoriaWorldView {
  isLoading: boolean;
  isFetching: boolean;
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
}

function buildFallbackOrigins(): Record<IdleRpgEntityType, Record<string, IdleRpgEntityOrigin>> {
  return {
    location: Object.fromEntries(RPG_LOCATION_LIST.map((x) => [x.id, 'builtin' as const])),
    npc: Object.fromEntries(RPG_NPC_LIST.map((x) => [x.id, 'builtin' as const])),
    enemy: Object.fromEntries(RPG_ENEMY_LIST.map((x) => [x.id, 'builtin' as const])),
    equipment: Object.fromEntries(RPG_EQUIPMENT_LIST.map((x) => [x.id, 'builtin' as const])),
    consumable: Object.fromEntries(RPG_CONSUMABLE_LIST.map((x) => [x.id, 'builtin' as const])),
    quest: Object.fromEntries(RPG_QUEST_LIST.map((x) => [x.id, 'builtin' as const])),
  };
}

const FALLBACK_WORLD: IdleRpgWorldRegistryDTO = {
  locations: [...RPG_LOCATION_LIST],
  npcs: [...RPG_NPC_LIST],
  enemies: [...RPG_ENEMY_LIST],
  equipment: [...RPG_EQUIPMENT_LIST],
  consumables: [...RPG_CONSUMABLE_LIST],
  quests: [...RPG_QUEST_LIST],
  entity_origins: buildFallbackOrigins(),
};

export function useEldoriaWorld(): EldoriaWorldView {
  const query = useQuery<IdleRpgWorldRegistryDTO>({
    queryKey: ['idle-rpg-world'],
    queryFn: () => api.getIdleRpgWorld(),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const data = query.data ?? FALLBACK_WORLD;

  return useMemo(() => {
    const locationMap: Record<string, LocationDefinition> = {};
    for (const loc of data.locations) locationMap[loc.id] = loc;

    const npcMap: Record<string, NpcDefinition> = {};
    for (const npc of data.npcs) npcMap[npc.id] = npc;

    const enemyMap: Record<string, EnemyDefinition> = {};
    for (const enemy of data.enemies) enemyMap[enemy.id] = enemy;

    const equipmentMap: Record<string, EquipmentTemplate> = {};
    for (const eq of data.equipment) equipmentMap[eq.id] = eq;

    const consumableMap: Record<string, RpgConsumableTemplate> = {};
    for (const c of data.consumables) consumableMap[c.id] = c;

    const questMap: Record<string, QuestDefinition> = {};
    for (const q of data.quests) questMap[q.id] = q;

    const fallbackLoc = data.locations[0] ?? RPG_LOCATION_LIST[0];

    return {
      isLoading: query.isLoading,
      isFetching: query.isFetching,
      locations: data.locations,
      npcs: data.npcs,
      enemies: data.enemies,
      equipment: data.equipment,
      consumables: data.consumables,
      quests: data.quests,
      locationMap,
      npcMap,
      enemyMap,
      equipmentMap,
      consumableMap,
      questMap,
      entityOrigins: data.entity_origins,
      getLocationById: (id: string) => locationMap[id] ?? fallbackLoc,
      getLocationByIdStrict: (id: string) => locationMap[id],
      getEquipmentById: (id: string) => equipmentMap[id],
      getEquipmentByIds: (ids: readonly string[]) =>
        ids
          .map((id) => equipmentMap[id])
          .filter((item): item is EquipmentTemplate => Boolean(item)),
      getConsumableById: (id: string) => consumableMap[id],
      getQuestById: (id: string) => questMap[id],
    };
  }, [data, query.isFetching, query.isLoading]);
}
