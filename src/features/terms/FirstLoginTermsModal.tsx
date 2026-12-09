import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, Check, LogOut, ScrollText } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useToast } from '../../components/Layout';
import { TermsContent } from './TermsContent';

export function FirstLoginTermsModal() {
  const { user, acceptTerms, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const isOpen = Boolean(user && user.terms_accepted === false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [check1, setCheck1] = useState(false);
  const [check2, setCheck2] = useState(false);
  const [check3, setCheck3] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useBodyScrollLock(isOpen);

  // Reset checklist state when modal opens for a user
  useEffect(() => {
    if (!isOpen) return;
    setHasScrolledToBottom(false);
    setScrollProgress(0);
    setCheck1(false);
    setCheck2(false);
    setCheck3(false);
    setError(null);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [isOpen, user?.id]);

  const checkScrollPosition = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 16) {
      setScrollProgress(100);
      setHasScrolledToBottom(true);
      return;
    }
    const pct = Math.min(100, Math.max(0, Math.round((el.scrollTop / maxScroll) * 100)));
    setScrollProgress(pct);
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 24) {
      setHasScrolledToBottom(true);
      setScrollProgress(100);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const raf = window.requestAnimationFrame(checkScrollPosition);
    window.addEventListener('resize', checkScrollPosition);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', checkScrollPosition);
    };
  }, [isOpen, checkScrollPosition]);

  if (!isOpen) return null;

  const canAccept = hasScrolledToBottom && check1 && check2 && check3 && !submitting;

  const handleToggleCheck1 = (checked: boolean) => {
    setCheck1(checked);
    if (!checked) {
      setCheck2(false);
      setCheck3(false);
    }
  };

  const handleToggleCheck2 = (checked: boolean) => {
    setCheck2(checked);
    if (!checked) {
      setCheck3(false);
    }
  };

  const handleAccept = async () => {
    if (!canAccept) return;
    setError(null);
    setSubmitting(true);
    try {
      await acceptTerms();
      notify('Пользовательское соглашение принято. Добро пожаловать!', 'success');
      navigate('/catalog', { replace: true });
    } catch {
      setError('Не удалось сохранить подтверждение. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-login-terms-title"
    >
      <div className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl border border-[#D4A853]/35 bg-[#141419] shadow-2xl overflow-hidden">
        {/* Pinned reading progress bar */}
        <div className="shrink-0 h-1.5 w-full bg-white/[0.07] overflow-hidden">
          <div
            className="h-full bg-[#D4A853] transition-[width] duration-150 ease-out"
            style={{ width: `${hasScrolledToBottom ? 100 : scrollProgress}%` }}
          />
        </div>

        {/* Scrollable header + terms body */}
        <div
          ref={scrollRef}
          onScroll={checkScrollPosition}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#0B0B0E]/60"
        >
          <div className="px-5 sm:px-7 py-4 border-b border-white/[0.08] bg-[#141419]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl border border-[#D4A853]/40 bg-[#D4A853]/12 flex items-center justify-center shrink-0">
                <ScrollText className="w-4 h-4 text-[#D4A853]" />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="first-login-terms-title"
                  className="font-display text-base sm:text-xl font-semibold text-[#F5F3EE] leading-snug"
                >
                  Пользовательское соглашение
                </h2>
                <p className="text-xs text-[#9A968E] leading-snug">
                  Обязательное ознакомление при первом входе
                </p>
              </div>
            </div>
          </div>

          <div className="px-5 sm:px-7 py-5">
            <TermsContent />
          </div>
        </div>

        {/* Sticky acceptance controls footer */}
        <div className="shrink-0 px-5 sm:px-7 py-4 border-t border-white/[0.08] bg-[#141419] space-y-3">
          {!hasScrolledToBottom && (
            <div className="flex items-center gap-2 text-xs text-[#D4A853]">
              <ArrowDown className="w-3.5 h-3.5 shrink-0 animate-bounce" />
              <span>Пролистайте соглашение до конца, чтобы активировать галочку принятия</span>
            </div>
          )}

          <div className="space-y-2.5">
            {/* Checkbox 1: unlocked once scrolled to bottom */}
            <label
              className={`flex items-start gap-2.5 text-xs sm:text-sm select-none transition-opacity ${
                hasScrolledToBottom
                  ? 'text-[#F5F3EE] cursor-pointer'
                  : 'text-[#68655F] opacity-55 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={check1}
                disabled={!hasScrolledToBottom || submitting}
                onChange={(e) => handleToggleCheck1(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#0B0B0E] accent-[#D4A853] shrink-0 cursor-pointer disabled:cursor-not-allowed"
              />
              <span className="leading-snug">
                Я прочитал(а) и принимаю условия Пользовательского соглашения
              </span>
            </label>

            {/* Checkbox 2: appears after Checkbox 1 is checked */}
            <AnimatePresence initial={false}>
              {check1 && (
                <motion.label
                  key="terms-check-2"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-start gap-2.5 text-xs sm:text-sm text-[#F5F3EE] select-none cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={check2}
                    disabled={submitting}
                    onChange={(e) => handleToggleCheck2(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#0B0B0E] accent-[#D4A853] shrink-0 cursor-pointer"
                  />
                  <span className="leading-snug">
                    Я точно-точно прочитал(а) всё до конца и осознаю, что обратного пути нет
                  </span>
                </motion.label>
              )}

              {/* Checkbox 3: appears after Checkbox 2 is checked */}
              {check1 && check2 && (
                <motion.label
                  key="terms-check-3"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-start gap-2.5 text-xs sm:text-sm text-[#D4A853] select-none cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={check3}
                    disabled={submitting}
                    onChange={(e) => setCheck3(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#0B0B0E] accent-[#D4A853] shrink-0 cursor-pointer"
                  />
                  <span className="leading-snug font-medium">
                    Клянусь вкладывать е-баллы, оценивать тайтлы и в случае претензий жаловаться в
                    Спортлото
                  </span>
                </motion.label>
              )}
            </AnimatePresence>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleLogout}
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/10 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Выйти</span>
            </button>

            <button
              type="button"
              disabled={!canAccept}
              onClick={handleAccept}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs sm:text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{submitting ? 'Сохраняем...' : 'Принять'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
