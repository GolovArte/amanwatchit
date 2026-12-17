import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const lower = rawMessage.toLowerCase();
    let friendly = 'Произошла непредвиденная ошибка при загрузке данных.';
    if (
      lower.includes('failed to fetch dynamically imported module') ||
      lower.includes('importing a module script failed') ||
      lower.includes('loading chunk')
    ) {
      friendly =
        'Не удалось загрузить модуль страницы из-за временного ограничения сети или обновления сервера. Подождите пару секунд и нажмите кнопку ниже.';
      return { hasError: true, message: friendly };
    }
    try {
      const parsed = JSON.parse(rawMessage) as { error?: string };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('permission')) {
          friendly = 'Недостаточно прав доступа для выполнения операции. Попробуйте войти снова.';
        } else {
          friendly = parsed.error;
        }
      }
    } catch {
      if (rawMessage && rawMessage.length < 220) {
        friendly = rawMessage;
      }
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0B0E] text-[#F5F3EE] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-white/10 bg-[#141419] p-6 space-y-4">
            <h1 className="font-display text-xl font-semibold text-[#F5F3EE]">
              Что-то пошло не так
            </h1>
            <p className="text-sm text-[#9A968E] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
            >
              Перезагрузить страницу
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
