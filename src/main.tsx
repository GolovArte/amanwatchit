import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __WW_BOOTED__?: boolean;
    __WW_SHOW_BOOT_ERROR__?: (title: string, detail: string) => void;
  }
}

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Не найден корневой элемент #root.');
  }
  createRoot(rootEl).render(<App />);
  window.__WW_BOOTED__ = true;
} catch (err) {
  const message = err instanceof Error ? err.message : String(err ?? '');
  console.error('[boot]', err);
  window.__WW_SHOW_BOOT_ERROR__?.(
    'Ошибка запуска приложения',
    message || 'Попробуйте перезагрузить страницу.'
  );
}
