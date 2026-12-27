import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { AlertTriangle, ArrowLeft, Flame, Lock, ShieldCheck, Timer, Trophy } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import { AuctionTypeSwitcher } from '../../components/AuctionTypeSwitcher';
import { EliminationHistoryList } from '../../components/EliminationHistoryList';
import { GodzillaWheelSpinner } from '../../components/GodzillaWheelSpinner';
import { SnezhokConcertShow } from '../../components/SnezhokConcertShow';
import {
  DEFAULT_SPIN_DURATION_SEC,
  MAX_SPIN_DURATION_SEC,
  MIN_SPIN_DURATION_SEC,
  WheelCanvas,
  clampSpinDurationSec,
  readSavedSpinDurationSec,
  saveSpinDurationSec,
} from '../../components/WheelCanvas';
import {
  AUCTION_STATUS_LABELS,
  CATEGORY_LABELS,
  formatAuctionCategoriesLabel,
  getAuctionModeDefinition,
  hasActivePremiumPrivileges,
  type AuctionType,
  type SpinStepResultDTO,
} from '../../types';

export function AuctionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const auctionId = Number(id);
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [isWheelAnimating, setIsWheelAnimating] = useState(false);
  const [godzillaTrigger, setGodzillaTrigger] = useState(0);
  const [isGodzillaWindingUp, setIsGodzillaWindingUp] = useState(false);
  const [isStageShaking, setIsStageShaking] = useState(false);
  const [spinDurationDraft, setSpinDurationDraft] = useState<string>(() =>
    String(readSavedSpinDurationSec())
  );
  const [pendingEliminatedLotIds, setPendingEliminatedLotIds] = useState<number[]>([]);
  const lastSpinResultRef = useRef<SpinStepResultDTO | null>(null);

  const effectiveSpinDurationSec = clampSpinDurationSec(
    spinDurationDraft.trim() === '' ? DEFAULT_SPIN_DURATION_SEC : Number(spinDurationDraft)
  );

  const auctionQuery = useQuery({
    queryKey: ['auction', auctionId],
    queryFn: () => api.getAuction(auctionId),
    enabled: Number.isInteger(auctionId) && auctionId > 0,
  });

  useEffect(() => {
    setPendingEliminatedLotIds([]);
    lastSpinResultRef.current = null;
  }, [auctionId]);

  useEffect(() => {
    const serverLots = auctionQuery.data?.lots;
    if (!serverLots || pendingEliminatedLotIds.length === 0) return;
    const serverEliminated = new Set(
      serverLots.filter((l) => l.elimination_order != null).map((l) => l.id)
    );
    const remainingPending = pendingEliminatedLotIds.filter((lotId) => !serverEliminated.has(lotId));
    if (remainingPending.length !== pendingEliminatedLotIds.length) {
      setPendingEliminatedLotIds(remainingPending);
    }
  }, [auctionQuery.data?.lots, pendingEliminatedLotIds]);

  const invalidateAfterSpin = () => {
    const lastSpin = lastSpinResultRef.current;
    if (lastSpin && !lastSpin.is_final && lastSpin.eliminated_lot_id != null) {
      const elimId = lastSpin.eliminated_lot_id;
      setPendingEliminatedLotIds((prev) => (prev.includes(elimId) ? prev : [...prev, elimId]));
    }
    lastSpinResultRef.current = null;
    queryClient.invalidateQueries({ queryKey: ['auction', auctionId] });
    queryClient.invalidateQueries({ queryKey: ['current-auction'] });
    queryClient.invalidateQueries({ queryKey: ['auctions'] });
    queryClient.invalidateQueries({ queryKey: ['spins'] });
    queryClient.invalidateQueries({ queryKey: ['winners'] });
    queryClient.invalidateQueries({ queryKey: ['catalog'] });
    queryClient.invalidateQueries({ queryKey: ['site-titles'] });
    queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
  };

  const updateTypeMutation = useMutation({
    mutationFn: (auctionType: AuctionType) =>
      api.updateAuction(auctionId, { auction_type: auctionType }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['auction', auctionId], updated);
      queryClient.invalidateQueries({ queryKey: ['current-auction'] });
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      notify(`Тип аукциона: «${getAuctionModeDefinition(updated.auction_type).label}».`, 'info');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось изменить тип аукциона.', 'error');
    },
  });

  const startMutation = useMutation({
    mutationFn: () => api.startAuction(auctionId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['auction', auctionId], updated);
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      notify('Аукцион зафиксирован! Ставки заблокированы, колесо готово к запуску.', 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось запустить аукцион.', 'error');
    },
  });

  const spinMutation = useMutation({
    mutationFn: () => api.spinAuction(auctionId),
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось выполнить розыгрыш.', 'error');
    },
  });

  if (auctionQuery.isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-12 w-72 rounded-lg bg-[#141419] animate-pulse" />
        <div className="h-[520px] rounded-xl bg-[#141419] animate-pulse" />
      </div>
    );
  }

  if (auctionQuery.isError || !auctionQuery.data) {
    return (
      <div className="p-8 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 text-sm text-[#FCA5A5] space-y-3">
        <p>Не удалось загрузить данные аукциона.</p>
        <Link to="/catalog#auctions" className="inline-block text-[#F5F3EE] underline">
          Вернуться на Главное
        </Link>
      </div>
    );
  }

  const auction = auctionQuery.data;
  const auctionMode = getAuctionModeDefinition(auction.auction_type);
  const isEliminationMode = auctionMode.id === 'elimination';
  const lots = auction.lots ?? [];
  const rounds = auction.rounds ?? [];
  const pendingEliminatedSet = new Set(pendingEliminatedLotIds);
  const survivingLots = lots.filter(
    (l) => l.elimination_order == null && !pendingEliminatedSet.has(l.id)
  );
  const eliminatedLots = lots
    .filter((l) => l.elimination_order != null || pendingEliminatedSet.has(l.id))
    .sort((a, b) => (a.elimination_order ?? Number.MAX_SAFE_INTEGER) - (b.elimination_order ?? Number.MAX_SAFE_INTEGER));
  const orderedLots = [...survivingLots, ...eliminatedLots];
  const nextRoundNumber = rounds.length + pendingEliminatedLotIds.length + 1;
  const missingMandatoryCount = auction.mandatory_missing_catalog_item_ids?.length ?? 0;

  const wheelSectors = survivingLots.map((lot) => ({
    lot_id: lot.id,
    title_name: lot.title.name,
    effective_weight: lot.wheel_weight ?? lot.effective_weight,
    lot_effective_weight: lot.effective_weight,
    probability: lot.wheel_probability ?? lot.probability,
    win_probability: lot.probability,
  }));

  const canManageAuction = hasActivePremiumPrivileges(user);
  const canSpin =
    canManageAuction &&
    auction.status === 'active' &&
    !auction.spin &&
    survivingLots.length > 0 &&
    auction.total_effective_weight > 0;

  const handleSpin = async (): Promise<SpinStepResultDTO> => {
    setSpinDurationDraft(String(effectiveSpinDurationSec));
    saveSpinDurationSec(effectiveSpinDurationSec);
    setIsGodzillaWindingUp(true);
    setIsStageShaking(true);
    window.setTimeout(() => setIsStageShaking(false), 260);
    setGodzillaTrigger((prev) => prev + 1);
    setIsWheelAnimating(true);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const impulseDelayMs = prefersReduced ? 160 : 740;

    try {
      const [result] = await Promise.all([
        spinMutation.mutateAsync(),
        new Promise<void>((resolve) => window.setTimeout(resolve, impulseDelayMs)),
      ]);
      lastSpinResultRef.current = result;
      setIsGodzillaWindingUp(false);
      return result;
    } catch (err) {
      lastSpinResultRef.current = null;
      setIsGodzillaWindingUp(false);
      setIsWheelAnimating(false);
      throw err;
    }
  };

  const isWinnerRevealed = Boolean(auction.spin) && !isWheelAnimating && !spinMutation.isPending;

  const spinButtonLabel = isEliminationMode
    ? survivingLots.length === 2
      ? 'Финальная прокрутка'
      : `Крутить раунд #${nextRoundNumber}`
    : 'Крутить колесо';

  return (
    <div className="space-y-8">
      {/* Breadcrumb & title */}
      <div className="space-y-3 border-b border-white/[0.08] pb-6">
        <Link
          to="/catalog#auctions"
          className="inline-flex items-center gap-1.5 text-xs text-[#9A968E] hover:text-[#F5F3EE] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Назад на Главное</span>
        </Link>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="text-xs text-[#9A968E] flex flex-wrap items-center gap-2 mb-1">
              <span className="text-[#D4A853] font-medium">{auctionMode.label}</span>
              <span aria-hidden="true">·</span>
              <span>{formatAuctionCategoriesLabel(auction.categories)}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  auction.status === 'completed'
                    ? 'text-[#22C55E] font-semibold'
                    : auction.status === 'active'
                    ? 'text-[#D4A853] font-semibold'
                    : 'text-[#9A968E]'
                }
              >
                {AUCTION_STATUS_LABELS[auction.status]}
              </span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
              {auction.name}
            </h1>
          </div>

          {canManageAuction && auction.status === 'draft' && (
            <div className="flex flex-wrap items-center gap-3">
              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]"
                >
                  Редактировать лоты
                </Link>
              )}
              <button
                type="button"
                disabled={
                  startMutation.isPending ||
                  missingMandatoryCount > 0 ||
                  auction.total_effective_weight <= 0
                }
                onClick={() => startMutation.mutate()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Зафиксировать и открыть колесо</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mode Switcher in draft */}
      {auction.status === 'draft' && (
        <AuctionTypeSwitcher
          value={auction.auction_type}
          onChange={(nextType) => updateTypeMutation.mutate(nextType)}
          disabled={!canManageAuction || updateTypeMutation.isPending}
          lockedReason={!canManageAuction ? 'Меняет Аман / Админ' : undefined}
        />
      )}

      {/* Active elimination progress bar */}
      {auction.status === 'active' && isEliminationMode && (
        <div className="p-4 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/[0.08] flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2.5 text-[#FCA5A5]">
            <Flame className="w-4 h-4 text-[#F87171] shrink-0" />
            <span>
              Колесо на выбывание ·{' '}
              <strong className="text-[#F5F3EE]">
                {survivingLots.length === 2 ? 'Финальный раунд' : `Раунд #${nextRoundNumber}`}
              </strong>
            </span>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#D4A853]">
            Осталось на колесе: {survivingLots.length} из {lots.length}
          </span>
        </div>
      )}

      {/* Warning banner if draft is missing mandatory invested lots */}
      {auction.status === 'draft' && missingMandatoryCount > 0 && (
        <div className="p-4 rounded-xl border border-[#EAB308]/35 bg-[#EAB308]/[0.07] flex items-start gap-3 text-sm text-[#FDE68A]">
          <AlertTriangle className="w-5 h-5 text-[#EAB308] shrink-0 mt-0.5" />
          <div>
            Перед запуском необходимо добавить все лоты с инвестированными е-баллами. Не хватает
            позиций: <strong className="font-mono tabular-nums">{missingMandatoryCount}</strong>.
            Лоты без е-баллов добавляются по желанию.
          </div>
        </div>
      )}

      {/* Main 2-column stage: Wheel + Lot Weights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Wheel primary anchor */}
        <section className="lg:col-span-7 min-w-0 rounded-xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#9A968E]">
              Режим: <strong className="text-[#D4A853]">{auctionMode.label}</strong> ·{' '}
              {auctionMode.sectorShareLabel}
            </span>

            {canManageAuction && (
              <label
                title={`Длительность прокрутки колеса (${MIN_SPIN_DURATION_SEC}–${MAX_SPIN_DURATION_SEC} сек)`}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0B0B0E]/80 text-xs text-[#9A968E]"
              >
                <Timer className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                <span>Длительность</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={MIN_SPIN_DURATION_SEC}
                  max={MAX_SPIN_DURATION_SEC}
                  step={1}
                  aria-label="Длительность прокрутки колеса в секундах"
                  disabled={isWheelAnimating || spinMutation.isPending}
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
              </label>
            )}
          </div>

          <motion.div
            animate={
              isStageShaking
                ? { x: [0, -5, 5, -3, 3, 0], y: [0, 3, -3, 2, -1, 0] }
                : { x: 0, y: 0 }
            }
            transition={{ duration: 0.28, ease: 'easeOut' }}
            className="relative overflow-hidden rounded-xl"
          >
            <WheelCanvas
              sectors={wheelSectors}
              spinResult={auction.spin ?? null}
              canSpin={canSpin}
              isRequestingSpin={spinMutation.isPending || isGodzillaWindingUp}
              onSpin={handleSpin}
              spinDurationSec={effectiveSpinDurationSec}
              auctionType={auction.auction_type}
              spinButtonLabel={spinButtonLabel}
              onAnimationStateChange={setIsWheelAnimating}
              onWinnerModalClose={invalidateAfterSpin}
            />
            <GodzillaWheelSpinner
              triggerCount={godzillaTrigger}
              onSpinImpulse={() => {
                setIsStageShaking(true);
                window.setTimeout(() => setIsStageShaking(false), 340);
              }}
            />
          </motion.div>
        </section>

        {/* Lots & probabilities + rounds log + audit */}
        <section className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl overflow-hidden">
            <div className="p-5 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                Лоты и {isEliminationMode ? 'выбывание' : 'вероятности'}
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#D4A853]">
                Всего вес: {auction.total_effective_weight}
              </span>
            </div>

            {orderedLots.length === 0 ? (
              <div className="p-6 text-sm text-[#9A968E]">
                В аукцион ещё не добавлены лоты.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {orderedLots.map((lot) => {
                  const isWinner = isWinnerRevealed && auction.spin?.winner_lot_id === lot.id;
                  const isEliminated = lot.elimination_order != null;
                  const displayShare = (lot.wheel_probability ?? lot.probability) * 100;

                  return (
                    <div
                      key={lot.id}
                      className={`p-4 flex items-center justify-between gap-4 ${
                        isWinner
                          ? 'bg-[#D4A853]/12'
                          : isEliminated
                          ? 'bg-[#0B0B0E]/45 opacity-60'
                          : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p
                            className={`text-sm font-semibold truncate ${
                              isWinner
                                ? 'text-[#D4A853]'
                                : isEliminated
                                ? 'text-[#9A968E] line-through decoration-[#EF4444]/70'
                                : 'text-[#F5F3EE]'
                            }`}
                          >
                            {lot.title.name}
                          </p>
                        </div>
                        <div className="mt-1 text-xs text-[#9A968E] flex flex-wrap items-center gap-1.5">
                          <span>{CATEGORY_LABELS[lot.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {lot.coins_total === 0 && lot.admin_bonus_weight === 0
                              ? `0 е-баллов (баз. вес ${lot.effective_weight})`
                              : `${lot.coins_total} е-баллов`}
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
                                Выбыл #{lot.elimination_order}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {isWinner ? (
                          <>
                            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#D4A853]">
                              <Trophy className="w-3.5 h-3.5" />
                              <span>Победитель</span>
                            </span>
                            <p className="font-mono text-[11px] tabular-nums text-[#9A968E]">
                              {(lot.probability * 100).toFixed(1)}% · вес {lot.effective_weight}
                            </p>
                          </>
                        ) : isEliminated ? (
                          <>
                            <p className="font-mono text-xs font-semibold text-[#F87171]">
                              Выбыл #{lot.elimination_order}
                            </p>
                            {auction.status === 'completed' && (
                              <p className="font-mono text-[11px] tabular-nums text-[#9A968E]">
                                {(lot.probability * 100).toFixed(1)}% · вес {lot.effective_weight}
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            <p
                              className={`font-mono text-sm font-semibold tabular-nums ${
                                isEliminationMode ? 'text-[#FCA5A5]' : 'text-[#F5F3EE]'
                              }`}
                            >
                              {displayShare.toFixed(1)}%
                            </p>
                            <p className="font-mono text-[11px] tabular-nums text-[#9A968E]">
                              {isEliminationMode
                                ? `выбыв. · поб. ${(lot.probability * 100).toFixed(1)}%`
                                : `победа · вес ${lot.effective_weight}`}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Elimination rounds history */}
          {isEliminationMode &&
            ((auction.spin?.elimination_history?.length ?? 0) > 0 || rounds.length > 0) && (
              <div className="rounded-xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F3EE]">
                    <Flame className="w-4 h-4 text-[#F87171]" />
                    <span>Ход выбывания по раундам</span>
                  </div>
                  <span className="font-mono text-xs text-[#9A968E]">
                    {auction.spin?.elimination_history?.length ?? rounds.length} р.
                  </span>
                </div>
                {auction.spin?.elimination_history &&
                auction.spin.elimination_history.length > 0 ? (
                  <EliminationHistoryList
                    entries={auction.spin.elimination_history}
                    winnerName={isWinnerRevealed ? auction.spin.winner_title_name : undefined}
                    winnerWeight={
                      isWinnerRevealed
                        ? auction.spin.result_payload.winner.effective_weight
                        : undefined
                    }
                    winnerInitialProbability={
                      isWinnerRevealed ? auction.spin.winner_initial_probability : undefined
                    }
                  />
                ) : (
                  <ol className="space-y-2 text-xs">
                    {rounds.map((round) => (
                      <li
                        key={round.id}
                        className="px-3 py-2 rounded-lg bg-[#0B0B0E]/70 border border-white/[0.06] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[#9A968E] mr-2">
                            #{round.round_number}
                          </span>
                          {round.eliminated_title_name ? (
                            <span className="text-[#FCA5A5]">
                              Выбыл:{' '}
                              <strong className="text-[#F5F3EE]">
                                {round.eliminated_title_name}
                              </strong>
                            </span>
                          ) : round.winner_title_name ? (
                            <span className="text-[#D4A853]">
                              Победитель: <strong>{round.winner_title_name}</strong>
                            </span>
                          ) : null}
                        </div>
                        <span className="font-mono text-[11px] text-[#9A968E] shrink-0">
                          {round.is_final ? 'Финал' : `Ост.: ${round.remaining_lots_count}`}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}

          {/* Cryptographic Spin Audit Box */}
          {isWinnerRevealed && auction.spin && (
            <div className="rounded-xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F3EE]">
                <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
                <span>Протокол честности розыгрыша</span>
              </div>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9A968E]">Тип колеса</dt>
                  <dd className="text-[#D4A853] font-medium">{auctionMode.label}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9A968E]">Запустил розыгрыш</dt>
                  <dd className="text-[#F5F3EE] font-medium">
                    {auction.spin.created_by_admin_username}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9A968E]">Выпавшее число (roll)</dt>
                  <dd className="font-mono tabular-nums text-[#D4A853]">
                    {auction.spin.result_payload.roll_value} / {auction.spin.total_weight - 1}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#9A968E]">SHA-256 хеш (seed_hash)</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-[#D4D0C8] break-all">
                    {auction.spin.seed_hash}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#9A968E]">Серверный seed</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-[#9A968E] break-all">
                    {auction.spin.seed}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </section>
      </div>

      {/* Dancing Snezhok + sweeping concert spotlights while the auction wheel spins */}
      <SnezhokConcertShow active={isWheelAnimating && !isGodzillaWindingUp} positioning="fixed" />
    </div>
  );
}
