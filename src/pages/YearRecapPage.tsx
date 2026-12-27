import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Gift,
  Loader2,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../components/Layout';
import type { YearRecapCategory } from '../types';
import {
  YEAR_RECAP_CATEGORY_ORDER,
  YEAR_RECAP_CATEGORY_SHORT_LABELS,
} from '../types';
import {
  FestiveCelebrationCanvas,
  type CelebrationCanvasHandle,
} from '../features/yearRecap/FestiveCelebrationCanvas';
import {
  YearRecapFestiveBackdrop,
  YearRecapHeroGarland,
} from '../features/yearRecap/YearRecapFestiveBackdrop';
import { GiftUnwrapStage } from '../features/yearRecap/GiftUnwrapStage';
import { ClubSummaryView } from '../features/yearRecap/ClubSummaryView';
import { MyTopFiveEditor } from '../features/yearRecap/MyTopFiveEditor';
import {
  getCategoryIcon,
  getMemberAvatarClasses,
  getMemberInitials,
} from '../features/yearRecap/RecapPosterCard';

type PageTab = 'my' | 'members' | 'summary';

const FESTIVE_MOTION_STORAGE_KEY = 'ww_year_recap_festive_motion';

function readInitialFestiveMotion(): boolean {
  try {
    const saved = window.localStorage.getItem(FESTIVE_MOTION_STORAGE_KEY);
    if (saved === '0') return false;
    if (saved === '1') return true;
  } catch {
    // ignore storage errors
  }
  return true;
}

export function YearRecapPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const celebrationRef = useRef<CelebrationCanvasHandle | null>(null);

  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<PageTab>('my');
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [viewerCategory, setViewerCategory] = useState<YearRecapCategory>('movie');
  const [festiveMotionEnabled, setFestiveMotionEnabled] = useState<boolean>(
    readInitialFestiveMotion
  );

  // Admin modals
  const [revealConfirmOpen, setRevealConfirmOpen] = useState(false);
  const [addYearOpen, setAddYearOpen] = useState(false);
  const [newYearInput, setNewYearInput] = useState(() => String(new Date().getFullYear() + 1));

  const overviewQuery = useQuery({
    queryKey: ['year-recap', selectedYear ?? 'latest'],
    queryFn: () => api.getYearRecapOverview(selectedYear),
    staleTime: 20_000,
  });

  const overview = overviewQuery.data ?? null;
  const activeYear = overview?.selected_year.year ?? selectedYear ?? new Date().getFullYear();
  const isRevealed = Boolean(overview?.selected_year.is_revealed);
  const isAdmin = user?.role === 'admin';

  // Keep selectedYear synced with initial response
  useEffect(() => {
    if (overview && selectedYear === undefined) {
      setSelectedYear(overview.selected_year.year);
    }
  }, [overview, selectedYear]);

  // Select a default member to unwrap when switching into Members tab
  useEffect(() => {
    if (!overview || overview.members.length === 0) return;
    if (
      selectedMemberId !== null &&
      overview.members.some((m) => m.user_id === selectedMemberId)
    ) {
      return;
    }
    const firstOtherWithEntries = overview.members.find(
      (m) => m.user_id !== user?.id && m.total_filled > 0
    );
    const firstWithEntries = overview.members.find((m) => m.total_filled > 0);
    setSelectedMemberId(
      firstOtherWithEntries?.user_id ??
        firstWithEntries?.user_id ??
        overview.members[0].user_id
    );
  }, [overview, selectedMemberId, user?.id]);

  // Listen for live SSE status broadcasts from AppLiveSync
  useEffect(() => {
    const onStatusChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ year?: number; is_revealed?: boolean }>).detail;
      void queryClient.invalidateQueries({ queryKey: ['year-recap'] });
      if (detail?.is_revealed && (!detail.year || detail.year === activeYear)) {
        celebrationRef.current?.triggerGrandFinale();
        notify(
          `Итоги ${detail.year ?? activeYear} года открыты! Можно распаковывать подарки участников.`,
          'success'
        );
      }
    };

    window.addEventListener('year-recap:status-changed', onStatusChanged);
    return () => window.removeEventListener('year-recap:status-changed', onStatusChanged);
  }, [activeYear, queryClient, notify]);

  const toggleFestiveMotion = () => {
    setFestiveMotionEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(FESTIVE_MOTION_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleBurst = useCallback(
    (clientX: number, clientY: number, intensity?: 'soft' | 'grand') => {
      celebrationRef.current?.triggerBurst(clientX, clientY, intensity);
    },
    []
  );

  const handleGrandFinale = useCallback(() => {
    celebrationRef.current?.triggerGrandFinale();
  }, []);

  const revealMutation = useMutation({
    mutationFn: (nextRevealed: boolean) => api.setYearRecapRevealed(activeYear, nextRevealed),
    onSuccess: (updated) => {
      setRevealConfirmOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['year-recap'] });
      if (updated.is_revealed) {
        celebrationRef.current?.triggerGrandFinale();
        notify(`Итоги ${updated.year} года открыты для всего клуба!`, 'success');
        setActiveTab('members');
      } else {
        notify(`Итоги ${updated.year} года переведены в режим закрытого сбора.`, 'info');
      }
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось изменить статус года.', 'error');
    },
  });

  const createYearMutation = useMutation({
    mutationFn: (yearValue: number) => api.createYearRecapYear(yearValue),
    onSuccess: (created) => {
      setAddYearOpen(false);
      setSelectedYear(created.year);
      void queryClient.invalidateQueries({ queryKey: ['year-recap'] });
      notify(`Добавлен ${created.year} год в архив итогов (закрытый сбор).`, 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить год.', 'error');
    },
  });

  const selectedMember = useMemo(
    () => overview?.members.find((m) => m.user_id === selectedMemberId) ?? null,
    [overview, selectedMemberId]
  );

  const selectedMemberEntries = useMemo(() => {
    if (!overview || !selectedMember || !overview.can_view_others || !overview.member_entries) {
      return [];
    }
    return overview.member_entries[selectedMember.user_id] ?? [];
  }, [overview, selectedMember]);

  const handleJumpToMemberFromSummary = (memberId: number, category: YearRecapCategory) => {
    setSelectedMemberId(memberId);
    setViewerCategory(category);
    setActiveTab('members');
  };

  const totalClubFilled = useMemo(
    () => (overview?.members ?? []).reduce((sum, m) => sum + m.total_filled, 0),
    [overview]
  );
  const participatingCount = useMemo(
    () => (overview?.members ?? []).filter((m) => m.total_filled > 0).length,
    [overview]
  );

  return (
    <div className="relative">
      <YearRecapFestiveBackdrop festiveMotionEnabled={festiveMotionEnabled} />
      <FestiveCelebrationCanvas ref={celebrationRef} enabled={festiveMotionEnabled} />

      <div className="relative z-10 space-y-8">
        {/* Festive Almanac Hero Header */}
        <section className="relative overflow-hidden rounded-3xl border border-[#D4A853]/30 bg-gradient-to-b from-[#13221D]/92 via-[#14141B]/95 to-[#121218]/96 px-5 sm:px-8 pt-12 pb-6 sm:pb-8 shadow-[0_24px_70px_-28px_rgba(0,0,0,0.9)]">
          <YearRecapHeroGarland animated={festiveMotionEnabled} />

          <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5 text-xs uppercase tracking-[0.2em] text-[#D4A853]">
                <span>Новогодний альманах клуба</span>
                <span className="text-white/25">·</span>
                <span className="font-mono text-[#F5F3EE] tabular-nums">{activeYear}</span>
                <span className="text-white/25">·</span>
                <span className={isRevealed ? 'text-[#86EFAC]' : 'text-[#F5D27B]'}>
                  {isRevealed ? 'Итоги открыты' : 'Закрытый сбор'}
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-semibold text-[#F5F3EE] tracking-tight leading-[1.08]">
                Итоги {activeYear} года
              </h1>

              <p className="text-sm sm:text-base text-[#B5B0A6] leading-relaxed">
                Пять категорий, по пять главных впечатлений года от каждого участника клуба —
                будь то свежая премьера или классика, до которой наконец дошли руки.
              </p>
            </div>

            {/* Operational Utility Controls: Year Selector + Effects + Admin Gate */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {/* Year Archive Selector */}
              {overview && (
                <div className="hidden items-center rounded-xl border border-white/14 bg-[#0E0E13]/90 px-3 py-2 gap-2">
                  <Calendar className="w-4 h-4 text-[#D4A853] shrink-0" />
                  <select
                    aria-label="Выбрать год итогов"
                    value={activeYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="bg-transparent text-sm font-mono font-semibold text-[#F5F3EE] focus:outline-none cursor-pointer pr-1"
                  >
                    {overview.available_years.map((y) => (
                      <option
                        key={y.year}
                        value={y.year}
                        className="bg-[#141419] text-[#F5F3EE]"
                      >
                        {y.year} год {y.is_revealed ? '· открыт' : '· сбор'}
                      </option>
                    ))}
                  </select>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        const maxExisting = Math.max(
                          ...overview.available_years.map((y) => y.year),
                          new Date().getFullYear()
                        );
                        setNewYearInput(String(maxExisting + 1));
                        setAddYearOpen(true);
                      }}
                      title="Добавить год в архив"
                      className="ml-1 pl-2 border-l border-white/12 text-[#D4A853] hover:text-[#F5D27B] transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {/* Festive motion toggle */}
              <button
                type="button"
                onClick={toggleFestiveMotion}
                title={festiveMotionEnabled ? 'Отключить праздничные анимации' : 'Включить праздничные анимации'}
                className={`hidden items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  festiveMotionEnabled
                    ? 'border-[#D4A853]/40 bg-[#D4A853]/12 text-[#F5D27B]'
                    : 'border-white/12 bg-[#0E0E13]/80 text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>{festiveMotionEnabled ? 'Эффекты вкл.' : 'Эффекты выкл.'}</span>
              </button>

              {/* Admin Reveal / Lock Control */}
              {isAdmin && overview && (
                <button
                  type="button"
                  onClick={() => setRevealConfirmOpen(true)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isRevealed
                      ? 'border border-white/15 bg-[#1D1D24] hover:border-[#D4A853]/45 text-[#F5F3EE]'
                      : 'bg-gradient-to-r from-[#D4A853] to-[#EBC773] hover:from-[#E5BC6B] hover:to-[#F7DA8C] text-[#0B0B0E] shadow-[0_8px_28px_-8px_rgba(212,168,83,0.6)]'
                  }`}
                >
                  {isRevealed ? (
                    <>
                      <Lock className="w-4 h-4 text-[#D4A853]" />
                      <span>Вернуть в закрытый сбор</span>
                    </>
                  ) : (
                    <>
                      <LockOpen className="w-4 h-4" />
                      <span>Открыть итоги года</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Primary Navigation Tabs inside Almanac */}
          <div className="mt-7 pt-5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('my')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'my'
                    ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                    : 'border border-white/10 bg-white/[0.03] text-[#C9C4BA] hover:text-[#F5F3EE] hover:border-white/20'
                }`}
              >
                <Pencil className="w-4 h-4" />
                <span>Мой Топ-5</span>
                {overview && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeTab === 'my' ? 'text-[#0B0B0E]/75' : 'text-[#9A968E]'
                    }`}
                  >
                    {overview.my_entries.length}/25
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('members')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'members'
                    ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                    : 'border border-white/10 bg-white/[0.03] text-[#C9C4BA] hover:text-[#F5F3EE] hover:border-white/20'
                }`}
              >
                {isRevealed ? <Gift className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>Итоги участников</span>
                {overview && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeTab === 'members' ? 'text-[#0B0B0E]/75' : 'text-[#9A968E]'
                    }`}
                  >
                    {participatingCount}/{overview.members.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'summary'
                    ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                    : 'border border-white/10 bg-white/[0.03] text-[#C9C4BA] hover:text-[#F5F3EE] hover:border-white/20'
                }`}
              >
                <Trophy className="w-4 h-4" />
                <span>Сводка клуба</span>
              </button>
            </div>

            {overview && (
              <div className="flex items-center gap-2 text-xs text-[#9A968E]">
                <Users className="w-3.5 h-3.5 text-[#D4A853]" />
                <span>
                  Участвуют <strong className="text-[#F5F3EE] font-mono">{participatingCount}</strong>{' '}
                  из {overview.members.length} · всего тайтлов:{' '}
                  <strong className="text-[#F5F3EE] font-mono">{totalClubFilled}</strong>
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Loading / Error State */}
        {overviewQuery.isLoading ? (
          <div className="flex items-center justify-center gap-3 py-20 text-[#9A968E]">
            <Loader2 className="w-5 h-5 animate-spin text-[#D4A853]" />
            <span>Открываем новогодний альманах...</span>
          </div>
        ) : overviewQuery.isError || !overview ? (
          <div className="rounded-2xl border border-[#EF4444]/35 bg-[#1D1214] p-6 text-center space-y-3">
            <p className="text-base text-[#FCA5A5]">
              Не удалось загрузить итоги года. Попробуйте обновить страницу.
            </p>
            <button
              type="button"
              onClick={() => overviewQuery.refetch()}
              className="px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold cursor-pointer"
            >
              Повторить
            </button>
          </div>
        ) : (
          <>
            {/* Tab 1: My Top-5 Editor */}
            {activeTab === 'my' && user && (
              <MyTopFiveEditor
                year={activeYear}
                userId={user.id}
                username={user.username}
                entries={overview.my_entries}
                festiveMotionEnabled={festiveMotionEnabled}
                onBurst={handleBurst}
                onGrandFinale={handleGrandFinale}
              />
            )}

            {/* Tab 2: Members Recaps & Gift-Box Unwrapping */}
            {activeTab === 'members' && (
              <div className="space-y-7">
                {/* Participation Roster */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs uppercase tracking-[0.2em] text-[#D4A853]">
                      Участники клуба · {activeYear}
                    </h2>
                    <span className="text-xs text-[#9A968E]">
                      {isRevealed
                        ? 'Выберите участника, чтобы распаковать его подарки'
                        : 'Прогресс заполнения виден всем, но сами тайтлы в тайне'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    {overview.members.map((member) => {
                      const isSelected = selectedMemberId === member.user_id;
                      const isSelf = member.user_id === user?.id;
                      const pct = Math.round((member.total_filled / member.max_slots) * 100);
                      return (
                        <button
                          key={member.user_id}
                          type="button"
                          onClick={() => {
                            if (isRevealed) {
                              setSelectedMemberId(member.user_id);
                            } else if (isSelf) {
                              setActiveTab('my');
                            }
                          }}
                          className={`text-left rounded-2xl border p-3.5 transition-all ${
                            isRevealed && isSelected
                              ? 'border-[#D4A853] bg-[#1C1813]/95 shadow-[0_10px_28px_-14px_rgba(212,168,83,0.45)]'
                              : 'border-white/10 bg-[#141419]/90 hover:border-white/25'
                          } ${isRevealed || isSelf ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-9 h-9 rounded-full border text-xs font-semibold flex items-center justify-center shrink-0 ${getMemberAvatarClasses(
                                member.username
                              )}`}
                            >
                              {getMemberInitials(member.username)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-[#F5F3EE] truncate">
                                {member.username}
                              </p>
                              <p className="font-mono text-[11px] text-[#9A968E] tabular-nums">
                                {member.total_filled} / {member.max_slots}
                                {isSelf ? ' · вы' : ''}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#1D6B4F] to-[#D4A853]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Sealed Secret Collection Curtain OR Gift-Box Unwrap Stage */}
                {!overview.can_view_others ? (
                  <div className="rounded-3xl border border-[#D4A853]/30 bg-gradient-to-b from-[#1D1217]/92 via-[#141419]/95 to-[#121218]/95 px-6 py-14 text-center max-w-2xl mx-auto">
                    <div className="mx-auto w-16 h-16 rounded-full border-2 border-[#D4A853]/50 bg-[#5B1120] text-[#F5D27B] flex items-center justify-center mb-5 shadow-[0_0_36px_rgba(212,168,83,0.28)]">
                      <Lock className="w-7 h-7" />
                    </div>
                    <p className="text-xs uppercase tracking-[0.22em] text-[#D4A853] font-mono">
                      Секретный сбор · {activeYear}
                    </p>
                    <h3 className="mt-2 font-display text-2xl sm:text-3xl text-[#F5F3EE]">
                      Подарки участников запечатаны до премьеры
                    </h3>
                    <p className="mt-3 text-sm sm:text-base text-[#9A968E] leading-relaxed max-w-lg mx-auto">
                      Пока идёт закрытый сбор, чужие списки надёжно скрыты на сервере. Как только
                      администратор нажмёт «Открыть итоги года», коробки разблокируются у всех
                      одновременно с праздничным салютом!
                    </p>
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => setActiveTab('my')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                        <span>Заполнить свой Топ-5</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setRevealConfirmOpen(true)}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#D4A853]/50 bg-[#D4A853]/12 hover:bg-[#D4A853]/20 text-[#F5D27B] text-sm font-semibold transition-colors cursor-pointer"
                        >
                          <LockOpen className="w-4 h-4" />
                          <span>Открыть итоги сейчас</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : selectedMember ? (
                  <section className="space-y-6">
                    {/* Selected member banner + category selector */}
                    <div className="rounded-2xl border border-white/12 bg-[#141419]/92 p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-11 h-11 rounded-full border text-sm font-semibold flex items-center justify-center ${getMemberAvatarClasses(
                              selectedMember.username
                            )}`}
                          >
                            {getMemberInitials(selectedMember.username)}
                          </span>
                          <div>
                            <p className="text-[11px] uppercase tracking-[0.18em] text-[#D4A853]">
                              Подарки участника · {activeYear}
                            </p>
                            <h3 className="font-display text-2xl text-[#F5F3EE] leading-tight">
                              {selectedMember.username}
                            </h3>
                          </div>
                        </div>

                        <span className="font-mono text-xs text-[#9A968E] tabular-nums">
                          Заполнено {selectedMember.total_filled} из {selectedMember.max_slots}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                        {YEAR_RECAP_CATEGORY_ORDER.map((cat) => {
                          const active = viewerCategory === cat;
                          const count = selectedMember.category_counts[cat] ?? 0;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setViewerCategory(cat)}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                                  : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
                              }`}
                            >
                              {getCategoryIcon(cat, 'w-3.5 h-3.5')}
                              <span>{YEAR_RECAP_CATEGORY_SHORT_LABELS[cat]}</span>
                              <span
                                className={`font-mono text-xs tabular-nums ${
                                  active ? 'text-[#0B0B0E]/75' : 'text-[#9A968E]/70'
                                }`}
                              >
                                {count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <GiftUnwrapStage
                      year={activeYear}
                      memberId={selectedMember.user_id}
                      memberUsername={selectedMember.username}
                      category={viewerCategory}
                      entries={selectedMemberEntries}
                      festiveMotionEnabled={festiveMotionEnabled}
                      onBurst={handleBurst}
                      onGrandFinale={handleGrandFinale}
                    />
                  </section>
                ) : null}
              </div>
            )}

            {/* Tab 3: Club Summary */}
            {activeTab === 'summary' && (
              <ClubSummaryView
                year={activeYear}
                summary={overview.club_summary}
                isRevealed={overview.can_view_others}
                onSelectMember={handleJumpToMemberFromSummary}
              />
            )}
          </>
        )}
      </div>

      {/* Admin Reveal / Lock Confirmation Dialog */}
      {revealConfirmOpen && overview && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRevealConfirmOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4A853]/35 bg-[#141419] p-6 space-y-4 shadow-2xl">
            <h3 className="font-display text-2xl text-[#F5F3EE]">
              {isRevealed
                ? `Скрыть итоги ${activeYear} года?`
                : `Открыть итоги ${activeYear} года?`}
            </h3>
            <p className="text-sm text-[#B5B0A6] leading-relaxed">
              {isRevealed
                ? 'Чужие списки и Сводка клуба снова закроются на сервере. Уже добавленные участниками тайтлы полностью сохранятся.'
                : 'Все участники клуба мгновенно получат доступ к распаковке подарков друг друга и к общей Сводке клуба!'}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRevealConfirmOpen(false)}
                className="px-4 py-2 rounded-lg border border-white/12 text-sm text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={revealMutation.isPending}
                onClick={() => revealMutation.mutate(!isRevealed)}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold cursor-pointer disabled:opacity-55"
              >
                {revealMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isRevealed ? 'Вернуть в закрытый сбор' : 'Открыть для всех!'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Add Archive / New Year Dialog */}
      {addYearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddYearOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number(newYearInput.trim());
              if (!Number.isInteger(parsed) || parsed < 2000 || parsed > 2100) {
                notify('Введите корректный год от 2000 до 2100.', 'error');
                return;
              }
              createYearMutation.mutate(parsed);
            }}
            className="w-full max-w-sm rounded-2xl border border-[#D4A853]/35 bg-[#141419] p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-display text-2xl text-[#F5F3EE]">Добавить год в архив</h3>
            <p className="text-sm text-[#9A968E]">
              Новый год создаётся в режиме закрытого сбора. Можно добавить как будущий, так и
              прошлый год для архива.
            </p>
            <input
              type="number"
              min={2000}
              max={2100}
              value={newYearInput}
              onChange={(e) => setNewYearInput(e.target.value)}
              className="w-full rounded-xl border border-white/14 bg-[#0E0E12] px-3.5 py-2.5 font-mono text-base text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/65"
            />
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setAddYearOpen(false)}
                className="px-4 py-2 rounded-lg border border-white/12 text-sm text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={createYearMutation.isPending}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold cursor-pointer disabled:opacity-55"
              >
                {createYearMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Создать</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
