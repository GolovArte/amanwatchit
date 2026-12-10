import { useCallback, useEffect, useMemo, useState } from 'react';
import { Flame, Play, RotateCcw, Timer, Trophy, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  getAuctionModeDefinition,
  isFinalSpinResult,
  type AuctionType,
  type SpinStepResultDTO,
} from '../types';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../hooks/useModalBackNavigation';
import { unlockWheelAudio } from '../utils/wheelAudio';
import { PosterImage } from './PosterImage';
import {
  DEFAULT_SPIN_DURATION_SEC,
  MAX_SPIN_DURATION_SEC,
  MIN_SPIN_DURATION_SEC,
  WheelCanvas,
  clampSpinDurationSec,
  saveSpinDurationSec,
  type WheelSectorInput,
} from './WheelCanvas';

interface AuctionWheelModalProps {
  isOpen: boolean;
  auctionName: string;
  auctionType: AuctionType;
  sectors: WheelSectorInput[];
  totalLotsCount: number;
  activeSpinResult: SpinStepResultDTO | null;
  isRequestingSpin: boolean;
  isWheelAnimating: boolean;
  spinDurationSec: number;
  spinDurationDraft: string;
  onSpinDurationDraftChange: (next: string) => void;
  onSpinDurationBlur: () => void;
  onAnimationStateChange: (animating: boolean) => void;
  onSpinNextRound: () => void;
  onClose: () => void;
}

export function AuctionWheelModal({
  isOpen,
  auctionName,
  auctionType,
  sectors,
  totalLotsCount,
  activeSpinResult,
  isRequestingSpin,
  isWheelAnimating,
  spinDurationSec,
  spinDurationDraft,
  onSpinDurationDraftChange,
  onSpinDurationBlur,
  onAnimationStateChange,
  onSpinNextRound,
  onClose,
}: AuctionWheelModalProps) {
  const [replayTrigger, setReplayTrigger] = useState(0);

  const isBusy = isWheelAnimating || isRequestingSpin;

  const handleSafeClose = useCallback(() => {
    if (isBusy) return;
    onClose();
  }, [isBusy, onClose]);

  useBodyScrollLock(isOpen);
  useModalBackNavigation(isOpen, handleSafeClose);

  useEffect(() => {
    if (!isOpen) {
      setReplayTrigger(0);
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

  const effectiveAuctionType = activeSpinResult?.auction_type ?? auctionType;
  const auctionMode = getAuctionModeDefinition(effectiveAuctionType);
  const isEliminationMode = auctionMode.id === 'elimination';

  const isOutcomeRevealed =
    Boolean(activeSpinResult) && !isWheelAnimating && !isRequestingSpin;
  const isFinal = Boolean(activeSpinResult && isFinalSpinResult(activeSpinResult));

  // Remaining lots after an elimination round finishes (for preview & next round)
  const remainingAfterElimination = useMemo(() => {
    if (!activeSpinResult || isFinalSpinResult(activeSpinResult)) return [];
    const eliminatedId = activeSpinResult.eliminated_lot_id;
    return activeSpinResult.result_payload.sectors.filter(
      (sector) => sector.lot_id !== eliminatedId
    );
  }, [activeSpinResult]);

  // Sectors rendered in the wheel & status panel without leaking the next spin before it resolves
  const displaySectors = useMemo<WheelSectorInput[]>(() => {
    if (isRequestingSpin && activeSpinResult && !isFinalSpinResult(activeSpinResult)) {
      return remainingAfterElimination.map((s) => ({
        lot_id: s.lot_id,
        title_name: s.title_name,
        effective_weight: s.wheel_weight ?? s.effective_weight,
        probability: s.probability,
      }));
    }
    if (activeSpinResult?.result_payload?.sectors?.length) {
      return activeSpinResult.result_payload.sectors.map((s) => ({
        lot_id: s.lot_id,
        title_name: s.title_name,
        effective_weight: s.wheel_weight ?? s.effective_weight,
        probability: s.probability,
      }));
    }
    return sectors;
  }, [isRequestingSpin, activeSpinResult, remainingAfterElimination, sectors]);

  if (!isOpen) return null;

  const currentRoundNumber = activeSpinResult?.round_number ?? 1;
  const remainingCount =
    activeSpinResult && !isFinal
      ? activeSpinResult.remaining_lots_count ?? remainingAfterElimination.length
      : displaySectors.length;
  const nextRoundNumber = currentRoundNumber + 1;
  const nextRoundButtonLabel =
    remainingCount === 2 ? 'Финальная прокрутка' : `Крутить раунд #${nextRoundNumber}`;

  const modalTitle = activeSpinResult?.auction_name || auctionName;
  const eliminatedChancePct = ((activeSpinResult?.result_payload?.eliminated?.probability ?? 0) * 100).toFixed(1);
  const winnerChancePct = ((activeSpinResult?.result_payload?.winner?.probability ?? 0) * 100).toFixed(1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[3px] p-3 sm:p-6 overflow-y-auto overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expanded-wheel-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleSafeClose();
        }
      }}
    >
      <div className="w-full max-w-5xl rounded-2xl border border-[#D4A853]/35 bg-[#141419]/65 backdrop-blur-xl shadow-[0_24px_80px_rgba(0,0,0,0.8)] overflow-hidden my-auto">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#0B0B0E]/35 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#D4A853]">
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
                  : isEliminationMode
                  ? remainingCount <= 2 && !isOutcomeRevealed
                    ? `Финальный раунд · осталось 2 из ${totalLotsCount}`
                    : `Раунд #${isRequestingSpin && activeSpinResult ? nextRoundNumber : currentRoundNumber} · на колесе ${remainingCount} из ${totalLotsCount}`
                  : `Участников: ${displaySectors.length}`}
              </span>
            </div>
            <h2
              id="expanded-wheel-modal-title"
              className="mt-0.5 font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] truncate"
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
            className="p-2 rounded-lg border border-white/10 bg-[#1D1D24]/80 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Content: Expanded Wheel + Dynamic Round / Outcome Panel */}
        <div className="p-4 sm:p-6 lg:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          {/* Left: Expanded Wheel */}
          <div className="lg:col-span-7 min-w-0 flex flex-col items-center justify-center rounded-xl bg-[#0B0B0E]/35 border border-white/10 p-3 sm:p-5">
            <WheelCanvas
              sectors={displaySectors}
              spinResult={null}
              canSpin={false}
              hideControls
              suppressOutcomeModal
              maxWidthClassName="max-w-[500px]"
              replayTrigger={replayTrigger}
              isRequestingSpin={isRequestingSpin}
              autoSpinResult={activeSpinResult}
              spinDurationSec={spinDurationSec}
              auctionType={effectiveAuctionType}
              onAnimationStateChange={onAnimationStateChange}
            />
          </div>

          {/* Right: Live Spin Status / Elimination Next-Round Controls / Final Winner Card */}
          <div className="lg:col-span-5 min-w-0 flex flex-col justify-center space-y-4">
            {isRequestingSpin || isWheelAnimating || !isOutcomeRevealed || !activeSpinResult ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0B0E]/45 p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={`w-2.5 h-2.5 rounded-full animate-pulse shrink-0 ${
                      isEliminationMode ? 'bg-[#F87171]' : 'bg-[#D4A853]'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#F5F3EE]">
                      {isRequestingSpin
                        ? isEliminationMode
                          ? 'Определяем выбывший лот...'
                          : 'Определяем победителя...'
                        : 'Колесо вращается...'}
                    </p>
                    <p className="text-xs text-[#9A968E] mt-0.5">
                      {isEliminationMode
                        ? 'Результат зафиксируется после остановки стрелки'
                        : 'Ждём остановки колеса для объявления победителя'}
                    </p>
                  </div>
                </div>

                <div className="border-t border-white/[0.07] pt-3">
                  <p className="text-[11px] font-medium text-[#9A968E] mb-2">
                    {isEliminationMode ? 'Участники на колесе' : 'Лоты в розыгрыше'} ({displaySectors.length})
                  </p>
                  <div className="max-h-64 overflow-y-auto pr-1 space-y-1.5">
                    {displaySectors.map((sector) => (
                      <div
                        key={sector.lot_id}
                        className="px-3 py-2 rounded-lg border border-white/[0.06] bg-[#141419]/80 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-[#F5F3EE] truncate">{sector.title_name}</span>
                        <span
                          className={`font-mono tabular-nums shrink-0 ${
                            isEliminationMode ? 'text-[#FCA5A5]' : 'text-[#D4A853]'
                          }`}
                        >
                          {(sector.probability * 100).toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : !isFinalSpinResult(activeSpinResult) ? (
              <div className="rounded-xl border border-[#EF4444]/35 bg-[#0B0B0E]/50 p-5 space-y-4">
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
                    <p className="text-[11px] text-[#9A968E] mb-2">
                      Продолжают борьбу ({remainingAfterElimination.length})
                    </p>
                    <div className="max-h-36 overflow-y-auto pr-1 space-y-1">
                      {remainingAfterElimination.map((sector, idx) => (
                        <div
                          key={sector.lot_id}
                          className="px-2.5 py-1.5 rounded-md bg-[#141419]/85 border border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-[#F5F3EE] truncate">
                            <span className="font-mono text-[#68655F] mr-1.5">#{idx + 1}</span>
                            {sector.title_name}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t border-white/[0.08] pt-3 space-y-3">
                  <label
                    title={`Длительность прокрутки колеса (${MIN_SPIN_DURATION_SEC}–${MAX_SPIN_DURATION_SEC} сек)`}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-white/12 bg-[#141419]/90 text-xs text-[#9A968E]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Timer className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                      <span>Длительность раунда</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={MIN_SPIN_DURATION_SEC}
                        max={MAX_SPIN_DURATION_SEC}
                        step={1}
                        aria-label="Длительность следующего раунда в секундах"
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

                  <button
                    type="button"
                    onClick={() => {
                      unlockWheelAudio();
                      const clamped = clampSpinDurationSec(
                        spinDurationDraft.trim() === ''
                          ? DEFAULT_SPIN_DURATION_SEC
                          : Number(spinDurationDraft)
                      );
                      saveSpinDurationSec(clamped);
                      onSpinNextRound();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>{nextRoundButtonLabel}</span>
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
              <div className="rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/55 p-5 space-y-4">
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
                          {activeSpinResult.result_payload.rounds_count ??
                            activeSpinResult.round_number ??
                            1}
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
                    Эффективный вес:{' '}
                    <span className="font-mono tabular-nums text-[#F5F3EE]">
                      {activeSpinResult.result_payload.winner?.effective_weight ?? 0}
                    </span>
                    {activeSpinResult.auction_type !== 'elimination' && (
                      <>
                        {' '}
                        из{' '}
                        <span className="font-mono tabular-nums text-[#F5F3EE]">
                          {activeSpinResult.total_weight}
                        </span>
                      </>
                    )}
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
                    onClick={() => setReplayTrigger((prev) => prev + 1)}
                    className="sm:flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-white/15 bg-[#1D1D24] text-xs font-semibold text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors cursor-pointer"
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
          </div>
        </div>
      </div>
    </div>
  );
}
