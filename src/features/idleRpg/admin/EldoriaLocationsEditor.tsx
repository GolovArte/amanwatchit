import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Frame, MapPin, Plus, RotateCcw, Save, Search, Trash2 } from 'lucide-react';
import { WORLD_MAP_IMAGE_URL } from '../../../idleRpg/world';
import {
  computeStageBackdropLayout,
  DEFAULT_INTERIOR_WALKABLE_BOUNDS,
  DEFAULT_PANORAMA_WALKABLE_BOUNDS,
  ELDORIA_STAGE_SPEC,
  normalizeWalkableBounds,
} from '../../../idleRpg/stageSpec';
import {
  RPG_LOCATION_KIND_META,
  type IdleRpgEntityType,
  type IdleRpgWorldRegistryDTO,
  type LocationDefinition,
  type LocationZoneDefinition,
  type RpgLocationKind,
  type RpgLocationType,
  type RpgWalkableBounds,
} from '../../../types/idleRpg';
import { EldoriaOrnamentalFrame } from '../EldoriaOrnamentalFrame';
import { WalkableBoundsControls, WalkableBoundsOverlay } from '../WalkableBoundsEditor';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import {
  EDITOR_INPUT_CLASS,
  EDITOR_LABEL_CLASS,
  EDITOR_SECTION_CLASS,
  formatOriginLabel,
  LOCATION_BACKDROP_PRESETS,
  slugifyEntityId,
  ZONE_BACKDROP_PRESETS,
} from './eldoriaEditorConstants';

interface EldoriaLocationsEditorProps {
  world: EldoriaWorldView;
  isSaving: boolean;
  onSaveEntity: (
    type: IdleRpgEntityType,
    payload: unknown
  ) => Promise<IdleRpgWorldRegistryDTO | null>;
  onDeleteOrResetEntity: (
    type: IdleRpgEntityType,
    entityId: string
  ) => Promise<IdleRpgWorldRegistryDTO | null>;
}

function StageBackdropPreview({
  url,
  accentHex,
  alt,
  walkableBounds,
  defaultBounds,
  onChangeBounds,
}: {
  url: string;
  accentHex?: string;
  alt: string;
  walkableBounds?: RpgWalkableBounds;
  defaultBounds: RpgWalkableBounds;
  onChangeBounds?: (next: RpgWalkableBounds) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [boxSize, setBoxSize] = useState({ width: 420, height: 280 });
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [editingBounds, setEditingBounds] = useState(true);

  useEffect(() => {
    setNaturalSize(null);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
    }
  }, [url]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(
    () =>
      computeStageBackdropLayout({
        stageWidth: boxSize.width,
        stageHeight: boxSize.height,
        naturalWidth: naturalSize?.width ?? 0,
        naturalHeight: naturalSize?.height ?? 0,
      }),
    [boxSize.height, boxSize.width, naturalSize]
  );

  const effectiveBounds = useMemo(
    () => normalizeWalkableBounds(walkableBounds, defaultBounds),
    [defaultBounds, walkableBounds]
  );

  if (!url.trim()) return null;

  return (
    <div className="mt-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-[#9A968E]">
          Предпросмотр окна игры ({ELDORIA_STAGE_SPEC.recommendedSizeLabel})
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {naturalSize && (
            <span
              className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
                layout.needsOrnamentalFrame
                  ? 'border-[#D4A853]/40 bg-[#D4A853]/12 text-[#E5BC6B]'
                  : 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300'
              }`}
            >
              {naturalSize.width}×{naturalSize.height} ·{' '}
              {layout.needsOrnamentalFrame ? 'Авто-рамка' : 'Полный экран 3:2'}
            </span>
          )}
          {onChangeBounds && (
            <button
              type="button"
              onClick={() => setEditingBounds((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                editingBounds
                  ? 'border-[#FBBF24] bg-[#FBBF24]/18 text-[#FDE68A]'
                  : 'border-white/[0.12] bg-[#0B0B0E] text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              <Frame className="w-3 h-3" />
              <span>{editingBounds ? 'Скрыть рамки ходьбы' : 'Настроить рамки ходьбы'}</span>
            </button>
          )}
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative aspect-[3/2] w-full max-w-xl rounded-xl overflow-hidden border border-white/[0.12] bg-[#0B0B0E]"
      >
        <div
          style={
            layout.needsOrnamentalFrame
              ? {
                  top: `${layout.artworkTopPx}px`,
                  height: `${layout.artworkHeightPx}px`,
                }
              : undefined
          }
          className={
            layout.needsOrnamentalFrame
              ? 'absolute inset-x-0 overflow-hidden'
              : 'absolute inset-0'
          }
        >
          <img
            ref={imgRef}
            src={url}
            alt={alt}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
              }
            }}
            className="w-full h-full object-cover object-center select-none"
            draggable={false}
            style={{ imageRendering: 'pixelated' }}
          />
          {onChangeBounds && editingBounds && (
            <WalkableBoundsOverlay
              bounds={effectiveBounds}
              onChange={onChangeBounds}
              compact
            />
          )}
        </div>

        {layout.needsOrnamentalFrame && (
          <EldoriaOrnamentalFrame
            topHeightPx={layout.topFramePx}
            bottomHeightPx={layout.bottomFramePx}
            accentHex={accentHex}
          />
        )}
      </div>

      {onChangeBounds && editingBounds && (
        <WalkableBoundsControls
          bounds={effectiveBounds}
          defaultBounds={defaultBounds}
          onChange={onChangeBounds}
        />
      )}
    </div>
  );
}

function createEmptyLocation(firstLocId: string): LocationDefinition {
  return {
    id: slugifyEntityId('loc'),
    name: '',
    subtitle: 'Неизведанный край Элдории',
    description: 'Новая область на карте королевства.',
    type: 'hostile',
    locationKind: 'wilds',
    mapPosition: { x: 50, y: 50 },
    connectedLocationIds: firstLocId ? [firstLocId] : [],
    recommendedLevel: 2,
    minLevel: 1,
    backdropUrl: LOCATION_BACKDROP_PRESETS[1]?.url ?? '/src/assets/images/whispering_grove_tall_1797585584585.webp',
    accentHex: '#FBBF24',
    enemyIds: [],
    npcIds: [],
    peacefulGoldPerTick: 4,
    peacefulHealPerTick: 18,
  };
}

export function EldoriaLocationsEditor({
  world,
  isSaving,
  onSaveEntity,
  onDeleteOrResetEntity,
}: EldoriaLocationsEditorProps) {
  const [search, setSearch] = useState('');
  const [selectedLocId, setSelectedLocId] = useState<string | null>(world.locations[0]?.id ?? null);
  const cloneZones = (zones?: readonly LocationZoneDefinition[]): LocationZoneDefinition[] | undefined =>
    zones
      ? zones.map((z) => ({
          ...z,
          hotspot: { ...z.hotspot },
          npcIds: [...z.npcIds],
          ...(z.enemyIds ? { enemyIds: [...z.enemyIds] } : {}),
          ...(z.ambientNpcs ? { ambientNpcs: z.ambientNpcs.map((a) => ({ ...a })) } : {}),
        }))
      : undefined;

  const [draft, setDraft] = useState<LocationDefinition>(() =>
    world.locations[0]
      ? {
          ...world.locations[0],
          mapPosition: { ...world.locations[0].mapPosition },
          connectedLocationIds: [...world.locations[0].connectedLocationIds],
          enemyIds: [...world.locations[0].enemyIds],
          npcIds: [...world.locations[0].npcIds],
          zones: cloneZones(world.locations[0].zones),
        }
      : createEmptyLocation('oakshield_citadel')
  );
  const [isNew, setIsNew] = useState(false);

  const filteredLocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return world.locations;
    return world.locations.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q) ||
        l.subtitle.toLowerCase().includes(q)
    );
  }, [search, world.locations]);

  const selectLoc = (loc: LocationDefinition) => {
    setSelectedLocId(loc.id);
    setDraft({
      ...loc,
      mapPosition: { ...loc.mapPosition },
      connectedLocationIds: [...loc.connectedLocationIds],
      enemyIds: [...loc.enemyIds],
      npcIds: [...loc.npcIds],
      zones: cloneZones(loc.zones),
    });
    setIsNew(false);
  };

  const startNewLoc = () => {
    setSelectedLocId(null);
    setDraft(createEmptyLocation(world.locations[0]?.id ?? 'oakshield_citadel'));
    setIsNew(true);
  };

  const origin = isNew ? 'custom' : world.entityOrigins.location[draft.id];

  const toggleId = (list: readonly string[], id: string): string[] =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const x = Math.round(Math.max(4, Math.min(96, rawX)) * 10) / 10;
    const y = Math.round(Math.max(8, Math.min(92, rawY)) * 10) / 10;
    setDraft((d) => ({ ...d, mapPosition: { x, y } }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const updatedWorld = await onSaveEntity('location', draft);
    if (!updatedWorld) return;
    setSelectedLocId(draft.id);
    setIsNew(false);
  };

  const handleDeleteOrReset = async () => {
    const updatedWorld = await onDeleteOrResetEntity('location', draft.id);
    if (!updatedWorld) return;
    if (origin === 'custom') {
      const next = updatedWorld.locations.find((l) => l.id !== draft.id);
      if (next) selectLoc(next);
      else startNewLoc();
    } else {
      const resetLoc = updatedWorld.locations.find((l) => l.id === draft.id);
      if (resetLoc) selectLoc(resetLoc);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#9A968E]">
          Создавайте мирные города, дикие земли и подземелья, расставляя точки прямо на карте
          Элдории.
        </p>
        <button
          type="button"
          onClick={startNewLoc}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Новая локация
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#14141A] overflow-hidden">
          <div className="p-3 border-b border-white/[0.08]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7A766E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск локации..."
                className={`${EDITOR_INPUT_CLASS} pl-8`}
              />
            </div>
          </div>

          <div className="max-h-[640px] overflow-y-auto divide-y divide-white/[0.06]">
            {filteredLocations.map((loc) => {
              const active = !isNew && selectedLocId === loc.id;
              const originMeta = formatOriginLabel(world.entityOrigins.location[loc.id]);
              const kindMeta = RPG_LOCATION_KIND_META[loc.locationKind];
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => selectLoc(loc)}
                  className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                    active ? 'bg-[#D4A853]/12' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="w-12 h-8 rounded-md overflow-hidden border border-white/[0.1] bg-[#0B0B0E] shrink-0">
                    <img
                      src={loc.backdropUrl}
                      alt={loc.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#F5F3EE] truncate">
                        {loc.name}
                      </span>
                      <span className={`text-[10px] font-medium shrink-0 ${originMeta.className}`}>
                        {originMeta.text}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#9A968E] font-mono tabular-nums truncate">
                      <span className={kindMeta.textClass}>{kindMeta.label}</span> · Ур.{' '}
                      {loc.minLevel}+
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Form */}
        <form onSubmit={handleSave} className="lg:col-span-8 space-y-4">
          <div className={EDITOR_SECTION_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
              <div>
                <h3 className="text-sm font-semibold text-[#F5F3EE]">
                  {isNew ? 'Новая локация' : draft.name || draft.id}
                </h3>
                <p className="text-[11px] text-[#9A968E] font-mono">
                  {draft.id} · X {draft.mapPosition.x}% / Y {draft.mapPosition.y}%
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!isNew && origin !== 'builtin' && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleDeleteOrReset}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-400/30 text-red-300 hover:bg-red-500/10 text-xs whitespace-nowrap cursor-pointer"
                  >
                    {origin === 'overridden' ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        Сбросить
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        Удалить
                      </>
                    )}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Сохранить локацию
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={EDITOR_LABEL_CLASS}>ID локации</label>
                <input
                  type="text"
                  value={draft.id}
                  disabled={!isNew}
                  onChange={(e) => setDraft((d) => ({ ...d, id: e.target.value.toLowerCase() }))}
                  className={`${EDITOR_INPUT_CLASS} font-mono disabled:opacity-60`}
                  required
                />
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Название</label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="Например, Башня Звездочёта"
                  className={EDITOR_INPUT_CLASS}
                  required
                />
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Подзаголовок</label>
                <input
                  type="text"
                  value={draft.subtitle}
                  onChange={(e) => setDraft((d) => ({ ...d, subtitle: e.target.value }))}
                  className={EDITOR_INPUT_CLASS}
                  required
                />
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Режим локации</label>
                <select
                  value={draft.type}
                  onChange={(e) => {
                    const nextType = e.target.value as RpgLocationType;
                    setDraft((d) => ({
                      ...d,
                      type: nextType,
                      locationKind:
                        nextType === 'peaceful'
                          ? 'town'
                          : d.locationKind === 'town'
                            ? 'wilds'
                            : d.locationKind,
                    }));
                  }}
                  className={EDITOR_INPUT_CLASS}
                >
                  <option value="peaceful">Мирная (отдых, дозор, NPC)</option>
                  <option value="hostile">Враждебная (автобой с врагами)</option>
                </select>
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Категория на карте</label>
                <select
                  value={draft.locationKind}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, locationKind: e.target.value as RpgLocationKind }))
                  }
                  className={EDITOR_INPUT_CLASS}
                >
                  <option value="town">Мирный город</option>
                  <option value="wilds">Локация (дикие земли)</option>
                  <option value="dungeon">Подземелье</option>
                </select>
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Цвет акцента</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.accentHex}
                    onChange={(e) => setDraft((d) => ({ ...d, accentHex: e.target.value }))}
                    className="w-9 h-8 rounded bg-[#0B0B0E] border border-white/[0.1] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={draft.accentHex}
                    onChange={(e) => setDraft((d) => ({ ...d, accentHex: e.target.value }))}
                    className={`${EDITOR_INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Мин. уровень входа</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={draft.minLevel}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, minLevel: Number(e.target.value) || 1 }))
                  }
                  className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Рекомендуемый уровень</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={draft.recommendedLevel}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, recommendedLevel: Number(e.target.value) || 1 }))
                  }
                  className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              {draft.type === 'peaceful' && (
                <div>
                  <label className={EDITOR_LABEL_CLASS}>Дозор (золото / лечение за тик)</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={draft.peacefulGoldPerTick ?? 4}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          peacefulGoldPerTick: Number(e.target.value) || 0,
                        }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                      title="Золото за тик"
                    />
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={draft.peacefulHealPerTick ?? 18}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          peacefulHealPerTick: Number(e.target.value) || 0,
                        }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                      title="HP за тик"
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={EDITOR_LABEL_CLASS}>Описание локации</label>
              <textarea
                rows={2}
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                className={EDITOR_INPUT_CLASS}
                required
              />
            </div>
          </div>

          {/* Interactive Map Coordinate Picker */}
          <div className={EDITOR_SECTION_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-[#E5BC6B]">
                  Позиция на карте мира (кликните по карте)
                </h4>
                <p className="text-[11px] text-[#9A968E]">
                  Текущие координаты: X {draft.mapPosition.x}% · Y {draft.mapPosition.y}%
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step={0.5}
                  min={4}
                  max={96}
                  value={draft.mapPosition.x}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      mapPosition: { ...d.mapPosition, x: Number(e.target.value) || 50 },
                    }))
                  }
                  className="w-20 rounded-lg bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs font-mono text-[#F5F3EE]"
                />
                <input
                  type="number"
                  step={0.5}
                  min={8}
                  max={92}
                  value={draft.mapPosition.y}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      mapPosition: { ...d.mapPosition, y: Number(e.target.value) || 50 },
                    }))
                  }
                  className="w-20 rounded-lg bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs font-mono text-[#F5F3EE]"
                />
              </div>
            </div>

            <div
              onClick={handleMapClick}
              className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-white/[0.12] bg-[#10203F] cursor-crosshair select-none"
            >
              <img
                src={WORLD_MAP_IMAGE_URL}
                alt="Карта мира Элдории"
                className="w-full h-full object-cover pointer-events-none"
                style={{ imageRendering: 'pixelated' }}
              />
              {world.locations
                .filter((l) => l.id !== draft.id)
                .map((other) => (
                  <div
                    key={other.id}
                    style={{ left: `${other.mapPosition.x}%`, top: `${other.mapPosition.y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                  >
                    <div className="w-3 h-3 rounded-full bg-white/75 border border-[#0B0B0E]" />
                    <span className="block mt-0.5 px-1 rounded bg-[#0B0B0E]/80 text-[9px] text-[#D8D4CC] whitespace-nowrap -translate-x-1/2 ml-1.5">
                      {other.name}
                    </span>
                  </div>
                ))}
              <div
                style={{ left: `${draft.mapPosition.x}%`, top: `${draft.mapPosition.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
              >
                <div className="w-7 h-7 rounded-full bg-[#D4A853] text-[#0B0B0E] flex items-center justify-center shadow-lg border-2 border-[#0B0B0E]">
                  <MapPin className="w-4 h-4" />
                </div>
                <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/95 border border-[#D4A853] text-[10px] font-semibold text-[#F5F3EE] whitespace-nowrap">
                  {draft.name || draft.id}
                </span>
              </div>
            </div>
          </div>

          {/* Backdrop & Connections & Inhabitants */}
          <div className={EDITOR_SECTION_CLASS}>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className={`${EDITOR_LABEL_CLASS} mb-0`}>
                  Фон локации (пресет или ссылка /src/assets/... или https://...)
                </label>
                <span className="text-[10px] font-mono text-[#E5BC6B]">
                  Стандарт окна: {ELDORIA_STAGE_SPEC.recommendedSizeLabel}
                </span>
              </div>
              <p className="text-[11px] text-[#9A968E] mb-2">
                Рекомендуемый размер для новых локаций —{' '}
                <span className="text-[#F5F3EE] font-mono">{ELDORIA_STAGE_SPEC.recommendedSizeLabel}</span>.
                Если загружена более низкая сцена (например 16:9), орнаментные рамки сверху и снизу
                добавятся автоматически без обрезки композиции.
              </p>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {LOCATION_BACKDROP_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, backdropUrl: preset.url }))}
                    className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                      draft.backdropUrl === preset.url
                        ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                        : 'border-white/[0.08] bg-[#0B0B0E] text-[#9A968E] hover:text-[#F5F3EE]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={draft.backdropUrl}
                onChange={(e) => setDraft((d) => ({ ...d, backdropUrl: e.target.value }))}
                className={`${EDITOR_INPUT_CLASS} font-mono`}
                required
              />
              <StageBackdropPreview
                url={draft.backdropUrl}
                accentHex={draft.accentHex}
                alt={draft.name || draft.id}
                walkableBounds={draft.walkableBounds}
                defaultBounds={DEFAULT_PANORAMA_WALKABLE_BOUNDS}
                onChangeBounds={(nextBounds) =>
                  setDraft((d) => ({ ...d, walkableBounds: nextBounds }))
                }
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className={EDITOR_LABEL_CLASS}>
                  Дороги на карте ({draft.connectedLocationIds.length})
                </label>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2 space-y-1">
                  {world.locations
                    .filter((l) => l.id !== draft.id)
                    .map((other) => (
                      <label
                        key={other.id}
                        className="flex items-center gap-2 text-[11px] text-[#C7C2B8] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={draft.connectedLocationIds.includes(other.id)}
                          onChange={() =>
                            setDraft((d) => ({
                              ...d,
                              connectedLocationIds: toggleId(d.connectedLocationIds, other.id),
                            }))
                          }
                          className="accent-[#D4A853]"
                        />
                        <span className="truncate">{other.name}</span>
                      </label>
                    ))}
                </div>
              </div>

              <div>
                <label className={EDITOR_LABEL_CLASS}>NPC в локации ({draft.npcIds.length})</label>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2 space-y-1">
                  {world.npcs.map((npc) => (
                    <label
                      key={npc.id}
                      className="flex items-center gap-2 text-[11px] text-[#C7C2B8] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={draft.npcIds.includes(npc.id)}
                        onChange={() =>
                          setDraft((d) => ({
                            ...d,
                            npcIds: toggleId(d.npcIds, npc.id),
                          }))
                        }
                        className="accent-[#D4A853]"
                      />
                      <span className="truncate">{npc.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className={EDITOR_LABEL_CLASS}>
                  Враги в локации ({draft.enemyIds.length})
                </label>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2 space-y-1">
                  {world.enemies.map((enemy) => (
                    <label
                      key={enemy.id}
                      className="flex items-center gap-2 text-[11px] text-[#C7C2B8] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={draft.enemyIds.includes(enemy.id)}
                        onChange={() =>
                          setDraft((d) => ({
                            ...d,
                            enemyIds: toggleId(d.enemyIds, enemy.id),
                          }))
                        }
                        className="accent-[#D4A853]"
                      />
                      <span className="truncate">
                        {enemy.name} (ур. {enemy.level})
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Segment (Sub-Zone) Backdrops & Camera Architecture */}
          <div className={EDITOR_SECTION_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
              <div>
                <h4 className="text-xs font-semibold text-[#E5BC6B]">
                  Сегменты локации и отдельные фоны сцен ({draft.zones?.length ?? 0})
                </h4>
                <p className="text-[11px] text-[#9A968E]">
                  Если у сегмента указан свой фон (backdropUrl), при переходе с общей панорамы
                  камера приблизится к зданию и плавно раскроет интерьерную сцену с персонажами.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newZone: LocationZoneDefinition = {
                    id: slugifyEntityId('zone'),
                    name: 'Новый сегмент',
                    subtitle: 'Внутренняя сцена локации',
                    focusX: 50,
                    focusY: 60,
                    zoom: 2.0,
                    backdropUrl: '',
                    hotspot: { left: 35, top: 25, width: 25, height: 55 },
                    npcIds: [],
                  };
                  setDraft((d) => ({
                    ...d,
                    zones: [...(d.zones ?? []), newZone],
                  }));
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/10 hover:bg-[#D4A853]/20 text-[#E5BC6B] text-[11px] font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить сегмент
              </button>
            </div>

            {!draft.zones || draft.zones.length === 0 ? (
              <p className="text-[11px] text-[#7A766E]">
                У локации пока нет отдельных сегментов — отображается единая панорама.
              </p>
            ) : (
              <div className="space-y-3">
                {draft.zones.map((zone, zIndex) => {
                  const updateZone = (patch: Partial<LocationZoneDefinition>) => {
                    setDraft((d) => ({
                      ...d,
                      zones: (d.zones ?? []).map((item, idx) =>
                        idx === zIndex ? { ...item, ...patch } : item
                      ),
                    }));
                  };
                  const removeZone = () => {
                    setDraft((d) => {
                      const next = (d.zones ?? []).filter((_, idx) => idx !== zIndex);
                      return { ...d, zones: next.length > 0 ? next : undefined };
                    });
                  };
                  return (
                    <div
                      key={`${zone.id}-${zIndex}`}
                      className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/80 p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {zone.backdropUrl ? (
                            <img
                              src={zone.backdropUrl}
                              alt={zone.name}
                              className="w-12 h-7 rounded object-cover border border-[#D4A853]/40 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-7 rounded border border-dashed border-white/[0.14] bg-[#14141A] flex items-center justify-center text-[9px] text-[#7A766E] shrink-0">
                              Зум
                            </div>
                          )}
                          <span className="text-xs font-semibold text-[#F5F3EE] truncate">
                            {zone.name || zone.id}
                          </span>
                          <span className="text-[10px] font-mono text-[#7A766E]">({zone.id})</span>
                        </div>
                        <button
                          type="button"
                          onClick={removeZone}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-400/25 text-red-300 hover:bg-red-500/10 text-[10px] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Удалить
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>ID сегмента</label>
                          <input
                            type="text"
                            value={zone.id}
                            onChange={(e) => updateZone({ id: e.target.value.toLowerCase() })}
                            className={`${EDITOR_INPUT_CLASS} font-mono`}
                            required
                          />
                        </div>
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>Название сегмента</label>
                          <input
                            type="text"
                            value={zone.name}
                            onChange={(e) => updateZone({ name: e.target.value })}
                            className={EDITOR_INPUT_CLASS}
                            required
                          />
                        </div>
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>Подзаголовок</label>
                          <input
                            type="text"
                            value={zone.subtitle}
                            onChange={(e) => updateZone({ subtitle: e.target.value })}
                            className={EDITOR_INPUT_CLASS}
                          />
                        </div>
                      </div>

                      <div>
                        <label className={EDITOR_LABEL_CLASS}>
                          Отдельный фон сегмента (оставьте пустым для обычного зума панорамы)
                        </label>
                        <div className="flex flex-wrap gap-1 mb-1.5">
                          <button
                            type="button"
                            onClick={() => updateZone({ backdropUrl: undefined })}
                            className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                              !zone.backdropUrl
                                ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                                : 'border-white/[0.08] bg-[#14141A] text-[#9A968E] hover:text-[#F5F3EE]'
                            }`}
                          >
                            Только зум панорамы
                          </button>
                          {ZONE_BACKDROP_PRESETS.map((preset) => (
                            <button
                              key={preset.url}
                              type="button"
                              onClick={() => updateZone({ backdropUrl: preset.url })}
                              className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                                zone.backdropUrl === preset.url
                                  ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                                  : 'border-white/[0.08] bg-[#14141A] text-[#9A968E] hover:text-[#F5F3EE]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={zone.backdropUrl ?? ''}
                          onChange={(e) =>
                            updateZone({
                              backdropUrl: e.target.value.trim() ? e.target.value : undefined,
                            })
                          }
                          placeholder="/src/assets/images/... или /assets/... или https://..."
                          className={`${EDITOR_INPUT_CLASS} font-mono`}
                        />
                        {zone.backdropUrl && (
                          <StageBackdropPreview
                            url={zone.backdropUrl}
                            accentHex={draft.accentHex}
                            alt={zone.name || zone.id}
                            walkableBounds={zone.walkableBounds}
                            defaultBounds={DEFAULT_INTERIOR_WALKABLE_BOUNDS}
                            onChangeBounds={(nextBounds) =>
                              updateZone({ walkableBounds: nextBounds })
                            }
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>Фокус X%</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            value={zone.focusX}
                            onChange={(e) => updateZone({ focusX: Number(e.target.value) || 50 })}
                            className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                          />
                        </div>
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>Фокус Y%</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            value={zone.focusY}
                            onChange={(e) => updateZone({ focusY: Number(e.target.value) || 50 })}
                            className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                          />
                        </div>
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>Зум</label>
                          <input
                            type="number"
                            min={1}
                            max={3}
                            step={0.05}
                            value={zone.zoom}
                            onChange={(e) => updateZone({ zoom: Number(e.target.value) || 2 })}
                            className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                          />
                        </div>
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>Зона X%</label>
                          <input
                            type="number"
                            min={0}
                            max={95}
                            value={zone.hotspot.left}
                            onChange={(e) =>
                              updateZone({
                                hotspot: { ...zone.hotspot, left: Number(e.target.value) || 0 },
                              })
                            }
                            className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                          />
                        </div>
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>Зона W%</label>
                          <input
                            type="number"
                            min={5}
                            max={100}
                            value={zone.hotspot.width}
                            onChange={(e) =>
                              updateZone({
                                hotspot: { ...zone.hotspot, width: Number(e.target.value) || 20 },
                              })
                            }
                            className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                          />
                        </div>
                        <div>
                          <label className={EDITOR_LABEL_CLASS}>Зона H%</label>
                          <input
                            type="number"
                            min={5}
                            max={100}
                            value={zone.hotspot.height}
                            onChange={(e) =>
                              updateZone({
                                hotspot: { ...zone.hotspot, height: Number(e.target.value) || 50 },
                              })
                            }
                            className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
