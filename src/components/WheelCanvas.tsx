import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Flame, Play, RotateCcw, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  getAuctionModeDefinition,
  isFinalSpinResult,
  type AuctionType,
  type SpinStepResultDTO,
} from '../types';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../hooks/useModalBackNavigation';
import {
  installWheelAudioGestureUnlock,
  playWheelCreakyTickSound,
  playWheelEliminationSound,
  playWheelSpinStartSound,
  playWheelTickSound,
  playWheelVictorySound,
  readWheelSoundMuted,
  saveWheelSoundMuted,
  syncWheelMasterMute,
  unlockWheelAudio,
} from '../utils/wheelAudio';
import { PosterImage } from './PosterImage';
import { GodzillaWinnerWave } from './GodzillaWinnerWave';

const SECTOR_PALETTE = [
  '#2C2419', // warm dark bronze
  '#1C252E', // cinema midnight slate
  '#2E1C21', // velvet burgundy
  '#1D2923', // deep forest noir
  '#272030', // dusk plum
  '#2C281C', // antique brass shadow
  '#1A262B', // petrol night
  '#30201B', // espresso mahogany
];

const WHEEL_CENTER_GIF_URL = '/assets/aistudio/tumblr_o3feysF2Fy1udh5n8o1_500_fee18979.gif';

export interface WheelSectorInput {
  lot_id: number;
  title_name: string;
  effective_weight: number;
  probability: number;
  win_probability?: number;
  lot_effective_weight?: number;
  start_angle?: number;
  end_angle?: number;
}

export const DEFAULT_SPIN_DURATION_SEC = 6;
export const MIN_SPIN_DURATION_SEC = 2;
export const MAX_SPIN_DURATION_SEC = 120;
export const SPIN_DURATION_STORAGE_KEY = 'ww_wheel_spin_duration_sec';

export function clampSpinDurationSec(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SPIN_DURATION_SEC;
  return Math.min(MAX_SPIN_DURATION_SEC, Math.max(MIN_SPIN_DURATION_SEC, Math.round(value)));
}

export function readSavedSpinDurationSec(): number {
  try {
    const raw = window.localStorage.getItem(SPIN_DURATION_STORAGE_KEY);
    if (!raw) return DEFAULT_SPIN_DURATION_SEC;
    return clampSpinDurationSec(Number(raw));
  } catch {
    return DEFAULT_SPIN_DURATION_SEC;
  }
}

export function saveSpinDurationSec(sec: number): void {
  try {
    window.localStorage.setItem(SPIN_DURATION_STORAGE_KEY, String(clampSpinDurationSec(sec)));
  } catch {
    // ignore storage errors in restricted environments
  }
}

export interface WheelSpinPlan {
  durationSec: number;
  durationMs: number;
  extraTurns: number;
  accelEnd: number;
  cruiseEnd: number;
}

/**
 * Computes an adaptive spin plan for a given duration in seconds:
 * - Phase 1 [0, accelEnd]: smooth zero-jerk acceleration (sin^2 ramp)
 * - Phase 2 [accelEnd, cruiseEnd]: brisk full-speed rotation (~2 rev/s) so sectors blur and outcome stays hidden
 * - Phase 3 [cruiseEnd, 1]: smooth zero-jerk deceleration ((1-s)^2*(1+2s) velocity decay)
 * Scales full revolutions proportionally to duration so peak speed stays physically consistent.
 */
export function computeWheelSpinPlan(durationSec: number): WheelSpinPlan {
  const safeSec = clampSpinDurationSec(durationSec);
  const accelSec = Math.min(safeSec * 0.22, 2.5);
  const decelSec = Math.min(safeSec * 0.58, 12.0);
  const accelEnd = accelSec / safeSec;
  const decelSpan = decelSec / safeSec;
  const cruiseEnd = Math.max(accelEnd, 1 - decelSpan);

  // Normalized area under the 3-phase velocity profile: 0.5*a + (b - a) + 0.5*d = 1 - (a + d)/2
  const velocityArea = 1 - (accelEnd + decelSpan) / 2;
  const targetPeakRevPerSec = 2.0;
  const extraTurns = Math.max(3, Math.round(velocityArea * safeSec * targetPeakRevPerSec));

  return {
    durationSec: safeSec,
    durationMs: safeSec * 1000,
    extraTurns,
    accelEnd,
    cruiseEnd,
  };
}

/**
 * Evaluates normalized angular progress E(u) in [0, 1] for normalized time u in [0, 1].
 * Guaranteed C^1 smooth with E(0) = 0, E(1) = 1, E'(0) = 0, E'(1) = 0, and strictly increasing.
 */
export function evaluateWheelSpinProgress(progress: number, durationSec: number): number {
  const u = Math.min(1, Math.max(0, progress));
  if (u <= 0) return 0;
  if (u >= 1) return 1;

  const { accelEnd: a, cruiseEnd: b } = computeWheelSpinPlan(durationSec);
  const d = 1 - b;
  const totalArea = 1 - (a + d) / 2;
  if (totalArea <= 0) return u;

  let integral: number;
  if (u <= a && a > 0) {
    // ∫ sin^2(pi*t / (2a)) dt = t/2 - (a/(2*pi)) * sin(pi*t/a)
    integral = u / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * u) / a);
  } else if (u <= b) {
    integral = a / 2 + (u - a);
  } else {
    // ∫ (1 - s)^2 * (1 + 2s) ds = s - s^3 + 0.5*s^4
    const s = d > 0 ? (u - b) / d : 1;
    const decelIntegral = d * (s - s * s * s + 0.5 * s * s * s * s);
    integral = a / 2 + (b - a) + decelIntegral;
  }

  return Math.min(1, Math.max(0, integral / totalArea));
}

export interface WheelSpinTelemetry {
  active: boolean;
  phase: 'idle' | 'phaseA' | 'fakeOutHold' | 'fakeOutCreep';
  /** 0..1 normalized progress through the main spin curve */
  progress: number;
  /** True once the wheel passes full-speed cruise and begins decelerating */
  isDecelerating: boolean;
  /** 0..1 normalized instantaneous angular velocity */
  speedRatio: number;
  /** Instantaneous angular speed in degrees per millisecond */
  angularSpeedDegPerMs: number;
  /** Current wheel rotation angle in degrees */
  rotationDeg: number;
}

interface WheelCanvasProps {
  sectors: WheelSectorInput[];
  spinResult: SpinStepResultDTO | null;
  canSpin: boolean;
  isRequestingSpin?: boolean;
  onSpin?: () => Promise<SpinStepResultDTO>;
  hideControls?: boolean;
  suppressOutcomeModal?: boolean;
  maxWidthClassName?: string;
  replayTrigger?: number;
  autoSpinResult?: SpinStepResultDTO | null;
  spinDurationSec?: number;
  auctionType?: AuctionType;
  spinButtonLabel?: string;
  spinTelemetryRef?: RefObject<WheelSpinTelemetry>;
  wheelOverlay?: ReactNode;
  onAnimationStateChange?: (animating: boolean, completedResultKey?: string | null) => void;
  onWinnerModalClose?: () => void;
}

function getSpinResultKey(result: SpinStepResultDTO | null): string | null {
  if (!result) return null;
  if (result.round_id !== undefined) {
    return `round:${result.round_id}`;
  }
  return `spin:${result.id}:${result.round_number ?? 0}`;
}

function computeNormalizedSectors(
  sectors: WheelSectorInput[],
  spinResult: SpinStepResultDTO | null
): Array<WheelSectorInput & { start_angle: number; end_angle: number }> {
  if (spinResult?.result_payload?.sectors?.length) {
    return spinResult.result_payload.sectors.filter(
      (s) => (s.wheel_weight ?? s.effective_weight) > 0
    );
  }
  const positive = sectors.filter((s) => s.effective_weight > 0);
  const total = positive.reduce((sum, s) => sum + s.effective_weight, 0);
  if (total <= 0) return [];
  let cursor = 0;
  return positive.map((s) => {
    const prob = s.effective_weight / total;
    const span = prob * 360;
    const start_angle = cursor;
    const end_angle = cursor + span;
    cursor = end_angle;
    return {
      ...s,
      probability: prob,
      start_angle,
      end_angle,
    };
  });
}

/**
 * Computes the wheel rotation angle (deg) that positions `targetAngle`
 * directly under the 12-o'clock pointer (270 deg in canvas coordinates).
 */
export function computeTargetRotation(targetAngle: number, currentRotation = 0, extraTurns = 0): number {
  const baseTarget = ((270 - (targetAngle % 360)) % 360 + 360) % 360;
  const currentMod = ((currentRotation % 360) + 360) % 360;
  const delta = (baseTarget - currentMod + 360) % 360;
  return currentRotation + extraTurns * 360 + delta;
}

export function hasCrossedSectorBoundary(
  boundaries: number[],
  prevRotationDeg: number,
  nextRotationDeg: number
): boolean {
  const delta = nextRotationDeg - prevRotationDeg;
  if (delta <= 0 || boundaries.length === 0) return false;
  if (delta >= 360) return true;

  const prevAngle = (((270 - (prevRotationDeg % 360)) % 360) + 360) % 360;
  const nextAngle = (((270 - (nextRotationDeg % 360)) % 360) + 360) % 360;

  for (const boundary of boundaries) {
    if (prevAngle > nextAngle) {
      if (boundary >= nextAngle && boundary < prevAngle) return true;
    } else if (prevAngle < nextAngle) {
      if (boundary < prevAngle || boundary >= nextAngle) return true;
    }
  }
  return false;
}

export interface WheelFakeOutPlan {
  fakeRotation: number;
  boundaryRotation: number;
  finalRotation: number;
  holdMs: number;
  creepMs: number;
}

/**
 * Computes the Fake-out finale plan so the wheel decelerates all the way to the
 * very end of the preceding sector under the 12-o'clock pointer, pauses briefly
 * against the brass peg, and then slowly rolls just slightly onto the target sector.
 * Returns null if fewer than 2 sectors exist or there isn't enough spin margin.
 */
export function computeFakeOutPlan(
  sectors: Array<{ start_angle: number; end_angle: number }>,
  targetAngle: number,
  startRotation: number,
  targetRotation: number,
  isFinalRound = true
): WheelFakeOutPlan | null {
  if (!isFinalRound || sectors.length < 2) return null;

  const normalizedAngle = ((targetAngle % 360) + 360) % 360;
  let targetIdx = sectors.findIndex(
    (s) => normalizedAngle >= s.start_angle && normalizedAngle < s.end_angle
  );
  if (targetIdx === -1) {
    // Handle exact boundary edge case at 360/0
    targetIdx = sectors.findIndex(
      (s) => Math.abs(s.end_angle - 360) < 0.001 && normalizedAngle < 0.001
    );
  }
  if (targetIdx === -1) return null;

  const targetSector = sectors[targetIdx];
  const targetSpan = targetSector.end_angle - targetSector.start_angle;
  if (targetSpan <= 0.5) return null;

  // Increasing rotationDeg decreases pointerLocalAngle, so the sector passing
  // immediately BEFORE targetSector is the next sector in ascending angle order.
  const prevOnPointerSector = sectors[(targetIdx + 1) % sectors.length];
  const prevSpan = prevOnPointerSector.end_angle - prevOnPointerSector.start_angle;
  if (prevSpan <= 0.5) return null;

  const distToBoundary = ((targetSector.end_angle - normalizedAngle) % 360 + 360) % 360;
  // Stop right at the very end of the preceding sector, virtually kissing the dividing peg.
  const beforePegDeg = Math.min(prevSpan * 0.1, Math.max(0.5, Math.min(1.35, prevSpan * 0.035)));
  // Gently roll just slightly onto the target sector past the peg without jumping across the lot.
  const pastPegDeg = Math.min(targetSpan * 0.2, Math.max(0.9, Math.min(2.8, targetSpan * 0.08)));
  const boundaryRotation = targetRotation - distToBoundary;
  const fakeRotation = boundaryRotation - beforePegDeg;
  const finalRotation = boundaryRotation + pastPegDeg;

  // Ensure main spin still makes at least one full turn forward before pausing.
  if (fakeRotation <= startRotation + 360) return null;

  return {
    fakeRotation,
    boundaryRotation,
    finalRotation,
    holdMs: 420,
    creepMs: 760,
  };
}

function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function WheelCanvas({
  sectors,
  spinResult,
  canSpin,
  isRequestingSpin = false,
  onSpin,
  hideControls = false,
  suppressOutcomeModal = false,
  maxWidthClassName = 'max-w-[460px]',
  replayTrigger,
  autoSpinResult = null,
  spinDurationSec = DEFAULT_SPIN_DURATION_SEC,
  auctionType = 'elimination',
  spinButtonLabel,
  spinTelemetryRef,
  wheelOverlay,
  onAnimationStateChange,
  onWinnerModalClose,
}: WheelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const rotationRef = useRef<number>(0);
  const lastAutoSpinKeyRef = useRef<string | null>(null);
  const lastReplayTriggerRef = useRef<number>(replayTrigger ?? 0);
  const spinDurationSecRef = useRef<number>(clampSpinDurationSec(spinDurationSec));

  useEffect(() => {
    spinDurationSecRef.current = clampSpinDurationSec(spinDurationSec);
  }, [spinDurationSec]);

  const [isAnimating, setIsAnimating] = useState(false);
  const [completedSpinKey, setCompletedSpinKey] = useState<string | null>(null);
  const [activeLocalSpin, setActiveLocalSpin] = useState<SpinStepResultDTO | null>(null);
  const [modalSpin, setModalSpin] = useState<SpinStepResultDTO | null>(null);
  const pointerTitleElRef = useRef<HTMLParagraphElement | null>(null);
  const activePointerTitleRef = useRef<string>('');
  const isSpinningRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const landedRotationBySpinKeyRef = useRef<Map<string, number>>(new Map());
  const offscreenWheelRef = useRef<{
    canvas: HTMLCanvasElement;
    key: string;
    cssSize: number;
    dpr: number;
  } | null>(null);
  const [isSoundMuted, setIsSoundMuted] = useState<boolean>(() => readWheelSoundMuted());
  const isSoundMutedRef = useRef<boolean>(isSoundMuted);

  useEffect(() => {
    isSoundMutedRef.current = isSoundMuted;
    syncWheelMasterMute(isSoundMuted);
  }, [isSoundMuted]);

  useEffect(() => {
    return installWheelAudioGestureUnlock();
  }, []);

  const effectiveSpin = autoSpinResult ?? activeLocalSpin ?? spinResult;
  const effectiveSpinKey = getSpinResultKey(effectiveSpin);
  const activeMode = getAuctionModeDefinition(effectiveSpin?.auction_type ?? auctionType);

  const normalizedSectors = useMemo(
    () => computeNormalizedSectors(sectors, effectiveSpin),
    [sectors, effectiveSpin]
  );

  useBodyScrollLock(Boolean(modalSpin));
  useModalBackNavigation(Boolean(modalSpin), () => {
    setModalSpin(null);
    setActiveLocalSpin(null);
    onWinnerModalClose?.();
  });

  const isOutcomeRevealed =
    Boolean(effectiveSpin) &&
    !isAnimating &&
    !isRequestingSpin &&
    ((!autoSpinResult && !activeLocalSpin) || completedSpinKey === effectiveSpinKey);

  // Sync resting angle if spinResult already exists on mount/refresh (when not auto-spinning),
  // preserving the actual landed fake-out angle if this spin already completed in the current session.
  useEffect(() => {
    if (spinResult && !autoSpinResult && !activeLocalSpin && !isAnimating) {
      const key = getSpinResultKey(spinResult);
      const rememberedAngle = key ? landedRotationBySpinKeyRef.current.get(key) : undefined;
      rotationRef.current =
        rememberedAngle !== undefined
          ? rememberedAngle
          : computeTargetRotation(spinResult.result_payload.target_angle, 0, 0);
    }
    if (normalizedSectors.length === 0) {
      activePointerTitleRef.current = '';
      if (pointerTitleElRef.current) {
        pointerTitleElRef.current.textContent = '';
        pointerTitleElRef.current.removeAttribute('title');
      }
    }
  }, [spinResult, autoSpinResult, activeLocalSpin, isAnimating, normalizedSectors.length]);

  const drawWheel = useCallback(
    (rotationDeg: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssSize = canvas.clientWidth || 460;
      if (canvas.width !== Math.round(cssSize * dpr) || canvas.height !== Math.round(cssSize * dpr)) {
        canvas.width = Math.round(cssSize * dpr);
        canvas.height = Math.round(cssSize * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssSize, cssSize);

      const cx = cssSize / 2;
      const cy = cssSize / 2;
      const radius = cssSize / 2 - 18;

      if (normalizedSectors.length === 0) {
        // Outer cinema brass rim
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
        ctx.fillStyle = '#141419';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(212, 168, 83, 0.55)';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = '#141419';
        ctx.fill();
        ctx.strokeStyle = 'rgba(245, 243, 238, 0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#9A968E';
        ctx.font = '500 14px Manrope, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Нет лотов с положительным весом', cx, cy);
        ctx.restore();
        return;
      }

      const winnerLotId =
        isOutcomeRevealed && effectiveSpin !== null && isFinalSpinResult(effectiveSpin)
          ? effectiveSpin.winner_lot_id
          : null;
      const eliminatedLotId =
        isOutcomeRevealed && effectiveSpin !== null ? effectiveSpin.eliminated_lot_id : null;

      const cacheKey = `${cssSize}|${dpr}|${winnerLotId ?? ''}|${eliminatedLotId ?? ''}|${normalizedSectors
        .map(
          (s) =>
            `${s.lot_id}:${s.start_angle.toFixed(3)}:${s.end_angle.toFixed(3)}:${s.probability.toFixed(4)}:${s.title_name}`
        )
        .join(';')}`;

      let cached = offscreenWheelRef.current;
      if (!cached || cached.key !== cacheKey) {
        const offscreen =
          cached && cached.canvas ? cached.canvas : document.createElement('canvas');
        const pixelSize = Math.round(cssSize * dpr);
        if (offscreen.width !== pixelSize || offscreen.height !== pixelSize) {
          offscreen.width = pixelSize;
          offscreen.height = pixelSize;
        }
        const octx = offscreen.getContext('2d');
        if (octx) {
          octx.save();
          octx.scale(dpr, dpr);
          octx.clearRect(0, 0, cssSize, cssSize);

          // Outer cinema brass rim
          octx.beginPath();
          octx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
          octx.fillStyle = '#141419';
          octx.fill();
          octx.lineWidth = 2;
          octx.strokeStyle = 'rgba(212, 168, 83, 0.55)';
          octx.stroke();

          // Draw each proportional sector at base 0-deg rotation
          normalizedSectors.forEach((sector, index) => {
            const startRad = (sector.start_angle * Math.PI) / 180;
            const endRad = (sector.end_angle * Math.PI) / 180;
            const midRad = (startRad + endRad) / 2;
            const spanDeg = sector.end_angle - sector.start_angle;

            const isWinner = winnerLotId !== null && winnerLotId === sector.lot_id;
            const isEliminated = eliminatedLotId !== null && eliminatedLotId === sector.lot_id;

            octx.beginPath();
            octx.moveTo(cx, cy);
            octx.arc(cx, cy, radius, startRad, endRad);
            octx.closePath();

            octx.fillStyle = isWinner
              ? '#63491E'
              : isEliminated
              ? '#4A1C22'
              : SECTOR_PALETTE[index % SECTOR_PALETTE.length];
            octx.fill();

            octx.lineWidth = isWinner || isEliminated ? 2 : 1;
            octx.strokeStyle = isWinner
              ? '#E5BC6B'
              : isEliminated
              ? '#EF4444'
              : 'rgba(212, 168, 83, 0.25)';
            octx.stroke();

            // Sector text (only if sector wide enough to remain legible)
            if (spanDeg >= 8) {
              octx.save();
              octx.translate(cx, cy);
              octx.rotate(midRad);
              octx.textAlign = 'right';
              octx.textBaseline = 'middle';

              const maxTextWidth = radius * 0.62;
              const pctLabel = `${(sector.probability * 100).toFixed(1)}%`;
              let title = sector.title_name;
              octx.font = `600 ${spanDeg < 18 ? 11 : 13}px Manrope, sans-serif`;

              while (title.length > 4 && octx.measureText(`${title}…`).width > maxTextWidth - 44) {
                title = title.slice(0, -1);
              }
              if (title !== sector.title_name) {
                title = `${title}…`;
              }

              octx.fillStyle = isWinner ? '#FFFDF7' : isEliminated ? '#FCA5A5' : '#F5F3EE';
              octx.fillText(title, radius - 16, spanDeg >= 16 ? -7 : 0);

              if (spanDeg >= 16) {
                octx.font = '500 11px "JetBrains Mono", monospace';
                octx.fillStyle = isEliminated ? '#F87171' : '#D4A853';
                octx.fillText(pctLabel, radius - 16, 9);
              }
              octx.restore();
            }
          });

          // Rim tick pegs at sector boundaries
          normalizedSectors.forEach((sector) => {
            const angleRad = (sector.start_angle * Math.PI) / 180;
            const px = cx + Math.cos(angleRad) * (radius + 1);
            const py = cy + Math.sin(angleRad) * (radius + 1);
            octx.beginPath();
            octx.arc(px, py, 2.5, 0, Math.PI * 2);
            octx.fillStyle = '#D4A853';
            octx.fill();
          });

          octx.restore();
        }
        cached = { canvas: offscreen, key: cacheKey, cssSize, dpr };
        offscreenWheelRef.current = cached;
      }

      const rotRad = (rotationDeg * Math.PI) / 180;
      ctx.translate(cx, cy);
      ctx.rotate(rotRad);
      ctx.drawImage(cached.canvas, -cx, -cy, cssSize, cssSize);

      ctx.restore();

      // Determine sector currently under 12 o'clock pointer (270 deg)
      const pointerLocalAngle = ((270 - (rotationDeg % 360)) % 360 + 360) % 360;
      const underPointer = normalizedSectors.find(
        (s) => pointerLocalAngle >= s.start_angle && pointerLocalAngle < s.end_angle
      );
      if (underPointer) {
        const nextTitle = underPointer.title_name;
        if (nextTitle !== activePointerTitleRef.current) {
          activePointerTitleRef.current = nextTitle;
          if (pointerTitleElRef.current) {
            pointerTitleElRef.current.textContent = nextTitle;
            pointerTitleElRef.current.title = nextTitle;
          }
        }
      }
    },
    [normalizedSectors, effectiveSpin, isOutcomeRevealed]
  );

  // Redraw when sectors, spinResult, or window size change
  useEffect(() => {
    drawWheel(rotationRef.current);
    const onResize = () => drawWheel(rotationRef.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawWheel]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isSpinningRef.current = false;
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, []);

  const runSpinAnimation = useCallback(
    (result: SpinStepResultDTO, openModalAtEnd: boolean) => {
      if (!isMountedRef.current) return;
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }

      const resultKey = getSpinResultKey(result);
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const plan = computeWheelSpinPlan(spinDurationSecRef.current);
      const startRotation = rotationRef.current;
      const targetRotation = computeTargetRotation(
        result.result_payload.target_angle,
        startRotation,
        reducedMotion ? 1 : plan.extraTurns
      );
      const spinSectors = computeNormalizedSectors(sectors, result);
      const sectorBoundaries = spinSectors.map((sector) => sector.start_angle);

      if (reducedMotion) {
        rotationRef.current = targetRotation;
        if (resultKey) {
          landedRotationBySpinKeyRef.current.set(resultKey, targetRotation);
        }
        if (spinTelemetryRef?.current) {
          spinTelemetryRef.current.active = false;
          spinTelemetryRef.current.phase = 'idle';
          spinTelemetryRef.current.progress = 1;
          spinTelemetryRef.current.isDecelerating = false;
          spinTelemetryRef.current.speedRatio = 0;
          spinTelemetryRef.current.angularSpeedDegPerMs = 0;
          spinTelemetryRef.current.rotationDeg = targetRotation;
        }
        setCompletedSpinKey(resultKey);
        setIsAnimating(false);
        onAnimationStateChange?.(false, resultKey);
        drawWheel(targetRotation);
        if (isFinalSpinResult(result)) {
          playWheelVictorySound(isSoundMutedRef.current);
        } else {
          playWheelEliminationSound(isSoundMutedRef.current);
        }
        if (openModalAtEnd) setModalSpin(result);
        return;
      }

      const startTime = performance.now();
      let prevFrameTime = startTime;
      let prevFrameRot = startRotation;
      const fakeOut = computeFakeOutPlan(
        spinSectors,
        result.result_payload.target_angle,
        startRotation,
        targetRotation,
        isFinalSpinResult(result)
      );
      const phaseARotEnd = fakeOut ? fakeOut.fakeRotation : targetRotation;
      const finalLandRotation = fakeOut ? fakeOut.finalRotation : targetRotation;
      const phaseADurationMs = plan.durationMs;
      const phaseBEndMs = fakeOut ? phaseADurationMs + fakeOut.holdMs : phaseADurationMs;
      const totalDurationMs = fakeOut ? phaseBEndMs + fakeOut.creepMs : phaseADurationMs;
      let creakPlayed = false;
      let snapPlayed = false;

      const setPointerDeflection = (deg: number) => {
        if (pointerRef.current) {
          pointerRef.current.style.transform =
            Math.abs(deg) > 0.05 ? `translateX(-50%) rotate(${deg.toFixed(2)}deg)` : '';
        }
      };

      const finishSpin = () => {
        animFrameRef.current = null;
        isSpinningRef.current = false;
        if (!isMountedRef.current) return;
        setPointerDeflection(0);
        rotationRef.current = finalLandRotation;
        if (resultKey) {
          landedRotationBySpinKeyRef.current.set(resultKey, finalLandRotation);
        }
        if (spinTelemetryRef?.current) {
          spinTelemetryRef.current.active = false;
          spinTelemetryRef.current.phase = 'idle';
          spinTelemetryRef.current.progress = 1;
          spinTelemetryRef.current.isDecelerating = false;
          spinTelemetryRef.current.speedRatio = 0;
          spinTelemetryRef.current.angularSpeedDegPerMs = 0;
          spinTelemetryRef.current.rotationDeg = finalLandRotation;
        }
        setCompletedSpinKey(resultKey);
        setIsAnimating(false);
        onAnimationStateChange?.(false, resultKey);
        drawWheel(finalLandRotation);
        if (pointerTitleElRef.current) {
          pointerTitleElRef.current.textContent = activePointerTitleRef.current;
          if (activePointerTitleRef.current) {
            pointerTitleElRef.current.title = activePointerTitleRef.current;
          } else {
            pointerTitleElRef.current.removeAttribute('title');
          }
        }
        if (isFinalSpinResult(result)) {
          playWheelVictorySound(isSoundMutedRef.current);
        } else {
          playWheelEliminationSound(isSoundMutedRef.current);
        }
        if (openModalAtEnd) {
          setModalSpin(result);
        }
      };

      if (spinTelemetryRef?.current) {
        spinTelemetryRef.current.active = true;
        spinTelemetryRef.current.phase = 'phaseA';
        spinTelemetryRef.current.progress = 0;
        spinTelemetryRef.current.isDecelerating = false;
        spinTelemetryRef.current.speedRatio = 0;
        spinTelemetryRef.current.angularSpeedDegPerMs = 0;
        spinTelemetryRef.current.rotationDeg = startRotation;
      }

      isSpinningRef.current = true;
      setIsAnimating(true);
      onAnimationStateChange?.(true);
      setPointerDeflection(0);
      playWheelSpinStartSound(isSoundMutedRef.current);

      const step = (now: number) => {
        if (!isMountedRef.current) {
          animFrameRef.current = null;
          isSpinningRef.current = false;
          return;
        }
        const elapsed = now - startTime;

        if (!fakeOut || elapsed <= phaseADurationMs) {
          const progress = Math.min(elapsed / phaseADurationMs, 1);
          const eased = evaluateWheelSpinProgress(progress, plan.durationSec);
          const currentRot = startRotation + (phaseARotEnd - startRotation) * eased;
          rotationRef.current = currentRot;
          drawWheel(currentRot);

          const dtMs = Math.max(1, now - prevFrameTime);
          const degPerMs = (currentRot - prevFrameRot) / dtMs;
          const speedRatio = Math.min(1, Math.max(0, degPerMs / 0.72));

          if (spinTelemetryRef?.current) {
            spinTelemetryRef.current.active = true;
            spinTelemetryRef.current.phase = 'phaseA';
            spinTelemetryRef.current.progress = progress;
            spinTelemetryRef.current.isDecelerating = progress >= plan.cruiseEnd;
            spinTelemetryRef.current.speedRatio = speedRatio;
            spinTelemetryRef.current.angularSpeedDegPerMs = Math.max(0, degPerMs);
            spinTelemetryRef.current.rotationDeg = currentRot;
          }

          if (
            sectorBoundaries.length > 1 &&
            hasCrossedSectorBoundary(sectorBoundaries, prevFrameRot, currentRot)
          ) {
            playWheelTickSound(isSoundMutedRef.current, speedRatio);
          }

          prevFrameTime = now;
          prevFrameRot = currentRot;

          if (elapsed < totalDurationMs) {
            animFrameRef.current = requestAnimationFrame(step);
          } else {
            finishSpin();
          }
          return;
        }

        if (elapsed <= phaseBEndMs) {
          // Dramatic pause right at the end of the preceding sector with a subtle peg tremor
          // clamped strictly below the boundary so it never prematurely peeks onto the next title.
          const holdT = Math.min(1, Math.max(0, (elapsed - phaseADurationMs) / fakeOut.holdMs));
          const maxTremor = Math.min(0.16, (fakeOut.boundaryRotation - fakeOut.fakeRotation) * 0.4);
          const tremor = Math.sin(holdT * Math.PI * 5) * (1 - holdT) * maxTremor;
          const currentRot = fakeOut.fakeRotation + tremor;
          rotationRef.current = currentRot;
          if (spinTelemetryRef?.current) {
            spinTelemetryRef.current.active = true;
            spinTelemetryRef.current.phase = 'fakeOutHold';
            spinTelemetryRef.current.progress = 1;
            spinTelemetryRef.current.isDecelerating = true;
            spinTelemetryRef.current.speedRatio = 0;
            spinTelemetryRef.current.angularSpeedDegPerMs = 0;
            spinTelemetryRef.current.rotationDeg = currentRot;
          }
          drawWheel(currentRot);
          setPointerDeflection(-tremor * 3.0 - holdT * 3.5);
          prevFrameTime = now;
          prevFrameRot = currentRot;
          animFrameRef.current = requestAnimationFrame(step);
          return;
        }

        // Phase C: slow, creaky final roll over the brass peg slightly onto the target sector.
        if (!creakPlayed) {
          creakPlayed = true;
          playWheelCreakyTickSound(isSoundMutedRef.current, 'creak');
        }

        const creepT = Math.min(1, Math.max(0, (elapsed - phaseBEndMs) / fakeOut.creepMs));
        const eased = easeInOutCubic(creepT);
        const currentRot = fakeOut.fakeRotation + (finalLandRotation - fakeOut.fakeRotation) * eased;

        const justCrossedBoundary = !snapPlayed && currentRot >= fakeOut.boundaryRotation;
        if (justCrossedBoundary) {
          snapPlayed = true;
          playWheelCreakyTickSound(isSoundMutedRef.current, 'snap');
        }

        if (!snapPlayed) {
          const bendProgress =
            fakeOut.boundaryRotation > fakeOut.fakeRotation
              ? Math.min(
                  1,
                  Math.max(
                    0,
                    (currentRot - fakeOut.fakeRotation) /
                      (fakeOut.boundaryRotation - fakeOut.fakeRotation)
                  )
                )
              : 1;
          setPointerDeflection(-3.5 - bendProgress * 12.5);
        } else {
          // Spring rebound right after the brass flapper snaps off the peg.
          const pastPegSpan = Math.max(0.2, finalLandRotation - fakeOut.boundaryRotation);
          const afterSnapT = Math.min(
            1,
            Math.max(0, (currentRot - fakeOut.boundaryRotation) / pastPegSpan)
          );
          const rebound = Math.sin(afterSnapT * Math.PI * 2.2) * (1 - afterSnapT) * 9.5;
          setPointerDeflection(rebound);
        }

        rotationRef.current = currentRot;
        if (spinTelemetryRef?.current) {
          spinTelemetryRef.current.active = true;
          spinTelemetryRef.current.phase = 'fakeOutCreep';
          spinTelemetryRef.current.progress = 1;
          spinTelemetryRef.current.isDecelerating = true;
          spinTelemetryRef.current.speedRatio = 0.02;
          spinTelemetryRef.current.angularSpeedDegPerMs = Math.max(
            0,
            (currentRot - prevFrameRot) / Math.max(1, now - prevFrameTime)
          );
          spinTelemetryRef.current.rotationDeg = currentRot;
        }
        drawWheel(currentRot);
        prevFrameTime = now;
        prevFrameRot = currentRot;

        if (elapsed < totalDurationMs) {
          animFrameRef.current = requestAnimationFrame(step);
        } else {
          if (!snapPlayed) {
            playWheelCreakyTickSound(isSoundMutedRef.current, 'snap');
          }
          finishSpin();
        }
      };

      animFrameRef.current = requestAnimationFrame(step);
    },
    [drawWheel, onAnimationStateChange, sectors, spinTelemetryRef]
  );

  // Trigger animation automatically when parent supplies a fresh autoSpinResult
  useEffect(() => {
    const autoKey = getSpinResultKey(autoSpinResult);
    if (autoSpinResult && autoKey !== lastAutoSpinKeyRef.current) {
      lastAutoSpinKeyRef.current = autoKey;
      runSpinAnimation(autoSpinResult, !suppressOutcomeModal);
    }
    if (!autoSpinResult) {
      lastAutoSpinKeyRef.current = null;
      if (!activeLocalSpin) {
        setCompletedSpinKey(null);
      }
    }
  }, [autoSpinResult, activeLocalSpin, suppressOutcomeModal, runSpinAnimation]);

  // Trigger replay when parent increments replayTrigger
  useEffect(() => {
    if (
      replayTrigger !== undefined &&
      replayTrigger > 0 &&
      replayTrigger !== lastReplayTriggerRef.current &&
      effectiveSpin &&
      !isAnimating
    ) {
      lastReplayTriggerRef.current = replayTrigger;
      unlockWheelAudio();
      runSpinAnimation(effectiveSpin, !suppressOutcomeModal);
    }
  }, [replayTrigger, effectiveSpin, isAnimating, suppressOutcomeModal, runSpinAnimation]);

  const handleToggleMute = () => {
    const nextMuted = !isSoundMuted;
    isSoundMutedRef.current = nextMuted;
    setIsSoundMuted(nextMuted);
    saveWheelSoundMuted(nextMuted);
    syncWheelMasterMute(nextMuted);
    if (!nextMuted) {
      unlockWheelAudio();
    }
  };

  const handleSpinClick = async () => {
    if (!canSpin || !onSpin || isAnimating || isRequestingSpin) return;
    unlockWheelAudio();
    try {
      const result = await onSpin();
      if (!isMountedRef.current) return;
      setActiveLocalSpin(result);
      runSpinAnimation(result, !suppressOutcomeModal);
    } catch {
      if (!isMountedRef.current) return;
      isSpinningRef.current = false;
      setIsAnimating(false);
      setActiveLocalSpin(null);
      onAnimationStateChange?.(false);
    }
  };

  const handleReplayClick = () => {
    if (!effectiveSpin || isAnimating) return;
    unlockWheelAudio();
    runSpinAnimation(effectiveSpin, !suppressOutcomeModal);
  };

  const handleCloseModal = () => {
    setModalSpin(null);
    setActiveLocalSpin(null);
    onWinnerModalClose?.();
  };

  const winnerSector =
    effectiveSpin && isFinalSpinResult(effectiveSpin) ? effectiveSpin.result_payload.winner : null;
  const eliminatedSector = effectiveSpin?.result_payload?.eliminated ?? null;

  return (
    <div
      data-wheel-spinning={isAnimating ? 'true' : undefined}
      className="w-full min-w-0 flex flex-col items-center"
    >
      {/* Live pointer indicator */}
      <div className={`mb-3 h-6 w-full ${maxWidthClassName} min-w-0 flex items-center justify-center px-2`}>
        <p
          ref={pointerTitleElRef}
          className="w-full text-center text-xs font-medium text-[#F5F3EE] truncate"
        />
      </div>

      {/* Wheel frame + 12 o'clock brass pointer */}
      <div className={`relative w-full ${maxWidthClassName} aspect-square flex items-center justify-center`}>
        {/* Sound mute/unmute toggle */}
        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={isSoundMuted ? 'Включить звук колеса' : 'Выключить звук колеса'}
          aria-pressed={!isSoundMuted}
          title={isSoundMuted ? 'Включить звук колеса' : 'Выключить звук колеса'}
          className="absolute top-0 right-0 z-20 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/12 bg-[#141419]/85 backdrop-blur-sm text-[11px] font-medium text-[#9A968E] hover:border-[#D4A853]/60 hover:text-[#D4A853] transition-colors cursor-pointer"
        >
          {isSoundMuted ? (
            <VolumeX className="w-3.5 h-3.5 text-[#9A968E]" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-[#D4A853]" />
          )}
          <span className="hidden sm:inline">{isSoundMuted ? 'Звук выкл' : 'Звук'}</span>
        </button>

        {/* Top pointer triangle */}
        <div
          ref={pointerRef}
          aria-hidden="true"
          className="absolute -top-1 left-1/2 -translate-x-1/2 z-20 origin-top drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] will-change-transform"
        >
          <svg width="28" height="32" viewBox="0 0 28 32" fill="none">
            <path
              d="M14 31L2 5.5C1.3 4 2.4 2 4.1 2H23.9C25.6 2 26.7 4 26 5.5L14 31Z"
              fill="#D4A853"
              stroke="#0B0B0E"
              strokeWidth="2"
            />
          </svg>
        </div>

        <canvas
          ref={canvasRef}
          aria-label="Колесо выбора тайтла"
          className="w-full h-full block"
        />

        {/* Animated GIF center medallion */}
        {normalizedSectors.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-[28.6%] h-[28.6%] min-w-[88px] min-h-[88px] rounded-full overflow-hidden border-[2.5px] border-[#D4A853] bg-[#0B0B0E] shadow-[0_0_18px_rgba(0,0,0,0.75)]"
          >
            <img
              src={WHEEL_CENTER_GIF_URL}
              alt=""
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Optional overlay mounted in exact wheel coordinate space (e.g. Snezhok running inside the wheel) */}
        {wheelOverlay}
      </div>

      {/* Action controls */}
      {!hideControls && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {!effectiveSpin || !isFinalSpinResult(effectiveSpin) ? (
              <button
                type="button"
                disabled={!canSpin || isAnimating || isRequestingSpin || normalizedSectors.length === 0}
                onClick={handleSpinClick}
                className="inline-flex items-center gap-2.5 px-7 py-3 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>
                  {isRequestingSpin
                    ? activeMode.id === 'elimination'
                      ? 'Определяем выбывший лот...'
                      : 'Определяем победителя...'
                    : isAnimating
                    ? 'Колесо вращается...'
                    : spinButtonLabel ?? activeMode.nextRoundButtonLabel}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isAnimating}
                  onClick={handleReplayClick}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-white/15 bg-[#1D1D24] text-xs font-semibold text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Повторить анимацию</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalSpin(effectiveSpin)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Показать победителя</span>
                </button>
              </>
            )}
          </div>

          {(!effectiveSpin || !isFinalSpinResult(effectiveSpin)) && !canSpin && (
            <p className="mt-3 text-xs text-[#9A968E] text-center">
              Запускать колесо может только администратор или премиум-пользователь после фиксации
              аукциона.
            </p>
          )}
        </>
      )}

      {!suppressOutcomeModal && winnerSector && isOutcomeRevealed && (
        <div className="mt-4 text-center">
          <p className="text-xs text-[#9A968E]">Зафиксированный победитель</p>
          <p className="font-display text-xl text-[#D4A853] mt-0.5">{winnerSector.title_name}</p>
        </div>
      )}

      {!suppressOutcomeModal && !winnerSector && eliminatedSector && isOutcomeRevealed && (
        <div className="mt-4 text-center">
          <p className="text-xs text-[#FCA5A5]">
            Выбыл в раунде #{effectiveSpin?.round_number ?? 1}
          </p>
          <p className="font-display text-lg text-[#F5F3EE] mt-0.5 line-through decoration-[#EF4444]/80">
            {eliminatedSector.title_name}
          </p>
        </div>
      )}

      {/* Spin Outcome Modal (Elimination round OR Final Winner) */}
      {!suppressOutcomeModal && modalSpin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="winner-modal-heading"
        >
          {isFinalSpinResult(modalSpin) ? (
            <div className="w-full max-w-md rounded-xl border border-[#D4A853]/40 bg-[#141419] overflow-hidden shadow-2xl">
              <div className="p-5 border-b border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#D4A853]">
                  <Trophy className="w-4 h-4" />
                  <span className="text-xs font-semibold">
                    {modalSpin.auction_type === 'elimination'
                      ? 'Последний выживший · Победитель'
                      : 'Победитель розыгрыша'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  aria-label="Закрыть окно победителя"
                  className="p-1 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 flex flex-col items-center text-center">
                {modalSpin.eliminated_title_name && (
                  <div className="w-full mb-4 px-3 py-2 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/[0.08] text-xs text-[#FCA5A5]">
                    В финальном раунде выбыл:{' '}
                    <strong className="text-[#F5F3EE]">{modalSpin.eliminated_title_name}</strong>
                  </div>
                )}

                <div className="w-40 aspect-[2/3] rounded-lg overflow-hidden border border-white/12 mb-5">
                  <PosterImage
                    src={modalSpin.winner_poster_url}
                    alt={modalSpin.winner_title_name}
                  />
                </div>
                <p className="text-xs text-[#9A968E] mb-1">
                  {CATEGORY_LABELS[modalSpin.winner_category]}
                  {modalSpin.auction_type === 'elimination' ? (
                    <>
                      {' '}
                      · Раундов:{' '}
                      <span className="font-mono tabular-nums text-[#D4A853]">
                        {modalSpin.rounds_count ??
                          modalSpin.result_payload.rounds_count ??
                          modalSpin.round_number ??
                          1}
                      </span>
                      {' '}· Шанс на старте{' '}
                      <span className="font-mono tabular-nums text-[#D4A853]">
                        {(
                          (modalSpin.winner_initial_probability ??
                            modalSpin.result_payload.winner_initial_probability ??
                            modalSpin.result_payload.winner.probability) * 100
                        ).toFixed(1)}
                        %
                      </span>
                    </>
                  ) : (
                    <>
                      {' '}
                      · Шанс{' '}
                      <span className="font-mono tabular-nums text-[#D4A853]">
                        {(modalSpin.result_payload.winner.probability * 100).toFixed(1)}%
                      </span>
                    </>
                  )}
                </p>
                <h3
                  id="winner-modal-heading"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]"
                >
                  {modalSpin.winner_title_name}
                </h3>
                <p className="mt-2 text-xs text-[#9A968E]">
                  {modalSpin.auction_type === 'elimination'
                    ? 'Вес на старте аукциона: '
                    : 'Эффективный вес: '}
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    {modalSpin.result_payload.winner.effective_weight}
                  </span>{' '}
                  из{' '}
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    {modalSpin.auction_type === 'elimination'
                      ? (modalSpin.initial_total_weight ??
                          modalSpin.result_payload.initial_total_weight ??
                          modalSpin.total_weight)
                      : modalSpin.total_weight}
                  </span>
                </p>

                <div className="mt-5 w-full p-3 rounded-lg bg-[#0B0B0E] border border-white/[0.08] text-left">
                  <p className="text-[11px] text-[#9A968E]">SHA-256 хеш розыгрыша</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#D4D0C8] break-all">
                    {modalSpin.seed_hash}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="mt-6 w-full py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
                >
                  Отлично
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-md rounded-xl border border-[#EF4444]/40 bg-[#141419] overflow-hidden shadow-2xl">
              <div className="p-5 border-b border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#F87171]">
                  <Flame className="w-4 h-4" />
                  <span className="text-xs font-semibold">
                    Раунд #{modalSpin.round_number} · Выбыл с колеса
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  aria-label="Закрыть окно раунда"
                  className="p-1 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 flex flex-col items-center text-center">
                <div className="w-36 aspect-[2/3] rounded-lg overflow-hidden border border-[#EF4444]/35 mb-5 grayscale-[35%] opacity-90">
                  <PosterImage
                    src={modalSpin.eliminated_poster_url}
                    alt={modalSpin.eliminated_title_name}
                  />
                </div>
                <p className="text-xs text-[#9A968E] mb-1">
                  {CATEGORY_LABELS[modalSpin.eliminated_category]} · Шанс выбывания{' '}
                  <span className="font-mono tabular-nums text-[#F87171]">
                    {((modalSpin.result_payload.eliminated?.probability ?? 0) * 100).toFixed(1)}%
                  </span>
                </p>
                <h3
                  id="winner-modal-heading"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] line-through decoration-[#EF4444]/75"
                >
                  {modalSpin.eliminated_title_name}
                </h3>
                <p className="mt-2.5 text-xs text-[#D4A853] font-medium">
                  Осталось лотов на колесе:{' '}
                  <strong className="font-mono tabular-nums text-sm">
                    {modalSpin.remaining_lots_count}
                  </strong>
                </p>

                <div className="mt-5 w-full p-3 rounded-lg bg-[#0B0B0E] border border-white/[0.08] text-left">
                  <p className="text-[11px] text-[#9A968E]">SHA-256 хеш раунда</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#D4D0C8] break-all">
                    {modalSpin.seed_hash}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="mt-6 w-full py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
                >
                  К следующему раунду
                </button>
              </div>
            </div>
          )}

          {/* Celebratory Godzilla waving to the user when the winner modal appears */}
          <GodzillaWinnerWave
            visible={isFinalSpinResult(modalSpin)}
            className="absolute bottom-0 left-2 sm:left-8 z-[60] w-36 h-36 sm:w-48 sm:h-48 lg:w-56 lg:h-56"
          />
        </div>
      )}
    </div>
  );
}
