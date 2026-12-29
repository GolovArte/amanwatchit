import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Award,
  CheckCircle2,
  Coins,
  Film,
  Lock,
  RotateCcw,
  SkipForward,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import { NY_QUEST_BADGE_META, type MascotPresetMeta } from '../../types';
import { UGOLYOK_V2_MAID_IDLE_URL } from '../dev/ugolyokAssets';
import { playQuestReunionFanfare } from './NyQuestProvider';

const MIMIC_ROOM_SCENE_URL =
  '/src/assets/images/eldoria_mimic_page_scene_1798532975772.jpg';
const MIMIC_CHEST_AWAKENED_PNG_URL = '/assets/ny_quest/chest_mimic_awakened.png';

const SNEZHOK_FALL_URL = '/assets/mascot/snezhok_fall_panic.png';
const SNEZHOK_CHEER_URL = '/assets/npcs/snezhok_full_cheer.png';
const SNEZHOK_RUN_1_URL = '/assets/mascot/snezhok_ny_flee_run_1.png';
const SNEZHOK_RUN_2_URL = '/assets/mascot/snezhok_ny_flee_run_2.png';
const SNEZHOK_SHOCK_URL = '/assets/mascot/snezhok_press_double_hand.png';
const SNEZHOK_JUMP_URL = '/assets/mascot/snezhok_jump_air.png';

export const SNEZHOK_ESCAPE_VIDEO_URL = '/assets/aistudio/Generated_video_1_245a99a1.mp4';

type RescueStagePhase =
  | 'chest_locked'
  | 'crowbar_equipped'
  | 'prying'
  | 'bouncing'
  | 'video'
  | 'shatter'
  | 'falling'
  | 'returned';

interface MimicChestRescueStageProps {
  completed: boolean;
  rewardCoins: number;
  homePreset: MascotPresetMeta;
  onUnlockComplete: () => Promise<void> | void;
}

interface GlassShardSpec {
  id: number;
  leftPct: number;
  topPct: number;
  widthPx: number;
  heightPx: number;
  clipPath: string;
  dxMid: string;
  dyMid: string;
  dxEnd: string;
  dyEnd: string;
  rotMid: string;
  rotEnd: string;
  delay: string;
  dur: string;
}

const GLASS_SHARDS: GlassShardSpec[] = [
  { id: 1, leftPct: 42, topPct: 36, widthPx: 140, heightPx: 120, clipPath: 'polygon(12% 0%, 100% 18%, 74% 100%, 0% 72%)', dxMid: '-36px', dyMid: '-42px', dxEnd: '-160px', dyEnd: '115vh', rotMid: '-28deg', rotEnd: '-190deg', delay: '0s', dur: '1.15s' },
  { id: 2, leftPct: 50, topPct: 34, widthPx: 155, heightPx: 130, clipPath: 'polygon(0% 10%, 92% 0%, 100% 84%, 22% 100%)', dxMid: '42px', dyMid: '-48px', dxEnd: '185px', dyEnd: '118vh', rotMid: '32deg', rotEnd: '215deg', delay: '0.02s', dur: '1.18s' },
  { id: 3, leftPct: 34, topPct: 44, widthPx: 165, heightPx: 115, clipPath: 'polygon(0% 24%, 88% 0%, 100% 92%, 18% 100%)', dxMid: '-68px', dyMid: '-16px', dxEnd: '-260px', dyEnd: '112vh', rotMid: '-44deg', rotEnd: '-230deg', delay: '0.03s', dur: '1.22s' },
  { id: 4, leftPct: 58, topPct: 42, widthPx: 170, heightPx: 125, clipPath: 'polygon(8% 0%, 100% 28%, 82% 100%, 0% 78%)', dxMid: '74px', dyMid: '-18px', dxEnd: '270px', dyEnd: '114vh', rotMid: '38deg', rotEnd: '220deg', delay: '0.04s', dur: '1.2s' },
  { id: 5, leftPct: 20, topPct: 24, widthPx: 190, heightPx: 150, clipPath: 'polygon(0% 0%, 100% 14%, 76% 100%, 10% 82%)', dxMid: '-82px', dyMid: '-28px', dxEnd: '-290px', dyEnd: '110vh', rotMid: '-24deg', rotEnd: '-140deg', delay: '0.05s', dur: '1.3s' },
  { id: 6, leftPct: 68, topPct: 22, widthPx: 185, heightPx: 145, clipPath: 'polygon(14% 0%, 100% 6%, 88% 100%, 0% 70%)', dxMid: '88px', dyMid: '-30px', dxEnd: '310px', dyEnd: '112vh', rotMid: '26deg', rotEnd: '160deg', delay: '0.05s', dur: '1.28s' },
  { id: 7, leftPct: 45, topPct: 50, widthPx: 135, heightPx: 135, clipPath: 'polygon(22% 0%, 100% 26%, 68% 100%, 0% 64%)', dxMid: '-18px', dyMid: '16px', dxEnd: '-75px', dyEnd: '120vh', rotMid: '-36deg', rotEnd: '-250deg', delay: '0.01s', dur: '1.08s' },
  { id: 8, leftPct: 53, topPct: 52, widthPx: 145, heightPx: 120, clipPath: 'polygon(0% 14%, 94% 0%, 100% 88%, 16% 100%)', dxMid: '24px', dyMid: '18px', dxEnd: '95px', dyEnd: '122vh', rotMid: '40deg', rotEnd: '240deg', delay: '0.02s', dur: '1.12s' },
  { id: 9, leftPct: 10, topPct: 48, widthPx: 180, heightPx: 165, clipPath: 'polygon(0% 12%, 86% 0%, 100% 78%, 14% 100%)', dxMid: '-65px', dyMid: '12px', dxEnd: '-210px', dyEnd: '105vh', rotMid: '-18deg', rotEnd: '-110deg', delay: '0.08s', dur: '1.35s' },
  { id: 10, leftPct: 76, topPct: 48, widthPx: 190, heightPx: 160, clipPath: 'polygon(12% 0%, 100% 16%, 90% 100%, 0% 82%)', dxMid: '70px', dyMid: '14px', dxEnd: '230px', dyEnd: '108vh', rotMid: '22deg', rotEnd: '130deg', delay: '0.08s', dur: '1.32s' },
  { id: 11, leftPct: 28, topPct: 64, widthPx: 175, heightPx: 135, clipPath: 'polygon(10% 0%, 100% 20%, 80% 100%, 0% 74%)', dxMid: '-52px', dyMid: '28px', dxEnd: '-190px', dyEnd: '100vh', rotMid: '-30deg', rotEnd: '-175deg', delay: '0.06s', dur: '1.22s' },
  { id: 12, leftPct: 62, topPct: 64, widthPx: 175, heightPx: 135, clipPath: 'polygon(0% 18%, 92% 0%, 100% 82%, 18% 100%)', dxMid: '54px', dyMid: '26px', dxEnd: '195px', dyEnd: '102vh', rotMid: '30deg', rotEnd: '185deg', delay: '0.06s', dur: '1.25s' },
  { id: 13, leftPct: 38, topPct: 14, widthPx: 160, heightPx: 115, clipPath: 'polygon(0% 0%, 96% 14%, 72% 100%, 14% 86%)', dxMid: '-30px', dyMid: '-52px', dxEnd: '-120px', dyEnd: '124vh', rotMid: '-22deg', rotEnd: '-150deg', delay: '0.04s', dur: '1.3s' },
  { id: 14, leftPct: 54, topPct: 12, widthPx: 165, heightPx: 120, clipPath: 'polygon(12% 8%, 100% 0%, 84% 100%, 0% 76%)', dxMid: '34px', dyMid: '-56px', dxEnd: '140px', dyEnd: '126vh', rotMid: '26deg', rotEnd: '170deg', delay: '0.04s', dur: '1.32s' },
  { id: 15, leftPct: 48, topPct: 42, widthPx: 95, heightPx: 90, clipPath: 'polygon(50% 0%, 100% 45%, 64% 100%, 0% 60%)', dxMid: '-8px', dyMid: '-32px', dxEnd: '-35px', dyEnd: '128vh', rotMid: '62deg', rotEnd: '320deg', delay: '0s', dur: '1.02s' },
  { id: 16, leftPct: 44, topPct: 46, widthPx: 88, heightPx: 82, clipPath: 'polygon(14% 0%, 100% 34%, 76% 100%, 0% 76%)', dxMid: '28px', dyMid: '-24px', dxEnd: '115px', dyEnd: '126vh', rotMid: '-58deg', rotEnd: '-310deg', delay: '0.01s', dur: '1.05s' },
];

// Synthesized Web Audio SFX helpers (zero external audio dependencies)
function playCrowbarPrySfx(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Metallic clank + lock snap
    const freqs = [290, 520, 960];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 2 ? 'square' : 'sawtooth';
      const t = now + idx * 0.24;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.18);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });

    window.setTimeout(() => void ctx.close().catch(() => {}), 1100);
  } catch {
    // Ignore audio errors
  }
}

function playChestBounceSfx(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [0.05, 0.56, 1.08, 1.56].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + offset;
      osc.frequency.setValueAtTime(140 + i * 16, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.16);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });

    window.setTimeout(() => void ctx.close().catch(() => {}), 2200);
  } catch {
    // Ignore audio errors
  }
}

function playGlassShatterSfx(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // White-noise burst passed through highpass filter for crisp glass crash
    const bufferSize = Math.floor(ctx.sampleRate * 0.7);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.16));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1900, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.28, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    // High crystalline glass shard tinkles
    [2600, 3450, 4120, 2980, 5200, 3820].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, t + 0.16);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });

    window.setTimeout(() => void ctx.close().catch(() => {}), 1400);
  } catch {
    // Ignore audio errors
  }
}

function IronCrowbarSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Forged crimson-and-steel crowbar */}
      <path
        d="M11 53L41 23C45.5 18.5 51.5 17 56 20.5C58 22 57.5 25.5 54.5 26C51.5 26.5 48.5 25.5 46 28L17 57L11 53Z"
        fill="#334155"
        stroke="#0F172A"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M18 46L37 27L41 31L22 50L18 46Z"
        fill="#B91C1C"
        stroke="#0F172A"
        strokeWidth="2"
      />
      {/* Chisel claw tip */}
      <path
        d="M8 56L13 49L18 54L11 59L8 56Z"
        fill="#CBD5E1"
        stroke="#0F172A"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Curved pry hook */}
      <path
        d="M42 22C46 16.5 53 15.5 57.5 19.5C59 20.8 58.2 24 55.2 24.5C52 25 49 23.5 46.5 25.5"
        fill="#E2E8F0"
        stroke="#0F172A"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Specular highlight */}
      <path
        d="M23 44L36 31"
        stroke="#F8FAFC"
        strokeOpacity="0.65"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MimicChestRescueStage({
  completed,
  rewardCoins,
  homePreset,
  onUnlockComplete,
}: MimicChestRescueStageProps) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<RescueStagePhase>('chest_locked');
  const [overlayDismissed, setOverlayDismissed] = useState<boolean>(false);
  const [videoSrc, setVideoSrc] = useState<string>(SNEZHOK_ESCAPE_VIDEO_URL);
  const [videoFallbackActive, setVideoFallbackActive] = useState<boolean>(false);
  const [fallbackBeat, setFallbackBeat] = useState<0 | 1 | 2>(0);
  const [customPreviewName, setCustomPreviewName] = useState<string | null>(null);
  const [badgeError, setBadgeError] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const completionTriggeredRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const triggerShatterAndLanding = useCallback(() => {
    setOverlayDismissed(false);
    setPhase('shatter');
    playGlassShatterSfx();
  }, []);

  // Orchestrate timed phases: prying -> bouncing -> video, and shatter -> falling -> returned
  useEffect(() => {
    if (phase === 'prying') {
      playCrowbarPrySfx();
      const t = window.setTimeout(() => {
        setPhase('bouncing');
      }, prefersReducedMotion ? 350 : 950);
      return () => window.clearTimeout(t);
    }

    if (phase === 'bouncing') {
      playChestBounceSfx();
      const t = window.setTimeout(() => {
        setVideoFallbackActive(false);
        setFallbackBeat(0);
        setPhase('video');
      }, prefersReducedMotion ? 450 : 2050);
      return () => window.clearTimeout(t);
    }

    if (phase === 'shatter') {
      const t = window.setTimeout(() => {
        setPhase('falling');
      }, prefersReducedMotion ? 250 : 620);
      return () => window.clearTimeout(t);
    }

    if (phase === 'falling') {
      const t = window.setTimeout(() => {
        setPhase('returned');
        playQuestReunionFanfare();
        if (!completionTriggeredRef.current) {
          completionTriggeredRef.current = true;
          void onUnlockComplete();
        }
      }, prefersReducedMotion ? 260 : 980);
      return () => window.clearTimeout(t);
    }

    return undefined;
  }, [onUnlockComplete, phase, prefersReducedMotion]);

  // Fallback storyboard timing if the escape video fails to load
  useEffect(() => {
    if (phase !== 'video' || !videoFallbackActive) return;
    setFallbackBeat(0);
    const t1 = window.setTimeout(() => setFallbackBeat(1), prefersReducedMotion ? 250 : 950);
    const t2 = window.setTimeout(() => setFallbackBeat(2), prefersReducedMotion ? 500 : 1900);
    const t3 = window.setTimeout(
      () => triggerShatterAndLanding(),
      prefersReducedMotion ? 850 : 2800
    );
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [phase, prefersReducedMotion, triggerShatterAndLanding, videoFallbackActive]);

  const handleTakeCrowbar = () => {
    if (phase === 'chest_locked') {
      setPhase('crowbar_equipped');
    } else if (phase === 'crowbar_equipped') {
      setPhase('chest_locked');
    }
  };

  const handleUnlockChest = () => {
    if (phase !== 'crowbar_equipped') return;
    completionTriggeredRef.current = false;
    setOverlayDismissed(false);
    setPhase('prying');
  };

  const handleReplay = () => {
    completionTriggeredRef.current = completed;
    setOverlayDismissed(false);
    setVideoFallbackActive(false);
    setFallbackBeat(0);
    setPhase('chest_locked');
  };

  const handleLocalVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setVideoSrc(url);
    setCustomPreviewName(file.name);
    setVideoFallbackActive(false);
  };

  const isOverlayOpen =
    !overlayDismissed && (phase === 'shatter' || phase === 'falling' || phase === 'returned');
  const isAwakenedChest =
    phase === 'bouncing' ||
    phase === 'video' ||
    phase === 'shatter' ||
    phase === 'falling' ||
    phase === 'returned';

  const statusText = useMemo(() => {
    switch (phase) {
      case 'chest_locked':
        return 'Сундук-мимик из Элдории заперт на тяжёлый замок — внутри слышен голос Снежка! Возьми монтировку слева.';
      case 'crowbar_equipped':
        return 'Монтировка в руках! Нажми на замок сундука, чтобы поддеть и разблокировать его.';
      case 'prying':
        return 'Срываем железный замок монтировкой...';
      case 'bouncing':
        return 'Сундук ожил — это настоящий Мимик! Он начинает бешено подпрыгивать!';
      case 'video':
        return 'Снежок вырывается из мимика прямо к экрану!';
      default:
        return 'Снежок выбралась из сундука-мимика и вернулась в клуб!';
    }
  }, [phase]);

  return (
    <>
      <section className="relative rounded-2xl border border-[#D4A853]/40 bg-[#12131B] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
        {/* Stage Header Bar */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#0D0E14]/90 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-[#D4A853]">
              Элдория · Тайная комната с сундуком-мимиком
            </div>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE]">
              Спасение Снежка из сундука
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={handleLocalVideoSelect}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Подключить локальный MP4-ролик для предпросмотра сцены побега"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:bg-white/[0.08] text-xs text-[#C6C2BA] hover:text-[#F5F3EE] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#7DD3FC]" />
              <span>{customPreviewName ? `Видео: ${customPreviewName.slice(0, 18)}` : 'Тест своего видео'}</span>
            </button>
            {phase !== 'chest_locked' && phase !== 'crowbar_equipped' && (
              <button
                type="button"
                onClick={handleReplay}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] text-xs text-[#F5F3EE] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Заново</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive 16:9 Eldoria Vault Viewport */}
        <div className="relative aspect-video w-full bg-[#090A0F] overflow-hidden select-none">
          {/* Base Eldoria chamber backdrop */}
          <img
            src={MIMIC_ROOM_SCENE_URL}
            alt="Тайная комната Элдории с сундуком-мимиком"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
            style={{ imageRendering: 'pixelated' }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#090A0F]/85 via-transparent to-[#090A0F]/35"
          />

          {/* Interactive Chest & Crowbar Layer (hidden while video plays) */}
          {phase !== 'video' && (
            <div className="relative z-10 w-full h-full">
              {/* Muffled Snezhok voice bubble floating neatly above the chest */}
              <div className="pointer-events-none absolute inset-x-4 bottom-[50%] flex justify-center">
                <AnimatePresence mode="wait">
                  {(phase === 'chest_locked' ||
                    phase === 'crowbar_equipped' ||
                    phase === 'bouncing') && (
                    <motion.div
                      key={phase}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                      className="max-w-sm rounded-xl border border-[#D4A853]/45 bg-[#0D0F18]/88 backdrop-blur-[2px] px-4 py-2 text-center shadow-[0_10px_28px_rgba(0,0,0,0.65)]"
                    >
                      <p className="text-xs sm:text-sm font-medium text-[#FDE68A]">
                        {phase === 'bouncing'
                          ? '«А-а-а! Отпусти меня, зубастый ящик!! Сейчас я сама выберусь!»'
                          : phase === 'crowbar_equipped'
                            ? '«Да-да! Поддень замок монтировкой! Он меня проглотил!»'
                            : '«Эй! Кто-нибудь слышит?! Я внутри сундука... это Мимик!»'}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Center Chest Hotspot aligned directly onto the native Eldoria chest on the rug */}
              <div className="absolute left-1/2 bottom-[18.5%] -translate-x-1/2 w-[21.5%] aspect-[1.15/1] flex items-end justify-center">
                {/* Soft rug contact shadow when the awakened mimic jumps */}
                {isAwakenedChest && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute -bottom-1 inset-x-[6%] h-[22%] rounded-full bg-[#09070B]/85 blur-md transition-transform duration-300 ${
                      phase === 'bouncing' ? 'scale-75 opacity-60' : 'scale-100 opacity-85'
                    }`}
                  />
                )}

                {/* Clickable Mimic Chest */}
                <button
                  type="button"
                  onClick={handleUnlockChest}
                  disabled={phase !== 'crowbar_equipped'}
                  aria-label="Разблокировать сундук-мимик монтировкой"
                  className={`relative w-full h-full flex items-end justify-center group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] rounded-xl ${
                    phase === 'crowbar_equipped' ? 'cursor-pointer' : 'cursor-default'
                  } ${phase === 'bouncing' ? 'ny-mimic-bounce-anim' : ''}`}
                >
                  {/* Subtle warm firelight highlight over the room's native chest when crowbar is ready */}
                  {phase === 'crowbar_equipped' && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-2 rounded-2xl bg-[radial-gradient(ellipse_at_center,rgba(212,168,83,0.26)_0%,rgba(212,168,83,0.06)_55%,transparent_75%)] opacity-85 group-hover:opacity-100 transition-opacity"
                    />
                  )}

                  {/* Transparent-background awakened Mimic PNG seamlessly overlays the chest only once unlocked */}
                  {isAwakenedChest && (
                    <img
                      src={MIMIC_CHEST_AWAKENED_PNG_URL}
                      alt="Пробудившийся сундук-мимик из Элдории"
                      referrerPolicy="no-referrer"
                      className="w-[106%] max-w-none h-auto object-contain select-none pointer-events-none"
                      style={{
                        imageRendering: 'pixelated',
                        filter:
                          'sepia(0.14) saturate(1.04) brightness(0.9) drop-shadow(0 12px 16px rgba(0,0,0,0.85))',
                      }}
                    />
                  )}

                  {/* Glowing padlock target indicator right over the room chest's iron padlock */}
                  {phase === 'crowbar_equipped' && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-[18%] flex justify-center">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] px-2.5 py-1 text-[11px] sm:text-xs font-semibold shadow-[0_6px_18px_rgba(212,168,83,0.6)] whitespace-nowrap">
                        <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        <span>Взломать замок</span>
                      </span>
                    </div>
                  )}

                  {/* Animated Crowbar Prying the Padlock */}
                  {phase === 'prying' && (
                    <div className="pointer-events-none absolute -right-4 sm:-right-8 top-1/2 -translate-y-1/2 z-20 ny-crowbar-pry-anim">
                      <IronCrowbarSvg className="w-20 h-20 sm:w-28 sm:h-28 drop-shadow-[0_8px_18px_rgba(0,0,0,0.85)]" />
                    </div>
                  )}
                </button>
              </div>

              {/* Left-side Interactive Crowbar Pickup Tool */}
              {(phase === 'chest_locked' || phase === 'crowbar_equipped') && (
                <div className="absolute left-3 sm:left-6 bottom-4 sm:bottom-6 z-20">
                  <button
                    type="button"
                    onClick={handleTakeCrowbar}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                      phase === 'crowbar_equipped'
                        ? 'border-[#D4A853] bg-[#241C10]/95 shadow-[0_0_26px_rgba(212,168,83,0.35)]'
                        : 'border-white/18 bg-[#12141E]/92 hover:border-[#D4A853]/70 hover:bg-[#1A1C28]'
                    }`}
                  >
                    <IronCrowbarSvg
                      className={`w-10 h-10 sm:w-12 sm:h-12 shrink-0 transition-transform duration-200 ${
                        phase === 'crowbar_equipped' ? '-rotate-12 scale-110' : 'rotate-0'
                      }`}
                    />
                    <div className="pr-1">
                      <div className="text-xs sm:text-sm font-semibold text-[#F5F3EE] whitespace-nowrap">
                        {phase === 'crowbar_equipped' ? 'Монтировка в руках' : 'Взять монтировку'}
                      </div>
                      <div className="text-[11px] text-[#A8A49C] whitespace-nowrap">
                        {phase === 'crowbar_equipped'
                          ? 'Кликни по сундуку'
                          : 'Инструмент для взлома'}
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Preload escape cutscene once crowbar is equipped so transition after bouncing is instant */}
          {(phase === 'crowbar_equipped' || phase === 'prying' || phase === 'bouncing') && (
            <video
              src={videoSrc}
              preload="auto"
              muted
              playsInline
              aria-hidden="true"
              className="hidden"
            />
          )}

          {/* Video Cutscene Phase (between chest bouncing & screen glass shatter) */}
          {phase === 'video' && (
            <div className="absolute inset-0 z-30 bg-[#07080D] flex items-center justify-center">
              {!videoFallbackActive ? (
                <video
                  key={videoSrc}
                  src={videoSrc}
                  autoPlay
                  preload="auto"
                  playsInline
                  onEnded={triggerShatterAndLanding}
                  onError={() => setVideoFallbackActive(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                /* Seamless Choreographed Storyboard Fallback until Omni 1.2 Flash MP4 is uploaded */
                <div className="relative w-full h-full overflow-hidden flex items-center justify-center">
                  <img
                    src={MIMIC_ROOM_SCENE_URL}
                    alt=""
                    aria-hidden="true"
                    className={`absolute inset-0 w-full h-full object-cover transition-transform duration-700 ${
                      fallbackBeat === 0
                        ? 'scale-105'
                        : fallbackBeat === 1
                          ? 'scale-125'
                          : 'scale-150 -rotate-3'
                    }`}
                    style={{ imageRendering: 'pixelated' }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/45" />

                  <motion.div
                    key={fallbackBeat}
                    initial={{ scale: fallbackBeat === 0 ? 0.55 : fallbackBeat === 1 ? 0.9 : 1.35, y: fallbackBeat === 0 ? 40 : 0, opacity: 0.7 }}
                    animate={{
                      scale: fallbackBeat === 0 ? 0.95 : fallbackBeat === 1 ? 1.55 : 2.35,
                      y: fallbackBeat === 0 ? -12 : fallbackBeat === 1 ? 18 : 10,
                      opacity: 1,
                    }}
                    transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                    className="relative z-10 flex flex-col items-center"
                  >
                    <img
                      src={
                        fallbackBeat === 0
                          ? SNEZHOK_JUMP_URL
                          : fallbackBeat === 1
                            ? SNEZHOK_RUN_1_URL
                            : SNEZHOK_SHOCK_URL
                      }
                      alt="Снежок выбегает из мимика прямо к экрану"
                      className="w-36 h-36 sm:w-48 sm:h-48 object-contain drop-shadow-[0_16px_32px_rgba(0,0,0,0.85)]"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  </motion.div>

                  {/* Preload running frame 2 quietly */}
                  <img src={SNEZHOK_RUN_2_URL} alt="" aria-hidden="true" className="hidden" />

                  <div className="absolute bottom-4 inset-x-4 z-20 flex items-center justify-between gap-3">
                    <div className="rounded-lg bg-black/75 border border-white/15 px-3.5 py-2 text-xs sm:text-sm text-[#FDE68A] font-medium">
                      {fallbackBeat === 0 && 'Снежок выбивает крышку мимика изнутри и выпрыгивает!'}
                      {fallbackBeat === 1 && 'Снежок со всех ног бежит прямо на камеру...'}
                      {fallbackBeat === 2 && 'Камера оборачивается — Снежок врезается прямо в стекло экрана!'}
                    </div>
                  </div>
                </div>
              )}

              {/* Subtle Skip Video control */}
              <button
                type="button"
                onClick={triggerShatterAndLanding}
                className="absolute top-3 right-3 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/70 hover:bg-black/90 border border-white/15 text-xs text-[#F5F3EE] transition-colors cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Пропустить</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Action Bar */}
        <div className="px-5 py-4 bg-[#101119] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[#C6C2BA] leading-relaxed max-w-2xl">
            {statusText}
          </p>

          <div className="flex items-center gap-2 shrink-0">
            {phase === 'chest_locked' && (
              <button
                type="button"
                onClick={handleTakeCrowbar}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E4BB6B] text-[#0B0B0E] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Wrench className="w-4 h-4" />
                <span>Взять монтировку</span>
              </button>
            )}
            {phase === 'crowbar_equipped' && (
              <button
                type="button"
                onClick={handleUnlockChest}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E4BB6B] text-[#0B0B0E] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-4 h-4" />
                <span>Разблокировать сундук</span>
              </button>
            )}
            {phase === 'video' && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#7DD3FC]">
                <Film className="w-3.5 h-3.5" />
                <span>Кат-сцена побега</span>
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Full-Viewport Site Glass Shatter & Snezhok Drop-In Overlay */}
      {isOverlayOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Снежок пробила экран и вернулась на сайт"
            className={`fixed inset-0 z-[130] overflow-hidden flex items-center justify-center p-4 ${
              phase === 'shatter' ? 'ny-screen-impact-shake' : ''
            }`}
          >
            {/* Darkened translucent backdrop over the live website */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: phase === 'shatter' ? 0.52 : 0.78 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0 bg-[#06080F] backdrop-blur-[3px]"
            />

            {/* Impact White Flash at exact shatter moment */}
            {phase === 'shatter' && (
              <motion.div
                initial={{ opacity: 0.85 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.38 }}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[#E0F2FE]"
              />
            )}

            {/* Full-screen Spiderweb Cracked Glass SVG */}
            <motion.svg
              viewBox="0 0 1440 900"
              preserveAspectRatio="none"
              aria-hidden="true"
              initial={{ opacity: 1 }}
              animate={{ opacity: phase === 'returned' ? 0.38 : 0.92 }}
              transition={{ duration: 0.9 }}
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              <g stroke="rgba(224,242,254,0.88)" strokeLinecap="round" fill="none">
                {/* Primary radial fracture lines from center impact */}
                <path d="M720 430 L120 40" strokeWidth="3.2" />
                <path d="M720 430 L420 0" strokeWidth="2.6" />
                <path d="M720 430 L860 0" strokeWidth="2.4" />
                <path d="M720 430 L1320 60" strokeWidth="3.0" />
                <path d="M720 430 L1440 370" strokeWidth="2.8" />
                <path d="M720 430 L1390 820" strokeWidth="3.1" />
                <path d="M720 430 L940 900" strokeWidth="2.4" />
                <path d="M720 430 L480 900" strokeWidth="2.5" />
                <path d="M720 430 L40 810" strokeWidth="3.0" />
                <path d="M720 430 L0 390" strokeWidth="2.7" />
                {/* Concentric shatter rings */}
                <path
                  d="M610 370 L700 325 L825 360 L850 465 L765 545 L635 530 L585 445 Z"
                  strokeWidth="2.4"
                />
                <path
                  d="M475 290 L660 205 L915 245 L1035 455 L880 680 L570 675 L410 490 Z"
                  strokeWidth="1.8"
                  strokeOpacity="0.72"
                />
                <path
                  d="M310 185 L620 90 L1060 140 L1245 455 L1030 805 L430 805 L210 510 Z"
                  strokeWidth="1.3"
                  strokeOpacity="0.48"
                />
                {/* Impact crater core */}
                <circle cx="720" cy="430" r="24" fill="rgba(255,255,255,0.22)" strokeWidth="3" />
              </g>
            </motion.svg>

            {/* Falling 3D Glass Shards */}
            {(phase === 'shatter' || phase === 'falling') && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                {GLASS_SHARDS.map((shard) => (
                  <div
                    key={shard.id}
                    className="ny-glass-shard absolute border border-white/45"
                    style={
                      {
                        left: `${shard.leftPct}%`,
                        top: `${shard.topPct}%`,
                        width: `${shard.widthPx}px`,
                        height: `${shard.heightPx}px`,
                        clipPath: shard.clipPath,
                        background:
                          'linear-gradient(135deg, rgba(224,242,254,0.42) 0%, rgba(148,163,184,0.16) 52%, rgba(255,255,255,0.38) 100%)',
                        boxShadow: 'inset 0 0 18px rgba(255,255,255,0.45)',
                        '--shard-dx-mid': shard.dxMid,
                        '--shard-dy-mid': shard.dyMid,
                        '--shard-dx-end': shard.dxEnd,
                        '--shard-dy-end': shard.dyEnd,
                        '--shard-rot-mid': shard.rotMid,
                        '--shard-rot-end': shard.rotEnd,
                        '--shard-delay': shard.delay,
                        '--shard-dur': shard.dur,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
            )}

            {/* Snezhok Falling from Top & Landing Center Screen */}
            {(phase === 'falling' || phase === 'returned') && (
              <div className="relative z-20 flex flex-col items-center max-w-xl w-full text-center">
                <motion.div
                  initial={
                    prefersReducedMotion
                      ? { y: 0, opacity: 1, scale: 1 }
                      : { y: '-68vh', opacity: 0.9, scale: 0.85, rotate: -14 }
                  }
                  animate={
                    phase === 'falling'
                      ? { y: 0, opacity: 1, scale: 1.04, rotate: 0 }
                      : { y: [0, -10, 0], opacity: 1, scale: 1, rotate: 0 }
                  }
                  transition={
                    phase === 'falling'
                      ? {
                          type: 'spring',
                          stiffness: 170,
                          damping: 15,
                          mass: 0.95,
                        }
                      : { duration: 0.55, ease: [0.16, 1, 0.3, 1] }
                  }
                  className="relative flex items-end justify-center gap-4 mb-4"
                >
                  {/* Warm golden celebratory glow behind Snezhok */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(212,168,83,0.34)_0%,rgba(125,211,252,0.16)_45%,transparent_72%)] blur-xl"
                  />

                  <img
                    src={phase === 'falling' ? SNEZHOK_FALL_URL : SNEZHOK_CHEER_URL}
                    alt="Снежок вернулась!"
                    className="relative z-10 w-40 h-40 sm:w-52 sm:h-52 object-contain drop-shadow-[0_18px_36px_rgba(212,168,83,0.45)]"
                    style={{ imageRendering: 'pixelated' }}
                  />

                  {phase === 'returned' && (
                    <motion.img
                      initial={{ opacity: 0, x: 36, scale: 0.85 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      transition={{ duration: 0.45, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                      src={UGOLYOK_V2_MAID_IDLE_URL}
                      alt="Уголёк рада возвращению Снежка"
                      className="relative z-10 w-28 h-28 sm:w-36 sm:h-36 object-contain drop-shadow-[0_14px_28px_rgba(244,63,94,0.35)]"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  )}
                </motion.div>

                {/* Center Screen Return Announcement Card */}
                <AnimatePresence>
                  {phase === 'returned' && (
                    <motion.div
                      initial={{ opacity: 0, y: 20, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      className="w-full rounded-2xl border border-[#D4A853]/55 bg-[#12141E]/96 p-6 sm:p-7 shadow-[0_28px_72px_rgba(0,0,0,0.85)] space-y-5"
                    >
                      <div className="space-y-2">
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34D399]">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Сундук-мимик повержен · Экран пробит!</span>
                        </div>
                        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                          Снежок вернулась на сайт!
                        </h2>
                        <p className="text-sm text-[#C6C2BA] leading-relaxed">
                          «Уф, еле выбралась из этого зубастого сундука — простите за разбитое
                          стекло! Я снова с вами!»
                        </p>
                      </div>

                      {/* Rewards & Preset Restored */}
                      <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-white/10 bg-[#0B0D14]/90 p-4 text-left">
                        <div className="w-16 h-16 rounded-xl border border-[#D4A853]/50 bg-[#141620] overflow-hidden shrink-0 flex items-center justify-center">
                          {!badgeError ? (
                            <img
                              src={NY_QUEST_BADGE_META.imageUrl}
                              alt={NY_QUEST_BADGE_META.title}
                              onError={() => setBadgeError(true)}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Award className="w-8 h-8 text-[#D4A853]" />
                          )}
                        </div>
                        <div className="space-y-1 text-center sm:text-left">
                          <div className="text-sm font-semibold text-[#F5F3EE]">
                            Значок «{NY_QUEST_BADGE_META.title}»
                          </div>
                          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs text-[#A8A49C]">
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#D4A853] font-semibold">
                              <Coins className="w-3.5 h-3.5" />+{rewardCoins} е-баллов
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[#BAE6FD]">
                              <Sparkles className="w-3.5 h-3.5" />
                              Пресет: {homePreset.name}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setOverlayDismissed(true)}
                          className="px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E4BB6B] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Ура! Продолжить
                        </button>
                        <button
                          type="button"
                          onClick={handleReplay}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-sm font-medium text-[#F5F3EE] transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Повторить сцену</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
