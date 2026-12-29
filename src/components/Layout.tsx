import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Award, Coins, LogOut, Menu, Snowflake, Sparkles, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useSiteTheme } from '../hooks/useSiteTheme';
import { useNyQuest } from '../features/nyQuest/NyQuestProvider';
import {
  NewYearAmbientBackdrop,
  NewYearHeaderGarland,
  NewYearSnowOverlay,
  NewYearSnowflakeIcon,
  SantaHatLogoAccent,
} from './NewYearDecorations';
import { AdminOnlineBadge } from './AdminOnlineBadge';
import { NotificationMarqueeBar } from './NotificationMarqueeBar';
import { NY_QUEST_BADGE_META, USER_ROLE_LABELS } from '../types';

interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

interface ToastContextValue {
  notify: (text: string, kind?: ToastMessage['kind']) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextToastIdRef = useRef(1);
  const timerIdsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = timerIdsRef.current;
    return () => {
      for (const timerId of timers) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const notify = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    const id = nextToastIdRef.current++;
    setToasts((prev) => [...prev, { id, kind, text }]);
    const timerId = window.setTimeout(() => {
      timerIdsRef.current.delete(timerId);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
    timerIdsRef.current.add(timerId);
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto px-4 py-3 rounded-lg border text-sm shadow-xl transition-all duration-200 ${
              toast.kind === 'error'
                ? 'bg-[#1D1214] border-[#EF4444]/40 text-[#FCA5A5]'
                : toast.kind === 'success'
                ? 'bg-[#111B15] border-[#22C55E]/40 text-[#86EFAC]'
                : 'bg-[#1D1D24] border-white/12 text-[#F5F3EE]'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast должен использоваться внутри ToastProvider');
  }
  return ctx;
}

export function Layout() {
  const { user, logout } = useAuth();
  const { newYearThemeEnabled } = useSiteTheme();
  const { canAccessRescuePage, completed: nyQuestCompleted, hasBadge: hasNyQuestBadge } = useNyQuest();
  const navigate = useNavigate();
  const location = useLocation();
  const isEldoriaRoute = location.pathname === '/rpg' || location.pathname.startsWith('/rpg/');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    setHeaderHidden(false);
    setMobileMenuOpen(false);
    lastScrollYRef.current = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
  }, [location.pathname]);

  useEffect(() => {
    if (mobileMenuOpen) {
      setHeaderHidden(false);
    }
  }, [mobileMenuOpen]);

  useEffect(() => {
    lastScrollYRef.current = window.scrollY || 0;

    const handleScroll = () => {
      // Ignore synthetic scrollY jumps caused by modal body-scroll-lock
      if (document.body.style.position === 'fixed') return;

      const currentY = Math.max(0, window.scrollY || 0);
      const delta = currentY - lastScrollYRef.current;

      if (mobileMenuOpen || currentY <= 72) {
        setHeaderHidden(false);
        lastScrollYRef.current = currentY;
        return;
      }

      if (delta > 8) {
        setHeaderHidden(true);
        lastScrollYRef.current = currentY;
      } else if (delta < -8) {
        setHeaderHidden(false);
        lastScrollYRef.current = currentY;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    await logout();
    setMobileMenuOpen(false);
    navigate('/login');
  };

  const newsUnreadQuery = useQuery({
    queryKey: ['news-unread', user?.id ?? null],
    queryFn: api.getNewsUnreadStatus,
    enabled: Boolean(user),
    refetchInterval: 90_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

  const unreadNewsCount = newsUnreadQuery.data?.unread_count ?? 0;
  const hasUnreadNews = Boolean(user && newsUnreadQuery.data?.has_unread);

  const navItems: Array<{
    to: string;
    label: string;
    mobileLabel?: string;
    isFestive?: boolean;
    isQuestRescue?: boolean;
  }> = [
    { to: '/catalog', label: 'Главное' },
    { to: '/news', label: 'Новости' },
    { to: '/watched', label: 'Просмотр' },
    { to: '/calendar', label: 'Календарь' },
    { to: '/year-recap', label: 'Итоги', mobileLabel: 'Итоги года', isFestive: true },
    ...(canAccessRescuePage
      ? [
          {
            to: '/quest/snezhok',
            label: nyQuestCompleted ? 'Дело Снежка' : 'Спасти Снежка',
            mobileLabel: nyQuestCompleted ? 'Дело Снежка' : 'Спасти Снежка',
            isQuestRescue: true,
          },
        ]
      : []),
    { to: '/earn', label: 'Заработать' },
    { to: '/shop', label: 'Магазин' },
    { to: '/den', label: 'Берлога' },
    ...(user?.role === 'admin' ? [{ to: '/admin', label: 'Админ' }] : []),
  ];

  return (
    <div className="relative min-h-screen flex flex-col bg-[#0B0B0E] text-[#F5F3EE]">
      {newYearThemeEnabled && (
        <>
          <NewYearAmbientBackdrop />
          <NewYearSnowOverlay />
        </>
      )}

      {/* Strict 3-zone top bar contract */}
      <header
        data-site-header="true"
        className={`${
          isEldoriaRoute ? 'md:hidden ' : ''
        }sticky top-0 z-40 border-b backdrop-blur-xl backdrop-saturate-150 transition-[transform,opacity,background-color,border-color] duration-300 ease-out will-change-transform ${
          headerHidden && !mobileMenuOpen
            ? '-translate-y-[calc(100%+16px)] opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        } ${
          newYearThemeEnabled
            ? 'border-[#D4A853]/25 bg-[#0B0D14]/50'
            : 'border-white/[0.1] bg-[#0B0B0E]/50'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 lg:gap-6 xl:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <Link
            to={user ? '/catalog' : '/login'}
            className="relative font-display text-xl font-semibold tracking-tight text-[#F5F3EE] hover:text-[#D4A853] transition-colors whitespace-nowrap shrink-0"
          >
            {newYearThemeEnabled && <SantaHatLogoAccent />}
            Aman Watch It
          </Link>

          {/* Zone 2: Concise single-line nav links */}
          {user && (
            <nav className="hidden md:flex items-center gap-3 xl:gap-5 text-[13px] xl:text-sm font-medium">
              {navItems.map((item) => {
                const showNewsAlert = item.to === '/news' && hasUnreadNews;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={
                      showNewsAlert
                        ? `Непрочитанных новостей: ${unreadNewsCount}`
                        : item.mobileLabel
                    }
                    className={({ isActive }) =>
                      showNewsAlert
                        ? `relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-all whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5F3EE] shadow-[0_0_16px_rgba(212,168,83,0.5)]'
                              : 'border-[#D4A853]/85 bg-[#D4A853]/12 text-[#F5F3EE] shadow-[0_0_14px_rgba(212,168,83,0.42)] hover:border-[#E5BC6B] hover:bg-[#D4A853]/18'
                          }`
                        : item.isQuestRescue
                          ? `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-all whitespace-nowrap shrink-0 ${
                              isActive
                                ? 'border-[#7DD3FC] bg-[#7DD3FC]/18 text-[#F5F3EE] shadow-[0_0_16px_rgba(125,211,252,0.45)]'
                                : 'border-[#7DD3FC]/70 bg-[#7DD3FC]/10 text-[#BAE6FD] hover:border-[#BAE6FD] hover:text-[#F5F3EE]'
                            }`
                          : `inline-flex items-center gap-1 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'text-[#F5F3EE] border-[#D4A853]'
                              : item.isFestive
                                ? 'text-[#E5C67E] border-transparent hover:text-[#F5F3EE]'
                                : 'text-[#9A968E] border-transparent hover:text-[#F5F3EE]'
                          }`
                    }
                  >
                    {item.isFestive && <Sparkles className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />}
                    {item.isQuestRescue && <Snowflake className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0" />}
                    <span>{item.label}</span>
                    {showNewsAlert && (
                      <span
                        aria-label={`Непрочитанных постов: ${unreadNewsCount}`}
                        className="relative flex h-2 w-2 shrink-0"
                      >
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FB7185] opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-[#FB7185] shadow-[0_0_8px_rgba(251,113,133,0.9)]" />
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Single compact action / account balance zone */}
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            {user ? (
              <>
                <AdminOnlineBadge isAdmin={user.role === 'admin'} />
                {hasNyQuestBadge && (
                  <Link
                    to="/quest/snezhok"
                    title={`Новогодний значок: ${NY_QUEST_BADGE_META.title}`}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-[#D4A853]/55 bg-[#D4A853]/12 text-[#D4A853] hover:bg-[#D4A853]/22 transition-colors shrink-0"
                  >
                    <Award className="w-4 h-4" />
                  </Link>
                )}
                <Link
                  to="/den#profile"
                  className="flex items-center gap-2 text-sm text-[#D4A853] hover:text-[#E5BC6B] transition-colors whitespace-nowrap shrink-0"
                  title="Баланс е-баллов и история операций"
                >
                  <Coins className="w-4 h-4 shrink-0" />
                  <span className="font-mono font-semibold tabular-nums">
                    {user.coins_balance.toLocaleString('ru-RU')}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-white/12 text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Выйти</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-label="Открыть меню навигации"
                  className="relative md:hidden p-2 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                >
                  {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                  {hasUnreadNews && !mobileMenuOpen && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 flex h-2 w-2"
                    >
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FB7185] opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-[#FB7185]" />
                    </span>
                  )}
                </button>
              </>
            ) : location.pathname !== '/login' ? (
              <Link
                to="/login"
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#D4A853] text-[#0B0B0E] hover:bg-[#E5BC6B] transition-colors whitespace-nowrap shrink-0"
              >
                Войти
              </Link>
            ) : null}
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {user && mobileMenuOpen && (
          <div className="md:hidden border-t border-white/[0.1] bg-[#141419]/55 backdrop-blur-xl px-4 py-3 flex flex-col gap-1">
            {navItems.map((item) => {
              const showNewsAlert = item.to === '/news' && hasUnreadNews;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    showNewsAlert
                      ? `px-3 py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-between border border-[#D4A853]/85 bg-[#D4A853]/12 text-[#F5F3EE] shadow-[0_0_14px_rgba(212,168,83,0.35)]`
                      : `px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-white/[0.08] text-[#D4A853]'
                            : 'text-[#9A968E] hover:text-[#F5F3EE]'
                        }`
                  }
                >
                  <span className="inline-flex items-center gap-2">
                    {item.isFestive && <Sparkles className="w-4 h-4 text-[#D4A853] shrink-0" />}
                    {item.isQuestRescue && <Snowflake className="w-4 h-4 text-[#7DD3FC] shrink-0" />}
                    <span>{item.mobileLabel ?? item.label}</span>
                  </span>
                  {showNewsAlert && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="font-mono tabular-nums text-xs text-[#D4A853]">
                        +{unreadNewsCount}
                      </span>
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FB7185] opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-[#FB7185]" />
                      </span>
                    </span>
                  )}
                </NavLink>
              );
            })}
            <div className="pt-2 mt-2 border-t border-white/[0.08] flex items-center justify-between px-3">
              <span className="text-xs text-[#9A968E]">
                {user.username} · {USER_ROLE_LABELS[user.role]}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs font-medium text-[#EF4444] py-1.5 cursor-pointer"
              >
                Выйти
              </button>
            </div>
          </div>
        )}
        {newYearThemeEnabled && <NewYearHeaderGarland />}
      </header>

      <div
        className={`sticky z-30 transition-[top] duration-300 ease-out ${
          headerHidden && !mobileMenuOpen
            ? 'top-0'
            : isEldoriaRoute
              ? 'top-16 md:top-0'
              : 'top-16'
        }`}
      >
        <NotificationMarqueeBar />
      </div>

      <main
        className={`relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 ${
          isEldoriaRoute ? 'py-4 md:pt-4 md:pb-5' : 'py-8'
        }`}
      >
        <Outlet />
      </main>

      {!isEldoriaRoute && (
        <footer
          className={`relative z-10 border-t mt-12 transition-colors ${
            newYearThemeEnabled
              ? 'border-[#D4A853]/20 bg-gradient-to-t from-[#0D1320]/60 to-transparent'
              : 'border-white/[0.08]'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row items-center justify-between gap-3 md:gap-6 text-xs text-[#9A968E] text-center md:text-left">
            <div className="flex flex-col sm:flex-row items-center justify-center md:justify-start gap-1.5 sm:gap-3 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-display text-sm leading-none text-[#F5F3EE] whitespace-nowrap shrink-0">
                {newYearThemeEnabled && (
                  <NewYearSnowflakeIcon className="w-3.5 h-3.5 text-[#93C5FD]/85 shrink-0" />
                )}
                <span>Aman Watch It</span>
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-[#68655F] leading-none">
                ·
              </span>
              <span className="leading-snug">
                Данные и изображения предоставлены TMDB и IGDB. Идея Admin, Дизайн и реализация Gemini
                Neon and Hydrogen
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center md:justify-end gap-x-5 gap-y-2 shrink-0">
              <Link
                to="/terms"
                className="leading-snug hover:text-[#F5F3EE] transition-colors whitespace-nowrap"
              >
                Пользовательское соглашение
              </Link>
              <Link
                to="/about"
                className="leading-snug hover:text-[#F5F3EE] transition-colors whitespace-nowrap"
              >
                О проекте и TMDB
              </Link>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
