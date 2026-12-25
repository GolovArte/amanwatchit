import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Users } from 'lucide-react';
import { api } from '../api/client';
import { USER_ROLE_LABELS } from '../types';

function parseUtcMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatShortRelativeTime(raw: string | null | undefined, nowMs: number): string {
  const ms = parseUtcMs(raw);
  if (ms === null) return 'недавно';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return 'только что';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч назад`;
  return 'ранее';
}

export function AdminOnlineBadge({ isAdmin = false }: { isAdmin?: boolean }) {
  const location = useLocation();
  const containerRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);

  const isOpen = hovered || pinned;

  const statsQuery = useQuery({
    queryKey: ['online-presence'],
    queryFn: () => api.getOnlinePresence(),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
  });

  useEffect(() => {
    setHovered(false);
    setPinned(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!pinned) return;

    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setPinned(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pinned]);

  const data = statsQuery.data;
  const onlineCount = data?.online_count ?? 0;
  const onlineUsers = data?.online_users ?? [];
  const nowMs = data?.generated_at ? Date.parse(data.generated_at) : Date.now();
  const hasLive = onlineCount > 0;

  return (
    <div
      ref={containerRef}
      className="relative shrink-0"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={() => setPinned((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        aria-label={
          data
            ? `Сейчас онлайн: ${onlineCount}. Наведите или нажмите, чтобы посмотреть список.`
            : 'Загрузка онлайна'
        }
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          hasLive
            ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300 hover:border-emerald-400/60 hover:bg-emerald-500/20'
            : 'border-white/12 bg-white/[0.04] text-[#9A968E] hover:border-white/25 hover:text-[#F5F3EE]'
        }`}
      >
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          {hasLive && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          )}
          <span
            className={`relative inline-flex rounded-full h-2 w-2 ${
              hasLive ? 'bg-emerald-400' : 'bg-[#68655F]'
            }`}
          />
        </span>
        <Users className="w-3.5 h-3.5 shrink-0 hidden sm:inline" aria-hidden="true" />
        <span>{data ? onlineCount : '—'}</span>
      </button>

      {isOpen && (
        <div
          role="tooltip"
          className="absolute right-0 top-full pt-2 w-72 max-w-[calc(100vw-2rem)] z-50"
        >
          <div className="rounded-xl border border-white/15 bg-[#141419]/90 backdrop-blur-xl shadow-2xl p-3 space-y-2.5 text-left">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F5F3EE]">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    hasLive ? 'bg-emerald-400' : 'bg-[#68655F]'
                  }`}
                />
                <span>Сейчас онлайн ({data ? onlineUsers.length : '...'})</span>
              </div>
              {data && (
                <span className="text-[10px] font-mono tabular-nums text-[#9A968E]">
                  вкл.: {data.online_connections}
                </span>
              )}
            </div>

            {statsQuery.isLoading ? (
              <p className="text-xs text-[#9A968E] py-1">Загрузка списка...</p>
            ) : statsQuery.isError ? (
              <p className="text-xs text-[#FCA5A5] py-1">Не удалось загрузить онлайн.</p>
            ) : onlineUsers.length === 0 ? (
              <p className="text-xs text-[#9A968E] py-1">
                Сейчас нет авторизованных пользователей онлайн.
              </p>
            ) : (
              <ul className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
                {onlineUsers.map((u) => (
                  <li
                    key={u.user_id}
                    className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          u.is_live_sse ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F5F3EE] truncate">
                          {u.username}
                        </div>
                        <div className="text-[10px] text-[#9A968E] truncate">
                          {USER_ROLE_LABELS[u.role] ?? u.role} ·{' '}
                          {u.is_live_sse
                            ? `в сети (${u.connections_count} вкл.)`
                            : formatShortRelativeTime(u.last_seen_at, nowMs)}
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {isAdmin && (
              <Link
                to="/admin"
                onClick={() => {
                  setPinned(false);
                  setHovered(false);
                }}
                className="flex items-center justify-between pt-2 border-t border-white/[0.08] text-[11px] font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors"
              >
                <span>Посещения и онлайн</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
