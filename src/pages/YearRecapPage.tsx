import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Check,
  CheckCircle2,
  Coins,
  Eye,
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
import type {
  YearRecapCategory,
  YearRecapOverviewDTO,
  YearRecapRank,
  YearRecapRewardGrantedDTO,
  YearRecapRewardType,
} from '../types';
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
  YearRecapSnezhokStage,
  type SnezhokNoteTypeEvent,
  type SnezhokTitleSelectEvent,
} from '../features/yearRecap/YearRecapSnezhokStage';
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
  const { user, updateBalanceLocal } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const celebrationRef = useRef<CelebrationCanvasHandle | null>(null);

  const [selectedYear, setSelectedYear] = useState<number | undefined>(() => {
    const rawYear = Number(searchParams.get('year'));
    return Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : undefined;
  });
  const [activeTab, setActiveTab] = useState<PageTab>(() => {
    const rawTab = searchParams.get('tab');
    return rawTab === 'members' || rawTab === 'summary' || rawTab === 'my' ? rawTab : 'my';
  });
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [viewerCategory, setViewerCategory] = useState<YearRecapCategory>('movie');
  const [myEditorCategory, setMyEditorCategory] = useState<YearRecapCategory>('movie');
  const [isSlotModalOpen, setIsSlotModalOpen] = useState<boolean>(false);
  const [snezhokFearSeq, setSnezhokFearSeq] = useState<number>(0);
  const [snezhokTitleSelectEvent, setSnezhokTitleSelectEvent] =
    useState<SnezhokTitleSelectEvent | null>(null);
  const [snezhokNoteTypeEvent, setSnezhokNoteTypeEvent] =
    useState<SnezhokNoteTypeEvent | null>(null);
  const [festiveMotionEnabled, setFestiveMotionEnabled] = useState<boolean>(
    readInitialFestiveMotion
  );

  const handleSnezhokFearTrigger = useCallback(() => {
    setSnezhokFearSeq((prev) => prev + 1);
  }, []);

  const handleSnezhokTitleSelected = useCallback((coords: { x: number; y: number }) => {
    setSnezhokTitleSelectEvent((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      x: coords.x,
      y: coords.y,
    }));
  }, []);

  const handleSnezhokNoteTyped = useCallback((char: string) => {
    setSnezhokNoteTypeEvent((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      char,
    }));
  }, []);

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

  // Sync ?tab and ?year URL navigation (e.g. from the full-screen Year Recap reveal announcement)
  useEffect(() => {
    const rawTab = searchParams.get('tab');
    const rawYear = searchParams.get('year');
    let consumed = false;

    if (rawTab === 'members' || rawTab === 'summary' || rawTab === 'my') {
      setActiveTab(rawTab);
      consumed = true;
    }
    if (rawYear !== null) {
      const parsedYear = Number(rawYear);
      if (Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100) {
        setSelectedYear(parsedYear);
      }
      consumed = true;
    }
    if (consumed) {
      const next = new URLSearchParams(searchParams);
      next.delete('tab');
      next.delete('year');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Keep selectedYear synced with initial response
  useEffect(() => {
    if (overview && selectedYear === undefined) {
      setSelectedYear(overview.selected_year.year);
    }
  }, [overview, selectedYear]);

  const otherMembers = useMemo(
    () => (overview?.members ?? []).filter((m) => m.user_id !== user?.id),
    [overview, user?.id]
  );

  const otherParticipatingCount = useMemo(
    () => otherMembers.filter((m) => m.total_filled > 0).length,
    [otherMembers]
  );

  // Select a default member to unwrap when switching into Members tab (excluding self)
  useEffect(() => {
    if (!overview) return;
    if (otherMembers.length === 0) {
      if (selectedMemberId !== null) setSelectedMemberId(null);
      return;
    }
    if (
      selectedMemberId !== null &&
      otherMembers.some((m) => m.user_id === selectedMemberId)
    ) {
      return;
    }
    const firstWithEntries = otherMembers.find((m) => m.total_filled > 0);
    setSelectedMemberId(firstWithEntries?.user_id ?? otherMembers[0].user_id);
  }, [overview, otherMembers, selectedMemberId]);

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
      void queryClient.invalidateQueries({ queryKey: ['site-notifications'] });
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

  const handleRewardGranted = useCallback(
    (reward: YearRecapRewardGrantedDTO) => {
      updateBalanceLocal(reward.coins_balance);
      celebrationRef.current?.triggerGrandFinale();
      const title =
        reward.reward_type === 'fill_all'
          ? 'Все категории итогов заполнены!'
          : 'Все итоги других участников просмотрены!';
      notify(
        `${title} Начислено +${reward.amount.toLocaleString('ru-RU')} е-баллов!`,
        'success'
      );
      void queryClient.invalidateQueries({ queryKey: ['year-recap'] });
    },
    [notify, queryClient, updateBalanceLocal]
  );

  const claimRewardMutation = useMutation({
    mutationFn: (rewardType: YearRecapRewardType) =>
      api.claimYearRecapReward({ year: activeYear, reward_type: rewardType }),
    onSuccess: (res) => {
      if (res.granted) {
        handleRewardGranted({
          reward_type: res.reward_type,
          amount: res.amount,
          coins_balance: res.coins_balance,
        });
      } else {
        notify('Эта награда уже получена.', 'info');
        void queryClient.invalidateQueries({ queryKey: ['year-recap'] });
      }
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось получить награду.', 'error');
    },
  });

  const recordViewsMutation = useMutation({
    mutationFn: (payload: {
      year: number;
      target_user_id: number;
      category: YearRecapCategory;
      ranks: YearRecapRank[];
    }) => api.recordYearRecapViews(payload),
    onSuccess: (res) => {
      queryClient.setQueriesData<YearRecapOverviewDTO>(
        { queryKey: ['year-recap'] },
        (prev) => {
          if (!prev || prev.selected_year.year !== res.year) return prev;
          const prevViewed = prev.my_viewed_entries ?? {};
          const prevTarget = prevViewed[res.target_user_id] ?? {
            movie: [],
            series: [],
            cartoon: [],
            game: [],
            reading: [],
          };
          return {
            ...prev,
            my_viewed_entries: {
              ...prevViewed,
              [res.target_user_id]: {
                ...prevTarget,
                [res.category]: res.viewed_ranks,
              },
            },
            rewards: res.rewards,
          };
        }
      );
      if (res.reward_granted) {
        handleRewardGranted(res.reward_granted);
      }
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить открытие подарка.',
        'error'
      );
    },
  });

  const selectedMember = useMemo(
    () => otherMembers.find((m) => m.user_id === selectedMemberId) ?? null,
    [otherMembers, selectedMemberId]
  );

  const selectedMemberEntries = useMemo(() => {
    if (!overview || !selectedMember || !overview.can_view_others || !overview.member_entries) {
      return [];
    }
    return overview.member_entries[selectedMember.user_id] ?? [];
  }, [overview, selectedMember]);

  const selectedMemberViewedRanks = useMemo<YearRecapRank[]>(() => {
    if (!overview || !selectedMember || !overview.my_viewed_entries) {
      return [];
    }
    return overview.my_viewed_entries[selectedMember.user_id]?.[viewerCategory] ?? [];
  }, [overview, selectedMember, viewerCategory]);

  const recordViewsMutateAsync = recordViewsMutation.mutateAsync;
  const currentUserId = user?.id ?? null;

  const handleEntriesViewed = useCallback(
    async (ranks: YearRecapRank[]): Promise<void> => {
      if (!selectedMemberId || !currentUserId || !isRevealed) {
        return;
      }
      if (ranks.length === 0) return;
      await recordViewsMutateAsync({
        year: activeYear,
        target_user_id: selectedMemberId,
        category: viewerCategory,
        ranks,
      });
    },
    [selectedMemberId, currentUserId, isRevealed, activeYear, viewerCategory, recordViewsMutateAsync]
  );

  const handleJumpToMemberFromSummary = (memberId: number, category: YearRecapCategory) => {
    if (memberId === user?.id) {
      setMyEditorCategory(category);
      setActiveTab('my');
      return;
    }
    setSelectedMemberId(memberId);
    setViewerCategory(category);
    setActiveTab('members');
  };

  const handleJumpToNextUnviewed = () => {
    if (!overview || !overview.can_view_others || !overview.member_entries || !user) {
      setActiveTab('members');
      return;
    }
    for (const member of overview.members) {
      if (member.user_id === user.id || member.total_filled === 0) continue;
      const entries = overview.member_entries[member.user_id] ?? [];
      const viewedByCat = overview.my_viewed_entries?.[member.user_id];
      for (const cat of YEAR_RECAP_CATEGORY_ORDER) {
        const catEntries = entries.filter((e) => e.category === cat);
        if (catEntries.length === 0) continue;
        const viewedSet = new Set(viewedByCat?.[cat] ?? []);
        if (catEntries.some((e) => !viewedSet.has(e.rank))) {
          setSelectedMemberId(member.user_id);
          setViewerCategory(cat);
          setActiveTab('members');
          return;
        }
      }
    }
    setActiveTab('members');
  };

  const getViewedCountForMember = useCallback(
    (memberId: number): number => {
      const viewedByCat = overview?.my_viewed_entries?.[memberId];
      if (!viewedByCat) return 0;
      return YEAR_RECAP_CATEGORY_ORDER.reduce(
        (sum, cat) => sum + (viewedByCat[cat]?.length ?? 0),
        0
      );
    },
    [overview]
  );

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
      {overview && (
        <YearRecapSnezhokStage
          activeTab={activeTab}
          activeCategory={activeTab === 'members' ? viewerCategory : myEditorCategory}
          isActiveCategoryPartial={Boolean(
            overview.my_partial_categories[
              activeTab === 'members' ? viewerCategory : myEditorCategory
            ]
          )}
          isModalOpen={activeTab === 'my' && isSlotModalOpen}
          fearTriggerSeq={snezhokFearSeq}
          titleSelectEvent={snezhokTitleSelectEvent}
          noteTypeEvent={snezhokNoteTypeEvent}
        />
      )}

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
                    className={`inline-flex items-center gap-1 font-mono text-xs tabular-nums ${
                      activeTab === 'my'
                        ? 'text-[#0B0B0E]/75'
                        : overview.rewards.fill_all.eligible
                          ? 'text-[#86EFAC]'
                          : 'text-[#9A968E]'
                    }`}
                  >
                    {overview.rewards.fill_all.eligible && <Check className="w-3.5 h-3.5" />}
                    {overview.rewards.fill_all.completed_categories}/
                    {overview.rewards.fill_all.total_categories}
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
                    {otherParticipatingCount}/{otherMembers.length}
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
            {/* Year Recap E-Points Rewards Panel */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Reward 1: Fill all 5 categories */}
              {(() => {
                const r = overview.rewards.fill_all;
                const pct = Math.round((r.completed_categories / r.total_categories) * 100);
                return (
                  <div
                    className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors ${
                      r.claimed
                        ? 'border-[#86EFAC]/30 bg-[#112019]/85'
                        : r.eligible
                          ? 'border-[#D4A853]/60 bg-gradient-to-br from-[#231B11]/95 via-[#16141A]/95 to-[#141419]/95 shadow-[0_12px_36px_-18px_rgba(212,168,83,0.45)]'
                          : 'border-white/10 bg-[#141419]/92'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] uppercase tracking-[0.18em] text-[#D4A853] font-mono">
                            Награда за заполнение
                          </p>
                          <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] leading-snug">
                            Заполнить все категории
                          </h2>
                        </div>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/12 font-mono text-xs font-semibold text-[#F5D27B] shrink-0 whitespace-nowrap">
                          <Coins className="w-3.5 h-3.5" />+{r.reward_coins.toLocaleString('ru-RU')}
                        </span>
                      </div>

                      <p className="text-xs text-[#9A968E] leading-relaxed">
                        Заполните 5 мест в каждой категории или отметьте «У меня дед мусульманин»,
                        если тайтлов меньше 5.
                      </p>

                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#B5B0A6]">Готовых категорий</span>
                          <span className="font-mono font-semibold text-[#F5F3EE] tabular-nums">
                            {r.completed_categories} / {r.total_categories}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-[width] duration-500 ${
                              r.claimed
                                ? 'bg-[#86EFAC]'
                                : 'bg-gradient-to-r from-[#1D6B4F] to-[#D4A853]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      {r.claimed ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#86EFAC]">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Награда получена (+{r.reward_coins.toLocaleString('ru-RU')} е-баллов)</span>
                        </span>
                      ) : r.eligible ? (
                        <button
                          type="button"
                          disabled={claimRewardMutation.isPending}
                          onClick={() => claimRewardMutation.mutate('fill_all')}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4A853] to-[#EBC773] hover:from-[#E5BC6B] hover:to-[#F7DA8C] text-[#0B0B0E] text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-55"
                        >
                          {claimRewardMutation.isPending ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                          <span>Забрать +{r.reward_coins.toLocaleString('ru-RU')} е-баллов</span>
                        </button>
                      ) : (
                        <>
                          <span className="text-xs text-[#9A968E]">
                            Осталось категорий: {r.total_categories - r.completed_categories}
                          </span>
                          {activeTab !== 'my' && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('my')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/14 bg-white/[0.04] hover:border-[#D4A853]/45 text-xs font-medium text-[#F5F3EE] transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#D4A853]" />
                              <span>Заполнить</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Reward 2: View all other participants' recaps */}
              {(() => {
                const r = overview.rewards.view_all;
                const pct =
                  r.is_revealed && r.total_other_entries > 0
                    ? Math.round((r.viewed_entries / r.total_other_entries) * 100)
                    : 0;
                return (
                  <div
                    className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors ${
                      r.claimed
                        ? 'border-[#86EFAC]/30 bg-[#112019]/85'
                        : r.eligible
                          ? 'border-[#D4A853]/60 bg-gradient-to-br from-[#231B11]/95 via-[#16141A]/95 to-[#141419]/95 shadow-[0_12px_36px_-18px_rgba(212,168,83,0.45)]'
                          : 'border-white/10 bg-[#141419]/92'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] uppercase tracking-[0.18em] text-[#D4A853] font-mono">
                            Награда за просмотр
                          </p>
                          <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] leading-snug">
                            Посмотреть итоги всех участников
                          </h2>
                        </div>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/12 font-mono text-xs font-semibold text-[#F5D27B] shrink-0 whitespace-nowrap">
                          <Coins className="w-3.5 h-3.5" />+{r.reward_coins.toLocaleString('ru-RU')}
                        </span>
                      </div>

                      <p className="text-xs text-[#9A968E] leading-relaxed">
                        Распакуйте все подарки остальных участников клуба во вкладке «Итоги
                        участников» после открытия года.
                      </p>

                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#B5B0A6]">
                            {!r.is_revealed
                              ? 'Ожидание открытия итогов'
                              : r.total_other_members === 0
                                ? 'Участников с итогами пока нет'
                                : `Участники: ${r.viewed_members}/${r.total_other_members}`}
                          </span>
                          {r.is_revealed && r.total_other_entries > 0 && (
                            <span className="font-mono font-semibold text-[#F5F3EE] tabular-nums">
                              {r.viewed_entries} / {r.total_other_entries} под.
                            </span>
                          )}
                        </div>
                        <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-[width] duration-500 ${
                              r.claimed
                                ? 'bg-[#86EFAC]'
                                : 'bg-gradient-to-r from-[#1D6B4F] to-[#D4A853]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      {r.claimed ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#86EFAC]">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Награда получена (+{r.reward_coins.toLocaleString('ru-RU')} е-баллов)</span>
                        </span>
                      ) : !r.is_revealed ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-[#9A968E]">
                          <Lock className="w-3.5 h-3.5 text-[#D4A853]" />
                          <span>Доступно после публикации итогов года</span>
                        </span>
                      ) : r.eligible ? (
                        <button
                          type="button"
                          disabled={claimRewardMutation.isPending}
                          onClick={() => claimRewardMutation.mutate('view_all')}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4A853] to-[#EBC773] hover:from-[#E5BC6B] hover:to-[#F7DA8C] text-[#0B0B0E] text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-55"
                        >
                          {claimRewardMutation.isPending ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                          <span>Забрать +{r.reward_coins.toLocaleString('ru-RU')} е-баллов</span>
                        </button>
                      ) : r.total_other_entries === 0 ? (
                        <span className="text-xs text-[#9A968E]">
                          Появится, когда другие участники добавят тайтлы
                        </span>
                      ) : (
                        <>
                          <span className="text-xs text-[#9A968E]">
                            Осталось подарков: {r.total_other_entries - r.viewed_entries}
                          </span>
                          <button
                            type="button"
                            onClick={handleJumpToNextUnviewed}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/10 hover:bg-[#D4A853]/18 text-xs font-medium text-[#F5D27B] transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>К следующему подарку</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* Tab 1: My Top-5 Editor */}
            {activeTab === 'my' && user && (
              <MyTopFiveEditor
                year={activeYear}
                entries={overview.my_entries}
                partialCategories={overview.my_partial_categories}
                onRewardGranted={handleRewardGranted}
                onActiveCategoryChange={setMyEditorCategory}
                onSlotModalOpenChange={setIsSlotModalOpen}
                onPartialCheckedFear={handleSnezhokFearTrigger}
                onTitleSelected={handleSnezhokTitleSelected}
                onNoteTyped={handleSnezhokNoteTyped}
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

                  {otherMembers.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-[#141419]/85 px-5 py-8 text-center text-sm text-[#9A968E]">
                      Других участников клуба пока нет.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                      {otherMembers.map((member) => {
                        const isSelected = selectedMemberId === member.user_id;
                        const allCategoriesDone =
                          member.completed_categories_count >= YEAR_RECAP_CATEGORY_ORDER.length;
                        const pct = allCategoriesDone
                          ? 100
                          : Math.round(
                              (member.completed_categories_count / YEAR_RECAP_CATEGORY_ORDER.length) *
                                100
                            );
                        const viewedCount = isRevealed ? getViewedCountForMember(member.user_id) : 0;
                        const isFullyViewed =
                          isRevealed &&
                          member.total_filled > 0 &&
                          viewedCount >= member.total_filled;

                        return (
                          <button
                            key={member.user_id}
                            type="button"
                            onClick={() => {
                              if (isRevealed) {
                                setSelectedMemberId(member.user_id);
                              }
                            }}
                            className={`text-left rounded-2xl border p-3.5 transition-all ${
                              isRevealed && isSelected
                                ? 'border-[#D4A853] bg-[#1C1813]/95 shadow-[0_10px_28px_-14px_rgba(212,168,83,0.45)]'
                                : isFullyViewed
                                  ? 'border-[#86EFAC]/25 bg-[#121C17]/90 hover:border-[#86EFAC]/45'
                                  : 'border-white/10 bg-[#141419]/90 hover:border-white/25'
                            } ${isRevealed ? 'cursor-pointer' : 'cursor-default'}`}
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
                                  {member.completed_categories_count}/{YEAR_RECAP_CATEGORY_ORDER.length} кат.
                                  {' · '}
                                  {member.total_filled}
                                </p>
                              </div>
                            </div>

                            <div className="mt-3 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  allCategoriesDone
                                    ? 'bg-[#86EFAC]'
                                    : 'bg-gradient-to-r from-[#1D6B4F] to-[#D4A853]'
                                }`}
                                style={{ width: `${Math.max(pct, member.total_filled > 0 ? 8 : 0)}%` }}
                              />
                            </div>

                            {isRevealed && member.total_filled > 0 && (
                              <p
                                className={`mt-2 inline-flex items-center gap-1 font-mono text-[11px] tabular-nums ${
                                  isFullyViewed ? 'text-[#86EFAC]' : 'text-[#F5D27B]/90'
                                }`}
                              >
                                {isFullyViewed ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>Просмотрено</span>
                                  </>
                                ) : (
                                  <span>
                                    Открыто {viewedCount}/{member.total_filled}
                                  </span>
                                )}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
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
                          Категорий: {selectedMember.completed_categories_count}/
                          {YEAR_RECAP_CATEGORY_ORDER.length} · тайтлов:{' '}
                          {selectedMember.total_filled}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                        {YEAR_RECAP_CATEGORY_ORDER.map((cat) => {
                          const active = viewerCategory === cat;
                          const count = selectedMember.category_counts[cat] ?? 0;
                          const isOther = selectedMember.user_id !== user?.id;
                          const viewedInCat = isOther
                            ? (overview.my_viewed_entries?.[selectedMember.user_id]?.[cat]
                                ?.length ?? 0)
                            : 0;
                          const catViewedDone = isOther && count > 0 && viewedInCat >= count;

                          return (
                            <button
                              key={cat}
                              type="button"
                              data-recap-snezhok-cat={cat}
                              data-recap-snezhok-active={active ? '1' : '0'}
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
                                className={`inline-flex items-center gap-0.5 font-mono text-xs tabular-nums ${
                                  active
                                    ? 'text-[#0B0B0E]/75'
                                    : catViewedDone
                                      ? 'text-[#86EFAC]'
                                      : 'text-[#9A968E]/70'
                                }`}
                              >
                                {catViewedDone && <Check className="w-3 h-3" />}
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
                      serverViewedRanks={selectedMemberViewedRanks}
                      onEntriesViewed={handleEntriesViewed}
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
