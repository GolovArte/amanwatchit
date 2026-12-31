import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  Check,
  Clapperboard,
  Coins,
  Crown,
  ExternalLink,
  Footprints,
  KeyRound,
  Lock,
  Monitor,
  Orbit,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Snowflake,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import { PosterImage } from '../../components/PosterImage';
import { AuctionTypeSwitcher } from '../../components/AuctionTypeSwitcher';
import { formatUtcDate } from '../../utils/dateFormat';
import { AdminDenSettingsCard } from './AdminDenSettingsCard';
import { AdminImageStorageCard } from './AdminImageStorageCard';
import { AdminAudioStorageCard } from './AdminAudioStorageCard';
import { AdminMiniGamesPanel } from './AdminMiniGamesPanel';
import { AdminNewsSettingsPanel } from './AdminNewsSettingsPanel';
import { AdminResetPasswordModal } from './AdminResetPasswordModal';
import { AdminShopAnnouncementCard } from './AdminShopAnnouncementCard';
import { AdminTransactionsLedger } from './AdminTransactionsLedger';
import { AdminVisitStatsPanel } from './AdminVisitStatsPanel';
import { AdminWatchedRewardsPanel } from './AdminWatchedRewardsPanel';
import { AdminNewYearQuestPanel } from './AdminNewYearQuestPanel';
import { AdminRetroGamesPanel } from './AdminRetroGamesPanel';
import { useAuth } from '../../hooks/useAuth';
import { useSiteTheme } from '../../hooks/useSiteTheme';
import {
  AUCTION_STATUS_LABELS,
  CATEGORY_LABELS,
  DEFAULT_AUCTION_TYPE,
  USER_ROLE_LABELS,
  getAuctionModeDefinition,
  isCategoryAllowedInAuction,
  normalizeTitleCategory,
  type AuctionLaunchEffect,
  type AuctionType,
  type TitleCategory,
  type UserDTO,
} from '../../types';

const ALL_CATEGORIES: TitleCategory[] = ['movie', 'series', 'cartoon', 'game', 'manga', 'comic'];

export function AdminPage() {
  const { user, updateBalanceLocal, refreshUser } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const {
    globalNewYearThemeEnabled,
    auctionLaunchEffect,
    mascotDesktopEnabled,
    mascotMobileEnabled,
    isUpdating: isThemeUpdating,
    isLaunchEffectUpdating,
    isMascotSettingsUpdating,
    setNewYearThemeEnabled,
    setAuctionLaunchEffect,
    setMascotSettings,
  } = useSiteTheme();

  const handleToggleMascot = async (target: 'desktop' | 'mobile') => {
    if (isMascotSettingsUpdating) return;
    const nextValue = target === 'desktop' ? !mascotDesktopEnabled : !mascotMobileEnabled;
    try {
      await setMascotSettings(
        target === 'desktop'
          ? { mascot_desktop_enabled: nextValue }
          : { mascot_mobile_enabled: nextValue }
      );
      notify(
        target === 'desktop'
          ? nextValue
            ? 'Маскот Снежок включена для ПК.'
            : 'Маскот Снежок выключена для ПК.'
          : nextValue
            ? 'Маскот Снежок включена для телефонов.'
            : 'Маскот Снежок выключена для телефонов.',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить настройки маскота.',
        'error'
      );
    }
  };

  const handleToggleNewYearTheme = async () => {
    const nextValue = !globalNewYearThemeEnabled;
    try {
      await setNewYearThemeEnabled(nextValue);
      notify(
        nextValue
          ? 'Новогоднее оформление сайта включено для всех участников.'
          : 'Новогоднее оформление сайта выключено.',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof ApiError
          ? err.detail
          : 'Не удалось сохранить настройку оформления сайта.',
        'error'
      );
    }
  };

  const handleChangeLaunchEffect = async (nextEffect: AuctionLaunchEffect) => {
    if (nextEffect === auctionLaunchEffect || isLaunchEffectUpdating) return;
    try {
      await setAuctionLaunchEffect(nextEffect);
      notify(
        nextEffect === 'black_hole'
          ? 'Эффект запуска аукциона: «Чёрная дыра».'
          : nextEffect === 'clapperboard'
            ? 'Эффект запуска аукциона: «Хлопушка режиссёра».'
            : nextEffect === 'snezhok_drag'
              ? 'Эффект запуска аукциона: «Снежок с верёвкой».'
              : nextEffect === 'random'
                ? 'Эффект запуска аукциона: «Случайно».'
                : 'Эффект запуска аукциона: «Осколки стекла».',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof ApiError
          ? err.detail
          : 'Не удалось сохранить эффект запуска аукциона.',
        'error'
      );
    }
  };

  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'retro' ? 'retro' : 'audit';
  const [activeTab, setActiveTab] = useState<
    'audit' | 'users' | 'minigames' | 'retro' | 'auctions' | 'catalog' | 'requests'
  >(initialTab);

  // Users tab filter & per-user inline coin grant amounts
  const [userSearch, setUserSearch] = useState('');
  const [userGrantAmounts, setUserGrantAmounts] = useState<Record<number, string>>({});
  const [resetPasswordUser, setResetPasswordUser] = useState<UserDTO | null>(null);

  // Per-request selected category for approval
  const [approveCategories, setApproveCategories] = useState<Record<number, TitleCategory>>({});

  // Auction builder state
  const [newAuctionName, setNewAuctionName] = useState('');
  const [newAuctionType, setNewAuctionType] = useState<AuctionType>(DEFAULT_AUCTION_TYPE);
  const [newAuctionCategories, setNewAuctionCategories] = useState<TitleCategory[]>(['movie']);
  const [selectedAuctionId, setSelectedAuctionId] = useState<number | null>(null);
  const [bonusWeightInputs, setBonusWeightInputs] = useState<Record<number, string>>({});

  const requestsQuery = useQuery({
    queryKey: ['admin-requests'],
    queryFn: () => api.listRequests('pending'),
    enabled: activeTab === 'requests',
  });

  const catalogQuery = useQuery({
    queryKey: ['admin-catalog'],
    queryFn: () => api.listCatalog('all', true),
    enabled: activeTab === 'catalog' || activeTab === 'auctions',
  });

  const auctionsQuery = useQuery({
    queryKey: ['auctions'],
    queryFn: api.listAuctions,
    enabled: activeTab === 'auctions',
  });

  const effectiveAuctionId =
    selectedAuctionId ??
    auctionsQuery.data?.find((a) => a.status !== 'completed')?.id ??
    auctionsQuery.data?.[0]?.id ??
    null;

  const auctionDetailQuery = useQuery({
    queryKey: ['auction', effectiveAuctionId],
    queryFn: () => api.getAuction(effectiveAuctionId!),
    enabled: activeTab === 'auctions' && Boolean(effectiveAuctionId),
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: api.listAdminUsers,
    enabled: activeTab === 'users',
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-requests'] });
    queryClient.invalidateQueries({ queryKey: ['requests'] });
    queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
    queryClient.invalidateQueries({ queryKey: ['catalog'] });
    queryClient.invalidateQueries({ queryKey: ['auctions'] });
    queryClient.invalidateQueries({ queryKey: ['current-auction'] });
    if (effectiveAuctionId) {
      queryClient.invalidateQueries({ queryKey: ['auction', effectiveAuctionId] });
    }
    queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
    queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    void refreshUser();
  };

  const approveMutation = useMutation({
    mutationFn: ({ requestId, category }: { requestId: number; category: TitleCategory }) =>
      api.approveRequest(requestId, category),
    onSuccess: (res) => {
      notify(`«${res.request.title.name}» добавлен в каталог (${CATEGORY_LABELS[res.catalog_item.category]}).`, 'success');
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Ошибка одобрения.', 'error'),
  });

  const rejectMutation = useMutation({
    mutationFn: (requestId: number) => api.rejectRequest(requestId),
    onSuccess: (res) => {
      notify(`Заявка «${res.title.name}» отклонена.`, 'info');
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Ошибка отклонения.', 'error'),
  });

  const updateCatalogMutation = useMutation({
    mutationFn: ({
      itemId,
      updates,
    }: {
      itemId: number;
      updates: { category?: TitleCategory; status?: 'active' | 'archived' };
    }) => api.updateCatalogItem(itemId, updates),
    onSuccess: () => {
      notify('Позиция каталога обновлена.', 'success');
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Ошибка обновления.', 'error'),
  });

  const refundMutation = useMutation({
    mutationFn: (itemId: number) => api.refundCatalogBets(itemId),
    onSuccess: (res) => {
      notify(
        `Возвращено ${res.refunded_total} е-баллов (${res.refunded_users} участникам) для «${res.catalog_item.title.name}».`,
        'success'
      );
      void refreshUser();
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Не удалось вернуть ставки.', 'error'),
  });

  const createAuctionMutation = useMutation({
    mutationFn: ({
      name,
      categories,
      auctionType,
    }: {
      name: string;
      categories: TitleCategory[];
      auctionType: AuctionType;
    }) => api.createAuction(name, categories, auctionType),
    onSuccess: (created) => {
      setNewAuctionName('');
      setSelectedAuctionId(created.id);
      notify(`Аукцион «${created.name}» создан.`, 'success');
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Ошибка создания аукциона.', 'error'),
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
    onSuccess: () => {
      notify('Лот обновлён в аукционе.', 'success');
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Ошибка добавления лота.', 'error'),
  });

  const addMandatoryMutation = useMutation({
    mutationFn: (auctionId: number) => api.addMandatoryLots(auctionId),
    onSuccess: () => {
      notify('Все обязательные лоты с инвестированными е-баллами добавлены.', 'success');
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Ошибка добавления лотов.', 'error'),
  });

  const removeLotMutation = useMutation({
    mutationFn: ({ auctionId, lotId }: { auctionId: number; lotId: number }) =>
      api.removeAuctionLot(auctionId, lotId),
    onSuccess: () => {
      notify('Лот удалён из черновика.', 'info');
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Ошибка удаления лота.', 'error'),
  });

  const startAuctionMutation = useMutation({
    mutationFn: (auctionId: number) => api.startAuction(auctionId),
    onSuccess: () => {
      notify('Аукцион зафиксирован! Можно переходить к колесу.', 'success');
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Не удалось запустить аукцион.', 'error'),
  });

  const grantCoinsMutation = useMutation({
    mutationFn: ({ userId, amount }: { userId: number; amount: number }) =>
      api.adminGrantCoins(userId, amount),
    onSuccess: (res) => {
      if (user && res.user_id === user.id) {
        updateBalanceLocal(res.coins_balance);
      }
      notify(
        res.amount >= 0
          ? `Начислено +${res.amount} е-баллов. Новый баланс: ${res.coins_balance}.`
          : `Списано ${Math.abs(res.amount)} е-баллов. Новый баланс: ${res.coins_balance}.`,
        'success'
      );
      invalidateAll();
    },
    onError: (err) => notify(err instanceof ApiError ? err.detail : 'Ошибка изменения баланса.', 'error'),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({
      userId,
      updates,
    }: {
      userId: number;
      updates: {
        role?: 'user' | 'premium';
        premium_active?: boolean;
        can_post_news?: boolean;
        passive_bonus_require_prev_day_visit?: boolean;
      };
    }) => api.updateAdminUser(userId, updates),
    onSuccess: (updated, variables) => {
      if (variables.updates.passive_bonus_require_prev_day_visit !== undefined) {
        notify(
          updated.passive_bonus_require_prev_day_visit !== false
            ? `Для ${updated.username} включено требование захода в предыдущий день для пассивного бонуса.`
            : `Для ${updated.username} отключено требование захода в предыдущий день — пассивный бонус начисляется всегда.`,
          'success'
        );
      } else if (variables.updates.can_post_news !== undefined) {
        notify(
          updated.can_post_news
            ? `Пользователю ${updated.username} выдан доступ к публикации новостей.`
            : `У пользователя ${updated.username} отключён доступ к публикации новостей.`,
          'success'
        );
      } else {
        const statusText =
          updated.role === 'premium'
            ? updated.premium_active
              ? 'Премиум (активен)'
              : 'Премиум (привилегии неактивны)'
            : USER_ROLE_LABELS[updated.role];
        notify(`Пользователь ${updated.username}: статус «${statusText}».`, 'success');
      }
      invalidateAll();
    },
    onError: (err) =>
      notify(err instanceof ApiError ? err.detail : 'Ошибка обновления пользователя.', 'error'),
  });

  const toggleNewAuctionCategory = (cat: TitleCategory) => {
    setNewAuctionCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleCreateAuction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAuctionName.trim() || newAuctionCategories.length === 0) return;
    createAuctionMutation.mutate({
      name: newAuctionName.trim(),
      categories: newAuctionCategories,
      auctionType: newAuctionType,
    });
  };

  const activeCatalogItems = useMemo(
    () => (catalogQuery.data ?? []).filter((item) => item.status === 'active' && !item.has_won),
    [catalogQuery.data]
  );

  const selectedAuction = auctionDetailQuery.data ?? null;
  const includedCatalogIds = useMemo(
    () => new Set((selectedAuction?.lots ?? []).map((l) => l.catalog_item_id)),
    [selectedAuction]
  );
  const missingMandatorySet = useMemo(
    () => new Set(selectedAuction?.mandatory_missing_catalog_item_ids ?? []),
    [selectedAuction]
  );

  const defaultCategoryForTitle = (mediaType: string, genres: string[]): TitleCategory => {
    if (mediaType === 'game') return 'game';
    if (mediaType === 'manga') return 'manga';
    if (mediaType === 'comic') return 'comic';
    const lowerGenres = genres.map((g) => g.toLowerCase());
    if (lowerGenres.some((g) => g.includes('мультфильм') || g.includes('animation'))) {
      return 'cartoon';
    }
    if (mediaType === 'tv' || mediaType === 'series') return 'series';
    if (mediaType === 'cartoon' || mediaType === 'anime') return 'cartoon';
    if (mediaType === 'other') return 'other';
    return 'movie';
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] leading-tight">
            Панель администратора
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#9A968E] leading-snug">
            Модерация заявок, управление категориями и ставками, сборка аукционов и аудит е-баллов.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 w-full p-1 rounded-lg bg-[#141419] border border-white/[0.08]">
          {(
            [
              ['audit', 'Аудит и е-баллы'],
              [
                'users',
                usersQuery.data ? `Пользователи (${usersQuery.data.length})` : 'Пользователи',
              ],
              ['minigames', 'Мини-игры'],
              ['retro', 'Ретро-ROM'],
              ['auctions', 'Аукционы'],
              ['catalog', catalogQuery.data ? `Лоты (${catalogQuery.data.length})` : 'Лоты'],
              ['requests', requestsQuery.data ? `Заявки (${requestsQuery.data.length})` : 'Заявки'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center cursor-pointer ${
                activeTab === key
                  ? 'bg-[#D4A853] text-[#0B0B0E]'
                  : 'text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Pending Requests */}
      {activeTab === 'requests' && (
        <section className="space-y-4">
          {requestsQuery.isError ? (
            <div className="p-6 rounded-xl border border-[#EF4444]/30 bg-[#1D1214] flex flex-wrap items-center justify-between gap-3 text-sm text-[#FCA5A5]">
              <span>
                Не удалось загрузить заявки:{' '}
                {requestsQuery.error instanceof ApiError
                  ? requestsQuery.error.detail
                  : 'ошибка сети или сервера.'}
              </span>
              <button
                type="button"
                onClick={() => void requestsQuery.refetch()}
                className="px-3 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 cursor-pointer"
              >
                Повторить
              </button>
            </div>
          ) : (requestsQuery.data ?? []).length === 0 ? (
            <div className="p-10 rounded-xl border border-white/[0.08] bg-[#141419] text-center text-sm text-[#9A968E]">
              Новых заявок на рассмотрении нет.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden">
              {(requestsQuery.data ?? []).map((req) => {
                const chosenCategory =
                  approveCategories[req.id] ??
                  defaultCategoryForTitle(req.title.media_type, req.title.genres);
                return (
                  <div
                    key={req.id}
                    className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="w-14 aspect-[2/3] rounded overflow-hidden shrink-0">
                        <PosterImage src={req.title.poster_url} alt={req.title.name} compact />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-[#F5F3EE] truncate">
                          {req.title.name}
                        </h3>
                        {(req.title.release_date || req.title.tmdb_rating) && (
                          <p className="mt-0.5 text-xs text-[#9A968E]">
                            {[
                              req.title.release_date ? req.title.release_date.slice(0, 4) : null,
                              req.title.tmdb_rating ? `TMDB ${req.title.tmdb_rating.toFixed(1)}` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                        {req.title.why_watch && (
                          <p className="mt-1.5 pl-2.5 border-l-2 border-[#D4A853]/50 text-xs text-[#D4D0C8] max-w-2xl">
                            {req.title.why_watch}
                          </p>
                        )}
                        {req.title.overview && (
                          <p className="mt-1.5 text-xs text-[#9A968E] line-clamp-2 max-w-2xl">
                            {req.title.overview}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`Категория для ${req.title.name}`}
                        value={chosenCategory}
                        onChange={(e) =>
                          setApproveCategories((prev) => ({
                            ...prev,
                            [req.id]: e.target.value as TitleCategory,
                          }))
                        }
                        className="px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE]"
                      >
                        {ALL_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {CATEGORY_LABELS[c]}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={approveMutation.isPending}
                        onClick={() =>
                          approveMutation.mutate({ requestId: req.id, category: chosenCategory })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>В каталог</span>
                      </button>

                      <button
                        type="button"
                        disabled={rejectMutation.isPending}
                        onClick={() => rejectMutation.mutate(req.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Отклонить</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Catalog Management */}
      {activeTab === 'catalog' && (
        <section className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#141419]">
          {catalogQuery.isError ? (
            <div className="p-6 bg-[#1D1214] flex flex-wrap items-center justify-between gap-3 text-sm text-[#FCA5A5]">
              <span>
                Не удалось загрузить каталог:{' '}
                {catalogQuery.error instanceof ApiError
                  ? catalogQuery.error.detail
                  : 'ошибка сети или сервера.'}
              </span>
              <button
                type="button"
                onClick={() => void catalogQuery.refetch()}
                className="px-3 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 cursor-pointer"
              >
                Повторить
              </button>
            </div>
          ) : (catalogQuery.data ?? []).length === 0 ? (
            <div className="p-10 text-center text-sm text-[#9A968E]">Каталог пока пуст.</div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-[#9A968E]">
                  <th className="py-3 px-4 font-medium">Тайтл</th>
                  <th className="py-3 px-4 font-medium">Категория</th>
                  <th className="py-3 px-4 font-medium text-right">Е-баллы</th>
                  <th className="py-3 px-4 font-medium">Статус</th>
                  <th className="py-3 px-4 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(catalogQuery.data ?? []).map((item) => (
                  <tr key={item.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 font-medium text-[#F5F3EE]">{item.title.name}</td>
                    <td className="py-3.5 px-4">
                      <select
                        aria-label={`Изменить категорию для ${item.title.name}`}
                        value={normalizeTitleCategory(item.category)}
                        onChange={(e) =>
                          updateCatalogMutation.mutate({
                            itemId: item.id,
                            updates: { category: e.target.value as TitleCategory },
                          })
                        }
                        className="px-2.5 py-1.5 rounded bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE]"
                      >
                        {ALL_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {CATEGORY_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#D4A853]">
                      {item.coins_total}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <span
                        className={
                          item.has_won
                            ? 'text-[#D4A853] font-semibold'
                            : item.status === 'active'
                            ? 'text-[#22C55E]'
                            : 'text-[#9A968E]'
                        }
                      >
                        {item.has_won
                          ? 'Победитель'
                          : item.status === 'active'
                          ? 'Активен'
                          : 'В архиве'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {item.has_won ? (
                          <Link
                            to="/news?filter=winners"
                            className="text-xs text-[#D4A853] hover:underline"
                          >
                            В победителях
                          </Link>
                        ) : (
                          <>
                            {item.coins_total > 0 && !item.locked_in_auction_id && (
                              <button
                                type="button"
                                disabled={refundMutation.isPending}
                                onClick={() => refundMutation.mutate(item.id)}
                                title="Вернуть все ставки участникам с записью в журнал"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#EAB308]/35 text-xs text-[#FDE68A] hover:bg-[#EAB308]/10 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Возврат</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                updateCatalogMutation.mutate({
                                  itemId: item.id,
                                  updates: {
                                    status: item.status === 'active' ? 'archived' : 'active',
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/12 text-xs text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                            >
                              <Archive className="w-3 h-3" />
                              <span>{item.status === 'active' ? 'В архив' : 'Вернуть'}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {/* TAB 3: Auction Builder */}
      {activeTab === 'auctions' && (
        <div className="space-y-8">
          {/* Create Auction Form */}
          <form
            onSubmit={handleCreateAuction}
            className="p-6 rounded-xl border border-white/[0.08] bg-[#141419] space-y-4"
          >
            <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
              Создать новый аукцион
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-5">
                <label htmlFor="auction-name" className="block text-xs font-medium text-[#9A968E] mb-1.5">
                  Название аукциона
                </label>
                <input
                  id="auction-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={newAuctionName}
                  onChange={(e) => setNewAuctionName(e.target.value)}
                  placeholder="Например, Пятничный кинопоказ #1"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F]"
                />
              </div>

              <div className="md:col-span-5">
                <span className="block text-xs font-medium text-[#9A968E] mb-1.5">
                  Категории аукциона
                </span>
                <div className="flex flex-wrap gap-2">
                  {ALL_CATEGORIES.map((cat) => {
                    const checked = newAuctionCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleNewAuctionCategory(cat)}
                        className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0B0E]'
                            : 'bg-[#0B0B0E] border-white/12 text-[#9A968E] hover:text-[#F5F3EE]'
                        }`}
                      >
                        {CATEGORY_LABELS[cat]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={
                    createAuctionMutation.isPending ||
                    !newAuctionName.trim() ||
                    newAuctionCategories.length === 0
                  }
                  className="w-full py-2 px-4 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 cursor-pointer"
                >
                  Создать
                </button>
              </div>
            </div>

            <AuctionTypeSwitcher
              value={newAuctionType}
              onChange={setNewAuctionType}
              disabled={createAuctionMutation.isPending}
              compact
            />
          </form>

          {/* Select & Configure Auction */}
          {auctionsQuery.isError && (
            <div className="p-5 rounded-xl border border-[#EF4444]/30 bg-[#1D1214] flex flex-wrap items-center justify-between gap-3 text-sm text-[#FCA5A5]">
              <span>
                Не удалось загрузить список аукционов:{' '}
                {auctionsQuery.error instanceof ApiError
                  ? auctionsQuery.error.detail
                  : 'ошибка сети или сервера.'}
              </span>
              <button
                type="button"
                onClick={() => void auctionsQuery.refetch()}
                className="px-3 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 cursor-pointer"
              >
                Повторить
              </button>
            </div>
          )}

          {(auctionsQuery.data ?? []).length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left selector */}
              <div className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#141419] divide-y divide-white/[0.06] overflow-hidden">
                {(auctionsQuery.data ?? []).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAuctionId(a.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      effectiveAuctionId === a.id
                        ? 'bg-[#1D1D24]'
                        : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#9A968E]">
                        {getAuctionModeDefinition(a.auction_type).shortLabel} ·{' '}
                        {a.categories.map((c) => CATEGORY_LABELS[c]).join(' · ')}
                      </span>
                      <span
                        className={
                          a.status === 'active'
                            ? 'text-[#D4A853] font-semibold'
                            : a.status === 'completed'
                            ? 'text-[#22C55E]'
                            : 'text-[#9A968E]'
                        }
                      >
                        {AUCTION_STATUS_LABELS[a.status]}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-sm text-[#F5F3EE]">{a.name}</p>
                    <p className="mt-1 text-xs font-mono tabular-nums text-[#9A968E]">
                      Лотов: {a.lots_count} · Вес: {a.total_effective_weight}
                    </p>
                  </button>
                ))}
              </div>

              {/* Right auction configuration */}
              {auctionDetailQuery.isError ? (
                <div className="lg:col-span-8 p-6 rounded-xl border border-[#EF4444]/30 bg-[#1D1214] flex flex-wrap items-center justify-between gap-3 text-sm text-[#FCA5A5]">
                  <span>
                    Не удалось загрузить детали аукциона:{' '}
                    {auctionDetailQuery.error instanceof ApiError
                      ? auctionDetailQuery.error.detail
                      : 'ошибка сети или сервера.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void auctionDetailQuery.refetch()}
                    className="px-3 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 cursor-pointer"
                  >
                    Повторить
                  </button>
                </div>
              ) : (
                selectedAuction && (
                <div className="lg:col-span-8 space-y-5">
                  <div className="p-6 rounded-xl border border-white/[0.08] bg-[#141419] space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs text-[#9A968E]">
                          {selectedAuction.categories.map((c) => CATEGORY_LABELS[c]).join(' · ')} ·{' '}
                          {AUCTION_STATUS_LABELS[selectedAuction.status]}
                        </p>
                        <h3 className="font-display text-2xl font-semibold text-[#F5F3EE] mt-0.5">
                          {selectedAuction.name}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/auction/${selectedAuction.id}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]"
                        >
                          <span>Открыть колесо</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                        {selectedAuction.status === 'draft' && (
                          <button
                            type="button"
                            disabled={
                              startAuctionMutation.isPending ||
                              (selectedAuction.mandatory_missing_catalog_item_ids?.length ?? 0) > 0 ||
                              selectedAuction.total_effective_weight <= 0
                            }
                            onClick={() => startAuctionMutation.mutate(selectedAuction.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Зафиксировать и открыть колесо</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Mandatory min-coin warning */}
                    {selectedAuction.status === 'draft' &&
                      (selectedAuction.mandatory_missing_catalog_item_ids?.length ?? 0) > 0 && (
                        <div className="p-4 rounded-lg border border-[#EAB308]/35 bg-[#EAB308]/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 text-xs text-[#FDE68A]">
                            <AlertTriangle className="w-4 h-4 text-[#EAB308] shrink-0 mt-0.5" />
                            <span>
                              Не включены обязательные лоты с инвестированными е-баллами: не хватает{' '}
                              <strong className="font-mono tabular-nums">
                                {selectedAuction.mandatory_missing_catalog_item_ids?.length}
                              </strong>
                              . Лоты без е-баллов добавляются по желанию.
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={addMandatoryMutation.isPending}
                            onClick={() => addMandatoryMutation.mutate(selectedAuction.id)}
                            className="px-3.5 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Добавить все обязательные
                          </button>
                        </div>
                      )}

                    {/* Included lots */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-[#9A968E]">
                        <span>Включённые лоты ({(selectedAuction.lots ?? []).length})</span>
                        <span className="font-mono tabular-nums text-[#D4A853]">
                          Суммарный вес: {selectedAuction.total_effective_weight}
                        </span>
                      </div>

                      {(selectedAuction.lots ?? []).length === 0 ? (
                        <p className="py-4 text-xs text-[#68655F]">
                          Лоты ещё не добавлены. Выберите позиции из каталога ниже.
                        </p>
                      ) : (
                        <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#0B0B0E]/60">
                          {(selectedAuction.lots ?? []).map((lot) => {
                            const draftBonus =
                              bonusWeightInputs[lot.catalog_item_id] ??
                              String(lot.admin_bonus_weight);

                            return (
                              <div
                                key={lot.id}
                                className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-[#F5F3EE] truncate">
                                    {lot.title.name}
                                  </p>
                                  <p className="text-xs text-[#9A968E] font-mono tabular-nums">
                                    {CATEGORY_LABELS[lot.category]} ·{' '}
                                    {lot.coins_total === 0 && lot.admin_bonus_weight === 0
                                      ? `0 е-баллов (баз. вес ${lot.effective_weight})`
                                      : `${lot.coins_total} е-баллов${
                                          lot.admin_bonus_weight > 0
                                            ? ` + ${lot.admin_bonus_weight} бонус`
                                            : ''
                                        } = вес ${lot.effective_weight}`}{' '}
                                    ({(lot.probability * 100).toFixed(1)}%)
                                  </p>
                                </div>

                                {selectedAuction.status === 'draft' && (
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100000}
                                      aria-label={`Бонусный вес для ${lot.title.name}`}
                                      value={draftBonus}
                                      onChange={(e) =>
                                        setBonusWeightInputs((prev) => ({
                                          ...prev,
                                          [lot.catalog_item_id]: e.target.value,
                                        }))
                                      }
                                      className="w-20 px-2 py-1 rounded bg-[#141419] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        addLotMutation.mutate({
                                          auctionId: selectedAuction.id,
                                          catalogItemId: lot.catalog_item_id,
                                          bonusWeight: Math.max(0, Number(draftBonus) || 0),
                                        })
                                      }
                                      className="px-2.5 py-1 rounded border border-white/12 text-xs text-[#F5F3EE] hover:border-[#D4A853] cursor-pointer"
                                    >
                                      Вес
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Удалить лот ${lot.title.name}`}
                                      onClick={() =>
                                        removeLotMutation.mutate({
                                          auctionId: selectedAuction.id,
                                          lotId: lot.id,
                                        })
                                      }
                                      className="p-1.5 rounded text-[#9A968E] hover:text-[#EF4444] cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Catalog candidates to add */}
                    {selectedAuction.status === 'draft' && (
                      <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                        <p className="text-xs font-medium text-[#9A968E]">
                          Добавить тайтлы из каталога (включая позиции с 0 е-баллов)
                        </p>
                        <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.05] rounded-lg border border-white/[0.08] bg-[#0B0B0E]/40">
                          {activeCatalogItems
                            .filter(
                              (item) =>
                                !includedCatalogIds.has(item.id) &&
                                isCategoryAllowedInAuction(item.category, selectedAuction.categories)
                            )
                            .map((item) => {
                              const isMandatory = missingMandatorySet.has(item.id);
                              const bonusVal = bonusWeightInputs[item.id] ?? '0';
                              return (
                                <div
                                  key={item.id}
                                  className="p-3 flex flex-wrap items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <p className="text-sm text-[#F5F3EE] truncate">
                                      {item.title.name}
                                    </p>
                                    <p className="text-xs text-[#9A968E]">
                                      {CATEGORY_LABELS[item.category]} ·{' '}
                                      <span className="font-mono tabular-nums text-[#D4A853]">
                                        {item.coins_total} е-баллов
                                      </span>
                                      {isMandatory && (
                                        <span className="text-[#EAB308]">
                                          {' '}
                                          · Обязательный мин. лот
                                        </span>
                                      )}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100000}
                                      placeholder="Бонус"
                                      aria-label={`Бонусный вес при добавлении ${item.title.name}`}
                                      value={bonusVal}
                                      onChange={(e) =>
                                        setBonusWeightInputs((prev) => ({
                                          ...prev,
                                          [item.id]: e.target.value,
                                        }))
                                      }
                                      className="w-20 px-2 py-1 rounded bg-[#141419] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE]"
                                    />
                                    <button
                                      type="button"
                                      disabled={addLotMutation.isPending}
                                      onClick={() =>
                                        addLotMutation.mutate({
                                          auctionId: selectedAuction.id,
                                          catalogItemId: item.id,
                                          bonusWeight: Math.max(0, Number(bonusVal) || 0),
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#1D1D24] border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>В лоты</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Users Management */}
      {activeTab === 'users' && (
        <div className="space-y-8">
          {/* Compact grouped site settings */}
          <section
            aria-label="Настройки сайта"
            className="rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden divide-y divide-white/[0.06]"
          >
            <div className="px-4 py-2.5 bg-[#0F0F14] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F3EE]">
                  Настройки сайта
                </h2>
              </div>
              <span className="text-[11px] text-[#9A968E]">
                Оформление, объявление магазина, Берлога, новости и награды
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06]">
              {/* New Year Theme Toggle */}
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      globalNewYearThemeEnabled
                        ? 'border-[#D4A853]/45 bg-[#D4A853]/12 text-[#D4A853]'
                        : 'border-white/10 bg-[#0B0B0E] text-[#9A968E]'
                    }`}
                  >
                    <Snowflake className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-[#F5F3EE] leading-tight">
                      Новогоднее оформление сайта
                    </h3>
                    <p className="text-[11px] text-[#9A968E] leading-tight truncate">
                      Шапочка, снежинки и гирлянда в шапке
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      globalNewYearThemeEnabled ? 'text-[#D4A853]' : 'text-[#9A968E]'
                    }`}
                  >
                    {isThemeUpdating
                      ? '...'
                      : globalNewYearThemeEnabled
                        ? 'Вкл'
                        : 'Выкл'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={globalNewYearThemeEnabled}
                    aria-label="Переключить новогоднее оформление сайта"
                    disabled={isThemeUpdating}
                    onClick={handleToggleNewYearTheme}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
                      globalNewYearThemeEnabled
                        ? 'border-[#D4A853] bg-[#D4A853]/85'
                        : 'border-white/15 bg-[#0B0B0E]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform duration-200 ${
                        globalNewYearThemeEnabled
                          ? 'translate-x-4 bg-[#0B0B0E]'
                          : 'translate-x-0.5 bg-[#9A968E]'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Den Wall Height */}
              <AdminDenSettingsCard compact />
            </div>

            {/* Interactive Mascot Snezhok (Global Desktop & Mobile Toggles) */}
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 overflow-hidden transition-colors ${
                    mascotDesktopEnabled || mascotMobileEnabled
                      ? 'border-[#D4A853]/45 bg-[#D4A853]/12'
                      : 'border-white/10 bg-[#0B0B0E] opacity-55'
                  }`}
                >
                  <img
                    src="/assets/npcs/maid_snezhok_sit.webp"
                    alt=""
                    aria-hidden="true"
                    style={{ imageRendering: 'pixelated' }}
                    className="w-6 h-6 object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold text-[#F5F3EE] leading-tight">
                    Маскот Снежок на сайте
                  </h3>
                  <p className="text-[11px] text-[#9A968E] leading-tight">
                    Интерактивная Снежок для всех участников (раздельно для ПК и телефонов)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 shrink-0">
                {/* Desktop toggle */}
                <div className="flex items-center gap-2">
                  <Monitor className="w-3.5 h-3.5 text-[#9A968E] shrink-0" />
                  <span className="text-[11px] font-medium text-[#D4D0C8] whitespace-nowrap">
                    ПК
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mascotDesktopEnabled}
                    aria-label="Переключить маскота Снежок для ПК"
                    disabled={isMascotSettingsUpdating}
                    onClick={() => handleToggleMascot('desktop')}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
                      mascotDesktopEnabled
                        ? 'border-[#D4A853] bg-[#D4A853]/85'
                        : 'border-white/15 bg-[#0B0B0E]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform duration-200 ${
                        mascotDesktopEnabled
                          ? 'translate-x-4 bg-[#0B0B0E]'
                          : 'translate-x-0.5 bg-[#9A968E]'
                      }`}
                    />
                  </button>
                </div>

                {/* Mobile toggle */}
                <div className="flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5 text-[#9A968E] shrink-0" />
                  <span className="text-[11px] font-medium text-[#D4D0C8] whitespace-nowrap">
                    Телефоны
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mascotMobileEnabled}
                    aria-label="Переключить маскота Снежок для телефонов"
                    disabled={isMascotSettingsUpdating}
                    onClick={() => handleToggleMascot('mobile')}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
                      mascotMobileEnabled
                        ? 'border-[#D4A853] bg-[#D4A853]/85'
                        : 'border-white/15 bg-[#0B0B0E]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform duration-200 ${
                        mascotMobileEnabled
                          ? 'translate-x-4 bg-[#0B0B0E]'
                          : 'translate-x-0.5 bg-[#9A968E]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* New Year Quest ("Пропажа Снежка") & Mascot Arrangement Presets */}
            <AdminNewYearQuestPanel />

            {/* Auction Launch Effect */}
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-md border border-violet-400/40 bg-violet-500/12 text-violet-300 flex items-center justify-center shrink-0">
                  {auctionLaunchEffect === 'black_hole' ? (
                    <Orbit className="w-3.5 h-3.5" />
                  ) : auctionLaunchEffect === 'clapperboard' ? (
                    <Clapperboard className="w-3.5 h-3.5" />
                  ) : auctionLaunchEffect === 'snezhok_drag' ? (
                    <Footprints className="w-3.5 h-3.5" />
                  ) : auctionLaunchEffect === 'random' ? (
                    <Shuffle className="w-3.5 h-3.5" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold text-[#F5F3EE] leading-tight">
                    Эффект запуска аукциона
                  </h3>
                  <p className="text-[11px] text-[#9A968E] leading-tight">
                    Анимация перехода при нажатии «Запустить аукцион»
                  </p>
                </div>
              </div>

              <select
                aria-label="Эффект запуска аукциона"
                disabled={isLaunchEffectUpdating}
                value={auctionLaunchEffect}
                onChange={(e) => handleChangeLaunchEffect(e.target.value as AuctionLaunchEffect)}
                className="px-3 py-1.5 rounded-lg bg-[#0B0B0E]/70 border border-white/15 text-xs font-medium text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none cursor-pointer disabled:opacity-50 shrink-0"
              >
                <option value="black_hole" className="bg-[#141419]">
                  Чёрная дыра
                </option>
                <option value="clapperboard" className="bg-[#141419]">
                  Хлопушка
                </option>
                <option value="shatter" className="bg-[#141419]">
                  Осколки стекла
                </option>
                <option value="snezhok_drag" className="bg-[#141419]">
                  Снежок с верёвкой
                </option>
                <option value="random" className="bg-[#141419]">
                  Случайно
                </option>
              </select>
            </div>

            {/* Shop Announcement */}
            <AdminShopAnnouncementCard surface="admin" compact />

            {/* News & Watched Rewards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06]">
              <AdminNewsSettingsPanel compact />
              <AdminWatchedRewardsPanel compact />
            </div>

            {/* Image WebP Auto-Conversion & DB Vacuum */}
            <AdminImageStorageCard compact />

            {/* Audio Opus Auto-Conversion */}
            <AdminAudioStorageCard compact />
          </section>

          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                Пользователи
              </h2>
              <p className="mt-1 text-xs text-[#9A968E]">
                Управляйте статусом пользователей и активностью привилегий Премиум. При снятой
                галочке пользователь сохраняет статус «Премиум», но не может добавлять лоты и
                запускать аукцион.
              </p>
            </div>
            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="w-4 h-4 text-[#68655F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Поиск по логину..."
                aria-label="Поиск пользователей по логину"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#141419] border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#141419]">
            {usersQuery.isLoading ? (
              <div className="p-10 text-center text-sm text-[#9A968E]">
                Загрузка списка пользователей...
              </div>
            ) : usersQuery.isError ? (
              <div className="p-6 bg-[#1D1214] flex flex-wrap items-center justify-between gap-3 text-sm text-[#FCA5A5]">
                <span>
                  Не удалось загрузить пользователей:{' '}
                  {usersQuery.error instanceof ApiError
                    ? usersQuery.error.detail
                    : 'ошибка сети или сервера.'}
                </span>
                <button
                  type="button"
                  onClick={() => void usersQuery.refetch()}
                  className="px-3 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 cursor-pointer"
                >
                  Повторить
                </button>
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-[#9A968E]">
                    <th className="py-3 px-4 font-medium">Пользователь</th>
                    <th className="py-3 px-4 font-medium">Статус</th>
                    <th className="py-3 px-4 font-medium">Активность Премиум</th>
                    <th className="py-3 px-4 font-medium">Посты в новостях</th>
                    <th className="py-3 px-4 font-medium">Пассивный бонус</th>
                    <th className="py-3 px-4 font-medium text-right">Баланс</th>
                    <th className="py-3 px-4 font-medium">Изменить е-баллы</th>
                    <th className="py-3 px-4 font-medium text-center">Пароль</th>
                    <th className="py-3 px-4 font-medium text-right">Регистрация</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {(usersQuery.data ?? [])
                    .filter((u) =>
                      userSearch.trim()
                        ? u.username.toLowerCase().includes(userSearch.trim().toLowerCase())
                        : true
                    )
                    .map((u) => {
                      const isAdminUser = u.role === 'admin';
                      const isPremiumUser = u.role === 'premium';
                      const rowAmountStr = userGrantAmounts[u.id] ?? '100';
                      const rowAmountNum = Number(rowAmountStr);
                      const canGrantRow =
                        !grantCoinsMutation.isPending &&
                        Number.isInteger(rowAmountNum) &&
                        rowAmountNum >= 1 &&
                        rowAmountNum <= 100000;
                      const canDeductRow = canGrantRow && rowAmountNum <= u.coins_balance;

                      const submitRowGrant = () => {
                        if (!canGrantRow) return;
                        grantCoinsMutation.mutate({ userId: u.id, amount: rowAmountNum });
                      };

                      const submitRowDeduct = () => {
                        if (!canDeductRow) return;
                        grantCoinsMutation.mutate({ userId: u.id, amount: -rowAmountNum });
                      };

                      return (
                        <tr key={u.id} className="hover:bg-white/[0.02]">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[#F5F3EE]">{u.username}</span>
                              {isPremiumUser && (
                                <Crown
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    u.premium_active ? 'text-[#D4A853]' : 'text-[#68655F]'
                                  }`}
                                />
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            {isAdminUser ? (
                              <span className="inline-flex items-center px-2.5 py-1 rounded bg-white/[0.06] text-xs font-medium text-[#F5F3EE]">
                                Администратор
                              </span>
                            ) : (
                              <select
                                aria-label={`Статус пользователя ${u.username}`}
                                value={u.role}
                                disabled={updateUserMutation.isPending}
                                onChange={(e) =>
                                  updateUserMutation.mutate({
                                    userId: u.id,
                                    updates: { role: e.target.value as 'user' | 'premium' },
                                  })
                                }
                                className="px-2.5 py-1.5 rounded bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none disabled:opacity-50"
                              >
                                <option value="user">Обычный</option>
                                <option value="premium">Премиум</option>
                              </select>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {isAdminUser ? (
                              <span className="text-xs text-[#9A968E]">Полный доступ</span>
                            ) : (
                              <label
                                className={`inline-flex items-center gap-2.5 text-xs select-none ${
                                  isPremiumUser
                                    ? 'cursor-pointer text-[#F5F3EE]'
                                    : 'cursor-not-allowed text-[#68655F]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  aria-label={`Активность премиум-привилегий для ${u.username}`}
                                  checked={isPremiumUser ? u.premium_active : false}
                                  disabled={!isPremiumUser || updateUserMutation.isPending}
                                  onChange={(e) =>
                                    updateUserMutation.mutate({
                                      userId: u.id,
                                      updates: { premium_active: e.target.checked },
                                    })
                                  }
                                  className="w-4 h-4 rounded border-white/20 bg-[#0B0B0E] accent-[#D4A853] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                                />
                                <span>
                                  {!isPremiumUser
                                    ? 'Только для Премиум'
                                    : u.premium_active
                                    ? 'Активен'
                                    : 'Привилегии отключены'}
                                </span>
                              </label>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {isAdminUser ? (
                              <span className="text-xs text-[#D4A853]">Всегда</span>
                            ) : (
                              <label className="inline-flex items-center gap-2.5 text-xs select-none cursor-pointer text-[#F5F3EE]">
                                <input
                                  type="checkbox"
                                  aria-label={`Право писать новости для ${u.username}`}
                                  checked={Boolean(u.can_post_news)}
                                  disabled={updateUserMutation.isPending}
                                  onChange={(e) =>
                                    updateUserMutation.mutate({
                                      userId: u.id,
                                      updates: { can_post_news: e.target.checked },
                                    })
                                  }
                                  className="w-4 h-4 rounded border-white/20 bg-[#0B0B0E] accent-[#D4A853] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                                />
                                <span className={u.can_post_news ? 'text-[#D4A853]' : 'text-[#9A968E]'}>
                                  {u.can_post_news ? 'Может писать' : 'Только чтение'}
                                </span>
                              </label>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <label
                              className="inline-flex items-center gap-2.5 text-xs select-none cursor-pointer text-[#F5F3EE]"
                              title="Если включено, пассивный бонус инвентаря начисляется только при наличии захода на сайт в предыдущий день"
                            >
                              <input
                                type="checkbox"
                                aria-label={`Требовать заход вчера для пассивного бонуса пользователя ${u.username}`}
                                checked={u.passive_bonus_require_prev_day_visit !== false}
                                disabled={updateUserMutation.isPending}
                                onChange={(e) =>
                                  updateUserMutation.mutate({
                                    userId: u.id,
                                    updates: {
                                      passive_bonus_require_prev_day_visit: e.target.checked,
                                    },
                                  })
                                }
                                className="w-4 h-4 rounded border-white/20 bg-[#0B0B0E] accent-[#D4A853] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                              />
                              <span
                                className={
                                  u.passive_bonus_require_prev_day_visit !== false
                                    ? 'text-[#D4A853]'
                                    : 'text-[#22C55E]'
                                }
                              >
                                {u.passive_bonus_require_prev_day_visit !== false
                                  ? 'Нужен вход вчера'
                                  : 'Всегда начислять'}
                              </span>
                            </label>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#D4A853] whitespace-nowrap">
                            {u.coins_balance.toLocaleString('ru-RU')}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                max={100000}
                                aria-label={`Количество е-баллов для ${u.username}`}
                                value={rowAmountStr}
                                onChange={(e) =>
                                  setUserGrantAmounts((prev) => ({
                                    ...prev,
                                    [u.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    submitRowGrant();
                                  }
                                }}
                                className="w-24 px-2.5 py-1.5 rounded bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={!canGrantRow}
                                onClick={submitRowGrant}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                              >
                                <Coins className="w-3.5 h-3.5" />
                                <span>Добавить</span>
                              </button>
                              <button
                                type="button"
                                disabled={!canDeductRow}
                                onClick={submitRowDeduct}
                                title={
                                  canGrantRow && rowAmountNum > u.coins_balance
                                    ? `Нельзя списать больше баланса (${u.coins_balance})`
                                    : 'Списать указанное количество е-баллов'
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5] text-xs font-semibold hover:bg-[#EF4444]/20 hover:border-[#EF4444]/65 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                              >
                                <span>Убрать</span>
                              </button>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            {isAdminUser ? (
                              <span className="text-xs text-[#68655F]">—</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setResetPasswordUser(u)}
                                aria-label={`Сбросить пароль пользователя ${u.username}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs font-medium text-[#D4D0C8] hover:border-[#D4A853]/60 hover:text-[#D4A853] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                                <span>Сбросить</span>
                              </button>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#9A968E] whitespace-nowrap">
                            {formatUtcDate(u.created_at)}
                          </td>
                        </tr>
                      );
                    })}
                  {(usersQuery.data ?? []).filter((u) =>
                    userSearch.trim()
                      ? u.username.toLowerCase().includes(userSearch.trim().toLowerCase())
                      : true
                  ).length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-xs text-[#9A968E]">
                        Пользователи не найдены.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
          </section>

          <div className="pt-6 border-t border-white/[0.08]">
            <AdminVisitStatsPanel />
          </div>
        </div>
      )}

      {/* TAB 5: Audit & Coin Grants */}
      {activeTab === 'audit' && (
        <div className="space-y-8">
          {/* All Coin Transactions Ledger */}
          <AdminTransactionsLedger />
        </div>
      )}
      {activeTab === 'minigames' && <AdminMiniGamesPanel />}
      {activeTab === 'retro' && <AdminRetroGamesPanel />}
      {resetPasswordUser && (
        <AdminResetPasswordModal
          user={resetPasswordUser}
          onClose={() => setResetPasswordUser(null)}
        />
      )}
    </div>
  );
}
