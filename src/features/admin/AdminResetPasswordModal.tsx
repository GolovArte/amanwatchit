import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw, X } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import type { AdminPasswordResetResponseDTO, UserDTO } from '../../types';

interface AdminResetPasswordModalProps {
  user: UserDTO;
  onClose: () => void;
}

export function AdminResetPasswordModal({ user, onClose }: AdminResetPasswordModalProps) {
  const { notify } = useToast();
  const [mode, setMode] = useState<'auto' | 'custom'>('auto');
  const [customPassword, setCustomPassword] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<AdminPasswordResetResponseDTO | null>(null);

  const resetMutation = useMutation({
    mutationFn: (passwordToSet?: string) => api.resetAdminUserPassword(user.id, passwordToSet),
    onSuccess: (data) => {
      setResult(data);
      setCustomPassword('');
      notify(`Пароль для ${data.user.username} успешно сброшен.`, 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось сбросить пароль.', 'error');
    },
  });

  const handleClose = () => {
    if (resetMutation.isPending) return;
    setResult(null);
    setCustomPassword('');
    onClose();
  };

  const backdropClose = useBackdropClose(handleClose, resetMutation.isPending);

  const isCustomValid = customPassword.length >= 6 && customPassword.length <= 128;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'custom') {
      if (!isCustomValid) return;
      resetMutation.mutate(customPassword);
    } else {
      resetMutation.mutate(undefined);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.temporary_password);
      setCopied(true);
      notify('Новый пароль скопирован в буфер обмена.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Не удалось скопировать автоматически — выделите пароль вручную.', 'info');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-password-modal-title"
      {...backdropClose}
    >
      <div className="w-full max-w-md rounded-xl border border-white/[0.1] bg-[#141419] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/12 text-[#D4A853] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="reset-password-modal-title"
                className="text-sm font-semibold text-[#F5F3EE] truncate"
              >
                Сброс пароля
              </h3>
              <p className="text-xs text-[#9A968E] truncate">Пользователь: {user.username}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={resetMutation.isPending}
            aria-label="Закрыть окно сброса пароля"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {result ? (
          <div className="p-5 space-y-4">
            <div className="rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/[0.07] px-3.5 py-2.5 text-xs text-[#86EFAC]">
              Пароль обновлён. Активных сессий завершено:{' '}
              <span className="font-mono font-semibold tabular-nums">{result.revoked_sessions}</span>.
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs text-[#9A968E]">
                Новый пароль (передайте его пользователю лично):
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={result.temporary_password}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Новый временный пароль"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0B0B0E] border border-[#D4A853]/40 font-mono text-sm tracking-wide text-[#F5F3EE] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Скопировано</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Копировать</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-[#6E6A63]">
                После закрытия окна этот пароль больше не будет показан.
              </p>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:bg-white/[0.06] cursor-pointer transition-colors"
              >
                Готово
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#0B0B0E] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMode('auto')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'auto'
                    ? 'bg-[#D4A853] text-[#0B0B0E]'
                    : 'text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                Случайный пароль
              </button>
              <button
                type="button"
                onClick={() => setMode('custom')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'custom'
                    ? 'bg-[#D4A853] text-[#0B0B0E]'
                    : 'text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                Задать вручную
              </button>
            </div>

            {mode === 'auto' ? (
              <p className="text-xs text-[#9A968E] leading-relaxed">
                Сервер сгенерирует случайный 12-значный пароль без похожих символов (0/O, 1/l/I) и
                покажет его один раз сразу после сброса.
              </p>
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-reset-custom-password"
                  className="block text-xs font-medium text-[#9A968E]"
                >
                  Новый пароль (от 6 до 128 символов)
                </label>
                <div className="relative">
                  <input
                    id="admin-reset-custom-password"
                    type={showCustom ? 'text' : 'password'}
                    minLength={6}
                    maxLength={128}
                    required
                    autoComplete="new-password"
                    value={customPassword}
                    onChange={(e) => setCustomPassword(e.target.value)}
                    placeholder="Введите новый пароль..."
                    className="w-full px-3 py-2 pr-10 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#6E6A63] focus:border-[#D4A853] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCustom((prev) => !prev)}
                    aria-label={showCustom ? 'Скрыть пароль' : 'Показать пароль'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                  >
                    {showCustom ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <p className="rounded-lg border border-[#EAB308]/25 bg-[#EAB308]/[0.06] px-3 py-2 text-[11px] text-[#FDE68A]">
              Все текущие сессии пользователя будут немедленно завершены — ему потребуется войти заново.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                disabled={resetMutation.isPending}
                className="px-3.5 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer disabled:opacity-50"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={resetMutation.isPending || (mode === 'custom' && !isCustomValid)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-xs font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resetMutation.isPending ? 'animate-spin' : ''}`} />
                <span>{resetMutation.isPending ? 'Сбрасываем...' : 'Сбросить пароль'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
