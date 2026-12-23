import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Castle,
  ChevronRight,
  Coins,
  Gem,
  Heart,
  Loader2,
  MapPin,
  Moon,
  Package,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Swords,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '../../../api/client';
import {
  CASTLE_MATERIAL_IDS,
  CASTLE_MATERIAL_META,
  formatCastleCountdown,
  getCastleRoomBlueprint,
} from '../../../idleRpg/castleConstruction';
import { getTalismanById } from '../../../idleRpg/talismans';
import {
  EQUIPMENT_SLOT_LABELS,
  EQUIPMENT_SLOT_ORDER,
  RPG_RARITY_META,
  type AdminRpgPlayerDetailDTO,
  type AdminRpgPlayerSummaryDTO,
  type EquipmentTemplate,
  type RpgInventoryItemDTO,
} from '../../../types/idleRpg';

type PlayerFilter = 'all' | 'with_hero' | 'without_hero';
type PlayerSort = 'level' | 'battles' | 'gold' | 'name';

function formatStatBadges(tpl: EquipmentTemplate): string[] {
  const out: string[] = [];
  const s = tpl.stats;
  if (s.damage) out.push(`Урн +${s.damage}`);
  if (s.defense) out.push(`Защ +${s.defense}`);
  if (s.maxHp) out.push(`HP +${s.maxHp}`);
  if (s.maxFatigue) out.push(`Уст +${s.maxFatigue}`);
  if (s.critChance) out.push(`Крит +${s.critChance}%`);
  if (s.strength) out.push(`Сил +${s.strength}`);
  if (s.agility) out.push(`Лов +${s.agility}`);
  if (s.intellect) out.push(`Инт +${s.intellect}`);
  if (s.charisma) out.push(`Хар +${s.charisma}`);
  return out;
}

function formatDateRu(iso: string | null): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ProgressBar({
  value,
  max,
  colorClass,
  label,
  valueText,
}: {
  value: number;
  max: number;
  colorClass: string;
  label: string;
  valueText: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#9A968E]">{label}</span>
        <span className="font-mono tabular-nums text-[#F5F3EE]">{valueText}</span>
      </div>
      <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-200 ${colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  accentClass = 'text-[#F5F3EE]',
  hint,
}: {
  label: string;
  value: string | number;
  accentClass?: string;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/70 px-3 py-2.5">
      <div className="text-[11px] text-[#9A968E] truncate">{label}</div>
      <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${accentClass}`}>
        {typeof value === 'number' ? value.toLocaleString('ru-RU') : value}
      </div>
      {hint && <div className="mt-0.5 text-[10px] text-[#68655F] truncate">{hint}</div>}
    </div>
  );
}

function PlayerDetailView({ detail }: { detail: AdminRpgPlayerDetailDTO }) {
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [logExpanded, setLogExpanded] = useState(false);

  const { hero, user, statistics, castle, companions, inventory, active_quests, completed_quests } =
    detail;

  const equippedBySlot = useMemo(() => {
    const map = new Map<string, RpgInventoryItemDTO>();
    for (const item of inventory) {
      if (item.item_kind === 'equipment' && item.equipped_slot && !item.companion_npc_id) {
        map.set(item.equipped_slot, item);
      }
    }
    return map;
  }, [inventory]);

  const bagEquipment = useMemo(
    () =>
      inventory.filter(
        (item) => item.item_kind === 'equipment' && (!item.equipped_slot || item.companion_npc_id)
      ),
    [inventory]
  );

  const groupedConsumables = useMemo(() => {
    const map = new Map<string, { id: string; name: string; rarity: string; description: string; count: number }>();
    for (const item of inventory) {
      if (item.item_kind !== 'consumable' || !item.consumable) continue;
      const existing = map.get(item.consumable.id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.consumable.id, {
          id: item.consumable.id,
          name: item.consumable.name,
          rarity: item.consumable.rarity,
          description: item.consumable.description,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [inventory]);

  const companionNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of companions) map.set(c.npc_id, c.name);
    return map;
  }, [companions]);

  const roleLabel =
    user.role === 'admin' ? 'Админ' : user.role === 'premium' ? 'Премиум' : 'Игрок';

  return (
    <div className="space-y-4">
      {/* Identity & vitals card */}
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-xl font-semibold text-[#F5F3EE] truncate">
                {hero.character_created ? hero.character_name : 'Персонаж не создан'}
              </h3>
              <span className="font-mono text-xs text-[#9A968E]">@{user.username}</span>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/[0.06] border border-white/[0.08] text-[#D1CEC7]">
                {roleLabel}
              </span>
              {!user.is_active && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#FCA5A5]/15 border border-[#FCA5A5]/30 text-[#FCA5A5]">
                  Аккаунт отключён
                </span>
              )}
            </div>

            {hero.character_created && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9A968E]">
                <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: hero.class_info.accentHex }}>
                  <Shield className="w-3.5 h-3.5" />
                  {hero.class_info.name} · Ур. {hero.level}
                </span>
                <span>{hero.gender === 'female' ? 'Женский' : 'Мужской'}</span>
                <span>· {hero.backstory_info.name}</span>
                <span className="inline-flex items-center gap-1 text-[#D1CEC7]">
                  <MapPin className="w-3.5 h-3.5 text-[#D4A853]" />
                  {detail.location_name}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hero.is_sleeping && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#38BDF8]/15 border border-[#38BDF8]/30 text-[#7DD3FC]">
                <Moon className="w-3.5 h-3.5" />
                Спит ({formatCastleCountdown(hero.sleep_remaining_ms)})
              </span>
            )}
            {hero.in_battle_arena && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#FB7185]/15 border border-[#FB7185]/30 text-[#FDA4AF]">
                <Swords className="w-3.5 h-3.5" />
                В бою
              </span>
            )}
            {hero.is_exhausted && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#FBBF24]/15 border border-[#FBBF24]/30 text-[#FDE68A]">
                <Zap className="w-3.5 h-3.5" />
                Истощён
              </span>
            )}
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#D4A853]/12 border border-[#D4A853]/30 font-mono text-sm font-semibold tabular-nums text-[#FDE68A]">
              <Coins className="w-4 h-4 text-[#D4A853]" />
              <span>{hero.gold.toLocaleString('ru-RU')} зол.</span>
            </div>
          </div>
        </div>

        {hero.character_created && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-white/[0.06]">
            <ProgressBar
              label="Здоровье (HP)"
              value={hero.hp}
              max={hero.max_hp}
              colorClass="bg-emerald-500"
              valueText={`${hero.hp} / ${hero.max_hp}`}
            />
            <ProgressBar
              label="Усталость"
              value={hero.fatigue}
              max={hero.max_fatigue}
              colorClass={hero.is_exhausted ? 'bg-rose-500' : 'bg-amber-400'}
              valueText={`${hero.fatigue} / ${hero.max_fatigue}`}
            />
            <ProgressBar
              label={`Опыт до ${hero.level + 1} ур.`}
              value={hero.xp}
              max={hero.xp_to_next}
              colorClass="bg-sky-400"
              valueText={`${hero.xp} / ${hero.xp_to_next}`}
            />
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 sm:p-5 space-y-3">
        <h4 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#D4A853]" />
          <span>Характеристики героя</span>
        </h4>
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2.5">
          <StatTile label="Урон" value={hero.stats.damage} accentClass="text-[#FDA4AF]" />
          <StatTile label="Защита" value={hero.stats.defense} accentClass="text-[#93C5FD]" />
          <StatTile label="Макс. HP" value={hero.stats.maxHp} accentClass="text-[#6EE7B7]" />
          <StatTile label="Усталость" value={hero.stats.maxFatigue} accentClass="text-[#FDE68A]" />
          <StatTile label="Крит %" value={`${hero.stats.critChance}%`} accentClass="text-[#FDBA74]" />
          <StatTile label="Сила" value={hero.stats.strength} />
          <StatTile label="Ловкость" value={hero.stats.agility} />
          <StatTile label="Интеллект" value={hero.stats.intellect} />
          <StatTile label="Харизма" value={hero.stats.charisma} />
        </div>

        {hero.active_fatigue_buffs.length > 0 && (
          <div className="pt-2 flex flex-wrap gap-2">
            {hero.active_fatigue_buffs.map((buff) => (
              <span
                key={buff.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] bg-amber-500/12 border border-amber-500/30 text-amber-200"
              >
                <Zap className="w-3 h-3" />
                {buff.name} (+{buff.max_fatigue_bonus} уст., {formatCastleCountdown(buff.remaining_ms)})
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Statistics */}
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
            <Swords className="w-4 h-4 text-[#D4A853]" />
            <span>Статистика игрока</span>
          </h4>
          <span className="text-[11px] text-[#9A968E]">
            Обновлён: {formatDateRu(detail.updated_at)}
            {detail.created_at ? ` · Создан: ${formatDateRu(detail.created_at)}` : ''}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <StatTile label="Побед в боях" value={statistics.battles_won} accentClass="text-[#4ADE80]" />
          <StatTile
            label="Завершено квестов"
            value={statistics.quests_completed_count}
            hint={`Уникальных: ${statistics.unique_quests_completed}`}
          />
          <StatTile
            label="Активных квестов"
            value={statistics.active_quests_count}
            hint={`Дейликов сегодня: ${statistics.daily_quests_completed_today}`}
          />
          <StatTile
            label="Е-баллы в Элдории сегодня"
            value={`${statistics.site_coins_earned_today} / ${statistics.site_coins_daily_limit}`}
            accentClass="text-[#FDE68A]"
            hint={`Баланс на сайте: ${statistics.coins_balance.toLocaleString('ru-RU')} Е`}
          />
          <StatTile
            label="Экипировки в сумке"
            value={statistics.total_equipment_count}
            hint={`Надето: ${statistics.equipped_items_count}`}
          />
          <StatTile label="Расходников" value={statistics.total_consumables_count} />
          <StatTile
            label="Спутников в отряде"
            value={statistics.companions_count}
            accentClass="text-[#7DD3FC]"
          />
          <StatTile
            label="Талисманы"
            value={`${statistics.held_talismans_count} / ${statistics.vaulted_talismans_count}`}
            hint="На руках / В хранилище"
            accentClass="text-[#C4B5FD]"
          />
        </div>
      </div>

      {/* Castle Resources & Rooms */}
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
            <Castle className="w-4 h-4 text-[#D4A853]" />
            <span>Инвентарь ресурсов и замок</span>
          </h4>
          <span className="text-xs text-[#9A968E]">
            Построено комнат:{' '}
            <strong className="font-mono text-[#F5F3EE]">{castle.built_room_ids.length}</strong> /{' '}
            {castle.rooms.length}
            {hero.castle_unlocked ? ' · Замок открыт' : ' · Замок закрыт'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {CASTLE_MATERIAL_IDS.map((matId) => {
            const meta = CASTLE_MATERIAL_META[matId];
            return (
              <div
                key={matId}
                className={`rounded-lg border px-3 py-2.5 ${meta.borderClass} ${meta.bgClass}`}
              >
                <div className={`text-[11px] font-medium ${meta.textClass}`}>{meta.name}</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#F5F3EE]">
                  {castle.materials[matId].toLocaleString('ru-RU')}
                </div>
              </div>
            );
          })}
        </div>

        {castle.active_build && (
          <div className="rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/10 px-3 py-2 text-xs text-[#FDE68A] flex items-center justify-between gap-2">
            <span>
              Сейчас строится:{' '}
              <strong>
                {getCastleRoomBlueprint(castle.active_build.room_id)?.name ??
                  castle.active_build.room_id}
              </strong>
            </span>
            <span className="font-mono tabular-nums">
              {formatCastleCountdown(castle.active_build.remaining_ms)}
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {castle.rooms.map((room) => {
            const bp = getCastleRoomBlueprint(room.room_id);
            const cls =
              room.status === 'built'
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200'
                : room.status === 'building'
                  ? 'border-[#D4A853]/40 bg-[#D4A853]/12 text-[#FDE68A]'
                  : room.status === 'available'
                    ? 'border-white/15 bg-white/[0.04] text-[#D1CEC7]'
                    : 'border-white/[0.06] bg-white/[0.02] text-[#68655F]';
            const statusText =
              room.status === 'built'
                ? 'готово'
                : room.status === 'building'
                  ? 'строится'
                  : room.status === 'available'
                    ? 'доступно'
                    : 'закрыто';
            return (
              <span
                key={room.room_id}
                className={`px-2 py-1 rounded-md border text-[11px] ${cls}`}
              >
                {bp?.name ?? room.room_id} · {statusText}
              </span>
            );
          })}
        </div>
      </div>

      {/* Equipment & Inventory */}
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 sm:p-5 space-y-4">
        <h4 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
          <Package className="w-4 h-4 text-[#D4A853]" />
          <span>Экипировка и инвентарь ({inventory.length})</span>
        </h4>

        {/* Equipped slots */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-[#9A968E]">Надето на герое</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {EQUIPMENT_SLOT_ORDER.map((slot) => {
              const entry = equippedBySlot.get(slot);
              const tpl = entry?.template;
              const rarity = tpl ? RPG_RARITY_META[tpl.rarity] : null;
              return (
                <div
                  key={slot}
                  className={`rounded-lg border px-3 py-2 ${
                    rarity ? `${rarity.borderClass} ${rarity.bgClass}` : 'border-white/[0.08] bg-[#0B0B0E]/60'
                  }`}
                >
                  <div className="text-[10px] uppercase tracking-wider text-[#9A968E]">
                    {EQUIPMENT_SLOT_LABELS[slot]}
                  </div>
                  {tpl ? (
                    <>
                      <div className={`text-xs font-semibold truncate ${rarity?.textClass ?? 'text-[#F5F3EE]'}`}>
                        {tpl.name}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#D1CEC7] truncate">
                        {formatStatBadges(tpl).join(' · ') || 'Без бонусов'}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-[#68655F]">Пусто</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Talismans */}
        {(hero.held_talisman_ids.length > 0 || hero.vaulted_talisman_ids.length > 0) && (
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <div className="text-xs font-medium text-[#9A968E] flex items-center gap-1.5">
              <Gem className="w-3.5 h-3.5 text-[#C4B5FD]" />
              <span>Талисманы</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {hero.held_talisman_ids.map((id) => (
                <span
                  key={`held-${id}`}
                  className="px-2 py-1 rounded-md border border-[#C4B5FD]/40 bg-[#C4B5FD]/12 text-[11px] text-[#DDD6FE]"
                >
                  {getTalismanById(id)?.name ?? id} (на руках)
                </span>
              ))}
              {hero.vaulted_talisman_ids.map((id) => (
                <span
                  key={`vault-${id}`}
                  className="px-2 py-1 rounded-md border border-white/15 bg-white/[0.04] text-[11px] text-[#9A968E]"
                >
                  {getTalismanById(id)?.name ?? id} (в хранилище)
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Consumables */}
        <div className="space-y-2 pt-2 border-t border-white/[0.06]">
          <div className="text-xs font-medium text-[#9A968E]">
            Расходники ({statistics.total_consumables_count})
          </div>
          {groupedConsumables.length === 0 ? (
            <p className="text-xs text-[#68655F]">Расходников нет.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {groupedConsumables.map((c) => {
                const rarity = RPG_RARITY_META[c.rarity as keyof typeof RPG_RARITY_META] ?? RPG_RARITY_META.common;
                return (
                  <div
                    key={c.id}
                    className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 ${rarity.borderClass} ${rarity.bgClass}`}
                  >
                    <div className="min-w-0">
                      <div className={`text-xs font-semibold truncate ${rarity.textClass}`}>
                        {c.name}
                      </div>
                      <div className="text-[10px] text-[#9A968E] truncate">{c.description}</div>
                    </div>
                    <span className="font-mono text-sm font-bold tabular-nums text-[#F5F3EE] shrink-0">
                      ×{c.count}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bag Equipment */}
        <div className="space-y-2 pt-2 border-t border-white/[0.06]">
          <div className="text-xs font-medium text-[#9A968E]">
            Экипировка в сумке и на спутниках ({bagEquipment.length})
          </div>
          {bagEquipment.length === 0 ? (
            <p className="text-xs text-[#68655F]">Свободной экипировки нет.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
              {bagEquipment.map((item) => {
                const tpl = item.template;
                if (!tpl) return null;
                const rarity = RPG_RARITY_META[tpl.rarity];
                const companionName = item.companion_npc_id
                  ? companionNameById.get(item.companion_npc_id) ?? item.companion_npc_id
                  : null;
                return (
                  <div
                    key={item.instance_id}
                    className={`rounded-lg border px-3 py-2 ${rarity.borderClass} ${rarity.bgClass}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-semibold truncate ${rarity.textClass}`}>
                        {tpl.name}
                      </span>
                      <span className="text-[10px] text-[#9A968E] shrink-0">
                        {EQUIPMENT_SLOT_LABELS[tpl.slot]}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#D1CEC7] truncate">
                      {formatStatBadges(tpl).join(' · ') || 'Без бонусов'}
                    </div>
                    {companionName && (
                      <div className="mt-0.5 text-[10px] text-[#7DD3FC]">
                        На спутнике: {companionName}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Companions */}
      {companions.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 sm:p-5 space-y-3">
          <h4 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#D4A853]" />
            <span>Отряд ({companions.length})</span>
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {companions.map((comp) => (
              <div
                key={comp.npc_id}
                className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/70 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F5F3EE] truncate">{comp.name}</div>
                    <div className="text-[11px] text-[#9A968E]">
                      {comp.class_info.name} · Ур. {comp.level}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[#6EE7B7]">
                    <Heart className="w-3.5 h-3.5" />
                    {comp.hp}/{comp.max_hp}
                  </div>
                </div>
                <div className="text-[11px] text-[#D1CEC7] flex flex-wrap gap-x-3 gap-y-1">
                  <span>Урон: {comp.stats.damage}</span>
                  <span>Защита: {comp.stats.defense}</span>
                  <span>Крит: {comp.stats.critChance}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active & Completed Quests */}
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 sm:p-5 space-y-3">
        <h4 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
          <ScrollText className="w-4 h-4 text-[#D4A853]" />
          <span>
            Квесты (активных: {active_quests.length}, завершённых: {completed_quests.length})
          </span>
        </h4>

        {active_quests.length === 0 ? (
          <p className="text-xs text-[#68655F]">Активных квестов нет.</p>
        ) : (
          <div className="space-y-2">
            {active_quests.map((q) => (
              <div
                key={q.quest_id}
                className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#F5F3EE] truncate">{q.title}</div>
                  <div className="text-[11px] text-[#9A968E]">
                    {q.npc_name ? `${q.npc_name} · ` : ''}Этап: {q.stage_id}
                  </div>
                </div>
                {q.kills_required > 0 && (
                  <span className="font-mono tabular-nums text-[#FDE68A]">
                    {q.kills_done}/{q.kills_required}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {completed_quests.length > 0 && (
          <div className="pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              aria-expanded={completedExpanded}
              onClick={() => setCompletedExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4A853] hover:text-[#E5BC6B] cursor-pointer"
            >
              <ChevronRight
                className={`w-3.5 h-3.5 transition-transform ${completedExpanded ? 'rotate-90' : ''}`}
              />
              <span>Завершённые квесты ({completed_quests.length})</span>
            </button>
            {completedExpanded && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {completed_quests.map((q) => (
                  <span
                    key={q.quest_id}
                    className="px-2 py-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-[11px] text-emerald-200"
                  >
                    {q.title}
                    {q.repeatable_daily ? ' (ежедн.)' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Recent journal log */}
      {detail.recent_log.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 sm:p-5">
          <button
            type="button"
            aria-expanded={logExpanded}
            onClick={() => setLogExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5F3EE] hover:text-[#D4A853] cursor-pointer"
          >
            <ChevronRight
              className={`w-4 h-4 text-[#D4A853] transition-transform ${logExpanded ? 'rotate-90' : ''}`}
            />
            <span>Последние записи журнала ({detail.recent_log.length})</span>
          </button>
          {logExpanded && (
            <div className="mt-3 space-y-1.5 max-h-64 overflow-y-auto pr-1 text-xs">
              {detail.recent_log.slice(0, 25).map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-md bg-[#0B0B0E]/70 border border-white/[0.05] px-2.5 py-1.5 text-[#D1CEC7]"
                >
                  {entry.text}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminEldoriaPlayersPanel() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PlayerFilter>('all');
  const [sortBy, setSortBy] = useState<PlayerSort>('level');
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  const playersQuery = useQuery({
    queryKey: ['admin-idle-rpg-players'],
    queryFn: api.listAdminIdleRpgPlayers,
    staleTime: 15_000,
  });

  const players = playersQuery.data ?? [];

  const totals = useMemo(() => {
    let heroes = 0;
    let battles = 0;
    let quests = 0;
    let gold = 0;
    for (const p of players) {
      if (p.character_created) heroes += 1;
      battles += p.battles_won;
      quests += p.quests_completed_count;
      gold += p.gold;
    }
    return { heroes, battles, quests, gold };
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = players.filter((p) => {
      if (filter === 'with_hero' && !p.character_created) return false;
      if (filter === 'without_hero' && p.character_created) return false;
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        p.character_name.toLowerCase().includes(q) ||
        p.location_name.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (a.character_created !== b.character_created) {
        return a.character_created ? -1 : 1;
      }
      if (sortBy === 'battles') return b.battles_won - a.battles_won;
      if (sortBy === 'gold') return b.gold - a.gold;
      if (sortBy === 'name') {
        const na = a.character_name || a.username;
        const nb = b.character_name || b.username;
        return na.localeCompare(nb, 'ru', { sensitivity: 'base' });
      }
      if (b.level !== a.level) return b.level - a.level;
      return b.battles_won - a.battles_won;
    });
    return list;
  }, [players, search, filter, sortBy]);

  const effectiveSelectedId =
    selectedUserId && filteredPlayers.some((p) => p.user_id === selectedUserId)
      ? selectedUserId
      : (filteredPlayers[0]?.user_id ?? null);

  const detailQuery = useQuery({
    queryKey: ['admin-idle-rpg-player-detail', effectiveSelectedId],
    queryFn: () => api.getAdminIdleRpgPlayerDetail(effectiveSelectedId!),
    enabled: effectiveSelectedId !== null,
    staleTime: 10_000,
  });

  const handleRefresh = () => {
    void playersQuery.refetch();
    if (effectiveSelectedId !== null) {
      void detailQuery.refetch();
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-white/[0.08] bg-[#14141A] px-4 py-3">
          <div className="text-[11px] text-[#9A968E]">Персонажей создано</div>
          <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-[#F5F3EE]">
            {totals.heroes}{' '}
            <span className="text-xs font-normal text-[#68655F]">/ {players.length}</span>
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#14141A] px-4 py-3">
          <div className="text-[11px] text-[#9A968E]">Побед в боях</div>
          <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-[#4ADE80]">
            {totals.battles.toLocaleString('ru-RU')}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#14141A] px-4 py-3">
          <div className="text-[11px] text-[#9A968E]">Квестов завершено</div>
          <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-[#7DD3FC]">
            {totals.quests.toLocaleString('ru-RU')}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#14141A] px-4 py-3">
          <div className="text-[11px] text-[#9A968E]">Золото в мире</div>
          <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-[#FDE68A]">
            {totals.gold.toLocaleString('ru-RU')}
          </div>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#68655F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по нику, имени героя или локации..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
          />
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as PlayerFilter)}
          aria-label="Фильтр игроков"
          className="px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
        >
          <option value="all" className="bg-[#14141A]">Все пользователи</option>
          <option value="with_hero" className="bg-[#14141A]">Только с героем</option>
          <option value="without_hero" className="bg-[#14141A]">Без героя</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as PlayerSort)}
          aria-label="Сортировка игроков"
          className="px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
        >
          <option value="level" className="bg-[#14141A]">По уровню</option>
          <option value="battles" className="bg-[#14141A]">По победам</option>
          <option value="gold" className="bg-[#14141A]">По золоту</option>
          <option value="name" className="bg-[#14141A]">По имени</option>
        </select>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={playersQuery.isFetching || detailQuery.isFetching}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#F5F3EE] transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${playersQuery.isFetching || detailQuery.isFetching ? 'animate-spin' : ''}`}
          />
          <span>Обновить</span>
        </button>
      </div>

      {playersQuery.isLoading ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-8 flex items-center justify-center gap-2 text-sm text-[#9A968E]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Загрузка списка игроков...</span>
        </div>
      ) : playersQuery.isError ? (
        <div className="rounded-xl border border-[#FCA5A5]/30 bg-[#14141A] p-6 text-sm text-[#FCA5A5]">
          Не удалось загрузить список персонажей игроков.
        </div>
      ) : filteredPlayers.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-8 text-center text-sm text-[#9A968E]">
          Подходящих игроков не найдено.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-4 items-start">
          {/* Player list */}
          <div className="rounded-xl border border-white/[0.08] bg-[#14141A] overflow-hidden max-h-[75vh] overflow-y-auto divide-y divide-white/[0.06]">
            {filteredPlayers.map((p: AdminRpgPlayerSummaryDTO) => {
              const selected = p.user_id === effectiveSelectedId;
              const totalMaterials =
                p.materials.wood + p.materials.metal + p.materials.stone + p.materials.luxury;
              return (
                <button
                  key={p.user_id}
                  type="button"
                  onClick={() => setSelectedUserId(p.user_id)}
                  className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#D4A853]/14 border-l-2 border-l-[#D4A853]'
                      : 'hover:bg-white/[0.03] border-l-2 border-l-transparent'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: p.character_created ? p.class_accent_hex : '#52525B',
                          }}
                        />
                        <span className="text-sm font-semibold text-[#F5F3EE] truncate">
                          {p.character_created ? p.character_name : p.username}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9A968E] truncate">
                        @{p.username}
                        {p.character_created ? ` · ${p.class_name}` : ' · герой не создан'}
                      </div>
                    </div>
                    {p.character_created && (
                      <span className="font-mono text-xs font-bold tabular-nums px-1.5 py-0.5 rounded bg-white/[0.06] text-[#FDE68A] shrink-0">
                        Ур.{p.level}
                      </span>
                    )}
                  </div>

                  {p.character_created && (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-[#9A968E]">
                      <span className="text-[#FDE68A]">{p.gold} з.</span>
                      <span className="text-[#4ADE80]">{p.battles_won} поб.</span>
                      <span>{p.quests_completed_count} кв.</span>
                      <span>{totalMaterials} рес.</span>
                      {p.is_sleeping && <span className="text-[#7DD3FC]">спит</span>}
                      {p.in_battle_arena && <span className="text-[#FDA4AF]">бой</span>}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Detail panel */}
          <div>
            {detailQuery.isLoading ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-8 flex items-center justify-center gap-2 text-sm text-[#9A968E]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Загрузка карточки персонажа...</span>
              </div>
            ) : detailQuery.isError || !detailQuery.data ? (
              <div className="rounded-xl border border-[#FCA5A5]/30 bg-[#14141A] p-6 text-sm text-[#FCA5A5]">
                Не удалось загрузить данные выбранного игрока.
              </div>
            ) : (
              <PlayerDetailView detail={detailQuery.data} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
