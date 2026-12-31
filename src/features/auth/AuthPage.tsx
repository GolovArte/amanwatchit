import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Crown, ShieldCheck, UserPlus, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../../hooks/useModalBackNavigation';
import { useToast } from '../../components/Layout';

const HERO_BACKDROP = '/src/assets/images/cinema_hero_backdrop_1796507280181.webp';

interface AuthPageProps {
  mode: 'login' | 'register' | 'register-premium';
}

export function AuthPage({ mode }: AuthPageProps) {
  const { user, setupStatus, login, register, registerPremium, setupFirstAdmin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const needsAdminSetup = Boolean(setupStatus?.needs_admin_setup);
  const [adminBootstrapMode, setAdminBootstrapMode] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [amanConfirmStep, setAmanConfirmStep] = useState<1 | 2 | null>(null);

  const amanBackdropClose = useBackdropClose(() => setAmanConfirmStep(null));

  useBodyScrollLock(amanConfirmStep !== null);
  useModalBackNavigation(amanConfirmStep !== null, () => setAmanConfirmStep(null));

  useEffect(() => {
    if (amanConfirmStep === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAmanConfirmStep(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [amanConfirmStep]);

  const handleOpenAmanConfirm = (e: React.MouseEvent) => {
    e.preventDefault();
    setAmanConfirmStep(1);
  };

  const isRegisterMode = mode === 'register' || mode === 'register-premium';
  const isPremiumRegister = mode === 'register-premium';

  useEffect(() => {
    if (user && user.terms_accepted !== false) {
      navigate('/catalog', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    if (needsAdminSetup && mode === 'login') {
      setAdminBootstrapMode(true);
    } else {
      setAdminBootstrapMode(false);
    }
  }, [needsAdminSetup, mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (adminBootstrapMode && needsAdminSetup) {
        await setupFirstAdmin(username, password);
        notify('Аккаунт администратора создан. Добро пожаловать!', 'success');
        navigate('/admin', { replace: true });
      } else if (isPremiumRegister) {
        const profile = await registerPremium(username, password);
        if (profile.terms_accepted !== false) {
          notify(
            'Премиум-аккаунт создан! Начислены ежедневные е-баллы, открыт доступ к запуску аукциона.',
            'success'
          );
          navigate('/catalog', { replace: true });
        }
      } else if (mode === 'register') {
        const profile = await register(username, password);
        if (profile.terms_accepted !== false) {
          notify('Регистрация выполнена! Начислен первый ежедневный бонус.', 'success');
          navigate('/catalog', { replace: true });
        }
      } else {
        const profile = await login(username, password);
        if (profile.terms_accepted !== false) {
          notify('С возвращением в Watchlist Wheel', 'success');
          navigate('/catalog', { replace: true });
        }
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError('Не удалось выполнить запрос. Попробуйте ещё раз.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-11rem)] grid grid-cols-1 lg:grid-cols-12 items-stretch rounded-xl overflow-hidden border border-white/15 bg-transparent">
      {/* Left cinematic editorial panel */}
      <div className="relative lg:col-span-7 min-h-[260px] lg:min-h-[580px] flex flex-col justify-end p-8 lg:p-12 overflow-hidden">
        <img
          src={HERO_BACKDROP}
          alt="Тёмный кинозал с тёплым лучом проектора"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0E] via-[#0B0B0E]/65 to-[#0B0B0E]/30" />
        <div className="relative z-10 max-w-xl">
          <p className="text-xs font-medium tracking-wider text-[#D4A853] mb-3">
            Личный киноклуб · Аукцион и Колесо
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#F5F3EE] leading-tight mb-4">
            Выбирайте кино и игры честно — ставками и лудкой
          </h1>
          <p className="text-sm sm:text-base text-[#D4D0C8] leading-relaxed">
            Добавляйте фильмы, сериалы, аниме и игры в каталог, получайте ежедневные е-балы(
            <span className="font-mono tabular-nums text-[#D4A853]">
              +{setupStatus?.daily_coins_amount ?? 10}
            </span>{' '}
            в сутки), инвестируйте в любимые тайтлы, а АМАН собирает и запускает колесо аукциона.
          </p>
        </div>
      </div>

      {/* Right auth form panel */}
      <div className="lg:col-span-5 p-8 lg:p-12 flex flex-col justify-center bg-[#141419]/30 backdrop-blur-md border-t lg:border-t-0 lg:border-l border-white/10">
        {needsAdminSetup && mode === 'login' && (
          <div className="mb-6 p-4 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/[0.07]">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#D4A853] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed text-[#E5DFD3]">
                <p className="font-semibold text-[#F5F3EE] mb-1">
                  Первичная настройка администратора
                </p>
                <p>
                  Администратор ещё не создан. Задайте логин и пароль главного пользователя — после
                  создания эта форма заблокируется автоматически.
                </p>
              </div>
            </div>
          </div>
        )}

        {isPremiumRegister && (
          <div className="mb-6 p-4 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/[0.08]">
            <div className="flex items-start gap-3">
              <Crown className="w-5 h-5 text-[#D4A853] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed text-[#E5DFD3]">
                <p className="font-semibold text-[#D4A853] mb-1">Аман-доступ</p>
                <p>
                  Право формировать лоты и запускать колесо аукциона. Премиум-привилегии по
                  умолчанию отключены и активируются администратором.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="mb-7">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] mb-2">
            {adminBootstrapMode && needsAdminSetup
              ? 'Создать администратора'
              : isPremiumRegister
              ? 'Регистрация Амана'
              : mode === 'register'
              ? 'Регистрация участника'
              : 'Вход в аккаунт'}
          </h2>
          <p className="text-sm text-[#9A968E]">
            {adminBootstrapMode && needsAdminSetup
              ? 'Этот аккаунт получит полные права управления каталогом, пользователями и запуском колеса.'
              : 'Email в качестве логина НЕ ВВОДИТЬ, ваши данные тут никому не нужны. Логин ваше имя на сайте, выбирай красивый.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium text-[#9A968E] mb-1.5">
              Логин
            </label>
            <input
              id="auth-username"
              type="text"
              required
              minLength={3}
              maxLength={32}
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Например, Aman"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B0E]/45 border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] transition-colors"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-[#9A968E] mb-1.5">
              Пароль
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              maxLength={128}
              autoComplete={isRegisterMode || adminBootstrapMode ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Минимум 6 символов"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B0E]/45 border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] transition-colors"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isPremiumRegister && <Crown className="w-4 h-4 shrink-0" />}
            <span>
              {submitting
                ? 'Подождите...'
                : adminBootstrapMode && needsAdminSetup
                ? 'Создать администратора и войти'
                : isPremiumRegister
                ? 'Зарегистрировать Амана'
                : mode === 'register'
                ? 'Зарегистрироваться'
                : 'Войти'}
            </span>
          </button>
        </form>

        {/* Dedicated registration buttons on start page & mode switchers */}
        <div className="mt-6 pt-5 border-t border-white/[0.08] space-y-3">
          {mode === 'login' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Link
                  to="/register"
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-white/15 bg-[#0B0B0E]/45 text-xs font-semibold text-[#F5F3EE] hover:border-white/30 transition-colors text-center"
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0 text-[#9A968E]" />
                  <span>Регистрация</span>
                </Link>

                <Link
                  to="/register-premium"
                  onClick={handleOpenAmanConfirm}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#D4A853]/50 bg-[#D4A853]/12 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853]/20 hover:border-[#D4A853] transition-colors text-center"
                >
                  <Crown className="w-3.5 h-3.5 shrink-0" />
                  <span>Регистрация Амана</span>
                </Link>
              </div>

              {needsAdminSetup && (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => setAdminBootstrapMode((v) => !v)}
                    className="text-xs text-[#9A968E] hover:text-[#D4A853] cursor-pointer"
                  >
                    {adminBootstrapMode ? 'Войти в существующий аккаунт' : 'Вернуться к созданию админа'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#9A968E]">
              <span>
                Уже есть аккаунт?{' '}
                <Link to="/login" className="text-[#D4A853] hover:text-[#E5BC6B] font-medium">
                  Войти
                </Link>
              </span>

              {isPremiumRegister ? (
                <Link to="/register" className="text-[#9A968E] hover:text-[#F5F3EE]">
                  Обычная регистрация
                </Link>
              ) : (
                <Link
                  to="/register-premium"
                  onClick={handleOpenAmanConfirm}
                  className="inline-flex items-center gap-1 text-[#D4A853] hover:text-[#E5BC6B] font-medium"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Регистрация Амана</span>
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Two-step Aman verification modal */}
      {amanConfirmStep !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="aman-confirm-modal-title"
          {...amanBackdropClose}
        >
          <div
            className="relative w-full max-w-md rounded-2xl border border-[#D4A853]/35 bg-[#141419] p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setAmanConfirmStep(null)}
              aria-label="Закрыть окно"
              className="absolute top-4 right-4 p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3.5 pr-7">
              <div className="w-10 h-10 rounded-xl border border-[#D4A853]/40 bg-[#D4A853]/12 flex items-center justify-center shrink-0">
                <Crown className="w-5 h-5 text-[#D4A853]" />
              </div>
              <div className="min-w-0 pt-1">
                <h3
                  id="aman-confirm-modal-title"
                  className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] leading-snug"
                >
                  {amanConfirmStep === 1 ? 'Вы точно аман?' : 'Вы точно-точно Аман?'}
                </h3>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setAmanConfirmStep(null)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-lg border border-white/12 bg-[#0B0B0E]/70 text-xs font-semibold text-[#F5F3EE] hover:border-white/30 transition-colors cursor-pointer"
              >
                {amanConfirmStep === 1 ? 'Нет, я не Аман' : 'Нет, точно не Аман'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (amanConfirmStep === 1) {
                    setAmanConfirmStep(2);
                  } else {
                    setAmanConfirmStep(null);
                    navigate('/register-premium');
                  }
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {amanConfirmStep === 1 ? 'Да, я точно Аман' : 'Да, я точно-точно Аман'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
