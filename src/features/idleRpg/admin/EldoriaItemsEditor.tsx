import React, { useMemo, useState } from 'react';
import { Coffee, Plus, RotateCcw, Save, Search, Shield, Trash2 } from 'lucide-react';
import {
  EQUIPMENT_SLOT_LABELS,
  EQUIPMENT_SLOT_ORDER,
  RPG_RARITY_META,
  RPG_STAT_LABELS,
  type EquipmentClassTag,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgEntityType,
  type IdleRpgWorldRegistryDTO,
  type RpgConsumableTemplate,
  type RpgRarity,
  type RpgStatKey,
} from '../../../types/idleRpg';
import { PixelEquipIcon } from '../PixelSprites';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import {
  CLASS_TAG_OPTIONS,
  CONSUMABLE_ICON_OPTIONS,
  EDITOR_INPUT_CLASS,
  EDITOR_LABEL_CLASS,
  EDITOR_SECTION_CLASS,
  EQUIPMENT_ICON_OPTIONS,
  formatOriginLabel,
  RARITY_OPTIONS,
  slugifyEntityId,
} from './eldoriaEditorConstants';

interface EldoriaItemsEditorProps {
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

const STAT_KEYS: readonly RpgStatKey[] = [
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

function createEmptyEquipment(): EquipmentTemplate {
  return {
    id: slugifyEntityId('item'),
    name: '',
    slot: 'weapon',
    rarity: 'uncommon',
    levelReq: 1,
    iconKey: 'sword',
    description: 'Надёжный клинок из мастерских Элдории.',
    stats: { damage: 6, strength: 1 },
    classTags: ['sword'],
    sellGold: 18,
    buyGold: 45,
    dropLocations: [],
  };
}

function createEmptyConsumable(): RpgConsumableTemplate {
  return {
    id: slugifyEntityId('cons'),
    name: '',
    rarity: 'common',
    levelReq: 1,
    iconKey: 'potion_vigor',
    description: 'Восстанавливает силы героя в походе.',
    restoreFatigue: 25,
    restoreHp: 0,
    buffName: '',
    buffMaxFatigue: 0,
    buffDurationMinutes: 0,
    sellGold: 8,
    buyGold: 20,
  };
}

export function EldoriaItemsEditor({
  world,
  isSaving,
  onSaveEntity,
  onDeleteOrResetEntity,
}: EldoriaItemsEditorProps) {
  const [mode, setMode] = useState<'equipment' | 'consumable'>('equipment');
  const [search, setSearch] = useState('');

  const [selectedEquipId, setSelectedEquipId] = useState<string | null>(
    world.equipment[0]?.id ?? null
  );
  const [equipDraft, setEquipDraft] = useState<EquipmentTemplate>(() =>
    world.equipment[0]
      ? {
          ...world.equipment[0],
          stats: { ...world.equipment[0].stats },
          classTags: [...world.equipment[0].classTags],
          dropLocations: [...(world.equipment[0].dropLocations ?? [])],
        }
      : createEmptyEquipment()
  );
  const [isNewEquip, setIsNewEquip] = useState(false);

  const [selectedConsId, setSelectedConsId] = useState<string | null>(
    world.consumables[0]?.id ?? null
  );
  const [consDraft, setConsDraft] = useState<RpgConsumableTemplate>(() =>
    world.consumables[0] ? { ...world.consumables[0] } : createEmptyConsumable()
  );
  const [isNewCons, setIsNewCons] = useState(false);

  const filteredEquip = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return world.equipment;
    return world.equipment.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.id.toLowerCase().includes(q) ||
        EQUIPMENT_SLOT_LABELS[i.slot].toLowerCase().includes(q)
    );
  }, [search, world.equipment]);

  const filteredCons = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return world.consumables;
    return world.consumables.filter(
      (c) => c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)
    );
  }, [search, world.consumables]);

  const selectEquip = (eq: EquipmentTemplate) => {
    setSelectedEquipId(eq.id);
    setEquipDraft({
      ...eq,
      stats: { ...eq.stats },
      classTags: [...eq.classTags],
      dropLocations: [...(eq.dropLocations ?? [])],
    });
    setIsNewEquip(false);
  };

  const startNewEquip = () => {
    setSelectedEquipId(null);
    setEquipDraft(createEmptyEquipment());
    setIsNewEquip(true);
  };

  const selectCons = (cons: RpgConsumableTemplate) => {
    setSelectedConsId(cons.id);
    setConsDraft({ ...cons });
    setIsNewCons(false);
  };

  const startNewCons = () => {
    setSelectedConsId(null);
    setConsDraft(createEmptyConsumable());
    setIsNewCons(true);
  };

  const equipOrigin = isNewEquip ? 'custom' : world.entityOrigins.equipment[equipDraft.id];
  const consOrigin = isNewCons ? 'custom' : world.entityOrigins.consumable[consDraft.id];

  const toggleClassTag = (tag: EquipmentClassTag) => {
    setEquipDraft((d) => ({
      ...d,
      classTags: d.classTags.includes(tag)
        ? d.classTags.filter((t) => t !== tag)
        : [...d.classTags, tag],
    }));
  };

  const toggleDropLoc = (locId: string) => {
    setEquipDraft((d) => {
      const curr = d.dropLocations ?? [];
      return {
        ...d,
        dropLocations: curr.includes(locId) ? curr.filter((x) => x !== locId) : [...curr, locId],
      };
    });
  };

  const handleSaveEquip = async (e: React.FormEvent) => {
    e.preventDefault();
    const updatedWorld = await onSaveEntity('equipment', equipDraft);
    if (!updatedWorld) return;
    setSelectedEquipId(equipDraft.id);
    setIsNewEquip(false);
  };

  const handleDeleteEquip = async () => {
    const updatedWorld = await onDeleteOrResetEntity('equipment', equipDraft.id);
    if (!updatedWorld) return;
    if (equipOrigin === 'custom') {
      const next = updatedWorld.equipment.find((x) => x.id !== equipDraft.id);
      if (next) selectEquip(next);
      else startNewEquip();
    } else {
      const resetEquip = updatedWorld.equipment.find((x) => x.id === equipDraft.id);
      if (resetEquip) selectEquip(resetEquip);
    }
  };

  const handleSaveCons = async (e: React.FormEvent) => {
    e.preventDefault();
    const updatedWorld = await onSaveEntity('consumable', consDraft);
    if (!updatedWorld) return;
    setSelectedConsId(consDraft.id);
    setIsNewCons(false);
  };

  const handleDeleteCons = async () => {
    const updatedWorld = await onDeleteOrResetEntity('consumable', consDraft.id);
    if (!updatedWorld) return;
    if (consOrigin === 'custom') {
      const next = updatedWorld.consumables.find((x) => x.id !== consDraft.id);
      if (next) selectCons(next);
      else startNewCons();
    } else {
      const resetCons = updatedWorld.consumables.find((x) => x.id === consDraft.id);
      if (resetCons) selectCons(resetCons);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0B0E] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              setMode('equipment');
              setSearch('');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'equipment'
                ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                : 'text-[#9A968E] hover:text-[#F5F3EE]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Снаряжение ({world.equipment.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('consumable');
              setSearch('');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'consumable'
                ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                : 'text-[#9A968E] hover:text-[#F5F3EE]'
            }`}
          >
            <Coffee className="w-3.5 h-3.5" />
            Расходники ({world.consumables.length})
          </button>
        </div>

        <button
          type="button"
          onClick={mode === 'equipment' ? startNewEquip : startNewCons}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {mode === 'equipment' ? 'Новое снаряжение' : 'Новый расходник'}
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
                placeholder="Поиск предмета..."
                className={`${EDITOR_INPUT_CLASS} pl-8`}
              />
            </div>
          </div>

          <div className="max-h-[640px] overflow-y-auto divide-y divide-white/[0.06]">
            {mode === 'equipment'
              ? filteredEquip.map((eq) => {
                  const active = !isNewEquip && selectedEquipId === eq.id;
                  const rarity = RPG_RARITY_META[eq.rarity];
                  const origin = formatOriginLabel(world.entityOrigins.equipment[eq.id]);
                  return (
                    <button
                      key={eq.id}
                      type="button"
                      onClick={() => selectEquip(eq)}
                      className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                        active ? 'bg-[#D4A853]/12' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${rarity.borderClass} ${rarity.bgClass}`}
                      >
                        <PixelEquipIcon iconKey={eq.iconKey} className="w-7 h-7" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-semibold truncate ${rarity.textClass}`}>
                            {eq.name}
                          </span>
                          <span className={`text-[10px] font-medium shrink-0 ${origin.className}`}>
                            {origin.text}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9A968E] font-mono tabular-nums">
                          {EQUIPMENT_SLOT_LABELS[eq.slot]} · Ур. {eq.levelReq}
                        </p>
                      </div>
                    </button>
                  );
                })
              : filteredCons.map((cons) => {
                  const active = !isNewCons && selectedConsId === cons.id;
                  const rarity = RPG_RARITY_META[cons.rarity];
                  const origin = formatOriginLabel(world.entityOrigins.consumable[cons.id]);
                  return (
                    <button
                      key={cons.id}
                      type="button"
                      onClick={() => selectCons(cons)}
                      className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                        active ? 'bg-[#D4A853]/12' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${rarity.borderClass} ${rarity.bgClass}`}
                      >
                        <PixelEquipIcon iconKey={cons.iconKey} className="w-7 h-7" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-semibold truncate ${rarity.textClass}`}>
                            {cons.name}
                          </span>
                          <span className={`text-[10px] font-medium shrink-0 ${origin.className}`}>
                            {origin.text}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9A968E] font-mono tabular-nums">
                          −{cons.restoreFatigue} уст. · {cons.buyGold} з.
                        </p>
                      </div>
                    </button>
                  );
                })}
          </div>
        </div>

        {/* Right Form */}
        <div className="lg:col-span-8">
          {mode === 'equipment' ? (
            <form onSubmit={handleSaveEquip} className="space-y-4">
              <div className={EDITOR_SECTION_CLASS}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center ${RPG_RARITY_META[equipDraft.rarity].borderClass} ${RPG_RARITY_META[equipDraft.rarity].bgClass}`}
                    >
                      <PixelEquipIcon iconKey={equipDraft.iconKey} className="w-8 h-8" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#F5F3EE]">
                        {isNewEquip ? 'Новое снаряжение' : equipDraft.name || equipDraft.id}
                      </h3>
                      <p className="text-[11px] text-[#9A968E]">
                        {EQUIPMENT_SLOT_LABELS[equipDraft.slot]} ·{' '}
                        {RPG_RARITY_META[equipDraft.rarity].label}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!isNewEquip && equipOrigin !== 'builtin' && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={handleDeleteEquip}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-400/30 text-red-300 hover:bg-red-500/10 text-xs whitespace-nowrap cursor-pointer"
                      >
                        {equipOrigin === 'overridden' ? (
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
                      Сохранить предмет
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>ID предмета</label>
                    <input
                      type="text"
                      value={equipDraft.id}
                      disabled={!isNewEquip}
                      onChange={(e) =>
                        setEquipDraft((d) => ({ ...d, id: e.target.value.toLowerCase() }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono disabled:opacity-60`}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={EDITOR_LABEL_CLASS}>Название</label>
                    <input
                      type="text"
                      value={equipDraft.name}
                      onChange={(e) => setEquipDraft((d) => ({ ...d, name: e.target.value }))}
                      placeholder="Например, Клинок Лунного Стража"
                      className={EDITOR_INPUT_CLASS}
                      required
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Слот</label>
                    <select
                      value={equipDraft.slot}
                      onChange={(e) =>
                        setEquipDraft((d) => ({ ...d, slot: e.target.value as EquipmentSlot }))
                      }
                      className={EDITOR_INPUT_CLASS}
                    >
                      {EQUIPMENT_SLOT_ORDER.map((s) => (
                        <option key={s} value={s}>
                          {EQUIPMENT_SLOT_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Редкость</label>
                    <select
                      value={equipDraft.rarity}
                      onChange={(e) =>
                        setEquipDraft((d) => ({ ...d, rarity: e.target.value as RpgRarity }))
                      }
                      className={EDITOR_INPUT_CLASS}
                    >
                      {RARITY_OPTIONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Требуемый уровень</label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={equipDraft.levelReq}
                      onChange={(e) =>
                        setEquipDraft((d) => ({ ...d, levelReq: Number(e.target.value) || 1 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Цена продажи (золото)</label>
                    <input
                      type="number"
                      min={0}
                      max={500000}
                      value={equipDraft.sellGold}
                      onChange={(e) =>
                        setEquipDraft((d) => ({ ...d, sellGold: Number(e.target.value) || 0 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Цена покупки (0 = не продаётся)</label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={equipDraft.buyGold ?? 0}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setEquipDraft((d) => ({ ...d, buyGold: val > 0 ? val : undefined }));
                      }}
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </div>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>Описание</label>
                  <textarea
                    rows={2}
                    value={equipDraft.description}
                    onChange={(e) => setEquipDraft((d) => ({ ...d, description: e.target.value }))}
                    className={EDITOR_INPUT_CLASS}
                    required
                  />
                </div>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>Иконка предмета</label>
                  <div className="grid grid-cols-5 sm:grid-cols-8 gap-1.5 max-h-40 overflow-y-auto p-1">
                    {EQUIPMENT_ICON_OPTIONS.map((opt) => {
                      const chosen = equipDraft.iconKey === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          title={opt.label}
                          onClick={() => setEquipDraft((d) => ({ ...d, iconKey: opt.key }))}
                          className={`p-1.5 rounded-lg border flex flex-col items-center gap-0.5 cursor-pointer transition-colors ${
                            chosen
                              ? 'border-[#D4A853] bg-[#D4A853]/15'
                              : 'border-white/[0.08] bg-[#0B0B0E] hover:border-white/20'
                          }`}
                        >
                          <PixelEquipIcon iconKey={opt.key} className="w-6 h-6" />
                          <span className="text-[9px] text-[#9A968E] truncate max-w-full">
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>Характеристики</label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {STAT_KEYS.map((statKey) => (
                      <div key={statKey}>
                        <label className="block text-[10px] text-[#9A968E] mb-0.5">
                          {RPG_STAT_LABELS[statKey]}
                        </label>
                        <input
                          type="number"
                          value={equipDraft.stats[statKey] ?? 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            setEquipDraft((d) => {
                              const nextStats = { ...d.stats };
                              if (v === 0) delete nextStats[statKey];
                              else nextStats[statKey] = v;
                              return { ...d, stats: nextStats };
                            });
                          }}
                          className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums py-1.5`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Классовые теги (определяют класс героя)</label>
                    <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2.5 grid grid-cols-2 gap-1.5">
                      {CLASS_TAG_OPTIONS.map((tag) => (
                        <label
                          key={tag.value}
                          className="flex items-center gap-1.5 text-[11px] text-[#C7C2B8] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={equipDraft.classTags.includes(tag.value)}
                            onChange={() => toggleClassTag(tag.value)}
                            className="accent-[#D4A853]"
                          />
                          <span>{tag.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Локации выпадения (справочно)</label>
                    <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2.5 space-y-1 max-h-36 overflow-y-auto">
                      {world.locations
                        .filter((l) => l.type === 'hostile')
                        .map((loc) => (
                          <label
                            key={loc.id}
                            className="flex items-center gap-1.5 text-[11px] text-[#C7C2B8] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(equipDraft.dropLocations?.includes(loc.id))}
                              onChange={() => toggleDropLoc(loc.id)}
                              className="accent-[#D4A853]"
                            />
                            <span className="truncate">{loc.name}</span>
                          </label>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveCons} className="space-y-4">
              <div className={EDITOR_SECTION_CLASS}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center ${RPG_RARITY_META[consDraft.rarity].borderClass} ${RPG_RARITY_META[consDraft.rarity].bgClass}`}
                    >
                      <PixelEquipIcon iconKey={consDraft.iconKey} className="w-8 h-8" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#F5F3EE]">
                        {isNewCons ? 'Новый расходник' : consDraft.name || consDraft.id}
                      </h3>
                      <p className="text-[11px] text-[#9A968E]">
                        Восстановление усталости / HP / временный бафф
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!isNewCons && consOrigin !== 'builtin' && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={handleDeleteCons}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-400/30 text-red-300 hover:bg-red-500/10 text-xs whitespace-nowrap cursor-pointer"
                      >
                        {consOrigin === 'overridden' ? (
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
                      Сохранить расходник
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>ID расходника</label>
                    <input
                      type="text"
                      value={consDraft.id}
                      disabled={!isNewCons}
                      onChange={(e) =>
                        setConsDraft((d) => ({ ...d, id: e.target.value.toLowerCase() }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono disabled:opacity-60`}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={EDITOR_LABEL_CLASS}>Название</label>
                    <input
                      type="text"
                      value={consDraft.name}
                      onChange={(e) => setConsDraft((d) => ({ ...d, name: e.target.value }))}
                      className={EDITOR_INPUT_CLASS}
                      required
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Редкость</label>
                    <select
                      value={consDraft.rarity}
                      onChange={(e) =>
                        setConsDraft((d) => ({ ...d, rarity: e.target.value as RpgRarity }))
                      }
                      className={EDITOR_INPUT_CLASS}
                    >
                      {RARITY_OPTIONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Требуемый уровень</label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={consDraft.levelReq}
                      onChange={(e) =>
                        setConsDraft((d) => ({ ...d, levelReq: Number(e.target.value) || 1 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Цена покупки / продажи</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min={1}
                        value={consDraft.buyGold}
                        onChange={(e) =>
                          setConsDraft((d) => ({ ...d, buyGold: Number(e.target.value) || 1 }))
                        }
                        className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                        placeholder="Покупка"
                      />
                      <input
                        type="number"
                        min={0}
                        value={consDraft.sellGold}
                        onChange={(e) =>
                          setConsDraft((d) => ({ ...d, sellGold: Number(e.target.value) || 0 }))
                        }
                        className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                        placeholder="Продажа"
                      />
                    </div>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Снятие усталости</label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={consDraft.restoreFatigue}
                      onChange={(e) =>
                        setConsDraft((d) => ({
                          ...d,
                          restoreFatigue: Number(e.target.value) || 0,
                        }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Восстановление HP</label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={consDraft.restoreHp ?? 0}
                      onChange={(e) =>
                        setConsDraft((d) => ({ ...d, restoreHp: Number(e.target.value) || 0 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </div>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>Иконка</label>
                  <div className="flex flex-wrap gap-2">
                    {CONSUMABLE_ICON_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setConsDraft((d) => ({ ...d, iconKey: opt.key }))}
                        className={`px-3 py-2 rounded-lg border flex items-center gap-2 text-xs cursor-pointer ${
                          consDraft.iconKey === opt.key
                            ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                            : 'border-white/[0.08] bg-[#0B0B0E] text-[#9A968E]'
                        }`}
                      >
                        <PixelEquipIcon iconKey={opt.key} className="w-6 h-6" />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>Описание</label>
                  <textarea
                    rows={2}
                    value={consDraft.description}
                    onChange={(e) => setConsDraft((d) => ({ ...d, description: e.target.value }))}
                    className={EDITOR_INPUT_CLASS}
                    required
                  />
                </div>

                <div className="pt-2 border-t border-white/[0.08]">
                  <p className="text-xs font-medium text-[#E5BC6B] mb-2">
                    Временный бафф макс. усталости (опционально)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>Название баффа</label>
                      <input
                        type="text"
                        value={consDraft.buffName ?? ''}
                        onChange={(e) => setConsDraft((d) => ({ ...d, buffName: e.target.value }))}
                        placeholder="Оставьте пустым без баффа"
                        className={EDITOR_INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>+Макс. усталости</label>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={consDraft.buffMaxFatigue ?? 0}
                        onChange={(e) =>
                          setConsDraft((d) => ({
                            ...d,
                            buffMaxFatigue: Number(e.target.value) || 0,
                          }))
                        }
                        className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>Длительность (мин)</label>
                      <input
                        type="number"
                        min={0}
                        max={1440}
                        value={consDraft.buffDurationMinutes ?? 0}
                        onChange={(e) =>
                          setConsDraft((d) => ({
                            ...d,
                            buffDurationMinutes: Number(e.target.value) || 0,
                          }))
                        }
                        className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
