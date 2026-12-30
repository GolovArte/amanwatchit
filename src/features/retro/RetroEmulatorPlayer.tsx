import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import {
  PLATFORM_META_BY_NAME,
  buildEmulatorPlayerUrl,
  isEmulatorIframeMessage,
  validateGameRomPath,
  type RetroGameEntry,
} from './emulatorConfig';
import { RetroControlsGuide } from './RetroControlsGuide';
import type { ConnectedGamepadInfo } from './useConnectedGamepads';

export interface RetroEmulatorPlayerProps {
  game: RetroGameEntry;
  gamepads: readonly ConnectedGamepadInfo[];
  onBack: () => void;
}

type PlayerLoadState = 'checking' | 'loading' | 'ready' | 'error';

/**
 * Isolated EmulatorJS console screen.
 * Mounts `/emulator/player.html` inside a dedicated <iframe> only while a game is active,
 * and completely unmounts the <iframe> on exit or restart to release WASM memory and WebAudio.
 */
export const RetroEmulatorPlayer: React.FC<RetroEmulatorPlayerProps> = ({
  game,
  gamepads,
  onBack,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeRespondedRef = useRef(false);

  const [sessionNonce, setSessionNonce] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const romValidation = useMemo(
    () => validateGameRomPath(game.core, game.romPath),
    [game.core, game.romPath]
  );

  const [loadState, setLoadState] = useState<PlayerLoadState>(() =>
    romValidation.ok ? 'checking' : 'error'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    romValidation.ok ? null : romValidation.reason
  );
  const [statusDetail, setStatusDetail] = useState<string>('Проверяем файл игры на сервере…');

  const platformMeta = PLATFORM_META_BY_NAME[game.platform];

  const iframeSrc = useMemo(() => {
    if (!romValidation.ok) return null;
    return buildEmulatorPlayerUrl(game, { sessionNonce });
  }, [game, romValidation.ok, sessionNonce]);

  // Reset status when switching game or restarting
  useEffect(() => {
    if (!romValidation.ok) {
      setLoadState('error');
      setErrorMessage(romValidation.reason);
      return;
    }
    setLoadState('checking');
    setErrorMessage(null);
    setStatusDetail('Проверяем файл игры на сервере…');
  }, [game.id, romValidation, sessionNonce]);

  // Receive status and error updates strictly from our same-origin emulator iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      if (!isEmulatorIframeMessage(event.data)) return;
      iframeRespondedRef.current = true;

      if (event.data.type === 'retro-emulator:status') {
        setLoadState(event.data.status);
        if (event.data.detail) {
          setStatusDetail(event.data.detail);
        }
        if (event.data.status === 'ready') {
          setErrorMessage(null);
          // Focus the iframe so keyboard controls work immediately
          try {
            iframeRef.current?.focus();
          } catch {
            // Ignore focus restrictions
          }
        }
      } else if (event.data.type === 'retro-emulator:error') {
        setLoadState('error');
        setErrorMessage(event.data.message);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Reset iframe response flag on game switch or restart
  useEffect(() => {
    iframeRespondedRef.current = false;
  }, [game.id, sessionNonce]);

  // Watchdog: only trigger if the iframe itself never sends any status message at all
  useEffect(() => {
    if (loadState !== 'checking') return;
    const timer = window.setTimeout(() => {
      if (!iframeRespondedRef.current) {
        setLoadState('error');
        setErrorMessage(
          'Плеер эмулятора (/emulator/player.html) не ответил. Нажмите «Повторить» или обновите страницу.'
        );
      }
    }, 35000);
    return () => window.clearTimeout(timer);
  }, [loadState, game.id, sessionNonce]);

  // Track Fullscreen API state cleanly
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleRestart = useCallback(() => {
    if (!romValidation.ok) return;
    setSessionNonce((prev) => prev + 1);
  }, [romValidation.ok]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      const target = stageRef.current ?? iframeRef.current;
      if (target && typeof target.requestFullscreen === 'function') {
        await target.requestFullscreen();
      }
    } catch {
      // Browser blocked fullscreen or unsupported on iOS Safari — stay gracefully inline
    }
  }, []);

  const handleBack = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onBack();
  }, [onBack]);

  return (
    <div className="space-y-5">
      {/* Console Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E]">
            <span className="font-semibold text-[#D4A853]">{game.platform}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{game.core}</span>
            {typeof game.sizeMB === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{game.sizeMB} МБ</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono uppercase">{platformMeta.expectedExt.replace('.', '')}</span>
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] truncate">
            {game.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-white/12 bg-[#141419] text-xs font-medium text-[#E8E6E0] hover:border-white/25 hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Назад к списку</span>
          </button>

          <button
            type="button"
            onClick={handleRestart}
            disabled={!romValidation.ok}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-white/12 bg-[#141419] text-xs font-medium text-[#E8E6E0] hover:border-[#D4A853]/50 hover:text-[#D4A853] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Перезапустить</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            disabled={loadState === 'error'}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{isFullscreen ? 'Свернуть экран' : 'На весь экран'}</span>
          </button>
        </div>
      </div>

      {/* Isolated Emulator Viewport */}
      <div
        ref={stageRef}
        className={`relative w-full overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B0B0E] shadow-[0_24px_64px_rgba(0,0,0,0.65)] ${
          isFullscreen
            ? 'h-screen rounded-none border-0'
            : 'aspect-[4/3] max-h-[76vh] min-h-[340px] sm:min-h-[460px]'
        }`}
      >
        {iframeSrc && loadState !== 'error' && (
          <iframe
            key={`${game.id}-${sessionNonce}`}
            ref={iframeRef}
            src={iframeSrc}
            title={`Эмулятор: ${game.title}`}
            allow="autoplay; fullscreen; gamepad"
            allowFullScreen
            onError={() => {
              setLoadState('error');
              setErrorMessage(
                'Не удалось открыть изолированный плеер эмулятора (/emulator/player.html).'
              );
            }}
            className="block w-full h-full border-0 bg-[#0B0B0E]"
          />
        )}

        {/* Loading status veil (removed as soon as EmulatorJS signals ready) */}
        {(loadState === 'checking' || loadState === 'loading') && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0B0B0E] px-6 text-center"
          >
            <div className="w-8 h-8 rounded-full border-2 border-[#D4A853]/25 border-t-[#D4A853] animate-spin mb-3" />
            <p className="text-sm font-medium text-[#F5F3EE]">{statusDetail}</p>
            <p className="mt-1 text-xs font-mono text-[#9A968E]">{game.romPath}</p>
          </div>
        )}

        {/* Clear, actionable Russian error screen instead of a blank frame */}
        {loadState === 'error' && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-[#0B0B0E]/95"
          >
            <div className="w-full max-w-lg rounded-xl border border-[#EF4444]/40 bg-[#1A1113] p-6 text-center space-y-4 shadow-2xl">
              <div className="mx-auto w-11 h-11 rounded-full bg-[#EF4444]/15 border border-[#EF4444]/35 flex items-center justify-center text-[#FCA5A5]">
                <AlertTriangle className="w-5 h-5" />
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                  Не удалось загрузить игру
                </h2>
                <p className="text-sm text-[#D4D0C8] leading-relaxed">
                  {errorMessage ??
                    'Файл игры не найден на сервере или не поддерживается выбранным ядром.'}
                </p>
              </div>

              <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/80 px-3 py-2 text-xs font-mono text-[#D4A853] break-all">
                {game.romPath}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {romValidation.ok && (
                  <button
                    type="button"
                    onClick={handleRestart}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Повторить</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-white/12 bg-[#141419] text-xs font-medium text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Назад к списку</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Keyboard + Gamepad API guide */}
      <RetroControlsGuide platform={game.platform} gamepads={gamepads} />
    </div>
  );
};
