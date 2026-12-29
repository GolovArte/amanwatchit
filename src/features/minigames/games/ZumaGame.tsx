import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Coins,
  Flag,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  type MiniGameConfigDTO,
  type MiniGameRunResultDTO,
  type MiniGameUserProgressDTO,
} from '../../../types';
import {
  captureSessionPromise,
  resolveSessionToken,
  type MiniGameComponentProps,
  type SessionTokenResult,
} from '../registry';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

const CANVAS_W = 800;
const CANVAS_H = 520;
const TURRET_X = 400;
const TURRET_Y = 260;
const TURRET_RADIUS = 33;

const MARBLE_R = 14;
export const MARBLE_DIAMETER = MARBLE_R * 2;
const CONTACT_MATCH_TOLERANCE = 2.5;
const SEAM_SNAP_EPS = 0.05;
const SHOT_SPEED = 780;
const ROLLBACK_SPEED = 235;
const SHOT_COOLDOWN_MS = 180;
export const END_SLOWDOWN_DISTANCE = 320;
export const END_SLOWDOWN_MIN_FACTOR = 0.28;
export const TAIL_POP_PAUSE_SEC = 1.1;

interface MarbleStyle {
  id: number;
  name: string;
  base: string;
  light: string;
  dark: string;
  sigil: 'diamond' | 'ring' | 'triangle' | 'square' | 'cross' | 'dot';
}

// Curated high-contrast gem palette with distinct geometric sigils (non-hue-only affordance)
const MARBLE_PALETTE: readonly MarbleStyle[] = [
  { id: 0, name: 'Рубин', base: '#DC2645', light: '#FF9AA8', dark: '#750F21', sigil: 'diamond' },
  { id: 1, name: 'Золото', base: '#F2D838', light: '#FFF9BD', dark: '#8A6D0B', sigil: 'ring' },
  { id: 2, name: 'Оранжевый', base: '#F97316', light: '#FED7AA', dark: '#9A3412', sigil: 'triangle' },
  { id: 3, name: 'Сапфир', base: '#3B82F6', light: '#A8CCFF', dark: '#163A7D', sigil: 'square' },
  { id: 4, name: 'Аметист', base: '#A855F7', light: '#E3C2FF', dark: '#511A87', sigil: 'cross' },
  { id: 5, name: 'Зелёный', base: '#22C55E', light: '#86EFAC', dark: '#14532D', sigil: 'dot' },
];

interface TrackSample {
  x: number;
  y: number;
  tx: number;
  ty: number;
}

interface SpiralTrack {
  samples: TrackSample[];
  step: number;
  length: number;
}

function buildSpiralTrack(): SpiralTrack {
  const raw: Array<{ x: number; y: number }> = [];
  const totalSteps = 1800;
  const turns = 2.28;
  const thetaStart = Math.PI * 0.88;
  const thetaEnd = thetaStart + Math.PI * 2 * turns;

  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps;
    const theta = thetaStart + (thetaEnd - thetaStart) * t;
    // Smooth oval spiral wrapping comfortably around the central idol with generous lane spacing
    const rx = 354 - (354 - 114) * t;
    const ry = 226 - (226 - 92) * t;
    raw.push({
      x: TURRET_X + Math.cos(theta) * rx,
      y: TURRET_Y + Math.sin(theta) * ry,
    });
  }

  // Arc-length parameterization at uniform 2px intervals for O(1) lookup
  const step = 2;
  const samples: TrackSample[] = [];
  const pushSample = (x: number, y: number, nx: number, ny: number) => {
    const dx = nx - x;
    const dy = ny - y;
    const len = Math.hypot(dx, dy) || 1;
    samples.push({ x, y, tx: dx / len, ty: dy / len });
  };

  pushSample(raw[0].x, raw[0].y, raw[1].x, raw[1].y);
  let carry = 0;
  for (let i = 1; i < raw.length; i++) {
    let x0 = raw[i - 1].x;
    let y0 = raw[i - 1].y;
    const x1 = raw[i].x;
    const y1 = raw[i].y;
    let segLen = Math.hypot(x1 - x0, y1 - y0);
    if (segLen < 1e-6) continue;

    while (carry + segLen >= step) {
      const need = step - carry;
      const ratio = need / segLen;
      const px = x0 + (x1 - x0) * ratio;
      const py = y0 + (y1 - y0) * ratio;
      pushSample(px, py, x1, y1);
      x0 = px;
      y0 = py;
      segLen -= need;
      carry = 0;
    }
    carry += segLen;
  }

  return {
    samples,
    step,
    length: (samples.length - 1) * step,
  };
}

const SPIRAL_TRACK = buildSpiralTrack();

function sampleTrack(s: number): TrackSample {
  const clamped = Math.max(0, Math.min(SPIRAL_TRACK.length, s));
  const exactIdx = clamped / SPIRAL_TRACK.step;
  const i0 = Math.floor(exactIdx);
  const i1 = Math.min(SPIRAL_TRACK.samples.length - 1, i0 + 1);
  const frac = exactIdx - i0;
  const a = SPIRAL_TRACK.samples[i0];
  const b = SPIRAL_TRACK.samples[i1];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    tx: a.tx + (b.tx - a.tx) * frac,
    ty: a.ty + (b.ty - a.ty) * frac,
  };
}

export interface ChainMarble {
  uid: number;
  color: number;
  s: number;
  // Smooth insertion visual offset that rapidly eases to 0
  ox: number;
  oy: number;
}

/**
 * Finds the matching contiguous same-color run around `index` in `marbles`.
 * Returns `[left, right]` inclusive indices if `count >= 3`, otherwise `null`.
 */
export function findMatchingMarbleRun(
  marbles: readonly Pick<ChainMarble, 'color' | 's'>[],
  index: number
): [number, number] | null {
  if (index < 0 || index >= marbles.length) return null;
  const targetColor = marbles[index].color;
  const maxGap = MARBLE_DIAMETER + CONTACT_MATCH_TOLERANCE;

  let left = index;
  while (
    left > 0 &&
    marbles[left - 1].color === targetColor &&
    marbles[left].s - marbles[left - 1].s <= maxGap
  ) {
    left--;
  }

  let right = index;
  while (
    right < marbles.length - 1 &&
    marbles[right + 1].color === targetColor &&
    marbles[right + 1].s - marbles[right].s <= maxGap
  ) {
    right++;
  }

  return right - left + 1 >= 3 ? [left, right] : null;
}

/**
 * Computes where a newly colliding shot marble should be inserted along track arc-length `s`.
 * Respects gaps: hitting the back side of a marble across a gap attaches right behind that
 * marble instead of teleporting across the gap to the rear segment.
 */
export function computeShotInsertion(
  marbles: readonly Pick<ChainMarble, 's'>[],
  hitIdx: number,
  dotForward: number
): { insertIdx: number; insertS: number } {
  const hitMarble = marbles[hitIdx];
  const insertIdx = dotForward >= 0 ? hitIdx + 1 : hitIdx;
  if (dotForward >= 0) {
    return { insertIdx, insertS: hitMarble.s + MARBLE_DIAMETER };
  }
  const prev = insertIdx > 0 ? marbles[insertIdx - 1] : null;
  const idealS = hitMarble.s - MARBLE_DIAMETER;
  const insertS =
    prev && idealS < prev.s + MARBLE_DIAMETER
      ? prev.s + MARBLE_DIAMETER
      : Math.max(0, idealS);
  return { insertIdx, insertS };
}

/**
 * Advances the rear marble forward by `deltaS` and propagates push through touching segments.
 * Returns UIDs of front marbles whose gap to the preceding marble just closed on this step.
 */
export function advanceChainForward(marbles: ChainMarble[], deltaS: number): number[] {
  const closedSeamUids: number[] = [];
  if (marbles.length === 0) return closedSeamUids;

  let prevSBefore = marbles[0].s;
  marbles[0].s += deltaS;
  for (let i = 1; i < marbles.length; i++) {
    const curSBefore = marbles[i].s;
    const gapBefore = curSBefore - prevSBefore;
    const minS = marbles[i - 1].s + MARBLE_DIAMETER;
    if (curSBefore < minS) {
      marbles[i].s = minS;
      if (gapBefore > MARBLE_DIAMETER + SEAM_SNAP_EPS) {
        closedSeamUids.push(marbles[i].uid);
      }
    }
    prevSBefore = curSBefore;
  }
  return closedSeamUids;
}

/**
 * Pushes marbles ahead of a newly inserted marble at `insertIdx` so none overlap.
 * Returns UIDs of pre-existing front marbles whose gap to the preceding marble just closed.
 */
export function pushMarblesAfterInsertion(marbles: ChainMarble[], insertIdx: number): number[] {
  const closedSeamUids: number[] = [];
  if (insertIdx + 1 >= marbles.length) return closedSeamUids;

  let prevSBefore = marbles[insertIdx + 1].s;
  const firstMinS = marbles[insertIdx].s + MARBLE_DIAMETER;
  if (marbles[insertIdx + 1].s < firstMinS) {
    marbles[insertIdx + 1].s = firstMinS;
  }

  for (let j = insertIdx + 2; j < marbles.length; j++) {
    const curSBefore = marbles[j].s;
    const gapBefore = curSBefore - prevSBefore;
    const minS = marbles[j - 1].s + MARBLE_DIAMETER;
    if (curSBefore < minS) {
      marbles[j].s = minS;
      if (gapBefore > MARBLE_DIAMETER + SEAM_SNAP_EPS) {
        closedSeamUids.push(marbles[j].uid);
      }
    }
    prevSBefore = curSBefore;
  }
  return closedSeamUids;
}

/**
 * Determines whether clearing a match `[left, right]` should briefly pause rear push/spawning.
 * Because the chain is pushed from the tail (`index 0`), only destroying the tail marble pauses it.
 */
export function shouldPauseChainAfterPop(
  left: number,
  remainingCount: number,
  introDone: boolean
): boolean {
  return left === 0 && remainingCount > 0 && introDone;
}

/**
 * Spawns at most ONE marble per frame at the tunnel entrance so clearing a tail segment
 * (or expiring `chainPauseTimer`) never teleports a batch of marbles mid-spiral.
 */
export function spawnNextEntranceMarble(
  marbles: ChainMarble[],
  spawnRemaining: number,
  chainPauseTimer: number,
  createMarble: (s: number) => ChainMarble
): boolean {
  if (spawnRemaining <= 0) return false;
  if (marbles.length === 0) {
    marbles.unshift(createMarble(0));
    return true;
  }
  if (chainPauseTimer > 0) return false;

  const rearS = marbles[0].s;
  if (rearS < MARBLE_DIAMETER) return false;

  // Keep seamless contact during continuous entrance feeding; after a tail gap, always enter at s = 0
  const newS = rearS < MARBLE_DIAMETER * 1.5 ? rearS - MARBLE_DIAMETER : 0;
  marbles.unshift(createMarble(newS));
  return true;
}

/**
 * Returns a smooth speed multiplier in `[END_SLOWDOWN_MIN_FACTOR, 1]` as the leading marble
 * approaches the portal at `trackLength - 4`.
 */
export function computeEndSlowdownFactor(headS: number, trackLength: number): number {
  const endS = trackLength - 4;
  const distToEnd = endS - headS;
  if (distToEnd >= END_SLOWDOWN_DISTANCE) return 1;
  const progress = Math.min(1, Math.max(0, 1 - distToEnd / END_SLOWDOWN_DISTANCE));
  return 1 - progress * (1 - END_SLOWDOWN_MIN_FACTOR);
}

interface FlyingShot {
  color: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface PopParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
}

interface FloatingScore {
  text: string;
  x: number;
  y: number;
  progress: number;
  gold: boolean;
}

function drawMarble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  colorIdx: number,
  radius = MARBLE_R,
  alpha = 1
) {
  const style = MARBLE_PALETTE[colorIdx % MARBLE_PALETTE.length];
  ctx.save();
  ctx.globalAlpha = alpha;

  // Ground contact shadow
  ctx.beginPath();
  ctx.arc(x + 1.5, y + 2.5, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fill();

  // 3D radial sphere shading
  const grad = ctx.createRadialGradient(
    x - radius * 0.34,
    y - radius * 0.36,
    radius * 0.1,
    x,
    y,
    radius
  );
  grad.addColorStop(0, style.light);
  grad.addColorStop(0.42, style.base);
  grad.addColorStop(1, style.dark);

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp subtle rim
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Subtle carved center sigil for instant pattern recognition
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.lineWidth = 1.4;
  const r = radius * 0.34;
  if (style.sigil === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();
  } else if (style.sigil === 'ring') {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();
  } else if (style.sigil === 'triangle') {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y + r * 0.8);
    ctx.lineTo(x - r, y + r * 0.8);
    ctx.closePath();
    ctx.fill();
  } else if (style.sigil === 'square') {
    ctx.fillRect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
  } else if (style.sigil === 'cross') {
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x + r, y);
    ctx.moveTo(x, y - r);
    ctx.lineTo(x, y + r);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function createZumaAudio() {
  let audioCtx: AudioContext | null = null;
  const COMBO_NOTES = [440, 523.25, 659.25, 783.99, 987.77, 1174.66];

  const getCtx = (): AudioContext | null => {
    try {
      if (!audioCtx && typeof window !== 'undefined') {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        void audioCtx.resume();
      }
      return audioCtx;
    } catch {
      return null;
    }
  };

  const playTone = (
    freq: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0,
    endFreq?: number
  ) => {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      const start = ctx.currentTime + delaySec;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, start + durationSec);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(gainPeak, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
    } catch {
      // Ignore audio errors
    }
  };

  return {
    shoot: () => playTone(320, 0.07, 'triangle', 0.055, 0, 520),
    swap: () => playTone(460, 0.05, 'sine', 0.04, 0, 380),
    insert: () => playTone(210, 0.06, 'triangle', 0.05, 0, 175),
    pop: (combo: number) => {
      const idx = Math.min(COMBO_NOTES.length - 1, Math.max(0, combo - 1));
      const base = COMBO_NOTES[idx];
      playTone(base, 0.14, 'sine', 0.075, 0);
      playTone(base * 1.25, 0.16, 'triangle', 0.055, 0.045);
    },
    waveClear: () => {
      playTone(523.25, 0.12, 'triangle', 0.065, 0);
      playTone(659.25, 0.12, 'triangle', 0.065, 0.08);
      playTone(783.99, 0.22, 'sine', 0.075, 0.16);
    },
    gameOver: () => {
      playTone(260, 0.18, 'sawtooth', 0.05, 0, 140);
      playTone(150, 0.3, 'triangle', 0.065, 0.14, 88);
    },
    close: () => {
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
    },
  };
}

export function ZumaGame({
  config,
  progress,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const soundRef = useRef<ReturnType<typeof createZumaAudio> | null>(null);
  const mutedRef = useRef(false);
  const submittingRef = useRef(false);
  const onReportProgressRef = useRef(onReportProgress);
  onReportProgressRef.current = onReportProgress;

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [liveScore, setLiveScore] = useState(0);
  const [liveWave, setLiveWave] = useState(1);
  const [nextMarbleColor, setNextMarbleColor] = useState(1);
  const [muted, setMuted] = useState(false);
  const [submittingRun, setSubmittingRun] = useState(false);
  const [lastResult, setLastResult] = useState<MiniGameRunResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [endedByUser, setEndedByUser] = useState(false);

  const configRef = useRef<MiniGameConfigDTO>(config);
  const progressRef = useRef<MiniGameUserProgressDTO>(progress);
  useEffect(() => {
    configRef.current = config;
    progressRef.current = progress;
  }, [config, progress]);

  const simRef = useRef({
    phase: 'TITLE_MENU' as GamePhase,
    uidCounter: 1,
    wave: 1,
    score: 0,
    comboChain: 0,
    waveClearCooldown: 0,
    colorCount: 4,
    spawnRemaining: 30,
    lastSpawnColor: -1,
    sameSpawnStreak: 0,
    introDone: false,
    chainPauseTimer: 0,
    marbles: [] as ChainMarble[],
    shots: [] as FlyingShot[],
    particles: [] as PopParticle[],
    callouts: [] as FloatingScore[],
    aimAngle: -Math.PI / 2,
    currentColor: 0,
    nextColor: 1,
    recoil: 0,
    lastShotAtMs: 0,
    startedAtMs: 0,
    gameOverAtMs: 0,
    sessionPromise: null as Promise<SessionTokenResult> | null,
    runSubmitted: false,
    shotsFired: 0,
    matchesCleared: 0,
    maxCombo: 0,
    wavesCleared: 0,
    milestoneTimestampsMs: [] as number[],
  });

  useEffect(() => {
    soundRef.current = createZumaAudio();
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      soundRef.current?.close();
    };
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      return next;
    });
  }, []);

  const pickColorForShooter = (marbles: ChainMarble[], colorCount: number): number => {
    if (marbles.length > 0) {
      const present = Array.from(new Set(marbles.map((m) => m.color)));
      if (present.length > 0) {
        return present[Math.floor(Math.random() * present.length)];
      }
    }
    return Math.floor(Math.random() * colorCount);
  };

  const ensureShooterColorsValid = () => {
    const sim = simRef.current;
    if (sim.marbles.length === 0) return;
    const present = new Set(sim.marbles.map((m) => m.color));
    if (!present.has(sim.currentColor)) {
      sim.currentColor = pickColorForShooter(sim.marbles, sim.colorCount);
    }
    if (!present.has(sim.nextColor)) {
      sim.nextColor = pickColorForShooter(sim.marbles, sim.colorCount);
      setNextMarbleColor(sim.nextColor);
    }
  };

  const finalizeRun = useCallback(
    async (
      finalScore: number,
      durationMs: number,
      sessionPromise: Promise<SessionTokenResult> | null,
      telemetrySnapshot: {
        shotsFired: number;
        matchesCleared: number;
        maxCombo: number;
        wavesCleared: number;
        milestoneTimestampsMs: number[];
      }
    ) => {
      submittingRef.current = true;
      setSubmittingRun(true);
      setSubmitError(null);
      try {
        const token = await resolveSessionToken(sessionPromise);
        const result = await onSubmitRun({
          session_token: token,
          score: finalScore,
          duration_ms: durationMs,
          telemetry: {
            kind: 'zuma',
            shots_fired: telemetrySnapshot.shotsFired,
            matches_cleared: telemetrySnapshot.matchesCleared,
            max_combo: telemetrySnapshot.maxCombo,
            waves_cleared: telemetrySnapshot.wavesCleared,
            milestone_timestamps_ms: telemetrySnapshot.milestoneTimestampsMs,
          },
        });
        setLastResult(result);
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Не удалось сохранить результат. Попробуйте сыграть ещё раз.'
        );
      } finally {
        submittingRef.current = false;
        setSubmittingRun(false);
      }
    },
    [onSubmitRun]
  );

  const finalizeRunRef = useRef(finalizeRun);
  finalizeRunRef.current = finalizeRun;

  const setupWave = (wave: number) => {
    const sim = simRef.current;
    sim.wave = wave;
    sim.colorCount = wave === 1 ? 4 : wave <= 3 ? 5 : 6;
    sim.spawnRemaining = 28 + (wave - 1) * 10;
    sim.lastSpawnColor = -1;
    sim.sameSpawnStreak = 0;
    sim.introDone = false;
    sim.chainPauseTimer = 0;
    sim.comboChain = 0;
    sim.marbles = [];
    sim.shots = [];
    setLiveWave(wave);
  };

  const startNewRun = useCallback(() => {
    if (!configRef.current.enabled || submittingRef.current) return;
    const sim = simRef.current;
    sim.phase = 'PLAYING';
    sim.score = 0;
    sim.particles = [];
    sim.callouts = [];
    sim.waveClearCooldown = 0;
    sim.chainPauseTimer = 0;
    sim.recoil = 0;
    sim.lastShotAtMs = 0;
    sim.startedAtMs = performance.now();
    sim.gameOverAtMs = 0;
    sim.runSubmitted = false;
    sim.shotsFired = 0;
    sim.matchesCleared = 0;
    sim.maxCombo = 0;
    sim.wavesCleared = 0;
    sim.milestoneTimestampsMs = [];

    setupWave(1);
    sim.currentColor = Math.floor(Math.random() * sim.colorCount);
    sim.nextColor = Math.floor(Math.random() * sim.colorCount);
    setNextMarbleColor(sim.nextColor);

    setLastResult(null);
    setSubmitError(null);
    setEndedByUser(false);
    setLiveScore(0);

    sim.sessionPromise = captureSessionPromise(onStartSession());
    setPhase('PLAYING');
  }, [onStartSession]);

  const finishRunEarly = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'PLAYING') return;
    sim.phase = 'GAME_OVER';
    sim.shots = [];
    sim.gameOverAtMs = performance.now();
    setEndedByUser(true);
    setPhase('GAME_OVER');
    if (!sim.runSubmitted) {
      sim.runSubmitted = true;
      const durationMs = Math.max(0, Math.round(sim.gameOverAtMs - sim.startedAtMs));
      if (durationMs < 2000) {
        sim.sessionPromise = null;
        setLastResult(null);
        setSubmitError(null);
        onCancelSession?.();
        return;
      }
      void finalizeRun(sim.score, durationMs, sim.sessionPromise, {
        shotsFired: sim.shotsFired,
        matchesCleared: sim.matchesCleared,
        maxCombo: sim.maxCombo,
        wavesCleared: sim.wavesCleared,
        milestoneTimestampsMs: [...sim.milestoneTimestampsMs],
      });
    }
  }, [finalizeRun, onCancelSession]);

  const swapMarbles = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'PLAYING') return;
    const tmp = sim.currentColor;
    sim.currentColor = sim.nextColor;
    sim.nextColor = tmp;
    setNextMarbleColor(sim.nextColor);
    if (!mutedRef.current) soundRef.current?.swap();
  }, []);

  const fireMarble = useCallback(() => {
    const sim = simRef.current;
    if (!configRef.current.enabled || sim.phase !== 'PLAYING') return;
    if (sim.waveClearCooldown > 0) return;
    const now = performance.now();
    if (now - sim.lastShotAtMs < SHOT_COOLDOWN_MS) return;
    sim.lastShotAtMs = now;

    const muzzleDist = TURRET_RADIUS + 6;
    const cos = Math.cos(sim.aimAngle);
    const sin = Math.sin(sim.aimAngle);

    sim.shots.push({
      color: sim.currentColor,
      x: TURRET_X + cos * muzzleDist,
      y: TURRET_Y + sin * muzzleDist,
      vx: cos * SHOT_SPEED,
      vy: sin * SHOT_SPEED,
    });
    sim.shotsFired += 1;

    sim.recoil = 7;
    sim.currentColor = sim.nextColor;
    sim.nextColor = pickColorForShooter(sim.marbles, sim.colorCount);
    setNextMarbleColor(sim.nextColor);

    if (!mutedRef.current) soundRef.current?.shoot();
  }, []);

  const updateAimFromClientCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((clientY - rect.top) / rect.height) * CANVAS_H;
    simRef.current.aimAngle = Math.atan2(y - TURRET_Y, x - TURRET_X);
  };

  // Keyboard controls (Space to shoot, Shift/Q/E to swap)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (simRef.current.phase === 'PLAYING') {
          if (!e.repeat) fireMarble();
        } else if (
          !submittingRef.current &&
          (simRef.current.phase === 'TITLE_MENU' ||
            performance.now() - simRef.current.gameOverAtMs > 500)
        ) {
          startNewRun();
        }
      } else if (
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'KeyE' ||
        e.code === 'KeyQ'
      ) {
        if (simRef.current.phase === 'PLAYING' && !e.repeat) {
          e.preventDefault();
          swapMarbles();
        }
      } else if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fireMarble, swapMarbles, startNewRun, toggleMute]);

  // Main requestAnimationFrame simulation & rendering loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTime = performance.now();

    const spawnBurst = (x: number, y: number, colorIdx: number) => {
      const sim = simRef.current;
      const style = MARBLE_PALETTE[colorIdx % MARBLE_PALETTE.length];
      for (let i = 0; i < 8; i++) {
        const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.5;
        const spd = 65 + Math.random() * 140;
        sim.particles.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          radius: 2.5 + Math.random() * 3.5,
          color: i % 2 === 0 ? style.base : style.light,
          alpha: 1,
        });
      }
    };

    const resolveMatchAt = (index: number, isComboTrigger: boolean): boolean => {
      const sim = simRef.current;
      const marbles = sim.marbles;
      const match = findMatchingMarbleRun(marbles, index);
      if (!match) {
        if (!isComboTrigger) {
          sim.comboChain = 0;
        }
        return false;
      }

      const [left, right] = match;
      const count = right - left + 1;

      const nextCombo = isComboTrigger ? Math.max(2, sim.comboChain + 1) : 1;
      sim.comboChain = nextCombo;

      let midX = 0;
      let midY = 0;
      for (let i = left; i <= right; i++) {
        const p = sampleTrack(marbles[i].s);
        midX += p.x;
        midY += p.y;
        spawnBurst(p.x, p.y, marbles[i].color);
      }
      midX /= count;
      midY /= count;

      marbles.splice(left, count);

      if (shouldPauseChainAfterPop(left, marbles.length, sim.introDone)) {
        sim.chainPauseTimer = Math.max(sim.chainPauseTimer, TAIL_POP_PAUSE_SEC);
      } else if (marbles.length === 0) {
        sim.chainPauseTimer = 0;
      }

      const gained = count * 10 * nextCombo;
      sim.score += gained;
      sim.matchesCleared += 1;
      if (nextCombo > sim.maxCombo) {
        sim.maxCombo = nextCombo;
      }
      if (sim.milestoneTimestampsMs.length < 500) {
        sim.milestoneTimestampsMs.push(Math.max(0, Math.round(performance.now() - sim.startedAtMs)));
      }
      setLiveScore(sim.score);
      onReportProgressRef.current?.(sim.score, sim.matchesCleared + sim.wavesCleared);

      sim.callouts.push({
        text: nextCombo >= 2 ? `КОМБО ×${nextCombo}  +${gained}` : `+${gained}`,
        x: midX,
        y: midY - 10,
        progress: 0,
        gold: nextCombo >= 2 || count >= 4,
      });

      if (!mutedRef.current) {
        soundRef.current?.pop(nextCombo);
      }

      ensureShooterColorsValid();
      return true;
    };

    const nextSpawnMarbleColor = (): number => {
      const sim = simRef.current;
      // Gentle clustering (max 2 consecutive on spawn) makes authentic Zuma shot opportunities
      if (
        sim.lastSpawnColor >= 0 &&
        sim.sameSpawnStreak < 2 &&
        Math.random() < 0.4
      ) {
        sim.sameSpawnStreak += 1;
        return sim.lastSpawnColor;
      }
      const color = Math.floor(Math.random() * sim.colorCount);
      sim.sameSpawnStreak = color === sim.lastSpawnColor ? sim.sameSpawnStreak + 1 : 1;
      sim.lastSpawnColor = color;
      return color;
    };

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const sim = simRef.current;

      if (sim.phase === 'PLAYING') {
        sim.recoil = Math.max(0, sim.recoil - dtSec * 36);

        if (sim.waveClearCooldown > 0) {
          sim.waveClearCooldown -= dtSec;
          if (sim.waveClearCooldown <= 0) {
            setupWave(sim.wave + 1);
          }
        } else {
          if (sim.chainPauseTimer > 0) {
            sim.chainPauseTimer = Math.max(0, sim.chainPauseTimer - dtSec);
          }

          // 1. Spawn strictly at most one marble per frame at the entrance (preserving gaps after tail pops)
          const spawned = spawnNextEntranceMarble(
            sim.marbles,
            sim.spawnRemaining,
            sim.chainPauseTimer,
            (s) => ({
              uid: sim.uidCounter++,
              color: nextSpawnMarbleColor(),
              s,
              ox: 0,
              oy: 0,
            })
          );
          if (spawned) {
            sim.spawnRemaining -= 1;
          }

          const resolveClosedSeams = (seamUids: number[]) => {
            for (const uid of seamUids) {
              const idx = sim.marbles.findIndex((m) => m.uid === uid);
              if (idx <= 0) continue;
              const prev = sim.marbles[idx - 1];
              const cur = sim.marbles[idx];
              if (
                prev.color === cur.color &&
                cur.s - prev.s <= MARBLE_DIAMETER + CONTACT_MATCH_TOLERANCE
              ) {
                resolveMatchAt(idx - 1, sim.comboChain > 0);
              }
            }
          };

          // 2. Push rear segment forward along spiral (slowed near finale, frozen briefly after tail pop)
          if (sim.marbles.length > 0) {
            const headS = sim.marbles[sim.marbles.length - 1].s;
            if (headS >= 460) {
              sim.introDone = true;
            }
            const isPaused = sim.introDone && sim.chainPauseTimer > 0;
            if (!isPaused) {
              const baseSpeed = Math.min(74, 34 + (sim.wave - 1) * 7 + sim.score * 0.006);
              const slowdown = sim.introDone
                ? computeEndSlowdownFactor(headS, SPIRAL_TRACK.length)
                : 1;
              const pushSpeed = !sim.introDone ? 195 : baseSpeed * slowdown;

              const pushClosedUids = advanceChainForward(sim.marbles, pushSpeed * dtSec);
              if (pushClosedUids.length > 0) {
                resolveClosedSeams(pushClosedUids);
              }
            }
          }

          // 3. Magnetic rollback on matching gap edges -> triggers chain-reaction combos!
          for (let i = 0; i < sim.marbles.length - 1; i++) {
            const back = sim.marbles[i];
            const front = sim.marbles[i + 1];
            const gap = front.s - back.s;
            if (gap > MARBLE_DIAMETER + SEAM_SNAP_EPS && back.color === front.color) {
              // Find the contiguous front segment starting at i + 1
              let segEnd = i + 1;
              while (
                segEnd < sim.marbles.length - 1 &&
                sim.marbles[segEnd + 1].s - sim.marbles[segEnd].s <=
                  MARBLE_DIAMETER + CONTACT_MATCH_TOLERANCE
              ) {
                segEnd++;
              }
              const pull = Math.min(gap - MARBLE_DIAMETER, ROLLBACK_SPEED * dtSec);
              for (let k = i + 1; k <= segEnd; k++) {
                sim.marbles[k].s -= pull;
              }
              if (sim.marbles[i + 1].s - sim.marbles[i].s <= MARBLE_DIAMETER + 0.6) {
                // Snap tight and resolve combo match!
                sim.marbles[i + 1].s = sim.marbles[i].s + MARBLE_DIAMETER;
                for (let k = i + 2; k <= segEnd; k++) {
                  sim.marbles[k].s = sim.marbles[k - 1].s + MARBLE_DIAMETER;
                }
                const popped = resolveMatchAt(i, true);
                if (popped) {
                  break;
                }
              }
            }
          }

          // Decay smooth insertion visual offsets
          const offsetDecay = Math.exp(-24 * dtSec);
          for (const m of sim.marbles) {
            if (Math.abs(m.ox) > 0.1 || Math.abs(m.oy) > 0.1) {
              m.ox *= offsetDecay;
              m.oy *= offsetDecay;
            } else {
              m.ox = 0;
              m.oy = 0;
            }
          }

          // 4. Advance flying shots (substepped to prevent tunneling) & check collisions with track marbles
          const remainingShots: FlyingShot[] = [];
          for (const shot of sim.shots) {
            const totalMoveX = shot.vx * dtSec;
            const totalMoveY = shot.vy * dtSec;
            const moveDist = Math.hypot(totalMoveX, totalMoveY);
            const substeps = Math.max(1, Math.ceil(moveDist / (MARBLE_R * 0.85)));
            const stepX = totalMoveX / substeps;
            const stepY = totalMoveY / substeps;

            let hitIdx = -1;
            const hitDistSq = (MARBLE_DIAMETER * 0.92) ** 2;
            for (let step = 0; step < substeps; step++) {
              shot.x += stepX;
              shot.y += stepY;

              let bestDistSq = hitDistSq;
              for (let i = 0; i < sim.marbles.length; i++) {
                const p = sampleTrack(sim.marbles[i].s);
                const dx = shot.x - p.x;
                const dy = shot.y - p.y;
                const dSq = dx * dx + dy * dy;
                if (dSq < bestDistSq) {
                  bestDistSq = dSq;
                  hitIdx = i;
                }
              }
              if (hitIdx >= 0) break;
            }

            if (hitIdx >= 0) {
              const hitMarble = sim.marbles[hitIdx];
              const hitPos = sampleTrack(hitMarble.s);
              const dot = (shot.x - hitPos.x) * hitPos.tx + (shot.y - hitPos.y) * hitPos.ty;
              const { insertIdx, insertS } = computeShotInsertion(sim.marbles, hitIdx, dot);

              const slotPos = sampleTrack(insertS);
              sim.marbles.splice(insertIdx, 0, {
                uid: sim.uidCounter++,
                color: shot.color,
                s: insertS,
                ox: shot.x - slotPos.x,
                oy: shot.y - slotPos.y,
              });

              // Push forward marbles cleanly to make room & capture any downstream seams that slam shut
              const pushClosedUids = pushMarblesAfterInsertion(sim.marbles, insertIdx);

              const popped = resolveMatchAt(insertIdx, false);
              if (pushClosedUids.length > 0) {
                resolveClosedSeams(pushClosedUids);
              }
              if (!popped && !mutedRef.current) {
                soundRef.current?.insert();
              }
            } else if (
              shot.x >= -30 &&
              shot.x <= CANVAS_W + 30 &&
              shot.y >= -30 &&
              shot.y <= CANVAS_H + 30
            ) {
              remainingShots.push(shot);
            }
          }
          sim.shots = remainingShots;

          // 5. Check wave clear
          if (sim.spawnRemaining === 0 && sim.marbles.length === 0) {
            const waveBonus = 150;
            sim.score += waveBonus;
            sim.wavesCleared += 1;
            if (sim.milestoneTimestampsMs.length < 500) {
              sim.milestoneTimestampsMs.push(
                Math.max(0, Math.round(performance.now() - sim.startedAtMs))
              );
            }
            setLiveScore(sim.score);
            onReportProgressRef.current?.(sim.score, sim.matchesCleared + sim.wavesCleared);
            sim.callouts.push({
              text: `ВОЛНА ${sim.wave} ПРОЙДЕНА · +${waveBonus}`,
              x: TURRET_X,
              y: TURRET_Y - 64,
              progress: 0,
              gold: true,
            });
            sim.waveClearCooldown = 0.85;
            if (!mutedRef.current) soundRef.current?.waveClear();
          }

          // 6. Check defeat (front marble reached the portal skull)
          if (
            sim.marbles.length > 0 &&
            sim.marbles[sim.marbles.length - 1].s >= SPIRAL_TRACK.length - 4
          ) {
            sim.phase = 'GAME_OVER';
            sim.gameOverAtMs = performance.now();
            setPhase('GAME_OVER');
            if (!mutedRef.current) soundRef.current?.gameOver();
            if (!sim.runSubmitted) {
              sim.runSubmitted = true;
              const durationMs = Math.max(0, Math.round(sim.gameOverAtMs - sim.startedAtMs));
              void finalizeRunRef.current(sim.score, durationMs, sim.sessionPromise, {
                shotsFired: sim.shotsFired,
                matchesCleared: sim.matchesCleared,
                maxCombo: sim.maxCombo,
                wavesCleared: sim.wavesCleared,
                milestoneTimestampsMs: [...sim.milestoneTimestampsMs],
              });
            }
          }
        }
      }

      // Update particles & floating score callouts
      for (const p of sim.particles) {
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.alpha = Math.max(0, p.alpha - dtSec * 2.1);
      }
      sim.particles = sim.particles.filter((p) => p.alpha > 0.02);

      for (const c of sim.callouts) {
        c.progress = Math.min(1, c.progress + dtSec * 1.15);
        c.y -= 26 * dtSec;
      }
      sim.callouts = sim.callouts.filter((c) => c.progress < 1);

      // Render crisp DPR-scaled scene
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(CANVAS_W * dpr);
      const targetH = Math.round(CANVAS_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Deep temple obsidian background with warm central spotlight
      const bg = ctx.createRadialGradient(
        TURRET_X,
        TURRET_Y,
        40,
        TURRET_X,
        TURRET_Y,
        440
      );
      bg.addColorStop(0, '#1A1822');
      bg.addColorStop(1, '#0D0D13');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle concentric carved stone rings for architectural temple floor depth
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.05)';
      ctx.lineWidth = 1;
      for (const r of [75, 160, 260, 360]) {
        ctx.beginPath();
        ctx.arc(TURRET_X, TURRET_Y, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw carved spiral groove track
      const traceTrack = () => {
        ctx.beginPath();
        for (let i = 0; i < SPIRAL_TRACK.samples.length; i += 3) {
          const pt = SPIRAL_TRACK.samples[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        const last = SPIRAL_TRACK.samples[SPIRAL_TRACK.samples.length - 1];
        ctx.lineTo(last.x, last.y);
      };

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Outer bronze/gold trim
      traceTrack();
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.22)';
      ctx.lineWidth = 36;
      ctx.stroke();

      // Recessed dark stone channel
      traceTrack();
      ctx.strokeStyle = '#09090D';
      ctx.lineWidth = 31;
      ctx.stroke();

      // Subtle inner groove guide
      traceTrack();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Danger warning highlight near portal when chain approaches end
      const headS =
        sim.marbles.length > 0 ? sim.marbles[sim.marbles.length - 1].s : 0;
      const dangerRatio = Math.max(0, (headS / SPIRAL_TRACK.length - 0.74) / 0.26);

      // Draw Entrance Portal (start of spiral)
      const entry = SPIRAL_TRACK.samples[0];
      ctx.beginPath();
      ctx.arc(entry.x, entry.y, 19, 0, Math.PI * 2);
      ctx.fillStyle = '#181820';
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Draw End Vortex / Golden Skull Gate
      const endPt = SPIRAL_TRACK.samples[SPIRAL_TRACK.samples.length - 1];
      const pulse = 0.5 + 0.5 * Math.sin(now * (dangerRatio > 0 ? 0.014 : 0.005));
      ctx.save();
      const portalGlow = ctx.createRadialGradient(
        endPt.x,
        endPt.y,
        4,
        endPt.x,
        endPt.y,
        30 + dangerRatio * 12
      );
      portalGlow.addColorStop(
        0,
        dangerRatio > 0
          ? `rgba(239, 68, 68, ${0.55 + pulse * 0.35})`
          : `rgba(212, 168, 83, ${0.32 + pulse * 0.18})`
      );
      portalGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = portalGlow;
      ctx.beginPath();
      ctx.arc(endPt.x, endPt.y, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(endPt.x, endPt.y, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#09090D';
      ctx.fill();
      ctx.strokeStyle = dangerRatio > 0 ? '#EF4444' : '#D4A853';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Inner portal spiral emblem
      ctx.strokeStyle = dangerRatio > 0 ? 'rgba(252, 165, 165, 0.8)' : 'rgba(212, 168, 83, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(endPt.x, endPt.y, 9, now * 0.003, now * 0.003 + Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();

      // Aiming laser guide line during active play
      if (sim.phase === 'PLAYING') {
        const aimStyle = MARBLE_PALETTE[sim.currentColor % MARBLE_PALETTE.length];
        ctx.save();
        ctx.setLineDash([5, 7]);
        ctx.strokeStyle = `${aimStyle.base}66`;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(
          TURRET_X + Math.cos(sim.aimAngle) * (TURRET_RADIUS + 14),
          TURRET_Y + Math.sin(sim.aimAngle) * (TURRET_RADIUS + 14)
        );
        ctx.lineTo(
          TURRET_X + Math.cos(sim.aimAngle) * 320,
          TURRET_Y + Math.sin(sim.aimAngle) * 320
        );
        ctx.stroke();
        ctx.restore();
      }

      // Draw chain marbles on track
      for (const m of sim.marbles) {
        const p = sampleTrack(m.s);
        drawMarble(ctx, p.x + m.ox, p.y + m.oy, m.color, MARBLE_R);
      }

      // Draw title preview sample chain so menu stage looks alive
      if (sim.phase === 'TITLE_MENU') {
        for (let i = 0; i < 14; i++) {
          const previewS = ((now * 0.03) % 240) + i * MARBLE_DIAMETER;
          const p = sampleTrack(previewS);
          drawMarble(ctx, p.x, p.y, i % 4, MARBLE_R, 0.82);
        }
      }

      // Draw flying projectiles
      for (const shot of sim.shots) {
        drawMarble(ctx, shot.x, shot.y, shot.color, MARBLE_R);
      }

      // Draw central rotating obsidian-and-gold Idol Turret
      ctx.save();
      ctx.translate(TURRET_X, TURRET_Y);
      ctx.rotate(sim.aimAngle);
      const kick = -sim.recoil;

      // Pedestal ring
      ctx.beginPath();
      ctx.arc(0, 0, TURRET_RADIUS + 3, 0, Math.PI * 2);
      ctx.fillStyle = '#0D0D13';
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Idol body
      ctx.beginPath();
      ctx.arc(kick * 0.35, 0, TURRET_RADIUS - 3, 0, Math.PI * 2);
      ctx.fillStyle = '#1E1D27';
      ctx.fill();
      ctx.strokeStyle = '#D4A853';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Forward pointer jaws
      ctx.beginPath();
      ctx.moveTo(kick + 14, -14);
      ctx.lineTo(kick + 36, -9);
      ctx.lineTo(kick + 36, 9);
      ctx.lineTo(kick + 14, 14);
      ctx.closePath();
      ctx.fillStyle = '#292734';
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Current active marble loaded in front jaws
      drawMarble(ctx, kick + 22, 0, sim.currentColor, 11.5);

      // Next marble preview nested on back crown of turret
      drawMarble(ctx, kick - 13, 0, sim.nextColor, 7.2);

      ctx.restore();

      // Draw shatter particles
      for (const p of sim.particles) {
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw floating score & combo callouts
      for (const c of sim.callouts) {
        const alpha = Math.max(0, 1 - c.progress);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = c.gold
          ? '700 14px ui-sans-serif, system-ui, sans-serif'
          : '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = c.gold ? '#D4A853' : '#F5F3EE';
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const previewReward = calculateMiniGameReward(liveScore, config, progress.earned_today);
  const effectiveBest = Math.max(progress.best_score, liveScore, lastResult?.best_score ?? 0);
  const nextStyle = MARBLE_PALETTE[nextMarbleColor % MARBLE_PALETTE.length];

  return (
    <div className="rounded-2xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
      {/* Unobtrusive Top HUD Bar */}
      <div className="h-[88px] lg:h-[56px] px-3 sm:px-5 py-2 lg:py-0 border-b border-white/[0.08] flex flex-col justify-between lg:flex-row lg:items-center lg:justify-between gap-1.5 lg:gap-3 overflow-hidden">
        <div className="grid grid-cols-4 lg:flex lg:items-center gap-2 lg:gap-5 min-w-0 text-xs">
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-baseline lg:gap-1 leading-tight">
            <span className="text-[10px] lg:text-xs text-[#9A968E] truncate">Счёт</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-sm truncate">
              {liveScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-baseline lg:gap-1 leading-tight">
            <span className="text-[10px] lg:text-xs text-[#9A968E] truncate">Волна</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-sm truncate">
              {liveWave}
            </span>
          </div>
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-baseline lg:gap-1 leading-tight">
            <span className="text-[10px] lg:text-xs text-[#9A968E] truncate">Рекорд</span>
            <span className="font-mono font-semibold tabular-nums text-[#D4A853] text-xs sm:text-sm truncate">
              {effectiveBest.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-baseline lg:gap-1 leading-tight">
            <span className="text-[10px] lg:text-xs text-[#9A968E] truncate">Награда</span>
            <span className="font-mono font-semibold tabular-nums text-[#86EFAC] text-xs sm:text-sm truncate">
              +{previewReward.coins_awarded} Е
            </span>
          </div>
        </div>

        <div className="h-8 flex items-center justify-end gap-2 shrink-0">
          {phase === 'PLAYING' && (
            <>
              <button
                type="button"
                onClick={swapMarbles}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#D4D0C8] hover:text-[#F5F3EE] hover:border-[#D4A853]/50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#D4A853]" />
                <span>След.: {nextStyle.name}</span>
              </button>
              <button
                type="button"
                onClick={finishRunEarly}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 text-xs font-medium text-[#D4A853] hover:bg-[#D4A853]/20 hover:border-[#D4A853]/70 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Закончить</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={toggleMute}
            title={muted ? 'Включить звук (M)' : 'Выключить звук (M)'}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-[#C8C4BC] hover:text-[#F5F3EE] hover:border-[#D4A853]/50 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Spiral Arena Canvas Stage */}
      <div className="relative bg-[#0D0D13] select-none touch-none">
        <canvas
          ref={canvasRef}
          onContextMenu={(e) => {
            e.preventDefault();
          }}
          onPointerMove={(e) => {
            if (phase === 'PLAYING') {
              updateAimFromClientCoords(e.clientX, e.clientY);
            }
          }}
          onPointerDown={(e) => {
            if (phase !== 'PLAYING') return;
            if (e.button === 2) {
              e.preventDefault();
              swapMarbles();
              return;
            }
            if (e.button !== 0) return;
            e.preventDefault();
            updateAimFromClientCoords(e.clientX, e.clientY);
            fireMarble();
          }}
          className="block w-full h-auto aspect-[20/13] min-h-[290px] sm:min-h-[420px] cursor-crosshair"
        />

        {/* Disabled Notice */}
        {!config.enabled && (
          <div className="absolute inset-0 bg-[#0B0B0E]/85 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center space-y-2">
            <p className="font-display text-2xl font-semibold text-[#F5F3EE]">
              Игра временно отключена
            </p>
            <p className="text-sm text-[#9A968E] max-w-md">
              Администратор временно приостановил начисление е-баллов в «{config.title}».
            </p>
          </div>
        )}

        {/* Title Menu Overlay */}
        {config.enabled && phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/70 backdrop-blur-[1px] flex flex-col items-center justify-center p-5 text-center space-y-4">
            <div className="space-y-1.5 max-w-lg">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                {config.title}
              </h2>
              <p className="text-xs sm:text-sm text-[#C8C4BC] leading-relaxed">
                {config.coins_per_step > 0
                  ? `Собирайте шары от 3 в ряд и получайте +${config.coins_per_step} Е за каждые ${config.score_per_coin} очков (от ${config.min_score_for_reward}).`
                  : 'Режим тренировки (награда сейчас равна 0 Е).'}
              </p>
            </div>
            <button
              type="button"
              disabled={submittingRun}
              onClick={startNewRun}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Начать игру</span>
            </button>
            <p className="text-[11px] text-[#9A968E]">{config.controls_hint}</p>
          </div>
        )}

        {/* Game Over Overlay */}
        {config.enabled && phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/78 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-3.5">
            <div className="space-y-1">
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                {endedByUser ? 'Игра завершена' : 'Цепочка дошла до портала'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm font-mono tabular-nums">
                <span className="text-[#C8C4BC]">
                  Счёт: <strong className="text-[#F5F3EE]">{liveScore}</strong> · Волна {liveWave}
                </span>
                {lastResult?.is_new_best && (
                  <span className="inline-flex items-center gap-1 text-[#D4A853] font-sans font-semibold text-xs">
                    <Trophy className="w-3.5 h-3.5" />
                    Новый личный рекорд!
                  </span>
                )}
              </div>
            </div>

            {submittingRun ? (
              <p className="text-xs text-[#9A968E]">Подсчитываем и начисляем е-баллы...</p>
            ) : submitError ? (
              <p className="text-xs text-[#FCA5A5] max-w-md">{submitError}</p>
            ) : lastResult ? (
              <div className="space-y-1">
                {lastResult.coins_awarded > 0 ? (
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#86EFAC]">
                    <Coins className="w-4 h-4 text-[#D4A853]" />
                    <span>
                      Начислено +{lastResult.coins_awarded} е-баллов (баланс:{' '}
                      <span className="font-mono tabular-nums">
                        {lastResult.coins_balance.toLocaleString('ru-RU')}
                      </span>
                      )
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-[#9A968E]">
                    {lastResult.capped_by_daily_limit ||
                    (config.daily_coins_limit > 0 && lastResult.remaining_today === 0)
                      ? `Дневной лимит (${config.daily_coins_limit} Е) на сегодня уже достигнут — можно играть ради рекорда!`
                      : liveScore < config.min_score_for_reward
                        ? `Для награды нужно набрать минимум ${config.min_score_for_reward} очков.`
                        : 'За эту игру е-баллы не начислены.'}
                  </p>
                )}
                {lastResult.capped_by_run_limit && lastResult.coins_awarded > 0 && (
                  <p className="text-[11px] text-[#9A968E]">
                    Достигнут лимит за одну игру ({config.max_coins_per_run} Е).
                  </p>
                )}
              </div>
            ) : null}

            <button
              type="button"
              disabled={submittingRun}
              onClick={startNewRun}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Играть снова</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer & Mobile Swap Action */}
      <div className="px-4 sm:px-5 py-3.5 border-t border-white/[0.08] bg-[#111116] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#9A968E] hidden sm:block">{config.controls_hint}</p>

        {/* Dedicated large mobile-friendly swap button (>= 48px) */}
        <button
          type="button"
          disabled={!config.enabled || phase !== 'PLAYING'}
          onPointerDown={(e) => {
            e.preventDefault();
            swapMarbles();
          }}
          className="sm:hidden w-full h-12 rounded-xl border border-white/12 bg-[#16161D] active:bg-[#D4A853]/20 active:border-[#D4A853]/60 text-sm font-semibold text-[#F5F3EE] inline-flex items-center justify-center gap-2.5 touch-manipulation select-none disabled:opacity-45"
        >
          <ArrowLeftRight className="w-4 h-4 text-[#D4A853]" />
          <span>Сменить шар ({nextStyle.name})</span>
        </button>

        <div className="flex items-center justify-between sm:justify-end gap-4 text-xs text-[#9A968E] font-mono tabular-nums">
          <span>
            Сегодня:{' '}
            <strong className="text-[#F5F3EE]">{progress.earned_today}</strong>
            {config.daily_coins_limit > 0 ? ` / ${config.daily_coins_limit} Е` : ' Е'}
          </span>
          {config.daily_coins_limit > 0 && progress.remaining_today !== null && (
            <span>
              Осталось: <strong className="text-[#D4A853]">{progress.remaining_today} Е</strong>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
