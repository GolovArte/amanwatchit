import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Send, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';

const MAX_MESSAGE_LENGTH = 280;

function formatAnnouncementTime(isoString: string): string {
  const normalized = isoString.includes('T') ? isoString : `${isoString.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminShopAnnouncementCard({ surface = 'shop' }: { surface?: 'shop' | 'admin' }) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');

  const announcementQuery = useQuery({
    queryKey: ['admin-shop-announcement'],
    queryFn: api.getAdminShopAnnouncement,
  });

  const publishMutation = useMutation({
    mutationFn: (text: string) => api.publishAdminShopAnnouncement(text),
    onSuccess: () => {
      setMessage('');
      queryClient.invalidateQueries({ queryKey: ['admin-shop-announcement'] });
      queryClient.invalidateQueries({ queryKey: ['site-notifications'] });
      notify('Уведомление о новом ассортименте запущено для всех участников.', 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось запустить уведомление магазина.',
        'error'
      );
    },
  });

  const clearMutation = useMutation({
    mutationFn: api.clearAdminShopAnnouncement,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-shop-announcement'] });
      queryClient.invalidateQueries({ queryKey: ['site-notifications'] });
      notify('Активное уведомление магазина остановлено.', 'info');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось остановить уведомление магазина.',
        'error'
      );
    },
  });

  const activeAnnouncement = announcementQuery.data?.announcement ?? null;
  const trimmedLength = message.trim().length;
  const isBusy = publishMutation.isPending || clearMutation.isPending;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = message.trim();
    if (!cleaned) {
      notify('Введите текст уведомления перед запуском.', 'error');
      return;
    }
    publishMutation.mutate(cleaned);
  };

  const containerClass =
    surface === 'shop'
      ? 'rounded-xl border border-[#D4A853]/25 bg-[#141419]/50 backdrop-blur-md p-5 space-y-4'
      : 'rounded-xl border border-white/[0.08] bg-[#141419] p-5 space-y-4';

  return (
    <section className={containerClass} aria-label="Уведомление о новом ассортименте магазина">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 w-9 h-9 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/12 text-[#D4A853] flex items-center justify-center shrink-0">
          <Megaphone className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-semibold text-[#F5F3EE]">
            Уведомление о новом ассортименте магазина
          </h3>
          <p className="mt-0.5 text-xs text-[#9A968E] leading-relaxed">
            Появится в бегущей строке вверху экрана и скроется у каждого участника, когда он впервые
            откроет магазин после запуска.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              disabled={isBusy}
              placeholder="Например: В магазине обновился ассортимент — добавлены новые предметы!"
              aria-label="Текст уведомления для магазина"
              className="w-full px-3.5 py-2.5 pr-16 rounded-lg bg-[#0B0B0E]/85 border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D4A853]/70 transition-colors disabled:opacity-50"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono tabular-nums text-[#6E6A63]">
              {message.length}/{MAX_MESSAGE_LENGTH}
            </span>
          </div>

          <button
            type="submit"
            disabled={isBusy || trimmedLength === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 disabled:hover:bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>{publishMutation.isPending ? 'Запуск...' : 'Запустить уведомление'}</span>
          </button>
        </div>
      </form>

      {activeAnnouncement && (
        <div className="rounded-lg border border-[#D4A853]/25 bg-[#0B0B0E]/65 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#9A968E]">
              <span className="font-semibold uppercase tracking-wider text-[#D4A853]">
                Активно сейчас
              </span>
              <span>·</span>
              <span>
                {activeAnnouncement.created_by_username},{' '}
                {formatAnnouncementTime(activeAnnouncement.created_at)}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#F5F3EE] break-words">
              {activeAnnouncement.message}
            </p>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => clearMutation.mutate()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#FCA5A5] hover:border-[#EF4444]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>{clearMutation.isPending ? 'Остановка...' : 'Остановить'}</span>
          </button>
        </div>
      )}
    </section>
  );
}
