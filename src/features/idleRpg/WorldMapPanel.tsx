import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Compass, Heart, Lock, MapPin, ScrollText, Swords, Users } from 'lucide-react';
import { resolveCharacterClass } from '../../idleRpg/classes';
import { getEquipmentByIds } from '../../idleRpg/equipment';
import { RPG_QUEST_LIST } from '../../idleRpg/quests';
import {
  getLocationById,
  RPG_ENEMY_MAP,
  RPG_LOCATION_LIST,
  RPG_LOCATION_MAP,
  RPG_NPC_MAP,
  WORLD_MAP_IMAGE_URL,
} from '../../idleRpg/world';
import {
  RPG_LOCATION_KIND_META,
  type IdleRpgStateDTO,
  type LocationDefinition,
  type RpgLocationKind,
} from '../../types';
import { PixelHeroSprite } from './PixelSprites';

type MapFilter = 'all' | RpgLocationKind;

interface WorldMapPanelProps {
  state: IdleRpgStateDTO;
  isBusy: boolean;
  onTravel: (locationId: string) => void;
  onRest: () => void;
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
function findTrailPath(fromId: string, toId: string): string[] {
  if (fromId === toId) return [fromId];
  const queue: string[][] = [[fromId]];
  const visited = new Set<string>([fromId]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const last = path[path.length - 1];
    const loc = RPG_LOCATION_MAP[last];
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

export function WorldMapPanel({
  state,
  isBusy,
  onTravel,
  onRest,
  onOpenNpcs,
  onOpenQuests,
}: WorldMapPanelProps) {
  const { hero } = state;
  const [filter, setFilter] = useState<MapFilter>('all');
  const [selectedLocId, setSelectedLocId] = useState<string>(hero.location_id);
  const [mapImageFailed, setMapImageFailed] = useState<boolean>(false);

  // Sync inspector to hero's new location immediately after traveling
  useEffect(() => {
    setSelectedLocId(hero.location_id);
  }, [hero.location_id]);

  const selectedLoc: LocationDefinition =
    getLocationById(selectedLocId) ?? getLocationById(hero.location_id) ?? RPG_LOCATION_LIST[0];

  // Deduplicated undirected trail segments between connected locations
  const trailSegments = useMemo(() => {
    const seen = new Set<string>();
    const edges: Array<{ from: LocationDefinition; to: LocationDefinition; key: string }> = [];
    for (const loc of RPG_LOCATION_LIST) {
      for (const targetId of loc.connectedLocationIds) {
        const target = RPG_LOCATION_MAP[targetId];
        if (!target) continue;
        const edgeKey = [loc.id, target.id].sort().join('__');
        if (seen.has(edgeKey)) continue;
        seen.add(edgeKey);
        edges.push({ from: loc, to: target, key: edgeKey });
      }
    }
    return edges;
  }, []);

  // Highlighted route edge keys from current hero location to selected destination
  const highlightedEdgeKeys = useMemo(() => {
    const path = findTrailPath(hero.location_id, selectedLoc.id);
    const keys = new Set<string>();
    for (let i = 0; i < path.length - 1; i++) {
      keys.add([path[i], path[i + 1]].sort().join('__'));
    }
    return keys;
  }, [hero.location_id, selectedLoc.id]);

  // Quest badges per location: available NPC quests to accept OR active combat target
  const questSignalsByLoc = useMemo(() => {
    const signals: Record<string, { availableToAccept: number; activeObjective: number }> = {};
    const activeIds = new Set(state.active_quests.map((q) => q.quest_id));
    const doneIds = new Set([...state.completed_quest_ids, ...state.daily_completed_quest_ids]);

    for (const loc of RPG_LOCATION_LIST) {
      signals[loc.id] = { availableToAccept: 0, activeObjective: 0 };
    }

    for (const quest of RPG_QUEST_LIST) {
      if (!activeIds.has(quest.id) && !doneIds.has(quest.id) && hero.level >= quest.minLevel) {
        if (signals[quest.locationId]) {
          signals[quest.locationId].availableToAccept += 1;
        }
      }
    }

    for (const active of state.active_quests) {
      const def = RPG_QUEST_LIST.find((q) => q.id === active.quest_id);
      if (
        def?.requiredBattleLocationId &&
        active.kills_done < active.kills_required &&
        signals[def.requiredBattleLocationId]
      ) {
        signals[def.requiredBattleLocationId].activeObjective += 1;
      }
    }
    return signals;
  }, [hero.level, state.active_quests, state.completed_quest_ids, state.daily_completed_quest_ids]);

  const countsByKind = useMemo(() => {
    const counts: Record<RpgLocationKind, number> = { town: 0, wilds: 0, dungeon: 0 };
    for (const loc of RPG_LOCATION_LIST) {
      counts[loc.locationKind] += 1;
    }
    return counts;
  }, []);

  const isSelectedHere = selectedLoc.id === hero.location_id;
  const isSelectedLocked = hero.level < selectedLoc.minLevel;
  const selectedKindMeta = RPG_LOCATION_KIND_META[selectedLoc.locationKind];
  const selectedEnemies = selectedLoc.enemyIds
    .map((id) => RPG_ENEMY_MAP[id])
    .filter((e): e is NonNullable<typeof e> => Boolean(e));
  const selectedNpcs = selectedLoc.npcIds
    .map((id) => RPG_NPC_MAP[id])
    .filter((n): n is NonNullable<typeof n> => Boolean(n));
  const selectedQuestSignal = questSignalsByLoc[selectedLoc.id];

  return (
    <section className="rounded-2xl border border-white/[0.09] bg-[#14141A] overflow-hidden">
      {/* Map Header & Interactive Kind Filter Controls */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-[#D4A853] shrink-0" />
          <h2 className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
            Карта Элдории
          </h2>
        </div>

        <div
          role="group"
          aria-label="Фильтр маркеров на карте"
          className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0B0E]/80 border border-white/[0.08]"
        >
          {(
            [
              ['all', `Все (${RPG_LOCATION_LIST.length})`],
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
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

      {/* Interactive 16:9 Pixel-Art World Map Canvas */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#10203F] select-none">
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
          className="absolute top-2.5 left-2.5 sm:top-3.5 sm:left-3.5 pointer-events-none opacity-85"
        >
          <svg
            viewBox="0 0 24 24"
            shapeRendering="crispEdges"
            className="w-9 h-9 sm:w-11 sm:h-11 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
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
                {/* Dark backing stroke for strong legibility over bright grass or lava */}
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
        {RPG_LOCATION_LIST.map((loc) => {
          const isHere = loc.id === hero.location_id;
          const isSelected = loc.id === selectedLoc.id;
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
              onClick={() => setSelectedLocId(loc.id)}
              aria-pressed={isSelected}
              aria-label={`${loc.name} — ${kindMeta.label}, уровень ${loc.minLevel}+${
                isHere ? ', вы находитесь здесь' : ''
              }${locked ? ', заблокировано' : ''}`}
              style={{
                left: `${loc.mapPosition.x}%`,
                top: `${loc.mapPosition.y}%`,
              }}
              className={`group absolute -translate-x-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex flex-col items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] rounded-lg transition-[transform,opacity] duration-150 cursor-pointer ${
                isSelected ? 'z-30 scale-105' : isHere ? 'z-20' : 'z-10 hover:scale-105'
              } ${matchesFilter ? 'opacity-100' : 'opacity-30 hover:opacity-75'}`}
            >
              {/* Current Hero Pixel Sprite perched beside active location */}
              {isHere && (
                <div
                  title={`${hero.character_name ? `${hero.character_name} · ` : ''}${hero.class_info.name} (вы здесь)`}
                  className="absolute -top-9 sm:-top-11 -left-6 sm:-left-7 pointer-events-none drop-shadow-[0_5px_10px_rgba(0,0,0,0.95)]"
                >
                  <PixelHeroSprite
                    classId={hero.class_id}
                    gender={hero.gender}
                    className="w-11 h-11 sm:w-14 sm:h-14 animate-bounce [animation-duration:2.2s]"
                  />
                </div>
              )}

              {/* Marker Emblem Box */}
              <div
                className={`relative w-9 h-9 sm:w-11 sm:h-11 rounded-lg border-2 flex items-center justify-center transition-colors ${borderTone}`}
              >
                <PixelMapMarkerIcon
                  kind={loc.locationKind}
                  locked={locked}
                  className="w-5 h-5 sm:w-7 sm:h-7"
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
      </div>

      {/* Compact Unboxed Cartographic Legend */}
      <div className="px-4 sm:px-5 py-2.5 bg-[#0F1016] border-t border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 text-[11px] sm:text-xs text-[#A8A399]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <PixelMapMarkerIcon kind="town" className="w-4 h-4 shrink-0" />
            <span className="text-[#4ADE80]">Мирный город</span>
          </span>
          <span aria-hidden="true" className="text-white/15">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <PixelMapMarkerIcon kind="wilds" className="w-4 h-4 shrink-0" />
            <span className="text-[#FBBF24]">Локация</span>
          </span>
          <span aria-hidden="true" className="text-white/15">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <PixelMapMarkerIcon kind="dungeon" className="w-4 h-4 shrink-0" />
            <span className="text-[#FB7185]">Подземелье</span>
          </span>
        </div>
        <span className="text-[#8E8A82]">Нажмите на маркер, чтобы выбрать маршрут</span>
      </div>

      {/* Selected Location Inspector & Fast Travel Controls */}
      <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
        <div className="sm:col-span-4 relative rounded-xl overflow-hidden bg-[#0B0B0E] border border-white/[0.08] min-h-[132px]">
          <img
            src={selectedLoc.backdropUrl}
            alt={selectedLoc.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
            style={{ imageRendering: 'pixelated' }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-semibold">
            <span className={selectedKindMeta.textClass}>{selectedKindMeta.label}</span>
            <span className="font-mono tabular-nums text-[#E5E0D5]">
              Ур. {selectedLoc.minLevel}+
            </span>
          </div>
        </div>

        <div className="sm:col-span-8 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#F5F3EE] leading-snug">
                  {selectedLoc.name}
                </h3>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9A968E] mt-0.5">
                  <span className={selectedKindMeta.textClass}>{selectedKindMeta.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedLoc.type === 'peaceful'
                      ? `Безопасная зона (+${selectedLoc.peacefulGoldPerTick ?? 4} з./ход)`
                      : `Автобой · Реком. ур. ${selectedLoc.recommendedLevel}`}
                  </span>
                </div>
              </div>

              {isSelectedHere && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4A853] whitespace-nowrap">
                  <MapPin className="w-3.5 h-3.5" />
                  Вы здесь
                </span>
              )}
            </div>

            <p className="text-xs sm:text-sm text-[#C7C2B8] leading-relaxed">
              {selectedLoc.description}
            </p>

            {/* Inhabitants / Enemies Summary */}
            <div className="text-xs text-[#B5B0A6] space-y-1">
              {selectedLoc.type === 'peaceful' ? (
                <div className="flex items-start gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#4ADE80] shrink-0 mt-0.5" />
                  <span>
                    Наставники:{' '}
                    {selectedNpcs
                      .map((npc) => {
                        const cls = resolveCharacterClass(getEquipmentByIds(npc.equippedIds));
                        return `${npc.name} (${cls.name})`;
                      })
                      .join(', ')}
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-1.5">
                  <Swords className="w-3.5 h-3.5 text-[#FB923C] shrink-0 mt-0.5" />
                  <span>
                    Противники:{' '}
                    {selectedEnemies
                      .map((e) => `${e.name}${e.isBoss ? ' (Босс)' : ''}`)
                      .join(', ')}
                  </span>
                </div>
              )}

              {!isSelectedLocked && (selectedQuestSignal?.availableToAccept ?? 0) > 0 && (
                <div className="flex items-center gap-1.5 text-[#E5BC6B]">
                  <ScrollText className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Доступно новых заданий у NPC: {selectedQuestSignal.availableToAccept}
                  </span>
                </div>
              )}

              {!isSelectedLocked && (selectedQuestSignal?.activeObjective ?? 0) > 0 && (
                <div className="flex items-center gap-1.5 text-[#FDBA74]">
                  <ScrollText className="w-3.5 h-3.5 shrink-0" />
                  <span>Здесь проходит цель вашего активного задания</span>
                </div>
              )}
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
            {isSelectedHere && selectedLoc.type === 'peaceful' && hero.hp < hero.max_hp && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onRest}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#052E16] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" />
                <span>Отдохнуть (100% HP)</span>
              </button>
            )}

            {isSelectedHere && selectedLoc.type === 'peaceful' && (
              <button
                type="button"
                onClick={onOpenNpcs}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-[#F5F3EE] whitespace-nowrap cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>К наставникам и лавке</span>
              </button>
            )}

            {((selectedQuestSignal?.activeObjective ?? 0) > 0 ||
              (isSelectedHere && (selectedQuestSignal?.availableToAccept ?? 0) > 0)) && (
              <button
                type="button"
                onClick={onOpenQuests}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/10 hover:bg-[#D4A853]/20 text-xs font-medium text-[#E5BC6B] whitespace-nowrap cursor-pointer"
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span>Задания</span>
              </button>
            )}

            {!isSelectedHere && (
              <button
                type="button"
                disabled={isBusy || isSelectedLocked}
                onClick={() => onTravel(selectedLoc.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {isSelectedLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Откроется на ур. {selectedLoc.minLevel}</span>
                  </>
                ) : (
                  <>
                    <span>Отправиться</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
