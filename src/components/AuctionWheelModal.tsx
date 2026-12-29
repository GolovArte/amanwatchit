import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { motion } from 'motion/react';
import { Flame, Play, RotateCcw, Timer, Trophy, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  getAuctionModeDefinition,
  isFinalSpinResult,
  type AuctionLaunchEffectVariant,
  type AuctionType,
  type SpinStepResultDTO,
} from '../types';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../hooks/useModalBackNavigation';
import { unlockWheelAudio } from '../utils/wheelAudio';
import { GodzillaWinnerWave } from './GodzillaWinnerWave';
import { PosterImage } from './PosterImage';
import { SnezhokConcertShow } from './SnezhokConcertShow';
import { SnezhokWheelRunner } from './SnezhokWheelRunner';
import { WheelSlideDustCanvas } from './WheelSlideDustCanvas';
import {
  DEFAULT_SPIN_DURATION_SEC,
  MAX_SPIN_DURATION_SEC,
  MIN_SPIN_DURATION_SEC,
  WheelCanvas,
  clampSpinDurationSec,
  saveSpinDurationSec,
  type WheelSectorInput,
  type WheelSpinTelemetry,
} from './WheelCanvas';

interface AuctionWheelModalProps {
  isOpen: boolean;
  auctionName: string;
  auctionType: AuctionType;
  sectors: WheelSectorInput[];
  totalLotsCount: number;
  initialNextRoundNumber?: number;
  activeSpinResult: SpinStepResultDTO | null;
  isRequestingSpin: boolean;
  isWheelAnimating: boolean;
  spinDurationSec: number;
  spinDurationDraft: string;
  revealVariant?: AuctionLaunchEffectVariant;
  dragStageRef?: RefObject<HTMLDivElement | null>;
  onSpinDurationDraftChange: (next: string) => void;
  onSpinDurationBlur: () => void;
  onAnimationStateChange: (animating: boolean) => void;
  onSpinNextRound: () => void;
  onClose: () => void;
}

function getResultKey(result: SpinStepResultDTO | null): string | null {
  if (!result) return null;
  if (result.round_id !== undefined) {
    return `round:${result.round_id}`;
  }
  return `spin:${result.id}:${result.round_number ?? 0}`;
}

export function AuctionWheelModal({
  isOpen,
  auctionName,
  auctionType,
  sectors,
  totalLotsCount,
  initialNextRoundNumber = 1,
  activeSpinResult,
  isRequestingSpin,
  isWheelAnimating,
  spinDurationSec,
  spinDurationDraft,
  revealVariant = 'shatter',
  dragStageRef,
  onSpinDurationDraftChange,
  onSpinDurationBlur,
  onAnimationStateChange,
  onSpinNextRound,
  onClose,
}: AuctionWheelModalProps) {
  const [replayTrigger, setReplayTrigger] = useState(0);
  const [godzillaTrigger, setGodzillaTrigger] = useState(0);
  const [isGodzillaWindingUp, setIsGodzillaWindingUp] = useState(false);
  const [isStageShaking, setIsStageShaking] = useState(false);
  const [wheelAutoSpinResult, setWheelAutoSpinResult] = useState<SpinStepResultDTO | null>(null);
  const [revealedSpinKey, setRevealedSpinKey] = useState<string | null>(null);
  const [centerShiftX, setCenterShiftX] = useState(0);
  const [dustBurstTrigger, setDustBurstTrigger] = useState(0);
  const [dustDirection, setDustDirection] = useState<'to-center' | 'to-left'>('to-center');

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const wheelSlotRef = useRef<HTMLDivElement | null>(null);
  const wheelSpinTelemetryRef = useRef<WheelSpinTelemetry>({
    active: false,
    phase: 'idle',
    progress: 0,
    isDecelerating: false,
    speedRatio: 0,
    angularSpeedDegPerMs: 0,
    rotationDeg: 0,
  });
  const prevFocusedRef = useRef(false);
  const armedForNewSpinRef = useRef(false);
  const prevSpinKeyRef = useRef<string | null>(null);
  const pendingReplayRef = useRef(false);
  const wasRequestingRef = useRef(false);
  const wheelAutoSpinRef = useRef<SpinStepResultDTO | null>(null);
  wheelAutoSpinRef.current = wheelAutoSpinResult;

  const activeSpinKey = getResultKey(activeSpinResult);
  const isWaitingForNewSpin =
    armedForNewSpinRef.current && activeSpinKey === prevSpinKeyRef.current;

  const isBusy =
    isWheelAnimating ||
    isRequestingSpin ||
    isGodzillaWindingUp ||
    isWaitingForNewSpin ||
    (Boolean(wheelAutoSpinResult) && revealedSpinKey !== getResultKey(wheelAutoSpinResult));

  // Focus mode while spinning: hides right participants panel and slides wheel to center
  const isSpinStageFocused = isBusy;

  const handleSafeClose = useCallback(() => {
    if (isBusy) return;
    onClose();
  }, [isBusy, onClose]);

  useBodyScrollLock(isOpen);
  useModalBackNavigation(isOpen, handleSafeClose, { locked: isBusy });

  // Reset all modal-local spin, slide-dust & Godzilla states whenever the modal closes
  useEffect(() => {
    if (!isOpen) {
      setReplayTrigger(0);
      setGodzillaTrigger(0);
      setIsGodzillaWindingUp(false);
      setIsStageShaking(false);
      setWheelAutoSpinResult(null);
      setRevealedSpinKey(null);
      setDustBurstTrigger(0);
      prevFocusedRef.current = false;
      armedForNewSpinRef.current = false;
      prevSpinKeyRef.current = null;
      pendingReplayRef.current = false;
      wasRequestingRef.current = false;
      wheelSpinTelemetryRef.current = {
        active: false,
        phase: 'idle',
        progress: 0,
        isDecelerating: false,
        speedRatio: 0,
        angularSpeedDegPerMs: 0,
        rotationDeg: 0,
      };
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleSafeClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleSafeClose]);

  // Measure stationary wheel slot inside arena so the wheel translates smoothly to exact center
  useLayoutEffect(() => {
    if (!isOpen) return;
    const arena = arenaRef.current;
    const slot = wheelSlotRef.current;
    if (!arena || !slot) return;

    const measure = () => {
      const arenaW = arena.clientWidth;
      const slotCenter = slot.offsetLeft + slot.offsetWidth / 2;
      const shift = Math.max(0, Math.round(arenaW / 2 - slotCenter));
      setCenterShiftX((prev) => (prev === shift ? prev : shift));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(arena);
    ro.observe(slot);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [isOpen]);

  // Fire directional sand, stones, pebbles, and dust bursts both when sliding to center and back
  useEffect(() => {
    if (!isOpen) {
      prevFocusedRef.current = false;
      return;
    }
    if (prevFocusedRef.current !== isSpinStageFocused) {
      prevFocusedRef.current = isSpinStageFocused;
      setDustDirection(isSpinStageFocused ? 'to-center' : 'to-left');
      setDustBurstTrigger((prev) => prev + 1);
    }
  }, [isOpen, isSpinStageFocused]);

  // Release the newly received spin result into WheelCanvas right as Godzilla swipes the rim
  useEffect(() => {
    if (
      armedForNewSpinRef.current &&
      !isGodzillaWindingUp &&
      activeSpinResult &&
      activeSpinKey !== prevSpinKeyRef.current
    ) {
      armedForNewSpinRef.current = false;
      setWheelAutoSpinResult(activeSpinResult);
    }
  }, [isGodzillaWindingUp, activeSpinResult, activeSpinKey]);

  // Recover gracefully if the spin API request failed before a new result arrived
  useEffect(() => {
    if (wasRequestingRef.current && !isRequestingSpin) {
      if (armedForNewSpinRef.current && activeSpinKey === prevSpinKeyRef.current) {
        armedForNewSpinRef.current = false;
        setIsGodzillaWindingUp(false);
      }
    }
    wasRequestingRef.current = isRequestingSpin;
  }, [isRequestingSpin, activeSpinKey]);

  const handleWheelAnimationStateChange = useCallback(
    (animating: boolean, completedResultKey?: string | null) => {
      onAnimationStateChange(animating);
      if (!animating) {
        const nextKey = completedResultKey ?? getResultKey(wheelAutoSpinRef.current);
        if (nextKey) {
          setRevealedSpinKey(nextKey);
        }
      }
    },
    [onAnimationStateChange]
  );

  const handleGodzillaSpinImpulse = useCallback(() => {
    setIsGodzillaWindingUp(false);
    setIsStageShaking(true);
    window.setTimeout(() => setIsStageShaking(false), 360);

    if (pendingReplayRef.current) {
      pendingReplayRef.current = false;
      setRevealedSpinKey(null);
      setReplayTrigger((prev) => prev + 1);
    }
  }, []);

  const triggerLaunchWithGodzilla = useCallback(() => {
    if (isBusy) return;
    unlockWheelAudio();
    const clamped = clampSpinDurationSec(
      spinDurationDraft.trim() === '' ? DEFAULT_SPIN_DURATION_SEC : Number(spinDurationDraft)
    );
    saveSpinDurationSec(clamped);

    armedForNewSpinRef.current = true;
    prevSpinKeyRef.current = activeSpinKey;
    pendingReplayRef.current = false;
    setIsGodzillaWindingUp(true);
    setIsStageShaking(true);
    window.setTimeout(() => setIsStageShaking(false), 260);
    setGodzillaTrigger((prev) => prev + 1);
    onSpinNextRound();
  }, [isBusy, spinDurationDraft, activeSpinKey, onSpinNextRound]);

  const triggerReplayWithGodzilla = useCallback(() => {
    if (isBusy || !activeSpinResult) return;
    unlockWheelAudio();
    pendingReplayRef.current = true;
    setIsGodzillaWindingUp(true);
    setIsStageShaking(true);
    window.setTimeout(() => setIsStageShaking(false), 260);
    setGodzillaTrigger((prev) => prev + 1);
  }, [isBusy, activeSpinResult]);

  const effectiveAuctionType = activeSpinResult?.auction_type ?? auctionType;
  const auctionMode = getAuctionModeDefinition(effectiveAuctionType);
  const isEliminationMode = auctionMode.id === 'elimination';

  const isOutcomeRevealed =
    Boolean(activeSpinResult) &&
    !isBusy &&
    revealedSpinKey !== null &&
    revealedSpinKey === activeSpinKey;
  const isFinal = Boolean(activeSpinResult && isFinalSpinResult(activeSpinResult));
  const isReadyToLaunch = !activeSpinResult && !isBusy;

  // Remaining lots after an elimination round finishes, with freshly recomputed
  // next-round elimination weights `(W - w_i)` and exact surviving win chances `(w_i / W)`
  const remainingAfterElimination = useMemo<WheelSectorInput[]>(() => {
    if (!activeSpinResult || isFinalSpinResult(activeSpinResult)) return [];
    const eliminatedId = activeSpinResult.eliminated_lot_id;
    const survivors = activeSpinResult.result_payload.sectors.filter(
      (sector) => sector.lot_id !== eliminatedId
    );
    if (survivors.length === 0) return [];

    const totalSurvivingEffective = survivors.reduce(
      (sum, s) => sum + Math.max(1, Math.round(s.effective_weight)),
      0
    );

    if (!isEliminationMode || survivors.length === 1) {
      return survivors.map((s) => {
        const w = Math.max(1, Math.round(s.effective_weight));
        const prob = totalSurvivingEffective > 0 ? w / totalSurvivingEffective : 0;
        return {
          lot_id: s.lot_id,
          title_name: s.title_name,
          effective_weight: w,
          lot_effective_weight: w,
          probability: prob,
          win_probability: prob,
        };
      });
    }

    const withNextWeights = survivors.map((s) => {
      const w = Math.max(1, Math.round(s.effective_weight));
      const nextWheelWeight = Math.max(1, totalSurvivingEffective - w);
      return { sector: s, w, nextWheelWeight };
    });
    const totalNextWheelWeight = withNextWeights.reduce((sum, x) => sum + x.nextWheelWeight, 0);

    return withNextWeights.map(({ sector, w, nextWheelWeight }) => ({
      lot_id: sector.lot_id,
      title_name: sector.title_name,
      effective_weight: nextWheelWeight,
      lot_effective_weight: w,
      probability: totalNextWheelWeight > 0 ? nextWheelWeight / totalNextWheelWeight : 0,
      win_probability: totalSurvivingEffective > 0 ? w / totalSurvivingEffective : 0,
    }));
  }, [activeSpinResult, isEliminationMode]);

  const isPreparingNextRound =
    (isRequestingSpin || isGodzillaWindingUp || isWaitingForNewSpin) &&
    Boolean(activeSpinResult) &&
    !isFinal;

  // Sectors rendered on the wheel without leaking the next spin before it resolves
  const displaySectors = useMemo<WheelSectorInput[]>(() => {
    if (isPreparingNextRound && remainingAfterElimination.length > 0) {
      return remainingAfterElimination;
    }
    if (wheelAutoSpinResult?.result_payload?.sectors?.length) {
      const rawSectors = wheelAutoSpinResult.result_payload.sectors;
      const totalEffective = rawSectors.reduce(
        (sum, s) => sum + Math.max(1, Math.round(s.effective_weight)),
        0
      );
      return rawSectors.map((s) => {
        const w = Math.max(1, Math.round(s.effective_weight));
        return {
          lot_id: s.lot_id,
          title_name: s.title_name,
          effective_weight: s.wheel_weight ?? s.effective_weight,
          lot_effective_weight: w,
          probability: s.probability,
          win_probability: totalEffective > 0 ? w / totalEffective : s.probability,
        };
      });
    }
    return sectors;
  }, [isPreparingNextRound, remainingAfterElimination, wheelAutoSpinResult, sectors]);

  if (!isOpen) return null;

  const currentRoundNumber = activeSpinResult?.round_number ?? initialNextRoundNumber;
  const remainingCount =
    activeSpinResult && !isFinal
      ? activeSpinResult.remaining_lots_count ?? remainingAfterElimination.length
      : displaySectors.length;
  const nextRoundNumber = activeSpinResult ? currentRoundNumber + 1 : initialNextRoundNumber;

  const primaryLaunchButtonLabel = isEliminationMode
    ? remainingCount === 2
      ? 'Запустить финальную прокрутку'
      : `Запустить раунд #${nextRoundNumber}`
    : 'Запустить колесо';

  const modalTitle = activeSpinResult?.auction_name || auctionName;
  const eliminatedChancePct = (
    (activeSpinResult?.result_payload?.eliminated?.probability ?? 0) * 100
  ).toFixed(1);
  const winnerChancePct = (
    (activeSpinResult?.result_payload?.winner?.probability ?? 0) * 100
  ).toFixed(1);
  const winnerInitialChancePct = (
    ((activeSpinResult && isFinalSpinResult(activeSpinResult)
      ? activeSpinResult.winner_initial_probability ??
        activeSpinResult.result_payload.winner_initial_probability
      : null) ??
      activeSpinResult?.result_payload?.winner?.probability ??
      0) * 100
  ).toFixed(1);

  const renderDurationInput = (labelText: string) => (
    <label
      title={`Длительность прокрутки колеса (${MIN_SPIN_DURATION_SEC}–${MAX_SPIN_DURATION_SEC} сек)`}
      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-white/12 bg-[#1C1C24] text-xs text-[#9A968E]"
    >
      <span className="inline-flex items-center gap-2">
        <Timer className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
        <span>{labelText}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 shrink-0">
        <input
          type="number"
          inputMode="numeric"
          min={MIN_SPIN_DURATION_SEC}
          max={MAX_SPIN_DURATION_SEC}
          step={1}
          aria-label="Длительность прокрутки колеса в секундах"
          value={spinDurationDraft}
          onChange={(e) => {
            const next = e.target.value;
            onSpinDurationDraftChange(next);
            const parsed = Number(next);
            if (
              next.trim() !== '' &&
              Number.isFinite(parsed) &&
              parsed >= MIN_SPIN_DURATION_SEC
            ) {
              saveSpinDurationSec(parsed);
            }
          }}
          onBlur={onSpinDurationBlur}
          className="w-14 px-1.5 py-0.5 rounded bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-center text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
        />
        <span className="text-[11px] text-[#9A968E]">сек</span>
      </span>
    </label>
  );

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    <div
      ref={dragStageRef}
      className="fixed inset-0 z-50 w-full h-[100dvh] overflow-hidden overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expanded-wheel-modal-title"
    >
      <motion.div
        initial={
          prefersReducedMotion
            ? { opacity: 0 }
            : revealVariant === 'snezhok_drag'
              ? false
              : revealVariant === 'black_hole'
                ? { opacity: 0, scale: 0.04, rotate: -10, borderRadius: '50%' }
                : revealVariant === 'clapperboard'
                  ? { opacity: 0, scale: 0.84, y: 28 }
                  : { opacity: 0, scale: 0.44 }
        }
        animate={
          prefersReducedMotion || revealVariant === 'snezhok_drag'
            ? { opacity: 1 }
            : revealVariant === 'black_hole'
              ? { opacity: 1, scale: 1, rotate: 0, borderRadius: '0px' }
              : revealVariant === 'clapperboard'
                ? { opacity: 1, scale: 1, y: 0 }
                : { opacity: 1, scale: 1 }
        }
        transition={{
          duration:
            prefersReducedMotion || revealVariant === 'snezhok_drag'
              ? 0.2
              : revealVariant === 'black_hole'
                ? 0.78
                : revealVariant === 'clapperboard'
                  ? 0.56
                  : 0.82,
          ease: [0.16, 1, 0.3, 1],
        }}
        className="w-full h-full flex flex-col bg-[#0B0B0E] bg-[radial-gradient(circle_at_35%_48%,rgba(212,168,83,0.12),transparent_55%)] text-[#F5F3EE] origin-center will-change-transform overflow-hidden"
      >
        {/* Full-Screen Top Bar */}
        <header className="shrink-0 px-5 sm:px-8 lg:px-10 py-4 border-b border-white/10 bg-[#141419] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#D4A853]">
                {isEliminationMode ? (
                  <Flame className="w-3.5 h-3.5 text-[#F87171]" />
                ) : (
                  <Trophy className="w-3.5 h-3.5 text-[#D4A853]" />
                )}
                {auctionMode.label}
              </span>
              <span aria-hidden="true" className="text-[#68655F]">
                ·
              </span>
              <span className="text-[#9A968E]">
                {isOutcomeRevealed && isFinal
                  ? 'Победитель определён'
                  : isReadyToLaunch
                  ? isEliminationMode
                    ? remainingCount <= 2
                      ? `Финальный раунд · готово к запуску (${remainingCount} из ${totalLotsCount})`
                      : `Раунд #${nextRoundNumber} · готово к запуску (${remainingCount} из ${totalLotsCount})`
                    : `Участников: ${displaySectors.length} · готово к запуску`
                  : isEliminationMode
                  ? remainingCount <= 2 && !isOutcomeRevealed
                    ? `Финальный раунд · осталось 2 из ${totalLotsCount}`
                    : `Раунд #${isPreparingNextRound ? nextRoundNumber : currentRoundNumber} · на колесе ${remainingCount} из ${totalLotsCount}`
                  : `Участников: ${displaySectors.length}`}
              </span>
            </div>
            <h2
              id="expanded-wheel-modal-title"
              className="mt-0.5 font-display text-xl sm:text-2xl lg:text-3xl font-semibold text-[#F5F3EE] truncate"
            >
              {modalTitle}
            </h2>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleSafeClose}
            aria-label="Закрыть окно колеса"
            title={isBusy ? 'Дождитесь остановки колеса' : 'Закрыть окно'}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-2 px-3 rounded-lg border border-white/12 bg-[#1D1D24]/85 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
          >
            <span className="hidden sm:inline">Закрыть</span>
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Full-Screen Main Arena: Centered-on-Spin Wheel + Slide Dust + Dynamic Round / Outcome Panel */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
          <div
            ref={arenaRef}
            className="relative w-full max-w-[1440px] min-h-full mx-auto px-3 sm:px-6 lg:px-10 py-4 lg:py-6 flex flex-col lg:flex-row items-center justify-center gap-6 lg:gap-10"
          >
            {/* Flying sand, pebbles, stones, and billowing dust whenever the wheel slides to center or back */}
            <WheelSlideDustCanvas
              burstTrigger={dustBurstTrigger}
              direction={dustDirection}
              className="absolute inset-x-0 bottom-2 lg:bottom-[7%] h-[320px] sm:h-[380px] z-20"
            />

            {/* Left stationary slot: inner motion wrapper glides smoothly to horizontal center while spinning */}
            <div
              ref={wheelSlotRef}
              className="relative z-10 w-full max-w-[580px] shrink-0 flex items-center justify-center"
            >
              <motion.div
                initial={false}
                animate={{ x: isSpinStageFocused ? centerShiftX : 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0.15 : 0.78,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="w-full will-change-transform"
              >
                <motion.div
                  animate={
                    isStageShaking
                      ? { x: [0, -5, 5, -3, 3, 0], y: [0, 3, -3, 2, -1, 0] }
                      : { x: 0, y: 0 }
                  }
                  transition={{ duration: 0.28, ease: 'easeOut' }}
                  className="relative w-full min-w-0 flex flex-col items-center justify-center rounded-2xl bg-[#141419]/90 border border-white/10 p-2 sm:p-3 lg:p-3.5 overflow-visible shadow-[0_14px_40px_rgba(0,0,0,0.55)]"
                >
                  <WheelCanvas
                    sectors={displaySectors}
                    spinResult={null}
                    canSpin={false}
                    hideControls
                    suppressOutcomeModal
                    maxWidthClassName="max-w-[560px]"
                    replayTrigger={replayTrigger}
                    isRequestingSpin={isRequestingSpin || isGodzillaWindingUp}
                    autoSpinResult={isPreparingNextRound ? null : wheelAutoSpinResult}
                    spinDurationSec={spinDurationSec}
                    auctionType={effectiveAuctionType}
                    spinTelemetryRef={wheelSpinTelemetryRef}
                    wheelOverlay={
                      <SnezhokWheelRunner
                        triggerCount={godzillaTrigger}
                        spinTelemetryRef={wheelSpinTelemetryRef}
                        onSpinImpulse={handleGodzillaSpinImpulse}
                      />
                    }
                    onAnimationStateChange={handleWheelAnimationStateChange}
                  />
                </motion.div>
              </motion.div>
            </div>

            {/* Right: Participants & Controls Panel (smoothly hidden during spin so wheel & Snezhok own the stage) */}
            <motion.div
              initial={false}
              animate={
                isSpinStageFocused
                  ? {
                      opacity: 0,
                      x: prefersReducedMotion ? 0 : 72,
                      scale: prefersReducedMotion ? 1 : 0.96,
                    }
                  : { opacity: 1, x: 0, scale: 1 }
              }
              transition={{
                duration: prefersReducedMotion ? 0.15 : 0.42,
                ease: [0.22, 1, 0.36, 1],
              }}
              aria-hidden={isSpinStageFocused}
              className={`relative z-10 w-full lg:w-[440px] xl:w-[460px] shrink-0 min-w-0 flex-col justify-center space-y-4 ${
                isSpinStageFocused
                  ? 'hidden lg:flex pointer-events-none select-none'
                  : 'flex'
              }`}
            >
            {isReadyToLaunch ? (
              <div className="rounded-xl border border-[#D4A853]/35 bg-[#141419] p-5 space-y-4 shadow-[0_16px_48px_rgba(0,0,0,0.55)]">
                <div>
                  <p className="text-sm font-semibold text-[#F5F3EE]">
                    {isEliminationMode
                      ? remainingCount === 2
                        ? 'Финальный раунд готов к запуску'
                        : `Раунд #${nextRoundNumber} готов к запуску`
                      : 'Колесо готово к запуску'}
                  </p>
                  <p className="text-xs text-[#9A968E] mt-1">
                    Проверьте участников и длительность, затем нажмите «Запустить», чтобы раскрутить колесо.
                  </p>
                </div>

                <div className="border-t border-white/[0.08] pt-3">
                  <div className="flex items-center justify-between text-[11px] text-[#9A968E] mb-1">
                    <span>
                      {isEliminationMode ? 'Участники на колесе' : 'Лоты в розыгрыше'} ({displaySectors.length})
                    </span>
                    <span>
                      {isEliminationMode ? 'Выбыв. / Победа' : auctionMode.sectorShareLabel}
                    </span>
                  </div>
                  {isEliminationMode && (
                    <p className="text-[10px] text-[#68655F] mb-2 leading-snug">
                      Сектор колеса = шанс выбыть в этом раунде · итог. шанс победы равен доле е-баллов
                    </p>
                  )}
                  <div className="max-h-56 overflow-y-auto pr-1 space-y-1.5">
                    {displaySectors.map((sector) => (
                      <div
                        key={sector.lot_id}
                        className="px-3 py-2 rounded-lg border border-white/[0.08] bg-[#1C1C24] flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-[#F5F3EE] truncate">{sector.title_name}</span>
                        <span className="font-mono tabular-nums shrink-0 flex items-center gap-2">
                          <span className={isEliminationMode ? 'text-[#FCA5A5]' : 'text-[#D4A853]'}>
                            {(sector.probability * 100).toFixed(1)}%
                          </span>
                          {isEliminationMode && sector.win_probability !== undefined && (
                            <span
                              title="Текущий итоговый шанс победы в аукционе"
                              className="text-[11px] text-[#D4A853]/90"
                            >
                              · {(sector.win_probability * 100).toFixed(1)}%
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-white/[0.08] pt-3 space-y-3">
                  {renderDurationInput('Длительность прокрутки')}

                  <button
                    type="button"
                    disabled={displaySectors.length === 0}
                    onClick={triggerLaunchWithGodzilla}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>{primaryLaunchButtonLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSafeClose}
                    className="w-full py-2 rounded-lg border border-white/12 bg-transparent text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer"
                  >
                    Закрыть
                  </button>
                </div>
              </div>
            ) : isBusy || !isOutcomeRevealed || !activeSpinResult ? (
              <div className="rounded-xl border border-white/12 bg-[#141419] p-5 space-y-4 shadow-[0_16px_48px_rgba(0,0,0,0.55)]">
                <div>
                  <p className="text-sm font-semibold text-[#F5F3EE]">
                    {isGodzillaWindingUp
                      ? 'Снежок запрыгивает и раскручивает колесо...'
                      : isRequestingSpin
                      ? isEliminationMode
                        ? 'Определяем выбывший лот...'
                        : 'Определяем победителя...'
                      : 'Колесо вращается...'}
                  </p>
                  <p className="text-xs text-[#9A968E] mt-1">
                    {isEliminationMode
                      ? 'Результат зафиксируется после остановки стрелки'
                      : 'Ждём остановки колеса для объявления победителя'}
                  </p>
                </div>

                <div className="border-t border-white/[0.07] pt-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#9A968E] mb-1">
                    <span>
                      {isEliminationMode ? 'Участники на колесе' : 'Лоты в розыгрыше'} ({displaySectors.length})
                    </span>
                    <span>
                      {isEliminationMode ? 'Выбыв. / Победа' : auctionMode.sectorShareLabel}
                    </span>
                  </div>
                  {isEliminationMode && (
                    <p className="text-[10px] text-[#68655F] mb-2 leading-snug">
                      Сектор колеса = шанс выбыть в этом раунде · итог. шанс победы равен доле е-баллов
                    </p>
                  )}
                  <div className="max-h-64 overflow-y-auto pr-1 space-y-1.5">
                    {displaySectors.map((sector) => (
                      <div
                        key={sector.lot_id}
                        className="px-3 py-2 rounded-lg border border-white/[0.08] bg-[#1C1C24] flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-[#F5F3EE] truncate">{sector.title_name}</span>
                        <span className="font-mono tabular-nums shrink-0 flex items-center gap-2">
                          <span className={isEliminationMode ? 'text-[#FCA5A5]' : 'text-[#D4A853]'}>
                            {(sector.probability * 100).toFixed(1)}%
                          </span>
                          {isEliminationMode && sector.win_probability !== undefined && (
                            <span
                              title="Текущий итоговый шанс победы в аукционе"
                              className="text-[11px] text-[#D4A853]/90"
                            >
                              · {(sector.win_probability * 100).toFixed(1)}%
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : !isFinalSpinResult(activeSpinResult) ? (
              <div className="rounded-xl border border-[#EF4444]/40 bg-[#141419] p-5 space-y-4 shadow-[0_16px_48px_rgba(0,0,0,0.55)]">
                <div className="flex items-center gap-2 text-[#F87171]">
                  <Flame className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-semibold">
                    Раунд #{activeSpinResult.round_number} · Выбыл с колеса
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-20 aspect-[2/3] rounded-lg overflow-hidden border border-[#EF4444]/35 grayscale-[35%] opacity-90 shrink-0">
                    <PosterImage
                      src={activeSpinResult.eliminated_poster_url ?? null}
                      alt={activeSpinResult.eliminated_title_name ?? 'Выбывший лот'}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] text-[#9A968E]">
                      {activeSpinResult.eliminated_category
                        ? CATEGORY_LABELS[activeSpinResult.eliminated_category]
                        : 'Лот'}{' '}
                      · Шанс выбывания{' '}
                      <span className="font-mono tabular-nums text-[#F87171]">
                        {eliminatedChancePct}%
                      </span>
                    </p>
                    <h3 className="mt-1 font-display text-xl font-semibold text-[#F5F3EE] line-through decoration-[#EF4444]/80 break-words">
                      {activeSpinResult.eliminated_title_name ?? 'Лот'}
                    </h3>
                    <p className="mt-2 text-xs text-[#D4A853] font-medium">
                      Осталось лотов на колесе:{' '}
                      <strong className="font-mono tabular-nums text-sm">{remainingCount}</strong>
                    </p>
                  </div>
                </div>

                {remainingAfterElimination.length > 0 && (
                  <div className="border-t border-white/[0.08] pt-3">
                    <div className="flex items-center justify-between text-[11px] text-[#9A968E] mb-2">
                      <span>Продолжают борьбу ({remainingAfterElimination.length})</span>
                      {isEliminationMode && <span>След. выбыв. / Победа</span>}
                    </div>
                    <div className="max-h-36 overflow-y-auto pr-1 space-y-1">
                      {remainingAfterElimination.map((sector, idx) => (
                        <div
                          key={sector.lot_id}
                          className="px-2.5 py-1.5 rounded-md bg-[#1C1C24] border border-white/[0.08] flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-[#F5F3EE] truncate">
                            <span className="font-mono text-[#68655F] mr-1.5">#{idx + 1}</span>
                            {sector.title_name}
                          </span>
                          {isEliminationMode && (
                            <span className="font-mono tabular-nums text-[11px] shrink-0 flex items-center gap-1.5">
                              <span className="text-[#FCA5A5]">
                                {(sector.probability * 100).toFixed(1)}%
                              </span>
                              {sector.win_probability !== undefined && (
                                <span className="text-[#D4A853]/90">
                                  · {(sector.win_probability * 100).toFixed(1)}%
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t border-white/[0.08] pt-3 space-y-3">
                  {renderDurationInput('Длительность раунда')}

                  <button
                    type="button"
                    onClick={triggerLaunchWithGodzilla}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>{primaryLaunchButtonLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSafeClose}
                    className="w-full py-2 rounded-lg border border-white/12 bg-transparent text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer"
                  >
                    Свернуть окно (продолжить позже)
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#D4A853]/45 bg-[#141419] p-5 space-y-4 shadow-[0_16px_48px_rgba(0,0,0,0.55)]">
                <div className="flex items-center gap-2 text-[#D4A853]">
                  <Trophy className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-semibold">
                    {activeSpinResult.auction_type === 'elimination'
                      ? 'Последний выживший · Победитель'
                      : 'Победитель розыгрыша'}
                  </span>
                </div>

                {activeSpinResult.eliminated_title_name && (
                  <div className="px-3 py-2 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/[0.08] text-xs text-[#FCA5A5]">
                    В финальном раунде выбыл:{' '}
                    <strong className="text-[#F5F3EE]">
                      {activeSpinResult.eliminated_title_name}
                    </strong>
                  </div>
                )}

                <div className="flex flex-col items-center text-center pt-1">
                  <div className="w-32 sm:w-36 aspect-[2/3] rounded-lg overflow-hidden border border-[#D4A853]/35 mb-4 shadow-[0_8px_28px_rgba(0,0,0,0.65)]">
                    <PosterImage
                      src={activeSpinResult.winner_poster_url ?? null}
                      alt={activeSpinResult.winner_title_name ?? 'Победитель'}
                    />
                  </div>
                  <p className="text-xs text-[#9A968E] mb-1">
                    {activeSpinResult.winner_category
                      ? CATEGORY_LABELS[activeSpinResult.winner_category]
                      : 'Победитель'}
                    {activeSpinResult.auction_type === 'elimination' ? (
                      <>
                        {' '}
                        · Раундов:{' '}
                        <span className="font-mono tabular-nums text-[#D4A853]">
                          {activeSpinResult.rounds_count ??
                            activeSpinResult.result_payload.rounds_count ??
                            activeSpinResult.round_number ??
                            1}
                        </span>
                        {' '}· Шанс на старте{' '}
                        <span className="font-mono tabular-nums text-[#D4A853]">
                          {winnerInitialChancePct}%
                        </span>
                      </>
                    ) : (
                      <>
                        {' '}
                        · Шанс{' '}
                        <span className="font-mono tabular-nums text-[#D4A853]">
                          {winnerChancePct}%
                        </span>
                      </>
                    )}
                  </p>
                  <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] break-words">
                    {activeSpinResult.winner_title_name ?? 'Победитель'}
                  </h3>
                  <p className="mt-1.5 text-xs text-[#9A968E]">
                    {activeSpinResult.auction_type === 'elimination'
                      ? 'Вес на старте аукциона: '
                      : 'Эффективный вес: '}
                    <span className="font-mono tabular-nums text-[#F5F3EE]">
                      {activeSpinResult.result_payload.winner?.effective_weight ?? 0}
                    </span>{' '}
                    из{' '}
                    <span className="font-mono tabular-nums text-[#F5F3EE]">
                      {activeSpinResult.auction_type === 'elimination'
                        ? (activeSpinResult.initial_total_weight ??
                            activeSpinResult.result_payload.initial_total_weight ??
                            activeSpinResult.total_weight)
                        : activeSpinResult.total_weight}
                    </span>
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-[#141419] border border-white/[0.08] text-left">
                  <p className="text-[11px] text-[#9A968E]">SHA-256 хеш розыгрыша</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#D4D0C8] break-all">
                    {activeSpinResult.seed_hash}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={triggerReplayWithGodzilla}
                    className="sm:flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-white/15 bg-[#1D1D24] text-xs font-semibold text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Повторить</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSafeClose}
                    className="sm:flex-1 py-2.5 px-5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
                  >
                    Отлично
                  </button>
                </div>
              </div>
            )}
            </motion.div>
          </div>
        </div>
      </motion.div>

      {/* Sweeping concert arena spotlights during the spin (left dancer hidden while Snezhok runs inside the wheel) */}
      <SnezhokConcertShow
        active={isBusy && !isGodzillaWindingUp}
        positioning="absolute"
        hideDancer
      />

      {/* Celebratory Godzilla waving to the user once the winner appears */}
      <GodzillaWinnerWave
        visible={isOutcomeRevealed && isFinal}
        className="absolute bottom-0 left-2 sm:left-6 lg:left-8 z-30 w-36 h-36 sm:w-48 sm:h-48 lg:w-56 lg:h-56"
      />
    </div>
  );
}
