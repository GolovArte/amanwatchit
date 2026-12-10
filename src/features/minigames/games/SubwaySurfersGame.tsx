import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Coins,
  Flag,
  Magnet,
  Play,
  RotateCcw,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  type MiniGameRunResultDTO,
} from '../../../types';
import type { MiniGameComponentProps } from '../registry';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';
type LaneIndex = -1 | 0 | 1;
type ObstacleKind = 'barrier_low' | 'barrier_high' | 'train_static' | 'train_ramp' | 'train_moving';
type PowerupKind = 'hoverboard' | 'magnet' | 'multiplier';

const CANVAS_W = 800;
const CANVAS_H = 500;
const HORIZON_Y = 166;
const CAM_Z = -6.2;
const FOCAL = 520;
const Z_FAR = 115;

const LANE_WIDTH = 1.55;
const TRAIN_HEIGHT = 1.15;
const RAMP_LENGTH = 5.2;
const Z_NEAR = -4.5;
const LOW_BARRIER_HEIGHT = 0.72;
const HIGH_BARRIER_BOTTOM = 0.74;
const HIGH_BARRIER_TOP = 1.65;

const INITIAL_SPEED = 23;
const MAX_SPEED = 47;
const SPEED_ACCEL = 0.36;
const GRAVITY = -33;
const JUMP_VEL = 12.2;
const FAST_FALL_VEL = -25;
const ROLL_DURATION = 0.62;
const STUMBLE_DURATION = 4.2;

const HOVERBOARD_DURATION = 10;
const MAGNET_DURATION = 8.5;
const MULTIPLIER_DURATION = 9;

interface Obstacle {
  id: number;
  kind: ObstacleKind;
  lane: LaneIndex;
  zStart: number;
  zEnd: number;
  color: string;
  accent: string;
  passed?: boolean;
}

interface CoinItem {
  id: number;
  lane: LaneIndex;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

interface PowerupItem {
  id: number;
  kind: PowerupKind;
  lane: LaneIndex;
  y: number;
  z: number;
  collected: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface SkylineBuilding {
  x: number;
  w: number;
  h: number;
  tone: string;
  windowSeed: number;
}

interface GameWorld {
  phase: GamePhase;
  speed: number;
  distance: number;
  score: number;
  coins: number;
  elapsedSec: number;
  lane: LaneIndex;
  prevLane: LaneIndex;
  playerX: number;
  playerY: number;
  playerVy: number;
  groundY: number;
  onGround: boolean;
  onTrainRoof: boolean;
  rollTimer: number;
  stumbleTimer: number;
  hoverboardTimer: number;
  magnetTimer: number;
  multiplierTimer: number;
  shieldFlashTimer: number;
  shakeTimer: number;
  coinStreak: number;
  coinStreakTimer: number;
  nextSpawnZ: number;
  nextEntityId: number;
  obstacles: Obstacle[];
  coinItems: CoinItem[];
  powerups: PowerupItem[];
  particles: Particle[];
  skyline: SkylineBuilding[];
  runStartMs: number;
  sessionToken: string | null;
}

const TRAIN_PALETTES: Array<{ body: string; accent: string }> = [
  { body: '#1F3A5F', accent: '#EAB308' },
  { body: '#6B2135', accent: '#F59E0B' },
  { body: '#1E4A3E', accent: '#34D399' },
  { body: '#37305A', accent: '#D4A853' },
  { body: '#4A3122', accent: '#FB923C' },
];

function createSkyline(): SkylineBuilding[] {
  const buildings: SkylineBuilding[] = [];
  let cursor = -10;
  let idx = 0;
  const tones = ['#141827', '#181E31', '#111522', '#1C2236'];
  while (cursor < CANVAS_W + 40) {
    const w = 32 + ((idx * 29) % 44);
    const h = 38 + ((idx * 47) % 86);
    buildings.push({
      x: cursor,
      w,
      h,
      tone: tones[idx % tones.length],
      windowSeed: idx * 17 + 3,
    });
    cursor += w - 4;
    idx += 1;
  }
  return buildings;
}

function createInitialWorld(): GameWorld {
  return {
    phase: 'TITLE_MENU',
    speed: INITIAL_SPEED,
    distance: 0,
    score: 0,
    coins: 0,
    elapsedSec: 0,
    lane: 0,
    prevLane: 0,
    playerX: 0,
    playerY: 0,
    playerVy: 0,
    groundY: 0,
    onGround: true,
    onTrainRoof: false,
    rollTimer: 0,
    stumbleTimer: 0,
    hoverboardTimer: 0,
    magnetTimer: 0,
    multiplierTimer: 0,
    shieldFlashTimer: 0,
    shakeTimer: 0,
    coinStreak: 0,
    coinStreakTimer: 0,
    nextSpawnZ: 34,
    nextEntityId: 1,
    obstacles: [],
    coinItems: [],
    powerups: [],
    particles: [],
    skyline: createSkyline(),
    runStartMs: 0,
    sessionToken: null,
  };
}

function projectPoint(
  wx: number,
  wy: number,
  wz: number,
  camX: number,
  camY: number
): { x: number; y: number; scale: number } {
  const dz = Math.max(0.4, wz - CAM_Z);
  const scale = FOCAL / dz;
  return {
    x: CANVAS_W / 2 + (wx - camX) * scale,
    y: HORIZON_Y + (camY - wy) * scale,
    scale,
  };
}

function drawQuad(
  ctx: CanvasRenderingContext2D,
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  p4: { x: number; y: number },
  fill: string,
  stroke?: string,
  lineWidth = 1
) {
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.lineTo(p4.x, p4.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function SubwaySurfersGame({
  config,
  progress,
  onStartSession,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<GameWorld>(createInitialWorld());
  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [hudScore, setHudScore] = useState(0);
  const [hudCoins, setHudCoins] = useState(0);
  const [hudPowerups, setHudPowerups] = useState<{
    hoverboard: number;
    magnet: number;
    multiplier: number;
  }>({ hoverboard: 0, magnet: 0, multiplier: 0 });
  const [muted, setMuted] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<MiniGameRunResultDTO | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [localBest, setLocalBest] = useState(progress.best_score);

  useEffect(() => {
    setLocalBest((prev) => Math.max(prev, progress.best_score));
  }, [progress.best_score]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const playSound = useCallback(
    (kind: 'lane' | 'jump' | 'roll' | 'coin' | 'powerup' | 'shield' | 'stumble' | 'crash', streak = 0) => {
      if (mutedRef.current) return;
      try {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtor();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (kind === 'lane') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(260, now);
          osc.frequency.exponentialRampToValueAtTime(380, now + 0.06);
          gain.gain.setValueAtTime(0.06, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
          osc.start(now);
          osc.stop(now + 0.075);
        } else if (kind === 'jump') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(300, now);
          osc.frequency.exponentialRampToValueAtTime(660, now + 0.13);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          osc.start(now);
          osc.stop(now + 0.145);
        } else if (kind === 'roll') {
          // Sonic-style spin-dash zip/whir sound
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(190, now);
          osc.frequency.exponentialRampToValueAtTime(520, now + 0.08);
          osc.frequency.exponentialRampToValueAtTime(340, now + 0.16);
          gain.gain.setValueAtTime(0.065, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
          osc.start(now);
          osc.stop(now + 0.175);
        } else if (kind === 'coin') {
          const base = 760 + Math.min(streak, 12) * 35;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(base, now);
          osc.frequency.setValueAtTime(base * 1.25, now + 0.045);
          gain.gain.setValueAtTime(0.06, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
          osc.start(now);
          osc.stop(now + 0.115);
        } else if (kind === 'powerup') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(440, now);
          osc.frequency.setValueAtTime(554, now + 0.06);
          osc.frequency.setValueAtTime(659, now + 0.12);
          osc.frequency.setValueAtTime(880, now + 0.18);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
          osc.start(now);
          osc.stop(now + 0.29);
        } else if (kind === 'shield') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(340, now);
          osc.frequency.exponentialRampToValueAtTime(90, now + 0.22);
          gain.gain.setValueAtTime(0.11, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
          osc.start(now);
          osc.stop(now + 0.25);
        } else if (kind === 'stumble') {
          osc.type = 'square';
          osc.frequency.setValueAtTime(180, now);
          osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
          osc.start(now);
          osc.stop(now + 0.16);
        } else {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(200, now);
          osc.frequency.exponentialRampToValueAtTime(55, now + 0.3);
          gain.gain.setValueAtTime(0.12, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
          osc.start(now);
          osc.stop(now + 0.33);
        }
      } catch {
        // Ignore audio errors when autoplay is blocked
      }
    },
    []
  );

  const spawnParticles = useCallback(
    (w: GameWorld, sx: number, sy: number, color: string, count: number, spread = 180) => {
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * spread;
        w.particles.push({
          x: sx,
          y: sy,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 45,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          color,
          size: 2.5 + Math.random() * 3.5,
        });
      }
    },
    []
  );

  const finalizeRun = useCallback(
    async (playCrashSound: boolean) => {
      const w = worldRef.current;
      if (w.phase !== 'PLAYING' || submittingRef.current) return;
      w.phase = 'GAME_OVER';
      setPhase('GAME_OVER');
      if (playCrashSound) {
        playSound('crash');
      }

      const finalScore = Math.max(0, Math.floor(w.score));
      const durationMs = Math.max(500, Math.round(performance.now() - w.runStartMs));
      const token = w.sessionToken;
      w.sessionToken = null;

      setHudScore(finalScore);
      setHudCoins(w.coins);
      setLocalBest((prev) => Math.max(prev, finalScore));

      if (!token) return;

      submittingRef.current = true;
      setIsSubmitting(true);
      setRunError(null);
      try {
        const result = await onSubmitRun({
          session_token: token,
          score: finalScore,
          duration_ms: durationMs,
        });
        setLastResult(result);
        setLocalBest((prev) => Math.max(prev, result.best_score));
      } catch (err) {
        setRunError(err instanceof Error ? err.message : 'Не удалось сохранить результат.');
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [onSubmitRun, playSound]
  );

  const handleFinishEarly = useCallback(() => {
    if (worldRef.current.phase !== 'PLAYING') return;
    void finalizeRun(false);
  }, [finalizeRun]);

  const spawnCoinLine = useCallback(
    (w: GameWorld, lane: LaneIndex, zStart: number, count: number, spacing: number, y: number, arcHeight = 0) => {
      for (let i = 0; i < count; i += 1) {
        const t = count > 1 ? i / (count - 1) : 0.5;
        const arc = arcHeight > 0 ? Math.sin(t * Math.PI) * arcHeight : 0;
        w.coinItems.push({
          id: w.nextEntityId++,
          lane,
          x: lane * LANE_WIDTH,
          y: y + arc,
          z: zStart + i * spacing,
          collected: false,
        });
      }
    },
    []
  );

  const spawnWave = useCallback(
    (w: GameWorld, baseZ: number) => {
      const lanes: LaneIndex[] = [-1, 0, 1];
      const pickPalette = () =>
        TRAIN_PALETTES[Math.floor(Math.random() * TRAIN_PALETTES.length)];

      // Shuffle lanes to guarantee varied layouts with at least 1 guaranteed safe route
      const shuffled = [...lanes].sort(() => Math.random() - 0.5);
      const patternRoll = Math.random();
      let waveLength = 22;

      if (patternRoll < 0.26) {
        // Pattern 1: One static train + one ramp train + open coin lane
        const trainLane = shuffled[0];
        const rampLane = shuffled[1];
        const openLane = shuffled[2];
        const p1 = pickPalette();
        const p2 = pickPalette();
        const len1 = 15 + Math.random() * 5;
        const len2 = 16 + Math.random() * 6;
        w.obstacles.push({
          id: w.nextEntityId++,
          kind: 'train_static',
          lane: trainLane,
          zStart: baseZ,
          zEnd: baseZ + len1,
          color: p1.body,
          accent: p1.accent,
        });
        w.obstacles.push({
          id: w.nextEntityId++,
          kind: 'train_ramp',
          lane: rampLane,
          zStart: baseZ,
          zEnd: baseZ + len2,
          color: p2.body,
          accent: p2.accent,
        });
        // Coins on top of the ramp train!
        spawnCoinLine(w, rampLane, baseZ + 5.5, 5, 2.6, TRAIN_HEIGHT + 0.42);
        // Coins on open lane
        spawnCoinLine(w, openLane, baseZ + 2, 4, 3.0, 0.48);
        waveLength = Math.max(len1, len2) + 12;
      } else if (patternRoll < 0.5) {
        // Pattern 2: Barriers across 2 or 3 lanes (always jumpable or rollable!)
        const laneA = shuffled[0];
        const laneB = shuffled[1];
        const laneC = shuffled[2];

        const kindA: ObstacleKind = Math.random() < 0.55 ? 'barrier_low' : 'barrier_high';
        const kindB: ObstacleKind = kindA === 'barrier_low' ? 'barrier_high' : 'barrier_low';

        w.obstacles.push({
          id: w.nextEntityId++,
          kind: kindA,
          lane: laneA,
          zStart: baseZ,
          zEnd: baseZ + 1.1,
          color: '#EF4444',
          accent: '#FACC15',
        });
        w.obstacles.push({
          id: w.nextEntityId++,
          kind: kindB,
          lane: laneB,
          zStart: baseZ,
          zEnd: baseZ + 1.1,
          color: '#EF4444',
          accent: '#FACC15',
        });

        if (kindA === 'barrier_low') {
          spawnCoinLine(w, laneA, baseZ - 3.5, 5, 1.8, 0.48, 0.95);
        }
        spawnCoinLine(w, laneC, baseZ - 2, 5, 2.7, 0.48);
        waveLength = 17;
      } else if (patternRoll < 0.74) {
        // Pattern 3: Oncoming moving train + side barrier + safe lane
        const movingLane = shuffled[0];
        const barrierLane = shuffled[1];
        const safeLane = shuffled[2];
        const pal = pickPalette();

        w.obstacles.push({
          id: w.nextEntityId++,
          kind: 'train_moving',
          lane: movingLane,
          zStart: baseZ + 18,
          zEnd: baseZ + 34,
          color: pal.body,
          accent: pal.accent,
        });
        w.obstacles.push({
          id: w.nextEntityId++,
          kind: Math.random() < 0.5 ? 'barrier_low' : 'barrier_high',
          lane: barrierLane,
          zStart: baseZ + 3,
          zEnd: baseZ + 4.1,
          color: '#EF4444',
          accent: '#FACC15',
        });
        spawnCoinLine(w, safeLane, baseZ + 1, 6, 2.7, 0.48);
        waveLength = 24;
      } else {
        // Pattern 4: Two static trains creating a corridor + barrier in the corridor
        const trainLane1 = shuffled[0];
        const trainLane2 = shuffled[1];
        const corridorLane = shuffled[2];
        const p1 = pickPalette();
        const p2 = pickPalette();
        const len = 18 + Math.random() * 6;

        w.obstacles.push({
          id: w.nextEntityId++,
          kind: Math.random() < 0.55 ? 'train_ramp' : 'train_static',
          lane: trainLane1,
          zStart: baseZ,
          zEnd: baseZ + len,
          color: p1.body,
          accent: p1.accent,
        });
        w.obstacles.push({
          id: w.nextEntityId++,
          kind: 'train_static',
          lane: trainLane2,
          zStart: baseZ + 2,
          zEnd: baseZ + len,
          color: p2.body,
          accent: p2.accent,
        });
        // Jumpable or rollable barrier mid-corridor
        const barKind: ObstacleKind = Math.random() < 0.5 ? 'barrier_low' : 'barrier_high';
        w.obstacles.push({
          id: w.nextEntityId++,
          kind: barKind,
          lane: corridorLane,
          zStart: baseZ + len * 0.45,
          zEnd: baseZ + len * 0.45 + 1.1,
          color: '#EF4444',
          accent: '#FACC15',
        });

        spawnCoinLine(
          w,
          corridorLane,
          baseZ + 2,
          5,
          2.6,
          0.48,
          barKind === 'barrier_low' ? 0.9 : 0
        );
        waveLength = len + 13;
      }

      // Periodically spawn a power-up (hoverboard / magnet / x2 multiplier)
      if (Math.random() < 0.24) {
        const powerupLane = shuffled[2];
        const kinds: PowerupKind[] = ['hoverboard', 'magnet', 'multiplier'];
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        w.powerups.push({
          id: w.nextEntityId++,
          kind,
          lane: powerupLane,
          y: 0.65,
          z: baseZ + waveLength * 0.55,
          collected: false,
        });
      }

      const speedFactor = Math.max(0, (w.speed - INITIAL_SPEED) / (MAX_SPEED - INITIAL_SPEED));
      w.nextSpawnZ = baseZ + waveLength + speedFactor * 8;
    },
    [spawnCoinLine]
  );

  const shiftLane = useCallback(
    (delta: -1 | 1) => {
      const w = worldRef.current;
      if (w.phase !== 'PLAYING') return;
      const next = Math.max(-1, Math.min(1, w.lane + delta)) as LaneIndex;
      if (next === w.lane) return;
      w.prevLane = w.lane;
      w.lane = next;
      playSound('lane');
    },
    [playSound]
  );

  const triggerJump = useCallback(() => {
    const w = worldRef.current;
    if (w.phase !== 'PLAYING') return;
    if (w.onGround || w.onTrainRoof) {
      w.playerVy = JUMP_VEL;
      w.onGround = false;
      w.onTrainRoof = false;
      w.rollTimer = 0;
      playSound('jump');
    }
  }, [playSound]);

  const triggerRoll = useCallback(() => {
    const w = worldRef.current;
    if (w.phase !== 'PLAYING') return;
    if (!w.onGround && !w.onTrainRoof) {
      // Fast-fall slam into roll!
      w.playerVy = Math.min(w.playerVy, FAST_FALL_VEL);
    }
    w.rollTimer = ROLL_DURATION;
    playSound('roll');
  }, [playSound]);

  const startGame = useCallback(async () => {
    if (!config.enabled || isStarting || submittingRef.current) return;
    setIsStarting(true);
    setRunError(null);
    setLastResult(null);
    try {
      const token = await onStartSession();
      const fresh = createInitialWorld();
      fresh.phase = 'PLAYING';
      fresh.sessionToken = token;
      fresh.runStartMs = performance.now();
      // Seed initial coin guide + first waves ahead
      spawnCoinLine(fresh, 0, 14, 5, 2.6, 0.48);
      spawnWave(fresh, 32);
      spawnWave(fresh, fresh.nextSpawnZ);
      spawnWave(fresh, fresh.nextSpawnZ);
      worldRef.current = fresh;
      lastFrameMsRef.current = performance.now();
      setHudScore(0);
      setHudCoins(0);
      setHudPowerups({ hoverboard: 0, magnet: 0, multiplier: 0 });
      setPhase('PLAYING');
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Не удалось запустить игру.');
    } finally {
      setIsStarting(false);
    }
  }, [config.enabled, isStarting, onStartSession, spawnCoinLine, spawnWave]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const w = worldRef.current;
      if (w.phase !== 'PLAYING') {
        if ((e.code === 'Space' || e.code === 'Enter') && w.phase === 'TITLE_MENU') {
          e.preventDefault();
          void startGame();
        }
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        shiftLane(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        shiftLane(1);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
        e.preventDefault();
        triggerJump();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        triggerRoll();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shiftLane, startGame, triggerJump, triggerRoll]);

  // Main update + render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let hudSyncAccum = 0;

    const handleObstacleCollision = (w: GameWorld, obs: Obstacle, isSideBump: boolean) => {
      if (w.hoverboardTimer > 0) {
        // Hoverboard shield saves the player & blasts nearby obstacles!
        w.hoverboardTimer = 0;
        w.shieldFlashTimer = 0.65;
        w.shakeTimer = 0.35;
        w.obstacles = w.obstacles.filter((o) => o.zStart > 16 || o.zEnd < -2);
        const p = projectPoint(w.playerX, w.playerY + 0.5, 0, w.playerX * 0.32, 2.55 + w.playerY * 0.45);
        spawnParticles(w, p.x, p.y, '#D4A853', 26, 260);
        playSound('shield');
        return;
      }

      if (isSideBump && w.stumbleTimer <= 0) {
        // Classic Subway Surfers stumble bounce back to previous lane
        w.lane = w.prevLane;
        w.stumbleTimer = STUMBLE_DURATION;
        w.shakeTimer = 0.25;
        const p = projectPoint(w.playerX, w.playerY + 0.4, 0, w.playerX * 0.32, 2.55 + w.playerY * 0.45);
        spawnParticles(w, p.x, p.y, '#F87171', 12, 140);
        playSound('stumble');
        return;
      }

      // Crash -> Game Over
      w.shakeTimer = 0.4;
      const p = projectPoint(w.playerX, w.playerY + 0.4, 0, w.playerX * 0.32, 2.55 + w.playerY * 0.45);
      spawnParticles(w, p.x, p.y, '#EF4444', 24, 230);
      void finalizeRun(true);
      void obs;
    };

    const update = (dt: number) => {
      const w = worldRef.current;

      // Update particles even in GAME_OVER so explosion finishes smoothly
      for (const pt of w.particles) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 460 * dt;
        pt.life -= dt;
      }
      w.particles = w.particles.filter((pt) => pt.life > 0);
      if (w.shakeTimer > 0) w.shakeTimer = Math.max(0, w.shakeTimer - dt);
      if (w.shieldFlashTimer > 0) w.shieldFlashTimer = Math.max(0, w.shieldFlashTimer - dt);

      if (w.phase !== 'PLAYING') {
        if (w.phase === 'TITLE_MENU') {
          w.distance += 10 * dt;
        }
        return;
      }

      w.elapsedSec += dt;
      w.speed = Math.min(MAX_SPEED, INITIAL_SPEED + w.elapsedSec * SPEED_ACCEL);
      const dz = w.speed * dt;
      w.distance += dz;

      const mult = w.multiplierTimer > 0 ? 2 : 1;
      w.score += dz * 1.15 * mult;

      // Timers
      if (w.rollTimer > 0) w.rollTimer = Math.max(0, w.rollTimer - dt);
      if (w.stumbleTimer > 0) w.stumbleTimer = Math.max(0, w.stumbleTimer - dt);
      if (w.hoverboardTimer > 0) w.hoverboardTimer = Math.max(0, w.hoverboardTimer - dt);
      if (w.magnetTimer > 0) w.magnetTimer = Math.max(0, w.magnetTimer - dt);
      if (w.multiplierTimer > 0) w.multiplierTimer = Math.max(0, w.multiplierTimer - dt);
      if (w.coinStreakTimer > 0) {
        w.coinStreakTimer -= dt;
        if (w.coinStreakTimer <= 0) w.coinStreak = 0;
      }

      // Smooth lateral lane interpolation
      const targetX = w.lane * LANE_WIDTH;
      const prevPlayerX = w.playerX;
      w.playerX += (targetX - w.playerX) * Math.min(1, dt * 15);

      // Advance world entities toward player
      w.nextSpawnZ -= dz;
      while (w.nextSpawnZ < Z_FAR) {
        spawnWave(w, w.nextSpawnZ);
      }

      for (const obs of w.obstacles) {
        const extra = obs.kind === 'train_moving' ? dz * 0.58 : 0;
        obs.zStart -= dz + extra;
        obs.zEnd -= dz + extra;
      }
      w.obstacles = w.obstacles.filter((obs) => obs.zEnd > -8);

      for (const coin of w.coinItems) {
        coin.z -= dz;
      }
      w.coinItems = w.coinItems.filter((c) => !c.collected && c.z > -4);

      for (const pu of w.powerups) {
        pu.z -= dz;
      }
      w.powerups = w.powerups.filter((p) => !p.collected && p.z > -4);

      // Determine ground/roof/ramp support height under player (at z = 0)
      let supportY = 0;
      let supportedByTrain = false;
      for (const obs of w.obstacles) {
        if (obs.kind !== 'train_static' && obs.kind !== 'train_ramp' && obs.kind !== 'train_moving') {
          continue;
        }
        const laneCenter = obs.lane * LANE_WIDTH;
        if (Math.abs(w.playerX - laneCenter) > LANE_WIDTH * 0.46) continue;

        if (obs.kind === 'train_ramp') {
          const rampEndZ = Math.min(obs.zEnd, obs.zStart + RAMP_LENGTH);
          if (obs.zStart <= 0.35 && rampEndZ >= -0.35) {
            // Sloped ramp spans [obs.zStart, obs.zStart + RAMP_LENGTH]
            const progressOnRamp = Math.max(0, Math.min(1, (0 - obs.zStart) / RAMP_LENGTH));
            const rampY = progressOnRamp * TRAIN_HEIGHT;
            if (w.playerY >= rampY - 0.55) {
              supportY = Math.max(supportY, rampY);
              supportedByTrain = true;
            }
          } else if (rampEndZ < -0.35 && obs.zEnd >= -0.55) {
            if (w.playerY >= TRAIN_HEIGHT - 0.45) {
              supportY = Math.max(supportY, TRAIN_HEIGHT);
              supportedByTrain = true;
            }
          }
        } else if (obs.zStart <= 0.45 && obs.zEnd >= -0.55) {
          if (w.playerY >= TRAIN_HEIGHT - 0.42) {
            supportY = Math.max(supportY, TRAIN_HEIGHT);
            supportedByTrain = true;
          }
        }
      }

      w.groundY = supportY;

      // Vertical physics
      w.playerVy += GRAVITY * dt;
      w.playerY += w.playerVy * dt;

      if (w.playerY <= supportY) {
        if (!w.onGround && !w.onTrainRoof && w.playerVy < -8) {
          const p = projectPoint(w.playerX, supportY, 0, w.playerX * 0.32, 2.55 + w.playerY * 0.45);
          spawnParticles(w, p.x, p.y, '#9A968E', 6, 85);
        }
        w.playerY = supportY;
        w.playerVy = 0;
        w.onGround = !supportedByTrain;
        w.onTrainRoof = supportedByTrain;
      } else {
        w.onGround = false;
        w.onTrainRoof = false;
      }

      // Collision checks with obstacles
      const playerBottom = w.playerY;
      const playerTop = w.playerY + (w.rollTimer > 0 ? 0.56 : 1.18);

      for (const obs of w.obstacles) {
        if (obs.zStart > 0.65 || obs.zEnd < -0.55) continue;
        const laneCenter = obs.lane * LANE_WIDTH;
        const dx = Math.abs(w.playerX - laneCenter);
        if (dx > LANE_WIDTH * 0.42) continue;

        if (obs.kind === 'barrier_low') {
          if (playerBottom < LOW_BARRIER_HEIGHT - 0.08) {
            handleObstacleCollision(w, obs, false);
            return;
          }
        } else if (obs.kind === 'barrier_high') {
          if (playerTop > HIGH_BARRIER_BOTTOM + 0.04 && playerBottom < HIGH_BARRIER_TOP) {
            handleObstacleCollision(w, obs, false);
            return;
          }
        } else {
          // Train collision
          if (obs.kind === 'train_ramp' && obs.zStart <= 0.65 && obs.zStart + RAMP_LENGTH >= -0.45) {
            // Safe to climb the ramp!
            continue;
          }
          if (playerBottom >= TRAIN_HEIGHT - 0.35) {
            // Safely on top of the train roof
            continue;
          }
          // Check if player just swiped sideways into the train side
          const wasInOtherLane = Math.abs(prevPlayerX - laneCenter) > LANE_WIDTH * 0.42;
          const isMidTrain = obs.zStart < -0.6;
          handleObstacleCollision(w, obs, wasInOtherLane || isMidTrain);
          return;
        }
      }

      // Collect coins (with optional magnet pull!)
      const camX = w.playerX * 0.32;
      const camY = 2.55 + w.playerY * 0.45;
      for (const coin of w.coinItems) {
        if (coin.collected) continue;
        if (w.magnetTimer > 0 && coin.z < 24 && coin.z > -1.5) {
          coin.x += (w.playerX - coin.x) * Math.min(1, dt * 13);
          coin.y += (w.playerY + 0.65 - coin.y) * Math.min(1, dt * 13);
          coin.z += (0 - coin.z) * Math.min(1, dt * 9);
        }
        const hitDx = Math.abs(coin.x - w.playerX);
        const hitDy = Math.abs(coin.y - (w.playerY + 0.58));
        const hitDz = Math.abs(coin.z);
        if (hitDx < 0.78 && hitDy < 0.85 && hitDz < 1.25) {
          coin.collected = true;
          w.coins += 1;
          w.score += 10 * mult;
          w.coinStreak += 1;
          w.coinStreakTimer = 1.1;
          const sp = projectPoint(coin.x, coin.y, Math.max(0, coin.z), camX, camY);
          spawnParticles(w, sp.x, sp.y, '#FACC15', 5, 110);
          playSound('coin', w.coinStreak);
        }
      }

      // Collect power-ups
      for (const pu of w.powerups) {
        if (pu.collected) continue;
        const puX = pu.lane * LANE_WIDTH;
        if (
          Math.abs(puX - w.playerX) < 0.82 &&
          Math.abs(pu.y - (w.playerY + 0.65)) < 1.0 &&
          Math.abs(pu.z) < 1.4
        ) {
          pu.collected = true;
          const sp = projectPoint(puX, pu.y, Math.max(0, pu.z), camX, camY);
          if (pu.kind === 'hoverboard') {
            w.hoverboardTimer = HOVERBOARD_DURATION;
            spawnParticles(w, sp.x, sp.y, '#D4A853', 16, 170);
          } else if (pu.kind === 'magnet') {
            w.magnetTimer = MAGNET_DURATION;
            spawnParticles(w, sp.x, sp.y, '#38BDF8', 16, 170);
          } else {
            w.multiplierTimer = MULTIPLIER_DURATION;
            spawnParticles(w, sp.x, sp.y, '#22C55E', 16, 170);
          }
          playSound('powerup');
        }
      }

      // Hoverboard spark trail
      if (w.hoverboardTimer > 0 && Math.random() < 0.45) {
        const sp = projectPoint(w.playerX, w.playerY + 0.08, -0.2, camX, camY);
        w.particles.push({
          x: sp.x + (Math.random() - 0.5) * 18,
          y: sp.y + 4,
          vx: (Math.random() - 0.5) * 35,
          vy: 35 + Math.random() * 45,
          life: 0.22,
          maxLife: 0.22,
          color: '#D4A853',
          size: 3,
        });
      }

      // Sonic spin-ball electric sparks & ground friction dust while rolling
      if (w.rollTimer > 0) {
        const sp = projectPoint(w.playerX, w.playerY + 0.14, -0.15, camX, camY);
        if (Math.random() < 0.85) {
          const isSpark = Math.random() < 0.7;
          w.particles.push({
            x: sp.x + (Math.random() - 0.5) * 26,
            y: sp.y + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * (isSpark ? 150 : 70),
            vy: isSpark ? -65 - Math.random() * 90 : -20 - Math.random() * 40,
            life: isSpark ? 0.2 + Math.random() * 0.12 : 0.26,
            maxLife: 0.32,
            color: isSpark
              ? Math.random() < 0.55
                ? '#38BDF8'
                : '#93C5FD'
              : '#CBD5E1',
            size: isSpark ? 2.2 + Math.random() * 2.4 : 3.2 + Math.random() * 2.5,
          });
        }
      }

      // Sync React HUD ~12 times/sec
      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.08) {
        hudSyncAccum = 0;
        setHudScore(Math.floor(w.score));
        setHudCoins(w.coins);
        setHudPowerups({
          hoverboard: Math.ceil(w.hoverboardTimer),
          magnet: Math.ceil(w.magnetTimer),
          multiplier: Math.ceil(w.multiplierTimer),
        });
      }
    };

    const drawEnvironment = (w: GameWorld, camX: number, camY: number) => {
      // Twilight urban sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y + 20);
      skyGrad.addColorStop(0, '#0C0F1C');
      skyGrad.addColorStop(0.55, '#192038');
      skyGrad.addColorStop(1, '#3B2828');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, CANVAS_W, HORIZON_Y + 12);

      // Warm horizon glow
      const sunGlow = ctx.createRadialGradient(
        CANVAS_W / 2 - camX * 14,
        HORIZON_Y,
        10,
        CANVAS_W / 2 - camX * 14,
        HORIZON_Y,
        240
      );
      sunGlow.addColorStop(0, 'rgba(212, 168, 83, 0.28)');
      sunGlow.addColorStop(0.5, 'rgba(217, 119, 6, 0.12)');
      sunGlow.addColorStop(1, 'rgba(11, 11, 14, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, CANVAS_W, HORIZON_Y + 30);

      // Parallax city skyline
      for (const b of w.skyline) {
        const bx = b.x - camX * 8;
        const by = HORIZON_Y - b.h;
        ctx.fillStyle = b.tone;
        ctx.fillRect(bx, by, b.w, b.h + 4);
        // Subtle lit building windows
        ctx.fillStyle = 'rgba(245, 224, 160, 0.22)';
        for (let wy = by + 8; wy < HORIZON_Y - 10; wy += 12) {
          for (let wx = bx + 6; wx < bx + b.w - 8; wx += 10) {
            if (((Math.floor(wx) + Math.floor(wy) + b.windowSeed) % 5) === 0) {
              ctx.fillRect(wx, wy, 4, 5);
            }
          }
        }
      }

      // Ground gravel bed
      const groundGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, CANVAS_H);
      groundGrad.addColorStop(0, '#18181F');
      groundGrad.addColorStop(0.35, '#201F28');
      groundGrad.addColorStop(1, '#121217');
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, HORIZON_Y, CANVAS_W, CANVAS_H - HORIZON_Y);

      const roadHalf = LANE_WIDTH * 1.65;
      const pFL = projectPoint(-roadHalf, 0, -3.5, camX, camY);
      const pFR = projectPoint(roadHalf, 0, -3.5, camX, camY);
      const pBL = projectPoint(-roadHalf, 0, Z_FAR, camX, camY);
      const pBR = projectPoint(roadHalf, 0, Z_FAR, camX, camY);

      // Track ballast polygon
      drawQuad(ctx, pFL, pFR, pBR, pBL, '#1B1A22');

      // Side brick retaining walls
      const wallH = 2.0;
      const pFLTop = projectPoint(-roadHalf - 0.5, wallH, -3.5, camX, camY);
      const pBLTop = projectPoint(-roadHalf - 0.5, wallH, Z_FAR, camX, camY);
      drawQuad(ctx, pFL, pBL, pBLTop, pFLTop, '#251D22');

      const pFRTop = projectPoint(roadHalf + 0.5, wallH, -3.5, camX, camY);
      const pBRTop = projectPoint(roadHalf + 0.5, wallH, Z_FAR, camX, camY);
      drawQuad(ctx, pFR, pBR, pBRTop, pFRTop, '#251D22');

      // Side curb highlight strips
      drawQuad(
        ctx,
        projectPoint(-roadHalf, 0.08, -3.5, camX, camY),
        projectPoint(-roadHalf + 0.14, 0.08, -3.5, camX, camY),
        projectPoint(-roadHalf + 0.14, 0.08, Z_FAR, camX, camY),
        projectPoint(-roadHalf, 0.08, Z_FAR, camX, camY),
        'rgba(212, 168, 83, 0.22)'
      );
      drawQuad(
        ctx,
        projectPoint(roadHalf - 0.14, 0.08, -3.5, camX, camY),
        projectPoint(roadHalf, 0.08, -3.5, camX, camY),
        projectPoint(roadHalf, 0.08, Z_FAR, camX, camY),
        projectPoint(roadHalf - 0.14, 0.08, Z_FAR, camX, camY),
        'rgba(212, 168, 83, 0.22)'
      );

      // Wooden sleepers scrolling along all 3 tracks
      const sleeperSpacing = 2.6;
      const offset = w.distance % sleeperSpacing;
      for (let z = Z_FAR; z > -3; z -= sleeperSpacing) {
        const sz = z - offset;
        if (sz < -2.5 || sz > Z_FAR) continue;
        const alpha = Math.max(0.06, Math.min(0.65, 1 - sz / Z_FAR));
        ctx.strokeStyle = `rgba(110, 92, 76, ${alpha.toFixed(2)})`;
        ctx.lineWidth = Math.max(1, (FOCAL / (sz - CAM_Z)) * 0.09);
        for (const lane of [-1, 0, 1] as const) {
          const cx = lane * LANE_WIDTH;
          const a = projectPoint(cx - 0.55, 0, sz, camX, camY);
          const b = projectPoint(cx + 0.55, 0, sz, camX, camY);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Steel rails (2 per lane)
      for (const lane of [-1, 0, 1] as const) {
        const cx = lane * LANE_WIDTH;
        for (const railOff of [-0.42, 0.42]) {
          const nearP = projectPoint(cx + railOff, 0.02, -3.5, camX, camY);
          const farP = projectPoint(cx + railOff, 0.02, Z_FAR, camX, camY);
          ctx.strokeStyle = '#737688';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(nearP.x, nearP.y);
          ctx.lineTo(farP.x, farP.y);
          ctx.stroke();

          // Subtle specular gleam
          ctx.strokeStyle = 'rgba(245, 243, 238, 0.22)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(nearP.x, nearP.y);
          ctx.lineTo(farP.x, farP.y);
          ctx.stroke();
        }
      }

      // Overhead catenary steel arches rushing past
      const archSpacing = 28;
      const archOffset = w.distance % archSpacing;
      for (let z = Z_FAR; z > 0; z -= archSpacing) {
        const az = z - archOffset;
        if (az < 1 || az > Z_FAR - 4) continue;
        const alpha = Math.max(0.08, Math.min(0.45, 1 - az / Z_FAR));
        const pLB = projectPoint(-roadHalf - 0.25, 0, az, camX, camY);
        const pLT = projectPoint(-roadHalf - 0.25, 3.6, az, camX, camY);
        const pRT = projectPoint(roadHalf + 0.25, 3.6, az, camX, camY);
        const pRB = projectPoint(roadHalf + 0.25, 0, az, camX, camY);
        ctx.strokeStyle = `rgba(148, 163, 184, ${alpha.toFixed(2)})`;
        ctx.lineWidth = Math.max(1.5, pLB.scale * 0.08);
        ctx.beginPath();
        ctx.moveTo(pLB.x, pLB.y);
        ctx.lineTo(pLT.x, pLT.y);
        ctx.lineTo(pRT.x, pRT.y);
        ctx.lineTo(pRB.x, pRB.y);
        ctx.stroke();
      }
    };

    const drawObstacle = (obs: Obstacle, camX: number, camY: number) => {
      if (obs.zEnd < -4 || obs.zStart > Z_FAR) return;
      const cx = obs.lane * LANE_WIDTH;
      const zFront = Math.max(-4.5, obs.zStart);
      const zBack = Math.min(Z_FAR, obs.zEnd);
      if (zBack <= zFront) return;

      if (obs.kind === 'barrier_low') {
        const halfW = 0.64;
        const bl = projectPoint(cx - halfW, 0, zFront, camX, camY);
        const br = projectPoint(cx + halfW, 0, zFront, camX, camY);
        const tl = projectPoint(cx - halfW, LOW_BARRIER_HEIGHT, zFront, camX, camY);
        const tr = projectPoint(cx + halfW, LOW_BARRIER_HEIGHT, zFront, camX, camY);

        // Legs
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = Math.max(2, bl.scale * 0.08);
        ctx.beginPath();
        ctx.moveTo(bl.x + (br.x - bl.x) * 0.14, bl.y);
        ctx.lineTo(tl.x + (tr.x - tl.x) * 0.14, tl.y);
        ctx.moveTo(bl.x + (br.x - bl.x) * 0.86, bl.y);
        ctx.lineTo(tl.x + (tr.x - tl.x) * 0.86, tl.y);
        ctx.stroke();

        // Top warning plank
        const plankBottomL = projectPoint(cx - halfW, LOW_BARRIER_HEIGHT * 0.42, zFront, camX, camY);
        const plankBottomR = projectPoint(cx + halfW, LOW_BARRIER_HEIGHT * 0.42, zFront, camX, camY);
        drawQuad(ctx, plankBottomL, plankBottomR, tr, tl, '#DC2626', '#F5F3EE', 1.2);

        // Diagonal yellow warning stripes
        const stripes = 4;
        for (let i = 0; i < stripes; i += 1) {
          const t0 = i / stripes + 0.08;
          const t1 = t0 + 0.11;
          const sx0 = cx - halfW + halfW * 2 * t0;
          const sx1 = cx - halfW + halfW * 2 * t1;
          drawQuad(
            ctx,
            projectPoint(sx0, LOW_BARRIER_HEIGHT * 0.42, zFront, camX, camY),
            projectPoint(sx1, LOW_BARRIER_HEIGHT * 0.42, zFront, camX, camY),
            projectPoint(sx1, LOW_BARRIER_HEIGHT, zFront, camX, camY),
            projectPoint(sx0, LOW_BARRIER_HEIGHT, zFront, camX, camY),
            '#FACC15'
          );
        }
        return;
      }

      if (obs.kind === 'barrier_high') {
        const halfW = 0.66;
        const bl = projectPoint(cx - halfW, 0, zFront, camX, camY);
        const br = projectPoint(cx + halfW, 0, zFront, camX, camY);
        const tl = projectPoint(cx - halfW, HIGH_BARRIER_TOP, zFront, camX, camY);
        const tr = projectPoint(cx + halfW, HIGH_BARRIER_TOP, zFront, camX, camY);

        // Tall metal support poles
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = Math.max(2.5, bl.scale * 0.09);
        ctx.beginPath();
        ctx.moveTo(bl.x, bl.y);
        ctx.lineTo(tl.x, tl.y);
        ctx.moveTo(br.x, br.y);
        ctx.lineTo(tr.x, tr.y);
        ctx.stroke();

        // High overhead sign board (roll underneath!)
        const signBL = projectPoint(cx - halfW, HIGH_BARRIER_BOTTOM, zFront, camX, camY);
        const signBR = projectPoint(cx + halfW, HIGH_BARRIER_BOTTOM, zFront, camX, camY);
        drawQuad(ctx, signBL, signBR, tr, tl, '#B91C1C', '#FDE047', 1.6);

        // Inner dark stripe + down arrow cue
        const midY = (HIGH_BARRIER_BOTTOM + HIGH_BARRIER_TOP) / 2;
        const arrowC = projectPoint(cx, midY, zFront, camX, camY);
        const sz = Math.max(4, arrowC.scale * 0.18);
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.moveTo(arrowC.x - sz, arrowC.y - sz * 0.4);
        ctx.lineTo(arrowC.x + sz, arrowC.y - sz * 0.4);
        ctx.lineTo(arrowC.x, arrowC.y + sz * 0.7);
        ctx.closePath();
        ctx.fill();
        return;
      }

      // Train carriage (static, ramp, or oncoming moving) with exact near-plane clipping
      const halfW = 0.66;
      const rawRampEndZ =
        obs.kind === 'train_ramp' ? Math.min(obs.zEnd, obs.zStart + RAMP_LENGTH) : obs.zStart;

      // Flat body spans [rawRampEndZ, obs.zEnd], clipped to [Z_NEAR, Z_FAR]
      const bodyZ0 = Math.max(Z_NEAR, rawRampEndZ);
      const bodyZ1 = Math.min(Z_FAR, obs.zEnd);

      if (bodyZ1 > bodyZ0) {
        const fBL = projectPoint(cx - halfW, 0, bodyZ0, camX, camY);
        const fBR = projectPoint(cx + halfW, 0, bodyZ0, camX, camY);
        const fTL = projectPoint(cx - halfW, TRAIN_HEIGHT, bodyZ0, camX, camY);
        const fTR = projectPoint(cx + halfW, TRAIN_HEIGHT, bodyZ0, camX, camY);

        const bBL = projectPoint(cx - halfW, 0, bodyZ1, camX, camY);
        const bBR = projectPoint(cx + halfW, 0, bodyZ1, camX, camY);
        const bTL = projectPoint(cx - halfW, TRAIN_HEIGHT, bodyZ1, camX, camY);
        const bTR = projectPoint(cx + halfW, TRAIN_HEIGHT, bodyZ1, camX, camY);

        // Visible side face (whichever side faces the camera)
        if (cx > camX + 0.05) {
          drawQuad(ctx, fBL, bBL, bTL, fTL, '#121826', 'rgba(255,255,255,0.08)');
        } else if (cx < camX - 0.05) {
          drawQuad(ctx, fBR, bBR, bTR, fTR, '#121826', 'rgba(255,255,255,0.08)');
        }

        // Train roof (walkable surface)
        drawQuad(ctx, fTL, fTR, bTR, bTL, '#2D3448', 'rgba(255,255,255,0.12)');
        // Roof centerline rib
        const rMidF = projectPoint(cx, TRAIN_HEIGHT + 0.01, bodyZ0, camX, camY);
        const rMidB = projectPoint(cx, TRAIN_HEIGHT + 0.01, bodyZ1, camX, camY);
        ctx.strokeStyle = 'rgba(212, 168, 83, 0.22)';
        ctx.lineWidth = Math.max(1, rMidF.scale * 0.06);
        ctx.beginPath();
        ctx.moveTo(rMidF.x, rMidF.y);
        ctx.lineTo(rMidB.x, rMidB.y);
        ctx.stroke();

        // Draw front face ONLY when the train nose is still ahead of the camera near plane
        if (obs.kind !== 'train_ramp' && obs.zStart >= Z_NEAR) {
          drawQuad(ctx, fBL, fBR, fTR, fTL, obs.color, 'rgba(255,255,255,0.16)', 1.2);

          // Accent livery stripe
          drawQuad(
            ctx,
            projectPoint(cx - halfW, TRAIN_HEIGHT * 0.36, bodyZ0, camX, camY),
            projectPoint(cx + halfW, TRAIN_HEIGHT * 0.36, bodyZ0, camX, camY),
            projectPoint(cx + halfW, TRAIN_HEIGHT * 0.47, bodyZ0, camX, camY),
            projectPoint(cx - halfW, TRAIN_HEIGHT * 0.47, bodyZ0, camX, camY),
            obs.accent
          );

          // Front windshield
          drawQuad(
            ctx,
            projectPoint(cx - halfW * 0.72, TRAIN_HEIGHT * 0.56, bodyZ0, camX, camY),
            projectPoint(cx + halfW * 0.72, TRAIN_HEIGHT * 0.56, bodyZ0, camX, camY),
            projectPoint(cx + halfW * 0.66, TRAIN_HEIGHT * 0.88, bodyZ0, camX, camY),
            projectPoint(cx - halfW * 0.66, TRAIN_HEIGHT * 0.88, bodyZ0, camX, camY),
            '#0E1726',
            'rgba(148, 163, 184, 0.35)',
            1
          );

          // Headlights (bright glowing amber beams if moving!)
          for (const side of [-0.42, 0.42]) {
            const hl = projectPoint(cx + side, TRAIN_HEIGHT * 0.2, bodyZ0, camX, camY);
            const rad = Math.max(2.2, hl.scale * 0.11);
            if (obs.kind === 'train_moving') {
              const glow = ctx.createRadialGradient(hl.x, hl.y, rad * 0.2, hl.x, hl.y, rad * 3.2);
              glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
              glow.addColorStop(0.4, 'rgba(250, 204, 21, 0.4)');
              glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
              ctx.fillStyle = glow;
              ctx.beginPath();
              ctx.arc(hl.x, hl.y, rad * 3.2, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = obs.kind === 'train_moving' ? '#FEF08A' : '#CBD5E1';
            ctx.beginPath();
            ctx.arc(hl.x, hl.y, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Draw sloped ramp anchored to true world coordinates [obs.zStart, rawRampEndZ], clipped to Z_NEAR
      if (obs.kind === 'train_ramp' && rawRampEndZ > Z_NEAR && obs.zStart < Z_FAR) {
        const rampZ0 = Math.max(Z_NEAR, obs.zStart);
        const rampZ1 = Math.min(Z_FAR, rawRampEndZ);
        if (rampZ1 > rampZ0) {
          const y0 = Math.max(0, Math.min(1, (rampZ0 - obs.zStart) / RAMP_LENGTH)) * TRAIN_HEIGHT;
          const y1 = Math.max(0, Math.min(1, (rampZ1 - obs.zStart) / RAMP_LENGTH)) * TRAIN_HEIGHT;

          const rampFL = projectPoint(cx - halfW, y0, rampZ0, camX, camY);
          const rampFR = projectPoint(cx + halfW, y0, rampZ0, camX, camY);
          const rampBL = projectPoint(cx - halfW, y1, rampZ1, camX, camY);
          const rampBR = projectPoint(cx + halfW, y1, rampZ1, camX, camY);

          drawQuad(ctx, rampFL, rampFR, rampBR, rampBL, '#D4A853', '#FEF08A', 1.4);

          // Upward chevron stripes anchored to the true ramp coordinates
          for (const t of [0.25, 0.55, 0.82]) {
            const rz = obs.zStart + RAMP_LENGTH * t;
            if (rz <= Z_NEAR + 0.2 || rz + 0.45 >= rampZ1) continue;
            const ry = TRAIN_HEIGHT * t + 0.02;
            const cL = projectPoint(cx - halfW * 0.65, ry, rz, camX, camY);
            const cR = projectPoint(cx + halfW * 0.65, ry, rz, camX, camY);
            const cTip = projectPoint(cx, ry + 0.08, rz + 0.45, camX, camY);
            ctx.strokeStyle = '#0B0B0E';
            ctx.lineWidth = Math.max(1.5, cL.scale * 0.06);
            ctx.beginPath();
            ctx.moveTo(cL.x, cL.y);
            ctx.lineTo(cTip.x, cTip.y);
            ctx.lineTo(cR.x, cR.y);
            ctx.stroke();
          }
        }
      }
    };

    const drawCoin = (coin: CoinItem, camX: number, camY: number, timeSec: number) => {
      if (coin.collected || coin.z < -2 || coin.z > Z_FAR) return;
      const p = projectPoint(coin.x, coin.y, coin.z, camX, camY);
      const r = Math.max(2.5, p.scale * 0.2);
      const spinScale = Math.max(0.25, Math.abs(Math.cos(timeSec * 5.2 + coin.id * 0.5)));

      // Soft shadow on train roof if elevated, otherwise on track bed
      const shadowBaseY = coin.y >= TRAIN_HEIGHT ? TRAIN_HEIGHT + 0.02 : 0.02;
      const sh = projectPoint(coin.x, shadowBaseY, coin.z, camX, camY);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(sh.x, sh.y, r * 0.75, r * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(spinScale, 1);
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = Math.max(1, r * 0.16);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(-r * 0.18, -r * 0.18, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawPowerup = (pu: PowerupItem, camX: number, camY: number, timeSec: number) => {
      if (pu.collected || pu.z < -2 || pu.z > Z_FAR) return;
      const bob = Math.sin(timeSec * 5 + pu.id) * 0.14;
      const p = projectPoint(pu.lane * LANE_WIDTH, pu.y + bob, pu.z, camX, camY);
      const r = Math.max(5, p.scale * 0.32);

      const palette =
        pu.kind === 'hoverboard'
          ? { glow: 'rgba(212, 168, 83, 0.45)', fill: '#D4A853', text: 'Щ' }
          : pu.kind === 'magnet'
            ? { glow: 'rgba(56, 189, 248, 0.45)', fill: '#38BDF8', text: 'М' }
            : { glow: 'rgba(34, 197, 94, 0.45)', fill: '#22C55E', text: '×2' };

      const grad = ctx.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, r * 2.1);
      grad.addColorStop(0, palette.glow);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0B0B0E';
      ctx.strokeStyle = palette.fill;
      ctx.lineWidth = Math.max(2, r * 0.18);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.fill;
      ctx.font = `700 ${Math.max(10, Math.round(r * 0.95))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(palette.text, p.x, p.y + 1);
    };

    const drawRunner = (w: GameWorld, camX: number, camY: number, timeSec: number) => {
      const targetX = w.lane * LANE_WIDTH;
      const lean = Math.max(-0.22, Math.min(0.22, (targetX - w.playerX) * 0.22));
      const isRolling = w.rollTimer > 0;
      const runCycle = timeSec * (w.speed * 0.48);

      // Shadow projected onto exact surface (rails, sloped ramp, or train roof) beneath runner
      const shadowY = w.groundY + 0.02;
      const sh = projectPoint(w.playerX, shadowY, 0, camX, camY);
      const altitude = Math.max(0, w.playerY - w.groundY);
      const shadowScale = Math.max(0.35, 1 - altitude * 0.38);
      if (isRolling) {
        const rollGroundGlow = ctx.createRadialGradient(
          sh.x,
          sh.y,
          2,
          sh.x,
          sh.y,
          34 * shadowScale
        );
        rollGroundGlow.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
        rollGroundGlow.addColorStop(0.55, 'rgba(37, 99, 235, 0.24)');
        rollGroundGlow.addColorStop(1, 'rgba(37, 99, 235, 0)');
        ctx.fillStyle = rollGroundGlow;
        ctx.beginPath();
        ctx.ellipse(sh.x, sh.y, 34 * shadowScale, 12 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(
        sh.x,
        sh.y,
        (isRolling ? 22 : 26) * shadowScale,
        (isRolling ? 7 : 8) * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Chasing Inspector indicator when stumbling!
      if (w.stumbleTimer > 0 && w.phase === 'PLAYING') {
        const insp = projectPoint(w.playerX, 0, -2.1, camX, camY);
        ctx.save();
        ctx.globalAlpha = Math.min(0.85, w.stumbleTimer * 0.4);
        ctx.fillStyle = '#1E3A8A';
        ctx.beginPath();
        ctx.ellipse(insp.x, insp.y - 36, 22, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(insp.x - 16, insp.y - 68, 32, 8);
        ctx.restore();
      }

      const base = projectPoint(w.playerX, w.playerY, 0, camX, camY);
      const s = base.scale / 84; // ~1.0 at z=0

      ctx.save();
      ctx.translate(base.x, base.y);
      ctx.scale(s, s);
      ctx.rotate(lean);

      // Active Hoverboard beneath runner's feet
      if (w.hoverboardTimer > 0) {
        const boardGlow = ctx.createRadialGradient(0, -4, 4, 0, -4, 46);
        boardGlow.addColorStop(0, 'rgba(212, 168, 83, 0.55)');
        boardGlow.addColorStop(1, 'rgba(212, 168, 83, 0)');
        ctx.fillStyle = boardGlow;
        ctx.beginPath();
        ctx.ellipse(0, -4, 46, 16, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#D4A853';
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-24, -10, 48, 10, 5);
        ctx.fill();
        ctx.stroke();
      }

      // Active Magnet halo
      if (w.magnetTimer > 0) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${(0.35 + Math.sin(timeSec * 10) * 0.2).toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -42, 42 + Math.sin(timeSec * 8) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (isRolling) {
        // Sonic the Hedgehog Spin-Ball / Spin-Dash animation
        const rollProgress = 1 - w.rollTimer / ROLL_DURATION;
        const tuckScale =
          rollProgress < 0.1
            ? 0.85 + (rollProgress / 0.1) * 0.15
            : rollProgress > 0.88
              ? 1 - ((rollProgress - 0.88) / 0.12) * 0.12
              : 1;
        const spinSpeed = 30;
        const spinAngle = timeSec * spinSpeed;
        const buzzY = Math.sin(timeSec * 62) * 1.4;
        const cy = -23 + buzzY;
        const coreR = 20.5 * tuckScale;

        // 1) Translucent afterimage / speed trail smears behind the ball
        for (let ghost = 2; ghost >= 1; ghost -= 1) {
          ctx.save();
          ctx.translate(-lean * 18 * ghost, cy + ghost * 4.5);
          ctx.scale(1.06 + ghost * 0.05, 0.86);
          ctx.fillStyle =
            ghost === 2 ? 'rgba(37, 99, 235, 0.16)' : 'rgba(56, 189, 248, 0.26)';
          ctx.beginPath();
          ctx.arc(0, 0, coreR * (1 + ghost * 0.08), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 2) Electric-blue Sonic spin aura glow
        const aura = ctx.createRadialGradient(0, cy, coreR * 0.35, 0, cy, coreR * 1.95);
        aura.addColorStop(0, 'rgba(125, 211, 252, 0.65)');
        aura.addColorStop(0.45, 'rgba(37, 99, 235, 0.42)');
        aura.addColorStop(1, 'rgba(37, 99, 235, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, cy, coreR * 1.95, 0, Math.PI * 2);
        ctx.fill();

        // 3) Spinning Sonic sawtooth quills silhouette
        ctx.save();
        ctx.translate(0, cy);
        ctx.scale(1.08, 0.94); // Subtle supersonic squash against the track

        const quillCount = 8;
        ctx.save();
        ctx.rotate(spinAngle);
        ctx.beginPath();
        for (let i = 0; i < quillCount; i += 1) {
          const a0 = (i / quillCount) * Math.PI * 2;
          const aTip = a0 + (Math.PI * 2) / (quillCount * 2.1);
          const a1 = ((i + 1) / quillCount) * Math.PI * 2;
          const innerR = coreR * 0.82;
          const outerR = coreR * 1.34;
          const x0 = Math.cos(a0) * innerR;
          const y0 = Math.sin(a0) * innerR;
          // Curved swept-back hedgehog quill tip
          const tipAngle = aTip - 0.16;
          const xTip = Math.cos(tipAngle) * outerR;
          const yTip = Math.sin(tipAngle) * outerR;
          const x1 = Math.cos(a1) * innerR;
          const y1 = Math.sin(a1) * innerR;
          if (i === 0) ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(
            Math.cos(a0 + 0.18) * (outerR * 0.96),
            Math.sin(a0 + 0.18) * (outerR * 0.96),
            xTip,
            yTip
          );
          ctx.lineTo(x1, y1);
        }
        ctx.closePath();
        const quillGrad = ctx.createRadialGradient(0, -4, 3, 0, 0, coreR * 1.35);
        quillGrad.addColorStop(0, '#60A5FA');
        quillGrad.addColorStop(0.55, '#2563EB');
        quillGrad.addColorStop(1, '#1D4ED8');
        ctx.fillStyle = quillGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();

        // 4) Inner cobalt spin sphere + forward-tumbling motion streaks (3D perspective)
        const ballGrad = ctx.createRadialGradient(-4, -6, 2, 0, 0, coreR);
        ballGrad.addColorStop(0, '#93C5FD');
        ballGrad.addColorStop(0.35, '#2563EB');
        ballGrad.addColorStop(0.85, '#1E3A8A');
        ballGrad.addColorStop(1, '#172554');
        ctx.fillStyle = ballGrad;
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 0.92, 0, Math.PI * 2);
        ctx.fill();

        // Clip inside ball to paint rapidly tumbling forward bands & red sneaker/hoodie blur flashes
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 0.9, 0, Math.PI * 2);
        ctx.clip();

        // Forward-rolling bright cyan & white speed bands sweeping up and over the sphere
        for (let b = 0; b < 3; b += 1) {
          const phaseT = (timeSec * 13 + b / 3) % 1;
          const bandY = (1 - phaseT * 2) * coreR * 0.95;
          const bandH = 3.2 + (1 - Math.abs(bandY) / coreR) * 3.5;
          ctx.fillStyle =
            b === 0
              ? 'rgba(224, 242, 254, 0.78)'
              : b === 1
                ? 'rgba(56, 189, 248, 0.62)'
                : 'rgba(244, 63, 94, 0.42)'; // Subtle red flash from sneakers/hoodie blurring in!
          ctx.beginPath();
          ctx.ellipse(0, bandY, coreR * 1.15, bandH, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // High-speed spiral core gleam
        ctx.rotate(-spinAngle * 0.85);
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        for (let k = 0; k < 2; k += 1) {
          const offsetA = k * Math.PI;
          ctx.beginPath();
          ctx.arc(0, 0, coreR * 0.56, offsetA, offsetA + Math.PI * 0.65);
          ctx.stroke();
        }
        ctx.restore();

        // 5) Outer electric speed ring arcs flashing around the ball
        ctx.save();
        ctx.rotate(spinAngle * 1.35);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 1.28, 0.15, 1.35);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 1.28, Math.PI + 0.3, Math.PI + 1.45);
        ctx.stroke();
        ctx.restore();

        ctx.restore(); // undo ball translate/scale
        ctx.restore(); // undo runner transform
        return;
      }

      const legSwing = w.onGround || w.onTrainRoof ? Math.sin(runCycle) * 10 : 5;

      // Sneakers & Legs (feet anchored firmly to y = 0 surface contact point)
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(-8, -32);
      ctx.lineTo(-10, -4 + Math.min(2, legSwing * 0.4));
      ctx.moveTo(8, -32);
      ctx.lineTo(10, -4 + Math.min(2, -legSwing * 0.4));
      ctx.stroke();

      // Sneakers planted cleanly on ground/roof
      ctx.fillStyle = '#F5F3EE';
      ctx.fillRect(-15, -6 + Math.min(2, legSwing * 0.4), 11, 6);
      ctx.fillRect(4, -6 + Math.min(2, -legSwing * 0.4), 11, 6);

      // Hoodie torso
      ctx.fillStyle = '#E11D48';
      ctx.beginPath();
      ctx.roundRect(-16, -66, 32, 36, 9);
      ctx.fill();

      // Stylish backpack
      ctx.fillStyle = '#D4A853';
      ctx.beginPath();
      ctx.roundRect(-12, -62, 24, 24, 6);
      ctx.fill();
      ctx.fillStyle = '#0B0B0E';
      ctx.fillRect(-8, -54, 16, 4);

      // Pumping arms
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-16, -58);
      ctx.lineTo(-24, -40 - legSwing * 0.5);
      ctx.moveTo(16, -58);
      ctx.lineTo(24, -40 + legSwing * 0.5);
      ctx.stroke();

      // Head & backward baseball cap
      ctx.fillStyle = '#FDE68A';
      ctx.beginPath();
      ctx.arc(0, -76, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(0, -79, 12.5, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#D4A853';
      ctx.fillRect(-12, -80, 24, 4);

      ctx.restore();
    };

    const render = () => {
      const w = worldRef.current;
      const timeSec = performance.now() / 1000;
      const camX = w.playerX * 0.32;
      const camY = 2.55 + w.playerY * 0.45;

      ctx.save();
      if (w.shakeTimer > 0) {
        const mag = w.shakeTimer * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      drawEnvironment(w, camX, camY);

      // Painter's depth-sorted draw list:
      // Sorting obstacles by zEnd ensures any train underneath the runner (zStart < 0 < zEnd)
      // draws BEFORE both the coins on its roof (coin.z > 0) and the runner (z = 0),
      // while trains that have fully passed behind the runner (zEnd < 0) draw after.
      type DrawItem = { z: number; lateralDist: number; draw: () => void };
      const drawList: DrawItem[] = [];

      for (const obs of w.obstacles) {
        drawList.push({
          z: obs.zEnd,
          lateralDist: Math.abs(obs.lane * LANE_WIDTH - camX),
          draw: () => drawObstacle(obs, camX, camY),
        });
      }
      for (const coin of w.coinItems) {
        if (!coin.collected) {
          drawList.push({
            z: coin.z,
            lateralDist: Math.abs(coin.x - camX),
            draw: () => drawCoin(coin, camX, camY, timeSec),
          });
        }
      }
      for (const pu of w.powerups) {
        if (!pu.collected) {
          drawList.push({
            z: pu.z,
            lateralDist: Math.abs(pu.lane * LANE_WIDTH - camX),
            draw: () => drawPowerup(pu, camX, camY, timeSec),
          });
        }
      }
      drawList.push({
        z: 0,
        lateralDist: 0,
        draw: () => drawRunner(w, camX, camY, timeSec),
      });

      drawList.sort((a, b) => {
        if (Math.abs(b.z - a.z) > 0.05) return b.z - a.z;
        return b.lateralDist - a.lateralDist;
      });
      for (const item of drawList) {
        item.draw();
      }

      // Screen-space particles
      for (const pt of w.particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Shield shockwave flash
      if (w.shieldFlashTimer > 0) {
        ctx.fillStyle = `rgba(212, 168, 83, ${(w.shieldFlashTimer * 0.32).toFixed(2)})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      // Stumble warning vignette
      if (w.stumbleTimer > 0 && w.phase === 'PLAYING') {
        const pulse = 0.12 + Math.sin(timeSec * 12) * 0.06;
        ctx.strokeStyle = `rgba(239, 68, 68, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 14;
        ctx.strokeRect(0, 0, CANVAS_W, CANVAS_H);
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      if (!lastFrameMsRef.current) lastFrameMsRef.current = now;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMsRef.current) / 1000));
      lastFrameMsRef.current = now;

      update(dt);
      render();
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [finalizeRun, playSound, spawnParticles, spawnWave]);

  // Touch swipe handlers on canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    touchStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || worldRef.current.phase !== 'PLAYING') return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < 22) {
      triggerJump();
      return;
    }
    if (absX > absY) {
      shiftLane(dx > 0 ? 1 : -1);
    } else if (dy < 0) {
      triggerJump();
    } else {
      triggerRoll();
    }
  };

  const previewReward = calculateMiniGameReward(hudScore, config, progress.earned_today);

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
      {/* Compact Game HUD */}
      <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm">
          <div className="flex items-center gap-1.5">
            <span className="text-[#9A968E]">Очки:</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
              {hudScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-[#FACC15]" />
            <span className="font-mono font-semibold tabular-nums text-[#FACC15]">
              {hudCoins}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-[#D4A853]" />
            <span className="text-[#9A968E]">Рекорд:</span>
            <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
              {localBest.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#9A968E]">Награда:</span>
            <span className="font-mono font-semibold tabular-nums text-[#22C55E]">
              +{previewReward.coins_awarded} Е
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Active Power-Up Timers */}
          {phase === 'PLAYING' && hudPowerups.hoverboard > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[#D4A853]">
              <Shield className="w-3.5 h-3.5" />
              {hudPowerups.hoverboard}с
            </span>
          )}
          {phase === 'PLAYING' && hudPowerups.magnet > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[#38BDF8]">
              <Magnet className="w-3.5 h-3.5" />
              {hudPowerups.magnet}с
            </span>
          )}
          {phase === 'PLAYING' && hudPowerups.multiplier > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[#22C55E]">
              <Zap className="w-3.5 h-3.5" />
              ×2 ({hudPowerups.multiplier}с)
            </span>
          )}

          {phase === 'PLAYING' && (
            <button
              type="button"
              onClick={handleFinishEarly}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/12 text-xs font-medium text-[#D4A853] hover:bg-[#D4A853]/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Закончить</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            className="p-2 rounded-lg border border-white/10 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="relative bg-[#0B0B0E] select-none touch-none">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          className="w-full h-auto block max-h-[560px] object-contain mx-auto"
        />

        {/* Title Overlay */}
        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/75 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
              {config.title}
            </h2>
            <p className="mt-2 max-w-md text-xs sm:text-sm text-[#D4D0C8] leading-relaxed">
              Уклоняйтесь от поездов, заскакивайте по жёлтым рампам на крыши вагонов, кувыркайтесь под
              высокими знаками и ловите бонусы: щит-скейт, магнит и ×2.
            </p>
            <p className="mt-2 text-xs text-[#9A968E]">{config.controls_hint}</p>

            {runError && (
              <p className="mt-3 text-xs text-[#FCA5A5]">{runError}</p>
            )}

            <button
              type="button"
              disabled={!config.enabled || isStarting}
              onClick={() => void startGame()}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {!config.enabled
                  ? 'Игра временно на паузе'
                  : isStarting
                    ? 'Запуск...'
                    : 'Начать забег'}
              </span>
            </button>
          </div>
        )}

        {/* Game Over Overlay */}
        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/82 backdrop-blur-[3px] flex flex-col items-center justify-center p-6 text-center">
            <p className="text-xs font-medium text-[#D4A853]">Забег завершён</p>
            <h3 className="mt-1 font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE] font-mono tabular-nums">
              {hudScore.toLocaleString('ru-RU')} очков
            </h3>
            <p className="mt-1 text-xs text-[#9A968E] font-mono tabular-nums">
              Собрано монет: {hudCoins}
            </p>

            {isSubmitting ? (
              <p className="mt-3 text-xs text-[#9A968E]">Начисляем е-баллы...</p>
            ) : runError ? (
              <p className="mt-3 text-xs text-[#FCA5A5]">{runError}</p>
            ) : lastResult ? (
              <div className="mt-3 space-y-1 text-xs sm:text-sm">
                <p
                  className={
                    lastResult.coins_awarded > 0
                      ? 'font-semibold text-[#22C55E]'
                      : 'text-[#9A968E]'
                  }
                >
                  {lastResult.coins_awarded > 0
                    ? `Начислено +${lastResult.coins_awarded} Е на ваш счёт`
                    : lastResult.capped_by_daily_limit
                      ? 'Дневной лимит е-баллов в этой игре уже достигнут'
                      : `Для награды нужно минимум ${config.min_score_for_reward} очков`}
                </p>
                {lastResult.is_new_best && (
                  <p className="text-xs text-[#D4A853] font-medium">Новый личный рекорд!</p>
                )}
              </div>
            ) : null}

            <button
              type="button"
              disabled={!config.enabled || isStarting || isSubmitting}
              onClick={() => void startGame()}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isStarting ? 'Запуск...' : 'Играть ещё'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Touch / Mobile Controls + Quick Controls Footer */}
      <div className="px-4 py-3 border-t border-white/[0.08] bg-[#101015] flex flex-col sm:flex-row items-center justify-between gap-3">
        <p className="text-xs text-[#9A968E] text-center sm:text-left">
          {config.controls_hint}
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onClick={() => shiftLane(-1)}
            aria-label="Полоса влево"
            className="w-11 h-11 rounded-lg border border-white/12 bg-[#141419] text-[#F5F3EE] hover:border-[#D4A853] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onClick={triggerJump}
            aria-label="Прыжок"
            className="w-11 h-11 rounded-lg border border-white/12 bg-[#141419] text-[#F5F3EE] hover:border-[#D4A853] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onClick={triggerRoll}
            aria-label="Кувырок"
            className="w-11 h-11 rounded-lg border border-white/12 bg-[#141419] text-[#F5F3EE] hover:border-[#D4A853] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onClick={() => shiftLane(1)}
            aria-label="Полоса вправо"
            className="w-11 h-11 rounded-lg border border-white/12 bg-[#141419] text-[#F5F3EE] hover:border-[#D4A853] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
