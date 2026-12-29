import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Coins,
  Layers,
  Play,
  RotateCcw,
  Trophy,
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
type MoveAxis = 'x' | 'z';

const CANVAS_W = 800;
const CANVAS_H = 440;

const BASE_SIZE = 168;
const SLAB_H = 26;
const PEDESTAL_H = 140;
const PERFECT_TOLERANCE = 6.5;
const MIN_VIABLE_SLAB = 4;
const COMBO_EXPAND_START = 5;
const COMBO_EXPAND_STEP = 12;

const INITIAL_SPEED = 185;
const SPEED_PER_LEVEL = 6.5;
const MAX_SPEED = 420;

const ISO_X = 0.866;
const ISO_Y = 0.455;

interface Slab {
  level: number;
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
  h: number;
  hue: number;
  flashAlpha: number;
}

interface ActiveSlab {
  level: number;
  axis: MoveAxis;
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
  h: number;
  hue: number;
  dir: 1 | -1;
  minBound: number;
  maxBound: number;
  speed: number;
}

interface FallingPiece {
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
  h: number;
  hue: number;
  vx: number;
  vy: number;
  vz: number;
  alpha: number;
  behindTower: boolean;
}

interface PerfectPulse {
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
  progress: number; // 0 -> 1
  expanded: boolean;
}

interface FloatingCallout {
  text: string;
  subtext?: string;
  y: number;
  progress: number; // 0 -> 1
  gold: boolean;
}

function getLevelHue(level: number): number {
  // Starts in Aman Watch It signature warm gold (~42°) and drifts harmoniously around the spectrum
  return (42 + level * 11) % 360;
}

function getSlabColors(hue: number, isBase = false) {
  if (isBase) {
    return {
      top: '#24242E',
      left: '#1A1A22',
      right: '#13131A',
      stroke: 'rgba(212, 168, 83, 0.22)',
    };
  }
  return {
    top: `hsl(${hue}, 56%, 58%)`,
    left: `hsl(${hue}, 48%, 43%)`,
    right: `hsl(${hue}, 46%, 31%)`,
    stroke: `hsla(${hue}, 70%, 78%, 0.28)`,
  };
}

function projectIso(
  px: number,
  py: number,
  pz: number,
  centerX: number,
  originY: number,
  zoom: number
): { x: number; y: number } {
  return {
    x: centerX + (px - pz) * ISO_X * zoom,
    y: originY + (px + pz) * ISO_Y * zoom - py * zoom,
  };
}

function drawIsoPrism(
  ctx: CanvasRenderingContext2D,
  slab: { x: number; z: number; w: number; d: number; y: number; h: number; hue: number },
  centerX: number,
  originY: number,
  zoom: number,
  options?: { isBase?: boolean; alpha?: number; flashAlpha?: number }
) {
  const alpha = options?.alpha ?? 1;
  if (alpha <= 0.01) return;

  const { x, z, w, d, y, h, hue } = slab;
  const yTop = y + h;

  const t00 = projectIso(x, yTop, z, centerX, originY, zoom); // back
  const t10 = projectIso(x + w, yTop, z, centerX, originY, zoom); // right
  const t11 = projectIso(x + w, yTop, z + d, centerX, originY, zoom); // front
  const t01 = projectIso(x, yTop, z + d, centerX, originY, zoom); // left

  const b10 = projectIso(x + w, y, z, centerX, originY, zoom);
  const b11 = projectIso(x + w, y, z + d, centerX, originY, zoom);
  const b01 = projectIso(x, y, z + d, centerX, originY, zoom);

  const colors = getSlabColors(hue, options?.isBase);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Left-front face (z = z + d)
  ctx.beginPath();
  ctx.moveTo(t01.x, t01.y);
  ctx.lineTo(t11.x, t11.y);
  ctx.lineTo(b11.x, b11.y);
  ctx.lineTo(b01.x, b01.y);
  ctx.closePath();
  ctx.fillStyle = colors.left;
  ctx.fill();

  // Right-front face (x = x + w)
  ctx.beginPath();
  ctx.moveTo(t11.x, t11.y);
  ctx.lineTo(t10.x, t10.y);
  ctx.lineTo(b10.x, b10.y);
  ctx.lineTo(b11.x, b11.y);
  ctx.closePath();
  ctx.fillStyle = colors.right;
  ctx.fill();

  // Top face
  ctx.beginPath();
  ctx.moveTo(t00.x, t00.y);
  ctx.lineTo(t10.x, t10.y);
  ctx.lineTo(t11.x, t11.y);
  ctx.lineTo(t01.x, t01.y);
  ctx.closePath();
  ctx.fillStyle = colors.top;
  ctx.fill();

  // Crisp subtle edge highlight on top face
  ctx.strokeStyle = colors.stroke;
  ctx.lineWidth = Math.max(0.75, 1.1 * zoom);
  ctx.stroke();

  // Perfect landing golden flash overlay on top face
  if (options?.flashAlpha && options.flashAlpha > 0.01) {
    ctx.beginPath();
    ctx.moveTo(t00.x, t00.y);
    ctx.lineTo(t10.x, t10.y);
    ctx.lineTo(t11.x, t11.y);
    ctx.lineTo(t01.x, t01.y);
    ctx.closePath();
    ctx.fillStyle = `rgba(255, 246, 220, ${options.flashAlpha * 0.65})`;
    ctx.fill();
  }

  ctx.restore();
}

function drawPerfectPulse(
  ctx: CanvasRenderingContext2D,
  pulse: PerfectPulse,
  centerX: number,
  originY: number,
  zoom: number
) {
  const ease = 1 - Math.pow(1 - pulse.progress, 3);
  const pad = ease * (pulse.expanded ? 34 : 22);
  const alpha = (1 - pulse.progress) * (pulse.expanded ? 0.95 : 0.78);
  if (alpha <= 0.01) return;

  const x = pulse.x - pad;
  const z = pulse.z - pad;
  const w = pulse.w + pad * 2;
  const d = pulse.d + pad * 2;

  const p00 = projectIso(x, pulse.y, z, centerX, originY, zoom);
  const p10 = projectIso(x + w, pulse.y, z, centerX, originY, zoom);
  const p11 = projectIso(x + w, pulse.y, z + d, centerX, originY, zoom);
  const p01 = projectIso(x, pulse.y, z + d, centerX, originY, zoom);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p00.x, p00.y);
  ctx.lineTo(p10.x, p10.y);
  ctx.lineTo(p11.x, p11.y);
  ctx.lineTo(p01.x, p01.y);
  ctx.closePath();
  ctx.strokeStyle = pulse.expanded
    ? `rgba(212, 168, 83, ${alpha})`
    : `rgba(245, 243, 238, ${alpha})`;
  ctx.lineWidth = (pulse.expanded ? 3 : 2) * (1 - pulse.progress * 0.4);
  ctx.stroke();
  ctx.restore();
}

function createStackAudioPlayer() {
  let audioCtx: AudioContext | null = null;
  // Ascending pentatonic scale frequencies (C5 -> A6) for iconic Stack perfect streaks
  const PERFECT_SCALE = [
    523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0,
  ];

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

  const playNote = (
    freq: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0
  ) => {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + delaySec);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delaySec);
      gain.gain.linearRampToValueAtTime(gainPeak, ctx.currentTime + delaySec + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delaySec + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delaySec);
      osc.stop(ctx.currentTime + delaySec + durationSec + 0.03);
    } catch {
      // Ignore audio unlock restrictions
    }
  };

  return {
    place: (level: number) => {
      const freq = 260 + ((level * 17) % 140);
      playNote(freq, 0.11, 'triangle', 0.065);
    },
    perfect: (combo: number, expanded: boolean) => {
      const idx = Math.min(PERFECT_SCALE.length - 1, Math.max(0, combo - 1));
      const baseFreq = PERFECT_SCALE[idx];
      playNote(baseFreq, 0.19, 'sine', 0.075);
      if (expanded) {
        playNote(baseFreq * 1.5, 0.24, 'triangle', 0.055, 0.06);
      }
    },
    miss: () => {
      playNote(210, 0.14, 'triangle', 0.07, 0);
      playNote(138, 0.24, 'sine', 0.065, 0.1);
    },
    close: () => {
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
    },
  };
}

function createInitialBaseSlab(): Slab {
  return {
    level: 0,
    x: -BASE_SIZE / 2,
    z: -BASE_SIZE / 2,
    w: BASE_SIZE,
    d: BASE_SIZE,
    y: -PEDESTAL_H,
    h: PEDESTAL_H,
    hue: getLevelHue(0),
    flashAlpha: 0,
  };
}

function spawnActiveSlab(prev: Slab): ActiveSlab {
  const nextLevel = prev.level + 1;
  const axis: MoveAxis = nextLevel % 2 === 1 ? 'x' : 'z';
  const swingDist = Math.max(135, (axis === 'x' ? prev.w : prev.d) + 76);
  const startSign: 1 | -1 = nextLevel % 4 <= 2 ? -1 : 1;
  const speed = Math.min(MAX_SPEED, INITIAL_SPEED + (nextLevel - 1) * SPEED_PER_LEVEL);

  const x = axis === 'x' ? prev.x + startSign * swingDist : prev.x;
  const z = axis === 'z' ? prev.z + startSign * swingDist : prev.z;
  const minBound = (axis === 'x' ? prev.x : prev.z) - swingDist;
  const maxBound = (axis === 'x' ? prev.x : prev.z) + swingDist;

  return {
    level: nextLevel,
    axis,
    x,
    z,
    w: prev.w,
    d: prev.d,
    y: prev.y + prev.h,
    h: SLAB_H,
    hue: getLevelHue(nextLevel),
    dir: startSign === -1 ? 1 : -1,
    minBound,
    maxBound,
    speed,
  };
}

export function StackTowerGame({
  config,
  progress,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const soundRef = useRef<ReturnType<typeof createStackAudioPlayer> | null>(null);
  const mutedRef = useRef(false);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [liveScore, setLiveScore] = useState(0);
  const [perfectCombo, setPerfectCombo] = useState(0);
  const [muted, setMuted] = useState(false);
  const [submittingRun, setSubmittingRun] = useState(false);
  const submittingRef = useRef(false);
  const [lastResult, setLastResult] = useState<MiniGameRunResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const configRef = useRef<MiniGameConfigDTO>(config);
  const progressRef = useRef<MiniGameUserProgressDTO>(progress);
  useEffect(() => {
    configRef.current = config;
    progressRef.current = progress;
  }, [config, progress]);

  const simRef = useRef({
    phase: 'TITLE_MENU' as GamePhase,
    slabs: [createInitialBaseSlab()] as Slab[],
    active: null as ActiveSlab | null,
    falling: [] as FallingPiece[],
    pulses: [] as PerfectPulse[],
    callouts: [] as FloatingCallout[],
    score: 0,
    combo: 0,
    perfectDrops: 0,
    maxCombo: 0,
    dropTimestampsMs: [] as number[],
    cameraY: 0,
    targetCameraY: 0,
    cameraZoom: 1,
    targetZoom: 1,
    startedAtMs: 0,
    gameOverAtMs: 0,
    sessionPromise: null as Promise<SessionTokenResult> | null,
    runSubmitted: false,
  });

  useEffect(() => {
    soundRef.current = createStackAudioPlayer();
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      soundRef.current?.close();
    };
  }, []);

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      return next;
    });
  };

  const finalizeRun = useCallback(
    async (
      finalScore: number,
      durationMs: number,
      sessionPromise: Promise<SessionTokenResult> | null,
      telemetrySnapshot: {
        dropTimestampsMs: number[];
        perfectDrops: number;
        maxCombo: number;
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
            kind: 'stack',
            drop_timestamps_ms: telemetrySnapshot.dropTimestampsMs,
            floors_built: finalScore,
            perfect_drops: telemetrySnapshot.perfectDrops,
            max_combo: telemetrySnapshot.maxCombo,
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

  const startNewRun = useCallback(() => {
    if (!configRef.current.enabled || submittingRef.current) return;
    const sim = simRef.current;
    const base = createInitialBaseSlab();
    sim.phase = 'PLAYING';
    sim.slabs = [base];
    sim.active = spawnActiveSlab(base);
    sim.falling = [];
    sim.pulses = [];
    sim.callouts = [];
    sim.score = 0;
    sim.combo = 0;
    sim.perfectDrops = 0;
    sim.maxCombo = 0;
    sim.dropTimestampsMs = [];
    sim.cameraY = 0;
    sim.targetCameraY = 0;
    sim.cameraZoom = 1;
    sim.targetZoom = 1;
    sim.startedAtMs = performance.now();
    sim.gameOverAtMs = 0;
    sim.runSubmitted = false;

    setLastResult(null);
    setSubmitError(null);
    setLiveScore(0);
    setPerfectCombo(0);
    setPhase('PLAYING');

    sim.sessionPromise = captureSessionPromise(onStartSession());
  }, [onStartSession]);

  const dropActiveSlab = useCallback(() => {
    const sim = simRef.current;
    if (!configRef.current.enabled) return;

    if (sim.phase === 'TITLE_MENU') {
      startNewRun();
      return;
    }

    if (sim.phase === 'GAME_OVER') {
      if (performance.now() - sim.gameOverAtMs > 460) {
        startNewRun();
      }
      return;
    }

    const active = sim.active;
    const prev = sim.slabs[sim.slabs.length - 1];
    if (!active || !prev) return;

    const isX = active.axis === 'x';
    const delta = isX ? active.x - prev.x : active.z - prev.z;

    let placedSlab: Slab | null = null;

    if (Math.abs(delta) <= PERFECT_TOLERANCE) {
      // Exact snap — perfect alignment!
      const nextCombo = sim.combo + 1;
      sim.combo = nextCombo;
      sim.perfectDrops += 1;
      if (nextCombo > sim.maxCombo) {
        sim.maxCombo = nextCombo;
      }
      setPerfectCombo(nextCombo);

      let nextX = prev.x;
      let nextZ = prev.z;
      let nextW = prev.w;
      let nextD = prev.d;
      let expanded = false;

      if (nextCombo >= COMBO_EXPAND_START) {
        if (isX && nextW < BASE_SIZE) {
          const grow = Math.min(COMBO_EXPAND_STEP, BASE_SIZE - nextW);
          nextX -= grow / 2;
          nextW += grow;
          expanded = true;
        } else if (!isX && nextD < BASE_SIZE) {
          const grow = Math.min(COMBO_EXPAND_STEP, BASE_SIZE - nextD);
          nextZ -= grow / 2;
          nextD += grow;
          expanded = true;
        }
      }

      placedSlab = {
        level: active.level,
        x: nextX,
        z: nextZ,
        w: nextW,
        d: nextD,
        y: active.y,
        h: active.h,
        hue: active.hue,
        flashAlpha: 1,
      };

      sim.pulses.push({
        x: nextX,
        z: nextZ,
        w: nextW,
        d: nextD,
        y: active.y + active.h,
        progress: 0,
        expanded,
      });

      sim.callouts.push({
        text: expanded ? 'ИДЕАЛЬНО · +ШИРИНА' : nextCombo >= 2 ? `ИДЕАЛЬНО ×${nextCombo}` : 'ИДЕАЛЬНО',
        y: active.y + active.h + 24,
        progress: 0,
        gold: expanded || nextCombo >= 3,
      });

      if (!mutedRef.current) {
        soundRef.current?.perfect(nextCombo, expanded);
      }
    } else {
      // Compute overlap on active axis
      const prevStart = isX ? prev.x : prev.z;
      const prevSize = isX ? prev.w : prev.d;
      const actStart = isX ? active.x : active.z;
      const actSize = isX ? active.w : active.d;

      const overlapStart = Math.max(prevStart, actStart);
      const overlapEnd = Math.min(prevStart + prevSize, actStart + actSize);
      const overlapSize = overlapEnd - overlapStart;

      if (overlapSize < MIN_VIABLE_SLAB) {
        // Complete miss — entire active block falls off
        sim.falling.push({
          x: active.x,
          z: active.z,
          w: active.w,
          d: active.d,
          y: active.y,
          h: active.h,
          hue: active.hue,
          vx: isX ? (delta >= 0 ? 45 : -45) : 0,
          vy: -30,
          vz: !isX ? (delta >= 0 ? 45 : -45) : 0,
          alpha: 1,
          behindTower: delta < 0,
        });
        sim.active = null;
        sim.combo = 0;
        setPerfectCombo(0);
        sim.phase = 'GAME_OVER';
        sim.gameOverAtMs = performance.now();
        // Gently zoom out on game over to admire the stacked tower
        const totalHeight = Math.max(1, sim.score) * SLAB_H;
        sim.targetZoom = Math.max(0.46, Math.min(0.95, 250 / (totalHeight + 190)));
        sim.targetCameraY = totalHeight * 0.45;
        setPhase('GAME_OVER');

        if (!mutedRef.current) {
          soundRef.current?.miss();
        }
        if (!sim.runSubmitted) {
          sim.runSubmitted = true;
          const durationMs = Math.max(0, Math.round(sim.gameOverAtMs - sim.startedAtMs));
          if (durationMs < 2000 && sim.score <= 5) {
            sim.sessionPromise = null;
            onCancelSession?.();
            setLastResult(null);
            setSubmitError(null);
            setSubmittingRun(false);
          } else {
            void finalizeRun(sim.score, durationMs, sim.sessionPromise, {
              dropTimestampsMs: [...sim.dropTimestampsMs],
              perfectDrops: sim.perfectDrops,
              maxCombo: sim.maxCombo,
            });
          }
        }
        return;
      }

      // Partial hit — keep overlap and slice off overhang
      sim.combo = 0;
      setPerfectCombo(0);

      placedSlab = {
        level: active.level,
        x: isX ? overlapStart : active.x,
        z: isX ? active.z : overlapStart,
        w: isX ? overlapSize : active.w,
        d: isX ? active.d : overlapSize,
        y: active.y,
        h: active.h,
        hue: active.hue,
        flashAlpha: 0.25,
      };

      const cutSize = actSize - overlapSize;
      const cutStart = delta > 0 ? overlapEnd : actStart;
      sim.falling.push({
        x: isX ? cutStart : active.x,
        z: isX ? active.z : cutStart,
        w: isX ? cutSize : active.w,
        d: isX ? active.d : cutSize,
        y: active.y,
        h: active.h,
        hue: active.hue,
        vx: isX ? (delta > 0 ? 52 : -52) : 0,
        vy: -20,
        vz: !isX ? (delta > 0 ? 52 : -52) : 0,
        alpha: 1,
        behindTower: delta < 0,
      });

      if (!mutedRef.current) {
        soundRef.current?.place(active.level);
      }
    }

    if (placedSlab) {
      sim.slabs.push(placedSlab);
      sim.score = placedSlab.level;
      sim.dropTimestampsMs.push(Math.max(0, Math.round(performance.now() - sim.startedAtMs)));
      setLiveScore(sim.score);
      onReportProgress?.(sim.score, sim.dropTimestampsMs.length);
      sim.targetCameraY = Math.max(0, (sim.score - 2) * SLAB_H);
      sim.active = spawnActiveSlab(placedSlab);
    }
  }, [startNewRun, finalizeRun, onCancelSession, onReportProgress]);

  // Keyboard controls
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
      if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) {
          dropActiveSlab();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dropActiveSlab]);

  // Main requestAnimationFrame loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTime = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const sim = simRef.current;

      // Update active sweeping slab
      if (sim.phase === 'PLAYING' && sim.active) {
        const act = sim.active;
        const step = act.speed * dtSec * act.dir;
        if (act.axis === 'x') {
          act.x += step;
          if (act.x >= act.maxBound) {
            act.x = act.maxBound;
            act.dir = -1;
          } else if (act.x <= act.minBound) {
            act.x = act.minBound;
            act.dir = 1;
          }
        } else {
          act.z += step;
          if (act.z >= act.maxBound) {
            act.z = act.maxBound;
            act.dir = -1;
          } else if (act.z <= act.minBound) {
            act.z = act.minBound;
            act.dir = 1;
          }
        }
      }

      // Decay slab landing flash
      for (const s of sim.slabs) {
        if (s.flashAlpha > 0) {
          s.flashAlpha = Math.max(0, s.flashAlpha - dtSec * 3.4);
        }
      }

      // Update falling cut-pieces with gravity
      for (const f of sim.falling) {
        f.vy -= 780 * dtSec;
        f.y += f.vy * dtSec;
        f.x += f.vx * dtSec;
        f.z += f.vz * dtSec;
        f.alpha = Math.max(0, f.alpha - dtSec * 1.15);
      }
      sim.falling = sim.falling.filter((f) => f.alpha > 0.02);

      // Update perfect pulses & floating callouts
      for (const p of sim.pulses) {
        p.progress = Math.min(1, p.progress + dtSec * 2.2);
      }
      sim.pulses = sim.pulses.filter((p) => p.progress < 1);

      for (const c of sim.callouts) {
        c.progress = Math.min(1, c.progress + dtSec * 1.25);
        c.y += 28 * dtSec;
      }
      sim.callouts = sim.callouts.filter((c) => c.progress < 1);

      // Smooth exponential camera tracking
      const camLerp = 1 - Math.exp(-7.5 * dtSec);
      sim.cameraY += (sim.targetCameraY - sim.cameraY) * camLerp;
      sim.cameraZoom += (sim.targetZoom - sim.cameraZoom) * camLerp;

      // Render DPR-scaled canvas
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(CANVAS_W * dpr);
      const targetH = Math.round(CANVAS_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Atmospheric background gradient gently shifting tint with altitude
      const activeHue = getLevelHue(sim.score);
      const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      bgGrad.addColorStop(0, `hsl(${activeHue}, 18%, 8%)`);
      bgGrad.addColorStop(1, '#121218');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle architectural backdrop aura centered behind tower
      const radial = ctx.createRadialGradient(
        CANVAS_W * 0.5,
        CANVAS_H * 0.42,
        16,
        CANVAS_W * 0.5,
        CANVAS_H * 0.5,
        360
      );
      radial.addColorStop(0, `hsla(${activeHue}, 52%, 52%, 0.11)`);
      radial.addColorStop(1, 'rgba(18, 18, 24, 0)');
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const centerX = CANVAS_W * 0.5;
      const zoom = sim.cameraZoom;
      const originY = CANVAS_H * 0.66 + sim.cameraY * zoom;

      // 1. Draw falling pieces behind the tower
      for (const f of sim.falling) {
        if (f.behindTower) {
          drawIsoPrism(ctx, f, centerX, originY, zoom, { alpha: f.alpha });
        }
      }

      // 2. Draw stacked tower slabs (bottom to top)
      // Cull very low slabs far off-screen when tower is tall (except during game over zoom-out)
      const minVisibleIndex =
        sim.phase === 'GAME_OVER' ? 0 : Math.max(0, sim.slabs.length - 26);

      for (let i = minVisibleIndex; i < sim.slabs.length; i++) {
        const s = sim.slabs[i];
        drawIsoPrism(ctx, s, centerX, originY, zoom, {
          isBase: s.level === 0,
          flashAlpha: s.flashAlpha,
        });
      }

      // 3. Draw title menu preview gently hovering block
      if (sim.phase === 'TITLE_MENU') {
        const hover = Math.sin(now * 0.0024) * 55;
        drawIsoPrism(
          ctx,
          {
            x: -BASE_SIZE / 2 + hover,
            z: -BASE_SIZE / 2,
            w: BASE_SIZE,
            d: BASE_SIZE,
            y: 0,
            h: SLAB_H,
            hue: getLevelHue(1),
          },
          centerX,
          originY,
          zoom
        );
      }

      // 4. Draw active moving slab
      if (sim.phase === 'PLAYING' && sim.active) {
        drawIsoPrism(ctx, sim.active, centerX, originY, zoom);
      }

      // 5. Draw falling pieces in front of the tower
      for (const f of sim.falling) {
        if (!f.behindTower) {
          drawIsoPrism(ctx, f, centerX, originY, zoom, { alpha: f.alpha });
        }
      }

      // 6. Draw expanding golden perfect rings
      for (const p of sim.pulses) {
        drawPerfectPulse(ctx, p, centerX, originY, zoom);
      }

      // 7. Draw floating perfect callouts
      for (const c of sim.callouts) {
        const topSlab = sim.slabs[sim.slabs.length - 1];
        const cx = topSlab ? topSlab.x + topSlab.w / 2 : 0;
        const cz = topSlab ? topSlab.z + topSlab.d / 2 : 0;
        const pos = projectIso(cx, c.y, cz, centerX, originY, zoom);
        const alpha = Math.max(0, 1 - c.progress);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = c.gold ? '#D4A853' : '#F5F3EE';
        ctx.fillText(c.text, pos.x, pos.y);
        ctx.restore();
      }

      // 8. Clean centered altitude score on canvas during active play
      if (sim.phase === 'PLAYING') {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '600 54px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = 'rgba(245, 243, 238, 0.92)';
        ctx.fillText(String(sim.score), CANVAS_W * 0.5, 68);
        if (sim.combo >= 2) {
          ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = '#D4A853';
          ctx.fillText(`Серия ×${sim.combo}`, CANVAS_W * 0.5, 90);
        }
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

  return (
    <div className="rounded-2xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
      {/* Unobtrusive Top HUD Bar (fixed height so mobile canvas never jumps) */}
      <div className="h-[56px] px-3 sm:px-5 border-b border-white/[0.08] flex items-center justify-between gap-2 sm:gap-3 overflow-hidden">
        <div className="grid grid-cols-4 flex-1 min-w-0 gap-2 sm:flex sm:flex-none sm:items-center sm:gap-5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Этажей</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-sm truncate">
              {liveScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Рекорд</span>
            <span className="font-mono font-semibold tabular-nums text-[#D4A853] text-xs sm:text-sm truncate">
              {effectiveBest.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Награда</span>
            <span className="font-mono font-semibold tabular-nums text-[#86EFAC] text-xs sm:text-sm truncate">
              +{previewReward.coins_awarded} Е
            </span>
          </div>
          <div
            className={`flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0 leading-tight transition-opacity ${
              perfectCombo >= 2 && phase === 'PLAYING' ? 'opacity-100' : 'opacity-0'
            }`}
            aria-hidden={!(perfectCombo >= 2 && phase === 'PLAYING')}
          >
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Серия</span>
            <span className="font-mono font-semibold tabular-nums text-[#D4A853] text-xs sm:text-sm truncate">
              ×{Math.max(2, perfectCombo)}
            </span>
          </div>
        </div>
      </div>

      {/* Isometric Canvas Stage */}
      <div className="relative bg-[#121218] select-none touch-manipulation">
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            if (phase === 'PLAYING') {
              e.preventDefault();
              dropActiveSlab();
            }
          }}
          className="block w-full h-auto aspect-[20/11] min-h-[300px] sm:min-h-[380px] cursor-pointer"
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
          <div className="absolute inset-0 bg-[#0B0B0E]/68 backdrop-blur-[1px] flex flex-col items-center justify-center p-5 text-center space-y-4">
            <div className="space-y-1.5 max-w-lg">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                {config.title}
              </h2>
              <p className="text-xs sm:text-sm text-[#C8C4BC] leading-relaxed">
                {config.coins_per_step > 0
                  ? `Складывайте блоки как можно выше и получайте +${config.coins_per_step} Е за каждые ${config.score_per_coin} этажей (от ${config.min_score_for_reward}).`
                  : 'Режим тренировки (награда сейчас равна 0 Е).'}
              </p>
            </div>
            <button
              type="button"
              onClick={startNewRun}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Начать строить</span>
            </button>
            <p className="text-[11px] text-[#9A968E]">{config.controls_hint}</p>
          </div>
        )}

        {/* Game Over Overlay */}
        {config.enabled && phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/74 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-3.5">
            <div className="space-y-1">
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                Башня построена
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm font-mono tabular-nums">
                <span className="text-[#C8C4BC]">
                  Этажей: <strong className="text-[#F5F3EE]">{liveScore}</strong>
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
                        ? `Для награды нужно построить минимум ${config.min_score_for_reward} этажей.`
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

      {/* Touch & Action Controls Footer */}
      <div className="px-4 sm:px-5 py-3.5 border-t border-white/[0.08] bg-[#111116] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#9A968E] hidden sm:block">{config.controls_hint}</p>

        {/* Dedicated large mobile-friendly touch button (>= 48px) */}
        <button
          type="button"
          disabled={!config.enabled || submittingRun}
          onPointerDown={(e) => {
            e.preventDefault();
            dropActiveSlab();
          }}
          className="sm:hidden w-full h-12 rounded-xl bg-[#D4A853] active:bg-[#E5BC6B] text-sm font-semibold text-[#0B0B0E] inline-flex items-center justify-center gap-2 touch-manipulation select-none disabled:opacity-45"
        >
          <Layers className="w-4 h-4" />
          <span>{phase === 'PLAYING' ? 'Поставить блок' : 'Начать строить'}</span>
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
