import type {
  ActiveQuestProgressDTO,
  LocationDefinition,
  LocationZoneDefinition,
  NpcDefinition,
  NpcDutyReason,
  NpcHomeDTO,
  NpcJourneyDTO,
  NpcPlacementDTO,
  NpcRuntimeLocationDTO,
  NpcRuntimeMode,
  NpcTransitDTO,
  NpcTransitLegDTO,
  NpcWaypoint,
  QuestDefinition,
  RpgWalkableBounds,
} from '../types/idleRpg.ts';
import { areQuestPrerequisitesMet } from './quests.ts';

/** How long each roaming cycle lasts before an NPC sets off for the next spot (2.5 min). */
export const NPC_ROAM_SLOT_MS = 150_000;

const DEFAULT_PANORAMA_BOUNDS: RpgWalkableBounds = { minX: 6, maxX: 94, minY: 68, maxY: 82 };
const DEFAULT_INTERIOR_BOUNDS: RpgWalkableBounds = { minX: 10, maxX: 90, minY: 75, maxY: 94 };

export interface NpcDutyContext {
  npc: NpcDefinition;
  homeLocationId: string;
  homeZoneId: string | null;
  homeLocation?: LocationDefinition;
  heroLevel: number;
  quests: readonly QuestDefinition[];
  activeQuests: readonly ActiveQuestProgressDTO[];
  completedQuestIds: ReadonlySet<string>;
  dailyCompletedQuestIds: ReadonlySet<string>;
  placement?: NpcPlacementDTO;
  companionIds: ReadonlySet<string>;
}

/**
 * Extensible duty rule: return a non-null `NpcDutyReason` whenever an NPC must
 * stay stationed at their base home (or relocated spot) instead of roaming.
 */
export interface NpcDutyChecker {
  id: string;
  check: (ctx: NpcDutyContext) => NpcDutyReason | null;
}

function isQuestStageWaitingForNpc(
  quest: QuestDefinition,
  aq: ActiveQuestProgressDTO,
  npcId: string
): boolean {
  const stage = quest.stages[aq.stage_id];
  if (!stage) return false;
  const effectiveNpcId =
    stage.requiredNpcId ?? (!stage.requiredLocationId ? quest.npcId : undefined);
  return effectiveNpcId === npcId;
}

function areQuestObjectivesComplete(
  quest: QuestDefinition,
  aq: ActiveQuestProgressDTO
): boolean {
  if (
    quest.requiredVisitLocationId &&
    !aq.visited_location_ids.includes(quest.requiredVisitLocationId)
  ) {
    return false;
  }
  if (
    quest.requiredTalkNpcId &&
    !aq.talked_npc_ids.includes(quest.requiredTalkNpcId)
  ) {
    return false;
  }
  if (quest.requiredKills && aq.kills_done < quest.requiredKills) {
    return false;
  }
  return true;
}

/**
 * Registry of duty checkers that pin NPCs to their base location.
 * Future duties (e.g. `innkeeper`, `arena_master`, `event_host`) can be added
 * via `registerNpcDutyChecker({ id, check })` without rewriting the mobility engine.
 */
export const NPC_DUTY_CHECKERS: NpcDutyChecker[] = [
  {
    id: 'roaming_disabled',
    check: (ctx) => (ctx.npc.canRoam === false ? 'roaming_disabled' : null),
  },
  {
    id: 'non_peaceful_home',
    check: (ctx) =>
      !ctx.homeLocation || ctx.homeLocation.type !== 'peaceful' ? 'non_peaceful_home' : null,
  },
  {
    id: 'manual_placement',
    check: (ctx) => (ctx.placement?.source === 'manual' ? 'manual_placement' : null),
  },
  {
    id: 'quest_relocated',
    check: (ctx) => (ctx.placement?.source === 'quest' ? 'quest_relocated' : null),
  },
  {
    id: 'companion_in_party',
    check: (ctx) => (ctx.companionIds.has(ctx.npc.id) ? 'companion_in_party' : null),
  },
  {
    id: 'shop',
    check: (ctx) => {
      const sellsGear = Boolean(ctx.npc.shopItemIds && ctx.npc.shopItemIds.length > 0);
      const sellsConsumables = Boolean(
        ctx.npc.shopConsumableIds && ctx.npc.shopConsumableIds.length > 0
      );
      return sellsGear || sellsConsumables ? 'shop' : null;
    },
  },
  {
    id: 'quest_turn_in',
    check: (ctx) => {
      for (const aq of ctx.activeQuests) {
        const quest = ctx.quests.find((q) => q.id === aq.quest_id);
        if (!quest) continue;
        if (
          areQuestObjectivesComplete(quest, aq) &&
          (isQuestStageWaitingForNpc(quest, aq, ctx.npc.id) || quest.npcId === ctx.npc.id)
        ) {
          return 'quest_turn_in';
        }
      }
      return null;
    },
  },
  {
    id: 'quest_active_target',
    check: (ctx) => {
      for (const aq of ctx.activeQuests) {
        const quest = ctx.quests.find((q) => q.id === aq.quest_id);
        if (!quest) continue;
        if (quest.npcId === ctx.npc.id) {
          return 'quest_active_target';
        }
        if (
          quest.requiredTalkNpcId === ctx.npc.id &&
          !aq.talked_npc_ids.includes(ctx.npc.id)
        ) {
          return 'quest_active_target';
        }
        if (isQuestStageWaitingForNpc(quest, aq, ctx.npc.id)) {
          return 'quest_active_target';
        }
      }
      return null;
    },
  },
  {
    id: 'quest_available',
    check: (ctx) => {
      const activeIds = new Set(ctx.activeQuests.map((q) => q.quest_id));
      for (const quest of ctx.quests) {
        if (quest.npcId !== ctx.npc.id) continue;
        if (activeIds.has(quest.id)) continue;
        if (quest.repeatableDaily) {
          if (ctx.dailyCompletedQuestIds.has(quest.id)) continue;
        } else if (ctx.completedQuestIds.has(quest.id)) {
          continue;
        }
        if (ctx.heroLevel < quest.minLevel) continue;
        if (!areQuestPrerequisitesMet(quest, ctx.completedQuestIds)) {
          continue;
        }
        return 'quest_available';
      }
      return null;
    },
  },
];

/** Registers (or replaces by id) a custom NPC duty checker at runtime. */
export function registerNpcDutyChecker(checker: NpcDutyChecker): void {
  const idx = NPC_DUTY_CHECKERS.findIndex((c) => c.id === checker.id);
  if (idx !== -1) {
    NPC_DUTY_CHECKERS[idx] = checker;
  } else {
    NPC_DUTY_CHECKERS.push(checker);
  }
}

/** Removes a previously registered NPC duty checker by id. */
export function unregisterNpcDutyChecker(id: string): boolean {
  const idx = NPC_DUTY_CHECKERS.findIndex((c) => c.id === id);
  if (idx === -1) return false;
  NPC_DUTY_CHECKERS.splice(idx, 1);
  return true;
}

/** Evaluates all registered duty checkers and returns deduplicated duty reasons. */
export function evaluateNpcDuties(ctx: NpcDutyContext): NpcDutyReason[] {
  const duties: NpcDutyReason[] = [];
  for (const checker of NPC_DUTY_CHECKERS) {
    const reason = checker.check(ctx);
    if (reason && !duties.includes(reason)) {
      duties.push(reason);
    }
  }
  return duties;
}

const DUTY_LABELS: Record<string, string> = {
  shop: 'на посту: торговля',
  quest_turn_in: 'ждёт сдачи задания',
  quest_available: 'ждёт с заданием',
  quest_active_target: 'занят по заданию',
  manual_placement: 'перемещён вручную',
  quest_relocated: 'перемещён по сюжету',
  companion_in_party: 'в вашем отряде',
  non_peaceful_home: 'на посту',
  roaming_disabled: 'закреплён за местом',
};

export function formatNpcDutyLabel(reason: NpcDutyReason): string {
  return DUTY_LABELS[reason] ?? 'на посту';
}

export function getPrimaryStationDuty(duties: readonly NpcDutyReason[]): NpcDutyReason | null {
  const priority: readonly string[] = [
    'quest_turn_in',
    'quest_available',
    'quest_active_target',
    'shop',
  ];
  for (const key of priority) {
    if (duties.includes(key)) return key;
  }
  return null;
}

export interface ResolvedNpcHome {
  locationId: string;
  zoneId: string | null;
  isOverridden: boolean;
  sourceQuestId: string | null;
  greetingOverride: string | null;
}

/**
 * Resolves an NPC's effective base home location: per-player storyline override
 * (`npcHomes`) takes precedence over the NPC's static `homeLocationId ?? locationId`.
 */
export function resolveNpcHome(
  npc: NpcDefinition,
  npcHomes?: Readonly<Record<string, NpcHomeDTO>> | null,
  locationMap?: Readonly<Record<string, LocationDefinition>>
): ResolvedNpcHome {
  const override = npcHomes?.[npc.id];
  if (override && (!locationMap || Boolean(locationMap[override.home_location_id]))) {
    const loc = locationMap?.[override.home_location_id];
    const validZone =
      override.home_zone_id &&
      (!loc || Boolean(loc.zones?.some((z) => z.id === override.home_zone_id)))
        ? override.home_zone_id
        : null;
    return {
      locationId: override.home_location_id,
      zoneId: validZone,
      isOverridden: true,
      sourceQuestId: override.source_quest_id ?? null,
      greetingOverride: override.greeting_override ?? null,
    };
  }

  const baseLocId = npc.homeLocationId ?? npc.locationId;
  const baseLoc = locationMap?.[baseLocId];
  const inferredZoneId =
    baseLoc?.zones?.find((z) => z.npcIds.includes(npc.id))?.id ?? null;
  const rawZoneId = npc.homeZoneId ?? npc.zoneId ?? inferredZoneId;
  const validZone =
    rawZoneId && (!baseLoc || Boolean(baseLoc.zones?.some((z) => z.id === rawZoneId)))
      ? rawZoneId
      : null;

  return {
    locationId: baseLocId,
    zoneId: validZone,
    isOverridden: false,
    sourceQuestId: null,
    greetingOverride: null,
  };
}

function hashFnv1a(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface SceneNode {
  locationId: string;
  zoneId: string | null;
}

function sceneKey(node: SceneNode): string {
  return `${node.locationId}:${node.zoneId ?? '__overview__'}`;
}

function getOverviewBounds(loc: LocationDefinition): RpgWalkableBounds {
  return loc.walkableBounds ?? DEFAULT_PANORAMA_BOUNDS;
}

function getZoneBounds(zone: LocationZoneDefinition): RpgWalkableBounds {
  return zone.walkableBounds ?? DEFAULT_INTERIOR_BOUNDS;
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getConnectedIdsSymmetric(
  loc: LocationDefinition,
  allLocations: readonly LocationDefinition[]
): string[] {
  const ids = new Set<string>();
  for (const cid of loc.connectedLocationIds ?? []) {
    if (cid !== loc.id) ids.add(cid);
  }
  for (const other of allLocations) {
    if (other.id !== loc.id && other.connectedLocationIds?.includes(loc.id)) {
      ids.add(other.id);
    }
  }
  return Array.from(ids);
}

/**
 * Matches the exact left/right edge exit layout in `IdleRpgPage.tsx`'s `overviewLocationExits`
 * so NPCs walk out of and enter through the exact gate button the player clicks.
 */
export function resolveOverviewGatePoint(
  loc: LocationDefinition,
  destLocId: string,
  locationMap: Readonly<Record<string, LocationDefinition>>
): NpcWaypoint {
  const b = getOverviewBounds(loc);
  const matchedPortal = loc.overviewPortals?.find((p) => p.targetLocationId === destLocId);
  if (matchedPortal) {
    const px =
      matchedPortal.walkTarget?.x ??
      matchedPortal.hotspot.left + matchedPortal.hotspot.width / 2;
    const py =
      matchedPortal.walkTarget?.y ??
      b.minY + Math.min(2.2, (b.maxY - b.minY) * 0.25);
    return {
      x: clampVal(px, b.minX + 0.5, b.maxX - 0.5),
      y: clampVal(py, b.minY + 0.5, b.maxY - 0.5),
    };
  }

  const portalTargetIds = new Set(
    (loc.overviewPortals ?? []).map((p) => p.targetLocationId)
  );
  const connectedLocs = (loc.connectedLocationIds ?? [])
    .filter((id) => !portalTargetIds.has(id))
    .map((id) => locationMap[id])
    .filter((l): l is LocationDefinition => Boolean(l));

  const leftList: LocationDefinition[] = [];
  const rightList: LocationDefinition[] = [];
  for (const dest of connectedLocs) {
    if (dest.mapPosition.x < loc.mapPosition.x) {
      leftList.push(dest);
    } else {
      rightList.push(dest);
    }
  }
  if (leftList.length === 0 && rightList.length >= 2) {
    rightList.sort((a, bb) => a.minLevel - bb.minLevel || a.mapPosition.x - bb.mapPosition.x);
    const moved = rightList.shift();
    if (moved) leftList.push(moved);
  } else if (rightList.length === 0 && leftList.length >= 2) {
    leftList.sort((a, bb) => a.mapPosition.x - bb.mapPosition.x || a.minLevel - bb.minLevel);
    const moved = leftList.pop();
    if (moved) rightList.push(moved);
  }
  leftList.sort((a, bb) => a.mapPosition.y - bb.mapPosition.y || a.minLevel - bb.minLevel);
  rightList.sort((a, bb) => a.mapPosition.y - bb.mapPosition.y || a.minLevel - bb.minLevel);

  const spanY = Math.max(1, b.maxY - b.minY);
  const findInSide = (list: LocationDefinition[], side: 'left' | 'right'): NpcWaypoint | null => {
    const idx = list.findIndex((d) => d.id === destLocId);
    if (idx === -1) return null;
    const count = list.length;
    const customScrollLeftY =
      loc.scrollableWorld?.leftExitY !== undefined && side === 'left' && count === 1
        ? loc.scrollableWorld.leftExitY
        : null;
    const y =
      customScrollLeftY !== null
        ? customScrollLeftY
        : count === 1
          ? b.minY + spanY * 0.52
          : idx === 0
            ? b.minY + spanY * 0.22
            : idx === count - 1
              ? b.maxY - spanY * 0.22
              : b.minY + ((idx + 0.5) / count) * spanY;
    const x =
      side === 'left'
        ? loc.scrollableWorld
          ? Math.max(b.minX + 1.5, loc.scrollableWorld.spawnX ?? b.minX + 2.5)
          : b.minX + 1.5
        : b.maxX - 1.5;
    return { x, y };
  };

  return (
    findInSide(leftList, 'left') ??
    findInSide(rightList, 'right') ?? {
      x: b.maxX - 1.5,
      y: b.minY + spanY * 0.5,
    }
  );
}

/** Doorway point on an overview/street map where an NPC enters or leaves a building/zone. */
export function resolveOverviewZoneDoorPoint(
  loc: LocationDefinition,
  zone: LocationZoneDefinition
): NpcWaypoint {
  const b = getOverviewBounds(loc);
  if (zone.entryX !== undefined && zone.entryY !== undefined) {
    return {
      x: clampVal(zone.entryX, b.minX + 0.5, b.maxX - 0.5),
      y: clampVal(zone.entryY, b.minY + 0.5, b.maxY - 0.5),
    };
  }
  const hotspotCenterX = zone.hotspot ? zone.hotspot.left + zone.hotspot.width / 2 : zone.focusX;
  const x = clampVal(hotspotCenterX, b.minX + 3, b.maxX - 3);
  const y = clampVal(b.minY + (b.maxY - b.minY) * 0.28, b.minY + 0.5, b.maxY - 0.5);
  return { x, y };
}

/** Interior doorway point (matches the exit corner in `IdleRpgPage.tsx`). */
export function resolveInteriorDoorPoint(zone: LocationZoneDefinition): NpcWaypoint {
  const b = getZoneBounds(zone);
  const isRight = zone.exitCorner === 'right';
  return {
    x: isRight ? b.maxX - 2.0 : b.minX + 2.0,
    y: b.maxY - 1.5,
  };
}

/** Standing spot inside an interior zone where an NPC pauses / welcomes the hero. */
export function resolveInteriorSpotPoint(
  zone: LocationZoneDefinition,
  npcId?: string
): NpcWaypoint {
  const b = getZoneBounds(zone);
  const spanX = Math.max(10, b.maxX - b.minX);
  const spanY = Math.max(4, b.maxY - b.minY);
  const seed = npcId ? hashFnv1a(`${zone.id}:${npcId}`) : 0;
  const xFrac = npcId ? 0.52 + ((seed % 30) / 100) : 0.64;
  const yFrac = npcId ? 0.35 + ((seed % 40) / 100) : 0.55;
  return {
    x: clampVal(b.minX + spanX * xFrac, b.minX + 2, b.maxX - 2),
    y: clampVal(b.minY + spanY * yFrac, b.minY + 1, b.maxY - 1),
  };
}

/**
 * Natural street anchor on a scrollable district (for unzoned residents & visitors).
 */
export function resolveOverviewStreetSpotPoint(
  loc: LocationDefinition,
  npcId?: string
): NpcWaypoint {
  if (loc.id === 'oakshield_upper_district') {
    const fixed: Record<string, NpcWaypoint> = {
      herald_bramwell: { x: 50.5, y: 49.0 },
      courier_iris: { x: 24.5, y: 46.5 },
      gardener_fiona: { x: 75.5, y: 46.5 },
      lamplighter_tobias: { x: 50.5, y: 69.5 },
    };
    if (npcId && fixed[npcId]) return fixed[npcId];
    const anchors: NpcWaypoint[] = [
      { x: 40.0, y: 48.0 },
      { x: 61.0, y: 48.0 },
      { x: 18.0, y: 47.0 },
      { x: 82.0, y: 47.0 },
      { x: 32.0, y: 47.5 },
      { x: 68.0, y: 47.5 },
      { x: 50.5, y: 58.0 },
      { x: 50.5, y: 40.5 },
    ];
    const idx = npcId ? hashFnv1a(npcId) % anchors.length : 0;
    return anchors[idx];
  }
  const b = getOverviewBounds(loc);
  const seed = npcId ? hashFnv1a(`${loc.id}:${npcId}`) : 0;
  return {
    x: b.minX + ((b.maxX - b.minX) * (0.35 + (seed % 30) / 100)),
    y: b.minY + ((b.maxY - b.minY) * 0.52),
  };
}

function dedupeWaypoints(pts: NpcWaypoint[]): NpcWaypoint[] {
  const out: NpcWaypoint[] = [];
  for (const pt of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.35) {
      out.push({ x: Number(pt.x.toFixed(2)), y: Number(pt.y.toFixed(2)) });
    }
  }
  return out;
}

/**
 * Obstacle-free street pathfinding along the grand avenues of `oakshield_upper_district`.
 * Every route hops onto `y = 47.0` (completely clear from x=6 to x=94) and routes around
 * the Rune Portal courtyard via `x = 76.5`.
 */
function buildUpperDistrictWaypoints(from: NpcWaypoint, to: NpcWaypoint): NpcWaypoint[] {
  const MAIN_AVE_Y = 47.0;
  const WAYGATE_LANE_X = 76.5;

  const isInWaygatePocket = (p: NpcWaypoint) => p.x > 77.5 && p.y > 68.0;

  const toMainAvenue = (p: NpcWaypoint): NpcWaypoint[] => {
    if (isInWaygatePocket(p)) {
      return [
        p,
        { x: WAYGATE_LANE_X, y: p.y },
        { x: WAYGATE_LANE_X, y: MAIN_AVE_Y },
      ];
    }
    if (Math.abs(p.y - MAIN_AVE_Y) < 1.2) {
      return [p];
    }
    return [p, { x: p.x, y: MAIN_AVE_Y }];
  };

  const fromMainAvenue = (p: NpcWaypoint): NpcWaypoint[] => {
    if (isInWaygatePocket(p)) {
      return [
        { x: WAYGATE_LANE_X, y: MAIN_AVE_Y },
        { x: WAYGATE_LANE_X, y: p.y },
        p,
      ];
    }
    if (Math.abs(p.y - MAIN_AVE_Y) < 1.2) {
      return [p];
    }
    return [{ x: p.x, y: MAIN_AVE_Y }, p];
  };

  // Same street pocket shortcut (e.g. moving between two spots along the main avenue or north-south axis)
  if (Math.abs(from.y - MAIN_AVE_Y) < 3 && Math.abs(to.y - MAIN_AVE_Y) < 3 && !isInWaygatePocket(from) && !isInWaygatePocket(to)) {
    return dedupeWaypoints([from, to]);
  }
  if (Math.abs(from.x - to.x) < 1.2 && !isInWaygatePocket(from) && !isInWaygatePocket(to)) {
    return dedupeWaypoints([from, to]);
  }

  return dedupeWaypoints([...toMainAvenue(from), ...fromMainAvenue(to)]);
}

function buildOverviewWaypoints(
  loc: LocationDefinition,
  from: NpcWaypoint,
  to: NpcWaypoint
): NpcWaypoint[] {
  if (loc.id === 'oakshield_upper_district') {
    return buildUpperDistrictWaypoints(from, to);
  }
  return dedupeWaypoints([from, to]);
}

function polylineLength(pts: readonly NpcWaypoint[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return total;
}

function computeLegDurationMs(
  loc: LocationDefinition,
  zoneId: string | null,
  pts: readonly NpcWaypoint[]
): number {
  const dist = polylineLength(pts);
  if (zoneId !== null) {
    // Walking inside a building/room to or from the exit door
    return Math.round(clampVal(4200 + dist * 65, 4500, 7500));
  }
  if (loc.scrollableWorld) {
    // Walking along the grand avenues of the 2x2 scrollable district (~4.5% atlas width per sec)
    return Math.round(clampVal(3500 + (dist / 4.5) * 1000, 5500, 22000));
  }
  // Walking across a town overview courtyard (~6.5% per sec)
  return Math.round(clampVal(3500 + (dist / 6.5) * 1000, 5000, 14000));
}

/**
 * Shortest real scene-by-scene route using BFS over rooms, overviews, and connected location gates.
 * Travelling between two rooms in the same city always exits through the overview/streets first.
 */
export function buildNpcScenePath(
  from: SceneNode,
  to: SceneNode,
  allLocations: readonly LocationDefinition[],
  locationMap: Readonly<Record<string, LocationDefinition>>,
  allowHostile = false
): SceneNode[] {
  const startKey = sceneKey(from);
  const goalKey = sceneKey(to);
  if (startKey === goalKey) return [from];

  const queue: SceneNode[] = [from];
  const visited = new Set<string>([startKey]);
  const parent = new Map<string, SceneNode>();

  const getNeighbors = (node: SceneNode): SceneNode[] => {
    const loc = locationMap[node.locationId];
    if (!loc) return [];
    if (node.zoneId !== null) {
      // From any interior room, must exit to its location overview/streets first
      return [{ locationId: loc.id, zoneId: null }];
    }
    const neighbors: SceneNode[] = [];
    // Doors into every zone inside this location
    for (const z of loc.zones ?? []) {
      neighbors.push({ locationId: loc.id, zoneId: z.id });
    }
    // Gates into connected locations
    for (const cid of getConnectedIdsSymmetric(loc, allLocations)) {
      const dest = locationMap[cid];
      if (!dest) continue;
      if (!allowHostile && dest.type !== 'peaceful') continue;
      neighbors.push({ locationId: dest.id, zoneId: null });
    }
    return neighbors;
  };

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curKey = sceneKey(cur);
    for (const next of getNeighbors(cur)) {
      const nextKey = sceneKey(next);
      if (visited.has(nextKey)) continue;
      visited.add(nextKey);
      parent.set(nextKey, cur);
      if (nextKey === goalKey) {
        const path: SceneNode[] = [next];
        let stepKey = nextKey;
        while (parent.has(stepKey)) {
          const p = parent.get(stepKey)!;
          path.unshift(p);
          stepKey = sceneKey(p);
        }
        return path;
      }
      queue.push(next);
    }
  }

  // Fallback if disconnected: direct arrival
  return [from, to];
}

/**
 * Builds a complete timestamped multi-scene walking route (`NpcTransitDTO`) from `from` to `to`.
 * Every leg contains exact doorway/gate/avenue waypoints so the NPC walks physically through
 * every exit and entrance along the way.
 */
export function buildNpcTransitRoute(
  from: SceneNode,
  to: SceneNode,
  startedAtMs: number,
  allLocations: readonly LocationDefinition[],
  locationMap: Readonly<Record<string, LocationDefinition>>,
  npcId?: string,
  allowHostile = false
): NpcTransitDTO | null {
  if (from.locationId === to.locationId && from.zoneId === to.zoneId) {
    return null;
  }

  const path = buildNpcScenePath(from, to, allLocations, locationMap, allowHostile);
  if (path.length < 2) return null;

  const legs: NpcTransitLegDTO[] = [];
  let cursorMs = startedAtMs;

  for (let i = 0; i < path.length; i += 1) {
    const cur = path[i];
    const prev = i > 0 ? path[i - 1] : null;
    const next = i < path.length - 1 ? path[i + 1] : null;
    const loc = locationMap[cur.locationId];
    if (!loc) continue;

    let waypoints: NpcWaypoint[] = [];

    if (cur.zoneId !== null) {
      const zone = loc.zones?.find((z) => z.id === cur.zoneId);
      if (!zone) continue;
      const spot = resolveInteriorSpotPoint(zone, npcId);
      const door = resolveInteriorDoorPoint(zone);
      if (!prev && next) {
        // Leaving starting room toward exit door
        waypoints = dedupeWaypoints([spot, door]);
      } else if (prev && !next) {
        // Entering destination room from door to resting spot
        waypoints = dedupeWaypoints([door, spot]);
      } else {
        waypoints = dedupeWaypoints([door, spot, door]);
      }
    } else {
      // Overview or scrollable district streets
      let startPt: NpcWaypoint;
      if (!prev) {
        startPt = resolveOverviewStreetSpotPoint(loc, npcId);
      } else if (prev.locationId === cur.locationId && prev.zoneId !== null) {
        const prevZone = loc.zones?.find((z) => z.id === prev.zoneId);
        startPt = prevZone
          ? resolveOverviewZoneDoorPoint(loc, prevZone)
          : resolveOverviewStreetSpotPoint(loc, npcId);
      } else {
        // Came through a gate from prev.locationId
        startPt = resolveOverviewGatePoint(loc, prev.locationId, locationMap);
      }

      let endPt: NpcWaypoint;
      if (!next) {
        endPt = resolveOverviewStreetSpotPoint(loc, npcId);
      } else if (next.locationId === cur.locationId && next.zoneId !== null) {
        const nextZone = loc.zones?.find((z) => z.id === next.zoneId);
        endPt = nextZone
          ? resolveOverviewZoneDoorPoint(loc, nextZone)
          : resolveOverviewStreetSpotPoint(loc, npcId);
      } else {
        // Leaving through gate toward next.locationId
        endPt = resolveOverviewGatePoint(loc, next.locationId, locationMap);
      }

      waypoints = buildOverviewWaypoints(loc, startPt, endPt);
      if (waypoints.length < 2) {
        waypoints = [startPt, endPt];
      }
    }

    if (waypoints.length < 2) {
      // Guarantee non-zero waypoint pair for smooth rendering
      waypoints = [waypoints[0] ?? { x: 50, y: 50 }, waypoints[0] ?? { x: 50, y: 50 }];
    }

    const durationMs = computeLegDurationMs(loc, cur.zoneId, waypoints);
    legs.push({
      location_id: cur.locationId,
      zone_id: cur.zoneId,
      waypoints,
      start_ms: cursorMs,
      end_ms: cursorMs + durationMs,
    });
    cursorMs += durationMs;
  }

  if (legs.length === 0) return null;

  return {
    from_location_id: from.locationId,
    from_zone_id: from.zoneId,
    to_location_id: to.locationId,
    to_zone_id: to.zoneId,
    legs,
    started_at_ms: startedAtMs,
    arrives_at_ms: cursorMs,
  };
}

/** Smoothly samples `(x, y, facing)` along a transit leg's polyline at `nowMs`. */
export function sampleLegPosition(
  leg: NpcTransitLegDTO,
  nowMs: number
): { x: number; y: number; facing: 'left' | 'right'; progress: number; isMoving: boolean } {
  const pts = leg.waypoints;
  if (pts.length === 0) {
    return { x: 50, y: 50, facing: 'right', progress: 1, isMoving: false };
  }
  if (pts.length === 1) {
    return { x: pts[0].x, y: pts[0].y, facing: 'right', progress: 1, isMoving: false };
  }

  const dur = Math.max(1, leg.end_ms - leg.start_ms);
  const progress = clampVal((nowMs - leg.start_ms) / dur, 0, 1);

  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    segLengths.push(l);
    totalLen += l;
  }

  if (totalLen < 0.01) {
    const last = pts[pts.length - 1];
    return { x: last.x, y: last.y, facing: 'right', progress, isMoving: false };
  }

  let targetDist = progress * totalLen;
  for (let i = 0; i < segLengths.length; i += 1) {
    const segLen = segLengths[i];
    if (targetDist <= segLen || i === segLengths.length - 1) {
      const t = segLen > 0.001 ? clampVal(targetDist / segLen, 0, 1) : 1;
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      return {
        x: a.x + dx * t,
        y: a.y + (b.y - a.y) * t,
        facing: dx < -0.05 ? 'left' : 'right',
        progress,
        isMoving: progress < 0.999,
      };
    }
    targetDist -= segLen;
  }

  const last = pts[pts.length - 1];
  return { x: last.x, y: last.y, facing: 'right', progress: 1, isMoving: false };
}

/** Finds the active leg of an `NpcTransitDTO` at `nowMs`, or `null` once arrived. */
export function getActiveTransitLeg(
  transit: NpcTransitDTO | null | undefined,
  nowMs: number
): { leg: NpcTransitLegDTO; legIndex: number } | null {
  if (!transit || transit.legs.length === 0) return null;
  if (nowMs >= transit.arrives_at_ms) return null;
  for (let i = 0; i < transit.legs.length; i += 1) {
    const leg = transit.legs[i];
    if (nowMs < leg.end_ms) {
      return { leg, legIndex: i };
    }
  }
  return null;
}

/**
 * Evaluates an NPC runtime entry at a newer client timestamp (`nowMs`) so the
 * frontend smoothly transitions transiting NPCs across doorways and gates at 60fps
 * without waiting for a server poll.
 */
export function advanceNpcRuntimeAtTime(
  rt: NpcRuntimeLocationDTO,
  nowMs: number
): NpcRuntimeLocationDTO {
  if (rt.mode !== 'in_transit' || !rt.transit) {
    return rt;
  }
  const active = getActiveTransitLeg(rt.transit, nowMs);
  if (!active) {
    const destLocId = rt.destination_location_id ?? rt.transit.to_location_id;
    const destZoneId =
      rt.destination_zone_id !== undefined
        ? rt.destination_zone_id
        : rt.transit.to_zone_id;
    const isAtHome =
      destLocId === rt.home_location_id && destZoneId === rt.home_zone_id;
    const arrivedMode: NpcRuntimeMode = rt.duties.includes('quest_relocated')
      ? 'quest_relocated'
      : rt.duties.includes('manual_placement')
        ? 'manual_relocated'
        : isAtHome
          ? 'home'
          : 'roaming';
    return {
      ...rt,
      location_id: destLocId,
      zone_id: destZoneId,
      mode: arrivedMode,
      transit: null,
      destination_location_id: null,
      destination_zone_id: null,
    };
  }
  if (
    active.leg.location_id === rt.location_id &&
    active.leg.zone_id === rt.zone_id
  ) {
    return rt;
  }
  return {
    ...rt,
    location_id: active.leg.location_id,
    zone_id: active.leg.zone_id,
  };
}

function buildRoamingTargets(
  homeLocation: LocationDefinition,
  homeZoneId: string | null,
  allLocations: readonly LocationDefinition[],
  locationMap: Readonly<Record<string, LocationDefinition>>
): { sameLocation: SceneNode[]; connectedPeaceful: SceneNode[] } {
  const sameLocation: SceneNode[] = [];
  const zones = homeLocation.zones ?? [];
  if (zones.length > 0) {
    for (const z of zones) {
      if (z.id !== homeZoneId) {
        sameLocation.push({ locationId: homeLocation.id, zoneId: z.id });
      }
    }
    if (homeLocation.scrollableWorld && homeZoneId !== null) {
      sameLocation.push({ locationId: homeLocation.id, zoneId: null });
    }
  }

  const connectedPeaceful: SceneNode[] = [];
  for (const cid of getConnectedIdsSymmetric(homeLocation, allLocations)) {
    const dest = locationMap[cid];
    if (!dest || dest.type !== 'peaceful' || dest.isPrivateHome) continue;
    const destZones = dest.zones ?? [];
    if (dest.scrollableWorld) {
      connectedPeaceful.push({ locationId: dest.id, zoneId: null });
      for (const z of destZones) {
        connectedPeaceful.push({ locationId: dest.id, zoneId: z.id });
      }
    } else if (destZones.length > 0) {
      for (const z of destZones) {
        connectedPeaceful.push({ locationId: dest.id, zoneId: z.id });
      }
    } else {
      connectedPeaceful.push({ locationId: dest.id, zoneId: null });
    }
  }

  return { sameLocation, connectedPeaceful };
}

/**
 * Maximum number of free-roaming NPCs allowed in a given scene based on its
 * physical walkable area (and tile footprint for scrollable multi-tile districts).
 */
export function getSceneRoamingLimit(
  loc: LocationDefinition | undefined,
  zoneId: string | null
): number {
  if (!loc) return 1;
  if (zoneId !== null) {
    const zone = loc.zones?.find((z) => z.id === zoneId);
    const b = zone ? getZoneBounds(zone) : DEFAULT_INTERIOR_BOUNDS;
    const area = Math.max(100, (b.maxX - b.minX) * (b.maxY - b.minY));
    if (area < 1350) return 1;
    if (area < 1900) return 2;
    return 3;
  }
  const b = getOverviewBounds(loc);
  const scale = loc.scrollableWorld
    ? Math.max(1, loc.scrollableWorld.widthScale) *
      Math.max(1, loc.scrollableWorld.heightScale)
    : 1;
  const effectiveArea = Math.max(100, (b.maxX - b.minX) * (b.maxY - b.minY)) * scale;
  if (!loc.scrollableWorld) {
    return effectiveArea < 1200 ? 2 : 3;
  }
  // Multi-tile district (e.g. 2x2 => 5, 3x2 => 7)
  return Math.max(3, Math.min(8, Math.round(scale * 1.25)));
}

/**
 * Soft total NPC occupancy cap (stationed residents + roaming visitors) per scene,
 * preventing free-roaming visitors from overcrowding small rooms that already host
 * quest givers or shopkeepers.
 */
export function getSceneTotalSoftCap(
  loc: LocationDefinition | undefined,
  zoneId: string | null
): number {
  const roamLimit = getSceneRoamingLimit(loc, zoneId);
  if (!loc || zoneId === null) {
    return roamLimit;
  }
  return roamLimit + 1;
}

function buildOrderedRoamCandidates(
  userId: number | string,
  npcId: string,
  worldSlot: number,
  home: SceneNode,
  sameLocation: readonly SceneNode[],
  connectedPeaceful: readonly SceneNode[]
): SceneNode[] {
  const roll = hashFnv1a(`${userId}:${npcId}:${worldSlot}:mode`) % 100;
  const shuffleNodes = (nodes: readonly SceneNode[], salt: string): SceneNode[] =>
    [...nodes].sort((a, b) => {
      const ha = hashFnv1a(`${userId}:${npcId}:${worldSlot}:${salt}:${sceneKey(a)}`);
      const hb = hashFnv1a(`${userId}:${npcId}:${worldSlot}:${salt}:${sceneKey(b)}`);
      return ha - hb;
    });

  const shuffledSame = shuffleNodes(sameLocation, 'same');
  const shuffledConn = shuffleNodes(connectedPeaceful, 'conn');

  let raw: SceneNode[];
  if (roll < 42) {
    raw = [home, ...shuffledSame, ...shuffledConn];
  } else if (roll < 78) {
    raw = [...shuffledSame, ...shuffledConn, home];
  } else {
    raw = [...shuffledConn, ...shuffledSame, home];
  }

  const seen = new Set<string>();
  const out: SceneNode[] = [];
  for (const node of raw) {
    const k = sceneKey(node);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(node);
    }
  }
  return out;
}

export interface ComputeNpcRuntimeParams {
  npcs: readonly NpcDefinition[];
  locations: readonly LocationDefinition[];
  locationMap: Readonly<Record<string, LocationDefinition>>;
  quests: readonly QuestDefinition[];
  heroLevel: number;
  activeQuests: readonly ActiveQuestProgressDTO[];
  completedQuestIds: readonly string[];
  dailyCompletedQuestIds: readonly string[];
  placements?: Readonly<Record<string, NpcPlacementDTO>> | null;
  homes?: Readonly<Record<string, NpcHomeDTO>> | null;
  journeys?: Readonly<Record<string, NpcJourneyDTO>> | null;
  companionIds?: readonly string[];
  nowMs: number;
  userId: number | string;
  slotMs?: number;
}

interface RoamingCandidateEntry {
  npc: NpcDefinition;
  home: ResolvedNpcHome;
  homeNode: SceneNode;
  homeLocation: LocationDefinition;
  duties: NpcDutyReason[];
  sameLocation: SceneNode[];
  connectedPeaceful: SceneNode[];
}

/**
 * Computes deterministic, server-authoritative effective positions AND physical
 * multi-scene walking routes for every NPC. NPCs never teleport: whenever their
 * roaming slot changes (or a quest/manual move records an `NpcJourneyDTO`), they
 * physically walk out through doors, across overviews/streets, and through gates.
 *
 * Also enforces:
 * - Size-based per-scene limits on free-roaming NPCs (`getSceneRoamingLimit` / `getSceneTotalSoftCap`).
 * - Quest duty locks so NPCs with available/active/turn-in quest actions stay at home unless
 *   explicitly relocated by quest conditions.
 * - Cast/story-only NPCs not stationed in base locations remain off-map unless explicitly placed.
 */
export function computeNpcRuntimeMap(
  params: ComputeNpcRuntimeParams
): Record<string, NpcRuntimeLocationDTO> {
  const {
    npcs,
    locations,
    locationMap,
    quests,
    heroLevel,
    activeQuests,
    completedQuestIds,
    dailyCompletedQuestIds,
    placements,
    homes,
    journeys,
    companionIds = [],
    nowMs,
    userId,
    slotMs = NPC_ROAM_SLOT_MS,
  } = params;

  const completedSet = new Set(completedQuestIds);
  const dailyCompletedSet = new Set(dailyCompletedQuestIds);
  const companionSet = new Set(companionIds);
  const safeSlotMs = Math.max(30_000, slotMs);

  const result: Record<string, NpcRuntimeLocationDTO> = {};
  const stationedCounts = new Map<string, number>();
  const bumpStationed = (locId: string, zoneId: string | null) => {
    const k = sceneKey({ locationId: locId, zoneId });
    stationedCounts.set(k, (stationedCounts.get(k) ?? 0) + 1);
  };

  const roamingEntries: RoamingCandidateEntry[] = [];

  for (const npc of npcs) {
    const home = resolveNpcHome(npc, homes, locationMap);
    const homeNode: SceneNode = { locationId: home.locationId, zoneId: home.zoneId };
    const homeLocation = locationMap[home.locationId];
    const rawPlacement = placements?.[npc.id];
    const validPlacement =
      rawPlacement && locationMap[rawPlacement.location_id] ? rawPlacement : undefined;
    const journey = journeys?.[npc.id];

    // Skip cast/story-only NPCs who are not stationed on any base location unless explicitly placed/homed/moving
    const isBaseWorldStationed = Boolean(
      homeLocation &&
        (homeLocation.npcIds.includes(npc.id) ||
          (homeLocation.zones ?? []).some((z) => z.npcIds.includes(npc.id)))
    );
    if (!isBaseWorldStationed && !validPlacement && !home.isOverridden && !journey) {
      continue;
    }

    const duties = evaluateNpcDuties({
      npc,
      homeLocationId: home.locationId,
      homeZoneId: home.zoneId,
      homeLocation,
      heroLevel,
      quests,
      activeQuests,
      completedQuestIds: completedSet,
      dailyCompletedQuestIds: dailyCompletedSet,
      placement: validPlacement,
      companionIds: companionSet,
    });

    const canRoam = duties.length === 0;
    const hasQuestDuty =
      duties.includes('quest_available') ||
      duties.includes('quest_turn_in') ||
      duties.includes('quest_active_target');

    // 1. Check active explicit physical journey (return home, manual move)
    // Quest placements teleport NPCs immediately into the scene without multi-location walking.
    const isQuestPlacement = validPlacement?.source === 'quest';
    const allowExplicitJourney =
      Boolean(journey) &&
      !isQuestPlacement &&
      (!hasQuestDuty ||
        Boolean(validPlacement) ||
        (journey!.to_location_id === home.locationId &&
          journey!.to_zone_id === home.zoneId));

    if (
      allowExplicitJourney &&
      journey &&
      locationMap[journey.from_location_id] &&
      locationMap[journey.to_location_id]
    ) {
      const transit = buildNpcTransitRoute(
        { locationId: journey.from_location_id, zoneId: journey.from_zone_id },
        { locationId: journey.to_location_id, zoneId: journey.to_zone_id },
        journey.started_at_ms,
        locations,
        locationMap,
        npc.id,
        true
      );
      const activeLeg = getActiveTransitLeg(transit, nowMs);
      if (transit && activeLeg) {
        result[npc.id] = {
          npc_id: npc.id,
          location_id: activeLeg.leg.location_id,
          zone_id: activeLeg.leg.zone_id,
          home_location_id: home.locationId,
          home_zone_id: home.zoneId,
          home_is_overridden: home.isOverridden,
          mode: 'in_transit',
          duties,
          can_roam: canRoam,
          greeting_override:
            validPlacement?.greeting_override ?? home.greetingOverride ?? null,
          next_move_at_ms: transit.arrives_at_ms,
          transit,
          destination_location_id: journey.to_location_id,
          destination_zone_id: journey.to_zone_id,
        };
        bumpStationed(journey.to_location_id, journey.to_zone_id);
        continue;
      }
    }

    // 2. Explicit placement (arrived)
    if (validPlacement) {
      const mode: NpcRuntimeMode =
        validPlacement.source === 'quest' ? 'quest_relocated' : 'manual_relocated';
      const pLoc = locationMap[validPlacement.location_id];
      const validZone =
        validPlacement.zone_id && pLoc?.zones?.some((z) => z.id === validPlacement.zone_id)
          ? validPlacement.zone_id
          : null;
      result[npc.id] = {
        npc_id: npc.id,
        location_id: validPlacement.location_id,
        zone_id: validZone,
        home_location_id: home.locationId,
        home_zone_id: home.zoneId,
        home_is_overridden: home.isOverridden,
        mode,
        duties,
        can_roam: false,
        greeting_override: validPlacement.greeting_override ?? home.greetingOverride ?? null,
        next_move_at_ms: null,
        transit: null,
      };
      bumpStationed(validPlacement.location_id, validZone);
      continue;
    }

    // 3. Duty-locked or non-peaceful home (arrived at base home)
    if (!canRoam || !homeLocation) {
      result[npc.id] = {
        npc_id: npc.id,
        location_id: home.locationId,
        zone_id: home.zoneId,
        home_location_id: home.locationId,
        home_zone_id: home.zoneId,
        home_is_overridden: home.isOverridden,
        mode: 'home',
        duties,
        can_roam: false,
        greeting_override: home.greetingOverride ?? null,
        next_move_at_ms: null,
        transit: null,
      };
      if (!companionSet.has(npc.id)) {
        bumpStationed(home.locationId, home.zoneId);
      }
      continue;
    }

    // 4. Eligible for free roaming — collect for size-capped world-slot assignment
    const { sameLocation, connectedPeaceful } = buildRoamingTargets(
      homeLocation,
      home.zoneId,
      locations,
      locationMap
    );
    roamingEntries.push({
      npc,
      home,
      homeNode,
      homeLocation,
      duties,
      sameLocation,
      connectedPeaceful,
    });
  }

  // Deterministic, size-capped assignment of roaming targets for a given world slot
  const assignWorldSlotTargets = (worldSlot: number): Map<string, SceneNode> => {
    const assigned = new Map<string, SceneNode>();
    const roamingCounts = new Map<string, number>();

    const prepared = roamingEntries.map((entry) => ({
      entry,
      candidates: buildOrderedRoamCandidates(
        userId,
        entry.npc.id,
        worldSlot,
        entry.homeNode,
        entry.sameLocation,
        entry.connectedPeaceful
      ),
      prio: hashFnv1a(`${userId}:${entry.npc.id}:${worldSlot}:prio`),
    }));

    // Assign NPCs preferring to stay home first so visitors see true room occupancy
    prepared.sort((a, b) => {
      const aHomeFirst =
        a.candidates[0] &&
        a.candidates[0].locationId === a.entry.homeNode.locationId &&
        a.candidates[0].zoneId === a.entry.homeNode.zoneId
          ? 0
          : 1;
      const bHomeFirst =
        b.candidates[0] &&
        b.candidates[0].locationId === b.entry.homeNode.locationId &&
        b.candidates[0].zoneId === b.entry.homeNode.zoneId
          ? 0
          : 1;
      if (aHomeFirst !== bHomeFirst) return aHomeFirst - bHomeFirst;
      return a.prio - b.prio || a.entry.npc.id.localeCompare(b.entry.npc.id);
    });

    for (const { entry, candidates } of prepared) {
      let chosen: SceneNode = entry.homeNode;
      for (const cand of candidates) {
        const key = sceneKey(cand);
        const isHomeCand =
          cand.locationId === entry.homeNode.locationId &&
          cand.zoneId === entry.homeNode.zoneId;
        const candLoc = locationMap[cand.locationId];
        const roamLimit = getSceneRoamingLimit(candLoc, cand.zoneId);
        const softCap = getSceneTotalSoftCap(candLoc, cand.zoneId);
        const curRoam = roamingCounts.get(key) ?? 0;
        const curStationed = stationedCounts.get(key) ?? 0;

        if (isHomeCand) {
          chosen = cand;
          break;
        }
        if (curRoam < roamLimit && curStationed + curRoam < softCap) {
          chosen = cand;
          break;
        }
      }
      const chosenKey = sceneKey(chosen);
      roamingCounts.set(chosenKey, (roamingCounts.get(chosenKey) ?? 0) + 1);
      assigned.set(entry.npc.id, chosen);
    }

    return assigned;
  };

  if (roamingEntries.length > 0) {
    const worldSlot = Math.floor(nowMs / safeSlotMs);
    const maxStaggerMs = Math.max(10_000, Math.floor(safeSlotMs * 0.45));

    const prevTargets = assignWorldSlotTargets(worldSlot - 1);
    const currTargets = assignWorldSlotTargets(worldSlot);

    const getDepartMs = (npcId: string, slot: number): number =>
      slot * safeSlotMs + (hashFnv1a(`${npcId}:depart:${slot}`) % maxStaggerMs);

    for (const entry of roamingEntries) {
      const { npc, home } = entry;
      const prevTarget = prevTargets.get(npc.id) ?? entry.homeNode;
      const currTarget = currTargets.get(npc.id) ?? entry.homeNode;
      const myDepartMs = getDepartMs(npc.id, worldSlot);
      const nextSlotDepartMs = getDepartMs(npc.id, worldSlot + 1);

      if (nowMs < myDepartMs) {
        // Still finishing stay at previous slot's spot before departing
        const isAtHome =
          prevTarget.locationId === home.locationId && prevTarget.zoneId === home.zoneId;
        result[npc.id] = {
          npc_id: npc.id,
          location_id: prevTarget.locationId,
          zone_id: prevTarget.zoneId,
          home_location_id: home.locationId,
          home_zone_id: home.zoneId,
          home_is_overridden: home.isOverridden,
          mode: isAtHome ? 'home' : 'roaming',
          duties: entry.duties,
          can_roam: true,
          greeting_override: home.greetingOverride ?? null,
          next_move_at_ms: myDepartMs,
          transit: null,
        };
        continue;
      }

      if (
        prevTarget.locationId !== currTarget.locationId ||
        prevTarget.zoneId !== currTarget.zoneId
      ) {
        const transit = buildNpcTransitRoute(
          prevTarget,
          currTarget,
          myDepartMs,
          locations,
          locationMap,
          npc.id,
          false
        );
        const activeLeg = getActiveTransitLeg(transit, nowMs);
        if (transit && activeLeg) {
          result[npc.id] = {
            npc_id: npc.id,
            location_id: activeLeg.leg.location_id,
            zone_id: activeLeg.leg.zone_id,
            home_location_id: home.locationId,
            home_zone_id: home.zoneId,
            home_is_overridden: home.isOverridden,
            mode: 'in_transit',
            duties: entry.duties,
            can_roam: true,
            greeting_override: home.greetingOverride ?? null,
            next_move_at_ms: Math.min(transit.arrives_at_ms, nextSlotDepartMs),
            transit,
            destination_location_id: currTarget.locationId,
            destination_zone_id: currTarget.zoneId,
          };
          continue;
        }
      }

      const isAtHome =
        currTarget.locationId === home.locationId && currTarget.zoneId === home.zoneId;
      result[npc.id] = {
        npc_id: npc.id,
        location_id: currTarget.locationId,
        zone_id: currTarget.zoneId,
        home_location_id: home.locationId,
        home_zone_id: home.zoneId,
        home_is_overridden: home.isOverridden,
        mode: isAtHome ? 'home' : 'roaming',
        duties: entry.duties,
        can_roam: true,
        greeting_override: home.greetingOverride ?? null,
        next_move_at_ms: nextSlotDepartMs,
        transit: null,
      };
    }
  }

  return result;
}
