import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpFromLine, Check, Minus, Plus } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';

const MIN_SEGMENTS = 1;
const MAX_SEGMENTS = 12;

export function AdminDenSettingsCard({ compact = false }: { compact?: boolean }) {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ['admin-den-settings'],
    queryFn: api.getAdminDenSettings,
  });

  const [draftMax, setDraftMax] = useState<string>('4');

  useEffect(() => {
    if (settingsQuery.data) {
      setDraftMax(String(settingsQuery.data.max_wall_segments));
    }
  }, [settingsQuery.data]);

  const updateMutation = useMutation({
    mutationFn: (maxSegments: number) =>
      api.updateAdminDenSettings({ max_wall_segments: maxSegments }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-den-settings'], updated);
      queryClient.invalidateQueries({ queryKey: ['den-state'] });
      queryClient.invalidateQueries({ queryKey: ['den-player-state'] });
      setDraftMax(String(updated.max_wall_segments));
      notify(
        `Максимальное количество сегментов стены в Берлоге: ${updated.max_wall_segments}.`,
        'success'
      );
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить настройки Берлоги.',
        'error'
      );
    },
  });

  const parsedDraft = Number.parseInt(draftMax, 10);
  const isValidDraft =
    Number.isInteger(parsedDraft) && parsedDraft >= MIN_SEGMENTS && parsedDraft <= MAX_SEGMENTS;
  const currentSaved = settingsQuery.data?.max_wall_segments;
  const isDirty = isValidDraft && currentSaved !== undefined && parsedDraft !== currentSaved;

  const stepValue = (delta: -1 | 1) => {
    const base = Number.isInteger(parsedDraft) ? parsedDraft : (currentSaved ?? 4);
    const next = Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, base + delta));
    setDraftMax(String(next));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidDraft || updateMutation.isPending) return;
    updateMutation.mutate(parsedDraft);
  };

  return (
    <section
      aria-label="Высота стены в Берлоге"
      className={
        compact
          ? 'px-4 py-3 flex flex-wrap items-center justify-between gap-3'
          : 'rounded-xl border border-white/[0.08] bg-[#141419] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4'
      }
    >
      <div className={`flex items-center ${compact ? 'gap-2.5' : 'items-start gap-3.5'} min-w-0`}>
        <div
          className={`${
            compact ? 'w-7 h-7 rounded-md' : 'mt-0.5 w-9 h-9 rounded-lg'
          } border border-[#D4A853]/35 bg-[#D4A853]/10 text-[#D4A853] flex items-center justify-center shrink-0`}
        >
          <ArrowUpFromLine className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </div>
        <div className="min-w-0">
          <h2 className={`${compact ? 'text-xs leading-tight' : 'text-sm'} font-semibold text-[#F5F3EE]`}>
            Высота стены в Берлоге
          </h2>
          <p className={`${compact ? 'text-[11px] leading-tight' : 'mt-0.5 text-xs leading-relaxed'} text-[#9A968E]`}>
            {compact
              ? `Макс. сегментов вверх (${MIN_SEGMENTS}–${MAX_SEGMENTS})`
              : `Максимальное количество сегментов, которое пользователи могут надстроить вверх в режиме «Подвигать картины» (от ${MIN_SEGMENTS} до ${MAX_SEGMENTS}).`}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center justify-end gap-2 shrink-0"
      >
        <div className="inline-flex items-center rounded-lg border border-white/12 bg-[#0B0B0E] p-0.5">
          <button
            type="button"
            onClick={() => stepValue(-1)}
            disabled={
              settingsQuery.isLoading ||
              updateMutation.isPending ||
              (Number.isInteger(parsedDraft) && parsedDraft <= MIN_SEGMENTS)
            }
            aria-label="Уменьшить максимум сегментов"
            className={`${compact ? 'w-6 h-6' : 'w-7 h-7'} rounded-md flex items-center justify-center text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-35 transition-colors cursor-pointer`}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <input
            type="number"
            min={MIN_SEGMENTS}
            max={MAX_SEGMENTS}
            step={1}
            value={draftMax}
            onChange={(e) => setDraftMax(e.target.value)}
            aria-label="Максимальное количество сегментов стены"
            className={`${compact ? 'w-9 text-xs' : 'w-12 text-sm'} bg-transparent text-center font-mono font-semibold tabular-nums text-[#F5F3EE] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
          />
          <button
            type="button"
            onClick={() => stepValue(1)}
            disabled={
              settingsQuery.isLoading ||
              updateMutation.isPending ||
              (Number.isInteger(parsedDraft) && parsedDraft >= MAX_SEGMENTS)
            }
            aria-label="Увеличить максимум сегментов"
            className={`${compact ? 'w-6 h-6' : 'w-7 h-7'} rounded-md flex items-center justify-center text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-35 transition-colors cursor-pointer`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="submit"
          disabled={!isDirty || updateMutation.isPending || settingsQuery.isLoading}
          className={`inline-flex items-center gap-1 ${compact ? 'h-7 px-2.5' : 'h-8 px-3.5 gap-1.5'} rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:bg-white/[0.06] disabled:text-[#6E6A63] text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed`}
        >
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>{updateMutation.isPending ? '...' : 'Сохранить'}</span>
        </button>
      </form>
    </section>
  );
}
