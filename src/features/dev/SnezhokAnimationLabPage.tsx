import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FlipHorizontal2,
  Loader2,
  MessageSquare,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  MASCOT_BUTTON_PRESS_VARIANTS,
  MASCOT_SPRITE_URLS,
  NEWS_MASCOT_TIMINGS_MS,
  quantizeMsTo24Fps,
  type MascotButtonPressVariant,
  type MascotPhase,
  type MascotSpritePose,
  type MultiplierReactionKind,
} from '../mascot/mascotTypes';
import {
  sampleMascotAnimFrame,
  sampleNewsMascotFrame,
  type MascotAnimFrame,
} from '../mascot/mascotAnimator';
import {
  SnezhokMascotCanvas,
  preloadMascotSprites,
} from '../mascot/SnezhokMascotCanvas';
import {
  SNEZHOK_DEALER_FRAME_URLS,
  SnezhokDealerPortrait,
  type SnezhokDealerAnimState,
} from '../idleRpg/SnezhokDealerPortrait';
import {
  SNEZHOK_DICE_FRAME_URLS,
  SnezhokDicePortrait,
  type SnezhokDiceAnimState,
} from '../idleRpg/SnezhokDicePortrait';
import {
  SNEZHOK_FULL_FRAME_URLS,
  SnezhokFullBodyPortrait,
} from '../idleRpg/SnezhokFullBodyPortrait';
import { SnezhokConcertShow } from '../../components/SnezhokConcertShow';
import { SnezhokWheelRunner } from '../../components/SnezhokWheelRunner';
import { AuctionSnezhokDragTransition } from '../../components/AuctionSnezhokDragTransition';
import type { WheelSpinTelemetry } from '../../components/WheelCanvas';
import {
  downloadAssetsZip,
  downloadSingleAsset,
  extractAssetFilename,
  type AssetDownloadEntry,
} from './zipDownload';
import {
  getUgolyokAssets,
  type UgolyokVersion,
} from './ugolyokAssets';
import {
  UgolyokDealerPortrait,
  UgolyokDicePortrait,
  UgolyokDragTransition,
  UgolyokFullBodyPortrait,
  UgolyokMascotCanvas,
  UgolyokWheelRunner,
  preloadUgolyokMascotSprites,
} from './UgolyokLabWidgets';

type CharacterMode = 'snezhok' | 'ugolyok' | 'both';
type UgolyokVersionMode = 'v2' | 'v1' | 'both';

function getActiveUgolyokVersions(
  charMode: CharacterMode,
  ugolyokVer: UgolyokVersionMode
): UgolyokVersion[] {
  if (charMode === 'snezhok') return [];
  return ugolyokVer === 'both' ? ['v1', 'v2'] : [ugolyokVer];
}

function getUgolyokBadgeName(version: UgolyokVersion): 'Уголёк v1' | 'Уголёк v2' {
  return version === 'v1' ? 'Уголёк v1' : 'Уголёк v2';
}

type LabTab =
  | 'all'
  | 'mascot'
  | 'news'
  | 'full'
  | 'dealer'
  | 'dice'
  | 'maid'
  | 'transitions';

const TAB_ITEMS: readonly { id: LabTab; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'mascot', label: 'Маскот (28)' },
  { id: 'news', label: 'Новости (метла)' },
  { id: 'full', label: 'Слоты / Концерт (9)' },
  { id: 'dealer', label: 'Блэкджек (9)' },
  { id: 'dice', label: 'Кости (8)' },
  { id: 'maid', label: 'Элдория (6)' },
  { id: 'transitions', label: 'Переходы' },
];

const MASCOT_PHASES: readonly { id: MascotPhase; label: string }[] = [
  { id: 'perched_card', label: 'Сидит на карточке' },
  { id: 'rope_descend', label: 'Спуск по верёвке' },
  { id: 'auction_rope_lean', label: 'Упор на кнопку аукциона' },
  { id: 'modal_lean', label: 'Упор на модалку' },
  { id: 'button_press', label: 'Нажатие кнопки' },
  { id: 'lucky_ready', label: 'Готова к рулетке' },
  { id: 'roulette_run', label: 'Бег в рулетке' },
  { id: 'roulette_outcome', label: 'Реакция на множитель' },
];

const OUTCOME_KINDS: readonly { id: MultiplierReactionKind; label: string }[] = [
  { id: 'pitfall_0', label: '×0 (провал)' },
  { id: 'stumble_05', label: '×0.5 (споткнулась)' },
  { id: 'slip_075', label: '×0.75 (поскользнулась)' },
  { id: 'calm_1', label: '×1 (спокойно)' },
  { id: 'hop_2', label: '×2 (прыжок)' },
  { id: 'sign_3', label: '×3 (табличка)' },
  { id: 'sign_4', label: '×4 (джекпот!)' },
];

const DEALER_STATES: readonly SnezhokDealerAnimState[] = [
  'idle',
  'dealing',
  'player_turn',
  'revealing',
  'win',
  'lose',
  'push',
  'bust',
  'blackjack',
  'dealer_bust',
];

const DICE_STATES: readonly SnezhokDiceAnimState[] = [
  'idle',
  'watching_shake',
  'shaking',
  'throwing',
  'player_turn',
  'win',
  'big_win',
  'lose',
  'draw',
];

const SNEZHOK_MAID_WALK_URLS = [
  '/assets/npcs/maid_snezhok_walk_1.webp?v=2',
  '/assets/npcs/maid_snezhok_walk_2.webp?v=2',
  '/assets/npcs/maid_snezhok_walk_3.webp?v=2',
  '/assets/npcs/maid_snezhok_walk_4.webp?v=2',
] as const;

const NEWS_TOTAL_MS =
  NEWS_MASCOT_TIMINGS_MS.walkInMs +
  NEWS_MASCOT_TIMINGS_MS.sweepDurationMs +
  NEWS_MASCOT_TIMINGS_MS.noticeTurnMs +
  1200;

const INITIAL_FRAME: MascotAnimFrame = {
  pose: 'sit_a',
  frameIndex: 0,
  sitLegSwingDeg: 0,
  sitUpperTiltDeg: 0,
  seatAnchorRatio: 0.64,
  bodyOffsetX: 0,
  bodyOffsetY: 0,
  bodyRotateDeg: 0,
  bodyScaleX: 1,
  bodyScaleY: 1,
};

const NEWS_POSES: readonly MascotSpritePose[] = [
  'broom_walk_1',
  'broom_walk_2',
  'broom_walk_3',
  'sweep_1',
  'sweep_2',
  'gaze_normal',
  'gaze_shock',
];

const TRANSITION_POSES: readonly MascotSpritePose[] = [
  'jump_air',
  'crouch',
  'run_1',
  'run_2',
  'run_3',
  'run_4',
  'stumble',
  'fall_panic',
  'pull_1',
  'pull_2',
  'pant_lying',
];

interface SectionDownloadConfig {
  label?: string;
  archiveName: string;
  entries: readonly AssetDownloadEntry[];
  manifest?: Record<string, unknown>;
}

function DownloadZipButton({ config }: { config: SectionDownloadConfig }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState<{ loaded: number; total: number }>({
    loaded: 0,
    total: config.entries.length,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const handleDownload = async () => {
    if (status === 'loading') return;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setErrorMsg(null);
    setStatus('loading');
    setProgress({ loaded: 0, total: config.entries.length });

    try {
      const result = await downloadAssetsZip({
        archiveName: config.archiveName,
        entries: config.entries,
        manifest: config.manifest,
        onProgress: (loaded, total) => setProgress({ loaded, total }),
      });

      if (result.failedLabels.length > 0) {
        setErrorMsg(`Не загружено: ${result.failedLabels.join(', ')}`);
      }
      setStatus('done');
      resetTimerRef.current = window.setTimeout(() => setStatus('idle'), 2400);
    } catch (err) {
      setStatus('error');
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка скачивания');
      resetTimerRef.current = window.setTimeout(() => setStatus('idle'), 3200);
    }
  };

  const buttonText =
    status === 'loading'
      ? `Сборка ${progress.loaded}/${progress.total}...`
      : status === 'done'
        ? 'Архив скачан'
        : status === 'error'
          ? 'Ошибка'
          : `${config.label ?? 'Скачать исходники'} (${config.entries.length})`;

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => {
          void handleDownload();
        }}
        disabled={status === 'loading'}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-60 ${
          status === 'done'
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            : status === 'error'
              ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]'
              : 'border-[#D4A853]/35 bg-[#D4A853]/10 text-[#E5BC6B] hover:bg-[#D4A853]/20 hover:border-[#D4A853]/60'
        }`}
        title={`Скачать ${config.entries.length} исходников и manifest.json в архиве ${config.archiveName}`}
      >
        {status === 'loading' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : status === 'done' ? (
          <Check className="w-3.5 h-3.5" />
        ) : (
          <Download className="w-3.5 h-3.5" />
        )}
        {buttonText}
      </button>
      {errorMsg && <span className="text-[10px] text-[#FCA5A5] max-w-xs text-right">{errorMsg}</span>}
    </div>
  );
}

function SectionHeader({
  title,
  subtitle,
  badge,
  downloads,
}: {
  title: string;
  subtitle: string;
  badge: string;
  downloads: SectionDownloadConfig[];
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">{title}</h2>
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#D4A853] border border-[#D4A853]/30 bg-[#D4A853]/10 px-2 py-0.5 rounded-full">
            {badge}
          </span>
        </div>
        <p className="text-xs text-[#9A968E] mt-1">{subtitle}</p>
      </div>
      <div className="flex flex-wrap items-start justify-end gap-2">
        {downloads.map((cfg) => (
          <DownloadZipButton key={cfg.archiveName} config={cfg} />
        ))}
      </div>
    </div>
  );
}

function SpriteThumbGrid({
  title,
  entries,
  checker = false,
}: {
  title?: string;
  entries: AssetDownloadEntry[];
  checker?: boolean;
}) {
  const [busyLabel, setBusyLabel] = useState<string | null>(null);

  const handleSingleDownload = async (item: AssetDownloadEntry) => {
    setBusyLabel(item.label);
    try {
      await downloadSingleAsset(item);
    } catch {
      // Clear spinner cleanly on error.
    } finally {
      setBusyLabel((prev) => (prev === item.label ? null : prev));
    }
  };

  return (
    <div className="space-y-2">
      {title && <div className="text-xs font-medium text-[#9A968E]">{title}</div>}
      <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9 gap-2.5">
        {entries.map((item) => {
          const filename = item.filename ?? extractAssetFilename(item.url, item.label);
          const isBusy = busyLabel === item.label;
          return (
            <div
              key={`${item.label}:${item.url}`}
              className="group relative rounded-lg border border-white/[0.08] bg-[#0D0D12] overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => {
                  void handleSingleDownload(item);
                }}
                disabled={isBusy}
                title={`Скачать ${filename}`}
                aria-label={`Скачать ${filename}`}
                className="absolute top-1 right-1 z-10 inline-flex items-center justify-center w-6 h-6 rounded-md border border-white/15 bg-[#0B0B0F]/85 text-[#D4D0C8] hover:text-[#D4A853] hover:border-[#D4A853]/60 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
              >
                {isBusy ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Download className="w-3 h-3" />
                )}
              </button>
              <div
                className={`aspect-square flex items-center justify-center p-1.5 ${
                  checker ? 'bg-[radial-gradient(#262632_1px,transparent_1px)] [background-size:10px_10px]' : ''
                }`}
              >
                <img
                  src={item.url}
                  alt={item.label}
                  loading="lazy"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="px-1.5 py-1 border-t border-white/[0.06] bg-[#141419] text-[10px] font-mono text-[#9A968E] truncate text-center">
                {item.label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CharacterLabelBadge({ name }: { name: 'Снежок' | 'Уголёк v1' | 'Уголёк v2' }) {
  const toneClass =
    name === 'Уголёк v2'
      ? 'text-[#FDE68A] border-[#EF4444]/60 bg-[#EF4444]/20'
      : name === 'Уголёк v1'
        ? 'text-[#FCA5A5] border-[#EF4444]/30 bg-[#EF4444]/10'
        : 'text-[#BAE6FD] border-[#38BDF8]/35 bg-[#38BDF8]/10';
  return (
    <span
      className={`font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border whitespace-nowrap ${toneClass}`}
    >
      {name}
    </span>
  );
}

function MascotLabSection({
  charMode,
  ugolyokVer,
}: {
  charMode: CharacterMode;
  ugolyokVer: UgolyokVersionMode;
}) {
  const [phase, setPhase] = useState<MascotPhase>('perched_card');
  const [pressVariant, setPressVariant] = useState<MascotButtonPressVariant>('double_hand');
  const [outcomeKind, setOutcomeKind] = useState<MultiplierReactionKind>('sign_4');
  const [rouletteSpeed, setRouletteSpeed] = useState(0.75);
  const [facingLeft, setFacingLeft] = useState(false);
  const [paused, setPaused] = useState(false);
  const [restartSeq, setRestartSeq] = useState(0);
  const [livePose, setLivePose] = useState<MascotSpritePose>('sit_a');

  const frameRef = useRef<MascotAnimFrame>({ ...INITIAL_FRAME });
  const stageSnezhokRef = useRef<HTMLDivElement | null>(null);
  const stageUgolyokV1Ref = useRef<HTMLDivElement | null>(null);
  const stageUgolyokV2Ref = useRef<HTMLDivElement | null>(null);
  const strideRef = useRef(0);
  const phaseStartRef = useRef(0);
  const lastPoseRef = useRef<MascotSpritePose>('sit_a');

  useEffect(() => {
    preloadMascotSprites();
    preloadUgolyokMascotSprites('v1');
    preloadUgolyokMascotSprites('v2');
  }, []);

  useEffect(() => {
    phaseStartRef.current = performance.now();
  }, [phase, pressVariant, outcomeKind, restartSeq]);

  useEffect(() => {
    let rafId = 0;
    let disposed = false;
    let lastTs = performance.now();

    const loop = (now: number) => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      if (!paused) {
        const steppedNow = quantizeMsTo24Fps(now);
        const elapsedMs = Math.max(0, now - phaseStartRef.current);

        if (phase === 'roulette_run') {
          strideRef.current += dt * (4.5 + rouletteSpeed * 14.5) * 0.5;
        }

        const stompHoldProgress = phase === 'button_press' ? (elapsedMs % 900) / 900 : -1;
        const ropeDescentProgress = phase === 'rope_descend' ? (elapsedMs % 1800) / 1800 : 0;
        const ropeTiltDeg =
          phase === 'rope_descend' ? Math.sin(ropeDescentProgress * Math.PI * 2) * 8 : 0;
        const outcomeElapsedMs = phase === 'roulette_outcome' ? elapsedMs % 4200 : 0;

        const sampled = sampleMascotAnimFrame({
          phase,
          steppedNowMs: steppedNow,
          isJumping: false,
          jumpProgress: 0,
          jumpTiltDeg: 0,
          buttonPressVariant: pressVariant,
          stompHoldProgress,
          clickBounceProgress: -1,
          luckyPerkProgress: -1,
          stridePhase: strideRef.current,
          rouletteSpeed,
          outcomeKind: phase === 'roulette_outcome' ? outcomeKind : null,
          outcomeElapsedMs,
          ropeDescentProgress,
          ropeTiltDeg,
          reducedMotion: false,
        });

        frameRef.current = sampled;
        if (sampled.pose !== lastPoseRef.current) {
          lastPoseRef.current = sampled.pose;
          setLivePose(sampled.pose);
        }

        const tf = `translate3d(${sampled.bodyOffsetX.toFixed(1)}px, ${sampled.bodyOffsetY.toFixed(1)}px, 0) rotate(${sampled.bodyRotateDeg.toFixed(2)}deg) scale(${sampled.bodyScaleX.toFixed(3)}, ${sampled.bodyScaleY.toFixed(3)})`;
        if (stageSnezhokRef.current) stageSnezhokRef.current.style.transform = tf;
        if (stageUgolyokV1Ref.current) stageUgolyokV1Ref.current.style.transform = tf;
        if (stageUgolyokV2Ref.current) stageUgolyokV2Ref.current.style.transform = tf;
      }

      rafId = window.requestAnimationFrame(loop);
    };

    const startLoop = () => {
      if (disposed || rafId !== 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(loop);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startLoop();
      }
    };

    startLoop();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      disposed = true;
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [phase, pressVariant, outcomeKind, rouletteSpeed, paused]);

  const snezhokEntries = (Object.entries(MASCOT_SPRITE_URLS) as [MascotSpritePose, string][]).map(
    ([label, url]) => ({ label, url })
  );

  const showSnezhok = charMode !== 'ugolyok';
  const ugolyokVersions = getActiveUgolyokVersions(charMode, ugolyokVer);
  const actorCount = (showSnezhok ? 1 : 0) + ugolyokVersions.length;
  const spriteSizePx = actorCount >= 3 ? 148 : actorCount === 2 ? 176 : 196;
  const manifest = {
    section: 'mascot',
    fps: 24,
    phases: MASCOT_PHASES.map((p) => p.id),
    button_press_variants: [...MASCOT_BUTTON_PRESS_VARIANTS],
    outcome_kinds: OUTCOME_KINDS.map((o) => o.id),
  };

  const ugolyokEntriesByVer = ugolyokVersions.map((ver) => ({
    ver,
    entries: (Object.entries(getUgolyokAssets(ver).mascot) as [MascotSpritePose, string][]).map(
      ([label, url]) => ({ label, url })
    ),
  }));

  const downloads: SectionDownloadConfig[] = [];
  if (showSnezhok) {
    downloads.push({
      label: actorCount > 1 ? 'Снежок ZIP' : 'Скачать исходники',
      archiveName: 'snezhok-mascot-sprites.zip',
      entries: snezhokEntries,
      manifest: { character: 'snezhok', ...manifest },
    });
  }
  for (const { ver, entries } of ugolyokEntriesByVer) {
    downloads.push({
      label: `Уголёк ${ver} ZIP`,
      archiveName: `ugolyok-${ver}-mascot-sprites.zip`,
      entries,
      manifest: { character: 'ugolyok', version: ver, ...manifest },
    });
  }

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#141419] p-5 space-y-5">
      <SectionHeader
        title="1. Маскот (24 FPS)"
        subtitle="Интерактивный предпросмотр всех фаз и 28 исходных спрайтов."
        badge="MascotCanvas"
        downloads={downloads}
      />

      <div
        className={`grid grid-cols-1 gap-5 ${
          actorCount >= 3
            ? 'lg:grid-cols-[540px_1fr]'
            : actorCount === 2
              ? 'lg:grid-cols-[440px_1fr]'
              : 'lg:grid-cols-[320px_1fr]'
        }`}
      >
        <div className="relative h-80 rounded-xl border border-white/[0.08] bg-[#0B0B0F] flex items-end justify-center gap-3 pb-8 overflow-hidden">
          <div className="absolute top-3 left-3 font-mono text-[11px] text-[#9A968E]">
            pose: <span className="text-[#D4A853]">{livePose}</span>
          </div>
          {showSnezhok && (
            <div className="relative flex flex-col items-center">
              <div className="w-28 h-2 rounded-full bg-white/10 absolute bottom-0" />
              <div ref={stageSnezhokRef} className="will-change-transform origin-bottom">
                <SnezhokMascotCanvas
                  frameRef={frameRef}
                  facingLeft={facingLeft}
                  sizePx={spriteSizePx}
                />
              </div>
              {actorCount > 1 && (
                <div className="absolute -bottom-6">
                  <CharacterLabelBadge name="Снежок" />
                </div>
              )}
            </div>
          )}
          {ugolyokVersions.map((ver) => (
            <div key={ver} className="relative flex flex-col items-center">
              <div className="w-28 h-2 rounded-full bg-white/10 absolute bottom-0" />
              <div
                ref={ver === 'v1' ? stageUgolyokV1Ref : stageUgolyokV2Ref}
                className="will-change-transform origin-bottom"
              >
                <UgolyokMascotCanvas
                  frameRef={frameRef}
                  facingLeft={facingLeft}
                  sizePx={spriteSizePx}
                  version={ver}
                />
              </div>
              <div className="absolute -bottom-6">
                <CharacterLabelBadge name={getUgolyokBadgeName(ver)} />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <div>
            <div className="text-xs font-medium text-[#9A968E] mb-2">Фаза анимации</div>
            <div className="flex flex-wrap gap-1.5">
              {MASCOT_PHASES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPhase(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    phase === item.id
                      ? 'bg-[#D4A853] text-[#0B0B0E] border-[#D4A853]'
                      : 'bg-[#0D0D12] text-[#D4D0C8] border-white/10 hover:border-[#D4A853]/50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {phase === 'button_press' && (
            <div>
              <div className="text-xs font-medium text-[#9A968E] mb-2">Вариант нажатия кнопки</div>
              <div className="flex flex-wrap gap-1.5">
                {MASCOT_BUTTON_PRESS_VARIANTS.map((variant) => (
                  <button
                    key={variant}
                    type="button"
                    onClick={() => setPressVariant(variant)}
                    className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition-colors cursor-pointer ${
                      pressVariant === variant
                        ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]'
                        : 'bg-[#0D0D12] text-[#9A968E] border-white/10 hover:text-[#F5F3EE]'
                    }`}
                  >
                    {variant}
                  </button>
                ))}
              </div>
            </div>
          )}

          {phase === 'roulette_outcome' && (
            <div>
              <div className="text-xs font-medium text-[#9A968E] mb-2">Реакция на множитель</div>
              <div className="flex flex-wrap gap-1.5">
                {OUTCOME_KINDS.map((kind) => (
                  <button
                    key={kind.id}
                    type="button"
                    onClick={() => setOutcomeKind(kind.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                      outcomeKind === kind.id
                        ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]'
                        : 'bg-[#0D0D12] text-[#9A968E] border-white/10 hover:text-[#F5F3EE]'
                    }`}
                  >
                    {kind.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {phase === 'roulette_run' && (
            <label className="block max-w-xs space-y-1.5">
              <div className="flex justify-between text-xs text-[#9A968E]">
                <span>Скорость рулетки</span>
                <span className="font-mono text-[#D4A853]">{rouletteSpeed.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.08}
                max={1}
                step={0.02}
                value={rouletteSpeed}
                onChange={(e) => setRouletteSpeed(Number(e.target.value))}
                className="w-full accent-[#D4A853]"
              />
            </label>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] hover:border-[#D4A853]/60 cursor-pointer"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {paused ? 'Продолжить' : 'Пауза'}
            </button>
            <button
              type="button"
              onClick={() => setFacingLeft((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                facingLeft
                  ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                  : 'border-white/12 bg-[#0D0D12] text-[#F5F3EE]'
              }`}
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              Отразить ({facingLeft ? 'влево' : 'вправо'})
            </button>
            <button
              type="button"
              onClick={() => setRestartSeq((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] hover:border-[#D4A853]/60 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Сначала
            </button>
          </div>
        </div>
      </div>

      {showSnezhok && (
        <SpriteThumbGrid
          title={`Снежок — все кадры маскота (${snezhokEntries.length})`}
          entries={snezhokEntries}
          checker
        />
      )}
      {ugolyokEntriesByVer.map(({ ver, entries }) => (
        <SpriteThumbGrid
          key={ver}
          title={`Уголёк ${ver} — все кадры маскота (${entries.length})`}
          entries={entries}
          checker
        />
      ))}
    </section>
  );
}

function NewsMascotLabSection({
  charMode,
  ugolyokVer,
}: {
  charMode: CharacterMode;
  ugolyokVer: UgolyokVersionMode;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [meta, setMeta] = useState<{ phase: string; pose: string; progress: number }>({
    phase: 'walk_in',
    pose: 'broom_walk_1',
    progress: 0,
  });

  const frameRef = useRef<MascotAnimFrame>({
    ...INITIAL_FRAME,
    pose: 'broom_walk_1',
    seatAnchorRatio: 0.96,
  });
  const actorSnezhokRef = useRef<HTMLDivElement | null>(null);
  const actorUgolyokV1Ref = useRef<HTMLDivElement | null>(null);
  const actorUgolyokV2Ref = useRef<HTMLDivElement | null>(null);
  const elapsedRef = useRef(0);
  const lastMetaRef = useRef('');

  useEffect(() => {
    preloadMascotSprites();
    preloadUgolyokMascotSprites('v1');
    preloadUgolyokMascotSprites('v2');
  }, []);

  useEffect(() => {
    let rafId = 0;
    let disposed = false;
    let lastTs = performance.now();
    let lastUiElapsedUpdateMs = 0;

    const loop = (now: number) => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }
      const dtMs = Math.min(50, Math.max(4, now - lastTs));
      lastTs = now;

      if (playing) {
        elapsedRef.current = (elapsedRef.current + dtMs) % NEWS_TOTAL_MS;
        if (now - lastUiElapsedUpdateMs >= 100) {
          lastUiElapsedUpdateMs = now;
          setElapsedMs(Math.round(elapsedRef.current));
        }
      }

      const sample = sampleNewsMascotFrame(elapsedRef.current, false);
      frameRef.current = sample.frame;

      const xOffset = (1 - sample.walkProgress) * 240;
      const tf = `translate3d(${(xOffset + sample.frame.bodyOffsetX).toFixed(1)}px, ${sample.frame.bodyOffsetY.toFixed(1)}px, 0) rotate(${sample.frame.bodyRotateDeg.toFixed(2)}deg) scale(${sample.frame.bodyScaleX.toFixed(3)}, ${sample.frame.bodyScaleY.toFixed(3)})`;
      if (actorSnezhokRef.current) actorSnezhokRef.current.style.transform = tf;
      if (actorUgolyokV1Ref.current) actorUgolyokV1Ref.current.style.transform = tf;
      if (actorUgolyokV2Ref.current) actorUgolyokV2Ref.current.style.transform = tf;

      const sig = `${sample.phase}:${sample.frame.pose}`;
      if (sig !== lastMetaRef.current) {
        lastMetaRef.current = sig;
        setMeta({
          phase: sample.phase,
          pose: sample.frame.pose,
          progress: sample.walkProgress,
        });
      }

      rafId = window.requestAnimationFrame(loop);
    };

    const startLoop = () => {
      if (disposed || rafId !== 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(loop);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startLoop();
      }
    };

    startLoop();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      disposed = true;
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [playing]);

  const showSnezhok = charMode !== 'ugolyok';
  const ugolyokVersions = getActiveUgolyokVersions(charMode, ugolyokVer);
  const actorCount = (showSnezhok ? 1 : 0) + ugolyokVersions.length;
  const spriteSizePx = actorCount >= 3 ? 136 : actorCount === 2 ? 160 : 184;

  const snezhokNewsEntries: AssetDownloadEntry[] = NEWS_POSES.map((pose) => ({
    label: pose,
    url: MASCOT_SPRITE_URLS[pose],
  }));
  const ugolyokNewsByVer = ugolyokVersions.map((ver) => ({
    ver,
    entries: NEWS_POSES.map((pose) => ({
      label: pose,
      url: getUgolyokAssets(ver).mascot[pose],
    })),
  }));

  const downloads: SectionDownloadConfig[] = [];
  if (showSnezhok) {
    downloads.push({
      label: actorCount > 1 ? 'Снежок ZIP' : 'Скачать исходники',
      archiveName: 'snezhok-news-broom-sprites.zip',
      entries: snezhokNewsEntries,
      manifest: {
        character: 'snezhok',
        section: 'news_broom',
        fps: 24,
        timings_ms: { ...NEWS_MASCOT_TIMINGS_MS },
        poses: [...NEWS_POSES],
      },
    });
  }
  for (const { ver, entries } of ugolyokNewsByVer) {
    downloads.push({
      label: `Уголёк ${ver} ZIP`,
      archiveName: `ugolyok-${ver}-news-broom-sprites.zip`,
      entries,
      manifest: {
        character: 'ugolyok',
        version: ver,
        section: 'news_broom',
        fps: 24,
        timings_ms: { ...NEWS_MASCOT_TIMINGS_MS },
        poses: [...NEWS_POSES],
      },
    });
  }

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#141419] p-5 space-y-4">
      <SectionHeader
        title="2. Лента новостей (хореография с метлой)"
        subtitle="Выход справа → подметание → поворот к посту → удивление."
        badge="sampleNewsMascotFrame"
        downloads={downloads}
      />

      <div className="relative h-64 rounded-xl border border-white/[0.08] bg-[#0B0B0F] overflow-hidden flex items-end justify-center gap-4 pb-5">
        <div className="absolute top-3 left-3 flex flex-wrap gap-3 font-mono text-[11px] text-[#9A968E]">
          <span>
            phase: <span className="text-[#D4A853]">{meta.phase}</span>
          </span>
          <span>
            pose: <span className="text-[#F5F3EE]">{meta.pose}</span>
          </span>
          <span>
            t: <span className="text-[#F5F3EE]">{(elapsedMs / 1000).toFixed(2)}s</span>
          </span>
        </div>
        <div className="absolute left-6 bottom-6 top-12 w-36 rounded-lg border border-dashed border-white/15 bg-white/[0.02] flex items-center justify-center text-[11px] text-[#6E6A63]">
          Пост новостей
        </div>
        {showSnezhok && (
          <div ref={actorSnezhokRef} className="relative will-change-transform origin-bottom">
            <SnezhokMascotCanvas
              frameRef={frameRef}
              facingLeft={true}
              sizePx={spriteSizePx}
            />
            {actorCount > 1 && (
              <div className="text-center -mt-2">
                <CharacterLabelBadge name="Снежок" />
              </div>
            )}
          </div>
        )}
        {ugolyokVersions.map((ver) => (
          <div
            key={ver}
            ref={ver === 'v1' ? actorUgolyokV1Ref : actorUgolyokV2Ref}
            className="relative will-change-transform origin-bottom"
          >
            <UgolyokMascotCanvas
              frameRef={frameRef}
              facingLeft={true}
              sizePx={spriteSizePx}
              version={ver}
            />
            <div className="text-center -mt-2">
              <CharacterLabelBadge name={getUgolyokBadgeName(ver)} />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] cursor-pointer"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {playing ? 'Пауза' : 'Играть'}
        </button>
        <button
          type="button"
          onClick={() => {
            elapsedRef.current = 0;
            setElapsedMs(0);
            setPlaying(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Перезапустить
        </button>
        <input
          type="range"
          min={0}
          max={NEWS_TOTAL_MS}
          step={20}
          value={elapsedMs}
          onChange={(e) => {
            const next = Number(e.target.value);
            elapsedRef.current = next;
            setElapsedMs(next);
          }}
          className="flex-1 min-w-[180px] accent-[#D4A853]"
        />
      </div>

      {showSnezhok && (
        <SpriteThumbGrid
          title={`Снежок — кадры хореографии (${snezhokNewsEntries.length})`}
          entries={snezhokNewsEntries}
          checker
        />
      )}
      {ugolyokNewsByVer.map(({ ver, entries }) => (
        <SpriteThumbGrid
          key={ver}
          title={`Уголёк ${ver} — кадры хореографии (${entries.length})`}
          entries={entries}
          checker
        />
      ))}
    </section>
  );
}

function FullBodyLabSection({
  charMode,
  ugolyokVer,
}: {
  charMode: CharacterMode;
  ugolyokVer: UgolyokVersionMode;
}) {
  const [state, setState] = useState<SnezhokDealerAnimState>('idle');
  const [dancing, setDancing] = useState(false);
  const [danceRoutine, setDanceRoutine] = useState<'tavern' | 'concert50s'>('tavern');
  const [concertOverlay, setConcertOverlay] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [quipSeq, setQuipSeq] = useState(0);
  const [actionSeq, setActionSeq] = useState(0);
  const [danceSeq, setDanceSeq] = useState(0);

  const showSnezhok = charMode !== 'ugolyok';
  const ugolyokVersions = getActiveUgolyokVersions(charMode, ugolyokVer);
  const actorCount = (showSnezhok ? 1 : 0) + ugolyokVersions.length;
  const snezhokEntries = Object.entries(SNEZHOK_FULL_FRAME_URLS).map(([label, url]) => ({
    label,
    url,
  }));
  const ugolyokEntriesByVer = ugolyokVersions.map((ver) => ({
    ver,
    entries: Object.entries(getUgolyokAssets(ver).full).map(([label, url]) => ({
      label,
      url,
    })),
  }));

  const downloads: SectionDownloadConfig[] = [];
  if (showSnezhok) {
    downloads.push({
      label: actorCount > 1 ? 'Снежок ZIP' : 'Скачать исходники',
      archiveName: 'snezhok-fullbody-sprites.zip',
      entries: snezhokEntries,
      manifest: {
        character: 'snezhok',
        section: 'fullbody_slots_concert',
        states: [...DEALER_STATES],
        dance_routines: ['tavern', 'concert50s'],
      },
    });
  }
  for (const { ver, entries } of ugolyokEntriesByVer) {
    downloads.push({
      label: `Уголёк ${ver} ZIP`,
      archiveName: `ugolyok-${ver}-fullbody-sprites.zip`,
      entries,
      manifest: {
        character: 'ugolyok',
        version: ver,
        section: 'fullbody_slots_concert',
        states: [...DEALER_STATES],
        dance_routines: ['tavern', 'concert50s'],
      },
    });
  }

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#141419] p-5 space-y-5">
      <SectionHeader
        title="3. Полноростовые портреты — Слоты и Концерт"
        subtitle="Все эмоции, тавернный танец, 50-секундная концертная хореография и прожекторы."
        badge="FullBodyPortrait"
        downloads={downloads}
      />

      <div
        className={`grid grid-cols-1 gap-5 ${
          actorCount >= 3
            ? 'xl:grid-cols-[700px_1fr]'
            : actorCount === 2
              ? 'lg:grid-cols-[540px_1fr]'
              : 'lg:grid-cols-[360px_1fr]'
        }`}
      >
        <div className="relative h-[420px] rounded-xl border border-white/[0.08] bg-[#0B0B0F] overflow-hidden flex items-end justify-center gap-2 pb-2">
          <SnezhokConcertShow active={concertOverlay} positioning="absolute" hideDancer />
          {showSnezhok && (
            <div
              className={`relative z-10 h-[390px] ${
                actorCount >= 3 ? 'w-[215px]' : actorCount === 2 ? 'w-[245px]' : 'w-[260px]'
              }`}
            >
              <SnezhokFullBodyPortrait
                state={state}
                quipTrigger={quipSeq > 0 ? `full-${quipSeq}` : undefined}
                actionTrigger={actionSeq}
                danceTrigger={danceSeq}
                dancing={dancing}
                danceRoutine={danceRoutine}
                mirrored={mirrored}
                className="w-full h-full"
              />
              {actorCount > 1 && (
                <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20">
                  <CharacterLabelBadge name="Снежок" />
                </div>
              )}
            </div>
          )}
          {ugolyokVersions.map((ver) => (
            <div
              key={ver}
              className={`relative z-10 h-[390px] ${
                actorCount >= 3 ? 'w-[215px]' : actorCount === 2 ? 'w-[245px]' : 'w-[260px]'
              }`}
            >
              <UgolyokFullBodyPortrait
                state={state}
                quipTrigger={quipSeq > 0 ? `full-u-${ver}-${quipSeq}` : undefined}
                actionTrigger={actionSeq}
                danceTrigger={danceSeq}
                dancing={dancing}
                danceRoutine={danceRoutine}
                mirrored={mirrored}
                version={ver}
                className="w-full h-full"
              />
              <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20">
                <CharacterLabelBadge name={getUgolyokBadgeName(ver)} />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <div>
            <div className="text-xs font-medium text-[#9A968E] mb-2">Состояние</div>
            <div className="flex flex-wrap gap-1.5">
              {DEALER_STATES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setDancing(false);
                    setState(s);
                  }}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition-colors cursor-pointer ${
                    !dancing && state === s
                      ? 'bg-[#D4A853] text-[#0B0B0E] border-[#D4A853]'
                      : 'bg-[#0D0D12] text-[#D4D0C8] border-white/10 hover:border-[#D4A853]/50'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setQuipSeq((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] hover:border-[#D4A853]/60 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Реплика (lip-sync)
            </button>
            <button
              type="button"
              onClick={() => setActionSeq((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] hover:border-[#D4A853]/60 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              Экшен-импульс
            </button>
            <button
              type="button"
              onClick={() => {
                setDanceRoutine('tavern');
                setDancing(true);
                setDanceSeq((n) => n + 1);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                dancing && danceRoutine === 'tavern'
                  ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#D4A853]'
                  : 'border-white/12 bg-[#0D0D12] text-[#F5F3EE]'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              Танец таверны
            </button>
            <button
              type="button"
              onClick={() => {
                setDanceRoutine('concert50s');
                setDancing(true);
                setDanceSeq((n) => n + 1);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                dancing && danceRoutine === 'concert50s'
                  ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#D4A853]'
                  : 'border-white/12 bg-[#0D0D12] text-[#F5F3EE]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Концерт 50с
            </button>
            {dancing && (
              <button
                type="button"
                onClick={() => setDancing(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs text-[#FCA5A5] cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                Стоп танец
              </button>
            )}
            <button
              type="button"
              onClick={() => setConcertOverlay((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                concertOverlay
                  ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#D4A853]'
                  : 'border-white/12 bg-[#0D0D12] text-[#F5F3EE]'
              }`}
            >
              Прожекторы: {concertOverlay ? 'вкл' : 'выкл'}
            </button>
            <button
              type="button"
              onClick={() => setMirrored((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] cursor-pointer"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              Зеркало
            </button>
          </div>
        </div>
      </div>

      {showSnezhok && (
        <SpriteThumbGrid title="Снежок — полноростовые кадры (9)" entries={snezhokEntries} checker />
      )}
      {ugolyokEntriesByVer.map(({ ver, entries }) => (
        <SpriteThumbGrid
          key={ver}
          title={`Уголёк ${ver} — полноростовые кадры (9)`}
          entries={entries}
          checker
        />
      ))}
    </section>
  );
}

function DealerLabSection({
  charMode,
  ugolyokVer,
}: {
  charMode: CharacterMode;
  ugolyokVer: UgolyokVersionMode;
}) {
  const [state, setState] = useState<SnezhokDealerAnimState>('idle');
  const [mirrored, setMirrored] = useState(false);
  const [quipSeq, setQuipSeq] = useState(0);
  const [actionSeq, setActionSeq] = useState(0);

  const showSnezhok = charMode !== 'ugolyok';
  const ugolyokVersions = getActiveUgolyokVersions(charMode, ugolyokVer);
  const actorCount = (showSnezhok ? 1 : 0) + ugolyokVersions.length;
  const snezhokEntries = Object.entries(SNEZHOK_DEALER_FRAME_URLS).map(([label, url]) => ({
    label,
    url,
  }));
  const ugolyokEntriesByVer = ugolyokVersions.map((ver) => ({
    ver,
    entries: Object.entries(getUgolyokAssets(ver).dealer).map(([label, url]) => ({
      label,
      url,
    })),
  }));

  const downloads: SectionDownloadConfig[] = [];
  if (showSnezhok) {
    downloads.push({
      label: actorCount > 1 ? 'Снежок ZIP' : 'Скачать исходники',
      archiveName: 'snezhok-blackjack-dealer-sprites.zip',
      entries: snezhokEntries,
      manifest: { character: 'snezhok', section: 'blackjack_dealer', states: [...DEALER_STATES] },
    });
  }
  for (const { ver, entries } of ugolyokEntriesByVer) {
    downloads.push({
      label: `Уголёк ${ver} ZIP`,
      archiveName: `ugolyok-${ver}-blackjack-dealer-sprites.zip`,
      entries,
      manifest: {
        character: 'ugolyok',
        version: ver,
        section: 'blackjack_dealer',
        states: [...DEALER_STATES],
      },
    });
  }

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#141419] p-5 space-y-5">
      <SectionHeader
        title="4. Крупье Блэкджека"
        subtitle="Все 10 состояний, lip-sync, моргание, подмигивания и WebGL-физика волос."
        badge="DealerPortrait"
        downloads={downloads}
      />

      <div
        className={`grid grid-cols-1 gap-5 ${
          actorCount >= 3
            ? 'xl:grid-cols-[700px_1fr]'
            : actorCount === 2
              ? 'lg:grid-cols-[540px_1fr]'
              : 'lg:grid-cols-[340px_1fr]'
        }`}
      >
        <div className="relative h-80 rounded-xl border border-white/[0.08] bg-[#0B0B0F] overflow-hidden flex items-end justify-center gap-2">
          {showSnezhok && (
            <div
              className={`relative ${
                actorCount >= 3
                  ? 'w-[215px] h-[285px]'
                  : actorCount === 2
                    ? 'w-[255px] h-[285px]'
                    : 'w-[290px] h-[290px]'
              }`}
            >
              <SnezhokDealerPortrait
                state={state}
                quipTrigger={quipSeq > 0 ? `dealer-${quipSeq}` : undefined}
                actionTrigger={actionSeq}
                mirrored={mirrored}
                className="w-full h-full"
              />
              {actorCount > 1 && (
                <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20">
                  <CharacterLabelBadge name="Снежок" />
                </div>
              )}
            </div>
          )}
          {ugolyokVersions.map((ver) => (
            <div
              key={ver}
              className={`relative ${
                actorCount >= 3
                  ? 'w-[215px] h-[285px]'
                  : actorCount === 2
                    ? 'w-[255px] h-[285px]'
                    : 'w-[290px] h-[290px]'
              }`}
            >
              <UgolyokDealerPortrait
                state={state}
                quipTrigger={quipSeq > 0 ? `dealer-u-${ver}-${quipSeq}` : undefined}
                actionTrigger={actionSeq}
                mirrored={mirrored}
                version={ver}
                className="w-full h-full"
              />
              <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20">
                <CharacterLabelBadge name={getUgolyokBadgeName(ver)} />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {DEALER_STATES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setState(s)}
                className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition-colors cursor-pointer ${
                  state === s
                    ? 'bg-[#D4A853] text-[#0B0B0E] border-[#D4A853]'
                    : 'bg-[#0D0D12] text-[#D4D0C8] border-white/10 hover:border-[#D4A853]/50'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setQuipSeq((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Реплика
            </button>
            <button
              type="button"
              onClick={() => setActionSeq((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              Раздача / действие
            </button>
            <button
              type="button"
              onClick={() => setMirrored((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] cursor-pointer"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              Зеркало
            </button>
          </div>
        </div>
      </div>

      {showSnezhok && (
        <SpriteThumbGrid title="Снежок — крупье блэкджека (9)" entries={snezhokEntries} checker />
      )}
      {ugolyokEntriesByVer.map(({ ver, entries }) => (
        <SpriteThumbGrid
          key={ver}
          title={`Уголёк ${ver} — крупье блэкджека (9)`}
          entries={entries}
          checker
        />
      ))}
    </section>
  );
}

function DiceLabSection({
  charMode,
  ugolyokVer,
}: {
  charMode: CharacterMode;
  ugolyokVer: UgolyokVersionMode;
}) {
  const [state, setState] = useState<SnezhokDiceAnimState>('idle');
  const [quipSeq, setQuipSeq] = useState(0);
  const [actionSeq, setActionSeq] = useState(0);

  const showSnezhok = charMode !== 'ugolyok';
  const ugolyokVersions = getActiveUgolyokVersions(charMode, ugolyokVer);
  const actorCount = (showSnezhok ? 1 : 0) + ugolyokVersions.length;
  const snezhokEntries = Object.entries(SNEZHOK_DICE_FRAME_URLS).map(([label, url]) => ({
    label,
    url,
  }));
  const ugolyokEntriesByVer = ugolyokVersions.map((ver) => ({
    ver,
    entries: Object.entries(getUgolyokAssets(ver).dice).map(([label, url]) => ({
      label,
      url,
    })),
  }));

  const downloads: SectionDownloadConfig[] = [];
  if (showSnezhok) {
    downloads.push({
      label: actorCount > 1 ? 'Снежок ZIP' : 'Скачать исходники',
      archiveName: 'snezhok-dice-sprites.zip',
      entries: snezhokEntries,
      manifest: { character: 'snezhok', section: 'dice_poker', states: [...DICE_STATES] },
    });
  }
  for (const { ver, entries } of ugolyokEntriesByVer) {
    downloads.push({
      label: `Уголёк ${ver} ZIP`,
      archiveName: `ugolyok-${ver}-dice-sprites.zip`,
      entries,
      manifest: {
        character: 'ugolyok',
        version: ver,
        section: 'dice_poker',
        states: [...DICE_STATES],
      },
    });
  }

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#141419] p-5 space-y-5">
      <SectionHeader
        title="5. Покер на костях"
        subtitle="Все 9 состояний за 3D-столом: тряска кружки, бросок, эмоции победы/поражения."
        badge="DicePortrait"
        downloads={downloads}
      />

      <div
        className={`grid grid-cols-1 gap-5 ${
          actorCount >= 3
            ? 'xl:grid-cols-[700px_1fr]'
            : actorCount === 2
              ? 'lg:grid-cols-[540px_1fr]'
              : 'lg:grid-cols-[340px_1fr]'
        }`}
      >
        <div className="relative h-80 rounded-xl border border-white/[0.08] bg-[#0B0B0F] overflow-hidden flex items-end justify-center gap-2">
          {showSnezhok && (
            <div
              className={`relative ${
                actorCount >= 3
                  ? 'w-[215px] h-[285px]'
                  : actorCount === 2
                    ? 'w-[255px] h-[285px]'
                    : 'w-[290px] h-[290px]'
              }`}
            >
              <SnezhokDicePortrait
                state={state}
                quipTrigger={quipSeq > 0 ? `dice-${quipSeq}` : undefined}
                actionTrigger={actionSeq}
                className="w-full h-full"
              />
              {actorCount > 1 && (
                <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20">
                  <CharacterLabelBadge name="Снежок" />
                </div>
              )}
            </div>
          )}
          {ugolyokVersions.map((ver) => (
            <div
              key={ver}
              className={`relative ${
                actorCount >= 3
                  ? 'w-[215px] h-[285px]'
                  : actorCount === 2
                    ? 'w-[255px] h-[285px]'
                    : 'w-[290px] h-[290px]'
              }`}
            >
              <UgolyokDicePortrait
                state={state}
                quipTrigger={quipSeq > 0 ? `dice-u-${ver}-${quipSeq}` : undefined}
                actionTrigger={actionSeq}
                version={ver}
                className="w-full h-full"
              />
              <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20">
                <CharacterLabelBadge name={getUgolyokBadgeName(ver)} />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {DICE_STATES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setState(s)}
                className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition-colors cursor-pointer ${
                  state === s
                    ? 'bg-[#D4A853] text-[#0B0B0E] border-[#D4A853]'
                    : 'bg-[#0D0D12] text-[#D4D0C8] border-white/10 hover:border-[#D4A853]/50'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setQuipSeq((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Реплика
            </button>
            <button
              type="button"
              onClick={() => setActionSeq((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0D0D12] text-xs text-[#F5F3EE] cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              Действие
            </button>
          </div>
        </div>
      </div>

      {showSnezhok && (
        <SpriteThumbGrid title="Снежок — покер на костях (8)" entries={snezhokEntries} checker />
      )}
      {ugolyokEntriesByVer.map(({ ver, entries }) => (
        <SpriteThumbGrid
          key={ver}
          title={`Уголёк ${ver} — покер на костях (8)`}
          entries={entries}
          checker
        />
      ))}
    </section>
  );
}

function MaidNpcLabSection({
  charMode,
  ugolyokVer,
}: {
  charMode: CharacterMode;
  ugolyokVer: UgolyokVersionMode;
}) {
  const [frameIdx, setFrameIdx] = useState(0);
  const [fps, setFps] = useState(6);

  useEffect(() => {
    let id: number | null = null;
    const startInterval = () => {
      if (id !== null || (typeof document !== 'undefined' && document.hidden)) return;
      id = window.setInterval(() => {
        setFrameIdx((idx) => (idx + 1) % 4);
      }, Math.round(1000 / fps));
    };
    const stopInterval = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        stopInterval();
      } else {
        startInterval();
      }
    };
    startInterval();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopInterval();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fps]);

  const showSnezhok = charMode !== 'ugolyok';
  const ugolyokVersions = getActiveUgolyokVersions(charMode, ugolyokVer);
  const actorCount = (showSnezhok ? 1 : 0) + ugolyokVersions.length;

  const snezhokAll = [
    { label: 'idle', url: '/assets/npcs/maid_snezhok.webp' },
    { label: 'sit', url: '/assets/npcs/maid_snezhok_sit.webp' },
    ...SNEZHOK_MAID_WALK_URLS.map((url, idx) => ({ label: `walk_${idx + 1}`, url })),
  ];
  const ugolyokByVer = ugolyokVersions.map((ver) => {
    const assets = getUgolyokAssets(ver);
    return {
      ver,
      walkUrls: assets.maidWalk,
      entries: [
        { label: 'idle', url: assets.maidIdle },
        { label: 'sit', url: assets.maidSit },
        ...assets.maidWalk.map((url, idx) => ({ label: `walk_${idx + 1}`, url })),
      ],
    };
  });

  const downloads: SectionDownloadConfig[] = [];
  if (showSnezhok) {
    downloads.push({
      label: actorCount > 1 ? 'Снежок ZIP' : 'Скачать исходники',
      archiveName: 'snezhok-maid-npc-sprites.zip',
      entries: snezhokAll,
      manifest: { character: 'snezhok', section: 'eldoria_maid_npc', walk_frames: 4, default_fps: 6 },
    });
  }
  for (const { ver, entries } of ugolyokByVer) {
    downloads.push({
      label: `Уголёк ${ver} ZIP`,
      archiveName: `ugolyok-${ver}-maid-npc-sprites.zip`,
      entries,
      manifest: {
        character: 'ugolyok',
        version: ver,
        section: 'eldoria_maid_npc',
        walk_frames: 4,
        default_fps: 6,
      },
    });
  }

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#141419] p-5 space-y-5">
      <SectionHeader
        title="6. Горничная (Элдория NPC)"
        subtitle="Цикл ходьбы (4 кадра), поза покоя и сидячая поза."
        badge="maid_npc"
        downloads={downloads}
      />

      <div className="flex flex-wrap items-center gap-6">
        {showSnezhok && (
          <div className="flex flex-col items-center gap-2">
            <div className="w-40 h-40 rounded-xl border border-white/[0.08] bg-[#0B0B0F] flex items-center justify-center p-3">
              <img
                src={SNEZHOK_MAID_WALK_URLS[frameIdx]}
                alt={`maid_snezhok_walk_${frameIdx + 1}`}
                className="w-full h-full object-contain [image-rendering:pixelated]"
              />
            </div>
            {actorCount > 1 && <CharacterLabelBadge name="Снежок" />}
          </div>
        )}
        {ugolyokByVer.map(({ ver, walkUrls }) => (
          <div key={ver} className="flex flex-col items-center gap-2">
            <div className="w-40 h-40 rounded-xl border border-white/[0.08] bg-[#0B0B0F] flex items-center justify-center p-3">
              <img
                src={walkUrls[frameIdx]}
                alt={`maid_ugolyok_${ver}_walk_${frameIdx + 1}`}
                className="w-full h-full object-contain [image-rendering:pixelated]"
              />
            </div>
            <CharacterLabelBadge name={getUgolyokBadgeName(ver)} />
          </div>
        ))}
        <label className="space-y-1.5 min-w-[200px]">
          <div className="flex justify-between text-xs text-[#9A968E]">
            <span>Частота кадров ходьбы</span>
            <span className="font-mono text-[#D4A853]">{fps} FPS</span>
          </div>
          <input
            type="range"
            min={2}
            max={16}
            step={1}
            value={fps}
            onChange={(e) => setFps(Number(e.target.value))}
            className="w-full accent-[#D4A853]"
          />
        </label>
      </div>

      {showSnezhok && <SpriteThumbGrid title="Снежок — NPC кадры (6)" entries={snezhokAll} checker />}
      {ugolyokByVer.map(({ ver, entries }) => (
        <SpriteThumbGrid
          key={ver}
          title={`Уголёк ${ver} — NPC кадры (6)`}
          entries={entries}
          checker
        />
      ))}
    </section>
  );
}

function TransitionsLabSection({
  charMode,
  ugolyokVer,
}: {
  charMode: CharacterMode;
  ugolyokVer: UgolyokVersionMode;
}) {
  const [wheelTrigger, setWheelTrigger] = useState(0);
  const [dragActive, setDragActive] = useState<'snezhok' | 'ugolyok_v1' | 'ugolyok_v2' | null>(null);
  const [dragStatus, setDragStatus] = useState('Готово к запуску');
  const wheelRingRef = useRef<HTMLDivElement | null>(null);
  const wheelRingUgolyokV1Ref = useRef<HTMLDivElement | null>(null);
  const wheelRingUgolyokV2Ref = useRef<HTMLDivElement | null>(null);
  const dragStageRef = useRef<HTMLDivElement | null>(null);

  const spinTelemetryRef = useRef<WheelSpinTelemetry>({
    active: false,
    phase: 'idle',
    progress: 0,
    isDecelerating: false,
    speedRatio: 0,
    angularSpeedDegPerMs: 0,
    rotationDeg: 0,
  });

  useEffect(() => {
    if (wheelTrigger <= 0) return;
    let rafId = 0;
    const startTs = performance.now();
    const totalMs = 4600;
    let rotation = 0;
    let lastTs = startTs;

    const tick = (now: number) => {
      const dt = Math.min(50, Math.max(4, now - lastTs));
      lastTs = now;
      const p = Math.min(1, (now - startTs) / totalMs);
      const speedRatio =
        p < 0.25 ? p / 0.25 : p < 0.65 ? 1 : Math.max(0, 1 - (p - 0.65) / 0.35);
      const degPerMs = speedRatio * 0.55;
      rotation += degPerMs * dt;

      spinTelemetryRef.current.active = p < 1;
      spinTelemetryRef.current.phase = p < 1 ? 'phaseA' : 'idle';
      spinTelemetryRef.current.progress = p;
      spinTelemetryRef.current.isDecelerating = p >= 0.65;
      spinTelemetryRef.current.speedRatio = speedRatio;
      spinTelemetryRef.current.angularSpeedDegPerMs = degPerMs;
      spinTelemetryRef.current.rotationDeg = rotation;

      const rotCss = `rotate(${rotation.toFixed(1)}deg)`;
      if (wheelRingRef.current) wheelRingRef.current.style.transform = rotCss;
      if (wheelRingUgolyokV1Ref.current) wheelRingUgolyokV1Ref.current.style.transform = rotCss;
      if (wheelRingUgolyokV2Ref.current) wheelRingUgolyokV2Ref.current.style.transform = rotCss;

      if (p < 1) rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [wheelTrigger]);

  const showSnezhok = charMode !== 'ugolyok';
  const ugolyokVersions = getActiveUgolyokVersions(charMode, ugolyokVer);
  const actorCount = (showSnezhok ? 1 : 0) + ugolyokVersions.length;
  const snezhokTransitionEntries: AssetDownloadEntry[] = TRANSITION_POSES.map((pose) => ({
    label: pose,
    url: MASCOT_SPRITE_URLS[pose],
  }));
  const ugolyokTransitionsByVer = ugolyokVersions.map((ver) => ({
    ver,
    entries: TRANSITION_POSES.map((pose) => ({
      label: pose,
      url: getUgolyokAssets(ver).mascot[pose],
    })),
  }));

  const sceneManifest = {
    section: 'transitions',
    scenes: {
      wheel_runner: {
        poses: ['jump_air', 'crouch', 'run_1', 'run_2', 'run_3', 'run_4', 'stumble', 'fall_panic'],
        approx_duration_ms: 4600,
      },
      auction_drag: {
        poses: ['pull_1', 'pull_2', 'fall_panic', 'pant_lying'],
        total_duration_ms: 5900,
      },
    },
  };

  const downloads: SectionDownloadConfig[] = [];
  if (showSnezhok) {
    downloads.push({
      label: actorCount > 1 ? 'Снежок ZIP' : 'Скачать исходники',
      archiveName: 'snezhok-transitions-sprites.zip',
      entries: snezhokTransitionEntries,
      manifest: { character: 'snezhok', ...sceneManifest },
    });
  }
  for (const { ver, entries } of ugolyokTransitionsByVer) {
    downloads.push({
      label: `Уголёк ${ver} ZIP`,
      archiveName: `ugolyok-${ver}-transitions-sprites.zip`,
      entries,
      manifest: { character: 'ugolyok', version: ver, ...sceneManifest },
    });
  }

  const dragActorLabel =
    dragActive === 'ugolyok_v1'
      ? 'Уголёк v1'
      : dragActive === 'ugolyok_v2'
        ? 'Уголёк v2'
        : 'Снежок';

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#141419] p-5 space-y-5">
      <SectionHeader
        title="7. Спецсцены переходов"
        subtitle="Бег внутри колеса аукциона и перетаскивание окна по канату."
        badge="WheelRunner & DragTransition"
        downloads={downloads}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0F] p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#F5F3EE]">Бег внутри колеса</h3>
              <p className="text-[11px] text-[#9A968E]">
                Прыжок → разгон → спотыкание → вылет (~4.6с).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWheelTrigger((t) => t + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Запустить
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {showSnezhok && (
              <div className="flex flex-col items-center gap-2">
                <div
                  className={`relative rounded-full border-4 border-[#D4A853]/40 bg-[#121218] overflow-hidden ${
                    actorCount >= 3 ? 'w-44 h-44' : actorCount === 2 ? 'w-56 h-56' : 'w-72 h-72'
                  }`}
                >
                  <div
                    ref={wheelRingRef}
                    className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,rgba(212,168,83,0.14)_0deg_45deg,transparent_45deg_90deg,rgba(212,168,83,0.14)_90deg_135deg,transparent_135deg_180deg,rgba(212,168,83,0.14)_180deg_225deg,transparent_225deg_270deg,rgba(212,168,83,0.14)_270deg_315deg,transparent_315deg_360deg)]"
                  />
                  <SnezhokWheelRunner triggerCount={wheelTrigger} spinTelemetryRef={spinTelemetryRef} />
                </div>
                {actorCount > 1 && <CharacterLabelBadge name="Снежок" />}
              </div>
            )}
            {ugolyokVersions.map((ver) => (
              <div key={ver} className="flex flex-col items-center gap-2">
                <div
                  className={`relative rounded-full border-4 border-[#EF4444]/40 bg-[#121218] overflow-hidden ${
                    actorCount >= 3 ? 'w-44 h-44' : actorCount === 2 ? 'w-56 h-56' : 'w-72 h-72'
                  }`}
                >
                  <div
                    ref={ver === 'v1' ? wheelRingUgolyokV1Ref : wheelRingUgolyokV2Ref}
                    className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,rgba(239,68,68,0.14)_0deg_45deg,transparent_45deg_90deg,rgba(239,68,68,0.14)_90deg_135deg,transparent_135deg_180deg,rgba(239,68,68,0.14)_180deg_225deg,transparent_225deg_270deg,rgba(239,68,68,0.14)_270deg_315deg,transparent_315deg_360deg)]"
                  />
                  <UgolyokWheelRunner
                    triggerCount={wheelTrigger}
                    spinTelemetryRef={spinTelemetryRef}
                    version={ver}
                  />
                </div>
                <CharacterLabelBadge name={getUgolyokBadgeName(ver)} />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0F] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#F5F3EE]">
              Перетаскивание модалки по канату
            </h3>
            <p className="text-[11px] text-[#9A968E]">
              Полноэкранная сцена 5.9с: 5 рывков, растягивание окна, падение и одышка.
            </p>
            <p className="text-[11px] font-mono text-[#D4A853] pt-1">{dragStatus}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {showSnezhok && (
              <button
                type="button"
                disabled={dragActive !== null}
                onClick={() => {
                  setDragStatus('Идёт анимация: Снежок...');
                  setDragActive('snezhok');
                }}
                className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {dragActive === 'snezhok' ? 'Воспроизведение...' : 'Запустить (Снежок)'}
              </button>
            )}
            {ugolyokVersions.map((ver) => {
              const key = ver === 'v1' ? 'ugolyok_v1' : 'ugolyok_v2';
              return (
                <button
                  key={ver}
                  type="button"
                  disabled={dragActive !== null}
                  onClick={() => {
                    setDragStatus(`Идёт анимация: Уголёк ${ver}...`);
                    setDragActive(key);
                  }}
                  className={`flex-1 min-w-[150px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer ${
                    ver === 'v2'
                      ? 'bg-[#EF4444] text-white hover:bg-[#F87171]'
                      : 'bg-[#7F1D1D] text-[#FEE2E2] hover:bg-[#991B1B]'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  {dragActive === key ? 'Воспроизведение...' : `Запустить (Уголёк ${ver})`}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {dragActive !== null && (
        <div className="fixed inset-0 z-[120] bg-black/75 flex items-center justify-center p-6">
          <div
            ref={dragStageRef}
            className="w-full max-w-2xl h-96 rounded-2xl border border-[#D4A853]/50 bg-[#141419] flex flex-col items-center justify-center gap-3 p-6 shadow-2xl"
          >
            <span className="font-mono text-xs uppercase tracking-wider text-[#D4A853]">
              Preview Stage · {dragActorLabel}
            </span>
            <p className="text-sm text-[#D4D0C8] text-center">
              Тестовое окно для проверки перетаскивания по канату
            </p>
            <button
              type="button"
              onClick={() => {
                setDragActive(null);
                setDragStatus('Прервано вручную');
              }}
              className="mt-2 px-3 py-1.5 rounded-lg border border-white/15 text-xs text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
            >
              Закрыть
            </button>
          </div>
          {dragActive === 'snezhok' ? (
            <AuctionSnezhokDragTransition
              active={true}
              modalStageRef={dragStageRef}
              onComplete={() => {
                setDragActive(null);
                setDragStatus('Сцена завершена (Снежок)');
              }}
            />
          ) : (
            <UgolyokDragTransition
              active={true}
              modalStageRef={dragStageRef}
              version={dragActive === 'ugolyok_v1' ? 'v1' : 'v2'}
              onComplete={() => {
                const label = dragActive === 'ugolyok_v1' ? 'Уголёк v1' : 'Уголёк v2';
                setDragActive(null);
                setDragStatus(`Сцена завершена (${label})`);
              }}
            />
          )}
        </div>
      )}

      {showSnezhok && (
        <SpriteThumbGrid
          title={`Снежок — спрайты переходов (${snezhokTransitionEntries.length})`}
          entries={snezhokTransitionEntries}
          checker
        />
      )}
      {ugolyokTransitionsByVer.map(({ ver, entries }) => (
        <SpriteThumbGrid
          key={ver}
          title={`Уголёк ${ver} — спрайты переходов (${entries.length})`}
          entries={entries}
          checker
        />
      ))}
    </section>
  );
}

export function SnezhokAnimationLabPage() {
  const [tab, setTab] = useState<LabTab>('all');
  const [charMode, setCharMode] = useState<CharacterMode>('both');
  const [ugolyokVer, setUgolyokVer] = useState<UgolyokVersionMode>('v2');

  const show = (id: Exclude<LabTab, 'all'>) => tab === 'all' || tab === id;

  return (
    <div className="min-h-screen bg-[#0B0B0E] text-[#F5F3EE] px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto space-y-6">
      <header className="space-y-4 border-b border-white/[0.08] pb-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#D4A853] bg-[#D4A853]/10 border border-[#D4A853]/30 px-2.5 py-0.5 rounded-full mb-2">
              Скрытая страница · без ссылки в меню
            </div>
            <h1 className="font-display text-3xl font-semibold text-[#F5F3EE]">
              Лаборатория анимаций: Снежок и Уголёк
            </h1>
            <p className="text-sm text-[#9A968E] mt-1">
              Единый стенд для проверки и скачивания исходников всех 60 спрайтов каждого маскота.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#141419] p-1">
              {(
                [
                  { id: 'both', label: 'Обе (рядом)' },
                  { id: 'snezhok', label: 'Снежок' },
                  { id: 'ugolyok', label: 'Уголёк' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCharMode(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    charMode === opt.id
                      ? opt.id === 'ugolyok'
                        ? 'bg-[#EF4444] text-white'
                        : 'bg-[#D4A853] text-[#0B0B0E]'
                      : 'text-[#9A968E] hover:text-[#F5F3EE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {charMode !== 'snezhok' && (
              <div
                className="inline-flex items-center gap-1 rounded-xl border border-[#EF4444]/30 bg-[#141419] p-1"
                aria-label="Версия спрайтов Уголька"
              >
                {(
                  [
                    { id: 'v2', label: 'Уголёк v2 (HD)' },
                    { id: 'v1', label: 'Уголёк v1' },
                    { id: 'both', label: 'v1 + v2' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setUgolyokVer(opt.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      ugolyokVer === opt.id
                        ? opt.id === 'v1'
                          ? 'bg-[#7F1D1D] text-[#FEE2E2]'
                          : 'bg-[#EF4444] text-white'
                        : 'text-[#9A968E] hover:text-[#F5F3EE]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <nav className="flex flex-wrap gap-1.5" aria-label="Разделы анимаций">
          {TAB_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[#D4A853] text-[#0B0B0E] border-[#D4A853]'
                  : 'bg-[#141419] text-[#9A968E] border-white/10 hover:text-[#F5F3EE]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="space-y-6">
        {show('mascot') && <MascotLabSection charMode={charMode} ugolyokVer={ugolyokVer} />}
        {show('news') && <NewsMascotLabSection charMode={charMode} ugolyokVer={ugolyokVer} />}
        {show('full') && <FullBodyLabSection charMode={charMode} ugolyokVer={ugolyokVer} />}
        {show('dealer') && <DealerLabSection charMode={charMode} ugolyokVer={ugolyokVer} />}
        {show('dice') && <DiceLabSection charMode={charMode} ugolyokVer={ugolyokVer} />}
        {show('maid') && <MaidNpcLabSection charMode={charMode} ugolyokVer={ugolyokVer} />}
        {show('transitions') && <TransitionsLabSection charMode={charMode} ugolyokVer={ugolyokVer} />}
      </div>
    </div>
  );
}
