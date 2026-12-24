import React, { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, HardDrive, ImageDown, Loader2, RefreshCw } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

export function AdminImageStorageCard({ compact = false }: { compact?: boolean }) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const wasRunningRef = useRef(false);

  const statsQuery = useQuery({
    queryKey: ['admin-image-storage'],
    queryFn: api.getAdminImageStorageStats,
    refetchInterval: (query) => (query.state.data?.job.running ? 2000 : false),
  });

  const job = statsQuery.data?.job;

  useEffect(() => {
    if (!job) return;
    if (wasRunningRef.current && !job.running) {
      if (job.last_error) {
        notify(`Ошибка оптимизации: ${job.last_error}`, 'error');
      } else if (job.converted_count > 0) {
        notify(
          `Оптимизация завершена: пережато ${job.converted_count} изобр., сэкономлено ${formatBytes(job.saved_bytes)}.`,
          'success'
        );
      } else if (job.vacuum_ran) {
        const freed =
          job.db_bytes_before !== null && job.db_bytes_after !== null
            ? Math.max(0, job.db_bytes_before - job.db_bytes_after)
            : 0;
        notify(
          freed > 0
            ? `База данных сжата: освобождено ${formatBytes(freed)}.`
            : 'Сжатие базы данных (VACUUM) завершено.',
          'success'
        );
      } else {
        notify('Все изображения уже оптимизированы.', 'info');
      }
    }
    wasRunningRef.current = job.running;
  }, [job, notify]);

  const optimizeMutation = useMutation({
    mutationFn: (opts: { vacuum_only?: boolean; force_vacuum?: boolean }) =>
      api.startAdminImageOptimization(opts),
    onSuccess: (res, vars) => {
      if (res.started) {
        wasRunningRef.current = true;
        notify(
          vars.vacuum_only
            ? 'Запущено сжатие файла базы данных (VACUUM)...'
            : 'Запущена фоновая оптимизация изображений в WebP...',
          'info'
        );
      } else {
        notify('Оптимизация уже выполняется.', 'info');
      }
      void queryClient.invalidateQueries({ queryKey: ['admin-image-storage'] });
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось запустить оптимизацию изображений.',
        'error'
      );
    },
  });

  if (statsQuery.isLoading) {
    return (
      <div
        className={
          compact
            ? 'px-4 py-3 text-xs text-[#9A968E]'
            : 'rounded-xl border border-white/[0.08] bg-[#141419] p-5 text-sm text-[#9A968E]'
        }
      >
        Загрузка статистики изображений и базы данных...
      </div>
    );
  }

  if (statsQuery.isError || !statsQuery.data) {
    return (
      <div
        className={
          compact
            ? 'px-4 py-3 text-xs text-[#FCA5A5]'
            : 'rounded-xl border border-[#EF4444]/30 bg-[#1D1214] p-5 text-sm text-[#FCA5A5]'
        }
      >
        Не удалось загрузить статистику хранилища изображений.
      </div>
    );
  }

  const stats = statsQuery.data;
  const totalDbBytes = stats.db_file_bytes + stats.wal_file_bytes;
  const isBusy = stats.job.running || optimizeMutation.isPending;
  const progressPercent =
    stats.job.total_candidates > 0
      ? Math.min(100, Math.round((stats.job.processed_count / stats.job.total_candidates) * 100))
      : stats.job.phase === 'vacuuming'
        ? 100
        : 0;

  return (
    <div
      className={
        compact
          ? 'px-4 py-3.5 space-y-3'
          : 'rounded-xl border border-white/[0.08] bg-[#141419] p-5 space-y-4'
      }
    >
      {/* Header + Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md border border-[#D4A853]/35 bg-[#D4A853]/10 text-[#D4A853] flex items-center justify-center shrink-0">
            <ImageDown className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-[#F5F3EE] leading-tight">
              Оптимизация изображений и сжатие БД
            </h3>
            <p className="text-[11px] text-[#9A968E] leading-tight">
              Автоконвертация всех загрузок в WebP (до 1600 px, 80%, анимация и прозрачность)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => statsQuery.refetch()}
            title="Обновить статистику"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/12 bg-[#0B0B0E] text-[11px] font-medium text-[#D4D0C8] hover:border-white/25 hover:text-[#F5F3EE] disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${statsQuery.isFetching ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Обновить</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => optimizeMutation.mutate({ vacuum_only: true })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#0B0B0E] text-[11px] font-medium text-[#F5F3EE] hover:border-[#D4A853]/50 hover:text-[#D4A853] disabled:opacity-45 cursor-pointer"
          >
            <Database className="w-3 h-3" />
            <span>Сжать файл БД</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => optimizeMutation.mutate({ force_vacuum: true })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-[11px] font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 cursor-pointer"
          >
            {isBusy ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <ImageDown className="w-3 h-3" />
            )}
            <span>
              {stats.job.running
                ? stats.job.phase === 'vacuuming'
                  ? 'Сжатие БД...'
                  : 'Оптимизация...'
                : 'Оптимизировать сейчас'}
            </span>
          </button>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="rounded-lg border border-white/[0.07] bg-[#0B0B0E] px-3 py-2">
          <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-[#9A968E]">
            <span>Размер БД на диске</span>
            <HardDrive className="w-3 h-3 text-[#9A968E]" />
          </div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#F5F3EE]">
            {formatBytes(totalDbBytes)}
          </div>
          <div className="mt-0.5 text-[10px] text-[#9A968E] font-mono tabular-nums">
            {stats.reclaimable_bytes > 0
              ? `Можно сжать: ~${formatBytes(stats.reclaimable_bytes)}`
              : 'Свободных страниц нет'}
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0B0B0E] px-3 py-2">
          <div className="text-[10px] uppercase tracking-wider text-[#9A968E]">
            Вес всех картинок
          </div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#D4A853]">
            {formatBytes(stats.total_images_bytes)}
          </div>
          <div className="mt-0.5 text-[10px] text-[#9A968E] font-mono tabular-nums">
            Всего файлов: {stats.total_images}
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0B0B0E] px-3 py-2">
          <div className="text-[10px] uppercase tracking-wider text-[#9A968E]">
            Статус WebP
          </div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-emerald-300">
            {stats.optimized_images} / {stats.total_images}
          </div>
          <div className="mt-0.5 text-[10px] text-[#9A968E]">
            {stats.pending_images > 0
              ? `Ожидают сжатия: ${stats.pending_images}`
              : 'Все картинки оптимизированы'}
          </div>
        </div>
      </div>

      {/* Per-section breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {stats.sections.map((section) => (
          <div
            key={section.key}
            className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0B0B0E]/70 px-3 py-1.5 text-[11px]"
          >
            <div className="min-w-0">
              <span className="font-medium text-[#F5F3EE]">{section.label}</span>
              <span className="ml-1.5 text-[#9A968E] font-mono tabular-nums">
                {section.optimized_count}/{section.total_count}
              </span>
            </div>
            <span className="font-mono tabular-nums text-[#D4D0C8] shrink-0">
              {formatBytes(section.total_bytes)}
            </span>
          </div>
        ))}
      </div>

      {/* Live progress while running */}
      {stats.job.running && (
        <div className="rounded-lg border border-[#D4A853]/30 bg-[#D4A853]/[0.06] px-3 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#F5F3EE] font-medium">
              {stats.job.phase === 'vacuuming'
                ? 'Сжатие файла базы данных (VACUUM)...'
                : `Конвертация в WebP: ${stats.job.processed_count} из ${stats.job.total_candidates}`}
            </span>
            <span className="font-mono tabular-nums text-emerald-300">
              {stats.job.saved_bytes > 0 ? `−${formatBytes(stats.job.saved_bytes)}` : `${progressPercent}%`}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#0B0B0E] overflow-hidden">
            <div
              className="h-full bg-[#D4A853] transition-all duration-300"
              style={{ width: `${Math.max(4, progressPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* Last completed run summary */}
      {!stats.job.running &&
        stats.job.finished_at &&
        (stats.job.converted_count > 0 || stats.job.vacuum_ran || stats.job.last_error) && (
          <div className="text-[11px] text-[#9A968E] flex flex-wrap items-center justify-between gap-2 pt-0.5">
            {stats.job.last_error ? (
              <span className="text-[#FCA5A5]">Последняя ошибка: {stats.job.last_error}</span>
            ) : (
              <span>
                Последний прогон: пережато{' '}
                <strong className="text-[#F5F3EE] font-mono tabular-nums">
                  {stats.job.converted_count}
                </strong>
                , сэкономлено{' '}
                <strong className="text-emerald-300 font-mono tabular-nums">
                  {formatBytes(stats.job.saved_bytes)}
                </strong>
                {stats.job.vacuum_ran &&
                  stats.job.db_bytes_before !== null &&
                  stats.job.db_bytes_after !== null && (
                    <>
                      {' · БД '}
                      <span className="font-mono tabular-nums text-[#D4D0C8]">
                        {formatBytes(stats.job.db_bytes_before)} → {formatBytes(stats.job.db_bytes_after)}
                      </span>
                    </>
                  )}
              </span>
            )}
          </div>
        )}
    </div>
  );
}
