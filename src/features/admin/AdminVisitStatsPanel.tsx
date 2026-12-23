import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  Users,
  Wifi,
} from 'lucide-react';
import { api } from '../../api/client';
import { USER_ROLE_LABELS, type AdminDailyVisitPointDTO, type AdminUserVisitRowDTO } from '../../types';

type DayRange = 7 | 14 | 30;
type UserFilter = 'all' | 'online' | 'recent_7d' | 'inactive';

function parseUtcMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatExactDateTime(raw: string | null | undefined): string {
  const ms = parseUtcMs(raw);
  if (ms === null) return 'Никогда';
  return new Date(ms).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRelativeTime(raw: string | null | undefined, nowMs: number): string {
  const ms = parseUtcMs(raw);
  if (ms === null) return 'не заходил(а)';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return 'только что';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч назад`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'вчера';
  if (diffDays < 30) return `${diffDays} дн. назад`;
  return formatExactDateTime(raw);
}

function formatShortDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}.${parts[1]}`;
}

export function AdminVisitStatsPanel() {
  const [days, setDays] = useState<DayRange>(14);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');

  const statsQuery = useQuery({
    queryKey: ['admin-visit-stats', days],
    queryFn: () => api.getAdminVisitStats(days),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
  });

  const data = statsQuery.data;
  const nowMs = useMemo(
    () => (data?.generated_at ? Date.parse(data.generated_at) : Date.now()),
    [data?.generated_at]
  );

  const maxUniqueInSeries = useMemo(() => {
    if (!data) return 1;
    return Math.max(1, ...data.daily_series.map((p) => p.unique_users));
  }, [data]);

  const filteredUsers = useMemo<AdminUserVisitRowDTO[]>(() => {
    const rows = data?.users ?? [];
    const q = search.trim().toLowerCase();
    return rows.filter((u) => {
      if (filter === 'online' && !u.is_online) return false;
      if (filter === 'recent_7d' && u.visits_days_7d <= 0) return false;
      if (filter === 'inactive' && u.visits_days_30d > 0) return false;
      if (!q) return true;
      return u.username.toLowerCase().includes(q);
    });
  }, [data?.users, search, filter]);

  if (statsQuery.isLoading) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-10 flex items-center justify-center gap-2.5 text-sm text-[#9A968E]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Загрузка статистики посещений...</span>
      </div>
    );
  }

  if (statsQuery.isError || !data) {
    return (
      <div className="rounded-xl border border-[#FCA5A5]/30 bg-[#141419] p-6 text-sm text-[#FCA5A5]">
        Не удалось загрузить статистику посещений пользователей.
      </div>
    );
  }

  const todaySharePct =
    data.active_users > 0 ? Math.round((data.unique_today / data.active_users) * 100) : 0;

  return (
    <section className="space-y-5" aria-label="Статистика посещений и онлайн">
      {/* Header / Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F5F3EE] flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#D4A853]" />
            <span>Посещения и онлайн</span>
          </h2>
          <p className="mt-0.5 text-xs text-[#9A968E]">
            Обновляется автоматически каждые 30 секунд. «Онлайн» учитывает открытые вкладки и
            активность за последние 5 минут.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void statsQuery.refetch()}
          disabled={statsQuery.isFetching}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/12 bg-[#141419] hover:bg-white/[0.05] text-xs font-medium text-[#F5F3EE] transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${statsQuery.isFetching ? 'animate-spin' : ''}`} />
          <span>Обновить</span>
        </button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-emerald-500/30 bg-[#141419] p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[#9A968E]">
            <span>Сейчас онлайн</span>
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              live
            </span>
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-300">
            {data.online_count}
          </div>
          <div className="mt-1 text-[11px] text-[#9A968E]">
            Вкладок: {data.online_connections}
            {data.guest_connections > 0 ? ` · гостей: ${data.guest_connections}` : ''}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-4">
          <div className="text-xs text-[#9A968E]">Сегодня</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#FDE68A]">
            {data.unique_today}
          </div>
          <div className="mt-1 text-[11px] text-[#9A968E]">
            {todaySharePct}% от {data.active_users} активных
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-4">
          <div className="text-xs text-[#9A968E]">За 7 дней</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#7DD3FC]">
            {data.unique_7d}
          </div>
          <div className="mt-1 text-[11px] text-[#9A968E]">уникальных пользователей</div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-4">
          <div className="text-xs text-[#9A968E]">За 30 дней</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#F5F3EE]">
            {data.unique_30d}
          </div>
          <div className="mt-1 text-[11px] text-[#9A968E]">
            всего аккаунтов: {data.total_users}
          </div>
        </div>
      </div>

      {/* Currently online list */}
      <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
            <Wifi className="w-4 h-4 text-emerald-400" />
            <span>Кто сейчас на сайте ({data.online_users.length})</span>
          </h3>
          {data.guest_connections > 0 && (
            <span className="text-xs text-[#9A968E]">
              Гостевых вкладок: <strong className="font-mono text-[#F5F3EE]">{data.guest_connections}</strong>
            </span>
          )}
        </div>

        {data.online_users.length === 0 ? (
          <p className="text-xs text-[#9A968E]">Сейчас нет авторизованных пользователей онлайн.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {data.online_users.map((u) => (
              <div
                key={u.user_id}
                className="rounded-lg border border-emerald-500/20 bg-[#0B0B0E]/80 px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        u.is_live_sse ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                      }`}
                    />
                    <span className="text-sm font-semibold text-[#F5F3EE] truncate">
                      {u.username}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#9A968E] truncate">
                    {USER_ROLE_LABELS[u.role] ?? u.role} ·{' '}
                    {u.is_live_sse
                      ? `в сети (${u.connections_count} вкл.)`
                      : formatRelativeTime(u.last_seen_at, nowMs)}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-xs tabular-nums text-[#FDE68A]">
                    {u.hits_today} отм.
                  </div>
                  <div className="text-[10px] text-[#68655F]">сегодня</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Daily visits bar chart */}
      <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#D4A853]" />
            <span>Посещаемость по дням</span>
          </h3>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0B0E] border border-white/[0.08]">
            {([7, 14, 30] as const).map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => setDays(range)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  days === range
                    ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                    : 'text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                {range} дн.
              </button>
            ))}
          </div>
        </div>

        <div className="h-44 flex items-end gap-1.5 sm:gap-2 pt-6 px-1">
          {data.daily_series.map((point: AdminDailyVisitPointDTO, idx) => {
            const heightPct =
              point.unique_users > 0
                ? Math.max(8, Math.round((point.unique_users / maxUniqueInSeries) * 100))
                : 2;
            const isToday = idx === data.daily_series.length - 1;
            const showLabel = days <= 14 || idx % 3 === 0 || isToday;

            return (
              <div
                key={point.date_key}
                title={`${point.date_key}: ${point.unique_users} уникальных, ${point.total_hits} отметок активности`}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 min-w-0 group"
              >
                <span
                  className={`font-mono text-[10px] tabular-nums transition-opacity ${
                    point.unique_users > 0
                      ? 'text-[#F5F3EE] opacity-85 group-hover:opacity-100'
                      : 'text-[#68655F] opacity-0 group-hover:opacity-100'
                  }`}
                >
                  {point.unique_users}
                </span>
                <div className="w-full flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-md transition-all duration-200 ${
                      point.unique_users === 0
                        ? 'bg-white/[0.06]'
                        : isToday
                          ? 'bg-[#D4A853] group-hover:bg-[#E5BC6B]'
                          : 'bg-sky-500/75 group-hover:bg-sky-400'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span
                  className={`font-mono text-[10px] tabular-nums whitespace-nowrap ${
                    isToday ? 'text-[#D4A853] font-semibold' : 'text-[#9A968E]'
                  }`}
                >
                  {showLabel ? formatShortDate(point.date_key) : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* All users visit table */}
      <div className="rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden">
        <div className="p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-[#F5F3EE] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#D4A853]" />
            <span>Журнал активности пользователей ({filteredUsers.length})</span>
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#68655F] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по нику..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none w-44"
              />
            </div>

            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as UserFilter)}
              aria-label="Фильтр активности"
              className="px-2.5 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            >
              <option value="all" className="bg-[#141419]">Все</option>
              <option value="online" className="bg-[#141419]">Только онлайн</option>
              <option value="recent_7d" className="bg-[#141419]">Были за 7 дней</option>
              <option value="inactive" className="bg-[#141419]">Не были 30 дней</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0B0B0E]/60 text-[#9A968E] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Пользователь</th>
                <th className="py-2.5 px-3 font-medium">Статус</th>
                <th className="py-2.5 px-3 font-medium">Последний визит</th>
                <th className="py-2.5 px-3 font-medium text-right">Дней (7д / 30д / всего)</th>
                <th className="py-2.5 px-4 font-medium text-right">Отметок (сегодня / всего)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-[#9A968E]">
                    Пользователи не найдены.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.user_id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#F5F3EE]">{u.username}</div>
                      <div className="text-[11px] text-[#68655F]">
                        {USER_ROLE_LABELS[u.role] ?? u.role}
                        {!u.is_active ? ' · отключён' : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {u.is_online ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          {u.is_live_sse ? 'Онлайн' : 'Недавно'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[#9A968E] text-[11px]">
                          Оффлайн
                        </span>
                      )}
                    </td>
                    <td
                      className="py-2.5 px-3 whitespace-nowrap text-[#D1CEC7]"
                      title={formatExactDateTime(u.last_seen_at)}
                    >
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[#68655F]" />
                        {formatRelativeTime(u.last_seen_at, nowMs)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#D1CEC7] whitespace-nowrap">
                      {u.visits_days_7d} / {u.visits_days_30d} / {u.total_visit_days}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="text-[#FDE68A]">{u.hits_today}</span>
                      <span className="text-[#68655F]"> / {u.total_hits}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
