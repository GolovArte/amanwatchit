import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Download,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CLOUD_SAVE_MAX_TOTAL,
  formatCloudSaveDate,
  formatCloudSaveSize,
  type CloudSaveStateMeta,
} from './cloudSaveApi';

export interface CloudSaveFeedback {
  type: 'success' | 'error';
  message: string;
  isLimitError?: boolean;
}

export interface RetroCloudSavesPanelProps {
  currentGameId: string;
  currentGameTitle: string;
  emulatorReady: boolean;
  states: readonly CloudSaveStateMeta[];
  totalUsed: number;
  maxTotal?: number;
  isLoadingList: boolean;
  busyAction: string | null;
  feedback: CloudSaveFeedback | null;
  onRefresh: () => void;
  onSaveSlot: (slot: 1 | 2) => void;
  onLoadSlot: (slot: 1 | 2) => void;
  onDeleteSlot: (gameId: string, slot: 1 | 2) => void;
  onClose: () => void;
}

export const RetroCloudSavesPanel: React.FC<RetroCloudSavesPanelProps> = ({
  currentGameId,
  currentGameTitle,
  emulatorReady,
  states,
  totalUsed,
  maxTotal = CLOUD_SAVE_MAX_TOTAL,
  isLoadingList,
  busyAction,
  feedback,
  onRefresh,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onClose,
}) => {
  const [confirmOverwriteSlot, setConfirmOverwriteSlot] = useState<1 | 2 | null>(null);
  const [showAllSlots, setShowAllSlots] = useState(false);

  // Automatically expand "Все мои слоты" if the user hits the 20-slot limit
  useEffect(() => {
    if (feedback?.isLimitError) {
      setShowAllSlots(true);
    }
  }, [feedback]);

  // Reset inline overwrite confirmation when switching games
  useEffect(() => {
    setConfirmOverwriteSlot(null);
  }, [currentGameId]);

  const currentGameSlots = useMemo(() => {
    const slot1 = states.find((s) => s.gameId === currentGameId && s.slot === 1) ?? null;
    const slot2 = states.find((s) => s.gameId === currentGameId && s.slot === 2) ?? null;
    return { 1: slot1, 2: slot2 } as const;
  }, [states, currentGameId]);

  const isAnyBusy = busyAction !== null;

  const handleSaveClick = (slot: 1 | 2) => {
    const existing = currentGameSlots[slot];
    if (existing && confirmOverwriteSlot !== slot) {
      setConfirmOverwriteSlot(slot);
      return;
    }
    setConfirmOverwriteSlot(null);
    onSaveSlot(slot);
  };

  return (
    <div
      role="dialog"
      aria-label="Облачные сохранения"
      className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-30 w-[min(94vw,430px)] rounded-2xl border border-[#D4A853]/35 bg-[#14141B] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.82)] space-y-3.5 text-left"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#D4A853] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-[#F5F3EE] truncate">
              Облачные сохранения
            </h2>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                totalUsed >= maxTotal ? 'text-[#F87171]' : 'text-[#D4A853]'
              }`}
            >
              {totalUsed}/{maxTotal}
            </span>
          </div>
          <p className="text-[11px] text-[#9A968E] mt-0.5 truncate" title={currentGameTitle}>
            {currentGameTitle}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoadingList || isAnyBusy}
            aria-label="Обновить список сохранений"
            title="Обновить список"
            className="p-1.5 rounded-md text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель облачных сохранений"
            className="p-1.5 rounded-md text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline status / toast banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-snug ${
            feedback.type === 'error'
              ? 'border-[#EF4444]/40 bg-[#231216] text-[#FCA5A5]'
              : 'border-[#34D399]/35 bg-[#10221C] text-[#6EE7B7]'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {!emulatorReady && (
        <p className="text-[11px] text-[#9A968E] leading-relaxed">
          Дождитесь запуска игры, чтобы сохранять и загружать состояние эмулятора.
        </p>
      )}

      {/* Current game slots (Slot 1 & Slot 2) */}
      <div className="space-y-2.5">
        {([1, 2] as const).map((slot) => {
          const meta = currentGameSlots[slot];
          const isSaving = busyAction === `save:${slot}`;
          const isLoading = busyAction === `load:${slot}`;
          const isDeleting = busyAction === `delete:${currentGameId}:${slot}`;
          const isConfirmingOverwrite = confirmOverwriteSlot === slot;

          return (
            <div
              key={slot}
              className="rounded-xl border border-white/[0.08] bg-[#0E0E14] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-semibold text-[#D4A853]">
                    Слот {slot}
                  </span>
                  {meta ? (
                    <span className="text-[11px] text-[#D4D0C8] truncate">
                      {formatCloudSaveDate(meta.updatedAt)}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#78746C]">Пусто</span>
                  )}
                </div>
                {meta && (
                  <span className="font-mono text-[11px] text-[#9A968E] tabular-nums shrink-0">
                    {formatCloudSaveSize(meta.sizeBytes)}
                  </span>
                )}
              </div>

              {isConfirmingOverwrite ? (
                <div className="rounded-lg border border-[#D4A853]/35 bg-[#1B1810] px-2.5 py-2 space-y-2">
                  <p className="text-[11px] text-[#F5E6C4] leading-snug">
                    Перезаписать Слот {slot}? Предыдущее сохранение будет заменено.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveClick(slot)}
                      disabled={isAnyBusy || !emulatorReady}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#D4A853] text-[#0B0B0E] text-[11px] font-semibold hover:bg-[#E5BC6B] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      Да, перезаписать
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmOverwriteSlot(null)}
                      disabled={isAnyBusy}
                      className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-md border border-white/12 bg-[#14141B] text-[11px] font-medium text-[#D4D0C8] hover:text-[#F5F3EE] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSaveClick(slot)}
                    disabled={!emulatorReady || isAnyBusy}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/40 text-[#F5E6C4] text-[11px] font-medium hover:bg-[#D4A853]/25 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>Сохранить</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmOverwriteSlot(null);
                      onLoadSlot(slot);
                    }}
                    disabled={!meta || !emulatorReady || isAnyBusy}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/12 bg-[#14141B] text-[#E8E6E0] text-[11px] font-medium hover:border-[#34D399]/50 hover:text-[#6EE7B7] disabled:opacity-35 transition-colors cursor-pointer"
                  >
                    {isLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Download className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>Загрузить</span>
                  </button>

                  {meta && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmOverwriteSlot(null);
                        onDeleteSlot(currentGameId, slot);
                      }}
                      disabled={isAnyBusy}
                      aria-label={`Удалить Слот ${slot}`}
                      className="ml-auto inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-white/10 bg-[#14141B] text-[#9A968E] text-[11px] font-medium hover:border-[#EF4444]/45 hover:text-[#FCA5A5] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>Удалить</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Collapsible section: All my slots (X/20) */}
      <div className="pt-1 border-t border-white/[0.08]">
        <button
          type="button"
          onClick={() => setShowAllSlots((prev) => !prev)}
          aria-expanded={showAllSlots}
          className="w-full flex items-center justify-between gap-2 py-1.5 text-xs font-medium text-[#D4D0C8] hover:text-[#F5F3EE] transition-colors cursor-pointer"
        >
          <span>
            Все мои слоты ({totalUsed}/{maxTotal})
          </span>
          {showAllSlots ? (
            <ChevronUp className="w-4 h-4 text-[#9A968E]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#9A968E]" />
          )}
        </button>

        {showAllSlots && (
          <div className="mt-2 max-h-56 overflow-y-auto space-y-1.5 pr-1">
            {isLoadingList && states.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-4 text-xs text-[#9A968E]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Загружаем слоты…</span>
              </div>
            ) : states.length === 0 ? (
              <p className="py-3 text-center text-xs text-[#78746C]">
                Облачных сохранений пока нет.
              </p>
            ) : (
              states.map((item) => {
                const isCurrent = item.gameId === currentGameId;
                const isDeletingRow = busyAction === `delete:${item.gameId}:${item.slot}`;
                return (
                  <div
                    key={`${item.gameId}-${item.slot}`}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                      isCurrent
                        ? 'border-[#D4A853]/30 bg-[#191610]'
                        : 'border-white/[0.06] bg-[#0E0E14]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-[#F5F3EE] truncate">
                          {item.gameTitle}
                        </span>
                        <span className="font-mono text-[10px] text-[#D4A853] shrink-0">
                          #{item.slot}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#9A968E] mt-0.5">
                        <span>{item.platform}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatCloudSaveDate(item.updatedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatCloudSaveSize(item.sizeBytes)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteSlot(item.gameId, item.slot)}
                      disabled={isAnyBusy}
                      aria-label={`Удалить ${item.gameTitle}, слот ${item.slot}`}
                      title="Удалить слот"
                      className="p-1.5 rounded-md border border-white/10 bg-[#14141B] text-[#9A968E] hover:border-[#EF4444]/45 hover:text-[#FCA5A5] disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
                    >
                      {isDeletingRow ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      <p className="text-[10px] text-[#78746C] leading-relaxed">
        До 2 слотов на игру, максимум {maxTotal} слотов на аккаунт. Локальное скачивание/загрузка
        файлов сохранений по-прежнему доступны в нижней панели эмулятора.
      </p>
    </div>
  );
};
