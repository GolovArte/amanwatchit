import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ChevronDown,
  Coins,
  Film,
  Flame,
  Gamepad2,
  Play,
  Plus,
  Timer,
  Trash2,
  Trophy,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useSiteTheme } from '../../hooks/useSiteTheme';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import { useToast } from '../../components/Layout';
import { AuctionTypeSwitcher } from '../../components/AuctionTypeSwitcher';
import {
  DEFAULT_SPIN_DURATION_SEC,
  MAX_SPIN_DURATION_SEC,
  MIN_SPIN_DURATION_SEC,
  WheelCanvas,
  clampSpinDurationSec,
  readSavedSpinDurationSec,
  saveSpinDurationSec,
  type WheelSectorInput,
} from '../../components/WheelCanvas';
import { AuctionWheelModal } from '../../components/AuctionWheelModal';
import { EliminationHistoryList } from '../../components/EliminationHistoryList';
import { SnezhokConcertShow } from '../../components/SnezhokConcertShow';
import { AuctionBlackHoleTransition } from '../../components/AuctionBlackHoleTransition';
import { AuctionClapperboardTransition } from '../../components/AuctionClapperboardTransition';
import { AuctionSnezhokDragTransition } from '../../components/AuctionSnezhokDragTransition';
import {
  AuctionShatterTransition,
  type ShatterOrigin,
} from '../../components/AuctionShatterTransition';
import { unlockWheelAudio } from '../../utils/wheelAudio';
import {
  AUCTION_STATUS_LABELS,
  CATEGORY_LABELS,
  buildAuctionCategoriesFromFlags,
  formatAuctionCategoriesLabel,
  getAuctionContentFlags,
  getAuctionModeDefinition,
  hasActivePremiumPrivileges,
  isCategoryAllowedInAuction,
  isFinalSpinResult,
  type AuctionLaunchEffectVariant,
  type AuctionType,
  type SpinStepResultDTO,
  type TitleCategory,
} from '../../types';

export function AuctionSection({ embedded = false }: { embedded?: boolean }) {
  const { user, updateBalanceLocal, refreshUser } = useAuth();
  const { auctionLaunchEffect } = useSiteTheme();
  const { snezhokMissing } = useNyQuest();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const canManageAuction = hasActivePremiumPrivileges(user);
  const isInactivePremium = user?.role === 'premium' && !user.premium_active;
  const availableBalance = user?.coins_balance ?? 0;

  const [nameDraft, setNameDraft] = useState('');
  const [coinDrafts, setCoinDrafts] = useState<Record<number, string>>({});
  const [activeSpinResult, setActiveSpinResult] = useState<SpinStepResultDTO | null>(null);
  const [isWheelAnimating, setIsWheelAnimating] = useState(false);
  const [isWheelModalOpen, setIsWheelModalOpen] = useState(false);
  const [shatterOrigin, setShatterOrigin] = useState<ShatterOrigin | null>(null);
  const [isBlackHoleActive, setIsBlackHoleActive] = useState(false);
  const [isClapperboardActive, setIsClapperboardActive] = useState(false);
  const [isSnezhokDragActive, setIsSnezhokDragActive] = useState(false);
  const wheelModalDragStageRef = useRef<HTMLDivElement | null>(null);
  const [modalRevealVariant, setModalRevealVariant] =
    useState<AuctionLaunchEffectVariant>('black_hole');
  const [modalAuctionSnapshot, setModalAuctionSnapshot] = useState<{
    id: number;
    name: string;
    auctionType: AuctionType;
    totalLotsCount: number;
    nextRoundNumber: number;
    sectors: WheelSectorInput[];
  } | null>(null);
  const [showCompletedAuctions, setShowCompletedAuctions] = useState(false);
  const [showSpinHistory, setShowSpinHistory] = useState(false);
  const [expandedSpinHistoryIds, setExpandedSpinHistoryIds] = useState<Record<number, boolean>>({});
  const [spinDurationDraft, setSpinDurationDraft] = useState<string>(() =>
    String(readSavedSpinDurationSec())
  );

  const effectiveSpinDurationSec = clampSpinDurationSec(
    spinDurationDraft.trim() === '' ? DEFAULT_SPIN_DURATION_SEC : Number(spinDurationDraft)
  );

  const currentQuery = useQuery({
    queryKey: ['current-auction'],
    queryFn: api.getCurrentAuction,
  });

  const catalogQuery = useQuery({
    queryKey: ['catalog', 'all'],
    queryFn: () => api.listCatalog('all'),
    enabled: canManageAuction,
  });

  const auctionsQuery = useQuery({
    queryKey: ['auctions'],
    queryFn: api.listAuctions,
    enabled: showCompletedAuctions,
  });

  const spinsQuery = useQuery({
    queryKey: ['spins'],
    queryFn: api.listSpins,
    enabled: showSpinHistory,
  });

  const template = currentQuery.data ?? null;

  useEffect(() => {
    if (template) {
      setNameDraft(template.name);
    }
  }, [template?.id, template?.name]);

  const invalidateTemplateQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['current-auction'] });
    queryClient.invalidateQueries({ queryKey: ['auctions'] });
    queryClient.invalidateQueries({ queryKey: ['spins'] });
    queryClient.invalidateQueries({ queryKey: ['winners'] });
    queryClient.invalidateQueries({ queryKey: ['catalog'] });
    queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
  };

  const updateNameMutation = useMutation({
    mutationFn: ({ auctionId, name }: { auctionId: number; name: string }) =>
      api.updateAuction(auctionId, { name }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['current-auction'], updated);
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось обновить название.', 'error');
      if (template) setNameDraft(template.name);
    },
  });

  const updateCategoriesMutation = useMutation({
    mutationFn: ({
      auctionId,
      categories,
    }: {
      auctionId: number;
      categories: TitleCategory[];
    }) => api.updateAuction(auctionId, { categories }),
    onSuccess: (updated) => {
      const prevCount = template?.lots?.length ?? 0;
      const nextCount = updated.lots?.length ?? 0;
      queryClient.setQueryData(['current-auction'], updated);
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      if (nextCount < prevCount) {
        notify(
          `Допуск категорий обновлён. Неподходящих лотов убрано из шаблона: ${prevCount - nextCount}.`,
          'info'
        );
      }
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось обновить типы контента аукциона.',
        'error'
      );
    },
  });

  const updateAuctionTypeMutation = useMutation({
    mutationFn: ({
      auctionId,
      auctionType,
    }: {
      auctionId: number;
      auctionType: AuctionType;
    }) => api.updateAuction(auctionId, { auction_type: auctionType }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['current-auction'], updated);
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      notify(`Тип аукциона: «${getAuctionModeDefinition(updated.auction_type).label}».`, 'info');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось переключить тип аукциона.',
        'error'
      );
    },
  });

  const addLotMutation = useMutation({
    mutationFn: ({
      auctionId,
      catalogItemId,
      bonusWeight,
    }: {
      auctionId: number;
      catalogItemId: number;
      bonusWeight: number;
    }) => api.addAuctionLot(auctionId, catalogItemId, bonusWeight),
    onSuccess: (updated) => {
      queryClient.setQueryData(['current-auction'], updated);
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить лот.', 'error');
    },
  });

  const removeLotMutation = useMutation({
    mutationFn: ({ auctionId, lotId }: { auctionId: number; lotId: number }) =>
      api.removeAuctionLot(auctionId, lotId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['current-auction'], updated);
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить лот.', 'error');
    },
  });

  const addMandatoryMutation = useMutation({
    mutationFn: (auctionId: number) => api.addMandatoryLots(auctionId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['current-auction'], updated);
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      notify('Все обязательные лоты с инвестициями добавлены.', 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить лоты.', 'error');
    },
  });

  const addLotCoinsMutation = useMutation({
    mutationFn: ({
      auctionId,
      lotId,
      amount,
    }: {
      auctionId: number;
      lotId: number;
      amount: number;
    }) => api.addCoinsToAuctionLot(auctionId, lotId, amount),
    onSuccess: (res, variables) => {
      updateBalanceLocal(res.coins_balance);
      queryClient.setQueryData(['current-auction'], res.auction);
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void refreshUser();
      setCoinDrafts((prev) => ({ ...prev, [variables.lotId]: '' }));
      notify(`Добавлено ${variables.amount} е-баллов в лот.`, 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить е-баллы.', 'error');
    },
  });

  const launchMutation = useMutation({
    mutationFn: (auctionId: number) => api.launchAndSpinAuction(auctionId),
    onSuccess: (spinResult) => {
      setActiveSpinResult(spinResult);
      setIsWheelModalOpen(true);
      queryClient.invalidateQueries({ queryKey: ['winners'] });
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось запустить аукцион.', 'error');
    },
  });

  useEffect(() => {
    if (
      isWheelModalOpen &&
      !isWheelAnimating &&
      !launchMutation.isPending &&
      activeSpinResult &&
      !isFinalSpinResult(activeSpinResult)
    ) {
      queryClient.invalidateQueries({ queryKey: ['current-auction'] });
      queryClient.invalidateQueries({ queryKey: ['spins'] });
    }
  }, [isWheelModalOpen, isWheelAnimating, launchMutation.isPending, activeSpinResult, queryClient]);

  const handleWinnerModalClose = () => {
    setShatterOrigin(null);
    setIsBlackHoleActive(false);
    setIsClapperboardActive(false);
    setIsSnezhokDragActive(false);
    setIsWheelModalOpen(false);
    setActiveSpinResult(null);
    setModalAuctionSnapshot(null);
    setCoinDrafts({});
    invalidateTemplateQueries();
  };

  const lots = template?.lots ?? [];
  const auctionMode = getAuctionModeDefinition(template?.auction_type);
  const isEliminationMode = auctionMode.id === 'elimination';

  const survivingLots = useMemo(
    () => lots.filter((l) => l.elimination_order == null),
    [lots]
  );
  const eliminatedLots = useMemo(
    () =>
      lots
        .filter((l) => l.elimination_order != null)
        .sort((a, b) => (a.elimination_order ?? 0) - (b.elimination_order ?? 0)),
    [lots]
  );
  const orderedLots = useMemo(
    () => [...survivingLots, ...eliminatedLots],
    [survivingLots, eliminatedLots]
  );
  const completedRoundsCount = template?.rounds?.length ?? eliminatedLots.length;
  const nextRoundNumber = completedRoundsCount + 1;

  const contentFlags = useMemo(
    () => getAuctionContentFlags(template?.categories ?? []),
    [template?.categories]
  );
  const includedCatalogIds = useMemo(
    () => new Set(lots.map((l) => l.catalog_item_id)),
    [lots]
  );

  const availableCatalogItems = useMemo(
    () =>
      (catalogQuery.data ?? []).filter(
        (item) =>
          item.status === 'active' &&
          !item.has_won &&
          !includedCatalogIds.has(item.id) &&
          isCategoryAllowedInAuction(item.category, template?.categories ?? [])
      ),
    [catalogQuery.data, includedCatalogIds, template?.categories]
  );

  const missingMandatoryCount = template?.mandatory_missing_catalog_item_ids?.length ?? 0;

  // Live wheel sectors from surviving lots using the active auction mode weights
  const templateWheelSectors = useMemo(
    () =>
      survivingLots.map((lot) => ({
        lot_id: lot.id,
        title_name: lot.title.name,
        effective_weight: lot.wheel_weight ?? lot.effective_weight,
        lot_effective_weight: lot.effective_weight,
        probability: lot.wheel_probability ?? lot.probability,
        win_probability: lot.probability,
      })),
    [survivingLots]
  );

  // Completed & other auctions (exclude currently open template so it is not duplicated)
  const completedAuctions = useMemo(
    () =>
      (auctionsQuery.data ?? []).filter(
        (a) => a.status === 'completed' || (template && a.id !== template.id)
      ),
    [auctionsQuery.data, template]
  );

  const spins = spinsQuery.data ?? [];

  const handleNameBlur = () => {
    if (!template || !canManageAuction || template.status !== 'draft') return;
    const trimmed = nameDraft.trim();
    if (trimmed.length >= 2 && trimmed !== template.name) {
      updateNameMutation.mutate({ auctionId: template.id, name: trimmed });
    } else if (trimmed.length < 2) {
      setNameDraft(template.name);
    }
  };

  const handleToggleContentType = (kind: 'video' | 'games' | 'reading', checked: boolean) => {
    if (!template || !canManageAuction || template.status !== 'draft' || activeSpinResult) return;
    const nextVideo = kind === 'video' ? checked : contentFlags.video;
    const nextGames = kind === 'games' ? checked : contentFlags.games;
    const nextReading = kind === 'reading' ? checked : contentFlags.reading;
    if (!nextVideo && !nextGames && !nextReading) {
      notify(
        'В аукционе должен быть выбран хотя бы один тип контента: «Видео», «Игры» или «Манга и комиксы».',
        'error'
      );
      return;
    }
    const nextCategories = buildAuctionCategoriesFromFlags(nextVideo, nextGames, nextReading);
    updateCategoriesMutation.mutate({ auctionId: template.id, categories: nextCategories });
  };

  const handleSelectNewLot = (catalogItemIdStr: string) => {
    if (!template || !catalogItemIdStr) return;
    const itemId = Number(catalogItemIdStr);
    if (!Number.isInteger(itemId) || itemId <= 0) return;
    addLotMutation.mutate({ auctionId: template.id, catalogItemId: itemId, bonusWeight: 0 });
  };

  const handleAddLotCoins = (lotId: number) => {
    if (!template) return;
    const raw = coinDrafts[lotId] ?? '';
    const parsed = Math.floor(Number(raw));
    if (!Number.isInteger(parsed) || parsed <= 0) {
      notify('Введите положительное количество е-баллов.', 'error');
      return;
    }
    if (parsed > availableBalance) {
      notify(`На вашем счету только ${availableBalance} е-баллов.`, 'error');
      return;
    }
    addLotCoinsMutation.mutate({
      auctionId: template.id,
      lotId,
      amount: parsed,
    });
  };

  const canLaunchTemplate =
    canManageAuction &&
    Boolean(template) &&
    survivingLots.length > 0 &&
    (template?.total_effective_weight ?? 0) > 0 &&
    (template?.status === 'draft' ? missingMandatoryCount === 0 : true) &&
    !launchMutation.isPending &&
    !isWheelAnimating &&
    !isWheelModalOpen &&
    !shatterOrigin &&
    !isBlackHoleActive &&
    !isClapperboardActive &&
    !isSnezhokDragActive &&
    !activeSpinResult;

  return (
    <div
      id="auctions"
      data-auction-overlay-open={
        isWheelModalOpen ||
        isBlackHoleActive ||
        isClapperboardActive ||
        isSnezhokDragActive ||
        Boolean(shatterOrigin)
          ? 'true'
          : undefined
      }
      className="space-y-10"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          {embedded ? (
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
              Аукцион и Колесо
            </h2>
          ) : (
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
              Аукцион и Колесо
            </h1>
          )}
          <p className="mt-1.5 text-sm text-[#9A968E] max-w-2xl">
            Крути колесо и испытай удачу. Крутить колесики может только АМАН.
          </p>
        </div>
      </div>

      {/* Always-Active New Auction Template + Launch Button + Live Wheel */}
      <section className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5 sm:p-7">
        {currentQuery.isLoading ? (
          <div className="h-72 rounded-lg bg-[#1D1D24]/60 animate-pulse" />
        ) : currentQuery.isError || !template ? (
          <div className="p-5 rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 text-sm text-[#FCA5A5]">
            Не удалось загрузить активный шаблон аукциона.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Dynamic Lot Fields + Launch Control */}
            <div className="lg:col-span-7 min-w-0 space-y-5">
              {/* Template Title & Weight Summary */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-medium text-[#D4A853] mb-1">
                    Активный шаблон аукциона
                  </p>
                  {canManageAuction && template.status === 'draft' && !activeSpinResult ? (
                    <input
                      type="text"
                      aria-label="Название нового аукциона"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onBlur={handleNameBlur}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-full bg-transparent font-display text-2xl font-semibold text-[#F5F3EE] border-b border-transparent hover:border-white/15 focus:border-[#D4A853] focus:outline-none pb-0.5 transition-colors"
                    />
                  ) : (
                    <h3 className="font-display text-2xl font-semibold text-[#F5F3EE] truncate">
                      {template.name}
                    </h3>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[#9A968E] shrink-0">
                  <span>
                    {template.status === 'active' && isEliminationMode ? 'Осталось: ' : 'Лотов: '}
                    <strong className="font-mono tabular-nums text-[#F5F3EE]">
                      {template.status === 'active' && isEliminationMode
                        ? `${survivingLots.length}/${lots.length}`
                        : lots.length}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Вес:{' '}
                    <strong className="font-mono tabular-nums text-[#D4A853]">
                      {template.total_effective_weight}
                    </strong>
                  </span>
                  {user && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#D4A853]">
                        <Coins className="w-3.5 h-3.5" />
                        <strong className="font-mono tabular-nums">
                          {availableBalance.toLocaleString('ru-RU')}
                        </strong>
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Active elimination round progress banner */}
              {template.status === 'active' && isEliminationMode && (
                <div className="px-3.5 py-2.5 rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-[#FCA5A5]">
                    <Flame className="w-4 h-4 text-[#F87171] shrink-0" />
                    <span>
                      Идёт выбывание ·{' '}
                      <strong className="text-[#F5F3EE]">
                        {survivingLots.length === 2
                          ? 'Финальный раунд'
                          : `Раунд #${nextRoundNumber}`}
                      </strong>
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[#D4A853]">
                    На колесе: {survivingLots.length} · Выбыло: {eliminatedLots.length}
                  </span>
                </div>
              )}

              {/* Auction Wheel Type Switcher */}
              <AuctionTypeSwitcher
                value={template.auction_type}
                onChange={(nextType) =>
                  updateAuctionTypeMutation.mutate({
                    auctionId: template.id,
                    auctionType: nextType,
                  })
                }
                disabled={
                  !canManageAuction ||
                  template.status !== 'draft' ||
                  Boolean(activeSpinResult) ||
                  updateAuctionTypeMutation.isPending
                }
                lockedReason={
                  template.status !== 'draft'
                    ? 'Аукцион запущен'
                    : !canManageAuction
                    ? 'Выбирает Аман'
                    : undefined
                }
              />

              {/* Content Type Checkboxes: Video, Games, Manga & Comics (editable by Premium & Admin) */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-white/12 bg-[#0B0B0E]/30 backdrop-blur-sm">
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-[#F5F3EE]">
                    Допуск к аукциону
                  </span>
                  <p className="text-[11px] text-[#9A968E]">
                    {contentFlags.video && contentFlags.games && contentFlags.reading
                      ? 'Участвуют все лоты: видео, игры, манга и комиксы'
                      : `Допущено: ${formatAuctionCategoriesLabel(template.categories)}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    title={
                      canManageAuction
                        ? 'Разрешить участие фильмов, сериалов, мультфильмов и аниме'
                        : 'Изменять допуск категорий могут премиум-пользователи и администратор'
                    }
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors select-none ${
                      contentFlags.video
                        ? 'border-[#D4A853]/55 bg-[#D4A853]/12 text-[#F5F3EE]'
                        : 'border-white/10 bg-[#141419] text-[#9A968E]'
                    } ${
                      canManageAuction && template.status === 'draft' && !activeSpinResult
                        ? 'cursor-pointer hover:border-[#D4A853]/80'
                        : 'opacity-75 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      aria-label="Разрешить видео в аукционе"
                      checked={contentFlags.video}
                      disabled={
                        !canManageAuction ||
                        template.status !== 'draft' ||
                        Boolean(activeSpinResult) ||
                        updateCategoriesMutation.isPending
                      }
                      onChange={(e) => handleToggleContentType('video', e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-white/25 bg-[#0B0B0E] accent-[#D4A853] cursor-pointer disabled:cursor-not-allowed"
                    />
                    <Film className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                    <span>Видео</span>
                  </label>

                  <label
                    title={
                      canManageAuction
                        ? 'Разрешить участие лотов из категории «Игры»'
                        : 'Изменять допуск категорий могут премиум-пользователи и администратор'
                    }
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors select-none ${
                      contentFlags.games
                        ? 'border-[#D4A853]/55 bg-[#D4A853]/12 text-[#F5F3EE]'
                        : 'border-white/10 bg-[#141419] text-[#9A968E]'
                    } ${
                      canManageAuction && template.status === 'draft' && !activeSpinResult
                        ? 'cursor-pointer hover:border-[#D4A853]/80'
                        : 'opacity-75 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      aria-label="Разрешить игры в аукционе"
                      checked={contentFlags.games}
                      disabled={
                        !canManageAuction ||
                        template.status !== 'draft' ||
                        Boolean(activeSpinResult) ||
                        updateCategoriesMutation.isPending
                      }
                      onChange={(e) => handleToggleContentType('games', e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-white/25 bg-[#0B0B0E] accent-[#D4A853] cursor-pointer disabled:cursor-not-allowed"
                    />
                    <Gamepad2 className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                    <span>Игры</span>
                  </label>

                  <label
                    title={
                      canManageAuction
                        ? 'Разрешить участие лотов из категорий «Манга» и «Комиксы»'
                        : 'Изменять допуск категорий могут премиум-пользователи и администратор'
                    }
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors select-none ${
                      contentFlags.reading
                        ? 'border-[#D4A853]/55 bg-[#D4A853]/12 text-[#F5F3EE]'
                        : 'border-white/10 bg-[#141419] text-[#9A968E]'
                    } ${
                      canManageAuction && template.status === 'draft' && !activeSpinResult
                        ? 'cursor-pointer hover:border-[#D4A853]/80'
                        : 'opacity-75 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      aria-label="Разрешить мангу и комиксы в аукционе"
                      checked={contentFlags.reading}
                      disabled={
                        !canManageAuction ||
                        template.status !== 'draft' ||
                        Boolean(activeSpinResult) ||
                        updateCategoriesMutation.isPending
                      }
                      onChange={(e) => handleToggleContentType('reading', e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-white/25 bg-[#0B0B0E] accent-[#D4A853] cursor-pointer disabled:cursor-not-allowed"
                    />
                    <BookOpen className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                    <span className="whitespace-nowrap">Манга и комиксы</span>
                  </label>
                </div>
              </div>

              {/* Mandatory invested-lots notice if applicable */}
              {missingMandatoryCount > 0 && !activeSpinResult && (
                <div className="p-3.5 rounded-lg border border-[#EAB308]/35 bg-[#EAB308]/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-[#FDE68A]">
                    <AlertTriangle className="w-4 h-4 text-[#EAB308] shrink-0 mt-0.5" />
                    <span>
                      Для запуска нужно включить все лоты с инвестированными е-баллами{' '}
                      {!(contentFlags.video && contentFlags.games && contentFlags.reading)
                        ? `(${formatAuctionCategoriesLabel(template.categories).toLowerCase()})`
                        : ''}{' '}
                      — не хватает{' '}
                      <strong className="font-mono tabular-nums">{missingMandatoryCount}</strong>.
                      Лоты без е-баллов добавляются по желанию (базовый вес 10).
                    </span>
                  </div>
                  {canManageAuction && (
                    <button
                      type="button"
                      disabled={addMandatoryMutation.isPending}
                      onClick={() => addMandatoryMutation.mutate(template.id)}
                      className="px-3 py-1.5 rounded-md bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Добавить обязательные
                    </button>
                  )}
                </div>
              )}

              {/* Dynamic List of Lot Fields */}
              <div className="space-y-2">
                {orderedLots.map((lot, idx) => {
                  const isEliminated = lot.elimination_order != null;
                  const displayShare = (lot.wheel_probability ?? lot.probability) * 100;
                  const coinInputStr = coinDrafts[lot.id] ?? '';
                  const coinInputNum = Math.floor(Number(coinInputStr));
                  const exceedsBalance =
                    coinInputStr.trim() !== '' &&
                    Number.isFinite(coinInputNum) &&
                    coinInputNum > availableBalance;
                  const canSubmitCoins =
                    !addLotCoinsMutation.isPending &&
                    availableBalance > 0 &&
                    Number.isInteger(coinInputNum) &&
                    coinInputNum >= 1 &&
                    coinInputNum <= availableBalance;
                  const isUsingBaseWeight = lot.coins_total === 0 && lot.admin_bonus_weight === 0;
                  const showCoinInput = Boolean(
                    user && template.status === 'draft' && !activeSpinResult && !isEliminated
                  );
                  const showRemoveButton = Boolean(
                    canManageAuction && template.status === 'draft' && !activeSpinResult
                  );
                  const hasMobileActions = showCoinInput || showRemoveButton;

                  return (
                    <div
                      key={lot.id}
                      className={`px-3.5 py-3 sm:py-2.5 rounded-lg border backdrop-blur-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 ${
                        isEliminated
                          ? 'bg-[#0B0B0E]/25 border-[#EF4444]/20 opacity-60'
                          : 'bg-[#0B0B0E]/35 border-white/10'
                      }`}
                    >
                      <div className="flex items-start sm:items-center justify-between gap-3 min-w-0 flex-1 w-full sm:w-auto">
                        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                          <span className="font-mono text-xs tabular-nums text-[#68655F] w-6 shrink-0 pt-0.5 sm:pt-0">
                            {isEliminated ? `×${lot.elimination_order}` : `#${idx + 1}`}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm font-medium break-words sm:truncate ${
                                isEliminated
                                  ? 'text-[#9A968E] line-through decoration-[#EF4444]/70'
                                  : 'text-[#F5F3EE]'
                              }`}
                            >
                              {lot.title.name}
                            </p>
                            <p className="mt-0.5 sm:mt-0 text-[11px] text-[#9A968E] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>{CATEGORY_LABELS[lot.category]}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {isUsingBaseWeight
                                  ? `0 Е (баз. вес ${lot.effective_weight})`
                                  : `${lot.coins_total} Е`}
                              </span>
                              {lot.admin_bonus_weight > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums text-[#D4A853]">
                                    +{lot.admin_bonus_weight} бонус
                                  </span>
                                </>
                              )}
                              {lot.is_mandatory_min && !isEliminated && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Обязательный</span>
                                </>
                              )}
                              {isEliminated && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#F87171]">
                                    Выбыл в раунде #{lot.elimination_order}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        {isEliminated ? (
                          <span className="sm:hidden font-mono text-[11px] font-semibold text-[#F87171] shrink-0 pt-0.5">
                            Выбыл
                          </span>
                        ) : (
                          <span
                            title={auctionMode.sectorShareLabel}
                            className={`sm:hidden font-mono text-xs font-semibold tabular-nums shrink-0 pt-0.5 ${
                              isEliminationMode ? 'text-[#FCA5A5]' : 'text-[#D4A853]'
                            }`}
                          >
                            {displayShare.toFixed(1)}%
                          </span>
                        )}
                      </div>

                      <div
                        className={`${
                          hasMobileActions ? 'flex' : 'hidden sm:flex'
                        } items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0 pt-1.5 sm:pt-0 border-t border-white/[0.05] sm:border-t-0`}
                      >
                        {showRemoveButton && (
                            <button
                              type="button"
                              disabled={removeLotMutation.isPending}
                              onClick={() =>
                                removeLotMutation.mutate({ auctionId: template.id, lotId: lot.id })
                              }
                              aria-label={`Убрать лот ${lot.title.name}`}
                              className="order-1 sm:order-3 p-1.5 -ml-1.5 sm:ml-0 rounded text-[#9A968E] hover:text-[#EF4444] transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}

                          {isEliminated ? (
                            <span className="hidden sm:inline sm:order-2 font-mono text-[11px] font-semibold text-[#F87171] text-right whitespace-nowrap">
                              Выбыл #{lot.elimination_order}
                            </span>
                          ) : (
                            <div
                              title={
                                isEliminationMode
                                  ? `Шанс выбыть в этом раунде: ${displayShare.toFixed(1)}% · Итоговый шанс победы: ${(lot.probability * 100).toFixed(1)}%`
                                  : auctionMode.sectorShareLabel
                              }
                              className="hidden sm:flex sm:order-2 flex-col items-end w-20 shrink-0"
                            >
                              <span
                                className={`font-mono text-xs font-semibold tabular-nums ${
                                  isEliminationMode ? 'text-[#FCA5A5]' : 'text-[#D4A853]'
                                }`}
                              >
                                {displayShare.toFixed(1)}%
                              </span>
                              <span className="text-[10px] font-mono tabular-nums text-[#68655F] leading-none">
                                {isEliminationMode
                                  ? `поб. ${(lot.probability * 100).toFixed(1)}%`
                                  : 'победа'}
                              </span>
                            </div>
                          )}

                          {user && template.status === 'draft' && !activeSpinResult && (
                            <div className="order-2 sm:order-1 ml-auto sm:ml-0 flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={Math.max(1, availableBalance)}
                                disabled={availableBalance <= 0 || addLotCoinsMutation.isPending}
                                placeholder={availableBalance > 0 ? 'Е-баллы' : '0 Е'}
                                aria-label={`Добавить е-баллы в лот ${lot.title.name}`}
                                title={
                                  availableBalance > 0
                                    ? `Добавить е-баллы со своего баланса (доступно: ${availableBalance})`
                                    : 'На счету нет е-баллов'
                                }
                                value={coinInputStr}
                                onChange={(e) =>
                                  setCoinDrafts((prev) => ({
                                    ...prev,
                                    [lot.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && canSubmitCoins) {
                                    e.preventDefault();
                                    handleAddLotCoins(lot.id);
                                  }
                                }}
                                className={`w-24 sm:w-20 px-2 py-1 rounded bg-[#141419] border font-mono text-xs tabular-nums text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none disabled:opacity-45 ${
                                  exceedsBalance
                                    ? 'border-[#EF4444]/70 focus:border-[#EF4444]'
                                    : 'border-white/12 focus:border-[#D4A853]'
                                }`}
                              />
                              <button
                                type="button"
                                disabled={!canSubmitCoins}
                                onClick={() => handleAddLotCoins(lot.id)}
                                title={
                                  exceedsBalance
                                    ? `Недостаточно е-баллов (на счету: ${availableBalance})`
                                    : 'Вложить е-баллы со своего счёта'
                                }
                                className="px-2.5 sm:px-2 py-1 rounded bg-[#D4A853]/15 border border-[#D4A853]/40 text-[#D4A853] text-xs font-semibold hover:bg-[#D4A853] hover:text-[#0B0B0E] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          )}
                      </div>
                    </div>
                  );
                })}

                {/* Dynamic empty slot field for adding the next lot (Premium & Admin) */}
                {canManageAuction && template.status === 'draft' && !activeSpinResult && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-dashed border-white/15 bg-[#0B0B0E]/25 backdrop-blur-sm flex items-center gap-3">
                    <span className="font-mono text-xs tabular-nums text-[#68655F] w-6 shrink-0">
                      #{lots.length + 1}
                    </span>
                    <Plus className="w-4 h-4 text-[#D4A853] shrink-0" />
                    <select
                      aria-label="Добавить лот в шаблон аукциона"
                      value=""
                      disabled={addLotMutation.isPending || availableCatalogItems.length === 0}
                      onChange={(e) => handleSelectNewLot(e.target.value)}
                      className="flex-1 min-w-0 bg-[#141419]/60 border border-white/12 rounded-md px-3 py-1.5 text-xs text-[#F5F3EE] focus:border-[#D4A853] disabled:opacity-50"
                    >
                      <option value="">
                        {availableCatalogItems.length === 0
                          ? 'Нет доступных лотов в выбранных типах контента'
                          : 'Выберите из каталога'}
                      </option>
                      {availableCatalogItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title.name} — {CATEGORY_LABELS[item.category]} ({item.coins_total}{' '}
                          Е)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {!canManageAuction && lots.length === 0 && (
                  <div className="py-8 px-4 rounded-lg border border-dashed border-white/[0.08] text-center text-xs text-[#9A968E]">
                    {isInactivePremium
                      ? 'Ваш статус «Премиум» сейчас неактивен — добавление лотов и запуск колеса временно отключены администратором.'
                      : 'Лоты в следующий аукцион ещё не добавлены. Добавлять тайтлы в аукцион и запускать колесо может Аман.'}
                  </div>
                )}
              </div>

              {/* Action Bar right next to lot fields */}
              <div
                data-mascot-anchor="auction-action-bar"
                className="pt-2 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 sm:gap-4 min-w-0"
              >
                <p className="text-xs text-[#9A968E] min-w-0">
                  {canManageAuction
                    ? 'Все изменения лотов сохраняются автоматически, грязнульки.'
                    : isInactivePremium
                    ? 'Вы можете вкладывать свои е-баллы в лоты выше. Привилегии управления аукционом для вашего статуса «Премиум» сейчас отключены администратором.'
                    : 'Вы можете вкладывать свои е-баллы в лоты выше. Добавлять лоты и запускать аукцион может Аман.'}
                </p>

                {canManageAuction && (
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto min-w-0">
                    <label
                      title={`Длительность прокрутки колеса (${MIN_SPIN_DURATION_SEC}–${MAX_SPIN_DURATION_SEC} сек)`}
                      className="inline-flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto max-w-full px-3 py-1.5 rounded-lg border border-white/12 bg-[#0B0B0E]/35 backdrop-blur-sm text-xs text-[#9A968E]"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Timer className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                        <span>Длительность</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_SPIN_DURATION_SEC}
                          max={MAX_SPIN_DURATION_SEC}
                          step={1}
                          aria-label="Длительность прокрутки колеса в секундах"
                          disabled={isWheelAnimating || launchMutation.isPending}
                          value={spinDurationDraft}
                          onChange={(e) => {
                            const next = e.target.value;
                            setSpinDurationDraft(next);
                            const parsed = Number(next);
                            if (
                              next.trim() !== '' &&
                              Number.isFinite(parsed) &&
                              parsed >= MIN_SPIN_DURATION_SEC
                            ) {
                              saveSpinDurationSec(parsed);
                            }
                          }}
                          onBlur={() => {
                            const clamped = clampSpinDurationSec(
                              spinDurationDraft.trim() === ''
                                ? DEFAULT_SPIN_DURATION_SEC
                                : Number(spinDurationDraft)
                            );
                            setSpinDurationDraft(String(clamped));
                            saveSpinDurationSec(clamped);
                          }}
                          className="w-14 px-1.5 py-0.5 rounded bg-[#141419] border border-white/12 font-mono text-xs tabular-nums text-center text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none disabled:opacity-50"
                        />
                        <span className="text-[11px] text-[#9A968E]">сек</span>
                      </span>
                    </label>

                    <button
                      type="button"
                      data-mascot-anchor="auction-launch-btn"
                      disabled={!canLaunchTemplate}
                      onClick={(event) => {
                        if (!template) return;
                        unlockWheelAudio();
                        setSpinDurationDraft(String(effectiveSpinDurationSec));
                        saveSpinDurationSec(effectiveSpinDurationSec);
                        setModalAuctionSnapshot({
                          id: template.id,
                          name: template.name,
                          auctionType: template.auction_type,
                          totalLotsCount: lots.length,
                          nextRoundNumber,
                          sectors: templateWheelSectors,
                        });
                        const concreteEffects: readonly AuctionLaunchEffectVariant[] = snezhokMissing
                          ? ['black_hole', 'clapperboard', 'shatter']
                          : ['black_hole', 'clapperboard', 'shatter', 'snezhok_drag'];
                        const rawResolvedEffect: AuctionLaunchEffectVariant =
                          auctionLaunchEffect === 'random'
                            ? concreteEffects[Math.floor(Math.random() * concreteEffects.length)]
                            : auctionLaunchEffect;
                        const resolvedEffect: AuctionLaunchEffectVariant =
                          snezhokMissing && rawResolvedEffect === 'snezhok_drag'
                            ? 'black_hole'
                            : rawResolvedEffect;
                        setModalRevealVariant(resolvedEffect);
                        if (resolvedEffect === 'black_hole') {
                          setIsBlackHoleActive(true);
                        } else if (resolvedEffect === 'clapperboard') {
                          setIsClapperboardActive(true);
                        } else if (resolvedEffect === 'snezhok_drag') {
                          setIsWheelModalOpen(true);
                          setIsSnezhokDragActive(true);
                        } else {
                          const rect = event.currentTarget.getBoundingClientRect();
                          const hasPointerCoords = event.clientX > 0 || event.clientY > 0;
                          setShatterOrigin({
                            x: hasPointerCoords ? event.clientX : rect.left + rect.width / 2,
                            y: hasPointerCoords ? event.clientY : rect.top + rect.height / 2,
                          });
                        }
                      }}
                      className="w-full sm:w-auto max-w-full inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" />
                      <span>
                        {launchMutation.isPending
                          ? 'Запускаем...'
                          : isWheelAnimating
                          ? 'Колесо вращается...'
                          : template.status === 'active' && isEliminationMode
                          ? survivingLots.length === 2
                            ? 'Финальная прокрутка'
                            : `Крутить раунд #${nextRoundNumber}`
                          : auctionMode.launchButtonLabel}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Live Wheel synced with template (spins inside expanded modal on launch) */}
            <div className="lg:col-span-5 min-w-0 flex flex-col items-center justify-center rounded-xl bg-[#0B0B0E]/25 backdrop-blur-sm border border-white/12 p-4 sm:p-5">
              <div className="mb-2 flex items-center gap-2 text-[11px] text-[#9A968E]">
                <span className="font-medium text-[#D4A853]">{auctionMode.label}</span>
                <span aria-hidden="true">·</span>
                <span>{auctionMode.sectorShareLabel}</span>
              </div>
              <WheelCanvas
                sectors={templateWheelSectors}
                spinResult={null}
                canSpin={false}
                hideControls
                autoSpinResult={isWheelModalOpen ? null : activeSpinResult}
                spinDurationSec={effectiveSpinDurationSec}
                auctionType={template.auction_type}
                onAnimationStateChange={isWheelModalOpen ? undefined : setIsWheelAnimating}
                onWinnerModalClose={handleWinnerModalClose}
              />
            </div>
          </div>
        )}
      </section>

      {/* Completed & Past Auctions list (collapsible) */}
      <section className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
        <button
          type="button"
          aria-expanded={showCompletedAuctions}
          aria-controls="completed-auctions-panel"
          onClick={() => setShowCompletedAuctions((prev) => !prev)}
          className="group w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
        >
          <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] group-hover:text-[#D4A853] transition-colors truncate">
            Завершённые аукционы
          </h3>

          <ChevronDown
            aria-hidden="true"
            className={`w-4 h-4 text-[#9A968E] group-hover:text-[#D4A853] transition-all duration-200 shrink-0 ${
              showCompletedAuctions ? 'rotate-180 text-[#D4A853]' : ''
            }`}
          />
        </button>

        {showCompletedAuctions && (
          <div
            id="completed-auctions-panel"
            className="px-5 pb-5 pt-4 border-t border-white/[0.06]"
          >
            {auctionsQuery.isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-40 rounded-xl bg-[#0B0B0E]/60 animate-pulse border border-white/[0.06]"
                  />
                ))}
              </div>
            ) : completedAuctions.length === 0 ? (
              <div className="p-8 rounded-xl border border-white/[0.08] bg-[#0B0B0E]/50 text-center text-sm text-[#9A968E]">
                Завершённых аукционов пока нет — добавьте лоты в шаблон выше и нажмите «Запустить
                аукцион».
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {completedAuctions.map((auction) => {
                  const statusTone =
                    auction.status === 'active'
                      ? 'text-[#D4A853]'
                      : auction.status === 'completed'
                      ? 'text-[#22C55E]'
                      : 'text-[#9A968E]';

                  return (
                    <Link
                      key={auction.id}
                      to={`/auction/${auction.id}`}
                      className="group p-5 rounded-xl border border-white/[0.08] bg-[#0B0B0E]/65 hover:border-[#D4A853]/45 transition-colors flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-3 text-xs mb-1.5">
                          <span className="text-[#9A968E]">
                            {getAuctionModeDefinition(auction.auction_type).shortLabel} ·{' '}
                            {formatAuctionCategoriesLabel(auction.categories)}
                          </span>
                          <span className={`font-semibold ${statusTone} whitespace-nowrap`}>
                            {AUCTION_STATUS_LABELS[auction.status]}
                          </span>
                        </div>
                        <h4 className="font-display text-xl font-semibold text-[#F5F3EE] group-hover:text-[#D4A853] transition-colors">
                          {auction.name}
                        </h4>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#9A968E]">
                          <span>
                            Лотов на старте:{' '}
                            <strong className="font-mono tabular-nums text-[#F5F3EE]">
                              {auction.lots_count}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Вес на старте:{' '}
                            <strong className="font-mono tabular-nums text-[#D4A853]">
                              {auction.total_effective_weight}
                            </strong>
                          </span>
                          {auction.auction_type === 'elimination' && auction.spin && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                Раундов:{' '}
                                <strong className="font-mono tabular-nums text-[#F5F3EE]">
                                  {auction.spin.rounds_count ??
                                    auction.spin.result_payload.rounds_count ??
                                    auction.spin.round_number ??
                                    1}
                                </strong>
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-3">
                        {auction.spin ? (
                          <div className="flex items-center gap-2 text-xs text-[#F5F3EE] min-w-0">
                            <Trophy className="w-4 h-4 text-[#D4A853] shrink-0" />
                            <span className="truncate">
                              Победитель: <strong>{auction.spin.winner_title_name}</strong>
                              {auction.spin.winner_initial_probability !== undefined && (
                                <span className="ml-1.5 font-mono text-[11px] text-[#D4A853]">
                                  ({(auction.spin.winner_initial_probability * 100).toFixed(1)}%)
                                </span>
                              )}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-[#9A968E]">
                            Создал: {auction.created_by_admin_username}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#D4A853] shrink-0">
                          <span>Открыть</span>
                          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Spin history (collapsible) */}
      <section className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
        <button
          type="button"
          aria-expanded={showSpinHistory}
          aria-controls="spin-history-panel"
          onClick={() => setShowSpinHistory((prev) => !prev)}
          className="group w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
        >
          <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] group-hover:text-[#D4A853] transition-colors truncate">
            История розыгрышей
          </h3>

          <ChevronDown
            aria-hidden="true"
            className={`w-4 h-4 text-[#9A968E] group-hover:text-[#D4A853] transition-all duration-200 shrink-0 ${
              showSpinHistory ? 'rotate-180 text-[#D4A853]' : ''
            }`}
          />
        </button>

        {showSpinHistory && (
          <div id="spin-history-panel" className="px-5 pb-5 pt-4 border-t border-white/[0.06]">
            {spinsQuery.isLoading ? (
              <div className="h-36 rounded-xl bg-[#0B0B0E]/60 animate-pulse border border-white/[0.06]" />
            ) : spins.length === 0 ? (
              <div className="p-8 rounded-xl border border-white/[0.08] bg-[#0B0B0E]/50 text-sm text-[#9A968E] text-center">
                Завершённых розыгрышей пока нет.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0B0B0E]/65">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-[#9A968E]">
                      <th className="py-3 px-4 font-medium">Аукцион</th>
                      <th className="py-3 px-4 font-medium">Победитель</th>
                      <th className="py-3 px-4 font-medium text-right">Статистика на старте</th>
                      <th className="py-3 px-4 font-medium">Запустил</th>
                      <th className="py-3 px-4 font-medium text-right">Дата</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {spins.map((spin) => {
                      const isElim = spin.auction_type === 'elimination';
                      const initialTotalWeight =
                        spin.initial_total_weight ??
                        spin.result_payload.initial_total_weight ??
                        spin.total_weight;
                      const initialLotsCount =
                        spin.initial_lots_count ??
                        spin.result_payload.initial_lots_count ??
                        spin.result_payload.sectors.length;
                      const winnerInitProb =
                        spin.winner_initial_probability ??
                        spin.result_payload.winner_initial_probability ??
                        (initialTotalWeight > 0
                          ? spin.result_payload.winner.effective_weight / initialTotalWeight
                          : spin.result_payload.winner.probability);
                      const elimHistory = spin.elimination_history ?? [];
                      const isExpanded = Boolean(expandedSpinHistoryIds[spin.id]);

                      return (
                        <React.Fragment key={spin.id}>
                          <tr className="hover:bg-white/[0.02]">
                            <td className="py-3.5 px-4">
                              <div className="flex flex-col gap-1">
                                <Link
                                  to={`/auction/${spin.auction_id}`}
                                  className="font-medium text-[#F5F3EE] hover:text-[#D4A853]"
                                >
                                  {spin.auction_name ?? `Аукцион #${spin.auction_id}`}
                                </Link>
                                {isElim && elimHistory.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSpinHistoryIds((prev) => ({
                                        ...prev,
                                        [spin.id]: !prev[spin.id],
                                      }))
                                    }
                                    className="self-start inline-flex items-center gap-1 text-[11px] font-medium text-[#FCA5A5] hover:text-[#F87171] transition-colors cursor-pointer"
                                  >
                                    <Flame className="w-3 h-3 shrink-0" />
                                    <span>
                                      {isExpanded
                                        ? 'Скрыть выбывание'
                                        : `Порядок выбывания (${elimHistory.length})`}
                                    </span>
                                    <ChevronDown
                                      className={`w-3 h-3 transition-transform ${
                                        isExpanded ? 'rotate-180' : ''
                                      }`}
                                    />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-semibold text-[#D4A853]">
                                {spin.winner_title_name}
                              </span>
                              <span className="ml-2 text-xs text-[#9A968E]">
                                {CATEGORY_LABELS[spin.winner_category]}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#F5F3EE]">
                              <div>
                                {spin.result_payload.winner.effective_weight}/{initialTotalWeight} (
                                <span className="text-[#D4A853]">
                                  {(winnerInitProb * 100).toFixed(1)}%
                                </span>
                                )
                              </div>
                              {isElim && (
                                <div className="text-[11px] text-[#9A968E]">
                                  {initialLotsCount} лотов ·{' '}
                                  {spin.rounds_count ??
                                    spin.result_payload.rounds_count ??
                                    spin.round_number ??
                                    1}{' '}
                                  р.
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-[#9A968E]">
                              {spin.created_by_admin_username}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#9A968E] whitespace-nowrap">
                              {new Date(`${spin.created_at}Z`).toLocaleString('ru-RU')}
                            </td>
                          </tr>
                          {isElim && isExpanded && elimHistory.length > 0 && (
                            <tr className="bg-[#141419]/60">
                              <td colSpan={5} className="px-4 py-3">
                                <div className="space-y-2">
                                  <p className="text-[11px] font-semibold text-[#9A968E]">
                                    Кто за кем выбывал · статистика весов на начало аукциона (всего вес{' '}
                                    <span className="font-mono text-[#D4A853]">
                                      {initialTotalWeight}
                                    </span>
                                    )
                                  </p>
                                  <EliminationHistoryList
                                    entries={elimHistory}
                                    winnerName={spin.winner_title_name}
                                    winnerWeight={spin.result_payload.winner.effective_weight}
                                    winnerInitialProbability={winnerInitProb}
                                    compact
                                  />
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <AuctionShatterTransition
        origin={shatterOrigin}
        onRevealModal={() => setIsWheelModalOpen(true)}
        onComplete={() => setShatterOrigin(null)}
      />

      <AuctionBlackHoleTransition
        active={isBlackHoleActive}
        onRevealModal={() => setIsWheelModalOpen(true)}
        onComplete={() => setIsBlackHoleActive(false)}
      />

      <AuctionClapperboardTransition
        active={isClapperboardActive}
        auctionNumber={modalAuctionSnapshot?.id ?? template?.id}
        auctionName={modalAuctionSnapshot?.name ?? template?.name ?? 'Аукцион'}
        roundNumber={modalAuctionSnapshot?.nextRoundNumber ?? nextRoundNumber}
        onRevealModal={() => setIsWheelModalOpen(true)}
        onComplete={() => setIsClapperboardActive(false)}
      />

      <AuctionSnezhokDragTransition
        active={isSnezhokDragActive}
        modalStageRef={wheelModalDragStageRef}
        onComplete={() => setIsSnezhokDragActive(false)}
      />

      <AuctionWheelModal
        isOpen={isWheelModalOpen}
        auctionName={modalAuctionSnapshot?.name ?? template?.name ?? 'Аукцион'}
        auctionType={modalAuctionSnapshot?.auctionType ?? template?.auction_type ?? 'elimination'}
        sectors={modalAuctionSnapshot?.sectors ?? templateWheelSectors}
        totalLotsCount={modalAuctionSnapshot?.totalLotsCount ?? lots.length}
        initialNextRoundNumber={modalAuctionSnapshot?.nextRoundNumber ?? nextRoundNumber}
        activeSpinResult={activeSpinResult}
        isRequestingSpin={launchMutation.isPending}
        isWheelAnimating={isWheelAnimating}
        spinDurationSec={effectiveSpinDurationSec}
        spinDurationDraft={spinDurationDraft}
        revealVariant={modalRevealVariant}
        dragStageRef={wheelModalDragStageRef}
        onSpinDurationDraftChange={setSpinDurationDraft}
        onSpinDurationBlur={() => {
          const clamped = clampSpinDurationSec(
            spinDurationDraft.trim() === ''
              ? DEFAULT_SPIN_DURATION_SEC
              : Number(spinDurationDraft)
          );
          setSpinDurationDraft(String(clamped));
          saveSpinDurationSec(clamped);
        }}
        onAnimationStateChange={setIsWheelAnimating}
        onSpinNextRound={() => {
          const targetAuctionId =
            activeSpinResult?.auction_id ?? modalAuctionSnapshot?.id ?? template?.id;
          if (!targetAuctionId || launchMutation.isPending || isWheelAnimating) return;
          launchMutation.mutate(targetAuctionId);
        }}
        onClose={handleWinnerModalClose}
      />

      <SnezhokConcertShow active={!isWheelModalOpen && isWheelAnimating} positioning="fixed" />
    </div>
  );
}

export function AuctionListPage() {
  return <AuctionSection />;
}
