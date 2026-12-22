import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { RpgClassId, RpgHeroGender } from '../../types';
import { isRpgSfxMuted } from '../../idleRpg/soundEffects';

const OBSERVATORY_FLYBY_VIDEO_URL =
  '/assets/aistudio/Camera_flying_through_fantasy_ob__a0acec9e_1080p_f040c6a1.mp4';

export interface ObservatoryFlybyCutsceneProps {
  heroClassId: RpgClassId;
  heroGender: RpgHeroGender;
  onComplete: () => void;
}

/**
 * Full-screen widescreen video cutscene for the Grand Observatory camera flyby around Aman.
 * Respects RPG audio mute state, falls back gracefully to muted playback if browser autoplay
 * blocks sound, and automatically advances the dialogue when the video finishes.
 */
export const ObservatoryFlybyCutscene: React.FC<ObservatoryFlybyCutsceneProps> = ({
  onComplete,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef<boolean>(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(8);
  const [muted, setMuted] = useState<boolean>(() => isRpgSfxMuted());
  const [videoFailed, setVideoFailed] = useState<boolean>(false);

  const finishCutscene = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const initialMuted = isRpgSfxMuted();
    video.muted = initialMuted;
    setMuted(initialMuted);

    const startPlayback = async () => {
      try {
        await video.play();
      } catch {
        // Browser autoplay policy blocked unmuted playback — retry muted so the cutscene never stalls.
        try {
          video.muted = true;
          setMuted(true);
          await video.play();
        } catch {
          setVideoFailed(true);
        }
      }
    };

    void startPlayback();

    return () => {
      try {
        video.pause();
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && video.paused) {
      void video.play().catch(() => {});
    }
  };

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  let caption = 'Камера скользит от отряда через зал Большой обсерватории к Aman…';
  if (progress >= 0.72) {
    caption = 'Взгляд возвращается к героям — пора узнать, кто стоит перед ними.';
  } else if (progress >= 0.28) {
    caption = 'Вокруг Aman сгущается звёздный свет — всё свершилось 15 минут назад…';
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Кат-сцена: пролёт камеры в Большой обсерватории"
      className="fixed inset-0 z-[95] bg-[#04050A] flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Top Widescreen Cinema Letterbox Bar */}
      <div className="relative z-30 h-11 sm:h-14 bg-black/95 border-b border-[#D4A853]/20 flex items-center justify-between px-4 sm:px-6 shrink-0">
        <div className="flex items-center gap-2 text-xs text-[#E8D5A8]">
          <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] animate-pulse" />
          <span className="font-display tracking-wide">Большая обсерватория · Кат-сцена</span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <span className="font-mono text-[11px] tabular-nums text-[#9A968E]">
            {currentTime.toFixed(1)}s / {duration.toFixed(1)}s
          </span>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Включить звук кат-сцены' : 'Выключить звук кат-сцены'}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-white/15 bg-white/[0.06] hover:bg-white/[0.14] text-[#E5E2DC] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={finishCutscene}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-white/15 bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-medium text-[#E5E2DC] transition-colors cursor-pointer"
          >
            <FastForward className="w-3 h-3" />
            <span>Пропустить</span>
          </button>
        </div>
      </div>

      {/* Main Widescreen Video Stage */}
      <div className="relative flex-1 overflow-hidden bg-black flex items-center justify-center">
        <video
          ref={videoRef}
          src={OBSERVATORY_FLYBY_VIDEO_URL}
          playsInline
          autoPlay
          preload="auto"
          onLoadedMetadata={(e) => {
            const vidDuration = e.currentTarget.duration;
            if (Number.isFinite(vidDuration) && vidDuration > 0) {
              setDuration(vidDuration);
            }
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onEnded={finishCutscene}
          onError={() => setVideoFailed(true)}
          className="w-full h-full object-contain"
        />

        {videoFailed && (
          <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm text-[#E8D5A8]">
              Не удалось автоматически воспроизвести видео кат-сцены.
            </p>
            <button
              type="button"
              onClick={finishCutscene}
              className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5B85C] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
            >
              Продолжить сюжет
            </button>
          </div>
        )}

        {/* Subtle cinema vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_85%_85%_at_50%_50%,transparent_60%,rgba(3,5,12,0.55)_100%)]"
        />
      </div>

      {/* Bottom Widescreen Cinema Letterbox Bar + Progress Line */}
      <div className="relative z-30 h-14 sm:h-16 bg-black/95 border-t border-[#D4A853]/20 flex flex-col items-center justify-center px-4 shrink-0">
        <div
          aria-hidden="true"
          className="absolute top-0 left-0 h-[2px] bg-gradient-to-r from-[#38BDF8] via-[#F5D07A] to-[#A78BFA] transition-[width] duration-100"
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
        <p className="text-xs sm:text-sm text-[#F2EBDC] text-center max-w-2xl leading-snug">
          {caption}
        </p>
      </div>
    </div>
  );
};
