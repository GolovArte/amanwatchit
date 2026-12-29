import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Coins,
  Play,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  type DinoSkinKey,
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
const CANVAS_H = 280;
const GROUND_Y = 232;
const DINO_X = 68;

const DINO_STAND_W = 44;
const DINO_STAND_H = 48;
const DINO_DUCK_W = 58;
const DINO_DUCK_H = 30;

const GRAVITY = 0.68;
const JUMP_VELOCITY = -12.8;
const FAST_DROP_GRAVITY = 1.85;
const INITIAL_SPEED = 6.6;
const MAX_SPEED = 14.2;
const SPEED_ACCEL_PER_SEC = 0.14;

interface Obstacle {
  kind: 'cactus_small' | 'cactus_tall' | 'cactus_double' | 'cactus_triple' | 'ptero';
  x: number;
  y: number;
  width: number;
  height: number;
  wingTimer: number;
}

interface Cloud {
  x: number;
  y: number;
  scale: number;
  speed: number;
}

interface GroundPebble {
  x: number;
  yOffset: number;
  width: number;
  height: number;
}

interface StarDot {
  x: number;
  y: number;
  size: number;
  phase: number;
}

// Crisp pixel-art sprites (1 char = 1 logical pixel block)
const DINO_STAND_BASE = [
  '...........########.',
  '..........##########',
  '..........##.#######',
  '..........##########',
  '..........##########',
  '..........#####.....',
  '..........########..',
  '#........######.....',
  '#.......########....',
  '##.....############.',
  '###...###########.#.',
  '#################...',
  '#################...',
  '.###############....',
  '..#############.....',
  '...###########......',
  '....#########.......',
  '.....###..##........',
  '.....##....##.......',
  '.....##....##.......',
  '.....###...###......',
];

const DINO_RUN_A = [
  '...........########.',
  '..........##########',
  '..........##.#######',
  '..........##########',
  '..........##########',
  '..........#####.....',
  '..........########..',
  '#........######.....',
  '#.......########....',
  '##.....############.',
  '###...###########.#.',
  '#################...',
  '#################...',
  '.###############....',
  '..#############.....',
  '...###########......',
  '....#########.......',
  '.....###..###.......',
  '.....##.............',
  '.....##.............',
  '.....###............',
];

const DINO_RUN_B = [
  '...........########.',
  '..........##########',
  '..........##.#######',
  '..........##########',
  '..........##########',
  '..........#####.....',
  '..........########..',
  '#........######.....',
  '#.......########....',
  '##.....############.',
  '###...###########.#.',
  '#################...',
  '#################...',
  '.###############....',
  '..#############.....',
  '...###########......',
  '....#########.......',
  '.....###..##........',
  '..........##........',
  '..........##........',
  '..........###.......',
];

const DINO_DEAD = [
  '...........########.',
  '..........##########',
  '..........#..#######',
  '..........#..#######',
  '..........##########',
  '..........#####.....',
  '..........########..',
  '#........######.....',
  '#.......########....',
  '##.....############.',
  '###...###########.#.',
  '#################...',
  '#################...',
  '.###############....',
  '..#############.....',
  '...###########......',
  '....#########.......',
  '.....###..##........',
  '.....##....##.......',
  '.....##....##.......',
  '.....###...###......',
];

const DINO_DUCK_A = [
  '................##########.',
  '...............############',
  '...............##.#########',
  '#..............############',
  '##....#####################',
  '###..###################...',
  '########################...',
  '.######################....',
  '..###################......',
  '....####.....####..........',
  '....##.......##............',
  '....###....................',
];

const DINO_DUCK_B = [
  '................##########.',
  '...............############',
  '...............##.#########',
  '#..............############',
  '##....#####################',
  '###..###################...',
  '########################...',
  '.######################....',
  '..###################......',
  '....####.....###...........',
  '.............##............',
  '.............###...........',
];

const PTERO_UP = [
  '......##..........',
  '.....####.........',
  '....######........',
  '...########.......',
  '.##########.......',
  '################..',
  '...###############',
  '......########....',
  '.........####.....',
];

const PTERO_DOWN = [
  '..................',
  '.....###..........',
  '.##########.......',
  '################..',
  '...###############',
  '......########....',
  '......######......',
  '.....####.........',
  '....##............',
];

function drawPixelMatrix(
  ctx: CanvasRenderingContext2D,
  matrix: string[],
  x: number,
  y: number,
  pixelSize: number,
  color: string
) {
  ctx.fillStyle = color;
  for (let row = 0; row < matrix.length; row++) {
    const line = matrix[row];
    for (let col = 0; col < line.length; col++) {
      if (line[col] === '#') {
        ctx.fillRect(
          Math.round(x + col * pixelSize),
          Math.round(y + row * pixelSize),
          Math.ceil(pixelSize),
          Math.ceil(pixelSize)
        );
      }
    }
  }
}

const NYAN_RAINBOW_COLORS = [
  '#FF3B30',
  '#FF9500',
  '#FFCC00',
  '#34C759',
  '#007AFF',
  '#AF52DE',
] as const;

function drawNyanCat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  isDucking: boolean,
  isDead: boolean,
  isGrounded: boolean,
  isTitleMenu: boolean,
  legTimer: number,
  now: number
) {
  const animPhase = isTitleMenu ? Math.floor(now / 150) : Math.floor(legTimer * 1.35);
  const stepAlt = animPhase % 2 === 0;
  const bobY = isDead ? 0 : isDucking ? (stepAlt ? 0 : 1) : stepAlt ? 0 : -2;

  const bodyW = isDucking ? 34 : 28;
  const bodyH = isDucking ? 18 : 26;
  const bodyX = Math.round(x + 2);
  const bodyY = Math.round(y + (isDucking ? 6 : 11) + bobY);

  // 1. Animated pixel-stepped 6-stripe rainbow trail behind the Pop-Tart
  const stripeH = isDucking ? 2.5 : 3.5;
  const trailTop = bodyY + (isDucking ? 1.5 : 2.5);
  const segCount = 6;
  const segW = 10;

  ctx.save();
  for (let s = 0; s < segCount; s++) {
    const segRight = bodyX + 3 - s * segW;
    const segLeft = segRight - segW;
    if (segRight < 0) break;
    const alpha = Math.max(0.18, 1 - s * 0.14);
    const waveOffset = (s + animPhase) % 2 === 0 ? -1.5 : 1.5;
    ctx.globalAlpha = isDead ? alpha * 0.45 : alpha;

    for (let c = 0; c < NYAN_RAINBOW_COLORS.length; c++) {
      ctx.fillStyle = NYAN_RAINBOW_COLORS[c];
      ctx.fillRect(
        Math.round(segLeft),
        Math.round(trailTop + c * stripeH + waveOffset),
        segW + 1,
        Math.ceil(stripeH)
      );
    }
  }

  // Tiny twinkling pixel stars trailing in the rainbow wake
  if (!isDead) {
    const starAlpha = 0.5 + 0.45 * Math.sin(now * 0.012);
    ctx.globalAlpha = starAlpha;
    ctx.fillStyle = '#F5F3EE';
    const sx1 = Math.round(bodyX - 24 - ((animPhase * 4) % 14));
    const sy1 = Math.round(trailTop - 5);
    ctx.fillRect(sx1, sy1, 3, 3);
    ctx.fillStyle = '#FDE68A';
    const sx2 = Math.round(bodyX - 42 + ((animPhase * 3) % 10));
    const sy2 = Math.round(trailTop + stripeH * 6 + 3);
    ctx.fillRect(sx2, sy2, 2, 2);
  }
  ctx.restore();

  // 2. Wagging pixel cat tail (left side of Pop-Tart)
  const tailLift = stepAlt ? -2 : 2;
  ctx.fillStyle = '#111827';
  ctx.fillRect(bodyX - 9, bodyY + Math.round(bodyH * 0.5) + tailLift - 1, 10, 6);
  ctx.fillStyle = '#9CA3AF';
  ctx.fillRect(bodyX - 8, bodyY + Math.round(bodyH * 0.5) + tailLift, 8, 4);
  ctx.fillRect(bodyX - 10, bodyY + Math.round(bodyH * 0.5) + tailLift - 2, 3, 3);

  // 3. Animated running paws underneath the Pop-Tart
  const pawY = bodyY + bodyH - 1;
  const pawH = isDucking ? 4 : 6;
  const pawShift = isDead ? 0 : !isGrounded ? 2 : stepAlt ? -2 : 2;
  const pawPositions = isDucking
    ? [bodyX + 3 + pawShift, bodyX + 14 - pawShift, bodyX + 26 + pawShift]
    : [bodyX + 2 + pawShift, bodyX + 10 - pawShift, bodyX + 20 + pawShift, bodyX + 28 - pawShift];

  for (const px of pawPositions) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(Math.round(px) - 1, pawY, 6, pawH + 1);
    ctx.fillStyle = '#9CA3AF';
    ctx.fillRect(Math.round(px), pawY, 4, pawH);
  }

  // 4. Toasted Pop-Tart body with pink frosting and magenta sprinkles
  ctx.fillStyle = '#111827';
  ctx.fillRect(bodyX - 1, bodyY - 1, bodyW + 2, bodyH + 2);
  // Biscuit crust
  ctx.fillStyle = '#F6D096';
  ctx.fillRect(bodyX, bodyY, bodyW, bodyH);
  // Strawberry pink frosting
  ctx.fillStyle = '#FF9CE6';
  ctx.fillRect(bodyX + 2, bodyY + 2, bodyW - 4, bodyH - 4);
  // Crisp sprinkles
  ctx.fillStyle = '#DB2777';
  const sprinkles: ReadonlyArray<[number, number]> = isDucking
    ? [
        [5, 4],
        [13, 6],
        [21, 4],
        [9, 11],
        [18, 12],
        [26, 9],
      ]
    : [
        [5, 5],
        [12, 6],
        [19, 4],
        [7, 13],
        [15, 14],
        [6, 20],
        [13, 19],
      ];
  for (const [sx, sy] of sprinkles) {
    ctx.fillRect(bodyX + sx, bodyY + sy, 2, 2);
  }

  // 5. Pixel Cat Head (overlaps front-right of Pop-Tart)
  const headW = isDucking ? 20 : 18;
  const headH = isDucking ? 15 : 17;
  const headX = Math.round(bodyX + bodyW - 6);
  const headY = Math.round(bodyY + (isDucking ? 2 : 6) + (stepAlt ? 0 : -1));

  // Pointy ears with pink inner pixel
  ctx.fillStyle = '#111827';
  ctx.fillRect(headX + 1, headY - 5, 6, 6);
  ctx.fillRect(headX + headW - 7, headY - 5, 6, 6);
  ctx.fillStyle = '#9CA3AF';
  ctx.fillRect(headX + 2, headY - 4, 4, 5);
  ctx.fillRect(headX + headW - 6, headY - 4, 4, 5);
  ctx.fillStyle = '#FDA4AF';
  ctx.fillRect(headX + 3, headY - 2, 2, 2);
  ctx.fillRect(headX + headW - 5, headY - 2, 2, 2);

  // Head silhouette & gray fill
  ctx.fillStyle = '#111827';
  ctx.fillRect(headX - 1, headY - 1, headW + 2, headH + 2);
  ctx.fillStyle = '#9CA3AF';
  ctx.fillRect(headX, headY, headW, headH);
  // Subtle forehead highlight
  ctx.fillStyle = '#D1D5DB';
  ctx.fillRect(headX + 2, headY + 1, headW - 4, 2);

  // Eyes (cute sparkling dots alive; red X-eyes when crashed)
  const eyeY = headY + 5;
  const leftEyeX = headX + 4;
  const rightEyeX = headX + headW - 7;
  if (isDead) {
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(leftEyeX, eyeY, 2, 2);
    ctx.fillRect(leftEyeX + 2, eyeY + 2, 2, 2);
    ctx.fillRect(leftEyeX + 2, eyeY, 2, 2);
    ctx.fillRect(leftEyeX, eyeY + 2, 2, 2);

    ctx.fillRect(rightEyeX, eyeY, 2, 2);
    ctx.fillRect(rightEyeX + 2, eyeY + 2, 2, 2);
    ctx.fillRect(rightEyeX + 2, eyeY, 2, 2);
    ctx.fillRect(rightEyeX, eyeY + 2, 2, 2);
  } else {
    ctx.fillStyle = '#111827';
    ctx.fillRect(leftEyeX, eyeY, 3, 3);
    ctx.fillRect(rightEyeX, eyeY, 3, 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(leftEyeX, eyeY, 1, 1);
    ctx.fillRect(rightEyeX, eyeY, 1, 1);
  }

  // Rosy cheeks
  ctx.fillStyle = '#FDA4AF';
  ctx.fillRect(headX + 1, headY + 9, 3, 2);
  ctx.fillRect(headX + headW - 4, headY + 9, 3, 2);

  // Cute pixel nose & cat mouth
  ctx.fillStyle = '#111827';
  const noseX = headX + Math.floor(headW / 2);
  ctx.fillRect(noseX - 1, headY + 8, 2, 2);
  if (isDead) {
    ctx.fillRect(noseX - 2, headY + 11, 4, 2);
  } else {
    ctx.fillRect(noseX - 3, headY + 11, 6, 1);
    ctx.fillRect(noseX - 3, headY + 10, 1, 2);
    ctx.fillRect(noseX, headY + 10, 1, 2);
    ctx.fillRect(noseX + 3, headY + 10, 1, 2);
  }
}

function drawCactus(
  ctx: CanvasRenderingContext2D,
  x: number,
  bottomY: number,
  height: number,
  trunkWidth: number,
  color: string
) {
  const topY = bottomY - height;
  ctx.fillStyle = color;

  // Main trunk with rounded pixel cap
  ctx.fillRect(x + 2, topY, trunkWidth - 4, 3);
  ctx.fillRect(x, topY + 3, trunkWidth, height - 3);

  // Left arm
  const leftArmY = topY + Math.round(height * 0.34);
  const armW = Math.max(4, Math.round(trunkWidth * 0.55));
  const armH = Math.round(height * 0.28);
  ctx.fillRect(x - armW - 3, leftArmY, armW, armH);
  ctx.fillRect(x - armW - 3, leftArmY + armH - 4, armW + 4, 5);

  // Right arm
  const rightArmY = topY + Math.round(height * 0.22);
  const rightArmH = Math.round(height * 0.3);
  ctx.fillRect(x + trunkWidth + 3, rightArmY, armW, rightArmH);
  ctx.fillRect(x + trunkWidth - 1, rightArmY + rightArmH - 4, armW + 4, 5);
}

function drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle, color: string) {
  if (obs.kind === 'ptero') {
    const frame = Math.floor(obs.wingTimer * 6) % 2 === 0 ? PTERO_UP : PTERO_DOWN;
    drawPixelMatrix(ctx, frame, obs.x, obs.y, 2.4, color);
    return;
  }

  const bottomY = obs.y + obs.height;
  if (obs.kind === 'cactus_small') {
    drawCactus(ctx, obs.x + 6, bottomY, obs.height, 9, color);
  } else if (obs.kind === 'cactus_tall') {
    drawCactus(ctx, obs.x + 7, bottomY, obs.height, 11, color);
  } else if (obs.kind === 'cactus_double') {
    drawCactus(ctx, obs.x + 6, bottomY, obs.height, 9, color);
    drawCactus(ctx, obs.x + 25, bottomY, Math.round(obs.height * 0.82), 9, color);
  } else {
    drawCactus(ctx, obs.x + 6, bottomY, Math.round(obs.height * 0.78), 8, color);
    drawCactus(ctx, obs.x + 23, bottomY, obs.height, 10, color);
    drawCactus(ctx, obs.x + 42, bottomY, Math.round(obs.height * 0.72), 8, color);
  }
}

function createInitialPebbles(): GroundPebble[] {
  const list: GroundPebble[] = [];
  for (let i = 0; i < 36; i++) {
    list.push({
      x: Math.random() * CANVAS_W,
      yOffset: 4 + Math.floor(Math.random() * 14),
      width: 2 + Math.floor(Math.random() * 8),
      height: Math.random() > 0.7 ? 2 : 1,
    });
  }
  return list;
}

function createInitialClouds(): Cloud[] {
  return [
    { x: 160, y: 54, scale: 1, speed: 0.7 },
    { x: 430, y: 82, scale: 0.85, speed: 0.5 },
    { x: 690, y: 46, scale: 1.1, speed: 0.6 },
  ];
}

function createInitialStars(): StarDot[] {
  const stars: StarDot[] = [];
  for (let i = 0; i < 22; i++) {
    stars.push({
      x: (i * 41 + 29) % (CANVAS_W - 20),
      y: 20 + ((i * 23) % 110),
      size: i % 3 === 0 ? 2 : 1.5,
      phase: i * 0.7,
    });
  }
  return stars;
}

function createBeepPlayer() {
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

  const playTone = (freq: number, durationSec: number, gainPeak = 0.06, delaySec = 0) => {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + delaySec);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delaySec);
      gain.gain.linearRampToValueAtTime(gainPeak, ctx.currentTime + delaySec + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delaySec + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delaySec);
      osc.stop(ctx.currentTime + delaySec + durationSec + 0.02);
    } catch {
      // Ignore audio errors on locked devices
    }
  };

  return {
    jump: () => playTone(520, 0.075, 0.05),
    milestone: () => {
      playTone(660, 0.08, 0.05, 0);
      playTone(880, 0.14, 0.055, 0.085);
    },
    crash: () => {
      playTone(210, 0.11, 0.06, 0);
      playTone(140, 0.18, 0.055, 0.1);
    },
    close: () => {
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
    },
  };
}

export function DinoRunnerGame({
  config,
  progress,
  cosmetics,
  onStartSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const soundRef = useRef<ReturnType<typeof createBeepPlayer> | null>(null);
  const mutedRef = useRef(false);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [liveScore, setLiveScore] = useState(0);
  useEffect(() => {
    if (phase === 'PLAYING' && liveScore > 0) {
      onReportProgress?.(liveScore);
    }
  }, [phase, liveScore, onReportProgress]);
  const [muted, setMuted] = useState(false);
  const [submittingRun, setSubmittingRun] = useState(false);
  const submittingRef = useRef(false);
  const [lastResult, setLastResult] = useState<MiniGameRunResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const configRef = useRef<MiniGameConfigDTO>(config);
  const progressRef = useRef<MiniGameUserProgressDTO>(progress);
  const dinoSkinRef = useRef<DinoSkinKey>(cosmetics?.dino_skin ?? 'default');
  useEffect(() => {
    configRef.current = config;
    progressRef.current = progress;
    dinoSkinRef.current = cosmetics?.dino_skin ?? 'default';
  }, [config, progress, cosmetics?.dino_skin]);

  // Mutable simulation state stored in ref for 60–144fps zero-jank canvas loop
  const simRef = useRef({
    phase: 'TITLE_MENU' as GamePhase,
    dinoY: GROUND_Y - DINO_STAND_H,
    dinoVy: 0,
    isGrounded: true,
    isDucking: false,
    jumpHeld: false,
    jumpBufferMs: 0,
    speed: INITIAL_SPEED,
    distance: 0,
    score: 0,
    lastMilestone: 0,
    milestoneFlashMs: 0,
    legTimer: 0,
    startedAtMs: 0,
    gameOverAtMs: 0,
    nightFactor: 0,
    nextSpawnDist: 340,
    obstacles: [] as Obstacle[],
    clouds: createInitialClouds(),
    pebbles: createInitialPebbles(),
    stars: createInitialStars(),
    sessionPromise: null as Promise<SessionTokenResult> | null,
    runSubmitted: false,
  });

  useEffect(() => {
    soundRef.current = createBeepPlayer();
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
      sessionPromise: Promise<SessionTokenResult> | null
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
        });
        setLastResult(result);
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Не удалось сохранить результат забега. Попробуйте сыграть ещё раз.'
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
    sim.phase = 'PLAYING';
    sim.dinoY = GROUND_Y - DINO_STAND_H;
    sim.dinoVy = 0;
    sim.isGrounded = true;
    sim.isDucking = false;
    sim.jumpBufferMs = 0;
    sim.speed = INITIAL_SPEED;
    sim.distance = 0;
    sim.score = 0;
    sim.lastMilestone = 0;
    sim.milestoneFlashMs = 0;
    sim.legTimer = 0;
    sim.startedAtMs = performance.now();
    sim.gameOverAtMs = 0;
    sim.nightFactor = 0;
    sim.nextSpawnDist = 360;
    sim.obstacles = [];
    sim.runSubmitted = false;

    setLastResult(null);
    setSubmitError(null);
    setLiveScore(0);
    setPhase('PLAYING');

    // Request server-issued session token immediately in background (zero start lag, no unhandled rejections!)
    sim.sessionPromise = captureSessionPromise(onStartSession());
  }, [onStartSession]);

  const triggerJump = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase === 'TITLE_MENU') {
      startNewRun();
      sim.dinoVy = JUMP_VELOCITY;
      sim.isGrounded = false;
      sim.jumpHeld = true;
      if (!mutedRef.current) soundRef.current?.jump();
      return;
    }
    if (sim.phase === 'GAME_OVER') {
      // Brief guard so holding Space at collision doesn't skip the result banner
      if (performance.now() - sim.gameOverAtMs > 420) {
        startNewRun();
      }
      return;
    }
    sim.jumpHeld = true;
    if (sim.isGrounded) {
      sim.dinoVy = JUMP_VELOCITY;
      sim.isGrounded = false;
      sim.isDucking = false;
      sim.jumpBufferMs = 0;
      if (!mutedRef.current) soundRef.current?.jump();
    } else {
      // Buffer jump for 100ms before landing
      sim.jumpBufferMs = 100;
    }
  }, [startNewRun]);

  const releaseJump = useCallback(() => {
    const sim = simRef.current;
    sim.jumpHeld = false;
    if (!sim.isGrounded && sim.dinoVy < -5.2) {
      sim.dinoVy *= 0.65;
    }
  }, []);

  const setDucking = useCallback((duck: boolean) => {
    const sim = simRef.current;
    if (sim.phase !== 'PLAYING') return;
    sim.isDucking = duck;
  }, []);

  // Keyboard controls (Space / Up / W to jump, Down / S to duck)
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

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) {
          triggerJump();
        }
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setDucking(true);
      } else if (e.code === 'Enter' && simRef.current.phase !== 'PLAYING') {
        e.preventDefault();
        if (
          simRef.current.phase === 'TITLE_MENU' ||
          performance.now() - simRef.current.gameOverAtMs > 420
        ) {
          startNewRun();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        releaseJump();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        setDucking(false);
      }
    };

    const clearHeldInputs = () => {
      const sim = simRef.current;
      sim.jumpHeld = false;
      sim.isDucking = false;
      sim.jumpBufferMs = 0;
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearHeldInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeldInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeldInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [triggerJump, releaseJump, setDucking, startNewRun]);

  // Main 60fps-normalized requestAnimationFrame loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTime = performance.now();

    const spawnObstacle = (speed: number, score: number): Obstacle => {
      const allowPtero = score >= 320 && Math.random() < 0.27;
      if (allowPtero) {
        const heights = [GROUND_Y - 26, GROUND_Y - 50, GROUND_Y - 76];
        const y = heights[Math.floor(Math.random() * heights.length)];
        return {
          kind: 'ptero',
          x: CANVAS_W + 24,
          y,
          width: 42,
          height: 24,
          wingTimer: 0,
        };
      }

      const roll = Math.random();
      if (roll < 0.3) {
        return {
          kind: 'cactus_small',
          x: CANVAS_W + 24,
          y: GROUND_Y - 34,
          width: 22,
          height: 34,
          wingTimer: 0,
        };
      }
      if (roll < 0.58) {
        return {
          kind: 'cactus_tall',
          x: CANVAS_W + 24,
          y: GROUND_Y - 48,
          width: 26,
          height: 48,
          wingTimer: 0,
        };
      }
      if (roll < 0.82 || speed < 7.8) {
        return {
          kind: 'cactus_double',
          x: CANVAS_W + 24,
          y: GROUND_Y - 38,
          width: 42,
          height: 38,
          wingTimer: 0,
        };
      }
      return {
        kind: 'cactus_triple',
        x: CANVAS_W + 24,
        y: GROUND_Y - 46,
        width: 56,
        height: 46,
        wingTimer: 0,
      };
    };

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      const frameScale = dtSec * 60;
      lastTime = now;

      const sim = simRef.current;

      if (sim.phase === 'PLAYING') {
        sim.speed = Math.min(MAX_SPEED, sim.speed + SPEED_ACCEL_PER_SEC * dtSec);
        const dx = sim.speed * frameScale;
        sim.distance += dx;
        sim.legTimer += dtSec * (sim.speed * 1.4);

        const nextScore = Math.floor(sim.distance / 14);
        if (nextScore !== sim.score) {
          sim.score = nextScore;
          setLiveScore(nextScore);
          const milestone = Math.floor(nextScore / 100);
          if (milestone > sim.lastMilestone && nextScore >= 100) {
            sim.lastMilestone = milestone;
            sim.milestoneFlashMs = 700;
            if (!mutedRef.current) soundRef.current?.milestone();
          }
        }

        if (sim.milestoneFlashMs > 0) {
          sim.milestoneFlashMs = Math.max(0, sim.milestoneFlashMs - dtSec * 1000);
        }

        // Day/night cycle every 700 points
        const isNightCycle = Math.floor(sim.score / 700) % 2 === 1;
        const targetNight = isNightCycle ? 1 : 0;
        sim.nightFactor += (targetNight - sim.nightFactor) * Math.min(1, dtSec * 2.5);

        // Dino physics
        const activeHeight = sim.isDucking && sim.isGrounded ? DINO_DUCK_H : DINO_STAND_H;
        const floorY = GROUND_Y - activeHeight;

        if (!sim.isGrounded) {
          const grav = sim.isDucking ? FAST_DROP_GRAVITY : GRAVITY;
          sim.dinoVy += grav * frameScale;
          sim.dinoY += sim.dinoVy * frameScale;
          if (sim.dinoY >= floorY) {
            sim.dinoY = floorY;
            sim.dinoVy = 0;
            sim.isGrounded = true;
            if (sim.jumpBufferMs > 0) {
              sim.dinoVy = JUMP_VELOCITY;
              sim.isGrounded = false;
              sim.isDucking = false;
              sim.jumpBufferMs = 0;
              if (!mutedRef.current) soundRef.current?.jump();
            }
          }
        } else {
          sim.dinoY = floorY;
        }

        if (sim.jumpBufferMs > 0) {
          sim.jumpBufferMs = Math.max(0, sim.jumpBufferMs - dtSec * 1000);
        }

        // Clouds & pebbles
        for (const c of sim.clouds) {
          c.x -= c.speed * frameScale;
          if (c.x < -70) {
            c.x = CANVAS_W + 40 + Math.random() * 80;
            c.y = 36 + Math.random() * 68;
          }
        }
        for (const p of sim.pebbles) {
          p.x -= dx;
          if (p.x < -12) {
            p.x = CANVAS_W + Math.random() * 40;
            p.yOffset = 4 + Math.floor(Math.random() * 14);
          }
        }

        // Obstacles spawn & movement
        sim.nextSpawnDist -= dx;
        if (sim.nextSpawnDist <= 0) {
          sim.obstacles.push(spawnObstacle(sim.speed, sim.score));
          const minGap = 240 + sim.speed * 18;
          const randomExtra = 140 + Math.random() * 230;
          sim.nextSpawnDist = minGap + randomExtra;
        }

        // Move obstacles in front-to-back order so fast pterodactyls never overtake & overlap cacti
        const minSafeObstacleGap = 210 + sim.speed * 10;
        let prevObstacleRight = -Infinity;
        for (const obs of sim.obstacles) {
          if (obs.kind === 'ptero') {
            const desiredX = obs.x - dx * 1.12;
            const minAllowedX = prevObstacleRight + minSafeObstacleGap;
            obs.x = Number.isFinite(prevObstacleRight)
              ? Math.max(desiredX, Math.min(obs.x - dx, minAllowedX))
              : desiredX;
          } else {
            obs.x -= dx;
          }
          prevObstacleRight = obs.x + obs.width;
          obs.wingTimer += dtSec;
        }
        sim.obstacles = sim.obstacles.filter((o) => o.x + o.width > -40);

        // Fair inset AABB collision detection
        const dinoBox =
          sim.isDucking && sim.isGrounded
            ? {
                x: DINO_X + 8,
                y: sim.dinoY + 6,
                w: DINO_DUCK_W - 14,
                h: DINO_DUCK_H - 10,
              }
            : {
                x: DINO_X + 10,
                y: sim.dinoY + 6,
                w: DINO_STAND_W - 18,
                h: DINO_STAND_H - 12,
              };

        for (const obs of sim.obstacles) {
          const insetX = obs.kind === 'ptero' ? 7 : 5;
          const insetY = obs.kind === 'ptero' ? 6 : 5;
          const obsBox = {
            x: obs.x + insetX,
            y: obs.y + insetY,
            w: Math.max(8, obs.width - insetX * 2),
            h: Math.max(8, obs.height - insetY * 2),
          };

          const hit =
            dinoBox.x < obsBox.x + obsBox.w &&
            dinoBox.x + dinoBox.w > obsBox.x &&
            dinoBox.y < obsBox.y + obsBox.h &&
            dinoBox.y + dinoBox.h > obsBox.y;

          if (hit) {
            sim.phase = 'GAME_OVER';
            sim.gameOverAtMs = performance.now();
            setPhase('GAME_OVER');
            if (!mutedRef.current) soundRef.current?.crash();
            if (!sim.runSubmitted) {
              sim.runSubmitted = true;
              const durationMs = Math.max(0, Math.round(sim.gameOverAtMs - sim.startedAtMs));
              void finalizeRun(sim.score, durationMs, sim.sessionPromise);
            }
            break;
          }
        }
      }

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

      // Blend warm dark twilight <-> deep desert night harmoniously with Aman Watch It palette
      const nf = sim.nightFactor;
      const bgR = Math.round(20 - nf * 10);
      const bgG = Math.round(20 - nf * 9);
      const bgB = Math.round(26 - nf * 8);
      ctx.fillStyle = `rgb(${bgR}, ${bgG}, ${bgB})`;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle horizon gradient glow
      const glow = ctx.createLinearGradient(0, GROUND_Y - 90, 0, CANVAS_H);
      glow.addColorStop(0, 'rgba(212, 168, 83, 0)');
      glow.addColorStop(1, `rgba(212, 168, 83, ${0.06 + nf * 0.04})`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, GROUND_Y - 90, CANVAS_W, CANVAS_H - (GROUND_Y - 90));

      // Night stars & crescent moon
      if (nf > 0.05) {
        ctx.fillStyle = `rgba(245, 243, 238, ${0.55 * nf})`;
        for (const st of sim.stars) {
          const twinkle = 0.65 + 0.35 * Math.sin(now * 0.004 + st.phase);
          ctx.globalAlpha = nf * twinkle * 0.7;
          ctx.fillRect(st.x, st.y, st.size, st.size);
        }
        ctx.globalAlpha = nf * 0.85;
        ctx.fillStyle = '#D4A853';
        ctx.beginPath();
        ctx.arc(690, 56, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgb(${bgR}, ${bgG}, ${bgB})`;
        ctx.beginPath();
        ctx.arc(696, 52, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Clouds
      ctx.fillStyle = `rgba(245, 243, 238, ${0.09 + (1 - nf) * 0.05})`;
      for (const c of sim.clouds) {
        const w = 44 * c.scale;
        const h = 11 * c.scale;
        ctx.fillRect(c.x, c.y, w, h);
        ctx.fillRect(c.x + 8 * c.scale, c.y - 6 * c.scale, 24 * c.scale, 6 * c.scale);
      }

      // Ground horizon line & pebbles
      ctx.fillStyle = 'rgba(212, 168, 83, 0.38)';
      ctx.fillRect(0, GROUND_Y, CANVAS_W, 2);
      ctx.fillStyle = 'rgba(245, 243, 238, 0.22)';
      for (const p of sim.pebbles) {
        ctx.fillRect(p.x, GROUND_Y + p.yOffset, p.width, p.height);
      }

      // Obstacles
      const obstacleColor = nf > 0.5 ? '#D8D4CC' : '#C4C0B7';
      for (const obs of sim.obstacles) {
        drawObstacle(ctx, obs, obstacleColor);
      }

      // Player character: Nyan Cat skin (if unlocked via consumable) or classic gold T-Rex
      if (dinoSkinRef.current === 'nyan_cat') {
        drawNyanCat(
          ctx,
          DINO_X,
          sim.dinoY,
          sim.isDucking && sim.isGrounded,
          sim.phase === 'GAME_OVER',
          sim.isGrounded,
          sim.phase === 'TITLE_MENU',
          sim.legTimer,
          now
        );
      } else {
        const dinoColor = '#D4A853';
        if (sim.phase === 'GAME_OVER') {
          drawPixelMatrix(ctx, DINO_DEAD, DINO_X, sim.dinoY, 2.25, '#EF4444');
        } else if (sim.isDucking && sim.isGrounded) {
          const duckSprite = Math.floor(sim.legTimer) % 2 === 0 ? DINO_DUCK_A : DINO_DUCK_B;
          drawPixelMatrix(ctx, duckSprite, DINO_X, sim.dinoY + 2, 2.2, dinoColor);
        } else if (sim.phase === 'TITLE_MENU' || !sim.isGrounded) {
          drawPixelMatrix(ctx, DINO_STAND_BASE, DINO_X, sim.dinoY, 2.25, dinoColor);
        } else {
          const runSprite = Math.floor(sim.legTimer) % 2 === 0 ? DINO_RUN_A : DINO_RUN_B;
          drawPixelMatrix(ctx, runSprite, DINO_X, sim.dinoY, 2.25, dinoColor);
        }
      }

      // Canvas top-right classic HI / SCORE indicator
      const displayBest = Math.max(progressRef.current.best_score, sim.score);
      const flashHide =
        sim.milestoneFlashMs > 0 && Math.floor(sim.milestoneFlashMs / 110) % 2 === 0;
      ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(154, 150, 142, 0.85)';
      ctx.fillText(`HI ${String(displayBest).padStart(5, '0')}`, CANVAS_W - 92, 30);
      if (!flashHide) {
        ctx.fillStyle = sim.milestoneFlashMs > 0 ? '#D4A853' : '#F5F3EE';
        ctx.fillText(String(sim.score).padStart(5, '0'), CANVAS_W - 18, 30);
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
  }, [finalizeRun]);

  const previewReward = calculateMiniGameReward(liveScore, config, progress.earned_today);
  const effectiveBest = Math.max(progress.best_score, liveScore, lastResult?.best_score ?? 0);

  return (
    <div className="rounded-2xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
      {/* Unobtrusive Top HUD Bar (fixed height so mobile canvas never jumps) */}
      <div className="h-[56px] px-3 sm:px-5 border-b border-white/[0.08] flex items-center justify-between gap-2 sm:gap-3 overflow-hidden">
        <div className="grid grid-cols-3 flex-1 min-w-0 gap-2 sm:flex sm:flex-none sm:items-center sm:gap-5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Счёт</span>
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
          {cosmetics?.dino_skin === 'nyan_cat' && (
            <div className="hidden md:inline-flex items-center gap-1.5 shrink-0">
              <span
                aria-hidden="true"
                className="w-3.5 h-2 rounded-xs shrink-0"
                style={{
                  background:
                    'linear-gradient(180deg, #FF3B30 0%, #FF9500 20%, #FFCC00 40%, #34C759 60%, #007AFF 80%, #AF52DE 100%)',
                }}
              />
              <span className="text-[#9A968E]">Скин:</span>
              <span className="font-medium text-[#F9A8D4]">Нянкэт</span>
            </div>
          )}
        </div>
      </div>

      {/* Canvas Stage */}
      <div className="relative bg-[#14141A] select-none touch-manipulation">
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            if (phase === 'PLAYING') {
              e.preventDefault();
              triggerJump();
            }
          }}
          onPointerUp={() => {
            if (phase === 'PLAYING') {
              releaseJump();
            }
          }}
          className="block w-full h-auto aspect-[20/7] min-h-[210px] sm:min-h-[260px] cursor-pointer"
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
                  ? `Набирайте очки и получайте +${config.coins_per_step} Е за каждые ${config.score_per_coin} очков (от ${config.min_score_for_reward} очков).`
                  : 'Режим тренировки (награда сейчас равна 0 Е).'}
              </p>
            </div>
            <button
              type="button"
              onClick={startNewRun}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Начать забег</span>
            </button>
            <p className="text-[11px] text-[#9A968E]">{config.controls_hint}</p>
          </div>
        )}

        {/* Game Over Overlay */}
        {config.enabled && phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/78 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-3.5">
            <div className="space-y-1">
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                Забег окончен
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm font-mono tabular-nums">
                <span className="text-[#C8C4BC]">
                  Счёт: <strong className="text-[#F5F3EE]">{liveScore}</strong>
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
                        : 'За этот забег е-баллы не начислены.'}
                  </p>
                )}
                {lastResult.capped_by_run_limit && lastResult.coins_awarded > 0 && (
                  <p className="text-[11px] text-[#9A968E]">
                    Достигнут лимит за один забег ({config.max_coins_per_run} Е).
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

        {/* Dedicated large mobile-friendly touch buttons (>= 48px) */}
        <div className="grid grid-cols-2 gap-3 sm:hidden">
          <button
            type="button"
            disabled={!config.enabled}
            onPointerDown={(e) => {
              e.preventDefault();
              setDucking(true);
            }}
            onPointerUp={() => setDucking(false)}
            onPointerCancel={() => setDucking(false)}
            onPointerLeave={() => setDucking(false)}
            className="h-12 rounded-xl border border-white/12 bg-[#16161D] active:bg-[#D4A853]/20 active:border-[#D4A853]/60 text-sm font-semibold text-[#F5F3EE] inline-flex items-center justify-center gap-2 touch-manipulation select-none"
          >
            <ArrowDown className="w-4 h-4 text-[#D4A853]" />
            <span>Присесть</span>
          </button>
          <button
            type="button"
            disabled={!config.enabled}
            onPointerDown={(e) => {
              e.preventDefault();
              triggerJump();
            }}
            onPointerUp={() => releaseJump()}
            onPointerCancel={() => releaseJump()}
            className="h-12 rounded-xl bg-[#D4A853] active:bg-[#E5BC6B] text-sm font-semibold text-[#0B0B0E] inline-flex items-center justify-center gap-2 touch-manipulation select-none"
          >
            <ArrowUp className="w-4 h-4" />
            <span>Прыжок</span>
          </button>
        </div>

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
