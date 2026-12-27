import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Save, Search, Skull, Trash2, Users } from 'lucide-react';
import { resolveCharacterClass } from '../../../idleRpg/classes';
import type {
  EnemyDefinition,
  IdleRpgEntityType,
  IdleRpgWorldRegistryDTO,
  NpcDefinition,
} from '../../../types/idleRpg';
import { PixelEnemySprite, PixelNpcSprite } from '../PixelSprites';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import {
  EDITOR_INPUT_CLASS,
  EDITOR_LABEL_CLASS,
  EDITOR_SECTION_CLASS,
  ELDORIA_VOICE_OPTIONS,
  ENEMY_SPRITE_OPTIONS,
  formatOriginLabel,
  NPC_SPRITE_OPTIONS,
  slugifyEntityId,
} from './eldoriaEditorConstants';
import { EldoriaAudioField } from './EldoriaAudioField';

interface EldoriaCharactersEditorProps {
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

function createEmptyNpc(defaultLocationId: string): NpcDefinition {
  return {
    id: slugifyEntityId('npc'),
    name: '',
    roleTitle: 'Житель Элдории',
    gender: 'male',
    locationId: defaultLocationId,
    spriteKey: 'npc_roland',
    greeting: 'Приветствую, путник! Чем могу помочь?',
    equippedIds: [],
    shopItemIds: [],
    shopConsumableIds: [],
    canRest: false,
    recruitable: false,
  };
}

function createEmptyEnemy(): EnemyDefinition {
  return {
    id: slugifyEntityId('enemy'),
    name: '',
    level: 1,
    spriteKey: 'goblin',
    isBoss: false,
    maxHp: 65,
    damage: 9,
    defense: 2,
    xpReward: 28,
    goldMin: 6,
    goldMax: 14,
    dropChance: 0.25,
    lootPoolIds: [],
  };
}

export function EldoriaCharactersEditor({
  world,
  isSaving,
  onSaveEntity,
  onDeleteOrResetEntity,
}: EldoriaCharactersEditorProps) {
  const [mode, setMode] = useState<'npc' | 'enemy'>('npc');
  const [search, setSearch] = useState('');

  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(world.npcs[0]?.id ?? null);
  const [npcDraft, setNpcDraft] = useState<NpcDefinition>(() =>
    world.npcs[0] ? { ...world.npcs[0] } : createEmptyNpc(world.locations[0]?.id ?? 'oakshield_citadel')
  );
  const [isNewNpc, setIsNewNpc] = useState(false);

  const [selectedEnemyId, setSelectedEnemyId] = useState<string | null>(
    world.enemies[0]?.id ?? null
  );
  const [enemyDraft, setEnemyDraft] = useState<EnemyDefinition>(() =>
    world.enemies[0] ? { ...world.enemies[0] } : createEmptyEnemy()
  );
  const [isNewEnemy, setIsNewEnemy] = useState(false);

  const filteredNpcs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return world.npcs;
    return world.npcs.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q) ||
        n.roleTitle.toLowerCase().includes(q) ||
        (n.description ?? '').toLowerCase().includes(q) ||
        (n.voiceProfile?.voice ?? '').toLowerCase().includes(q)
    );
  }, [search, world.npcs]);

  const filteredEnemies = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return world.enemies;
    return world.enemies.filter(
      (e) => e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q)
    );
  }, [search, world.enemies]);

  const selectNpc = (npc: NpcDefinition) => {
    setSelectedNpcId(npc.id);
    setNpcDraft({
      ...npc,
      description: npc.description ?? '',
      voiceProfile: npc.voiceProfile ? { ...npc.voiceProfile } : undefined,
      recruitable: npc.recruitable === true,
      canRoam: npc.canRoam !== false,
      equippedIds: [...npc.equippedIds],
      shopItemIds: [...(npc.shopItemIds ?? [])],
      shopConsumableIds: [...(npc.shopConsumableIds ?? [])],
    });
    setIsNewNpc(false);
  };

  const startNewNpc = () => {
    const fresh = createEmptyNpc(world.locations[0]?.id ?? 'oakshield_citadel');
    setSelectedNpcId(null);
    setNpcDraft(fresh);
    setIsNewNpc(true);
  };

  const selectEnemy = (enemy: EnemyDefinition) => {
    setSelectedEnemyId(enemy.id);
    setEnemyDraft({
      ...enemy,
      lootPoolIds: [...enemy.lootPoolIds],
    });
    setIsNewEnemy(false);
  };

  const startNewEnemy = () => {
    const fresh = createEmptyEnemy();
    setSelectedEnemyId(null);
    setEnemyDraft(fresh);
    setIsNewEnemy(true);
  };

  const npcOrigin = isNewNpc ? 'custom' : world.entityOrigins.npc[npcDraft.id];
  const enemyOrigin = isNewEnemy ? 'custom' : world.entityOrigins.enemy[enemyDraft.id];

  const derivedNpcClass = useMemo(
    () => resolveCharacterClass(world.getEquipmentByIds(npcDraft.equippedIds)),
    [npcDraft.equippedIds, world]
  );

  const toggleIdInList = (list: readonly string[] | undefined, id: string): string[] => {
    const current = list ?? [];
    return current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  };

  const handleSaveNpc = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedAudio = npcDraft.greetingAudioUrl?.trim();
    const trimmedZone = npcDraft.zoneId?.trim();
    const payload: NpcDefinition = {
      ...npcDraft,
      ...(trimmedZone ? { zoneId: trimmedZone } : {}),
      ...(trimmedAudio ? { greetingAudioUrl: trimmedAudio } : {}),
    };
    if (!trimmedAudio) {
      delete payload.greetingAudioUrl;
    }
    if (!trimmedZone) {
      delete payload.zoneId;
    }
    if (npcDraft.canRoam === false) {
      payload.canRoam = false;
    } else {
      delete payload.canRoam;
    }
    const updatedWorld = await onSaveEntity('npc', payload);
    if (!updatedWorld) return;
    setSelectedNpcId(npcDraft.id);
    setIsNewNpc(false);
  };

  const handleDeleteNpc = async () => {
    const updatedWorld = await onDeleteOrResetEntity('npc', npcDraft.id);
    if (!updatedWorld) return;
    if (npcOrigin === 'custom') {
      const next = updatedWorld.npcs.find((n) => n.id !== npcDraft.id);
      if (next) selectNpc(next);
      else startNewNpc();
    } else {
      const resetNpc = updatedWorld.npcs.find((n) => n.id === npcDraft.id);
      if (resetNpc) selectNpc(resetNpc);
    }
  };

  const handleSaveEnemy = async (e: React.FormEvent) => {
    e.preventDefault();
    const updatedWorld = await onSaveEntity('enemy', enemyDraft);
    if (!updatedWorld) return;
    setSelectedEnemyId(enemyDraft.id);
    setIsNewEnemy(false);
  };

  const handleDeleteEnemy = async () => {
    const updatedWorld = await onDeleteOrResetEntity('enemy', enemyDraft.id);
    if (!updatedWorld) return;
    if (enemyOrigin === 'custom') {
      const next = updatedWorld.enemies.find((en) => en.id !== enemyDraft.id);
      if (next) selectEnemy(next);
      else startNewEnemy();
    } else {
      const resetEnemy = updatedWorld.enemies.find((en) => en.id === enemyDraft.id);
      if (resetEnemy) selectEnemy(resetEnemy);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0B0E] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              setMode('npc');
              setSearch('');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'npc'
                ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                : 'text-[#9A968E] hover:text-[#F5F3EE]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            NPC ({world.npcs.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('enemy');
              setSearch('');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'enemy'
                ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                : 'text-[#9A968E] hover:text-[#F5F3EE]'
            }`}
          >
            <Skull className="w-3.5 h-3.5" />
            Враги и боссы ({world.enemies.length})
          </button>
        </div>

        <button
          type="button"
          onClick={mode === 'npc' ? startNewNpc : startNewEnemy}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {mode === 'npc' ? 'Новый NPC' : 'Новый враг'}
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
                placeholder={mode === 'npc' ? 'Поиск NPC...' : 'Поиск врага...'}
                className={`${EDITOR_INPUT_CLASS} pl-8`}
              />
            </div>
          </div>

          <div className="max-h-[620px] overflow-y-auto divide-y divide-white/[0.06]">
            {mode === 'npc'
              ? filteredNpcs.map((npc) => {
                  const active = !isNewNpc && selectedNpcId === npc.id;
                  const origin = formatOriginLabel(world.entityOrigins.npc[npc.id]);
                  const locObj = world.locationMap[npc.locationId];
                  const locName = locObj?.name ?? (npc.locationId || 'Не размещён');
                  const zoneObj =
                    locObj?.zones?.find((z) => z.id === npc.zoneId) ??
                    locObj?.zones?.find((z) => z.npcIds.includes(npc.id));
                  return (
                    <button
                      key={npc.id}
                      type="button"
                      onClick={() => selectNpc(npc)}
                      className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                        active ? 'bg-[#D4A853]/12' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#0B0B0E] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
                        <PixelNpcSprite spriteKey={npc.spriteKey} className="w-9 h-9" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#F5F3EE] truncate">
                            {npc.name}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {npc.recruitable === true && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                                Спутник
                              </span>
                            )}
                            {npc.canRoam === false && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/[0.06] text-[#B8B3AA] border border-white/[0.12]">
                                Закреплён
                              </span>
                            )}
                            <span className={`text-[10px] font-medium ${origin.className}`}>
                              {origin.text}
                            </span>
                          </div>
                        </div>
                        <p className="text-[11px] text-[#9A968E] truncate">
                          {npc.roleTitle} · {locName}
                          {zoneObj ? ` (${zoneObj.name})` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })
              : filteredEnemies.map((enemy) => {
                  const active = !isNewEnemy && selectedEnemyId === enemy.id;
                  const origin = formatOriginLabel(world.entityOrigins.enemy[enemy.id]);
                  return (
                    <button
                      key={enemy.id}
                      type="button"
                      onClick={() => selectEnemy(enemy)}
                      className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                        active ? 'bg-[#D4A853]/12' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#0B0B0E] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
                        <PixelEnemySprite spriteKey={enemy.spriteKey} className="w-9 h-9" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#F5F3EE] truncate">
                            {enemy.name}
                            {enemy.isBoss ? ' ★' : ''}
                          </span>
                          <span className={`text-[10px] font-medium shrink-0 ${origin.className}`}>
                            {origin.text}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono tabular-nums text-[#9A968E]">
                          Ур. {enemy.level} · HP {enemy.maxHp} · Атк {enemy.damage}
                        </p>
                      </div>
                    </button>
                  );
                })}
          </div>
        </div>

        {/* Right Editor Form */}
        <div className="lg:col-span-8">
          {mode === 'npc' ? (
            <form onSubmit={handleSaveNpc} className="space-y-4">
              <div className={EDITOR_SECTION_CLASS}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-[#0B0B0E] border border-white/[0.1] flex items-center justify-center overflow-hidden">
                      <PixelNpcSprite spriteKey={npcDraft.spriteKey} className="w-11 h-11" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#F5F3EE]">
                        {isNewNpc ? 'Новый персонаж (NPC)' : npcDraft.name || npcDraft.id}
                      </h3>
                      <p className="text-[11px] text-[#9A968E]">
                        Класс по экипировке:{' '}
                        <span style={{ color: derivedNpcClass.accentHex }}>
                          {derivedNpcClass.name}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!isNewNpc && npcOrigin !== 'builtin' && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={handleDeleteNpc}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-400/30 text-red-300 hover:bg-red-500/10 text-xs whitespace-nowrap cursor-pointer"
                      >
                        {npcOrigin === 'overridden' ? (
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
                      Сохранить NPC
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>ID (латиница, цифры, _)</label>
                    <input
                      type="text"
                      value={npcDraft.id}
                      disabled={!isNewNpc}
                      onChange={(e) =>
                        setNpcDraft((d) => ({ ...d, id: e.target.value.toLowerCase() }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono disabled:opacity-60`}
                      required
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Имя NPC</label>
                    <input
                      type="text"
                      value={npcDraft.name}
                      onChange={(e) => setNpcDraft((d) => ({ ...d, name: e.target.value }))}
                      placeholder="Например, Следопыт Каэл"
                      className={EDITOR_INPUT_CLASS}
                      required
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Титул / роль</label>
                    <input
                      type="text"
                      value={npcDraft.roleTitle}
                      onChange={(e) => setNpcDraft((d) => ({ ...d, roleTitle: e.target.value }))}
                      className={EDITOR_INPUT_CLASS}
                      required
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Локация нахождения</label>
                    <select
                      value={npcDraft.locationId}
                      onChange={(e) => {
                        const nextLocId = e.target.value;
                        const nextZones = world.locationMap[nextLocId]?.zones ?? [];
                        setNpcDraft((d) => ({
                          ...d,
                          locationId: nextLocId,
                          zoneId:
                            d.zoneId && nextZones.some((z) => z.id === d.zoneId)
                              ? d.zoneId
                              : nextZones[0]?.id,
                        }));
                      }}
                      className={EDITOR_INPUT_CLASS}
                    >
                      <option value="">Не размещён (скрыт)</option>
                      {world.locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} ({loc.type === 'peaceful' ? 'мирная' : 'боевая'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Зона / квартал (если есть)</label>
                    <select
                      value={npcDraft.zoneId ?? ''}
                      disabled={!(world.locationMap[npcDraft.locationId]?.zones?.length)}
                      onChange={(e) =>
                        setNpcDraft((d) => ({
                          ...d,
                          zoneId: e.target.value || undefined,
                        }))
                      }
                      className={`${EDITOR_INPUT_CLASS} disabled:opacity-50`}
                    >
                      <option value="">Автоматически / вся локация</option>
                      {(world.locationMap[npcDraft.locationId]?.zones ?? []).map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Пол</label>
                    <select
                      value={npcDraft.gender ?? 'male'}
                      onChange={(e) =>
                        setNpcDraft((d) => ({
                          ...d,
                          gender: e.target.value === 'female' ? 'female' : 'male',
                        }))
                      }
                      className={EDITOR_INPUT_CLASS}
                    >
                      <option value="male">Мужской</option>
                      <option value="female">Женский</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-x-6 gap-y-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-[#D5D1C8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(npcDraft.canRest)}
                        onChange={(e) => setNpcDraft((d) => ({ ...d, canRest: e.target.checked }))}
                        className="accent-[#D4A853]"
                      />
                      Может предоставить ночлег (восстановление сил)
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-[#D5D1C8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={npcDraft.recruitable === true}
                        onChange={(e) =>
                          setNpcDraft((d) => ({ ...d, recruitable: e.target.checked }))
                        }
                        className="accent-emerald-400"
                      />
                      Можно брать в отряд героя (спутник)
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-[#D5D1C8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={npcDraft.canRoam !== false}
                        onChange={(e) =>
                          setNpcDraft((d) => ({ ...d, canRoam: e.target.checked }))
                        }
                        className="accent-sky-400"
                      />
                      Может свободно перемещаться (когда нет магазина/квестов)
                    </label>
                  </div>
                </div>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>Спрайт персонажа</label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {NPC_SPRITE_OPTIONS.map((opt) => {
                      const chosen = npcDraft.spriteKey === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setNpcDraft((d) => ({ ...d, spriteKey: opt.key }))}
                          className={`p-2 rounded-lg border text-center flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                            chosen
                              ? 'border-[#D4A853] bg-[#D4A853]/12 text-[#F5F3EE]'
                              : 'border-white/[0.08] bg-[#0B0B0E] text-[#9A968E] hover:border-white/20'
                          }`}
                        >
                          <PixelNpcSprite spriteKey={opt.key} className="w-9 h-9" />
                          <span className="text-[10px] leading-tight line-clamp-1">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Краткая характеристика</label>
                    <textarea
                      rows={2}
                      value={npcDraft.description ?? ''}
                      onChange={(e) => setNpcDraft((d) => ({ ...d, description: e.target.value }))}
                      placeholder="Характер, роль в районе и отличительные черты персонажа"
                      className={EDITOR_INPUT_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>Голос озвучки (TTS)</label>
                      <select
                        value={npcDraft.voiceProfile?.voice ?? ''}
                        onChange={(e) => {
                          const nextVoice = e.target.value;
                          setNpcDraft((d) => ({
                            ...d,
                            voiceProfile: nextVoice
                              ? {
                                  model: d.voiceProfile?.model || 'gemini-3.8-flash-tts',
                                  voice: nextVoice,
                                  language: d.voiceProfile?.language || 'ru-RU',
                                  style: d.voiceProfile?.style || '',
                                }
                              : undefined,
                          }));
                        }}
                        className={EDITOR_INPUT_CLASS}
                      >
                        <option value="">Не назначен</option>
                        {npcDraft.voiceProfile?.voice &&
                          !ELDORIA_VOICE_OPTIONS.includes(npcDraft.voiceProfile.voice) && (
                            <option value={npcDraft.voiceProfile.voice}>
                              {npcDraft.voiceProfile.voice}
                            </option>
                          )}
                        {ELDORIA_VOICE_OPTIONS.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>Характер речи (стиль TTS)</label>
                      <input
                        type="text"
                        value={npcDraft.voiceProfile?.style ?? ''}
                        disabled={!npcDraft.voiceProfile?.voice}
                        onChange={(e) =>
                          setNpcDraft((d) => ({
                            ...d,
                            voiceProfile: d.voiceProfile
                              ? { ...d.voiceProfile, style: e.target.value }
                              : undefined,
                          }))
                        }
                        placeholder="Например: Warm, calm female healer speaking Russian"
                        className={`${EDITOR_INPUT_CLASS} disabled:opacity-50`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Реплика приветствия</label>
                    <textarea
                      rows={3}
                      value={npcDraft.greeting}
                      onChange={(e) => setNpcDraft((d) => ({ ...d, greeting: e.target.value }))}
                      className={EDITOR_INPUT_CLASS}
                      required
                    />
                  </div>
                  <EldoriaAudioField
                    value={npcDraft.greetingAudioUrl ?? ''}
                    onChange={(nextUrl) =>
                      setNpcDraft((d) => ({ ...d, greetingAudioUrl: nextUrl }))
                    }
                    label="Звуковая дорожка приветствия (опционально)"
                  />
                </div>
              </div>

              <div className={EDITOR_SECTION_CLASS}>
                <h4 className="text-xs font-semibold text-[#E5BC6B]">
                  Лавка и экипировка NPC
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>
                      Экипировано ({npcDraft.equippedIds.length})
                    </label>
                    <div className="max-h-44 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2 space-y-1">
                      {world.equipment.map((eq) => (
                        <label
                          key={eq.id}
                          className="flex items-center gap-2 text-[11px] text-[#C7C2B8] cursor-pointer hover:text-[#F5F3EE]"
                        >
                          <input
                            type="checkbox"
                            checked={npcDraft.equippedIds.includes(eq.id)}
                            onChange={() =>
                              setNpcDraft((d) => ({
                                ...d,
                                equippedIds: toggleIdInList(d.equippedIds, eq.id),
                              }))
                            }
                            className="accent-[#D4A853]"
                          />
                          <span className="truncate">{eq.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>
                      Продаёт снаряжение ({npcDraft.shopItemIds?.length ?? 0})
                    </label>
                    <div className="max-h-44 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2 space-y-1">
                      {world.equipment
                        .filter((eq) => (eq.buyGold ?? 0) > 0)
                        .map((eq) => (
                          <label
                            key={eq.id}
                            className="flex items-center gap-2 text-[11px] text-[#C7C2B8] cursor-pointer hover:text-[#F5F3EE]"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(npcDraft.shopItemIds?.includes(eq.id))}
                              onChange={() =>
                                setNpcDraft((d) => ({
                                  ...d,
                                  shopItemIds: toggleIdInList(d.shopItemIds, eq.id),
                                }))
                              }
                              className="accent-[#D4A853]"
                            />
                            <span className="truncate">
                              {eq.name} ({eq.buyGold} з.)
                            </span>
                          </label>
                        ))}
                    </div>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>
                      Продаёт расходники ({npcDraft.shopConsumableIds?.length ?? 0})
                    </label>
                    <div className="max-h-44 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2 space-y-1">
                      {world.consumables.map((cons) => (
                        <label
                          key={cons.id}
                          className="flex items-center gap-2 text-[11px] text-[#C7C2B8] cursor-pointer hover:text-[#F5F3EE]"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(npcDraft.shopConsumableIds?.includes(cons.id))}
                            onChange={() =>
                              setNpcDraft((d) => ({
                                ...d,
                                shopConsumableIds: toggleIdInList(d.shopConsumableIds, cons.id),
                              }))
                            }
                            className="accent-[#D4A853]"
                          />
                          <span className="truncate">
                            {cons.name} ({cons.buyGold} з.)
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveEnemy} className="space-y-4">
              <div className={EDITOR_SECTION_CLASS}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-[#0B0B0E] border border-white/[0.1] flex items-center justify-center overflow-hidden">
                      <PixelEnemySprite spriteKey={enemyDraft.spriteKey} className="w-11 h-11" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#F5F3EE]">
                        {isNewEnemy ? 'Новый противник' : enemyDraft.name || enemyDraft.id}
                      </h3>
                      <p className="text-[11px] font-mono text-[#9A968E]">
                        Ур. {enemyDraft.level} · HP {enemyDraft.maxHp} · Урон {enemyDraft.damage}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!isNewEnemy && enemyOrigin !== 'builtin' && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={handleDeleteEnemy}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-400/30 text-red-300 hover:bg-red-500/10 text-xs whitespace-nowrap cursor-pointer"
                      >
                        {enemyOrigin === 'overridden' ? (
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
                      Сохранить врага
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>ID врага</label>
                    <input
                      type="text"
                      value={enemyDraft.id}
                      disabled={!isNewEnemy}
                      onChange={(e) =>
                        setEnemyDraft((d) => ({ ...d, id: e.target.value.toLowerCase() }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono disabled:opacity-60`}
                      required
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Название врага</label>
                    <input
                      type="text"
                      value={enemyDraft.name}
                      onChange={(e) => setEnemyDraft((d) => ({ ...d, name: e.target.value }))}
                      placeholder="Например, Тёмный грифон"
                      className={EDITOR_INPUT_CLASS}
                      required
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Уровень</label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={enemyDraft.level}
                      onChange={(e) =>
                        setEnemyDraft((d) => ({ ...d, level: Number(e.target.value) || 1 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Макс. HP</label>
                    <input
                      type="number"
                      min={10}
                      max={50000}
                      value={enemyDraft.maxHp}
                      onChange={(e) =>
                        setEnemyDraft((d) => ({ ...d, maxHp: Number(e.target.value) || 10 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Урон</label>
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      value={enemyDraft.damage}
                      onChange={(e) =>
                        setEnemyDraft((d) => ({ ...d, damage: Number(e.target.value) || 1 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Защита</label>
                    <input
                      type="number"
                      min={0}
                      max={2000}
                      value={enemyDraft.defense}
                      onChange={(e) =>
                        setEnemyDraft((d) => ({ ...d, defense: Number(e.target.value) || 0 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Награда XP</label>
                    <input
                      type="number"
                      min={1}
                      max={50000}
                      value={enemyDraft.xpReward}
                      onChange={(e) =>
                        setEnemyDraft((d) => ({ ...d, xpReward: Number(e.target.value) || 1 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Золото (мин / макс)</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={enemyDraft.goldMin}
                        onChange={(e) =>
                          setEnemyDraft((d) => ({ ...d, goldMin: Number(e.target.value) || 0 }))
                        }
                        className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                      />
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={enemyDraft.goldMax}
                        onChange={(e) =>
                          setEnemyDraft((d) => ({ ...d, goldMax: Number(e.target.value) || 0 }))
                        }
                        className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Шанс дропа (0–1)</label>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      max={1}
                      value={enemyDraft.dropChance}
                      onChange={(e) =>
                        setEnemyDraft((d) => ({
                          ...d,
                          dropChance: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                        }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#D5D1C8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(enemyDraft.isBoss)}
                    onChange={(e) => setEnemyDraft((d) => ({ ...d, isBoss: e.target.checked }))}
                    className="accent-[#D4A853]"
                  />
                  Это босс (особая рамка и увеличенный приоритет)
                </label>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>Спрайт врага</label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {ENEMY_SPRITE_OPTIONS.map((opt) => {
                      const chosen = enemyDraft.spriteKey === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setEnemyDraft((d) => ({ ...d, spriteKey: opt.key }))}
                          className={`p-2 rounded-lg border text-center flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                            chosen
                              ? 'border-[#D4A853] bg-[#D4A853]/12 text-[#F5F3EE]'
                              : 'border-white/[0.08] bg-[#0B0B0E] text-[#9A968E] hover:border-white/20'
                          }`}
                        >
                          <PixelEnemySprite spriteKey={opt.key} className="w-9 h-9" />
                          <span className="text-[10px] leading-tight line-clamp-1">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>
                    Таблица трофеев ({enemyDraft.lootPoolIds.length} выбрано)
                  </label>
                  <div className="max-h-44 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {world.equipment.map((eq) => (
                      <label
                        key={eq.id}
                        className="flex items-center gap-2 text-[11px] text-[#C7C2B8] cursor-pointer hover:text-[#F5F3EE]"
                      >
                        <input
                          type="checkbox"
                          checked={enemyDraft.lootPoolIds.includes(eq.id)}
                          onChange={() =>
                            setEnemyDraft((d) => ({
                              ...d,
                              lootPoolIds: toggleIdInList(d.lootPoolIds, eq.id),
                            }))
                          }
                          className="accent-[#D4A853]"
                        />
                        <span className="truncate">
                          {eq.name} (ур. {eq.levelReq})
                        </span>
                      </label>
                    ))}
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
