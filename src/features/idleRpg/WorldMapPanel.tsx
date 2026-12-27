import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Compass, Lock, MapPin, Moon, ScrollText, Sun, Swords, Users, X } from 'lucide-react';
import { resolveCharacterClass } from '../../idleRpg/classes';
import { isLocationUnlocked, WORLD_MAP_IMAGE_URL } from '../../idleRpg/world';
import { areQuestPrerequisitesMet } from '../../idleRpg/quests';
import {
  RPG_LOCATION_KIND_META,
  type IdleRpgStateDTO,
  type LocationDefinition,
  type RpgLocationKind,
} from '../../types';
import { PixelHeroSprite } from './PixelSprites';
import type { EldoriaWorldView } from './useEldoriaWorld';

type MapFilter = 'all' | RpgLocationKind;

interface WorldMapPanelProps {
  state: IdleRpgStateDTO;
  world: EldoriaWorldView;
  isBusy: boolean;
  fitStage?: boolean;
  onTravel: (locationId: string) => void;
  onRest: () => void;
  onWake?: () => void;
  onOpenNpcs: () => void;
  onOpenQuests: () => void;
}

/** Crisp 16-bit pixel-art SVG marker icons distinct for towns, wilds, and dungeons. */
function PixelMapMarkerIcon({
  kind,
  locked,
  className = 'w-6 h-6',
}: {
  kind: RpgLocationKind;
  locked?: boolean;
  className?: string;
}) {
  if (locked) {
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="5" y="2" width="6" height="2" fill="#94A3B8" />
        <rect x="4" y="4" width="2" height="3" fill="#94A3B8" />
        <rect x="10" y="4" width="2" height="3" fill="#94A3B8" />
        <rect x="3" y="7" width="10" height="7" fill="#475569" />
        <rect x="4" y="8" width="8" height="5" fill="#64748B" />
        <rect x="7" y="9" width="2" height="3" fill="#0F172A" />
      </svg>
    );
  }

  if (kind === 'town') {
    // Stone citadel battlements + warm golden banner
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="7" y="1" width="1" height="4" fill="#FDE68A" />
        <rect x="8" y="1" width="3" height="2" fill="#4ADE80" />
        <rect x="2" y="5" width="2" height="2" fill="#E2E8F0" />
        <rect x="6" y="5" width="4" height="2" fill="#E2E8F0" />
        <rect x="12" y="5" width="2" height="2" fill="#E2E8F0" />
        <rect x="2" y="7" width="12" height="7" fill="#CBD5E1" />
        <rect x="3" y="8" width="10" height="5" fill="#94A3B8" />
        <rect x="6" y="10" width="4" height="4" fill="#451A03" />
        <rect x="7" y="11" width="2" height="3" fill="#D4A853" />
        <rect x="4" y="9" width="1" height="2" fill="#FEF08A" />
        <rect x="11" y="9" width="1" height="2" fill="#FEF08A" />
      </svg>
    );
  }

  if (kind === 'dungeon') {
    // Obsidian dungeon archway + glowing crimson eyes / skull keystone
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="3" y="2" width="10" height="2" fill="#64748B" />
        <rect x="2" y="4" width="12" height="10" fill="#334155" />
        <rect x="4" y="5" width="8" height="9" fill="#0F172A" />
        <rect x="5" y="4" width="6" height="2" fill="#475569" />
        {/* Glowing crimson runes / skull eyes inside dungeon gate */}
        <rect x="6" y="7" width="4" height="3" fill="#E2E8F0" />
        <rect x="6" y="8" width="1" height="1" fill="#F43F5E" />
        <rect x="9" y="8" width="1" height="1" fill="#F43F5E" />
        <rect x="7" y="10" width="2" height="1" fill="#94A3B8" />
        <rect x="2" y="13" width="3" height="1" fill="#FB7185" />
        <rect x="11" y="13" width="3" height="1" fill="#FB7185" />
      </svg>
    );
  }

  // Wilds / Hostile exploration location: crossed swords over emerald pine crest
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="6" y="2" width="4" height="3" fill="#22C55E" />
      <rect x="4" y="5" width="8" height="4" fill="#15803D" />
      <rect x="7" y="9" width="2" height="5" fill="#78350F" />
      {/* Crossed amber blades */}
      <rect x="2" y="3" width="2" height="2" fill="#FDE68A" />
      <rect x="4" y="5" width="2" height="2" fill="#F8FAFC" />
      <rect x="12" y="3" width="2" height="2" fill="#FDE68A" />
      <rect x="10" y="5" width="2" height="2" fill="#F8FAFC" />
      <rect x="7" y="7" width="2" height="2" fill="#FBBF24" />
      <rect x="4" y="9" width="2" height="2" fill="#D4A853" />
      <rect x="10" y="9" width="2" height="2" fill="#D4A853" />
    </svg>
  );
}

/** Breadth-first shortest route between two locations along connected trails. */
function findTrailPath(
  locationMap: Record<string, LocationDefinition>,
  fromId: string,
  toId: string
): string[] {
  if (fromId === toId) return [fromId];
  const queue: string[][] = [[fromId]];
  const visited = new Set<string>([fromId]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const last = path[path.length - 1];
    const loc = locationMap[last];
    if (!loc) continue;

    for (const nextId of loc.connectedLocationIds) {
      if (nextId === toId) return [...path, nextId];
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push([...path, nextId]);
      }
    }
  }
  return [];
}

function formatSleepDurationShort(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h} ч ${m} мин`;
  if (h > 0) return `${h} ч`;
  return `${m} мин`;
}

export function WorldMapPanel({
  state,
  world,
  isBusy,
  fitStage = false,
  onTravel,
  onRest,
  onWake,
  onOpenNpcs,
  onOpenQuests,
}: WorldMapPanelProps) {
  const { hero } = state;
  const sleepDurationLabel = formatSleepDurationShort(state.fatigue_settings.sleep_duration_minutes);
  const needsSleep = hero.fatigue > 0 || hero.hp < hero.max_hp;
  const [filter, setFilter] = useState<MapFilter>('all');
  const [inspectedLocId, setInspectedLocId] = useState<string | null>(null);
  const [mapImageFailed, setMapImageFailed] = useState<boolean>(false);

  // Close point popup after traveling to a new location
  useEffect(() => {
    setInspectedLocId(null);
  }, [hero.location_id]);

  const visibleLocations = useMemo(() => {
    const completedSet = new Set(state.completed_quest_ids);
    return world.locations.filter(
      (loc) =>
        loc.id === hero.location_id ||
        isLocationUnlocked(loc, completedSet, hero.castle_visited, hero.castle_unlocked)
    );
  }, [
    world.locations,
    state.completed_quest_ids,
    hero.location_id,
    hero.castle_visited,
    hero.castle_unlocked,
  ]);

  const visibleLocationMap = useMemo<Record<string, LocationDefinition>>(() => {
    const map: Record<string, LocationDefinition> = {};
    for (const loc of visibleLocations) {
      map[loc.id] = loc;
    }
    return map;
  }, [visibleLocations]);

  const inspectedLoc: LocationDefinition | null = useMemo(
    () => (inspectedLocId ? visibleLocationMap[inspectedLocId] ?? null : null),
    [inspectedLocId, visibleLocationMap]
  );

  // Deduplicated undirected trail segments between visible connected locations
  const trailSegments = useMemo(() => {
    const seen = new Set<string>();
    const edges: Array<{ from: LocationDefinition; to: LocationDefinition; key: string }> = [];
    for (const loc of visibleLocations) {
      for (const targetId of loc.connectedLocationIds) {
        const target = visibleLocationMap[targetId];
        if (!target) continue;
        const edgeKey = [loc.id, target.id].sort().join('__');
        if (seen.has(edgeKey)) continue;
        seen.add(edgeKey);
        edges.push({ from: loc, to: target, key: edgeKey });
      }
    }
    return edges;
  }, [visibleLocations, visibleLocationMap]);

  // Highlighted route edge keys from current hero location to inspected destination
  const highlightedEdgeKeys = useMemo(() => {
    const targetId = inspectedLoc?.id ?? hero.location_id;
    const path = findTrailPath(visibleLocationMap, hero.location_id, targetId);
    const keys = new Set<string>();
    for (let i = 0; i < path.length - 1; i++) {
      keys.add([path[i], path[i + 1]].sort().join('__'));
    }
    return keys;
  }, [visibleLocationMap, hero.location_id, inspectedLoc?.id]);

  // Quest badges per location: available NPC quests to accept OR active objective target
  const questSignalsByLoc = useMemo(() => {
    const signals: Record<string, { availableToAccept: number; activeObjective: number }> = {};
    const activeIds = new Set(state.active_quests.map((q) => q.quest_id));
    const doneIds = new Set([...state.completed_quest_ids, ...state.daily_completed_quest_ids]);
    const npcRuntime = state.npc_runtime;
    const resolveNpcLocId = (npcId: string): string | null =>
      npcRuntime?.[npcId]?.location_id ?? world.npcMap[npcId]?.locationId ?? null;

    for (const loc of visibleLocations) {
      signals[loc.id] = { availableToAccept: 0, activeObjective: 0 };
    }

    for (const quest of world.quests) {
      const prereqMet = areQuestPrerequisitesMet(quest, doneIds);
      if (
        !activeIds.has(quest.id) &&
        !doneIds.has(quest.id) &&
        prereqMet &&
        hero.level >= quest.minLevel
      ) {
        const giverLocId = (quest.npcId ? resolveNpcLocId(quest.npcId) : null) ?? quest.locationId;
        if (signals[giverLocId]) {
          signals[giverLocId].availableToAccept += 1;
        }
      }
    }

    for (const active of state.active_quests) {
      const def = world.questMap[active.quest_id];
      if (!def) continue;
      if (
        def.requiredBattleLocationId &&
        active.kills_done < active.kills_required &&
        signals[def.requiredBattleLocationId]
      ) {
        signals[def.requiredBattleLocationId].activeObjective += 1;
      }
      if (
        def.requiredVisitLocationId &&
        !(active.visited_location_ids ?? []).includes(def.requiredVisitLocationId) &&
        signals[def.requiredVisitLocationId]
      ) {
        signals[def.requiredVisitLocationId].activeObjective += 1;
      }
      if (
        def.requiredTalkNpcId &&
        !(active.talked_npc_ids ?? []).includes(def.requiredTalkNpcId)
      ) {
        const talkLocId = resolveNpcLocId(def.requiredTalkNpcId);
        if (talkLocId && signals[talkLocId]) {
          signals[talkLocId].activeObjective += 1;
        }
      }
      const stage = def.stages[active.stage_id];
      if (stage?.requiredLocationId && signals[stage.requiredLocationId]) {
        signals[stage.requiredLocationId].activeObjective += 1;
      }
      if (stage?.requiredNpcId) {
        const stageLocId = resolveNpcLocId(stage.requiredNpcId);
        if (stageLocId && signals[stageLocId]) {
          signals[stageLocId].activeObjective += 1;
        }
      }
    }
    return signals;
  }, [
    hero.level,
    state.active_quests,
    state.completed_quest_ids,
    state.daily_completed_quest_ids,
    state.npc_runtime,
    visibleLocations,
    world.npcMap,
    world.questMap,
    world.quests,
  ]);

  const countsByKind = useMemo(() => {
    const counts: Record<RpgLocationKind, number> = { town: 0, wilds: 0, dungeon: 0 };
    for (const loc of visibleLocations) {
      counts[loc.locationKind] += 1;
    }
    return counts;
  }, [visibleLocations]);

  const npcsByLocationId = useMemo(() => {
    const byLoc: Record<string, typeof world.npcs> = {};
    const npcRuntime = state.npc_runtime;
    for (const npc of world.npcs) {
      const resolvedLocId = npcRuntime?.[npc.id]?.location_id ?? npc.locationId;
      if (!byLoc[resolvedLocId]) {
        byLoc[resolvedLocId] = [];
      }
      byLoc[resolvedLocId].push(npc);
    }
    return byLoc;
  }, [state.npc_runtime, world.npcs]);

  const isSelectedHere = inspectedLoc ? inspectedLoc.id === hero.location_id : false;
  const isSelectedLocked = inspectedLoc ? hero.level < inspectedLoc.minLevel : false;
  const selectedKindMeta = inspectedLoc ? RPG_LOCATION_KIND_META[inspectedLoc.locationKind] : null;
  const selectedEnemies = inspectedLoc
    ? inspectedLoc.enemyIds
        .map((id) => world.enemyMap[id])
        .filter((e): e is NonNullable<typeof e> => Boolean(e))
    : [];
  const selectedNpcs = inspectedLoc ? (npcsByLocationId[inspectedLoc.id] ?? []) : [];
  const selectedQuestSignal = inspectedLoc ? questSignalsByLoc[inspectedLoc.id] : undefined;
  const dockCardOnLeft = (inspectedLoc?.mapPosition.x ?? 0) >= 52;

  return (
    <section
      className={
        fitStage
          ? 'h-full w-full flex flex-col bg-[#0E1119] overflow-hidden'
          : 'rounded-2xl border border-white/[0.09] bg-[#14141A] overflow-hidden flex flex-col'
      }
    >
      {/* Compact Filter & Legend Bar */}
      <div
        className={`border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 shrink-0 ${
          fitStage ? 'px-3 sm:px-4 py-1.5 bg-[#0D0E14]' : 'px-4 sm:px-5 py-3 bg-[#14141A]'
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          {!fitStage && (
            <div className="flex items-center gap-2 min-w-0 mr-1">
              <Compass className="w-4 h-4 text-[#D4A853] shrink-0" />
              <h2 className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
                Карта Элдории
              </h2>
            </div>
          )}

          <div
            role="group"
            aria-label="Фильтр маркеров на карте"
            className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-[#0B0B0E]/85 border border-white/[0.08]"
          >
            {(
              [
                ['all', `Все (${visibleLocations.length})`],
                ['town', `${RPG_LOCATION_KIND_META.town.pluralLabel} (${countsByKind.town})`],
                ['wilds', `${RPG_LOCATION_KIND_META.wilds.pluralLabel} (${countsByKind.wilds})`],
                ['dungeon', `${RPG_LOCATION_KIND_META.dungeon.pluralLabel} (${countsByKind.dungeon})`],
              ] as const
            ).map(([key, label]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                      : 'text-[#B5B0A6] hover:text-[#F5F3EE] hover:bg-white/[0.05]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="hidden md:flex items-center gap-3 text-[11px] text-[#A8A399]">
          <span className="inline-flex items-center gap-1">
            <PixelMapMarkerIcon kind="town" className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[#4ADE80]">Город</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <PixelMapMarkerIcon kind="wilds" className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[#FBBF24]">Локация</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <PixelMapMarkerIcon kind="dungeon" className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[#FB7185]">Подземелье</span>
          </span>
        </div>
      </div>

      {/* Interactive Pixel-Art World Map Canvas (Fits Stage Bounds) */}
      <div
        onClick={() => setInspectedLocId(null)}
        className={`relative w-full overflow-hidden bg-[#10203F] select-none ${
          fitStage ? 'flex-1 min-h-0' : 'aspect-[16/9]'
        }`}
      >
        {!mapImageFailed ? (
          <img
            src={WORLD_MAP_IMAGE_URL}
            alt="Интерактивная пиксельная карта мира Элдории"
            referrerPolicy="no-referrer"
            onError={() => setMapImageFailed(true)}
            className="w-full h-full object-cover"
            style={{ imageRendering: 'pixelated' }}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#13294B] via-[#1C3B34] to-[#3B1F1A]" />
        )}

        {/* Subtle Cartographic Vignette */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, transparent 62%, rgba(8, 10, 18, 0.55) 100%)',
          }}
        />

        {/* Crisp Pixel Compass Rose in Top-Left Ocean Corner */}
        <div
          aria-hidden="true"
          className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 pointer-events-none opacity-85"
        >
          <svg
            viewBox="0 0 24 24"
            shapeRendering="crispEdges"
            className="w-8 h-8 sm:w-10 sm:h-10 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
          >
            <rect x="11" y="2" width="2" height="20" fill="#D4A853" />
            <rect x="2" y="11" width="20" height="2" fill="#D4A853" />
            <rect x="9" y="9" width="6" height="6" fill="#0B0B0E" />
            <rect x="10" y="10" width="4" height="4" fill="#FDE68A" />
            <rect x="11" y="3" width="2" height="4" fill="#FEF9C3" />
          </svg>
        </div>

        {/* SVG Cartographic Trails Connecting Locations */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {trailSegments.map(({ from, to, key }) => {
            const isHighlighted = highlightedEdgeKeys.has(key);
            return (
              <g key={key}>
                <line
                  x1={from.mapPosition.x}
                  y1={from.mapPosition.y}
                  x2={to.mapPosition.x}
                  y2={to.mapPosition.y}
                  stroke="#0B0B0E"
                  strokeOpacity={isHighlighted ? 0.85 : 0.55}
                  strokeWidth={isHighlighted ? 1.3 : 0.85}
                  strokeDasharray="1.8 1.6"
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1={from.mapPosition.x}
                  y1={from.mapPosition.y}
                  x2={to.mapPosition.x}
                  y2={to.mapPosition.y}
                  stroke={isHighlighted ? '#FBBF24' : '#F5E7C6'}
                  strokeOpacity={isHighlighted ? 0.98 : 0.62}
                  strokeWidth={isHighlighted ? 0.8 : 0.45}
                  strokeDasharray="1.8 1.6"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
        </svg>

        {/* Interactive Visual Markers for Towns, Locations & Dungeons */}
        {visibleLocations.map((loc) => {
          const isHere = loc.id === hero.location_id;
          const isSelected = loc.id === inspectedLoc?.id;
          const locked = hero.level < loc.minLevel;
          const matchesFilter = filter === 'all' || filter === loc.locationKind;
          const kindMeta = RPG_LOCATION_KIND_META[loc.locationKind];
          const questSignal = questSignalsByLoc[loc.id];
          const hasQuestCue =
            !locked &&
            ((questSignal?.availableToAccept ?? 0) > 0 || (questSignal?.activeObjective ?? 0) > 0);

          const borderTone = isSelected
            ? 'border-[#FBBF24] bg-[#0B0B0E]/95 shadow-[0_0_0_2px_rgba(251,191,36,0.45),0_8px_18px_rgba(0,0,0,0.85)]'
            : locked
              ? 'border-[#64748B]/70 bg-[#0B0B0E]/85'
              : loc.locationKind === 'town'
                ? 'border-[#4ADE80]/80 bg-[#0B1710]/90 hover:border-[#86EFAC]'
                : loc.locationKind === 'dungeon'
                  ? 'border-[#FB7185]/85 bg-[#1B0D12]/92 hover:border-[#FDA4AF]'
                  : 'border-[#FBBF24]/80 bg-[#1A150A]/90 hover:border-[#FDE68A]';

          return (
            <button
              key={loc.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setInspectedLocId((prev) => (prev === loc.id ? null : loc.id));
              }}
              aria-pressed={isSelected}
              aria-label={`${loc.name} — ${kindMeta.label}, уровень ${loc.minLevel}+${
                isHere ? ', вы находитесь здесь' : ''
              }${locked ? ', заблокировано' : ''}`}
              style={{
                left: `${loc.mapPosition.x}%`,
                top: `${loc.mapPosition.y}%`,
              }}
              className={`group absolute -translate-x-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex flex-col items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] rounded-lg transition-[transform,opacity] duration-150 cursor-pointer ${
                isSelected ? 'z-30 scale-105' : isHere ? 'z-20' : 'z-10 hover:scale-105'
              } ${matchesFilter ? 'opacity-100' : 'opacity-30 hover:opacity-75'}`}
            >
              {/* Current Hero Pixel Sprite perched beside active location */}
              {isHere && (
                <div
                  title={`${hero.character_name ? `${hero.character_name} · ` : ''}${hero.class_info.name} (вы здесь)`}
                  className="absolute -top-8 sm:-top-10 -left-5 sm:-left-6 pointer-events-none drop-shadow-[0_5px_10px_rgba(0,0,0,0.95)]"
                >
                  <PixelHeroSprite
                    classId={hero.class_id}
                    gender={hero.gender}
                    className="w-10 h-10 sm:w-12 sm:h-12 animate-bounce [animation-duration:2.2s]"
                  />
                </div>
              )}

              {/* Marker Emblem Box */}
              <div
                className={`relative w-8 h-8 sm:w-10 sm:h-10 rounded-lg border-2 flex items-center justify-center transition-colors ${borderTone}`}
              >
                <PixelMapMarkerIcon
                  kind={loc.locationKind}
                  locked={locked}
                  className="w-5 h-5 sm:w-6 sm:h-6"
                />

                {/* Quest Exclamation or Active Hunt Badge */}
                {hasQuestCue && (
                  <span
                    title={
                      (questSignal?.activeObjective ?? 0) > 0
                        ? 'Цель активного задания'
                        : 'Доступно задание у NPC'
                    }
                    className="absolute -top-2 -right-2 w-4 h-4 sm:w-5 sm:h-5 rounded bg-[#D4A853] border border-[#0B0B0E] text-[#0B0B0E] font-mono text-[10px] sm:text-xs font-bold flex items-center justify-center shadow"
                  >
                    {(questSignal?.activeObjective ?? 0) > 0 ? '⚔' : '!'}
                  </span>
                )}
              </div>

              {/* High-Contrast Location Label */}
              <span
                className={`mt-1 px-1.5 py-0.5 rounded bg-[#0B0B0E]/90 border text-[10px] sm:text-[11px] font-semibold leading-tight whitespace-nowrap shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
                  isSelected
                    ? 'border-[#FBBF24]/80 text-[#FEF3C7]'
                    : locked
                      ? 'border-white/15 text-[#94A3B8]'
                      : 'border-white/20 text-[#F5F3EE]'
                }`}
              >
                {loc.name}
                {locked ? ` · Ур.${loc.minLevel}+` : ''}
              </span>
            </button>
          );
        })}

        {/* Bottom Hint When No Location Point Is Opened */}
        {!inspectedLoc && (
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-lg bg-[#0B0B0E]/82 border border-white/12 text-[11px] text-[#C7C2B8] whitespace-nowrap shadow-[0_4px_14px_rgba(0,0,0,0.75)]">
            Нажмите на точку на карте, чтобы открыть описание и отправиться
          </div>
        )}

        {/* FLOATING LOCATION MENU CARD DIRECTLY OVER THE MAP */}
        {inspectedLoc && selectedKindMeta && (
          <div
            className={`absolute inset-y-2.5 z-40 pointer-events-none flex items-center ${
              dockCardOnLeft
                ? 'left-2.5 right-2.5 sm:right-auto sm:left-3 sm:w-[340px]'
                : 'left-2.5 right-2.5 sm:left-auto sm:right-3 sm:w-[340px]'
            }`}
          >
            <div
              role="dialog"
              aria-label={`Локация: ${inspectedLoc.name}`}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto w-full max-h-full rounded-xl border border-[#D4A853]/55 bg-[#0E0F16]/96 backdrop-blur-md shadow-[0_18px_48px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col"
            >
              {/* Compact Art Banner */}
              <div className="relative h-20 sm:h-24 shrink-0 overflow-hidden bg-[#0B0B0E]">
                <img
                  src={inspectedLoc.backdropUrl}
                  alt={inspectedLoc.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  style={{ imageRendering: 'pixelated' }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0E0F16] via-black/30 to-black/25" />

                <button
                  type="button"
                  onClick={() => setInspectedLocId(null)}
                  aria-label="Закрыть описание точки"
                  className="absolute top-2 right-2 p-1 rounded-lg bg-[#0B0B0E]/80 hover:bg-[#191B26] border border-white/15 text-[#D0CBC0] hover:text-[#F5F3EE] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className={selectedKindMeta.textClass}>{selectedKindMeta.label}</span>
                  <div className="flex items-center gap-2">
                    {isSelectedHere && (
                      <span className="inline-flex items-center gap-1 text-[#D4A853]">
                        <MapPin className="w-3 h-3" />
                        Вы здесь
                      </span>
                    )}
                    <span className="font-mono tabular-nums text-[#E5E0D5]">
                      Ур. {inspectedLoc.minLevel}+
                    </span>
                  </div>
                </div>
              </div>

              {/* Scrollable Description & Details */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-3.5 space-y-2">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE] leading-snug">
                    {inspectedLoc.name}
                  </h3>
                  <div className="text-[11px] text-[#9A968E] mt-0.5">
                    {inspectedLoc.type === 'peaceful'
                      ? `Безопасная зона · +${inspectedLoc.peacefulGoldPerTick ?? 4} з./ход`
                      : `Автобой · Реком. ур. ${inspectedLoc.recommendedLevel}`}
                  </div>
                </div>

                <p className="text-xs text-[#D0CBC0] leading-relaxed">{inspectedLoc.description}</p>

                <div className="text-[11px] text-[#B5B0A6] space-y-1 pt-0.5">
                  {inspectedLoc.type === 'peaceful' ? (
                    selectedNpcs.length > 0 && (
                      <div className="flex items-start gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#4ADE80] shrink-0 mt-0.5" />
                        <span>
                          Наставники:{' '}
                          {selectedNpcs
                            .map((npc) => {
                              const cls = resolveCharacterClass(
                                world.getEquipmentByIds(npc.equippedIds)
                              );
                              return `${npc.name} (${cls.name})`;
                            })
                            .join(', ')}
                        </span>
                      </div>
                    )
                  ) : (
                    selectedEnemies.length > 0 && (
                      <div className="flex items-start gap-1.5">
                        <Swords className="w-3.5 h-3.5 text-[#FB923C] shrink-0 mt-0.5" />
                        <span>
                          Противники:{' '}
                          {selectedEnemies
                            .map((e) => `${e.name}${e.isBoss ? ' (Босс)' : ''}`)
                            .join(', ')}
                        </span>
                      </div>
                    )
                  )}

                  {!isSelectedLocked && (selectedQuestSignal?.availableToAccept ?? 0) > 0 && (
                    <div className="flex items-center gap-1.5 text-[#E5BC6B]">
                      <ScrollText className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Новых заданий у NPC: {selectedQuestSignal?.availableToAccept}
                      </span>
                    </div>
                  )}

                  {!isSelectedLocked && (selectedQuestSignal?.activeObjective ?? 0) > 0 && (
                    <div className="flex items-center gap-1.5 text-[#FDBA74]">
                      <ScrollText className="w-3.5 h-3.5 shrink-0" />
                      <span>Здесь проходит цель активного задания</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Pinned Action Bar (Travel / Rest / NPCs / Quests) */}
              <div className="px-3 sm:px-3.5 py-2.5 border-t border-white/[0.08] bg-[#0B0C11]/92 flex flex-wrap items-center justify-end gap-2 shrink-0">
                {isSelectedHere && inspectedLoc.type === 'peaceful' && !hero.is_sleeping && needsSleep && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onRest}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-[#08121E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Спать ({sleepDurationLabel})</span>
                  </button>
                )}

                {isSelectedHere && inspectedLoc.type === 'peaceful' && hero.is_sleeping && (
                  onWake ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onWake}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>Проснуться</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/10 text-xs font-medium text-sky-200 whitespace-nowrap">
                      <Moon className="w-3.5 h-3.5" />
                      <span>Герой спит…</span>
                    </span>
                  )
                )}

                {isSelectedHere && inspectedLoc.type === 'peaceful' && (
                  <button
                    type="button"
                    disabled={hero.is_sleeping}
                    onClick={onOpenNpcs}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-medium text-[#F5F3EE] whitespace-nowrap cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>К NPC и лавке</span>
                  </button>
                )}

                {((selectedQuestSignal?.activeObjective ?? 0) > 0 ||
                  (isSelectedHere && (selectedQuestSignal?.availableToAccept ?? 0) > 0)) && (
                  <button
                    type="button"
                    onClick={onOpenQuests}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/12 hover:bg-[#D4A853]/22 text-xs font-medium text-[#E5BC6B] whitespace-nowrap cursor-pointer"
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    <span>Задания</span>
                  </button>
                )}

                {!isSelectedHere && (() => {
                  const blockedBySleep = hero.is_sleeping;
                  const blockedByExhaustion = hero.is_exhausted && inspectedLoc.type !== 'peaceful';
                  const travelDisabled =
                    isBusy || isSelectedLocked || blockedBySleep || blockedByExhaustion;
                  return (
                    <button
                      type="button"
                      disabled={travelDisabled}
                      onClick={() => onTravel(inspectedLoc.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {isSelectedLocked ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Нужен ур. {inspectedLoc.minLevel}</span>
                        </>
                      ) : blockedBySleep ? (
                        <>
                          <Moon className="w-3.5 h-3.5" />
                          <span>Герой спит</span>
                        </>
                      ) : blockedByExhaustion ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Нужен сон в городе</span>
                        </>
                      ) : hero.is_exhausted && inspectedLoc.type === 'peaceful' ? (
                        <>
                          <Moon className="w-3.5 h-3.5" />
                          <span>В город (лечь спать)</span>
                        </>
                      ) : (
                        <>
                          <span>Отправиться</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  );
                })()}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
