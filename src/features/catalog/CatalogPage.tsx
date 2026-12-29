import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  Coins,
  Dices,
  Lock,
  MessageSquare,
  Pencil,
  RotateCcw,
  Search,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../../hooks/useModalBackNavigation';
import { useToast } from '../../components/Layout';
import { PosterImage } from '../../components/PosterImage';
import { WatchRezkaButton } from '../../components/WatchRezkaButton';
import { AddToWatchedModal } from '../../components/AddToWatchedModal';
import { LuckyBetRoulette } from '../../components/LuckyBetRoulette';
import { SnezhokMascotStage } from '../mascot/SnezhokMascotStage';
import { UgolyokMascotStage } from '../mascot/UgolyokMascotStage';
import { useUgolyokUnlocked } from '../mascot/ugolyokUnlock';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import type { MascotJumpPresetEvent, MascotRouletteProgress } from '../mascot/mascotTypes';
import { AuctionSection } from '../auction/AuctionListPage';
import { computeDynamicBetPresets } from '../../utils/betPresets';
import { unlockWheelAudio } from '../../utils/wheelAudio';
import {
  CATEGORY_LABELS,
  getMediaDomainForEntry,
  isGameEntry,
  isReadingEntry,
  normalizeTitleCategory,
  type CatalogItemDTO,
  type PlaceBetResponseDTO,
  type TitleCategory,
} from '../../types';

type CatalogColumnKey = 'movie' | 'series' | 'cartoon' | 'game' | 'reading';

const CATEGORY_COLUMNS: Array<{ key: CatalogColumnKey; label: string }> = [
  { key: 'movie', label: 'Фильмы' },
  { key: 'series', label: 'Сериалы' },
  { key: 'cartoon', label: 'Мультфильмы / Аниме' },
  { key: 'game', label: 'Игры' },
  { key: 'reading', label: 'Манга и комиксы' },
];

const CATALOG_PAGE_BG_URL = '/assets/aistudio/orig_38d20f6d.webp';

export function CatalogPage() {
  const { user, updateBalanceLocal } = useAuth();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying, collectedCount, requiredClues } = useNyQuest();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [searchText, setSearchText] = useState('');
  const [sortBy, setSortBy] = useState<'coins' | 'newest' | 'title'>('coins');
  const [expandedMobileCategories, setExpandedMobileCategories] = useState<
    Partial<Record<CatalogColumnKey, boolean>>
  >({});
  const [selectedDetailItemId, setSelectedDetailItemId] = useState<number | null>(null);
  const [compactBackdropUrl, setCompactBackdropUrl] = useState<string | null>(null);
  const [activeBetItem, setActiveBetItem] = useState<CatalogItemDTO | null>(null);
  const [watchedModalItem, setWatchedModalItem] = useState<CatalogItemDTO | null>(null);
  const [betAmount, setBetAmount] = useState<string>('');
  const [luckyMode, setLuckyMode] = useState<boolean>(false);
  const [pendingLuckyResult, setPendingLuckyResult] = useState<PlaceBetResponseDTO | null>(null);
  const [luckySpinFinished, setLuckySpinFinished] = useState<boolean>(false);
  const luckyCommittedRef = useRef<boolean>(false);
  const [editingWhyWatchItemId, setEditingWhyWatchItemId] = useState<number | null>(null);
  const [whyWatchDraft, setWhyWatchDraft] = useState('');
  const [mascotPresetEvent, setMascotPresetEvent] = useState<MascotJumpPresetEvent | null>(null);
  const [ugolyokButtonEvent, setUgolyokButtonEvent] = useState<MascotJumpPresetEvent | null>(null);
  const [mascotRegularSuccessSeq, setMascotRegularSuccessSeq] = useState<number>(0);
  const [mascotRouletteState, setMascotRouletteState] = useState<MascotRouletteProgress>({
    active: false,
    speedRatio: 0,
    progress: 0,
    outcomeMultiplier: null,
    spinSeq: 0,
  });
  const mascotRouletteSpeedRef = useRef<number>(0);
  const mascotPresetSeqRef = useRef<number>(0);
  const ugolyokButtonSeqRef = useRef<number>(0);

  const isLuckySpinLocked = Boolean(pendingLuckyResult && !luckySpinFinished);

  const closeBetModal = useCallback(() => {
    if (isLuckySpinLocked) return;
    setActiveBetItem(null);
    setPendingLuckyResult(null);
    setLuckySpinFinished(false);
    setLuckyMode(false);
    setBetAmount('');
    mascotRouletteSpeedRef.current = 0;
    setMascotRouletteState((prev) => ({
      ...prev,
      active: false,
      speedRatio: 0,
      progress: 0,
      outcomeMultiplier: null,
    }));
  }, [isLuckySpinLocked]);

  const closeDetailModal = useCallback(() => setSelectedDetailItemId(null), []);
  const detailBackdropClose = useBackdropClose(closeDetailModal);

  useBodyScrollLock(Boolean(selectedDetailItemId !== null || activeBetItem || watchedModalItem));
  useModalBackNavigation(selectedDetailItemId !== null, closeDetailModal);
  useModalBackNavigation(Boolean(activeBetItem), closeBetModal, { locked: isLuckySpinLocked });
  useModalBackNavigation(Boolean(watchedModalItem), () => setWatchedModalItem(null));

  const catalogQuery = useQuery({
    queryKey: ['catalog', 'all'],
    queryFn: () => api.listCatalog('all'),
  });

  const luckyStatsQuery = useQuery({
    queryKey: ['catalog-lucky-stats'],
    queryFn: api.getLuckyBetStats,
  });

  const selectedDetailItem = useMemo(
    () => (catalogQuery.data ?? []).find((item) => item.id === selectedDetailItemId) ?? null,
    [catalogQuery.data, selectedDetailItemId]
  );
  const selectedDetailTitleId = selectedDetailItem?.title.id ?? null;

  const myWatchedQuery = useQuery({
    queryKey: ['watched', user?.id, 'watched'],
    queryFn: () => api.listWatched(user!.id, 'watched'),
    enabled: Boolean(user && (selectedDetailItemId !== null || watchedModalItem !== null)),
  });

  const allWatchedReviewsQuery = useQuery({
    queryKey: ['watched', 'title', selectedDetailTitleId, 'watched'],
    queryFn: () => api.listWatched(undefined, 'watched', selectedDetailTitleId!),
    enabled: Boolean(user && selectedDetailTitleId !== null),
  });

  const itemBetsQuery = useQuery({
    queryKey: ['catalog-bets', activeBetItem?.id],
    queryFn: () => api.listCatalogBets(activeBetItem!.id),
    enabled: Boolean(activeBetItem),
  });

  const commitBetResult = useCallback(
    (res: PlaceBetResponseDTO, showToast: boolean) => {
      updateBalanceLocal(res.coins_balance);
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      queryClient.invalidateQueries({ queryKey: ['catalog-lucky-stats'] });
      queryClient.invalidateQueries({ queryKey: ['catalog-bets', res.catalog_item.id] });
      queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
      queryClient.invalidateQueries({ queryKey: ['my-bets'] });
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      queryClient.invalidateQueries({ queryKey: ['current-auction'] });

      if (!showToast) return;

      if (res.lucky_roll) {
        const { staked_amount, multiplier, final_amount } = res.lucky_roll;
        if (final_amount === 0) {
          notify(
            `Удача ×${multiplier}: ставка ${staked_amount} е-баллов на «${res.catalog_item.title.name}» сгорела.`,
            'info'
          );
        } else if (multiplier < 1) {
          notify(
            `Удача ×${multiplier}: вложено ${final_amount} из ${staked_amount} е-баллов в «${res.catalog_item.title.name}».`,
            'info'
          );
        } else {
          notify(
            `Удача ×${multiplier}: вложено ${final_amount} е-баллов в «${res.catalog_item.title.name}»!`,
            'success'
          );
        }
      } else {
        const invested = res.bet?.amount ?? 0;
        notify(
          `Вложено ${invested} е-баллов в «${res.catalog_item.title.name}».`,
          'success'
        );
      }
    },
    [notify, queryClient, updateBalanceLocal]
  );

  const betMutation = useMutation({
    mutationFn: ({
      itemId,
      amount,
      lucky,
    }: {
      itemId: number;
      amount: number;
      lucky: boolean;
    }) => api.placeBet(itemId, amount, { lucky }),
    onSuccess: (res) => {
      if (res.lucky_roll) {
        luckyCommittedRef.current = false;
        setLuckySpinFinished(false);
        setPendingLuckyResult(res);
        mascotRouletteSpeedRef.current = 1;
        setMascotRouletteState((prev) => ({
          active: true,
          speedRatio: 1,
          progress: 0,
          outcomeMultiplier: null,
          spinSeq: prev.spinSeq + 1,
        }));
        return;
      }

      commitBetResult(res, true);
      setMascotRegularSuccessSeq((s) => s + 1);
      setActiveBetItem(null);
      setBetAmount('');
      setLuckyMode(false);
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось сделать ставку.', 'error');
    },
  });

  const updateWhyWatchMutation = useMutation({
    mutationFn: ({ itemId, why_watch }: { itemId: number; why_watch: string | null }) =>
      api.updateCatalogItem(itemId, { why_watch }),
    onSuccess: (updated) => {
      queryClient.setQueryData<CatalogItemDTO[]>(['catalog', 'all'], (prev) =>
        prev ? prev.map((item) => (item.id === updated.id ? updated : item)) : prev
      );
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'] });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['current-auction'] });
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      queryClient.invalidateQueries({ queryKey: ['winners'] });
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      setEditingWhyWatchItemId(null);
      setWhyWatchDraft('');
      notify(
        updated.title.why_watch ? 'Комментарий сохранён.' : 'Комментарий удалён.',
        'success'
      );
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось обновить комментарий.',
        'error'
      );
    },
  });

  const columnsData = useMemo(() => {
    const raw = catalogQuery.data ?? [];
    const q = searchText.trim().toLowerCase();
    const filtered = q
      ? raw.filter(
          (item) =>
            item.title.name.toLowerCase().includes(q) ||
            (item.title.original_name ?? '').toLowerCase().includes(q)
        )
      : raw;

    const comparator = (a: CatalogItemDTO, b: CatalogItemDTO) => {
      if (sortBy === 'coins') {
        return b.coins_total - a.coins_total || b.id - a.id;
      }
      if (sortBy === 'title') {
        return a.title.name.localeCompare(b.title.name, 'ru');
      }
      return b.id - a.id;
    };

    const grouped: Record<CatalogColumnKey, CatalogItemDTO[]> = {
      movie: [],
      series: [],
      cartoon: [],
      game: [],
      reading: [],
    };

    for (const item of filtered) {
      const normalized = normalizeTitleCategory(item.category);
      const bucket: CatalogColumnKey =
        normalized === 'manga' || normalized === 'comic'
          ? 'reading'
          : normalized === 'movie' ||
              normalized === 'series' ||
              normalized === 'cartoon' ||
              normalized === 'game'
            ? normalized
            : 'movie';
      grouped[bucket].push(item);
    }

    for (const col of CATEGORY_COLUMNS) {
      grouped[col.key].sort(comparator);
    }

    return { grouped, totalFiltered: filtered.length, totalAll: raw.length };
  }, [catalogQuery.data, searchText, sortBy]);

  const existingWatchedEntryForDetail = useMemo(() => {
    if (!selectedDetailItem) return null;
    return (
      (myWatchedQuery.data ?? []).find((entry) => entry.title_id === selectedDetailItem.title.id) ??
      null
    );
  }, [myWatchedQuery.data, selectedDetailItem]);

  const detailTitleReviews = useMemo(() => {
    if (!selectedDetailItem) return [];
    const targetTitle = selectedDetailItem.title;
    const normalizedName = targetTitle.name.trim().toLowerCase();
    return (allWatchedReviewsQuery.data ?? []).filter((entry) => {
      if (entry.title_id !== null && entry.title_id === targetTitle.id) return true;
      if (targetTitle.tmdb_id && entry.title?.tmdb_id === targetTitle.tmdb_id) return true;
      if (targetTitle.igdb_id && entry.title?.igdb_id === targetTitle.igdb_id) return true;
      if (targetTitle.mangadex_id && entry.title?.mangadex_id === targetTitle.mangadex_id) {
        return true;
      }
      if (targetTitle.comicvine_id && entry.title?.comicvine_id === targetTitle.comicvine_id) {
        return true;
      }
      if (entry.title_id === null && entry.name.trim().toLowerCase() === normalizedName) {
        return true;
      }
      return false;
    });
  }, [allWatchedReviewsQuery.data, selectedDetailItem]);

  const detailAverageClubRating = useMemo(() => {
    const rated = detailTitleReviews.filter((r) => r.rating !== null);
    if (rated.length === 0) return null;
    const sum = rated.reduce((acc, r) => acc + (r.rating ?? 0) / 2, 0);
    return sum / rated.length;
  }, [detailTitleReviews]);

  const existingWatchedEntryForModal = useMemo(() => {
    if (!watchedModalItem) return null;
    return (
      (myWatchedQuery.data ?? []).find((entry) => entry.title_id === watchedModalItem.title.id) ??
      null
    );
  }, [myWatchedQuery.data, watchedModalItem]);

  useEffect(() => {
    setEditingWhyWatchItemId(null);
    setWhyWatchDraft('');
  }, [selectedDetailItemId]);

  useEffect(() => {
    if (!selectedDetailItemId && !activeBetItem && !watchedModalItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (watchedModalItem) {
          setWatchedModalItem(null);
        } else if (activeBetItem) {
          if (!isLuckySpinLocked) {
            closeBetModal();
          }
        } else if (editingWhyWatchItemId !== null) {
          setEditingWhyWatchItemId(null);
          setWhyWatchDraft('');
        } else {
          setSelectedDetailItemId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedDetailItemId,
    activeBetItem,
    watchedModalItem,
    editingWhyWatchItemId,
    isLuckySpinLocked,
    closeBetModal,
  ]);

  const availableBalance = Math.max(0, user?.coins_balance ?? 0);
  const dynamicBetPresets = useMemo(
    () => computeDynamicBetPresets(availableBalance),
    [availableBalance]
  );
  const currentBetNumeric = useMemo(() => {
    const parsed = Math.floor(Number(betAmount));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [betAmount]);

  const handleOpenBetModal = (item: CatalogItemDTO) => {
    setActiveBetItem(item);
    setPendingLuckyResult(null);
    setLuckySpinFinished(false);
    setLuckyMode(false);
    setBetAmount('');
    mascotRouletteSpeedRef.current = 0;
    setMascotRouletteState((prev) => ({
      ...prev,
      active: false,
      speedRatio: 0,
      progress: 0,
      outcomeMultiplier: null,
    }));
  };

  const triggerMascotPresetPress = (el: HTMLElement | null) => {
    if (!el) return;
    mascotPresetSeqRef.current += 1;
    setMascotPresetEvent({ seq: mascotPresetSeqRef.current, element: el });
  };

  const handleAddBetPreset = (delta: number, buttonEl?: HTMLElement | null) => {
    if (availableBalance <= 0) return;
    const nextAmount = Math.min(availableBalance, currentBetNumeric + delta);
    setBetAmount(String(nextAmount));
    triggerMascotPresetPress(buttonEl ?? null);
  };

  const handleConfirmBet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBetItem) return;
    const parsed = Number(betAmount);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      notify('Введите целое число е-баллов больше 0.', 'error');
      return;
    }
    if (parsed > availableBalance) {
      notify(`Недостаточно е-баллов. Доступно: ${availableBalance}.`, 'error');
      return;
    }
    if (luckyMode) {
      unlockWheelAudio();
    }
    betMutation.mutate({ itemId: activeBetItem.id, amount: parsed, lucky: luckyMode });
  };

  const handleLuckySpinSpeedChange = useCallback((speedRatio: number) => {
    mascotRouletteSpeedRef.current = speedRatio;
  }, []);

  const handleLuckyRevealComplete = useCallback(() => {
    if (!pendingLuckyResult || luckyCommittedRef.current) return;
    luckyCommittedRef.current = true;
    setLuckySpinFinished(true);
    setActiveBetItem(pendingLuckyResult.catalog_item);
    mascotRouletteSpeedRef.current = 0;
    if (pendingLuckyResult.lucky_roll) {
      const mult = pendingLuckyResult.lucky_roll.multiplier;
      setMascotRouletteState((prev) => ({
        ...prev,
        active: true,
        speedRatio: 0,
        progress: 1,
        outcomeMultiplier: mult,
      }));
    }
    commitBetResult(pendingLuckyResult, true);
  }, [commitBetResult, pendingLuckyResult]);

  const handleLuckyBetAgain = useCallback(() => {
    setPendingLuckyResult(null);
    setLuckySpinFinished(false);
    setBetAmount('');
    mascotRouletteSpeedRef.current = 0;
    setMascotRouletteState((prev) => ({
      ...prev,
      active: false,
      speedRatio: 0,
      progress: 0,
      outcomeMultiplier: null,
    }));
  }, []);

  return (
    <>
      {/* Full-viewport atmospheric backdrop for the Main («Главное») tab */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden"
      >
        <img
          src={CATALOG_PAGE_BG_URL}
          alt=""
          className="w-full h-full object-cover object-[center_20%] opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/65 via-[#0B0B0E]/45 to-[#0B0B0E]/86" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_24%,rgba(11,11,14,0.65)_100%)]" />
      </div>

      <div className="relative z-10 space-y-7">
      {/* Header & Balance Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
            Лоты
          </h1>
          <p className="mt-1.5 text-sm text-[#9A968E] max-w-2xl">
            Инвестируйте е-баллы, и ожидайте пока выиграет чужой тайтл
          </p>
        </div>

        <div className="flex items-center gap-6 shrink-0">
          <div>
            <p className="text-xs text-[#9A968E]">Доступный баланс</p>
            <p className="mt-0.5 text-xl font-mono font-semibold tabular-nums text-[#D4A853]">
              {(user?.coins_balance ?? 0).toLocaleString('ru-RU')} е-баллов
            </p>
          </div>
          <Link
            to="/requests"
            className="px-4 py-2.5 rounded-lg border border-white/12 text-xs font-semibold text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors whitespace-nowrap shrink-0"
          >
            Добавить лот
          </Link>
        </div>
      </div>

      {/* Lucky Bet Statistics Strip */}
      {luckyStatsQuery.data && (
        <section
          aria-label="Статистика ставок с удачей"
          className="rounded-xl border border-white/[0.09] bg-[#141419]/75 backdrop-blur-sm px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <Dices className="w-4 h-4 text-[#D4A853] shrink-0" />
              <span className="text-xs font-semibold text-[#F5F3EE]">Ставки с удачей</span>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs">
              <span className="text-[#9A968E]">
                Потрачено:{' '}
                <strong className="font-mono tabular-nums text-[#D4A853]">
                  {luckyStatsQuery.data.total_staked.toLocaleString('ru-RU')} Е
                </strong>
              </span>
              <span className="text-[#9A968E]">
                Зачислено:{' '}
                <strong
                  className={`font-mono tabular-nums ${
                    luckyStatsQuery.data.total_effective > luckyStatsQuery.data.total_staked
                      ? 'text-[#86EFAC]'
                      : luckyStatsQuery.data.total_effective < luckyStatsQuery.data.total_staked
                        ? 'text-[#FCA5A5]'
                        : 'text-[#F5F3EE]'
                  }`}
                >
                  {luckyStatsQuery.data.total_effective.toLocaleString('ru-RU')} Е
                </strong>
              </span>
              <span className="text-[#9A968E]">
                Бросков:{' '}
                <strong className="font-mono tabular-nums text-[#F5F3EE]">
                  {luckyStatsQuery.data.total_bets.toLocaleString('ru-RU')}
                </strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 shrink-0">
            {luckyStatsQuery.data.multipliers.map((entry) => {
              const sharePct =
                luckyStatsQuery.data.total_bets > 0
                  ? ((entry.count / luckyStatsQuery.data.total_bets) * 100).toFixed(1)
                  : '0.0';
              const toneClass =
                entry.multiplier === 0
                  ? 'text-[#F87171]'
                  : entry.multiplier < 1
                    ? 'text-[#FCA5A5]'
                    : entry.multiplier === 1
                      ? 'text-[#D4D0C8]'
                      : entry.multiplier >= 3
                        ? 'text-[#D4A853]'
                        : 'text-[#86EFAC]';
              return (
                <div
                  key={entry.multiplier}
                  title={`Множитель ×${entry.multiplier}: выпадал ${entry.count} раз (${sharePct}%) · поставлено ${entry.staked_sum.toLocaleString('ru-RU')} Е → зачислено ${entry.effective_sum.toLocaleString('ru-RU')} Е`}
                  className={`px-2.5 py-1.5 rounded-lg border bg-[#0B0B0E]/65 flex items-baseline justify-between sm:flex-col sm:items-center sm:justify-center gap-1 min-w-[54px] ${
                    entry.count > 0 ? 'border-white/[0.1]' : 'border-white/[0.05] opacity-60'
                  }`}
                >
                  <span className={`font-mono text-[11px] font-semibold leading-none ${toneClass}`}>
                    ×{entry.multiplier}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#F5F3EE] leading-none">
                    {entry.count}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search & Per-Column Sort Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-[#9A968E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Поиск по названию лота..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#141419] border border-white/10 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853]"
          />
        </div>

        <div className="flex items-center gap-4">
          <span className="text-xs text-[#9A968E] font-mono tabular-nums whitespace-nowrap">
            Лотов: {columnsData.totalFiltered}
          </span>
          <select
            aria-label="Сортировка"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'coins' | 'newest' | 'title')}
            className="px-3 py-2 rounded-lg bg-[#141419] border border-white/10 text-xs text-[#F5F3EE] focus:border-[#D4A853]"
          >
            <option value="coins">По инвестициям</option>
            <option value="newest">Сначала новые</option>
            <option value="title">По алфавиту</option>
          </select>
        </div>
      </div>

      {/* 5 Category Columns */}
      {catalogQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
          {CATEGORY_COLUMNS.map((col) => (
            <div key={col.key} className="space-y-3">
              <div className="h-7 w-28 rounded bg-[#141419] animate-pulse" />
              <div className="h-28 rounded-lg bg-[#141419] animate-pulse border border-white/[0.06]" />
              <div className="h-28 rounded-lg bg-[#141419] animate-pulse border border-white/[0.06]" />
            </div>
          ))}
        </div>
      ) : catalogQuery.isError ? (
        <div className="p-6 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 text-sm text-[#FCA5A5]">
          Не удалось загрузить лоты. Обновите страницу.
        </div>
      ) : columnsData.totalAll === 0 ? (
        <div className="p-12 rounded-xl border border-white/[0.08] bg-[#141419] text-center space-y-3">
          <p className="font-display text-xl text-[#F5F3EE]">Лотов пока нет</p>
          <p className="text-sm text-[#9A968E] max-w-md mx-auto">
            Добавьте первый фильм, игру, мангу или комикс вручную, через поиск TMDB / IGDB /
            MangaDex / Comic Vine или со страницы «Просмотр».
          </p>
          <div className="pt-2">
            <Link
              to="/requests"
              className="inline-flex px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B]"
            >
              Добавить лот
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 md:gap-4 items-start">
          {CATEGORY_COLUMNS.map((col) => {
            const items = columnsData.grouped[col.key];
            const columnCoinsSum = items.reduce((sum, item) => sum + item.coins_total, 0);
            const isMobileExpanded = Boolean(expandedMobileCategories[col.key]);

            return (
              <section key={col.key} className="min-w-0 flex flex-col">
                {/* Mobile collapsible category header (all categories collapsed by default on mobile) */}
                <button
                  type="button"
                  onClick={() =>
                    setExpandedMobileCategories((prev) => ({
                      ...prev,
                      [col.key]: !prev[col.key],
                    }))
                  }
                  aria-expanded={isMobileExpanded}
                  aria-controls={`catalog-category-panel-${col.key}`}
                  className={`md:hidden w-full px-3.5 py-3 rounded-lg border bg-[#141419]/90 backdrop-blur-[2px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    isMobileExpanded
                      ? 'border-[#D4A853]/45 mb-3'
                      : 'border-white/[0.1] hover:border-white/25'
                  }`}
                >
                  <span className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
                    {col.label}
                  </span>
                  <span className="flex items-center gap-2.5 shrink-0">
                    <span className="text-xs font-mono tabular-nums text-[#9A968E] whitespace-nowrap">
                      {items.length}
                      {columnCoinsSum > 0 && (
                        <>
                          {' · '}
                          <span className="text-[#D4A853]">{columnCoinsSum}</span>
                        </>
                      )}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#9A968E] transition-transform duration-200 ${
                        isMobileExpanded ? 'rotate-180 text-[#D4A853]' : ''
                      }`}
                    />
                  </span>
                </button>

                {/* Desktop / tablet always-expanded column header */}
                <div className="hidden md:flex pb-2.5 mb-3 border-b border-white/[0.1] items-baseline justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
                    {col.label}
                  </h2>
                  <span className="text-[11px] font-mono tabular-nums text-[#9A968E] whitespace-nowrap shrink-0">
                    {items.length}
                    {columnCoinsSum > 0 && (
                      <>
                        {' · '}
                        <span className="text-[#D4A853]">{columnCoinsSum}</span>
                      </>
                    )}
                  </span>
                </div>

                {/* Compact title cards inside column */}
                <div
                  id={`catalog-category-panel-${col.key}`}
                  className={isMobileExpanded ? 'block' : 'hidden md:block'}
                >
                {items.length === 0 ? (
                  <div className="py-6 px-3 rounded-lg border border-dashed border-white/[0.08] text-center text-xs text-[#68655F]">
                    {searchText.trim() ? 'Нет совпадений' : 'Пока пусто'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((item, idx) => {
                      const year = item.title.release_date
                        ? item.title.release_date.slice(0, 4)
                        : null;
                      const isLocked = Boolean(item.locked_in_auction_id);
                      const isLeader = sortBy === 'coins' && idx === 0 && item.coins_total > 0;
                      const isGame = isGameEntry(item.category, item.title);
                      const isReading = isReadingEntry(item.category, item.title);
                      const normalizedOriginalName = item.title.original_name?.trim() ?? '';
                      const showOriginalName =
                        (col.key === 'movie' ||
                          col.key === 'series' ||
                          col.key === 'cartoon' ||
                          col.key === 'reading') &&
                        !isGame &&
                        normalizedOriginalName.length > 0 &&
                        normalizedOriginalName.toLowerCase() !== item.title.name.trim().toLowerCase();

                      return (
                        <article
                          key={item.id}
                          data-mascot-card-id={String(item.id)}
                          onClick={() => setSelectedDetailItemId(item.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedDetailItemId(item.id);
                            }
                          }}
                          className={`group p-2.5 rounded-lg border bg-[#141419]/85 backdrop-blur-[2px] transition-colors cursor-pointer ${
                            isLeader
                              ? 'border-[#D4A853]/40 hover:border-[#D4A853]/75'
                              : 'border-white/[0.08] hover:border-[#D4A853]/45'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5 mb-2">
                            <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#9A968E] leading-none min-w-0">
                              <span
                                className={`font-mono tabular-nums font-semibold ${
                                  isLeader ? 'text-[#D4A853]' : 'text-[#68655F]'
                                }`}
                              >
                                #{idx + 1}
                              </span>
                              {col.key === 'reading' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#D4A853]/90 font-medium">
                                    {CATEGORY_LABELS[item.category]}
                                  </span>
                                </>
                              )}
                              {year && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">{year}</span>
                                </>
                              )}
                              {item.title.tmdb_rating !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums text-[#D4A853]">
                                    ★{item.title.tmdb_rating.toFixed(1)}
                                  </span>
                                </>
                              )}
                              {(item.win_count ?? 0) > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    title={`Ранее побеждал в аукционе (раз: ${item.win_count})`}
                                    className="inline-flex items-center gap-0.5 font-mono tabular-nums text-[#86EFAC]"
                                  >
                                    <Trophy className="w-2.5 h-2.5 shrink-0" />
                                    <span>×{item.win_count}</span>
                                  </span>
                                </>
                              )}
                            </div>

                            <WatchRezkaButton
                              titleName={item.title.name}
                              category={item.category}
                              title={item.title}
                              compact
                            />
                          </div>

                          <div className="flex gap-2.5">
                            <div className="w-11 h-16 rounded overflow-hidden bg-[#0B0B0E] shrink-0">
                              <PosterImage
                                src={item.title.poster_url}
                                alt={item.title.name}
                                isGame={isGame}
                                isReading={isReading}
                                compact
                              />
                            </div>

                            <div className="flex-1 min-w-0 flex flex-col justify-between">
                              <div>
                                <h3
                                  title={item.title.name}
                                  className="text-xs font-semibold text-[#F5F3EE] group-hover:text-[#D4A853] transition-colors leading-snug line-clamp-2"
                                >
                                  {item.title.name}
                                </h3>
                                {showOriginalName && (
                                  <p
                                    title={normalizedOriginalName}
                                    className="mt-0.5 text-[10px] text-[#9A968E] leading-snug truncate"
                                  >
                                    {normalizedOriginalName}
                                  </p>
                                )}
                                {isGame &&
                                  (item.title.platforms?.length ?? 0) > 0 && (
                                    <p className="mt-0.5 text-[10px] text-[#9A968E] truncate">
                                      {item.title.platforms!.slice(0, 3).join(' · ')}
                                    </p>
                                  )}
                                {isReading &&
                                  (item.title.publisher || item.title.total_issues != null) && (
                                    <p className="mt-0.5 text-[10px] text-[#9A968E] truncate">
                                      {[
                                        item.title.publisher,
                                        item.title.total_issues != null
                                          ? `${item.title.total_issues} вып.`
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </p>
                                  )}
                              </div>

                              <div className="mt-1.5 flex items-baseline justify-between gap-1 text-[11px] font-mono tabular-nums">
                                <span className="font-semibold text-[#D4A853]">
                                  {item.coins_total.toLocaleString('ru-RU')} Е
                                </span>
                                {item.my_bet_total > 0 && (
                                  <span className="text-[#9A968E]">
                                    вы: {item.my_bet_total}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div
                            className="mt-2 pt-2 border-t border-white/[0.06]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isLocked ? (
                              <Link
                                to={`/auction/${item.locked_in_auction_id}`}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border border-[#D4A853]/35 bg-[#D4A853]/10 text-[11px] font-medium text-[#D4A853] hover:bg-[#D4A853]/20 transition-colors whitespace-nowrap"
                              >
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>В аукционе</span>
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleOpenBetModal(item)}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#D4A853] text-[#0B0B0E] text-[11px] font-semibold hover:bg-[#E5BC6B] transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Coins className="w-3 h-3 shrink-0" />
                                <span>Инвестировать</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Visual horizontal divider between Catalog and Auction sections */}
      <div className="py-4" role="separator" aria-orientation="horizontal">
        <hr className="border-0 h-px bg-white/15" />
      </div>

      {/* Auction & Spin History Section */}
      <AuctionSection embedded />

      {/* Expanded Title Detail Modal (~67% viewport) */}
      {selectedDetailItem && (() => {
        const backdropUrl = selectedDetailItem.title.backdrop_url ?? null;
        const isFullCardBackdrop = Boolean(backdropUrl && backdropUrl !== compactBackdropUrl);
        return (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 sm:p-6 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="title-detail-modal-heading"
          {...detailBackdropClose}
        >
          <div
            data-quest-clue-surface={`modal:catalog-detail:${selectedDetailItem.id}`}
            data-quest-clue-label="Карточка тайтла на весь экран"
            className="relative w-[94vw] md:w-[78vw] lg:w-[67vw] max-h-[84vh] min-h-[55vh] rounded-2xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cinema backdrop underlay */}
            {backdropUrl && (
              <div
                className={`absolute inset-x-0 top-0 pointer-events-none overflow-hidden ${
                  isFullCardBackdrop ? 'bottom-0' : 'h-[58%]'
                }`}
              >
                <img
                  src={backdropUrl}
                  alt=""
                  aria-hidden="true"
                  onLoad={(e) => {
                    const { naturalWidth, naturalHeight } = e.currentTarget;
                    if (naturalWidth > 0 && (naturalWidth < 640 || naturalHeight < 360)) {
                      setCompactBackdropUrl(backdropUrl);
                    }
                  }}
                  className="w-full h-full object-cover object-center opacity-55"
                />
                <div
                  className={`absolute inset-0 ${
                    isFullCardBackdrop
                      ? 'bg-gradient-to-b from-[#0B0B0E]/20 via-[#141419]/55 via-45% to-[#141419]/75'
                      : 'bg-gradient-to-b from-[#0B0B0E]/15 via-[#141419]/55 via-65% to-[#141419]/90'
                  }`}
                />
              </div>
            )}

            {/* Top-right actions: Watch/Steam/IGDB + Close */}
            <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
              <WatchRezkaButton
                titleName={selectedDetailItem.title.name}
                category={selectedDetailItem.category}
                title={selectedDetailItem.title}
                className="bg-[#0B0B0E]/65 backdrop-blur-md py-2 px-3"
              />
              <button
                type="button"
                onClick={() => setSelectedDetailItemId(null)}
                aria-label="Закрыть карточку тайтла"
                className="p-2 rounded-lg bg-[#0B0B0E]/60 backdrop-blur-md border border-white/15 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/30 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="relative z-[1] flex-1 overflow-y-auto overscroll-contain px-5 sm:px-7 pt-16 sm:pt-20 pb-6">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-6 items-start">
                {/* Left column: Compact Poster + Immediate Club Reviews */}
                <div className="md:col-span-5 space-y-4">
                  <div className="flex items-end gap-3.5">
                    <div className="w-24 sm:w-28 md:w-32 aspect-[2/3] shrink-0 rounded-xl overflow-hidden bg-[#0B0B0E] border border-white/10 shadow-xl">
                      <PosterImage
                        src={selectedDetailItem.title.poster_url}
                        alt={selectedDetailItem.title.name}
                        isGame={isGameEntry(selectedDetailItem.category, selectedDetailItem.title)}
                        isReading={isReadingEntry(
                          selectedDetailItem.category,
                          selectedDetailItem.title
                        )}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5 pb-0.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                        Оценки клуба
                      </p>
                      {detailAverageClubRating !== null ? (
                        <div className="flex items-center gap-1.5 font-mono text-lg font-semibold tabular-nums text-[#D4A853]">
                          <Star className="w-4 h-4 fill-current shrink-0" />
                          <span>{detailAverageClubRating.toFixed(1)}/5</span>
                        </div>
                      ) : (
                        <p className="text-xs text-[#68655F]">Нет оценок</p>
                      )}
                      <p className="text-xs text-[#9A968E] font-mono tabular-nums">
                        {getMediaDomainForEntry(
                          selectedDetailItem.category,
                          selectedDetailItem.title
                        ) === 'game'
                          ? 'Прошли'
                          : getMediaDomainForEntry(
                                selectedDetailItem.category,
                                selectedDetailItem.title
                              ) === 'reading'
                            ? 'Прочитали'
                            : 'Посмотрели'}
                        : {allWatchedReviewsQuery.isLoading ? '...' : detailTitleReviews.length}
                      </p>
                    </div>
                  </div>

                  {/* Club reviews directly visible without scrolling */}
                  <section
                    aria-label="Отзывы пользователей"
                    className="rounded-xl bg-[#0B0B0E]/40 backdrop-blur-md border border-white/10 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F5F3EE]">
                          Отзывы
                        </h3>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[#9A968E]">
                        {allWatchedReviewsQuery.isLoading ? '...' : detailTitleReviews.length}
                      </span>
                    </div>

                    {allWatchedReviewsQuery.isLoading ? (
                      <div className="space-y-2">
                        <div className="h-14 rounded-lg bg-[#141419]/50 animate-pulse border border-white/[0.06]" />
                        <div className="h-14 rounded-lg bg-[#141419]/50 animate-pulse border border-white/[0.06]" />
                      </div>
                    ) : allWatchedReviewsQuery.isError ? (
                      <p className="text-xs text-[#FCA5A5]">
                        Не удалось загрузить отзывы участников.
                      </p>
                    ) : detailTitleReviews.length === 0 ? (
                      <p className="text-xs text-[#68655F] leading-relaxed">
                        {getMediaDomainForEntry(
                          selectedDetailItem.category,
                          selectedDetailItem.title
                        ) === 'game'
                          ? 'Пока никто из участников не отметил эту игру пройденной.'
                          : getMediaDomainForEntry(
                                selectedDetailItem.category,
                                selectedDetailItem.title
                              ) === 'reading'
                            ? 'Пока никто из участников не отметил этот тайтл прочитанным.'
                            : 'Пока никто из участников не отметил этот тайтл просмотренным.'}
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-[280px] overflow-y-auto pr-0.5">
                        {detailTitleReviews.map((review) => {
                          const scoreOutOfFive =
                            review.rating !== null ? review.rating / 2 : null;
                          const formattedScore =
                            scoreOutOfFive !== null
                              ? Number.isInteger(scoreOutOfFive)
                                ? String(scoreOutOfFive)
                                : scoreOutOfFive.toFixed(1)
                              : null;
                          const dateStr = (() => {
                            const raw = review.watched_date?.trim();
                            if (!raw) return null;
                            if (/^\d{4}-\d{2}$/.test(raw)) {
                              const [yearStr, monthStr] = raw.split('-');
                              const monthIdx = Number(monthStr) - 1;
                              const monthsRu = [
                                'январь',
                                'февраль',
                                'март',
                                'апрель',
                                'май',
                                'июнь',
                                'июль',
                                'август',
                                'сентябрь',
                                'октябрь',
                                'ноябрь',
                                'декабрь',
                              ];
                              return monthIdx >= 0 && monthIdx < 12
                                ? `${monthsRu[monthIdx]} ${yearStr}`
                                : `${monthStr}.${yearStr}`;
                            }
                            if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
                              const [yearStr, monthStr, dayStr] = raw.split('-');
                              return `${dayStr}.${monthStr}.${yearStr}`;
                            }
                            const parsed = new Date(raw);
                            return Number.isNaN(parsed.getTime())
                              ? raw
                              : parsed.toLocaleDateString('ru-RU');
                          })();
                          return (
                            <div
                              key={review.id}
                              className="p-2.5 rounded-lg bg-[#141419]/45 border border-white/[0.08] space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-semibold text-[#F5F3EE] truncate">
                                    {review.added_by_username}
                                  </span>
                                  {user?.id === review.added_by_user_id && (
                                    <span className="text-[11px] text-[#D4A853] shrink-0">
                                      (Вы)
                                    </span>
                                  )}
                                  {dateStr && (
                                    <span className="text-[10px] font-mono tabular-nums text-[#68655F] shrink-0">
                                      {dateStr}
                                    </span>
                                  )}
                                </div>
                                {formattedScore && (
                                  <span className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums text-[#D4A853] shrink-0">
                                    <Star className="w-3 h-3 fill-current" />
                                    <span>{formattedScore}/5</span>
                                  </span>
                                )}
                              </div>
                              {review.notes ? (
                                <p className="text-xs text-[#E2DFD9] leading-relaxed whitespace-pre-line">
                                  {review.notes}
                                </p>
                              ) : (
                                <p className="text-[11px] text-[#68655F] italic">
                                  Без текста отзыва
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>

                {/* Right column: Full title metadata, description, "Почему стоит посмотреть", and Auction Panel */}
                <div className="md:col-span-7 flex flex-col min-w-0 pt-1">
                  {/* Metadata strip */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E] mb-2">
                    <span className="text-[#D4A853] font-medium">
                      {CATEGORY_LABELS[selectedDetailItem.category]}
                    </span>
                    {selectedDetailItem.title.release_date && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {selectedDetailItem.title.release_date}
                        </span>
                      </>
                    )}
                    {selectedDetailItem.title.tmdb_rating !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#D4A853] font-semibold">
                          ★ {selectedDetailItem.title.tmdb_rating.toFixed(1)}{' '}
                          {isGameEntry(selectedDetailItem.category, selectedDetailItem.title)
                            ? 'IGDB'
                            : isReadingEntry(
                                  selectedDetailItem.category,
                                  selectedDetailItem.title
                                )
                              ? selectedDetailItem.title.mangadex_id
                                ? 'MangaDex'
                                : 'Comic Vine'
                              : 'TMDB'}
                        </span>
                      </>
                    )}
                    {selectedDetailItem.title.imdb_id && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          IMDb {selectedDetailItem.title.imdb_id}
                        </span>
                      </>
                    )}
                    {(selectedDetailItem.win_count ?? 0) > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-[#86EFAC]">
                          <Trophy className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {selectedDetailItem.win_count === 1
                              ? 'Победитель прошлых аукционов'
                              : `Побеждал в аукционах: ${selectedDetailItem.win_count}`}
                          </span>
                        </span>
                      </>
                    )}
                  </div>

                  {/* Title & original name */}
                  <h2
                    id="title-detail-modal-heading"
                    className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-[#F5F3EE] leading-tight pr-8"
                  >
                    {selectedDetailItem.title.name}
                  </h2>

                  {selectedDetailItem.title.original_name &&
                    selectedDetailItem.title.original_name !== selectedDetailItem.title.name && (
                      <p className="mt-1 text-sm text-[#9A968E]">
                        {selectedDetailItem.title.original_name}
                      </p>
                    )}

                  {/* Platforms (for games from IGDB) */}
                  {(selectedDetailItem.title.platforms?.length ?? 0) > 0 && (
                    <div className="mt-3 text-xs text-[#9A968E]">
                      Платформы:{' '}
                      <span className="text-[#F5F3EE]">
                        {selectedDetailItem.title.platforms!.join(' · ')}
                      </span>
                    </div>
                  )}

                  {/* Reading metadata (publisher, total issues, authors) */}
                  {selectedDetailItem.title.publisher && (
                    <div className="mt-3 text-xs text-[#9A968E]">
                      Издатель:{' '}
                      <span className="text-[#F5F3EE]">{selectedDetailItem.title.publisher}</span>
                    </div>
                  )}
                  {selectedDetailItem.title.total_issues != null && (
                    <div className="mt-2 text-xs text-[#9A968E]">
                      Выпусков:{' '}
                      <span className="font-mono tabular-nums text-[#F5F3EE]">
                        {selectedDetailItem.title.total_issues}
                      </span>
                    </div>
                  )}
                  {(selectedDetailItem.title.authors?.length ?? 0) > 0 && (
                    <div className="mt-2 text-xs text-[#9A968E]">
                      Авторы:{' '}
                      <span className="text-[#F5F3EE]">
                        {selectedDetailItem.title.authors!.join(', ')}
                      </span>
                    </div>
                  )}

                  {/* Genres */}
                  {selectedDetailItem.title.genres.length > 0 && (
                    <div className="mt-2 text-xs text-[#9A968E]">
                      Жанры:{' '}
                      <span className="text-[#F5F3EE]">
                        {selectedDetailItem.title.genres.join(', ')}
                      </span>
                    </div>
                  )}

                  {/* Description */}
                  <div className="mt-5 space-y-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9A968E]">
                      Описание
                    </h3>
                    {selectedDetailItem.title.overview ? (
                      <p className="text-sm text-[#E2DFD9] leading-relaxed whitespace-pre-line">
                        {selectedDetailItem.title.overview}
                      </p>
                    ) : (
                      <p className="text-sm text-[#68655F]">
                        Описание для этого тайтла не указано.
                      </p>
                    )}
                  </div>

                  {/* Horizontal dividing line above "Почему стоит посмотреть / сыграть" */}
                  <hr className="border-0 h-px bg-white/15 my-6" />

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#D4A853]">
                        {getMediaDomainForEntry(
                          selectedDetailItem.category,
                          selectedDetailItem.title
                        ) === 'game'
                          ? 'Почему стоит сыграть'
                          : getMediaDomainForEntry(
                                selectedDetailItem.category,
                                selectedDetailItem.title
                              ) === 'reading'
                            ? 'Почему стоит прочитать'
                            : 'Почему стоит посмотреть'}
                      </h3>
                      {(user?.role === 'admin' ||
                        user?.id === selectedDetailItem.added_by_user_id) &&
                        editingWhyWatchItemId !== selectedDetailItem.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWhyWatchItemId(selectedDetailItem.id);
                              setWhyWatchDraft(selectedDetailItem.title.why_watch ?? '');
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/12 bg-[#0B0B0E]/70 text-[11px] font-medium text-[#D4A853] hover:border-[#D4A853]/50 hover:bg-[#D4A853]/10 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 shrink-0" />
                            <span>
                              {selectedDetailItem.title.why_watch
                                ? 'Изменить'
                                : 'Добавить комментарий'}
                            </span>
                          </button>
                        )}
                    </div>

                    {editingWhyWatchItemId === selectedDetailItem.id ? (
                      <div className="p-3.5 rounded-xl bg-[#0B0B0E]/80 border border-[#D4A853]/35 space-y-3">
                        <textarea
                          rows={3}
                          maxLength={1000}
                          value={whyWatchDraft}
                          onChange={(e) => setWhyWatchDraft(e.target.value)}
                          placeholder={
                            getMediaDomainForEntry(
                              selectedDetailItem.category,
                              selectedDetailItem.title
                            ) === 'game'
                              ? 'Напишите пару слов о том, чем интересна эта игра...'
                              : getMediaDomainForEntry(
                                    selectedDetailItem.category,
                                    selectedDetailItem.title
                                  ) === 'reading'
                                ? 'Напишите пару слов о том, чем интересна эта манга или комикс...'
                                : 'Напишите пару слов о том, чем интересен этот тайтл...'
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#141419] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                            {whyWatchDraft.length}/1000
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={updateWhyWatchMutation.isPending}
                              onClick={() => {
                                setEditingWhyWatchItemId(null);
                                setWhyWatchDraft('');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] disabled:opacity-45 transition-colors cursor-pointer"
                            >
                              Отмена
                            </button>
                            <button
                              type="button"
                              disabled={updateWhyWatchMutation.isPending}
                              onClick={() =>
                                updateWhyWatchMutation.mutate({
                                  itemId: selectedDetailItem.id,
                                  why_watch: whyWatchDraft.trim() || null,
                                })
                              }
                              className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
                            >
                              {updateWhyWatchMutation.isPending ? 'Сохраняем...' : 'Сохранить'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : selectedDetailItem.title.why_watch ? (
                      <p className="text-sm sm:text-base text-[#F5F3EE] leading-relaxed whitespace-pre-line">
                        {selectedDetailItem.title.why_watch}
                      </p>
                    ) : (
                      <p className="text-sm text-[#68655F]">
                        {getMediaDomainForEntry(
                          selectedDetailItem.category,
                          selectedDetailItem.title
                        ) === 'game'
                          ? 'Участник не добавил комментарий, почему стоит сыграть в эту игру.'
                          : getMediaDomainForEntry(
                                selectedDetailItem.category,
                                selectedDetailItem.title
                              ) === 'reading'
                            ? 'Участник не добавил комментарий, почему стоит прочитать этот тайтл.'
                            : 'Участник не добавил комментарий, почему стоит посмотреть этот тайтл.'}
                      </p>
                    )}
                  </div>

                  {/* Auction / Investment Panel moved directly under "Почему стоит посмотреть" */}
                  <div className="mt-5 p-4 rounded-xl bg-[#0B0B0E]/40 backdrop-blur-md border border-white/10 space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs text-[#9A968E]">Инвестировано</span>
                        <span className="font-mono text-base font-semibold tabular-nums text-[#D4A853]">
                          {selectedDetailItem.coins_total.toLocaleString('ru-RU')} е-баллов
                        </span>
                      </div>
                      {selectedDetailItem.my_bet_total > 0 && (
                        <div className="flex items-baseline gap-1.5 text-xs">
                          <span className="text-[#9A968E]">Ваш вклад:</span>
                          <span className="font-mono tabular-nums text-[#F5F3EE]">
                            {selectedDetailItem.my_bet_total.toLocaleString('ru-RU')} е-баллов
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {selectedDetailItem.locked_in_auction_id ? (
                        <Link
                          to={`/auction/${selectedDetailItem.locked_in_auction_id}`}
                          onClick={() => setSelectedDetailItemId(null)}
                          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/10 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853]/20 transition-colors"
                        >
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>Участвует в аукционе</span>
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenBetModal(selectedDetailItem)}
                          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
                        >
                          <Coins className="w-3.5 h-3.5 shrink-0" />
                          <span>Инвестировать</span>
                        </button>
                      )}

                      {user && (
                        <button
                          type="button"
                          onClick={() => setWatchedModalItem(selectedDetailItem)}
                          className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            existingWatchedEntryForDetail
                              ? 'border-[#22C55E]/35 bg-[#22C55E]/10 text-[#86EFAC] hover:bg-[#22C55E]/20'
                              : 'border-white/15 bg-[#1D1D24] text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853]'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {existingWatchedEntryForDetail
                              ? getMediaDomainForEntry(
                                  selectedDetailItem.category,
                                  selectedDetailItem.title
                                ) === 'game'
                                ? 'В «Пройдено» · Изменить'
                                : getMediaDomainForEntry(
                                      selectedDetailItem.category,
                                      selectedDetailItem.title
                                    ) === 'reading'
                                  ? 'В «Прочитано» · Изменить'
                                  : 'В «Просмотрено» · Изменить'
                              : getMediaDomainForEntry(
                                    selectedDetailItem.category,
                                    selectedDetailItem.title
                                  ) === 'game'
                                ? 'Добавить в пройдено'
                                : getMediaDomainForEntry(
                                      selectedDetailItem.category,
                                      selectedDetailItem.title
                                    ) === 'reading'
                                  ? 'Добавить в прочитано'
                                  : 'Добавить в просмотрено'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Bet modal */}
      {activeBetItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bet-modal-title"
        >
          <div
            data-quest-clue-surface={`modal:catalog-invest:${activeBetItem.id}`}
            data-quest-clue-label="Окно инвестирования в лот"
            className="w-full max-w-lg rounded-xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl overflow-hidden shadow-2xl"
          >
            <div className="p-5 border-b border-white/[0.08] flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#9A968E]">
                  {CATEGORY_LABELS[activeBetItem.category]} · Общий вес:{' '}
                  <span className="font-mono tabular-nums text-[#D4A853]">
                    {activeBetItem.coins_total}
                  </span>
                </p>
                <h3
                  id="bet-modal-title"
                  className="font-display text-xl font-semibold text-[#F5F3EE] mt-0.5"
                >
                  {activeBetItem.title.name}
                </h3>
                {activeBetItem.title.why_watch && (
                  <p className="mt-2 pl-2.5 border-l-2 border-[#D4A853]/50 text-xs text-[#D4D0C8] leading-relaxed">
                    {activeBetItem.title.why_watch}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={isLuckySpinLocked}
                onClick={closeBetModal}
                aria-label="Закрыть окно ставки"
                className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pendingLuckyResult?.lucky_roll ? (
              <LuckyBetRoulette
                titleName={pendingLuckyResult.catalog_item.title.name}
                roll={pendingLuckyResult.lucky_roll}
                updatedCoinsTotal={pendingLuckyResult.catalog_item.coins_total}
                updatedBalance={pendingLuckyResult.coins_balance}
                onRevealComplete={handleLuckyRevealComplete}
                onSpinSpeedChange={handleLuckySpinSpeedChange}
                onBetAgain={handleLuckyBetAgain}
                onClose={closeBetModal}
              />
            ) : (
              <form onSubmit={handleConfirmBet} className="p-5 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#9A968E]">
                  <span>Ваш доступный баланс</span>
                  <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
                    {availableBalance.toLocaleString('ru-RU')} е-баллов
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="bet-amount-input" className="block text-xs font-medium text-[#9A968E]">
                      Сколько е-баллов вложить
                    </label>
                    {currentBetNumeric > 0 && (
                      <button
                        type="button"
                        onClick={() => setBetAmount('')}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Сбросить
                      </button>
                    )}
                  </div>
                  <input
                    id="bet-amount-input"
                    type="number"
                    min={1}
                    max={Math.max(1, availableBalance)}
                    step={1}
                    required
                    placeholder="0"
                    value={betAmount}
                    onChange={(e) => setBetAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B0E]/45 border border-white/12 font-mono text-base tabular-nums text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853]"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {dynamicBetPresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={availableBalance <= 0 || currentBetNumeric >= availableBalance}
                      onClick={(e) => handleAddBetPreset(preset, e.currentTarget)}
                      className="px-2 py-1 rounded-md border border-white/10 bg-[#1D1D24]/60 text-xs font-mono tabular-nums text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#FCE199] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      +{preset.toLocaleString('ru-RU')}
                    </button>
                  ))}
                  {availableBalance > 0 && (
                    <button
                      type="button"
                      disabled={currentBetNumeric >= availableBalance}
                      onClick={(e) => {
                        setBetAmount(String(availableBalance));
                        triggerMascotPresetPress(e.currentTarget);
                      }}
                      className="px-2 py-1 rounded-md border border-[#D4A853]/30 bg-[#D4A853]/10 text-xs font-medium font-mono tabular-nums text-[#D4A853] hover:bg-[#D4A853]/20 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      Всё ({availableBalance.toLocaleString('ru-RU')})
                    </button>
                  )}
                </div>

                {/* Lucky multiplier mode toggle */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={luckyMode}
                  onClick={(e) => {
                    ugolyokButtonSeqRef.current += 1;
                    setUgolyokButtonEvent({
                      seq: ugolyokButtonSeqRef.current,
                      element: e.currentTarget,
                    });
                    setLuckyMode((prev) => !prev);
                  }}
                  className={`w-full text-left px-3.5 py-3 rounded-lg border transition-colors cursor-pointer ${
                    luckyMode
                      ? 'border-[#D4A853] bg-[#D4A853]/14 text-[#F5F3EE]'
                      : 'border-white/10 bg-[#1A1A21]/50 text-[#D4D0C8] hover:border-white/25 hover:bg-[#1A1A21]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-md border shrink-0 transition-colors ${
                          luckyMode
                            ? 'border-[#D4A853]/60 bg-[#D4A853]/25 text-[#FCE199]'
                            : 'border-white/10 bg-[#0B0B0E]/45 text-[#9A968E]'
                        }`}
                      >
                        <Dices className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F5F3EE] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>Удача</span>
                          <span
                            className={`hidden sm:inline text-[10px] font-mono tabular-nums ${
                              luckyMode ? 'text-[#F5D27B]' : 'text-[#9A968E]'
                            }`}
                          >
                            ×0 · ×0.5 · ×0.75 · ×1 · ×2 · ×3 · ×4
                          </span>
                        </p>
                        <p className="text-[11px] text-[#9A968E] mt-0.5 leading-snug">
                          Случайный множитель ставки через рулетку (чаще ×1, реже ×0.75/×2,
                          совсем редко ×0 и ×4)
                        </p>
                      </div>
                    </div>

                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        luckyMode ? 'bg-[#D4A853]' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-[#0B0B0E] transition-transform ${
                          luckyMode ? 'translate-x-[19px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </span>
                  </div>
                </button>

                <p className="text-[11px] text-[#9A968E]">
                  Ставка списывается сразу и не может быть отменена участником (возврат возможен только
                  через постель).
                </p>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={closeBetModal}
                    className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    onClick={(e) => {
                      ugolyokButtonSeqRef.current += 1;
                      setUgolyokButtonEvent({
                        seq: ugolyokButtonSeqRef.current,
                        element: e.currentTarget,
                      });
                    }}
                    disabled={
                      betMutation.isPending || availableBalance <= 0 || currentBetNumeric <= 0
                    }
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {luckyMode && <Dices className="w-3.5 h-3.5" />}
                    {betMutation.isPending
                      ? 'Выполняем...'
                      : luckyMode
                        ? 'Подтвердить (Удача)'
                        : 'Подтвердить ставку'}
                  </button>
                </div>
              </form>
            )}

            {/* Recent bets on this catalog item (also serves as the bottom panel ledge Snezhok leans on) */}
            <div
              data-mascot-anchor="bet-modal-ledge"
              className="px-5 py-4 border-t border-white/[0.08] bg-[#0B0B0E]/35 max-h-48 overflow-y-auto"
            >
              <p className="text-xs font-medium text-[#9A968E] mb-2">История ставок по тайтлу</p>
              {itemBetsQuery.isLoading ? (
                <p className="text-xs text-[#68655F]">Загрузка...</p>
              ) : (itemBetsQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-[#68655F]">Ставок пока нет — будьте первым.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {(itemBetsQuery.data ?? []).slice(0, 12).map((b) => {
                    const mult = b.luck_multiplier ?? null;
                    const luckyToneClass =
                      mult === 0
                        ? 'border-red-500/35 bg-red-950/50 text-red-300'
                        : mult !== null && mult < 1
                          ? 'border-orange-500/35 bg-orange-950/45 text-orange-300'
                          : mult !== null && mult >= 2
                            ? 'border-[#D4A853]/45 bg-[#D4A853]/15 text-[#FCE199]'
                            : 'border-white/15 bg-white/[0.06] text-[#D4D0C8]';

                    return (
                      <li
                        key={b.id}
                        className="flex items-center justify-between gap-2 text-[#D4D0C8]"
                      >
                        <span className="flex items-center gap-1.5 min-w-0 truncate">
                          <span className="truncate">{b.username}</span>
                          {b.is_lucky && mult !== null && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums shrink-0 ${luckyToneClass}`}
                            >
                              <Dices className="w-2.5 h-2.5" />
                              Удача ×{mult}
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-1.5 font-mono tabular-nums shrink-0">
                          {b.is_lucky && b.staked_amount != null && (
                            <span className="text-[11px] text-[#9A968E]">
                              {b.staked_amount.toLocaleString('ru-RU')} →
                            </span>
                          )}
                          <span
                            className={
                              b.amount === 0
                                ? 'text-red-400 font-semibold'
                                : 'text-[#D4A853] font-semibold'
                            }
                          >
                            {b.amount > 0
                              ? `+${b.amount.toLocaleString('ru-RU')}`
                              : '0'}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Add to Watched Modal (pre-selected title) */}
      {watchedModalItem && (
        <AddToWatchedModal
          title={watchedModalItem.title}
          category={watchedModalItem.category}
          existingEntry={existingWatchedEntryForModal}
          onClose={() => setWatchedModalItem(null)}
        />
      )}

      {/* Interactive Chibi Mascot Snezhok Stage for Home Page (hidden while Snezhok is missing) */}
      {!snezhokMissing && (
        <SnezhokMascotStage
          isBetModalOpen={Boolean(activeBetItem)}
          isOtherModalOpen={Boolean(watchedModalItem || (!activeBetItem && selectedDetailItemId !== null))}
          luckyMode={luckyMode}
          presetClickEvent={mascotPresetEvent}
          regularBetSuccessSeq={mascotRegularSuccessSeq}
          rouletteState={mascotRouletteState}
          rouletteSpeedRef={mascotRouletteSpeedRef}
          layoutVersion={`${columnsData.totalFiltered}:${sortBy}:${searchText}:${JSON.stringify(expandedMobileCategories)}`}
        />
      )}

      {/* Interactive Chibi Mascot Ugolyok v2 Stage for Home Page (cries when Snezhok is missing) */}
      {(ugolyokUnlocked || ugolyokCrying) && (
        <UgolyokMascotStage
          isBetModalOpen={Boolean(activeBetItem)}
          isOtherModalOpen={Boolean(watchedModalItem || (!activeBetItem && selectedDetailItemId !== null))}
          luckyMode={luckyMode}
          buttonClickEvent={ugolyokButtonEvent}
          regularBetSuccessSeq={mascotRegularSuccessSeq}
          rouletteActive={mascotRouletteState.active}
          layoutVersion={`${columnsData.totalFiltered}:${sortBy}:${searchText}:${JSON.stringify(expandedMobileCategories)}`}
          cryingMode={ugolyokCrying}
          questProgress={{ collected: collectedCount, required: requiredClues }}
        />
      )}
      </div>
    </>
  );
}
