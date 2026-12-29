import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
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
  Zap,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  getSubwayDinoColorOption,
  getSubwayDinoPalette,
  type MiniGameConfigDTO,
  type MiniGameRunResultDTO,
  type MiniGameUserProgressDTO,
  type SubwayDinoColorKey,
} from '../../../types';
import {
  captureSessionPromise,
  resolveSessionToken,
  type MiniGameComponentProps,
  type SessionTokenResult,
} from '../registry';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';
type LaneIndex = -1 | 0 | 1;
type ObstacleKind =
  | 'cactus_small'
  | 'cactus_cluster'
  | 'cactus_tall'
  | 'ptero_low'
  | 'ptero_high';
type PowerupKind = 'shield' | 'magnet' | 'multiplier';

const CANVAS_W = 800;
const CANVAS_H = 480;
const HORIZON_Y = 152;
const CAM_Z = -6.0;
const FOCAL = 520;
const Z_FAR = 112;
const Z_NEAR = -4.2;

const LANE_WIDTH = 1.62;
const PLAYER_HEIGHT = 1.12;

const INITIAL_SPEED = 22;
const MAX_SPEED = 45;
const SPEED_ACCEL = 0.34;
const GRAVITY = -29.0;
const JUMP_VEL = 13.0;
const JUMP_BUFFER_SEC = 0.14;
// Effective airtime & apex of the semi-implicit Euler jump loop
const JUMP_DURATION = (2 * JUMP_VEL) / Math.abs(GRAVITY) - 0.012;
const JUMP_PEAK_HEIGHT = (JUMP_VEL * JUMP_VEL) / (2 * Math.abs(GRAVITY)) - 0.07;

const SHIELD_DURATION = 10;
const MAGNET_DURATION = 8.5;
const MULTIPLIER_DURATION = 9;

interface Obstacle {
  id: number;
  kind: ObstacleKind;
  lane: LaneIndex;
  z: number;
  yBottom: number;
  yTop: number;
  wingPhase: number;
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

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface Cloud {
  x: number;
  y: number;
  scale: number;
  speed: number;
}

interface StarDot {
  x: number;
  y: number;
  size: number;
  phase: number;
}

interface DesertMesa {
  x: number;
  w: number;
  h: number;
  stepW: number;
  stepH: number;
}

interface GroundPebble {
  x: number;
  z: number;
  w: number;
  h: number;
}

interface RoadsideProp {
  side: -1 | 1;
  offsetX: number;
  z: number;
  scale: number;
}

interface GameWorld {
  phase: GamePhase;
  speed: number;
  distance: number;
  score: number;
  coins: number;
  elapsedSec: number;
  lane: LaneIndex;
  playerX: number;
  playerY: number;
  playerVy: number;
  onGround: boolean;
  jumpBufferTimer: number;
  jumpElapsed: number;
  jumpSpinDir: 1 | -1;
  legTimer: number;
  laneTilt: number;
  lastMilestone: number;
  milestoneFlashTimer: number;
  nightFactor: number;
  shieldTimer: number;
  magnetTimer: number;
  multiplierTimer: number;
  shieldFlashTimer: number;
  invulnTimer: number;
  shakeTimer: number;
  coinStreak: number;
  coinStreakTimer: number;
  nextSpawnZ: number;
  laneClearUntilZ: Record<LaneIndex, number>;
  nextEntityId: number;
  obstacles: Obstacle[];
  coinItems: CoinItem[];
  powerups: PowerupItem[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  clouds: Cloud[];
  stars: StarDot[];
  mesas: DesertMesa[];
  pebbles: GroundPebble[];
  roadsideProps: RoadsideProp[];
  runStartMs: number;
  gameOverAtMs: number;
  sessionPromise: Promise<SessionTokenResult> | null;
  runSubmitted: boolean;
}

// ---------------------------------------------------------------------------
// Crisp Pixel-Art Sprites for Obstacles, Coins & Power-Ups
// Legend: '#' primary, 'L' highlight, 'D' dark shade, 'E' eye/white, 'A' accent
// ---------------------------------------------------------------------------

const CACTUS_SMALL_SPRITE = [
  '......LL......',
  '.....L##D.....',
  '.....####.....',
  '.L...####.....',
  'L#D..####..L..',
  '###..####.L#D.',
  '###..####.###.',
  '######L##.###.',
  '.#####L######.',
  '.....####D###.',
  '.....####.....',
  '.....####.....',
  '.....####.....',
  '....DDDDDD....',
];

const CACTUS_CLUSTER_SPRITE = [
  '.........LL.........',
  '........L##D........',
  '...LL...####........',
  '..L##D..####...LL...',
  '..####..####..L##D..',
  'L.####..####..####.L',
  '#D####L.####..####D#',
  '#######.####L.######',
  '.#####..#####.#####.',
  '..####..####..####..',
  '..####..####..####..',
  '..####..####..####..',
  '.DDDDDDDDDDDDDDDDDD.',
];

const CACTUS_TALL_SPRITE = [
  '......AA......',
  '.....L##D.....',
  '.....####.....',
  '.....#LL#.....',
  '.AA..####.....',
  'L##D.####..AA.',
  '####.####.L##D',
  '####.####.####',
  '#####L###.####',
  '.####L###.####',
  '.....####L####',
  '.....####D###.',
  '.L...####.....',
  'L#D..####.....',
  '###..####..L..',
  '######L##.L#D.',
  '.#####L######.',
  '.....####D##..',
  '.....####.....',
  '.....####.....',
  '.....####.....',
  '....DDDDDD....',
];

const PTERO_FRONT_UP = [
  'LL..............LL',
  '###............###',
  '.####........####.',
  '..#####....#####..',
  '...#####LL#####...',
  '....###E##E###....',
  '......##AA##......',
  '.......AAAA.......',
  '........AA........',
];

const PTERO_FRONT_DOWN = [
  '........LL........',
  '.......L##L.......',
  '....###E##E###....',
  '..######AA######..',
  '.#####.AAAA.#####.',
  '####....AA....####',
  '###............###',
  'DD..............DD',
];

const COIN_FRAME_FULL = [
  '..LLLL..',
  '.L####D.',
  'L##LL##D',
  'L#L##D#D',
  'L#L##D#D',
  'L##DD##D',
  '.D####D.',
  '..DDDD..',
];

const COIN_FRAME_MID = [
  '...LL...',
  '..L##D..',
  '.L#LL#D.',
  '.L#LD#D.',
  '.L#LD#D.',
  '.L#DD#D.',
  '..D##D..',
  '...DD...',
];

const COIN_FRAME_THIN = [
  '...LL...',
  '...##...',
  '...LL...',
  '...##...',
  '...##...',
  '...DD...',
  '...##...',
  '...DD...',
];

const POWERUP_SHIELD_SPRITE = [
  '.LLLLLLL.',
  'L#######D',
  'L##LLL##D',
  'L##L#D##D',
  'L#######D',
  '.L#####D.',
  '..L###D..',
  '...L#D...',
  '....D....',
];

const POWERUP_MAGNET_SPRITE = [
  'EE.....EE',
  'EE.....EE',
  'LL.....LL',
  '##.....##',
  '##.....##',
  '###...###',
  '.#######.',
  '..DDDDD..',
];

const POWERUP_X2_SPRITE = [
  'L..L..LLL',
  'L..L....L',
  '.LL....LL',
  '.LL...LL.',
  'L..L..L..',
  'L..L..LLL',
];

function drawPixelSprite(
  ctx: CanvasRenderingContext2D,
  matrix: string[],
  centerX: number,
  bottomY: number,
  pixelSize: number,
  palette: Record<string, string>,
  tiltRad = 0,
  outlineColor?: string
) {
  if (pixelSize < 0.35) return;
  const rows = matrix.length;
  const cols = matrix[0]?.length ?? 0;
  const totalW = cols * pixelSize;
  const totalH = rows * pixelSize;

  ctx.save();
  ctx.translate(centerX, bottomY);
  if (tiltRad !== 0) {
    ctx.rotate(tiltRad);
  }
  const startX = -totalW / 2;
  const startY = -totalH;
  const step = Math.ceil(pixelSize) + 0.35;

  // Optional crisp dark contrast outline pass so obstacles pop sharply off the track & sky
  if (outlineColor && pixelSize >= 0.9) {
    const pad = Math.max(1.2, Math.min(2.6, pixelSize * 0.42));
    ctx.fillStyle = outlineColor;
    for (let r = 0; r < rows; r += 1) {
      const line = matrix[r];
      for (let c = 0; c < cols; c += 1) {
        if (line[c] === '.') continue;
        ctx.fillRect(
          Math.floor(startX + c * pixelSize - pad),
          Math.floor(startY + r * pixelSize - pad),
          step + pad * 2,
          step + pad * 2
        );
      }
    }
  }

  for (let r = 0; r < rows; r += 1) {
    const line = matrix[r];
    for (let c = 0; c < cols; c += 1) {
      const ch = line[c];
      if (ch === '.') continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(
        Math.floor(startX + c * pixelSize),
        Math.floor(startY + r * pixelSize),
        step,
        step
      );
    }
  }
  ctx.restore();
}

function createInitialClouds(): Cloud[] {
  return [
    { x: 110, y: 44, scale: 1.0, speed: 12 },
    { x: 350, y: 74, scale: 0.85, speed: 8.5 },
    { x: 580, y: 38, scale: 1.15, speed: 10 },
    { x: 740, y: 84, scale: 0.75, speed: 7 },
  ];
}

function createInitialStars(): StarDot[] {
  const stars: StarDot[] = [];
  for (let i = 0; i < 28; i += 1) {
    stars.push({
      x: (i * 53 + 23) % (CANVAS_W - 24),
      y: 14 + ((i * 29) % (HORIZON_Y - 36)),
      size: i % 3 === 0 ? 2.5 : 1.5,
      phase: i * 0.85,
    });
  }
  return stars;
}

function createInitialMesas(): DesertMesa[] {
  return [
    { x: -10, w: 120, h: 34, stepW: 64, stepH: 14 },
    { x: 135, w: 96, h: 24, stepW: 48, stepH: 10 },
    { x: 290, w: 130, h: 38, stepW: 72, stepH: 16 },
    { x: 500, w: 110, h: 28, stepW: 54, stepH: 12 },
    { x: 660, w: 155, h: 42, stepW: 84, stepH: 18 },
  ];
}

function createInitialPebbles(): GroundPebble[] {
  const pebbles: GroundPebble[] = [];
  for (let i = 0; i < 42; i += 1) {
    pebbles.push({
      x: (Math.random() - 0.5) * 14,
      z: Math.random() * Z_FAR,
      w: 0.14 + Math.random() * 0.24,
      h: 0.04 + Math.random() * 0.04,
    });
  }
  return pebbles;
}

function createInitialRoadsideProps(): RoadsideProp[] {
  const props: RoadsideProp[] = [];
  for (let i = 0; i < 14; i += 1) {
    props.push({
      side: i % 2 === 0 ? -1 : 1,
      offsetX: LANE_WIDTH * 2.15 + Math.random() * 3.4,
      z: (i / 14) * Z_FAR + Math.random() * 5,
      scale: 0.75 + Math.random() * 0.55,
    });
  }
  return props;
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
    playerX: 0,
    playerY: 0,
    playerVy: 0,
    onGround: true,
    jumpBufferTimer: 0,
    jumpElapsed: 0,
    jumpSpinDir: 1,
    legTimer: 0,
    laneTilt: 0,
    lastMilestone: 0,
    milestoneFlashTimer: 0,
    nightFactor: 0,
    shieldTimer: 0,
    magnetTimer: 0,
    multiplierTimer: 0,
    shieldFlashTimer: 0,
    invulnTimer: 0,
    shakeTimer: 0,
    coinStreak: 0,
    coinStreakTimer: 0,
    nextSpawnZ: 34,
    laneClearUntilZ: { '-1': 0, '0': 0, '1': 0 },
    nextEntityId: 1,
    obstacles: [],
    coinItems: [],
    powerups: [],
    particles: [],
    floatingTexts: [],
    clouds: createInitialClouds(),
    stars: createInitialStars(),
    mesas: createInitialMesas(),
    pebbles: createInitialPebbles(),
    roadsideProps: createInitialRoadsideProps(),
    runStartMs: 0,
    gameOverAtMs: 0,
    sessionPromise: null,
    runSubmitted: false,
  };
}

function projectPoint(
  wx: number,
  wy: number,
  wz: number,
  camX: number,
  camY: number
): { x: number; y: number; scale: number } {
  const dz = Math.max(0.45, wz - CAM_Z);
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

function createRetroSoundPlayer() {
  let audioCtx: AudioContext | null = null;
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
    type: OscillatorType = 'square',
    gainPeak = 0.055,
    delaySec = 0,
    freqEnd?: number
  ) => {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (freqEnd !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, start + durationSec);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(gainPeak, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
    } catch {
      // Ignore audio errors on locked devices
    }
  };

  return {
    lane: () => playTone(310, 0.055, 'square', 0.035, 0, 420),
    jump: () => playTone(460, 0.09, 'square', 0.05, 0, 620),
    coin: (streak: number) => {
      const base = 740 + Math.min(streak, 10) * 32;
      playTone(base, 0.05, 'square', 0.04, 0);
      playTone(base * 1.25, 0.07, 'square', 0.04, 0.045);
    },
    powerup: () => {
      playTone(440, 0.06, 'square', 0.05, 0);
      playTone(554, 0.06, 'square', 0.05, 0.055);
      playTone(659, 0.06, 'square', 0.05, 0.11);
      playTone(880, 0.13, 'square', 0.055, 0.165);
    },
    milestone: () => {
      playTone(660, 0.08, 'square', 0.05, 0);
      playTone(880, 0.14, 'square', 0.055, 0.085);
    },
    shield: () => {
      playTone(340, 0.14, 'sawtooth', 0.065, 0, 120);
      playTone(520, 0.11, 'square', 0.045, 0.06, 780);
    },
    crash: () => {
      playTone(210, 0.12, 'square', 0.065, 0, 140);
      playTone(135, 0.2, 'square', 0.06, 0.1, 75);
    },
    close: () => {
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
    },
  };
}

export function SubwayDinoGame({
  config,
  progress,
  cosmetics,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<GameWorld>(createInitialWorld());
  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number>(0);
  const soundRef = useRef<ReturnType<typeof createRetroSoundPlayer> | null>(null);
  const mutedRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const configRef = useRef<MiniGameConfigDTO>(config);
  const progressRef = useRef<MiniGameUserProgressDTO>(progress);
  const dinoColorRef = useRef<'default' | SubwayDinoColorKey>(
    cosmetics?.subway_dino_color ?? 'default'
  );
  useEffect(() => {
    configRef.current = config;
    progressRef.current = progress;
    dinoColorRef.current = cosmetics?.subway_dino_color ?? 'default';
  }, [config, progress, cosmetics?.subway_dino_color]);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [hudScore, setHudScore] = useState(0);
  useEffect(() => {
    if (phase === 'PLAYING' && hudScore > 0) {
      onReportProgress?.(hudScore);
    }
  }, [phase, hudScore, onReportProgress]);
  const [hudCoins, setHudCoins] = useState(0);
  const [hudPowerups, setHudPowerups] = useState<{
    shield: number;
    magnet: number;
    multiplier: number;
  }>({ shield: 0, magnet: 0, multiplier: 0 });
  const [muted, setMuted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [lastResult, setLastResult] = useState<MiniGameRunResultDTO | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [localBest, setLocalBest] = useState(progress.best_score);

  useEffect(() => {
    setLocalBest((prev) => Math.max(prev, progress.best_score));
  }, [progress.best_score]);

  useEffect(() => {
    soundRef.current = createRetroSoundPlayer();
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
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

  const spawnParticles = useCallback(
    (w: GameWorld, sx: number, sy: number, color: string, count: number, spread = 175) => {
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const spd = 35 + Math.random() * spread;
        w.particles.push({
          x: sx,
          y: sy,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 45,
          life: 0.3 + Math.random() * 0.25,
          maxLife: 0.55,
          color,
          size: 3 + Math.floor(Math.random() * 3),
        });
      }
    },
    []
  );

  const spawnFloatingText = useCallback(
    (w: GameWorld, sx: number, sy: number, text: string, color: string) => {
      w.floatingTexts.push({
        x: sx,
        y: sy,
        vy: -56,
        text,
        color,
        life: 0.72,
        maxLife: 0.72,
      });
    },
    []
  );

  const finalizeRun = useCallback(
    async (playCrashSound: boolean) => {
      const w = worldRef.current;
      if (w.phase !== 'PLAYING' || w.runSubmitted) return;
      w.phase = 'GAME_OVER';
      w.gameOverAtMs = performance.now();
      w.runSubmitted = true;
      setPhase('GAME_OVER');

      if (playCrashSound && !mutedRef.current) {
        soundRef.current?.crash();
      }

      const finalScore = Math.max(0, Math.floor(w.score));
      const durationMs = Math.max(400, Math.round(w.gameOverAtMs - w.runStartMs));
      const sessionPromise = w.sessionPromise;
      w.sessionPromise = null;

      setHudScore(finalScore);
      setHudCoins(w.coins);
      setLocalBest((prev) => Math.max(prev, finalScore));

      if (durationMs < 2000 && finalScore <= 150) {
        onCancelSession?.();
        setLastResult(null);
        setRunError(null);
        setIsSubmitting(false);
        return;
      }

      submittingRef.current = true;
      setIsSubmitting(true);
      setRunError(null);
      try {
        const token = await resolveSessionToken(sessionPromise);
        const result = await onSubmitRun({
          session_token: token,
          score: finalScore,
          duration_ms: durationMs,
        });
        setLastResult(result);
        setLocalBest((prev) => Math.max(prev, result.best_score));
      } catch (err) {
        setRunError(err instanceof Error ? err.message : 'Не удалось сохранить результат забега.');
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [onCancelSession, onSubmitRun]
  );

  const handleFinishEarly = useCallback(() => {
    if (worldRef.current.phase !== 'PLAYING') return;
    void finalizeRun(false);
  }, [finalizeRun]);

  const spawnCoinLine = useCallback(
    (
      w: GameWorld,
      lane: LaneIndex,
      zStart: number,
      count: number,
      spacing: number,
      baseY: number,
      arcHeight = 0
    ) => {
      for (let i = 0; i < count; i += 1) {
        const t = count > 1 ? i / (count - 1) : 0.5;
        const arc = arcHeight > 0 ? Math.sin(t * Math.PI) * arcHeight : 0;
        w.coinItems.push({
          id: w.nextEntityId++,
          lane,
          x: lane * LANE_WIDTH,
          y: baseY + arc,
          z: zStart + i * spacing,
          collected: false,
        });
      }
    },
    []
  );

  const pushObstacle = useCallback(
    (w: GameWorld, kind: ObstacleKind, lane: LaneIndex, z: number) => {
      let yBottom = 0;
      let yTop = 0.78;
      if (kind === 'cactus_cluster') {
        yBottom = 0;
        yTop = 0.88;
      } else if (kind === 'cactus_tall') {
        // Non-jumpable tall cactus (exceeds max jump height 2.91)
        yBottom = 0;
        yTop = 3.35;
      } else if (kind === 'ptero_low') {
        // Very low flying bird skimming the sand — must jump over or dodge sideways
        yBottom = 0.05;
        yTop = 0.7;
      } else if (kind === 'ptero_high') {
        // Very high flying bird — safe to run right underneath (PLAYER_HEIGHT=1.12),
        // impossible to jump over (yTop > max jump height 2.91)
        yBottom = 1.48;
        yTop = 3.65;
      }
      w.obstacles.push({
        id: w.nextEntityId++,
        kind,
        lane,
        z,
        yBottom,
        yTop,
        wingPhase: Math.random() * Math.PI * 2,
      });
    },
    []
  );

  const spawnWave = useCallback(
    (w: GameWorld, baseZ: number) => {
      const lanes: LaneIndex[] = [-1, 0, 1];
      const shuffled = [...lanes].sort(() => Math.random() - 0.5);
      const allowBirds = w.score >= 120 || w.distance >= 85;
      const allowTallCactus = w.score >= 90 || w.distance >= 65;

      // Exact jump trajectory metrics at the speed the player will have upon reaching `centerZ`
      const getJumpMetrics = (centerZ: number) => {
        const arrivalSpeed = Math.min(
          MAX_SPEED,
          Math.sqrt(w.speed * w.speed + 2 * SPEED_ACCEL * Math.max(0, centerZ))
        );
        const jumpDistance = arrivalSpeed * JUMP_DURATION;
        const halfJump = jumpDistance * 0.5;
        const postLandingRunway = Math.max(11.5, arrivalSpeed * 0.44);
        return { arrivalSpeed, jumpDistance, halfJump, postLandingRunway };
      };

      const isLaneClearAt = (lane: LaneIndex, effectiveZ: number): boolean =>
        effectiveZ >= w.laneClearUntilZ[lane];

      const pushSafeObstacle = (kind: ObstacleKind, lane: LaneIndex, effectiveZ: number): boolean => {
        if (!isLaneClearAt(lane, effectiveZ)) return false;
        const isBird = kind === 'ptero_low' || kind === 'ptero_high';
        pushObstacle(w, kind, lane, isBird ? effectiveZ * 1.2 : effectiveZ);
        return true;
      };

      const isJumpArcApproachClear = (lane: LaneIndex, centerZ: number): boolean => {
        const { halfJump } = getJumpMetrics(centerZ);
        const takeoffZ = centerZ - halfJump;
        const landingZ = centerZ + halfJump;
        for (const obs of w.obstacles) {
          if (obs.lane !== lane) continue;
          const isBird = obs.kind === 'ptero_low' || obs.kind === 'ptero_high';
          const effZ = isBird ? obs.z / 1.2 : obs.z;
          // Allow the single jumpable obstacle centered directly beneath the apex
          if (Math.abs(effZ - centerZ) < 1.2) continue;
          if (effZ > takeoffZ - 4.5 && effZ < landingZ + 11) {
            return false;
          }
        }
        return true;
      };

      let requiredNextWaveZ = baseZ;

      // 7-coin parabolic arc precisely matched to the Dino's real jump trajectory
      const spawnJumpCoinArc = (lane: LaneIndex, centerZ: number) => {
        if (!isJumpArcApproachClear(lane, centerZ)) return;
        const { jumpDistance, halfJump, postLandingRunway } = getJumpMetrics(centerZ);
        const arcCount = 7;
        const uStart = 0.12;
        const uEnd = 0.88;

        for (let i = 0; i < arcCount; i += 1) {
          const u = uStart + (i / (arcCount - 1)) * (uEnd - uStart);
          const z = centerZ + (u - 0.5) * jumpDistance;
          const y = 0.58 + 4 * JUMP_PEAK_HEIGHT * u * (1 - u);
          w.coinItems.push({
            id: w.nextEntityId++,
            lane,
            x: lane * LANE_WIDTH,
            y,
            z,
            collected: false,
          });
        }

        // Reserve clear airborne landing + recovery runway after this jump arc
        // so no obstacle behind it turns collecting the arc into a death trap
        const safeAfterJumpZ = centerZ + halfJump + postLandingRunway;
        w.laneClearUntilZ[lane] = Math.max(w.laneClearUntilZ[lane], safeAfterJumpZ);
        requiredNextWaveZ = Math.max(requiredNextWaveZ, safeAfterJumpZ);
      };

      const isPowerupSpotSafe = (lane: LaneIndex, z: number): boolean => {
        if (!isLaneClearAt(lane, z)) return false;
        let adjacentBusy = 0;
        for (const obs of w.obstacles) {
          const isBird = obs.kind === 'ptero_low' || obs.kind === 'ptero_high';
          // Birds travel at 1.2x ground speed, so align arrival Z with ground items
          const effectiveObsZ = isBird ? obs.z / 1.2 : obs.z;
          const dz = Math.abs(effectiveObsZ - z);
          if (obs.lane === lane && dz < 13.5) {
            return false;
          }
          if (obs.lane !== lane && dz < 5.5) {
            adjacentBusy += 1;
          }
        }
        return adjacentBusy < 2;
      };

      const roll = Math.random();
      let waveLength = 24;

      if (roll < 0.3) {
        // Pattern 1: Jumpable cactus on 1-2 lanes + matched parabolic jump coin arc + open coin lane
        const jumpLaneA = shuffled.find((l) => isJumpArcApproachClear(l, baseZ)) ?? shuffled[0];
        const remaining = shuffled.filter((l) => l !== jumpLaneA);
        const jumpLaneB = remaining[0];
        const openLane = remaining[1];

        const kindA: ObstacleKind = Math.random() < 0.5 ? 'cactus_small' : 'cactus_cluster';
        if (pushSafeObstacle(kindA, jumpLaneA, baseZ)) {
          spawnJumpCoinArc(jumpLaneA, baseZ);
        }

        if (Math.random() < 0.62) {
          const kindB: ObstacleKind =
            allowTallCactus && Math.random() < 0.4 ? 'cactus_tall' : 'cactus_small';
          pushSafeObstacle(kindB, jumpLaneB, baseZ + 3.0);
        }
        spawnCoinLine(w, openLane, baseZ - 3.5, 5, 2.7, 0.48);
        waveLength = 24;
      } else if (roll < 0.46 && allowTallCactus) {
        // Pattern 2: Tall cactus wall on 2 lanes -> almost always completely open 3rd lane
        // (full wall of 2 tall + 1 short cactus is now genuinely rare!)
        const tallA = shuffled[0];
        const tallB = shuffled[1];
        const escapeLane = shuffled[2];

        pushSafeObstacle('cactus_tall', tallA, baseZ);
        pushSafeObstacle('cactus_tall', tallB, baseZ + (Math.random() < 0.5 ? 0 : 2.2));

        if (w.score >= 350 && Math.random() < 0.1 && isJumpArcApproachClear(escapeLane, baseZ + 0.6)) {
          // Rare full-wall challenge: 2 tall cacti + 1 jumpable short cactus
          if (pushSafeObstacle('cactus_small', escapeLane, baseZ + 0.6)) {
            spawnJumpCoinArc(escapeLane, baseZ + 0.6);
          }
        } else {
          spawnCoinLine(w, escapeLane, baseZ - 3.5, 5, 2.7, 0.48);
        }
        waveLength = 25;
      } else if (roll < 0.78 && allowBirds) {
        // Pattern 3: Two distinct pterodactyl altitudes — very low (jump over) & very high (run under!)
        const laneA = shuffled.find((l) => isJumpArcApproachClear(l, baseZ)) ?? shuffled[0];
        const rest = shuffled.filter((l) => l !== laneA);
        const laneB = rest[0];
        const laneC = rest[1];

        if (Math.random() < 0.52) {
          // Low bird with parabolic jump coin arc + High bird with ground coins underneath!
          if (pushSafeObstacle('ptero_low', laneA, baseZ)) {
            spawnJumpCoinArc(laneA, baseZ);
          }

          pushSafeObstacle('ptero_high', laneB, baseZ + 2);
          spawnCoinLine(w, laneB, baseZ - 2.5, 5, 2.6, 0.45);
        } else {
          // High bird gate(s) you run right underneath + optional ground cactus on side lane
          pushSafeObstacle('ptero_high', laneA, baseZ);
          spawnCoinLine(w, laneA, baseZ - 3.0, 5, 2.6, 0.45);

          if (Math.random() < 0.65) {
            const sideKind: ObstacleKind =
              Math.random() < 0.5 ? 'ptero_high' : allowTallCactus ? 'cactus_tall' : 'cactus_small';
            pushSafeObstacle(sideKind, laneB, baseZ + 1.5);
          }
          spawnCoinLine(w, laneC, baseZ - 2.0, 4, 2.6, 0.48);
        }
        waveLength = 26;
      } else {
        // Pattern 4: Staggered slalom (switch lanes left/right through cactus/bird gates)
        const l0 = shuffled[0];
        const l1 = shuffled[1];
        const l2 = shuffled[2];

        pushSafeObstacle(
          allowTallCactus && Math.random() < 0.45 ? 'cactus_tall' : 'cactus_cluster',
          l0,
          baseZ
        );
        const secondKind: ObstacleKind =
          allowBirds && Math.random() < 0.55
            ? Math.random() < 0.5
              ? 'ptero_low'
              : 'ptero_high'
            : 'cactus_small';
        const secondZ = baseZ + 11;
        const placedSecond = pushSafeObstacle(secondKind, l1, secondZ);
        if (placedSecond && (secondKind === 'cactus_small' || secondKind === 'ptero_low')) {
          spawnJumpCoinArc(l1, secondZ);
        } else {
          spawnCoinLine(w, l1, secondZ - 2.5, 4, 2.5, 0.45);
        }
        spawnCoinLine(w, l2, baseZ - 2.5, 5, 2.6, 0.48);
        waveLength = 28;
      }

      // Periodically spawn a bonus (Shield / Magnet / x2 Multiplier) in a guaranteed open stretch
      let bonusBuffer = 0;
      const waveEndBase = Math.max(baseZ + waveLength, requiredNextWaveZ);
      if (Math.random() < 0.28) {
        const candidateZ = waveEndBase + 4;
        const candidateLanes: LaneIndex[] = [shuffled[2], shuffled[0], shuffled[1]];
        const safeLane = candidateLanes.find((lane) => isPowerupSpotSafe(lane, candidateZ));
        if (safeLane !== undefined) {
          const kinds: PowerupKind[] = ['shield', 'magnet', 'multiplier'];
          const kind = kinds[Math.floor(Math.random() * kinds.length)];
          w.powerups.push({
            id: w.nextEntityId++,
            kind,
            lane: safeLane,
            y: 0.62,
            z: candidateZ,
            collected: false,
          });
          // Leave plenty of open space after the bonus before the next wave begins
          bonusBuffer = 15;
        }
      }

      const speedFactor = Math.max(0, (w.speed - INITIAL_SPEED) / (MAX_SPEED - INITIAL_SPEED));
      w.nextSpawnZ = Math.max(baseZ + waveLength + speedFactor * 12, requiredNextWaveZ) + bonusBuffer;
    },
    [pushObstacle, spawnCoinLine]
  );

  const startNewRun = useCallback(() => {
    if (!configRef.current.enabled || submittingRef.current) return;
    const fresh = createInitialWorld();
    fresh.phase = 'PLAYING';
    fresh.runStartMs = performance.now();
    // Seed welcoming coin trail + initial waves ahead
    spawnCoinLine(fresh, 0, 14, 5, 2.5, 0.45);
    spawnWave(fresh, 32);
    spawnWave(fresh, fresh.nextSpawnZ);
    spawnWave(fresh, fresh.nextSpawnZ);

    worldRef.current = fresh;
    lastFrameMsRef.current = performance.now();
    setLastResult(null);
    setRunError(null);
    setHudScore(0);
    setHudCoins(0);
    setHudPowerups({ shield: 0, magnet: 0, multiplier: 0 });
    setPhase('PLAYING');

    fresh.sessionPromise = captureSessionPromise(onStartSession());
  }, [onStartSession, spawnCoinLine, spawnWave]);

  const shiftLane = useCallback((delta: -1 | 1) => {
    const w = worldRef.current;
    if (w.phase !== 'PLAYING') return;
    const next = Math.max(-1, Math.min(1, w.lane + delta)) as LaneIndex;
    if (next === w.lane) return;
    w.lane = next;
    w.laneTilt = delta * 0.22;
    if (!mutedRef.current) soundRef.current?.lane();
  }, []);

  const triggerJump = useCallback(() => {
    const w = worldRef.current;
    if (w.phase === 'TITLE_MENU') {
      startNewRun();
      return;
    }
    if (w.phase === 'GAME_OVER') {
      if (performance.now() - w.gameOverAtMs > 420) {
        startNewRun();
      }
      return;
    }
    if (w.onGround) {
      w.playerVy = JUMP_VEL;
      w.onGround = false;
      w.jumpBufferTimer = 0;
      w.jumpElapsed = 0;
      w.jumpSpinDir =
        w.laneTilt < -0.02 ? -1 : w.laneTilt > 0.02 ? 1 : w.jumpSpinDir === 1 ? -1 : 1;
      if (!mutedRef.current) soundRef.current?.jump();
    } else {
      w.jumpBufferTimer = JUMP_BUFFER_SEC;
    }
  }, [startNewRun]);

  // Keyboard controls: strictly ONLY lane switch (Left/Right/A/D) and jump (Up/W/Space)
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

      const w = worldRef.current;
      if (w.phase !== 'PLAYING') {
        if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault();
          if (
            w.phase === 'TITLE_MENU' ||
            performance.now() - w.gameOverAtMs > 420
          ) {
            startNewRun();
          }
        }
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        if (!e.repeat) shiftLane(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        if (!e.repeat) shiftLane(1);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) triggerJump();
      }
    };

    const clearBufferedInputs = () => {
      worldRef.current.jumpBufferTimer = 0;
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearBufferedInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', clearBufferedInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', clearBufferedInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [shiftLane, startNewRun, triggerJump]);

  // Main 60fps-normalized update & pixel-art perspective render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let hudSyncAccum = 0;

    const handleObstacleHit = (w: GameWorld, camX: number, camY: number) => {
      if (w.invulnTimer > 0) return;

      if (w.shieldTimer > 0) {
        w.shieldTimer = 0;
        w.shieldFlashTimer = 0.6;
        w.invulnTimer = 0.7;
        w.shakeTimer = 0.3;
        // Blast away nearby hazards safely
        w.obstacles = w.obstacles.filter((o) => o.z > 16 || o.z < -2);
        const sp = projectPoint(w.playerX, w.playerY + 0.55, 0, camX, camY);
        spawnParticles(w, sp.x, sp.y, '#D4A853', 24, 240);
        spawnFloatingText(w, sp.x, sp.y - 24, 'ЩИТ СПАС!', '#D4A853');
        if (!mutedRef.current) soundRef.current?.shield();
        return;
      }

      w.shakeTimer = 0.38;
      const sp = projectPoint(w.playerX, w.playerY + 0.5, 0, camX, camY);
      spawnParticles(w, sp.x, sp.y, '#EF4444', 22, 220);
      void finalizeRun(true);
    };

    const update = (dt: number) => {
      const w = worldRef.current;

      // Update particles & floating labels even after game over
      for (const pt of w.particles) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 450 * dt;
        pt.life -= dt;
      }
      w.particles = w.particles.filter((pt) => pt.life > 0);

      for (const ft of w.floatingTexts) {
        ft.y += ft.vy * dt;
        ft.life -= dt;
      }
      w.floatingTexts = w.floatingTexts.filter((ft) => ft.life > 0);

      if (w.shakeTimer > 0) w.shakeTimer = Math.max(0, w.shakeTimer - dt);
      if (w.shieldFlashTimer > 0) w.shieldFlashTimer = Math.max(0, w.shieldFlashTimer - dt);

      // Gentle ambient cloud drift in all states
      for (const c of w.clouds) {
        c.x -= c.speed * dt;
        if (c.x < -80) {
          c.x = CANVAS_W + 40 + Math.random() * 60;
          c.y = 26 + Math.random() * 64;
        }
      }

      if (w.phase !== 'PLAYING') {
        if (w.phase === 'TITLE_MENU') {
          const idleDz = 9 * dt;
          w.distance += idleDz;
          for (const p of w.pebbles) {
            p.z -= idleDz;
            if (p.z < -3) {
              p.z = Z_FAR;
              p.x = (Math.random() - 0.5) * 14;
            }
          }
          for (const rp of w.roadsideProps) {
            rp.z -= idleDz;
            if (rp.z < -4) {
              rp.z = Z_FAR + Math.random() * 8;
            }
          }
        }
        return;
      }

      w.elapsedSec += dt;
      w.speed = Math.min(MAX_SPEED, INITIAL_SPEED + w.elapsedSec * SPEED_ACCEL);
      const dz = w.speed * dt;
      w.distance += dz;
      w.legTimer += dt * (w.speed * 0.48);

      const mult = w.multiplierTimer > 0 ? 2 : 1;
      w.score += dz * 1.15 * mult;

      // Milestone sound & classic score flash every 500 points
      const milestone = Math.floor(w.score / 500);
      if (milestone > w.lastMilestone && w.score >= 500) {
        w.lastMilestone = milestone;
        w.milestoneFlashTimer = 0.72;
        if (!mutedRef.current) soundRef.current?.milestone();
      }
      if (w.milestoneFlashTimer > 0) {
        w.milestoneFlashTimer = Math.max(0, w.milestoneFlashTimer - dt);
      }

      // Smooth Day / Night cycle every 700 points (signature DinoRunner detail!)
      const isNight = Math.floor(w.score / 700) % 2 === 1;
      const targetNight = isNight ? 1 : 0;
      w.nightFactor += (targetNight - w.nightFactor) * Math.min(1, dt * 2.2);

      // Timers
      if (w.shieldTimer > 0) w.shieldTimer = Math.max(0, w.shieldTimer - dt);
      if (w.magnetTimer > 0) w.magnetTimer = Math.max(0, w.magnetTimer - dt);
      if (w.multiplierTimer > 0) w.multiplierTimer = Math.max(0, w.multiplierTimer - dt);
      if (w.invulnTimer > 0) w.invulnTimer = Math.max(0, w.invulnTimer - dt);
      if (w.jumpBufferTimer > 0) w.jumpBufferTimer = Math.max(0, w.jumpBufferTimer - dt);
      if (w.coinStreakTimer > 0) {
        w.coinStreakTimer -= dt;
        if (w.coinStreakTimer <= 0) w.coinStreak = 0;
      }

      // Smooth lateral lane shift + subtle lean settle
      const targetX = w.lane * LANE_WIDTH;
      w.playerX += (targetX - w.playerX) * Math.min(1, dt * 17);
      w.laneTilt += (0 - w.laneTilt) * Math.min(1, dt * 10);

      // Vertical jump physics + 360-degree jump spin clock
      if (!w.onGround) {
        w.jumpElapsed += dt;
        w.playerVy += GRAVITY * dt;
        w.playerY += w.playerVy * dt;
        if (w.playerY <= 0) {
          w.playerY = 0;
          w.playerVy = 0;
          w.onGround = true;
          w.jumpElapsed = 0;
          // Crisp landing dust
          const camXNow = w.playerX * 0.28;
          const camYNow = 2.45;
          const lp = projectPoint(w.playerX, 0, 0, camXNow, camYNow);
          spawnParticles(w, lp.x, lp.y, '#C4C0B7', 5, 75);
          // Consume buffered jump right on landing
          if (w.jumpBufferTimer > 0) {
            w.playerVy = JUMP_VEL;
            w.onGround = false;
            w.jumpBufferTimer = 0;
            w.jumpElapsed = 0;
            w.jumpSpinDir =
              w.laneTilt < -0.02 ? -1 : w.laneTilt > 0.02 ? 1 : w.jumpSpinDir === 1 ? -1 : 1;
            if (!mutedRef.current) soundRef.current?.jump();
          }
        }
      }

      // Scroll desert ground pebbles & distant roadside props
      for (const p of w.pebbles) {
        p.z -= dz;
        if (p.z < -3) {
          p.z = Z_FAR;
          p.x = (Math.random() - 0.5) * 14;
        }
      }
      for (const rp of w.roadsideProps) {
        rp.z -= dz;
        if (rp.z < -4) {
          rp.z = Z_FAR + Math.random() * 12;
          rp.offsetX = LANE_WIDTH * 2.15 + Math.random() * 3.6;
        }
      }

      // Spawn waves ahead & advance per-lane jump landing clearances
      w.nextSpawnZ -= dz;
      w.laneClearUntilZ[-1] = Math.max(0, w.laneClearUntilZ[-1] - dz);
      w.laneClearUntilZ[0] = Math.max(0, w.laneClearUntilZ[0] - dz);
      w.laneClearUntilZ[1] = Math.max(0, w.laneClearUntilZ[1] - dz);
      while (w.nextSpawnZ < Z_FAR) {
        spawnWave(w, w.nextSpawnZ);
      }

      // Advance obstacles
      for (const obs of w.obstacles) {
        const isBird = obs.kind === 'ptero_low' || obs.kind === 'ptero_high';
        obs.z -= isBird ? dz * 1.2 : dz;
        if (isBird) {
          obs.wingPhase += dt * 11;
        }
      }
      w.obstacles = w.obstacles.filter((o) => o.z > -6);

      // Advance coins & bonuses
      for (const coin of w.coinItems) {
        coin.z -= dz;
      }
      w.coinItems = w.coinItems.filter((c) => !c.collected && c.z > -4);

      for (const pu of w.powerups) {
        pu.z -= dz;
      }
      w.powerups = w.powerups.filter((p) => !p.collected && p.z > -4);

      const camX = w.playerX * 0.28;
      const camY = 2.45 + w.playerY * 0.35;

      // Fair forgiving 3D AABB collision with cacti & pterodactyls
      const playerBottom = w.playerY;
      const playerTop = w.playerY + PLAYER_HEIGHT;

      for (const obs of w.obstacles) {
        if (obs.z > 0.72 || obs.z < -0.68) continue;
        const laneCenter = obs.lane * LANE_WIDTH;
        const halfHitX = obs.kind === 'cactus_cluster' ? 0.68 : 0.56;
        if (Math.abs(w.playerX - laneCenter) > halfHitX) continue;

        const verticalOverlap =
          playerBottom < obs.yTop - 0.1 && playerTop > obs.yBottom + 0.08;
        if (verticalOverlap) {
          handleObstacleHit(w, camX, camY);
          if (w.phase !== 'PLAYING') return;
          break;
        }
      }

      // Collect coins (with optional magnet attraction across all 3 lanes)
      for (const coin of w.coinItems) {
        if (coin.collected) continue;
        if (w.magnetTimer > 0 && coin.z < 26 && coin.z > -1.5) {
          coin.x += (w.playerX - coin.x) * Math.min(1, dt * 14);
          coin.y += (w.playerY + 0.62 - coin.y) * Math.min(1, dt * 14);
          coin.z += (0 - coin.z) * Math.min(1, dt * 10);
        }
        const hitDx = Math.abs(coin.x - w.playerX);
        const hitDy = Math.abs(coin.y - (w.playerY + 0.6));
        const hitDz = Math.abs(coin.z);
        if (hitDx < 0.86 && hitDy < 1.08 && hitDz < 1.45) {
          coin.collected = true;
          w.coins += 1;
          const pts = 10 * mult;
          w.score += pts;
          w.coinStreak += 1;
          w.coinStreakTimer = 1.1;
          const sp = projectPoint(coin.x, coin.y, Math.max(0, coin.z), camX, camY);
          spawnParticles(w, sp.x, sp.y, '#FACC15', 5, 110);
          if (!mutedRef.current) soundRef.current?.coin(w.coinStreak);
        }
      }

      // Collect bonuses (Shield, Magnet, x2 Multiplier)
      for (const pu of w.powerups) {
        if (pu.collected) continue;
        const puX = pu.lane * LANE_WIDTH;
        if (
          Math.abs(puX - w.playerX) < 0.86 &&
          Math.abs(pu.y - (w.playerY + 0.6)) < 1.05 &&
          Math.abs(pu.z) < 1.45
        ) {
          pu.collected = true;
          const sp = projectPoint(puX, pu.y, Math.max(0, pu.z), camX, camY);
          if (pu.kind === 'shield') {
            w.shieldTimer = SHIELD_DURATION;
            spawnParticles(w, sp.x, sp.y, '#D4A853', 16, 175);
            spawnFloatingText(w, sp.x, sp.y - 18, 'ЩИТ', '#D4A853');
          } else if (pu.kind === 'magnet') {
            w.magnetTimer = MAGNET_DURATION;
            spawnParticles(w, sp.x, sp.y, '#38BDF8', 16, 175);
            spawnFloatingText(w, sp.x, sp.y - 18, 'МАГНИТ', '#38BDF8');
          } else {
            w.multiplierTimer = MULTIPLIER_DURATION;
            spawnParticles(w, sp.x, sp.y, '#FFFFFF', 16, 175);
            spawnFloatingText(w, sp.x, sp.y - 18, '×2 ОЧКИ', '#FFFFFF');
          }
          if (!mutedRef.current) soundRef.current?.powerup();
        }
      }

      // Subtle shield sparkles while running
      if (w.shieldTimer > 0 && Math.random() < 0.35) {
        const sp = projectPoint(w.playerX, w.playerY + 0.35, -0.1, camX, camY);
        w.particles.push({
          x: sp.x + (Math.random() - 0.5) * 32,
          y: sp.y + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 30,
          vy: 20 + Math.random() * 35,
          life: 0.22,
          maxLife: 0.22,
          color: '#D4A853',
          size: 3,
        });
      }

      // Sync React HUD ~12 times/sec
      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.08) {
        hudSyncAccum = 0;
        setHudScore(Math.floor(w.score));
        setHudCoins(w.coins);
        setHudPowerups({
          shield: Math.ceil(w.shieldTimer),
          magnet: Math.ceil(w.magnetTimer),
          multiplier: Math.ceil(w.multiplierTimer),
        });
      }
    };

    const drawDesertEnvironment = (
      w: GameWorld,
      now: number,
      camX: number,
      camY: number
    ) => {
      const nf = w.nightFactor;

      // Sky matching DinoRunnerGame warm dark twilight <-> deep desert night
      const skyR = Math.round(20 - nf * 10);
      const skyG = Math.round(20 - nf * 9);
      const skyB = Math.round(26 - nf * 8);
      ctx.fillStyle = `rgb(${skyR}, ${skyG}, ${skyB})`;
      ctx.fillRect(0, 0, CANVAS_W, HORIZON_Y + 6);

      // Subtle warm desert horizon glow
      const glow = ctx.createLinearGradient(0, HORIZON_Y - 84, 0, HORIZON_Y + 26);
      glow.addColorStop(0, 'rgba(212, 168, 83, 0)');
      glow.addColorStop(1, `rgba(212, 168, 83, ${0.08 + nf * 0.04})`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, HORIZON_Y - 84, CANVAS_W, 110);

      // Twinkling pixel stars & crescent moon during night cycle
      if (nf > 0.05) {
        ctx.fillStyle = '#F5F3EE';
        for (const st of w.stars) {
          const twinkle = 0.6 + 0.4 * Math.sin(now * 0.004 + st.phase);
          ctx.globalAlpha = nf * twinkle * 0.72;
          ctx.fillRect(Math.round(st.x), Math.round(st.y), st.size, st.size);
        }
        ctx.globalAlpha = nf * 0.88;
        ctx.fillStyle = '#D4A853';
        ctx.beginPath();
        ctx.arc(670, 52, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgb(${skyR}, ${skyG}, ${skyB})`;
        ctx.beginPath();
        ctx.arc(676, 48, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Blocky DinoRunner pixel clouds
      ctx.fillStyle = `rgba(245, 243, 238, ${0.09 + (1 - nf) * 0.05})`;
      for (const c of w.clouds) {
        const cx = Math.round(c.x - camX * 5);
        const cy = Math.round(c.y);
        const cw = Math.round(46 * c.scale);
        const ch = Math.round(10 * c.scale);
        ctx.fillRect(cx, cy, cw, ch);
        ctx.fillRect(cx + Math.round(9 * c.scale), cy - Math.round(6 * c.scale), Math.round(24 * c.scale), Math.round(6 * c.scale));
      }

      // Distant blocky desert mesas along the horizon
      const mesaColor = nf > 0.5 ? '#12131C' : '#1A1922';
      ctx.fillStyle = mesaColor;
      for (const m of w.mesas) {
        const mx = Math.round(m.x - camX * 9);
        ctx.fillRect(mx, HORIZON_Y - m.h, m.w, m.h + 2);
        ctx.fillRect(mx + Math.round((m.w - m.stepW) / 2), HORIZON_Y - m.h - m.stepH, m.stepW, m.stepH);
      }

      // Wide desert sand floor
      const sandGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, CANVAS_H);
      sandGrad.addColorStop(0, nf > 0.5 ? '#101017' : '#17161E');
      sandGrad.addColorStop(0.4, nf > 0.5 ? '#15151E' : '#1E1D25');
      sandGrad.addColorStop(1, '#111116');
      ctx.fillStyle = sandGrad;
      ctx.fillRect(0, HORIZON_Y, CANVAS_W, CANVAS_H - HORIZON_Y);

      // Classic DinoRunner golden horizon rule
      ctx.fillStyle = 'rgba(212, 168, 83, 0.35)';
      ctx.fillRect(0, HORIZON_Y, CANVAS_W, 2);

      // 3-lane desert trail surface
      const roadHalf = LANE_WIDTH * 1.56;
      const pFL = projectPoint(-roadHalf, 0, -3.5, camX, camY);
      const pFR = projectPoint(roadHalf, 0, -3.5, camX, camY);
      const pBL = projectPoint(-roadHalf, 0, Z_FAR, camX, camY);
      const pBR = projectPoint(roadHalf, 0, Z_FAR, camX, camY);
      drawQuad(ctx, pFL, pFR, pBR, pBL, nf > 0.5 ? '#161620' : '#1C1B24');

      // Subtle center lane strip tint for clear 3-lane spatial contrast
      const centerHalf = LANE_WIDTH * 0.5;
      drawQuad(
        ctx,
        projectPoint(-centerHalf, 0, -3.5, camX, camY),
        projectPoint(centerHalf, 0, -3.5, camX, camY),
        projectPoint(centerHalf, 0, Z_FAR, camX, camY),
        projectPoint(-centerHalf, 0, Z_FAR, camX, camY),
        'rgba(212, 168, 83, 0.035)'
      );

      // Outer desert track borders (golden DinoRunner sand rails)
      for (const edgeX of [-roadHalf, roadHalf]) {
        const nearP = projectPoint(edgeX, 0.01, -3.5, camX, camY);
        const farP = projectPoint(edgeX, 0.01, Z_FAR, camX, camY);
        ctx.strokeStyle = 'rgba(212, 168, 83, 0.45)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(nearP.x, nearP.y);
        ctx.lineTo(farP.x, farP.y);
        ctx.stroke();
      }

      // Scrolling dashed lane dividers separating the 3 tracks
      const dashSpacing = 4.4;
      const dashLen = 1.9;
      const dashOffset = w.distance % dashSpacing;
      for (const divX of [-LANE_WIDTH * 0.5, LANE_WIDTH * 0.5]) {
        for (let z = Z_FAR; z > -3; z -= dashSpacing) {
          const z0 = z - dashOffset;
          const z1 = z0 + dashLen;
          if (z1 < -3.2 || z0 > Z_FAR) continue;
          const cz0 = Math.max(-3.2, z0);
          const cz1 = Math.min(Z_FAR, z1);
          const alpha = Math.max(0.06, Math.min(0.42, 1 - cz0 / Z_FAR));
          const a = projectPoint(divX, 0.01, cz0, camX, camY);
          const b = projectPoint(divX, 0.01, cz1, camX, camY);
          ctx.strokeStyle = `rgba(212, 168, 83, ${alpha.toFixed(2)})`;
          ctx.lineWidth = Math.max(1.2, a.scale * 0.035);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Scrolling horizontal desert sand ridges/pebbles for crisp forward speed feel
      for (const pb of w.pebbles) {
        if (pb.z < -2.8 || pb.z > Z_FAR - 4) continue;
        const p = projectPoint(pb.x, 0, pb.z, camX, camY);
        const alpha = Math.max(0.05, Math.min(0.28, (1 - pb.z / Z_FAR) * 0.32));
        const pw = Math.max(2, pb.w * p.scale);
        const ph = Math.max(1.2, pb.h * p.scale);
        ctx.fillStyle = `rgba(245, 243, 238, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(p.x - pw / 2), Math.round(p.y), Math.ceil(pw), Math.ceil(ph));
      }

      // Distant decorative roadside pixel cacti far outside the 3 lanes (subtly muted so track hazards pop)
      const sidePalette = {
        '#': nf > 0.5 ? 'rgba(110, 108, 104, 0.18)' : 'rgba(128, 124, 118, 0.17)',
        L: 'rgba(150, 146, 140, 0.15)',
        D: 'rgba(65, 64, 60, 0.2)',
      };
      const sortedProps = [...w.roadsideProps].sort((a, b) => b.z - a.z);
      for (const rp of sortedProps) {
        if (rp.z < -2 || rp.z > Z_FAR - 6) continue;
        const p = projectPoint(rp.side * rp.offsetX, 0, rp.z, camX, camY);
        const pxSize = (p.scale * 0.058) * rp.scale;
        drawPixelSprite(ctx, CACTUS_SMALL_SPRITE, p.x, p.y, pxSize, sidePalette);
      }
    };

    const drawGroundShadow = (
      wx: number,
      wz: number,
      radiusXWorld: number,
      heightAboveGround: number,
      camX: number,
      camY: number
    ) => {
      if (wz < Z_NEAR || wz > Z_FAR) return;
      const p = projectPoint(wx, 0.01, wz, camX, camY);
      const shrink = Math.max(0.35, 1 - heightAboveGround * 0.22);
      const rx = Math.max(3, radiusXWorld * p.scale * shrink);
      const ry = Math.max(1.8, rx * 0.28);
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.52 * shrink).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawObstacleEntity = (
      obs: Obstacle,
      nf: number,
      camX: number,
      camY: number
    ) => {
      if (obs.z < Z_NEAR || obs.z > Z_FAR) return;
      const wx = obs.lane * LANE_WIDTH;
      // Keep obstacles vivid and legible even at far distance
      const depthFade = Math.max(0.76, Math.min(1, 1 - (obs.z / Z_FAR) * 0.24));
      const outline = '#06070B';

      ctx.save();
      ctx.globalAlpha = depthFade;

      if (obs.kind === 'ptero_low' || obs.kind === 'ptero_high') {
        const isHigh = obs.kind === 'ptero_high';
        // Ground shadow directly beneath flying pterodactyl so lane & height are instantly readable
        drawGroundShadow(wx, obs.z, isHigh ? 0.56 : 0.54, obs.yBottom, camX, camY);

        const pGround = projectPoint(wx, 0.02, obs.z, camX, camY);
        const p = projectPoint(wx, isHigh ? obs.yBottom + 0.12 : obs.yBottom, obs.z, camX, camY);

        if (isHigh) {
          // Subtle crimson altitude cue + open passage ring under high birds (walk right underneath!)
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.42)';
          ctx.lineWidth = Math.max(1.2, pGround.scale * 0.02);
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(pGround.x, pGround.y);
          ctx.lineTo(p.x, p.y - p.scale * 0.15);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        } else {
          // Crisp crimson ground danger halo under very low skimming bird (jump over!)
          const ringRx = Math.max(4, pGround.scale * 0.42);
          const ringRy = Math.max(2, ringRx * 0.28);
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.58)';
          ctx.lineWidth = Math.max(1.2, pGround.scale * 0.024);
          ctx.beginPath();
          ctx.ellipse(pGround.x, pGround.y, ringRx, ringRy, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        const sprite = Math.sin(obs.wingPhase) >= 0 ? PTERO_FRONT_UP : PTERO_FRONT_DOWN;
        const pxSize = p.scale * (isHigh ? 0.095 : 0.076);
        drawPixelSprite(
          ctx,
          sprite,
          p.x,
          p.y,
          pxSize,
          {
            '#': '#F43F5E',
            L: '#FECDD3',
            D: '#881337',
            E: '#0B0B0E',
            A: '#FDE047',
          },
          0,
          outline
        );
      } else {
        const isTall = obs.kind === 'cactus_tall';
        drawGroundShadow(
          wx,
          obs.z,
          obs.kind === 'cactus_cluster' ? 0.66 : isTall ? 0.56 : 0.48,
          0,
          camX,
          camY
        );
        const p = projectPoint(wx, 0, obs.z, camX, camY);

        // High-contrast base warning ring on the sand so lane occupancy reads instantly
        const ringRx = Math.max(4, p.scale * (obs.kind === 'cactus_cluster' ? 0.54 : isTall ? 0.46 : 0.4));
        const ringRy = Math.max(2, ringRx * 0.28);
        ctx.strokeStyle = isTall ? 'rgba(249, 115, 22, 0.72)' : 'rgba(52, 211, 153, 0.62)';
        ctx.lineWidth = Math.max(1.3, p.scale * 0.026);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();

        const jumpCactusPalette = {
          '#': nf > 0.5 ? '#34D399' : '#22C55E',
          L: '#BBF7D0',
          D: '#065F46',
        };

        if (obs.kind === 'cactus_small') {
          drawPixelSprite(ctx, CACTUS_SMALL_SPRITE, p.x, p.y, p.scale * 0.064, jumpCactusPalette, 0, outline);
        } else if (obs.kind === 'cactus_cluster') {
          drawPixelSprite(ctx, CACTUS_CLUSTER_SPRITE, p.x, p.y, p.scale * 0.068, jumpCactusPalette, 0, outline);
        } else {
          // Tall non-jumpable cactus — vivid coral-orange danger palette with bright gold tips
          drawPixelSprite(
            ctx,
            CACTUS_TALL_SPRITE,
            p.x,
            p.y,
            p.scale * 0.106,
            {
              '#': '#F97316',
              L: '#FED7AA',
              D: '#7C2D12',
              A: '#FDE047',
            },
            0,
            outline
          );
        }
      }

      ctx.restore();
    };

    const drawCoinEntity = (
      coin: CoinItem,
      now: number,
      camX: number,
      camY: number
    ) => {
      if (coin.z < Z_NEAR || coin.z > Z_FAR) return;
      const bob = Math.sin(now * 0.006 + coin.id * 0.7) * 0.08;
      drawGroundShadow(coin.x, coin.z, 0.24, coin.y + bob, camX, camY);

      const p = projectPoint(coin.x, coin.y + bob - 0.16, coin.z, camX, camY);
      const phaseIdx = Math.floor(now * 0.009 + coin.id) % 4;
      const matrix =
        phaseIdx === 0
          ? COIN_FRAME_FULL
          : phaseIdx === 2
            ? COIN_FRAME_THIN
            : COIN_FRAME_MID;

      drawPixelSprite(ctx, matrix, p.x, p.y, p.scale * 0.055, {
        '#': '#FACC15',
        L: '#FEF08A',
        D: '#A16207',
      });
    };

    const drawPowerupEntity = (
      pu: PowerupItem,
      now: number,
      camX: number,
      camY: number
    ) => {
      if (pu.z < Z_NEAR || pu.z > Z_FAR) return;
      const wx = pu.lane * LANE_WIDTH;
      const bob = Math.sin(now * 0.0055 + pu.id) * 0.12;
      const pGround = projectPoint(wx, 0.02, pu.z, camX, camY);

      const accentColor =
        pu.kind === 'shield' ? '#D4A853' : pu.kind === 'magnet' ? '#38BDF8' : '#FFFFFF';

      // Subtle beacon ring on the sand so powerups stand out clearly
      const ringRx = Math.max(4, pGround.scale * 0.34);
      const ringRy = Math.max(2, ringRx * 0.3);
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.2, pGround.scale * 0.025);
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(pGround.x, pGround.y, ringRx, ringRy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      const p = projectPoint(wx, pu.y + bob - 0.24, pu.z, camX, camY);
      // Soft halo behind pixel icon
      const haloR = Math.max(8, p.scale * 0.38);
      const halo = ctx.createRadialGradient(p.x, p.y - haloR * 0.6, 2, p.x, p.y - haloR * 0.6, haloR);
      halo.addColorStop(0, `${accentColor}55`);
      halo.addColorStop(1, `${accentColor}00`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y - haloR * 0.6, haloR, 0, Math.PI * 2);
      ctx.fill();

      if (pu.kind === 'shield') {
        drawPixelSprite(ctx, POWERUP_SHIELD_SPRITE, p.x, p.y, p.scale * 0.068, {
          '#': '#D4A853',
          L: '#FDE68A',
          D: '#854D0E',
        });
      } else if (pu.kind === 'magnet') {
        drawPixelSprite(ctx, POWERUP_MAGNET_SPRITE, p.x, p.y, p.scale * 0.068, {
          '#': '#38BDF8',
          L: '#BAE6FD',
          D: '#0369A1',
          E: '#F5F3EE',
        });
      } else {
        drawPixelSprite(
          ctx,
          POWERUP_X2_SPRITE,
          p.x,
          p.y,
          p.scale * 0.078,
          {
            L: '#FFFFFF',
          },
          0,
          '#0B0B0E'
        );
      }
    };

    const drawDinoPlayer = (
      w: GameWorld,
      now: number,
      camX: number,
      camY: number
    ) => {
      // Ground shadow directly beneath the forward-running Dino
      drawGroundShadow(w.playerX, -0.06, 0.56, w.playerY, camX, camY);

      const pBase = projectPoint(w.playerX, w.playerY, 0, camX, camY);

      // Invulnerability blink right after shield pop
      const blinkHide = w.invulnTimer > 0 && Math.floor(now / 60) % 2 === 0;

      // Active Shield golden aura
      if (w.shieldTimer > 0) {
        const pulse = 1 + Math.sin(now * 0.01) * 0.06;
        const auraR = pBase.scale * 0.8 * pulse;
        ctx.save();
        ctx.strokeStyle = 'rgba(212, 168, 83, 0.82)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(pBase.x, pBase.y - pBase.scale * 0.66, auraR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(212, 168, 83, 0.1)';
        ctx.fill();
        ctx.restore();
      }

      // Active Magnet cyan attraction rings
      if (w.magnetTimer > 0) {
        const ringR = pBase.scale * (0.64 + ((now * 0.0016) % 0.45));
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pBase.x, pBase.y - pBase.scale * 0.64, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (blinkHide) return;

      const isDead = w.phase === 'GAME_OVER';
      const isPlaying = w.phase === 'PLAYING';
      const isJumping = !w.onGround;
      const stride = isPlaying ? w.legTimer * Math.PI * 0.92 : now * 0.0038;

      // Full 360-degree spin around vertical axis during jump!
      const totalJumpDur = (2 * JUMP_VEL) / Math.abs(GRAVITY);
      const jumpT = isJumping ? Math.max(0, Math.min(1, w.jumpElapsed / totalJumpDur)) : 0;
      const spinEase =
        jumpT < 0.5 ? 2 * jumpT * jumpT : 1 - Math.pow(-2 * jumpT + 2, 2) / 2;
      const jumpSpinYaw = isJumping ? w.jumpSpinDir * spinEase * Math.PI * 2 : 0;

      // Forward-facing yaw (0 = straight down the track toward +Z)
      const yaw = jumpSpinYaw + w.laneTilt * 1.15;
      const roll = w.laneTilt * 0.45;
      const pitch = isDead ? -0.18 : isJumping ? 0.06 : isPlaying ? 0.05 : 0;

      const bob = isDead
        ? -0.04
        : isJumping
          ? 0.03
          : isPlaying
            ? Math.abs(Math.sin(stride)) * 0.065
            : Math.sin(now * 0.004) * 0.02;
      const tailWag = isDead
        ? 0.14
        : isJumping
          ? Math.sin(jumpT * Math.PI * 2) * 0.34 * w.jumpSpinDir
          : isPlaying
            ? Math.sin(stride) * 0.28
            : Math.sin(now * 0.0032) * 0.18;
      const jawOpenRad = isDead
        ? 0.42
        : isJumping
          ? 0.38 * Math.sin(jumpT * Math.PI) + 0.1
          : isPlaying
            ? 0.14 + Math.sin(stride * 2) * 0.05
            : 0.08;

      // Active T-Rex palette (custom dye from shop consumable or default desert-gold; crimson on crash)
      const activePalette = getSubwayDinoPalette(dinoColorRef.current);
      const skinTop = isDead ? '#EF4444' : activePalette.skinTop;
      const skinMid = isDead ? '#B91C1C' : activePalette.skinMid;
      const skinDark = isDead ? '#7F1D1D' : activePalette.skinDark;
      const skinDeep = isDead ? '#5C1111' : activePalette.skinDeep;
      const stripeColor = isDead ? '#4C0D0D' : activePalette.stripeColor;
      const bellyColor = isDead ? '#FCA5A5' : activePalette.bellyColor;
      const ridgeColor = isDead ? '#F87171' : activePalette.ridgeColor;
      const outlineColor = isDead ? '#3B0A0A' : activePalette.outlineColor;
      const clawColor = '#F3EFE4';
      const mouthColor = '#3D1414';

      // Subtle kinetic 360-spin wind ribbon behind/around the dino mid-jump
      if (isJumping && !isDead) {
        const swirlAlpha = Math.sin(jumpT * Math.PI) * 0.46;
        if (swirlAlpha > 0.04) {
          ctx.save();
          ctx.strokeStyle = `rgba(${activePalette.swirlRgb}, ${swirlAlpha.toFixed(2)})`;
          ctx.lineWidth = Math.max(1.8, pBase.scale * 0.026);
          ctx.lineCap = 'round';
          const cy = pBase.y - pBase.scale * 0.64;
          const rx = pBase.scale * 0.68;
          const ry = pBase.scale * 0.22;
          const a0 = jumpSpinYaw - Math.PI * 0.45 * w.jumpSpinDir;
          const a1 = jumpSpinYaw + Math.PI * 0.32 * w.jumpSpinDir;
          ctx.beginPath();
          ctx.ellipse(pBase.x, cy, rx, ry, 0, Math.min(a0, a1), Math.max(a0, a1));
          ctx.stroke();
          ctx.strokeStyle = `rgba(255, 255, 255, ${(swirlAlpha * 0.65).toFixed(2)})`;
          ctx.lineWidth = Math.max(1.2, pBase.scale * 0.016);
          ctx.beginPath();
          ctx.ellipse(
            pBase.x,
            cy + pBase.scale * 0.18,
            rx * 0.82,
            ry * 0.78,
            0,
            Math.min(a0, a1) + 0.5,
            Math.max(a0, a1) + 0.5
          );
          ctx.stroke();
          ctx.restore();
        }
      }

      type Vec3 = { x: number; y: number; z: number };
      type ProjPt = { x: number; y: number; scale: number; wx: number; wy: number; wz: number; depth: number };

      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosR = Math.cos(roll);
      const sinR = Math.sin(roll);

      // Transform dino-local (lx right, ly up, lz forward) -> world -> screen
      const toWorld = (lx: number, ly: number, lz: number): Vec3 => {
        const py = ly - 0.58;
        const ly1 = 0.58 + py * cosP - lz * sinP;
        const lz1 = py * sinP + lz * cosP;

        const rx = lx * cosY + lz1 * sinY;
        const rz = -lx * sinY + lz1 * cosY;

        const bx = rx * cosR + (ly1 - 0.52) * sinR;
        const by = 0.52 - rx * sinR + (ly1 - 0.52) * cosR;

        return {
          x: w.playerX + bx,
          y: w.playerY + by,
          z: rz,
        };
      };

      const toScreen = (lx: number, ly: number, lz: number): ProjPt => {
        const wp = toWorld(lx, ly, lz);
        const sp = projectPoint(wp.x, wp.y, wp.z, camX, camY);
        const depth = Math.hypot(wp.x - camX, wp.y - camY, wp.z - CAM_Z);
        return {
          x: sp.x,
          y: sp.y,
          scale: sp.scale,
          wx: wp.x,
          wy: wp.y,
          wz: wp.z,
          depth,
        };
      };

      type DinoPrim = { depth: number; draw: () => void };
      const prims: DinoPrim[] = [];

      // Helper: draw seamless 3D tapered organic capsule between two 3D points
      const pushCapsule = (
        a: Vec3,
        rA: number,
        b: Vec3,
        rB: number,
        fillMain: string,
        fillShade: string,
        strokeWidth = 1.9,
        stripe = false,
        depthBias = 0
      ) => {
        const pa = toScreen(a.x, a.y, a.z);
        const pb = toScreen(b.x, b.y, b.z);
        const ra = Math.max(1.5, rA * pa.scale);
        const rb = Math.max(1.5, rB * pb.scale);
        const avgDepth = (pa.depth + pb.depth) * 0.5 + depthBias;

        prims.push({
          depth: avgDepth,
          draw: () => {
            const dx = pb.x - pa.x;
            const dy = pb.y - pa.y;
            const dist = Math.hypot(dx, dy);

            ctx.beginPath();
            if (dist <= Math.abs(ra - rb) + 0.5) {
              const big = ra >= rb ? { x: pa.x, y: pa.y, r: ra } : { x: pb.x, y: pb.y, r: rb };
              ctx.arc(big.x, big.y, big.r, 0, Math.PI * 2);
            } else {
              const baseAngle = Math.atan2(dy, dx);
              const cosAlpha = Math.max(-1, Math.min(1, (ra - rb) / dist));
              const alpha = Math.acos(cosAlpha);
              ctx.arc(pa.x, pa.y, ra, baseAngle + alpha, baseAngle + Math.PI * 2 - alpha, false);
              ctx.arc(pb.x, pb.y, rb, baseAngle - alpha, baseAngle + alpha, false);
              ctx.closePath();
            }

            // Top-lit organic shading gradient across the segment
            const midX = (pa.x + pb.x) * 0.5;
            const midY = (pa.y + pb.y) * 0.5;
            const maxR = Math.max(ra, rb);
            const grad = ctx.createLinearGradient(midX, midY - maxR, midX, midY + maxR);
            grad.addColorStop(0, fillMain);
            grad.addColorStop(1, fillShade);

            ctx.fillStyle = grad;
            ctx.fill();
            if (strokeWidth > 0) {
              ctx.strokeStyle = outlineColor;
              ctx.lineWidth = strokeWidth;
              ctx.stroke();
            }

            // Optional reptilian dorsal stripe band across the upper half
            if (stripe && maxR > 3.5) {
              ctx.save();
              ctx.fillStyle = stripeColor;
              ctx.globalAlpha = 0.48;
              ctx.beginPath();
              ctx.ellipse(
                midX,
                midY - maxR * 0.18,
                maxR * 0.52,
                Math.max(1.8, maxR * 0.24),
                Math.atan2(dy, dx) + Math.PI * 0.5,
                0,
                Math.PI * 2
              );
              ctx.fill();
              ctx.restore();
            }
          },
        });
      };

      // Helper: draw 3D shaded polygon (auto back-face culled if cull=true)
      const pushPoly = (
        pts: Vec3[],
        baseFill: string,
        cull = true,
        stroke = true,
        lineW = 1.6,
        depthBias = 0,
        shadeByNormal = false
      ) => {
        const wPts = pts.map((pt) => toWorld(pt.x, pt.y, pt.z));
        if (wPts.length < 3) return;

        // Compute world outward normal from first 3 vertices
        const ux = wPts[1].x - wPts[0].x;
        const uy = wPts[1].y - wPts[0].y;
        const uz = wPts[1].z - wPts[0].z;
        const vx = wPts[2].x - wPts[0].x;
        const vy = wPts[2].y - wPts[0].y;
        const vz = wPts[2].z - wPts[0].z;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;

        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (const wp of wPts) {
          cx += wp.x;
          cy += wp.y;
          cz += wp.z;
        }
        cx /= wPts.length;
        cy /= wPts.length;
        cz /= wPts.length;

        if (cull) {
          const toCamX = camX - cx;
          const toCamY = camY - cy;
          const toCamZ = CAM_Z - cz;
          if (nx * toCamX + ny * toCamY + nz * toCamZ <= -0.0005) return;
        }

        const nLen = Math.hypot(nx, ny, nz) || 1;
        const lightDot = (nx * 0.28 + ny * 0.88 - nz * 0.36) / nLen;
        let fill = baseFill;
        if (shadeByNormal) {
          fill =
            lightDot > 0.45
              ? skinTop
              : lightDot > 0.05
                ? skinMid
                : lightDot > -0.35
                  ? skinDark
                  : skinDeep;
        }

        const sPts = wPts.map((wp) => projectPoint(wp.x, wp.y, wp.z, camX, camY));
        const depth = Math.hypot(cx - camX, cy - camY, cz - CAM_Z) + depthBias;

        prims.push({
          depth,
          draw: () => {
            ctx.beginPath();
            ctx.moveTo(sPts[0].x, sPts[0].y);
            for (let i = 1; i < sPts.length; i += 1) {
              ctx.lineTo(sPts[i].x, sPts[i].y);
            }
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
            if (stroke) {
              ctx.strokeStyle = outlineColor;
              ctx.lineWidth = lineW;
              ctx.stroke();
            }
          },
        });
      };

      // -----------------------------------------------------------------------
      // 1. SPINE, LONG COUNTERBALANCING TAIL, MUSCULAR TORSO & S-CURVED NECK
      // -----------------------------------------------------------------------
      const tailNodes: Array<{ p: Vec3; r: number }> = [
        { p: { x: tailWag * 1.15, y: 0.77 + bob + Math.abs(tailWag) * 0.07, z: -1.16 }, r: 0.03 },
        { p: { x: tailWag * 0.72, y: 0.71 + bob, z: -0.90 }, r: 0.068 },
        { p: { x: tailWag * 0.38, y: 0.66 + bob, z: -0.62 }, r: 0.115 },
        { p: { x: tailWag * 0.14, y: 0.63 + bob, z: -0.34 }, r: 0.168 },
        { p: { x: 0, y: 0.65 + bob, z: -0.07 }, r: 0.22 }, // pelvis / hips
        { p: { x: 0, y: 0.77 + bob, z: 0.22 }, r: 0.205 }, // chest / shoulders
        { p: { x: 0, y: 0.96 + bob, z: 0.41 }, r: 0.135 }, // lower neck
        { p: { x: 0, y: 1.12 + bob, z: 0.50 }, r: 0.112 }, // upper neck
      ];

      for (let i = 0; i < tailNodes.length - 1; i += 1) {
        const a = tailNodes[i];
        const b = tailNodes[i + 1];
        const isTailTip = i < 2;
        pushCapsule(
          a.p,
          a.r,
          b.p,
          b.r,
          isTailTip ? skinMid : skinTop,
          isTailTip ? skinDeep : skinDark,
          1.9,
          i >= 1 && i <= 5
        );
      }

      // Warm cream underbelly plates along underside of tail, belly & throat
      for (let i = 1; i < tailNodes.length - 1; i += 1) {
        const a = tailNodes[i];
        const b = tailNodes[i + 1];
        pushCapsule(
          { x: a.p.x, y: a.p.y - a.r * 0.56, z: a.p.z },
          a.r * 0.56,
          { x: b.p.x, y: b.p.y - b.r * 0.56, z: b.p.z },
          b.r * 0.56,
          bellyColor,
          skinMid,
          0,
          false,
          0.02
        );
      }

      // Prominent serrated dorsal spine ridges marching from tail tip up the back & neck!
      const spineSpecs: Array<{ idx: number; frac: number; h: number; w: number }> = [
        { idx: 0, frac: 0.55, h: 0.065, w: 0.05 },
        { idx: 1, frac: 0.4, h: 0.085, w: 0.062 },
        { idx: 2, frac: 0.35, h: 0.105, w: 0.072 },
        { idx: 3, frac: 0.35, h: 0.118, w: 0.08 },
        { idx: 4, frac: 0.25, h: 0.125, w: 0.085 },
        { idx: 4, frac: 0.78, h: 0.122, w: 0.082 },
        { idx: 5, frac: 0.55, h: 0.11, w: 0.075 },
        { idx: 6, frac: 0.52, h: 0.095, w: 0.065 },
      ];
      for (const sp of spineSpecs) {
        const n0 = tailNodes[sp.idx];
        const n1 = tailNodes[sp.idx + 1];
        const mx = n0.p.x + (n1.p.x - n0.p.x) * sp.frac;
        const my = n0.p.y + (n1.p.y - n0.p.y) * sp.frac;
        const mz = n0.p.z + (n1.p.z - n0.p.z) * sp.frac;
        const mr = n0.r + (n1.r - n0.r) * sp.frac;
        // 3D dorsal fin blade along centerline (drawn double-sided so visible from all angles)
        const baseBack = { x: mx, y: my + mr * 0.72, z: mz - sp.w };
        const baseFront = { x: mx, y: my + mr * 0.78, z: mz + sp.w };
        const tip = { x: mx, y: my + mr * 0.85 + sp.h, z: mz - sp.w * 0.32 };
        pushPoly([baseBack, tip, baseFront], ridgeColor, false, true, 1.35, -0.02);
      }

      // -----------------------------------------------------------------------
      // 2. MUSCULAR DIGITIGRADE HIND LEGS (LEFT & RIGHT) WITH 3-TOED CLAWS
      // -----------------------------------------------------------------------
      for (const side of [-1, 1] as const) {
        const legPhase = side === -1 ? stride : stride + Math.PI;
        const swing = isDead
          ? side * 0.28
          : isJumping
            ? side === -1
              ? 0.32
              : -0.24
            : isPlaying
              ? Math.sin(legPhase) * 0.78
              : 0;
        const lift = isDead
          ? 0
          : isJumping
            ? side === -1
              ? 0.78
              : 0.58
            : isPlaying
              ? Math.max(0, -Math.cos(legPhase))
              : 0;

        const hip: Vec3 = { x: side * 0.20, y: 0.58 + bob, z: -0.08 };
        const knee: Vec3 = {
          x: side * 0.24,
          y: 0.38 + bob * 0.4 + lift * 0.14,
          z: 0.08 + swing * 0.18,
        };
        const ankle: Vec3 = {
          x: side * 0.23,
          y: 0.20 + lift * 0.2,
          z: -0.10 + swing * 0.22,
        };
        const foot: Vec3 = {
          x: side * 0.22,
          y: Math.max(0.035, 0.04 + lift * 0.25),
          z: 0.04 + swing * 0.26,
        };

        // Muscular thigh haunch
        pushCapsule(hip, 0.138, knee, 0.086, skinTop, skinDark, 1.9, true);
        // Reverse-angled dinosaur shin
        pushCapsule(knee, 0.08, ankle, 0.052, skinMid, skinDeep, 1.8);
        // Lower metatarsus
        pushCapsule(ankle, 0.048, foot, 0.045, skinTop, skinDark, 1.7);

        // 3 Spread Dinosaur Toes + Ivory Claws
        for (const [txOff, tzOff] of [
          [-0.06, 0.10],
          [0, 0.135],
          [0.06, 0.10],
        ] as const) {
          const toeMid: Vec3 = {
            x: foot.x + txOff,
            y: Math.max(0.02, foot.y - 0.015),
            z: foot.z + tzOff,
          };
          const clawTip: Vec3 = {
            x: foot.x + txOff * 1.28,
            y: Math.max(0.01, foot.y - 0.032),
            z: foot.z + tzOff + 0.065,
          };
          pushCapsule(foot, 0.028, toeMid, 0.022, skinMid, skinDark, 1.3);
          pushCapsule(toeMid, 0.019, clawTip, 0.008, clawColor, '#D4CEBE', 1.1);
        }
      }

      // -----------------------------------------------------------------------
      // 3. ICONIC TINY 2-CLAWED T-REX FOREARMS (LEFT & RIGHT)
      // -----------------------------------------------------------------------
      for (const side of [-1, 1] as const) {
        const armSwing = isPlaying ? Math.sin(stride + (side === 1 ? Math.PI : 0)) * 0.035 : 0;
        const shoulder: Vec3 = { x: side * 0.18, y: 0.72 + bob, z: 0.25 };
        const elbow: Vec3 = { x: side * 0.24, y: 0.61 + bob + armSwing, z: 0.30 };
        const hand: Vec3 = { x: side * 0.21, y: 0.59 + bob + armSwing, z: 0.42 };
        pushCapsule(shoulder, 0.042, elbow, 0.032, skinMid, skinDark, 1.5);
        pushCapsule(elbow, 0.03, hand, 0.024, skinTop, skinDark, 1.4);
        // Two tiny sharp ivory claws
        pushCapsule(
          hand,
          0.014,
          { x: hand.x - side * 0.015, y: hand.y - 0.032, z: hand.z + 0.052 },
          0.006,
          clawColor,
          '#D4CEBE',
          1.0
        );
        pushCapsule(
          hand,
          0.013,
          { x: hand.x + side * 0.018, y: hand.y - 0.028, z: hand.z + 0.048 },
          0.006,
          clawColor,
          '#D4CEBE',
          1.0
        );
      }

      // -----------------------------------------------------------------------
      // 4. SCULPTED 3D T-REX HEAD (CRANIUM, BROW CRESTS, BOXY SNOUT, JAW, TEETH, EYES)
      // -----------------------------------------------------------------------
      const headPivot: Vec3 = { x: 0, y: 1.15 + bob, z: 0.50 };
      const headNod = isDead ? -0.2 : isJumping ? -0.16 * Math.sin(jumpT * Math.PI) : 0.04;
      const cosHN = Math.cos(headNod);
      const sinHN = Math.sin(headNod);

      const H = (hx: number, hy: number, hz: number): Vec3 => ({
        x: headPivot.x + hx,
        y: headPivot.y + hy * cosHN - hz * sinHN,
        z: headPivot.z + hy * sinHN + hz * cosHN,
      });

      // Upper skull & boxy snout vertices
      const bTL = H(-0.125, 0.155, -0.07);
      const bTR = H(0.125, 0.155, -0.07);
      const bML = H(-0.165, 0.035, -0.05);
      const bMR = H(0.165, 0.035, -0.05);
      const bBL = H(-0.13, -0.065, -0.02);
      const bBR = H(0.13, -0.065, -0.02);

      const eTL = H(-0.125, 0.195, 0.13); // prominent fierce brow crest!
      const eTR = H(0.125, 0.195, 0.13);
      const eML = H(-0.145, 0.045, 0.15);
      const eMR = H(0.145, 0.045, 0.15);
      const eBL = H(-0.12, -0.045, 0.16);
      const eBR = H(0.12, -0.045, 0.16);

      const sTL = H(-0.088, 0.135, 0.34);
      const sTR = H(0.088, 0.135, 0.34);
      const sBL = H(-0.102, -0.035, 0.35);
      const sBR = H(0.102, -0.035, 0.35);

      const nTL = H(-0.062, 0.102, 0.49);
      const nTR = H(0.062, 0.102, 0.49);
      const nBL = H(-0.075, -0.022, 0.50);
      const nBR = H(0.075, -0.022, 0.50);

      // Upper skull solid faces (outward normals verified for exact back-face culling)
      // Top cranium & snout bridge
      pushPoly([bTL, eTL, eTR, bTR], skinTop, true, true, 1.7, 0, true);
      pushPoly([eTL, sTL, sTR, eTR], skinTop, true, true, 1.6, 0, true);
      pushPoly([sTL, nTL, nTR, sTR], skinTop, true, true, 1.5, 0, true);

      // Back of skull (clearly sculptural from behind while running forward!)
      pushPoly([bTL, bTR, bMR, bML], skinMid, true, true, 1.7, 0, true);
      pushPoly([bML, bMR, bBR, bBL], skinDark, true, true, 1.7, 0, true);

      // Left side of skull & snout
      pushPoly([eTL, bTL, bML, eML], skinMid, true, true, 1.6, 0, true);
      pushPoly([eML, bML, bBL, eBL], skinDark, true, true, 1.6, 0, true);
      pushPoly([sTL, eTL, eML, sBL], skinMid, true, true, 1.5, 0, true);
      pushPoly([sBL, eML, eBL], skinDark, true, true, 1.5, 0, true);
      pushPoly([nTL, sTL, sBL, nBL], skinMid, true, true, 1.5, 0, true);

      // Right side of skull & snout
      pushPoly([bTR, eTR, eMR, bMR], skinMid, true, true, 1.6, 0, true);
      pushPoly([bMR, eMR, eBR, bBR], skinDark, true, true, 1.6, 0, true);
      pushPoly([eTR, sTR, sBR, eMR], skinMid, true, true, 1.5, 0, true);
      pushPoly([eMR, sBR, eBR], skinDark, true, true, 1.5, 0, true);
      pushPoly([sTR, nTR, nBR, sBR], skinMid, true, true, 1.5, 0, true);

      // Front muzzle tip & dark upper palate underside
      pushPoly([nTR, nTL, nBL, nBR], skinMid, true, true, 1.6, 0, true);
      pushPoly([nBL, sBL, sBR, nBR], mouthColor, true, true, 1.3);
      pushPoly([sBL, eBL, eBR, sBR], mouthColor, true, true, 1.3);

      // Raised twin brow horns/crests peeking above the skull (signature T-Rex silhouette from all angles!)
      for (const side of [-1, 1] as const) {
        const crBack = H(side * 0.11, 0.165, 0.02);
        const crPeak = H(side * 0.135, 0.228, 0.12);
        const crFront = H(side * 0.105, 0.16, 0.22);
        pushPoly([crBack, crPeak, crFront], ridgeColor, false, true, 1.3, -0.025);
      }

      // Sharp ivory upper teeth rows on left & right lips
      for (const side of [-1, 1] as const) {
        for (const [tz, tx, len] of [
          [0.20, 0.112, 0.052],
          [0.29, 0.102, 0.058],
          [0.38, 0.09, 0.054],
          [0.45, 0.076, 0.044],
        ] as const) {
          const t0 = H(side * tx, -0.035, tz - 0.022);
          const t1 = H(side * tx, -0.035, tz + 0.022);
          const tip = H(side * (tx - 0.008), -0.035 - len, tz);
          pushPoly([t0, t1, tip], clawColor, false, true, 1.0, -0.02);
        }
      }

      // Reptilian Slit Eyes & Nostrils on both sides of the skull (visible during turn/jump spin)
      for (const side of [-1, 1] as const) {
        const eyeLocal = H(side * 0.138, 0.115, 0.12);
        const eyeW = toWorld(eyeLocal.x, eyeLocal.y, eyeLocal.z);
        // Eye normal rotated by yaw into world space
        const enxLocal = side * 0.86;
        const enzLocal = 0.45;
        const enxW = enxLocal * cosY + enzLocal * sinY;
        const enzW = -enxLocal * sinY + enzLocal * cosY;
        const toCamX = camX - eyeW.x;
        const toCamZ = CAM_Z - eyeW.z;
        const eyeVis = (enxW * toCamX + enzW * toCamZ) / (Math.hypot(toCamX, toCamZ) || 1);

        if (eyeVis > 0.08) {
          const ep = projectPoint(eyeW.x, eyeW.y, eyeW.z, camX, camY);
          const eDepth = Math.hypot(eyeW.x - camX, eyeW.y - camY, eyeW.z - CAM_Z) - 0.08;
          const er = Math.max(2.6, ep.scale * 0.044);
          prims.push({
            depth: eDepth,
            draw: () => {
              if (isDead) {
                ctx.strokeStyle = '#FEF3C7';
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(ep.x - er, ep.y - er);
                ctx.lineTo(ep.x + er, ep.y + er);
                ctx.moveTo(ep.x + er, ep.y - er);
                ctx.lineTo(ep.x - er, ep.y + er);
                ctx.stroke();
              } else {
                // Dark orbital socket
                ctx.fillStyle = outlineColor;
                ctx.beginPath();
                ctx.ellipse(ep.x, ep.y, er * 1.15, er, 0, 0, Math.PI * 2);
                ctx.fill();
                // Bright golden-amber iris
                ctx.fillStyle = '#FEF3C7';
                ctx.beginPath();
                ctx.ellipse(ep.x, ep.y, er * 0.82, er * 0.74, 0, 0, Math.PI * 2);
                ctx.fill();
                // Vertical reptile slit pupil
                ctx.fillStyle = '#0B0B0E';
                ctx.beginPath();
                ctx.ellipse(ep.x, ep.y, Math.max(1, er * 0.28), er * 0.64, 0, 0, Math.PI * 2);
                ctx.fill();
                // Crisp specular glint
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath();
                ctx.arc(ep.x - er * 0.22, ep.y - er * 0.26, Math.max(0.9, er * 0.22), 0, Math.PI * 2);
                ctx.fill();
              }
            },
          });
        }

        // Nostril slit near front of snout
        const nosLocal = H(side * 0.072, 0.072, 0.43);
        const nosW = toWorld(nosLocal.x, nosLocal.y, nosLocal.z);
        if (eyeVis > 0.12) {
          const np = projectPoint(nosW.x, nosW.y, nosW.z, camX, camY);
          const nDepth = Math.hypot(nosW.x - camX, nosW.y - camY, nosW.z - CAM_Z) - 0.08;
          const nr = Math.max(1.2, np.scale * 0.017);
          prims.push({
            depth: nDepth,
            draw: () => {
              ctx.fillStyle = outlineColor;
              ctx.beginPath();
              ctx.ellipse(np.x, np.y, nr * 1.3, nr * 0.85, 0, 0, Math.PI * 2);
              ctx.fill();
            },
          });
        }
      }

      // Articulated Lower Jaw (hinged downward when sprinting or roaring mid-jump!)
      const cosJ = Math.cos(jawOpenRad);
      const sinJ = Math.sin(jawOpenRad);
      const J = (jx: number, jy: number, jz: number): Vec3 => {
        // Rotate downward around hinge at head-local (0, -0.045, 0.04)
        const ry = jy * cosJ - jz * sinJ;
        const rz = jy * sinJ + jz * cosJ;
        return H(jx, -0.045 + ry, 0.04 + rz);
      };

      const jbTL = J(-0.105, 0.0, 0.0);
      const jbTR = J(0.105, 0.0, 0.0);
      const jbBL = J(-0.095, -0.075, 0.02);
      const jbBR = J(0.095, -0.075, 0.02);

      const jfTL = J(-0.062, 0.008, 0.41);
      const jfTR = J(0.062, 0.008, 0.41);
      const jfBL = J(-0.052, -0.052, 0.39);
      const jfBR = J(0.052, -0.052, 0.39);

      // Lower jaw faces (inner crimson mouth floor, sides, front chin, bottom)
      pushPoly([jbTL, jfTL, jfTR, jbTR], mouthColor, true, true, 1.3);
      pushPoly([jfTL, jbTL, jbBL, jfBL], skinDark, true, true, 1.5, 0, true);
      pushPoly([jbTR, jfTR, jfBR, jbBR], skinDark, true, true, 1.5, 0, true);
      pushPoly([jfTR, jfTL, jfBL, jfBR], skinDark, true, true, 1.5, 0, true);
      pushPoly([jfBL, jbBL, jbBR, jfBR], bellyColor, true, true, 1.4);
      pushPoly([jbTL, jbTR, jbBR, jbBL], skinDeep, true, true, 1.5);

      // Lower jaw ivory teeth
      for (const side of [-1, 1] as const) {
        for (const [tz, tx] of [
          [0.16, 0.086],
          [0.26, 0.076],
          [0.35, 0.066],
        ] as const) {
          const lt0 = J(side * tx, 0.004, tz - 0.018);
          const lt1 = J(side * tx, 0.004, tz + 0.018);
          const ltip = J(side * (tx - 0.006), 0.044, tz);
          pushPoly([lt0, lt1, ltip], clawColor, false, true, 0.9, -0.02);
        }
      }

      // -----------------------------------------------------------------------
      // 5. PAINTER'S ALGORITHM RENDER (FARTHEST FIRST -> CLOSEST LAST)
      // -----------------------------------------------------------------------
      prims.sort((a, b) => b.depth - a.depth);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (const pr of prims) {
        pr.draw();
      }
      ctx.restore();
    };

    const render = (now: number) => {
      const w = worldRef.current;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(CANVAS_W * dpr);
      const targetH = Math.round(CANVAS_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;

      if (w.shakeTimer > 0) {
        const mag = w.shakeTimer * 14;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const camX = w.playerX * 0.28;
      const camY = 2.45 + w.playerY * 0.35;

      drawDesertEnvironment(w, now, camX, camY);

      // Painter's algorithm: depth-sort obstacles, coins, powerups, and the dino back-to-front
      type Renderable = { z: number; draw: () => void };
      const drawList: Renderable[] = [];

      for (const obs of w.obstacles) {
        drawList.push({
          z: obs.z,
          draw: () => drawObstacleEntity(obs, w.nightFactor, camX, camY),
        });
      }
      for (const coin of w.coinItems) {
        if (!coin.collected) {
          drawList.push({
            z: coin.z,
            draw: () => drawCoinEntity(coin, now, camX, camY),
          });
        }
      }
      for (const pu of w.powerups) {
        if (!pu.collected) {
          drawList.push({
            z: pu.z,
            draw: () => drawPowerupEntity(pu, now, camX, camY),
          });
        }
      }
      drawList.push({
        z: 0,
        draw: () => drawDinoPlayer(w, now, camX, camY),
      });

      drawList.sort((a, b) => b.z - a.z);
      for (const item of drawList) {
        item.draw();
      }

      // Square pixel particles
      for (const pt of w.particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // Floating pixel bonus text
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      for (const ft of w.floatingTexts) {
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
      }
      ctx.globalAlpha = 1;

      // Shield blast flash
      if (w.shieldFlashTimer > 0) {
        ctx.fillStyle = `rgba(212, 168, 83, ${(w.shieldFlashTimer * 0.28).toFixed(2)})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      // Classic DinoRunner top-right HI / SCORE monospace counter
      const displayBest = Math.max(progressRef.current.best_score, Math.floor(w.score));
      const flashHide =
        w.milestoneFlashTimer > 0 && Math.floor(w.milestoneFlashTimer / 0.11) % 2 === 0;
      ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(154, 150, 142, 0.85)';
      ctx.fillText(`HI ${String(displayBest).padStart(5, '0')}`, CANVAS_W - 92, 28);
      if (!flashHide) {
        ctx.fillStyle = w.milestoneFlashTimer > 0 ? '#D4A853' : '#F5F3EE';
        ctx.fillText(String(Math.floor(w.score)).padStart(5, '0'), CANVAS_W - 18, 28);
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      if (!lastFrameMsRef.current) lastFrameMsRef.current = now;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMsRef.current) / 1000));
      lastFrameMsRef.current = now;

      update(dt);
      render(now);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [finalizeRun, spawnFloatingText, spawnParticles, spawnWave]);

  // Touch swipe & tap handlers on canvas: strictly lane switch (left/right) & jump (tap/swipe up)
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
    }
  };

  const previewReward = calculateMiniGameReward(hudScore, config, progress.earned_today);

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
      {/* Unobtrusive Top HUD Bar (fixed height so mobile canvas never jumps) */}
      <div className="h-[88px] sm:h-[56px] px-3 sm:px-5 py-2 sm:py-0 border-b border-white/[0.08] flex flex-col justify-between sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3 overflow-hidden">
        <div className="grid grid-cols-4 sm:flex sm:items-center gap-2 sm:gap-x-5 min-w-0 text-xs sm:text-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Очки</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-sm truncate">
              {hudScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:hidden text-[#9A968E] whitespace-nowrap">Монеты</span>
            <span className="inline-flex items-center gap-1 min-w-0">
              <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#FACC15] shrink-0" />
              <span className="font-mono font-semibold tabular-nums text-[#FACC15] text-xs sm:text-sm truncate">
                {hudCoins}
              </span>
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:hidden text-[#9A968E] whitespace-nowrap">Рекорд</span>
            <span className="inline-flex items-center gap-1 min-w-0">
              <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#D4A853] shrink-0" />
              <span className="hidden sm:inline text-[#9A968E]">Рекорд:</span>
              <span className="font-mono font-semibold tabular-nums text-[#D4A853] text-xs sm:text-sm truncate">
                {localBest.toLocaleString('ru-RU')}
              </span>
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Награда</span>
            <span className="font-mono font-semibold tabular-nums text-[#22C55E] text-xs sm:text-sm truncate">
              +{previewReward.coins_awarded} Е
            </span>
          </div>
          {(() => {
            const activeColorOpt = getSubwayDinoColorOption(cosmetics?.subway_dino_color);
            if (!activeColorOpt) return null;
            return (
              <div className="hidden lg:flex items-center gap-1.5 shrink-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                  style={{ backgroundColor: activeColorOpt.swatch }}
                />
                <span className="text-[#9A968E]">Цвет:</span>
                <span className="font-medium text-[#F5F3EE]">{activeColorOpt.label}</span>
              </div>
            );
          })()}
        </div>

        <div className="h-8 flex items-center justify-between sm:justify-end gap-2 sm:gap-3 shrink-0 min-w-0">
          {/* Active Bonus Timers (fixed-height inline telemetry, never wraps) */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 overflow-hidden">
            {phase === 'PLAYING' && hudPowerups.shield > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono tabular-nums text-[#D4A853] whitespace-nowrap shrink-0">
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>{hudPowerups.shield}с</span>
              </span>
            )}
            {phase === 'PLAYING' && hudPowerups.magnet > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono tabular-nums text-[#38BDF8] whitespace-nowrap shrink-0">
                <Magnet className="w-3.5 h-3.5 shrink-0" />
                <span>{hudPowerups.magnet}с</span>
              </span>
            )}
            {phase === 'PLAYING' && hudPowerups.multiplier > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono tabular-nums text-white whitespace-nowrap shrink-0">
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>×2 {hudPowerups.multiplier}с</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {phase === 'PLAYING' && (
              <button
                type="button"
                onClick={handleFinishEarly}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/12 text-xs font-medium text-[#D4A853] hover:bg-[#D4A853]/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Закончить</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="relative bg-[#14141A] select-none touch-none">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          className="w-full h-auto block aspect-[5/3] max-h-[540px] object-contain mx-auto cursor-pointer"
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

        {/* Title Overlay */}
        {config.enabled && phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/70 backdrop-blur-[1px] flex flex-col items-center justify-center p-6 text-center">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
              {config.title}
            </h2>
            <p className="mt-2 max-w-md text-xs sm:text-sm text-[#D4D0C8] leading-relaxed">
              Бегите вперёд по трём линиям, обходите и перепрыгивайте кактусы и птеродактилей,
              собирайте монетки и бонусы: щит, магнит и ×2.
            </p>
            <p className="mt-2 text-xs text-[#9A968E]">{config.controls_hint}</p>

            {runError && <p className="mt-3 text-xs text-[#FCA5A5]">{runError}</p>}

            <button
              type="button"
              onClick={startNewRun}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Начать забег</span>
            </button>
          </div>
        )}

        {/* Game Over Overlay */}
        {config.enabled && phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/80 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center">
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
              <p className="mt-3 text-xs text-[#FCA5A5] max-w-md">{runError}</p>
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
              disabled={isSubmitting}
              onClick={startNewRun}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Играть снова</span>
            </button>
          </div>
        )}
      </div>

      {/* Controls Footer: Strictly ONLY Left / Jump / Right */}
      <div className="px-4 py-3 border-t border-white/[0.08] bg-[#111116] flex flex-col sm:flex-row items-center justify-between gap-3">
        <p className="text-xs text-[#9A968E] text-center sm:text-left">
          {config.controls_hint}
        </p>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onPointerDown={(e) => {
              e.preventDefault();
              shiftLane(-1);
            }}
            aria-label="Линия влево"
            className="h-11 px-4 rounded-lg border border-white/12 bg-[#16161D] text-[#F5F3EE] hover:border-[#D4A853] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer touch-manipulation select-none"
          >
            <ArrowLeft className="w-4 h-4 text-[#D4A853]" />
            <span className="hidden xs:inline">Влево</span>
          </button>

          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onPointerDown={(e) => {
              e.preventDefault();
              triggerJump();
            }}
            aria-label="Прыжок"
            className="h-11 px-5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] active:bg-[#E5BC6B] disabled:opacity-35 text-[#0B0B0E] inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer touch-manipulation select-none whitespace-nowrap"
          >
            <ArrowUp className="w-4 h-4" />
            <span>Прыжок</span>
          </button>

          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onPointerDown={(e) => {
              e.preventDefault();
              shiftLane(1);
            }}
            aria-label="Линия вправо"
            className="h-11 px-4 rounded-lg border border-white/12 bg-[#16161D] text-[#F5F3EE] hover:border-[#D4A853] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer touch-manipulation select-none"
          >
            <span className="hidden xs:inline">Вправо</span>
            <ArrowRight className="w-4 h-4 text-[#D4A853]" />
          </button>
        </div>
      </div>
    </div>
  );
}
