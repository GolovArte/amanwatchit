import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, Check, ScrollText, ShieldAlert, X } from 'lucide-react';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

interface NewsPostAgreementModalProps {
  isOpen: boolean;
  isSubmitting: boolean;
  error: string | null;
  onAccept: () => void;
  onClose: () => void;
}

export function NewsPostAgreementModal({
  isOpen,
  isSubmitting,
  error,
  onAccept,
  onClose,
}: NewsPostAgreementModalProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false);
  const [agreedMain, setAgreedMain] = useState(false);
  const [agreedAgencies, setAgreedAgencies] = useState(false);

  useBodyScrollLock(isOpen);

  const checkScrollPosition = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 16 || el.scrollHeight - el.scrollTop - el.clientHeight <= 24) {
      setHasScrolledToBottom(true);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setHasScrolledToBottom(false);
    setAgreedMain(false);
    setAgreedAgencies(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    const raf = window.requestAnimationFrame(checkScrollPosition);
    window.addEventListener('resize', checkScrollPosition);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', checkScrollPosition);
    };
  }, [isOpen, checkScrollPosition]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    document.body.dataset.newsAgreementOpen = 'true';
    return () => {
      delete document.body.dataset.newsAgreementOpen;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const bothChecked = agreedMain && agreedAgencies;
  const canSubmit = hasScrolledToBottom && bothChecked && !isSubmitting;
  const submitLabel = isSubmitting
    ? 'Заверяем печатью...'
    : bothChecked
      ? 'Подписать и написать пост'
      : hasScrolledToBottom
        ? 'Поставьте обе галочки'
        : 'Пролистайте документ до конца';

  return createPortal(
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-6 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="news-post-agreement-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[#D4A853]/40 bg-[#141419] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 sm:px-7 py-4 border-b border-white/[0.08] bg-[#141419]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-[#D4A853]/40 bg-[#D4A853]/12 flex items-center justify-center shrink-0">
              <ScrollText className="w-5 h-5 text-[#D4A853]" />
            </div>
            <div className="min-w-0">
              <h2
                id="news-post-agreement-title"
                className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] leading-snug"
              >
                Клятвенное соглашение автора Ленты новостей
              </h2>
              <p className="text-xs text-[#9A968E]">
                Редакция №13 · Подписывается один раз перед первым постом после обновления
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Закрыть соглашение"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div
          ref={scrollRef}
          onScroll={checkScrollPosition}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-7 py-5 space-y-4 text-sm leading-relaxed text-[#E5DFD3] bg-[#0B0B0E]/60"
        >
          <p className="text-xs text-[#9A968E]">
            Настоящий торжественный документ вступает в силу в момент нажатия кнопки «Написать
            пост» и действует на всей территории клуба, а также в параллельных измерениях.
          </p>

          <div className="rounded-xl border border-white/[0.08] bg-[#141419]/90 p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#D4A853]">
              § 1. Обязанности почётного хрониста
            </h3>
            <p>
              Пользователь торжественно обязуется регулярно делиться в ленте своими любимыми
              материалами, годными находками, культовыми кадрами, свежими впечатлениями и самыми
              памятными моментами из жизни клуба — чтобы потомкам было что листать долгими
              вечерами.
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#141419]/90 p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#D4A853]">
              § 2. Квота на хорни-контент
            </h3>
            <p>
              Автор обязуется не жадничать и исправно делать хорни-контент — стильные арты,
              харизматичных персонажей, пикантные мемы и подборки, поднимающие боевой дух клуба
              (и при необходимости аккуратно прикрытые кнопкой «Скрыть» для впечатлительных коллег
              на работе).
            </p>
          </div>

          <div className="rounded-xl border border-[#D4A853]/25 bg-[#D4A853]/[0.06] p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D4A853]">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>§ 3. Межведомственная модерация и спецслужбы</span>
            </div>
            <p>
              Пользователь уведомлён и полностью согласен с тем, что все его посты, картинки и
              подписи проходят бдительную модерацию и могут быть бесследно удалены по первому
              требованию{' '}
              <span className="font-semibold text-[#F5F3EE]">
                ФБР, ФСБ, ЦРУ, Моссад, китайских спецслужб (МГБ КНР), МИ-6, Интерпола, Сектора 13
              </span>{' '}
              и прочих компетентных органов галактики. Апелляции принимаются исключительно в
              Спортлото в письменном виде.
            </p>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="shrink-0 px-5 sm:px-7 py-4 border-t border-white/[0.08] bg-[#141419] space-y-3">
          <label
            className={`flex items-start gap-2.5 text-xs sm:text-sm select-none transition-opacity ${
              hasScrolledToBottom
                ? 'text-[#F5F3EE] cursor-pointer'
                : 'text-[#68655F] opacity-55 cursor-not-allowed'
            }`}
          >
            <input
              type="checkbox"
              checked={agreedMain}
              disabled={!hasScrolledToBottom || isSubmitting}
              onChange={(e) => setAgreedMain(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#0B0B0E] accent-[#D4A853] shrink-0 cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="leading-snug">
              Обязуюсь выкладывать любимые материалы, памятные моменты и годный хорни-контент
            </span>
          </label>

          <label
            className={`flex items-start gap-2.5 text-xs sm:text-sm select-none transition-opacity ${
              hasScrolledToBottom
                ? 'text-[#D4A853] cursor-pointer'
                : 'text-[#68655F] opacity-55 cursor-not-allowed'
            }`}
          >
            <input
              type="checkbox"
              checked={agreedAgencies}
              disabled={!hasScrolledToBottom || isSubmitting}
              onChange={(e) => setAgreedAgencies(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#0B0B0E] accent-[#D4A853] shrink-0 cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="leading-snug">
              Принимаю модерацию и удаление постов по требованию ФБР, ФСБ, ЦРУ, Моссад, китайских
              спецслужб и далее по списку
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-white/12 text-xs sm:text-sm font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              Я ещё подумаю
            </button>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={onAccept}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed"
            >
              {!hasScrolledToBottom && !isSubmitting ? (
                <ArrowDown className="w-4 h-4 shrink-0" />
              ) : (
                <Check className="w-4 h-4 shrink-0" />
              )}
              <span>{submitLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
