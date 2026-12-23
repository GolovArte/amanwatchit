import React from 'react';
import { List, Map as MapIcon, MapPin, Moon, X } from 'lucide-react';
import { isLocationUnlocked } from '../../../idleRpg/world';
import {
  RPG_LOCATION_KIND_META,
  type IdleRpgStateDTO,
  type LocationDefinition,
} from '../../../types';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import { WorldMapPanel } from '../WorldMapPanel';

export interface WorldMapOverlayProps {
  state: IdleRpgStateDTO;
  world: EldoriaWorldView;
  currentLocation: LocationDefinition;
  locationsView: 'map' | 'list';
  setLocationsView: (view: 'map' | 'list') => void;
  isBusy: boolean;
  needsRest: boolean;
  sleepDurationLabel: string;
  onFocus: () => void;
  onClose: () => void;
  onTravel: (locationId: string) => void;
  onRest: () => void;
  onWake: () => void;
  onOpenNpcs: () => void;
  onOpenQuests: () => void;
}

export function WorldMapOverlay({
  state,
  world,
  currentLocation,
  locationsView,
  setLocationsView,
  isBusy,
  needsRest,
  sleepDurationLabel,
  onFocus,
  onClose,
  onTravel,
  onRest,
  onWake,
  onOpenNpcs,
  onOpenQuests,
}: WorldMapOverlayProps) {
  const { hero } = state;

  return (
    <div
      role="dialog"
      aria-label="Карта мира Элдории"
      onMouseDown={onFocus}
      className="absolute inset-0 z-40 flex flex-col bg-[#141419]/60 backdrop-blur-xl overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 px-3 sm:px-4 py-1.5 bg-[#0B0C11]/45 border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MapIcon className="w-4 h-4 text-[#D4A853] shrink-0" />
          <h3 className="font-display text-sm sm:text-base font-semibold text-[#F5F3EE] truncate">
            Карта мира Элдории
          </h3>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Режим отображения локаций"
            className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-white/[0.1] bg-[#14141A]/50"
          >
            <button
              type="button"
              onClick={() => setLocationsView('map')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                locationsView === 'map'
                  ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                  : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Карта</span>
            </button>
            <button
              type="button"
              onClick={() => setLocationsView('list')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                locationsView === 'list'
                  ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                  : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Список</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer"
            aria-label="Закрыть карту мира"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {locationsView === 'map' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <WorldMapPanel
            fitStage
            state={state}
            world={world}
            isBusy={isBusy}
            onTravel={(locationId) => {
              onTravel(locationId);
              onClose();
            }}
            onRest={onRest}
            onWake={onWake}
            onOpenNpcs={onOpenNpcs}
            onOpenQuests={onOpenQuests}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3">
          {currentLocation.type === 'peaceful' && !hero.is_sleeping && needsRest && (
            <div className="rounded-xl border border-[#818CF8]/35 bg-[#121324] px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-xs text-[#C7D2FE]">
                Вы в мирном городе — можно лечь спать на {sleepDurationLabel}, чтобы снять усталость
                и восстановить здоровье (проснуться можно в любой момент).
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={onRest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#818CF8] hover:bg-[#6366F1] text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Лечь спать ({sleepDurationLabel})</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {world.locations
              .filter(
                (loc) =>
                  loc.id === currentLocation.id ||
                  isLocationUnlocked(
                    loc,
                    state.completed_quest_ids,
                    state.hero.castle_visited,
                    state.hero.castle_unlocked
                  )
              )
              .map((loc) => {
                const isHere = loc.id === currentLocation.id;
                const locked = hero.level < loc.minLevel;
                const kindMeta = RPG_LOCATION_KIND_META[loc.locationKind];
                const enemies = loc.enemyIds
                  .map((id) => world.enemyMap[id]?.name)
                  .filter(Boolean);
                const npcs = loc.npcIds.map((id) => world.npcMap[id]?.name).filter(Boolean);

                return (
                  <div
                    key={loc.id}
                    className={`rounded-xl border overflow-hidden bg-[#14141A] grid grid-cols-1 sm:grid-cols-12 ${
                      isHere ? 'border-[#D4A853]/70' : 'border-white/[0.08]'
                    }`}
                  >
                    <div className="sm:col-span-4 h-28 sm:h-auto relative bg-[#0B0B0E]">
                      <img
                        src={loc.backdropUrl}
                        alt={loc.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        style={{ imageRendering: 'pixelated' }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                      <span
                        className={`absolute bottom-1.5 left-2 text-[10px] font-semibold ${kindMeta.textClass}`}
                      >
                        {kindMeta.label} · Ур. {loc.minLevel}+
                      </span>
                    </div>

                    <div className="sm:col-span-8 p-3 flex flex-col justify-between gap-2">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-display text-base font-semibold text-[#F5F3EE]">
                            {loc.name}
                          </h4>
                          {isHere && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D4A853] whitespace-nowrap">
                              <MapPin className="w-3 h-3" />
                              Вы здесь
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#9A968E] mt-1 leading-relaxed">
                          {loc.description}
                        </p>
                        <div className="mt-1.5 text-[11px] text-[#C7C2B8]">
                          {loc.type === 'peaceful' ? (
                            <span>NPC: {npcs.join(', ')}</span>
                          ) : (
                            <span>Враги: {enemies.join(', ')}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        {isHere && loc.type === 'peaceful' && (
                          <button
                            type="button"
                            onClick={onOpenNpcs}
                            className="px-2.5 py-1 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#F5F3EE] whitespace-nowrap cursor-pointer"
                          >
                            К наставникам
                          </button>
                        )}
                        {!isHere && (
                          <button
                            type="button"
                            disabled={
                              isBusy ||
                              locked ||
                              hero.is_sleeping ||
                              (loc.type === 'hostile' && hero.is_exhausted)
                            }
                            onClick={() => {
                              onTravel(loc.id);
                              onClose();
                            }}
                            className="px-3 py-1 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 disabled:cursor-not-allowed text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            {locked
                              ? `Откроется на ур. ${loc.minLevel}`
                              : loc.type === 'hostile' && hero.is_exhausted
                                ? 'Нужен сон'
                                : 'Отправиться'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
