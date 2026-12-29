import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Coins,
  Flag,
  Flame,
  Heart,
  Play,
  RotateCcw,
  Shield,
  Trophy,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  type MiniGameRunResultDTO,
} from '../../../types';
import type { MiniGameComponentProps } from '../registry';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';
type BrickKind = 'fern' | 'amber' | 'egg' | 'bone' | 'basalt';
type PowerUpKind = 'wide' | 'multiball' | 'fireball' | 'slow' | 'life';

const CANVAS_W = 800;
const CANVAS_H = 520;
const WALL_THICK = 14;
const PLAY_LEFT = WALL_THICK;
const PLAY_RIGHT = CANVAS_W - WALL_THICK;
const PLAY_TOP = WALL_THICK;

const PADDLE_Y = CANVAS_H - 42;
const PADDLE_H = 18;
const BASE_PADDLE_W = 120;
const WIDE_PADDLE_W = 172;
const PADDLE_KEY_SPEED = 560;

const BALL_R = 8.5;
const BASE_BALL_SPEED = 365;
const MAX_BALL_SPEED = 530;

const COLS = 11;
const BRICK_GAP = 6;
const BRICK_AREA_X = PLAY_LEFT + 18;
const BRICK_AREA_W = PLAY_RIGHT - PLAY_LEFT - 36;
const BRICK_W = (BRICK_AREA_W - BRICK_GAP * (COLS - 1)) / COLS;
const BRICK_H = 24;
const BRICK_TOP_Y = 58;

const PADDLE_COLOR_MAP: Record<string, { main: string; dark: string; accent: string }> = {
  emerald: { main: '#22C55E', dark: '#15803D', accent: '#F59E0B' },
  gold: { main: '#EAB308', dark: '#A16207', accent: '#F97316' },
  crimson: { main: '#EF4444', dark: '#991B1B', accent: '#FBBF24' },
  cobalt: { main: '#3B82F6', dark: '#1D4ED8', accent: '#38BDF8' },
  violet: { main: '#A855F7', dark: '#6B21A8', accent: '#F472B6' },
  obsidian: { main: '#64748B', dark: '#334155', accent: '#D4A853' },
};

const BRICK_META: Record<
  BrickKind,
  { hp: number; points: number; fill: string; highlight: string; border: string; dropRate: number }
> = {
  fern: {
    hp: 1,
    points: 25,
    fill: '#22C55E',
    highlight: '#86EFAC',
    border: '#14532D',
    dropRate: 0.14,
  },
  amber: {
    hp: 1,
    points: 30,
    fill: '#F59E0B',
    highlight: '#FDE68A',
    border: '#78350F',
    dropRate: 0.16,
  },
  egg: {
    hp: 1,
    points: 35,
    fill: '#38BDF8',
    highlight: '#E0F2FE',
    border: '#0C4A6E',
    dropRate: 0.45,
  },
  bone: {
    hp: 2,
    points: 45,
    fill: '#D6C7AE',
    highlight: '#F8F2E4',
    border: '#5C4D3C',
    dropRate: 0.22,
  },
  basalt: {
    hp: 3,
    points: 65,
    fill: '#64748B',
    highlight: '#CBD5E1',
    border: '#1E293B',
    dropRate: 0.28,
  },
};

const POWERUP_META: Record<
  PowerUpKind,
  { label: string; color: string; glow: string; text: string }
> = {
  wide: { label: 'ХВОСТ+', color: '#22C55E', glow: 'rgba(34,197,94,0.45)', text: '#052E16' },
  multiball: { label: 'ЯЙЦА×3', color: '#38BDF8', glow: 'rgba(56,189,248,0.45)', text: '#082F49' },
  fireball: { label: 'МЕТЕОР', color: '#F97316', glow: 'rgba(249,115,22,0.5)', text: '#431407' },
  slow: { label: 'ЯНТАРЬ', color: '#FBBF24', glow: 'rgba(251,191,36,0.45)', text: '#451A03' },
  life: { label: '+1 ♥', color: '#F43F5E', glow: 'rgba(244,63,94,0.5)', text: '#FFFFFF' },
};

// Legend: '.' empty, 'F' fern(1), 'A' amber(1), 'E' egg(1, high drop), 'B' bone(2), 'V' basalt(3)
const STAGE_TEMPLATES: readonly { name: string; rows: readonly string[] }[] = [
  {
    name: 'След Ти-Рекса',
    rows: [
      '..F..A..F..',
      '.FF.AEA.FF.',
      '.F..AAA..F.',
      '..B.FFF.B..',
      '.BBBFFFBBB.',
      '..BBEAEBB..',
      '...BBBBB...',
      '....AAA....',
    ],
  },
  {
    name: 'Яйца в гнезде',
    rows: [
      '...EEEEE...',
      '..EAAAEAE..',
      '.B.FFFFF.B.',
      '.BB.EAE.BB.',
      '.B.BBBBB.B.',
      '..BVVVVVB..',
      '...BBBBB...',
    ],
  },
  {
    name: 'Силуэт Динозавра',
    rows: [
      '....FFFFFF.',
      '...FFFEFFFF',
      '...FFFFFFFF',
      '...FFFF....',
      '.F.FFFFFFA.',
      'FF.FFFFF...',
      '.FFFFFFB...',
      '..BB..BB...',
    ],
  },
  {
    name: 'Вулкан Мезозоя',
    rows: [
      '....AAA....',
      '...AVVVA...',
      '..VVAAAVV..',
      '.EVVFFFVVE.',
      '.VVFBEBFVV.',
      'BVVFFFFFVVB',
      'BBBBAAABBBB',
    ],
  },
  {
    name: 'Янтарная крепость',
    rows: [
      'VV.AAAAA.VV',
      'V.BBEAEBB.V',
      'B.BFFFFFB.B',
      'E.BFAVAFB.E',
      'B.BFFFFFB.B',
      'V.BBEAEBB.V',
      'VV.AAAAA.VV',
    ],
  },
];

interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: BrickKind;
  hp: number;
  maxHp: number;
  hitFlash: number;
}

interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  stuck: boolean;
  stuckOffset: number;
  trail: { x: number; y: number }[];
}

interface PowerUpDrop {
  id: number;
  x: number;
  y: number;
  vy: number;
  kind: PowerUpKind;
  w: number;
  h: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

class ArkanoidAudio {
  private ctx: AudioContext | null = null;
  muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playPaddle() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.06);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playWall() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playBrick(combo: number, broken: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = broken ? 'triangle' : 'square';
    const baseFreq = broken ? 420 + Math.min(combo, 10) * 48 : 240;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(broken ? baseFreq * 1.25 : 180, now + 0.08);
    gain.gain.setValueAtTime(broken ? 0.1 : 0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playPowerUp() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  playStageClear() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playLoseLife() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.32);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

function buildStageBricks(stageNumber: number): { bricks: Brick[]; name: string } {
  const idx = (stageNumber - 1) % STAGE_TEMPLATES.length;
  const tpl = STAGE_TEMPLATES[idx];
  const bricks: Brick[] = [];
  let nextId = 1;

  tpl.rows.forEach((rowStr, r) => {
    for (let c = 0; c < Math.min(rowStr.length, COLS); c++) {
      const ch = rowStr[c];
      let kind: BrickKind | null = null;
      if (ch === 'F') kind = 'fern';
      else if (ch === 'A') kind = 'amber';
      else if (ch === 'E') kind = 'egg';
      else if (ch === 'B') kind = 'bone';
      else if (ch === 'V') kind = 'basalt';
      if (!kind) continue;

      const meta = BRICK_META[kind];
      bricks.push({
        id: nextId++,
        x: BRICK_AREA_X + c * (BRICK_W + BRICK_GAP),
        y: BRICK_TOP_Y + r * (BRICK_H + BRICK_GAP),
        w: BRICK_W,
        h: BRICK_H,
        kind,
        hp: meta.hp,
        maxHp: meta.hp,
        hitFlash: 0,
      });
    }
  });

  return { bricks, name: tpl.name };
}

function pickRandomPowerUp(lives: number): PowerUpKind {
  const r = Math.random();
  if (lives < 4 && r < 0.1) return 'life';
  if (r < 0.34) return 'wide';
  if (r < 0.6) return 'multiball';
  if (r < 0.82) return 'fireball';
  return 'slow';
}

export function DinoArkanoidGame({
  config,
  progress,
  cosmetics,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<ArkanoidAudio | null>(null);
  const onReportProgressRef = useRef(onReportProgress);
  onReportProgressRef.current = onReportProgress;

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [stage, setStage] = useState(1);
  const [stageName, setStageName] = useState(STAGE_TEMPLATES[0].name);
  const [activeBuffs, setActiveBuffs] = useState<{
    wide: number;
    fireball: number;
    slow: number;
  }>({ wide: 0, fireball: 0, slow: 0 });
  const [muted, setMuted] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<MiniGameRunResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const sessionTokenRef = useRef<string | null>(null);
  const startedAtRef = useRef<number>(0);
  const gameOverAtRef = useRef<number>(0);
  const startingRef = useRef<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const submittedRef = useRef<boolean>(false);
  const phaseRef = useRef<GamePhase>('TITLE_MENU');
  const keysRef = useRef({ left: false, right: false });

  const paddlePalette =
    PADDLE_COLOR_MAP[cosmetics?.subway_dino_color ?? 'emerald'] ?? PADDLE_COLOR_MAP.emerald;
  const paddlePaletteRef = useRef(paddlePalette);
  paddlePaletteRef.current = paddlePalette;

  const simRef = useRef({
    paddleX: CANVAS_W / 2,
    paddleW: BASE_PADDLE_W,
    balls: [] as Ball[],
    bricks: buildStageBricks(1).bricks,
    powerups: [] as PowerUpDrop[],
    particles: [] as Particle[],
    popups: [] as FloatingPopup[],
    nextBallId: 1,
    nextDropId: 1,
    score: 0,
    lives: 3,
    stage: 1,
    stageName: STAGE_TEMPLATES[0].name,
    stageBannerTimer: 0,
    combo: 0,
    wideTimer: 0,
    fireballTimer: 0,
    slowTimer: 0,
    shakeTimer: 0,
    elapsed: 0,
    buffSyncTimer: 0,
  });

  useEffect(() => {
    audioRef.current = new ArkanoidAudio();
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  const spawnStuckBall = useCallback(() => {
    const s = simRef.current;
    s.balls = [
      {
        id: s.nextBallId++,
        x: s.paddleX,
        y: PADDLE_Y - BALL_R - 2,
        vx: 0,
        vy: 0,
        stuck: true,
        stuckOffset: 0,
        trail: [],
      },
    ];
  }, []);

  const currentTargetSpeed = useCallback((stageNum: number, slowTimer: number) => {
    const base = Math.min(MAX_BALL_SPEED, BASE_BALL_SPEED + (stageNum - 1) * 26);
    return slowTimer > 0 ? base * 0.74 : base;
  }, []);

  const launchStuckBalls = useCallback(() => {
    if (phaseRef.current !== 'PLAYING') return;
    const s = simRef.current;
    let launched = false;
    const speed = currentTargetSpeed(s.stage, s.slowTimer);
    for (const ball of s.balls) {
      if (!ball.stuck) continue;
      ball.stuck = false;
      const angleOffset = (Math.random() - 0.5) * 0.55;
      const launchAngle = -Math.PI / 2 + angleOffset;
      ball.vx = Math.cos(launchAngle) * speed;
      ball.vy = Math.sin(launchAngle) * speed;
      launched = true;
    }
    if (launched) {
      audioRef.current?.playPaddle();
    }
  }, [currentTargetSpeed]);

  const finishRun = useCallback(
    async (finalScore: number, isManualEarly = false) => {
      if (submittedRef.current || submittingRef.current) return;
      submittedRef.current = true;
      gameOverAtRef.current = performance.now();
      keysRef.current = { left: false, right: false };
      phaseRef.current = 'GAME_OVER';
      setPhase('GAME_OVER');

      const token = sessionTokenRef.current;
      sessionTokenRef.current = null;
      if (!token) return;

      const rawDurationMs = Math.max(0, Math.round(performance.now() - startedAtRef.current));
      if (isManualEarly && rawDurationMs < 2000) {
        setLastResult(null);
        setSubmitError(null);
        onCancelSession?.();
        return;
      }

      const durationMs = Math.max(400, rawDurationMs);
      submittingRef.current = true;
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        const result = await onSubmitRun({
          session_token: token,
          score: finalScore,
          duration_ms: durationMs,
        });
        setLastResult(result);
      } catch {
        setSubmitError('Не удалось сохранить результат. Попробуйте ещё раз.');
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [onCancelSession, onSubmitRun]
  );

  const resetGame = useCallback(() => {
    const s = simRef.current;
    const first = buildStageBricks(1);
    s.paddleX = CANVAS_W / 2;
    s.paddleW = BASE_PADDLE_W;
    s.bricks = first.bricks;
    s.powerups = [];
    s.particles = [];
    s.popups = [];
    s.score = 0;
    s.lives = 3;
    s.stage = 1;
    s.stageName = first.name;
    s.stageBannerTimer = 2.0;
    s.combo = 0;
    s.wideTimer = 0;
    s.fireballTimer = 0;
    s.slowTimer = 0;
    s.shakeTimer = 0;
    spawnStuckBall();

    setScore(0);
    setLives(3);
    setStage(1);
    setStageName(first.name);
    setActiveBuffs({ wide: 0, fireball: 0, slow: 0 });
    setLastResult(null);
    setSubmitError(null);
  }, [spawnStuckBall]);

  const startNewRun = useCallback(async () => {
    if (startingRef.current || submittingRef.current || !config.enabled) return;
    startingRef.current = true;
    setIsStarting(true);
    setSubmitError(null);
    keysRef.current = { left: false, right: false };
    resetGame();
    try {
      const token = await onStartSession();
      sessionTokenRef.current = token;
      submittedRef.current = false;
      startedAtRef.current = performance.now();
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');
    } catch {
      // Toast handled by parent
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  }, [config.enabled, onStartSession, resetGame]);

  const handleEarlyFinish = useCallback(() => {
    if (phaseRef.current !== 'PLAYING') return;
    void finishRun(simRef.current.score, true);
  }, [finishRun]);

  // Keyboard controls & focus-loss key reset
  useEffect(() => {
    const clearKeys = () => {
      keysRef.current.left = false;
      keysRef.current.right = false;
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearKeys();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        if (phaseRef.current === 'PLAYING') e.preventDefault();
        keysRef.current.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        if (phaseRef.current === 'PLAYING') e.preventDefault();
        keysRef.current.right = true;
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (phaseRef.current === 'PLAYING') {
          e.preventDefault();
          launchStuckBalls();
        } else if (!e.repeat && !startingRef.current && !submittingRef.current) {
          if (
            phaseRef.current === 'TITLE_MENU' ||
            (phaseRef.current === 'GAME_OVER' && performance.now() - gameOverAtRef.current > 500)
          ) {
            e.preventDefault();
            void startNewRun();
          }
        }
      } else if (
        !e.repeat &&
        e.code === 'KeyR' &&
        phaseRef.current === 'GAME_OVER' &&
        !startingRef.current &&
        !submittingRef.current &&
        performance.now() - gameOverAtRef.current > 500
      ) {
        e.preventDefault();
        void startNewRun();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [launchStuckBalls, startNewRun]);

  const movePaddleToClientX = useCallback((clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas || phaseRef.current !== 'PLAYING') return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const normX = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const s = simRef.current;
    const half = s.paddleW / 2;
    s.paddleX = clamp(normX, PLAY_LEFT + half, PLAY_RIGHT - half);
  }, []);

  // Main Canvas Animation & Physics Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const syncCanvasDpr = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(CANVAS_W * dpr);
      const targetH = Math.round(CANVAS_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnBrickParticles = (b: Brick, color: string, count: number) => {
      const s = simRef.current;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 170;
        s.particles.push({
          x: b.x + b.w * (0.2 + Math.random() * 0.6),
          y: b.y + b.h * (0.2 + Math.random() * 0.6),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 30,
          size: 2.5 + Math.random() * 3.5,
          life: 0.35 + Math.random() * 0.28,
          maxLife: 0.63,
          color,
        });
      }
    };

    const applyPowerUp = (drop: PowerUpDrop) => {
      const s = simRef.current;
      audioRef.current?.playPowerUp();
      s.score += 35;
      setScore(s.score);
      onReportProgressRef.current?.(s.score);
      s.popups.push({
        x: drop.x,
        y: PADDLE_Y - 18,
        text: `${POWERUP_META[drop.kind].label} +35`,
        color: POWERUP_META[drop.kind].color,
        life: 0.95,
        maxLife: 0.95,
      });

      if (drop.kind === 'wide') {
        s.wideTimer = 12;
      } else if (drop.kind === 'fireball') {
        s.fireballTimer = 8;
      } else if (drop.kind === 'slow') {
        s.slowTimer = 10;
      } else if (drop.kind === 'life') {
        s.lives = Math.min(5, s.lives + 1);
        setLives(s.lives);
      } else if (drop.kind === 'multiball') {
        const source = s.balls.find((b) => !b.stuck) ?? s.balls[0];
        if (source) {
          const speed = currentTargetSpeed(s.stage, s.slowTimer);
          if (source.stuck) {
            source.stuck = false;
            source.vx = 0;
            source.vy = -speed;
          }
          const baseAngle = Math.atan2(source.vy, source.vx);
          const offsets = [-0.38, 0.38];
          for (const off of offsets) {
            if (s.balls.length >= 6) break;
            const ang = baseAngle + off;
            let vx = Math.cos(ang) * speed;
            let vy = Math.sin(ang) * speed;
            if (Math.abs(vy) < speed * 0.32) {
              vy = (vy <= 0 ? -1 : 1) * speed * 0.45;
              vx = Math.sign(vx || 1) * Math.sqrt(Math.max(1, speed * speed - vy * vy));
            }
            s.balls.push({
              id: s.nextBallId++,
              x: source.x,
              y: source.y,
              vx,
              vy,
              stuck: false,
              stuckOffset: 0,
              trail: [],
            });
          }
        }
      }
    };

    const advanceStage = () => {
      const s = simRef.current;
      const bonus = 250 + s.stage * 50;
      s.score += bonus;
      setScore(s.score);
      onReportProgressRef.current?.(s.score);
      s.stage += 1;
      const built = buildStageBricks(s.stage);
      s.bricks = built.bricks;
      s.stageName = built.name;
      s.powerups = [];
      s.combo = 0;
      s.stageBannerTimer = 2.3;
      setStage(s.stage);
      setStageName(built.name);
      audioRef.current?.playStageClear();
      s.popups.push({
        x: CANVAS_W / 2,
        y: CANVAS_H / 2 - 20,
        text: `Уровень пройден! +${bonus}`,
        color: '#FDE68A',
        life: 1.4,
        maxLife: 1.4,
      });
      spawnStuckBall();
    };

    const drawDinoPaddle = (
      c: CanvasRenderingContext2D,
      cx: number,
      y: number,
      w: number,
      isWide: boolean,
      time: number
    ) => {
      const pal = paddlePaletteRef.current;
      const x = cx - w / 2;

      // Cast drop shadow & pulsing prehistoric energy aura underneath paddle
      const underGlow = c.createRadialGradient(cx, y + PADDLE_H + 4, 6, cx, y + PADDLE_H + 4, w * 0.62);
      underGlow.addColorStop(
        0,
        isWide ? 'rgba(74, 222, 128, 0.45)' : 'rgba(245, 158, 11, 0.34)'
      );
      underGlow.addColorStop(0.55, isWide ? 'rgba(22, 163, 74, 0.14)' : 'rgba(234, 88, 12, 0.1)');
      underGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      c.fillStyle = underGlow;
      c.fillRect(x - 18, y + 2, w + 36, 32);

      // 3D Faceted Stegosaurus Dorsal Plates along top ridge
      const plateCount = Math.max(5, Math.floor(w / 22));
      for (let i = 0; i < plateCount; i++) {
        const px = x + 22 + ((w - 44) * i) / Math.max(1, plateCount - 1);
        const h = i === Math.floor(plateCount / 2) ? 7.5 : 5.8;
        // Lit left bevel
        c.fillStyle = '#FEF08A';
        c.beginPath();
        c.moveTo(px - 5.5, y + 1);
        c.lineTo(px, y - h);
        c.lineTo(px, y + 1);
        c.closePath();
        c.fill();
        // Shaded right bevel
        c.fillStyle = pal.accent;
        c.beginPath();
        c.moveTo(px, y + 1);
        c.lineTo(px, y - h);
        c.lineTo(px + 5.5, y + 1);
        c.closePath();
        c.fill();
        c.strokeStyle = 'rgba(20, 14, 8, 0.65)';
        c.lineWidth = 0.9;
        c.beginPath();
        c.moveTo(px - 5.5, y + 1);
        c.lineTo(px, y - h);
        c.lineTo(px + 5.5, y + 1);
        c.stroke();
      }

      // Main 3D Cylindrical Armored Dino-Scale Paddle Body
      const bodyGrad = c.createLinearGradient(x, y, x, y + PADDLE_H);
      bodyGrad.addColorStop(0, '#DCFCE7');
      bodyGrad.addColorStop(0.18, pal.main);
      bodyGrad.addColorStop(0.68, pal.dark);
      bodyGrad.addColorStop(1, '#0A0F14');
      c.fillStyle = bodyGrad;
      c.beginPath();
      c.roundRect(x, y, w, PADDLE_H, 9);
      c.fill();

      // Overlapping armored scale ridges across midsection
      c.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      c.lineWidth = 1;
      for (let sx = x + 24; sx <= x + w - 24; sx += 14) {
        c.beginPath();
        c.arc(sx, y + PADDLE_H * 0.52, 4.5, 0.25, Math.PI - 0.25);
        c.stroke();
      }

      // Sculpted 3D Ivory-Bone Ankylosaur Bumper End-Caps (cylindrical shading + bronze rings)
      const boneCapGrad = c.createLinearGradient(x, y, x, y + PADDLE_H);
      boneCapGrad.addColorStop(0, '#FFFDF7');
      boneCapGrad.addColorStop(0.32, '#EFE2C6');
      boneCapGrad.addColorStop(0.76, '#B8A485');
      boneCapGrad.addColorStop(1, '#5C4D3A');
      c.fillStyle = boneCapGrad;
      c.beginPath();
      c.roundRect(x, y, 19, PADDLE_H, [9, 3, 3, 9]);
      c.roundRect(x + w - 19, y, 19, PADDLE_H, [3, 9, 9, 3]);
      c.fill();

      // Bronze collar bands securing the bone caps
      const bandGrad = c.createLinearGradient(x, y, x, y + PADDLE_H);
      bandGrad.addColorStop(0, '#FDE68A');
      bandGrad.addColorStop(0.5, '#B45309');
      bandGrad.addColorStop(1, '#451A03');
      c.fillStyle = bandGrad;
      c.fillRect(x + 17, y + 0.5, 4.5, PADDLE_H - 1);
      c.fillRect(x + w - 21.5, y + 0.5, 4.5, PADDLE_H - 1);

      // Glossy top specular light bar across cylindrical surface
      c.fillStyle = 'rgba(255, 255, 255, 0.34)';
      c.beginPath();
      c.roundRect(x + 23, y + 2, w - 46, 3.6, 2);
      c.fill();

      // Center Sculpted 3D Amber Dino-Core Medallion
      const pulse = 0.85 + Math.sin(time * 5) * 0.15;
      c.fillStyle = '#1C1917';
      c.beginPath();
      c.ellipse(cx, y + PADDLE_H / 2, 11, 7.5, 0, 0, Math.PI * 2);
      c.fill();

      const coreGrad = c.createRadialGradient(cx - 2, y + PADDLE_H / 2 - 2, 0.8, cx, y + PADDLE_H / 2, 7.5);
      coreGrad.addColorStop(0, '#FFFFFF');
      coreGrad.addColorStop(0.35, isWide ? '#86EFAC' : '#FDE047');
      coreGrad.addColorStop(0.8, isWide ? '#16A34A' : '#EA580C');
      coreGrad.addColorStop(1, '#7C2D12');
      c.globalAlpha = pulse;
      c.fillStyle = coreGrad;
      c.beginPath();
      c.ellipse(cx, y + PADDLE_H / 2, 8.2, 5.4, 0, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;

      // Vertical reptile slit pupil inside medallion
      c.fillStyle = '#1C1917';
      c.beginPath();
      c.ellipse(cx, y + PADDLE_H / 2, 1.4, 4.2, 0, 0, Math.PI * 2);
      c.fill();
      // Catchlight dot
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(cx - 2.2, y + PADDLE_H / 2 - 1.5, 1.3, 0, Math.PI * 2);
      c.fill();

      // Crisp metallic outline
      c.strokeStyle = isWide ? '#86EFAC' : 'rgba(255, 240, 210, 0.38)';
      c.lineWidth = 1.4;
      c.beginPath();
      c.roundRect(x, y, w, PADDLE_H, 9);
      c.stroke();
    };

    const drawBrick = (c: CanvasRenderingContext2D, b: Brick, time: number) => {
      const meta = BRICK_META[b.kind];
      c.save();

      // Soft cast drop shadow onto cavern wall for tangible 3D depth
      c.fillStyle = 'rgba(0, 0, 0, 0.45)';
      c.beginPath();
      c.roundRect(b.x + 2, b.y + 4, b.w, b.h, 5);
      c.fill();

      // Base 3D beveled block body
      const grad = c.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
      if (b.kind === 'egg') {
        grad.addColorStop(0, b.hitFlash > 0 ? '#FFFFFF' : '#475569');
        grad.addColorStop(0.5, b.hitFlash > 0 ? '#E0F2FE' : '#1E293B');
        grad.addColorStop(1, '#0F172A');
      } else {
        grad.addColorStop(0, b.hitFlash > 0 ? '#FFFFFF' : meta.highlight);
        grad.addColorStop(0.24, b.hitFlash > 0 ? '#FEF3C7' : meta.fill);
        grad.addColorStop(0.84, meta.border);
        grad.addColorStop(1, '#0B0B0E');
      }
      c.fillStyle = grad;
      c.beginPath();
      c.roundRect(b.x, b.y, b.w, b.h, 5);
      c.fill();

      // 3D Chamfered Top & Left Sunlit Bevels + Bottom & Right Deep Bevels
      c.fillStyle = 'rgba(255, 255, 255, 0.28)';
      c.beginPath();
      c.moveTo(b.x + 3, b.y + 1);
      c.lineTo(b.x + b.w - 3, b.y + 1);
      c.lineTo(b.x + b.w - 6, b.y + 4.5);
      c.lineTo(b.x + 6, b.y + 4.5);
      c.closePath();
      c.fill();

      c.fillStyle = 'rgba(255, 255, 255, 0.14)';
      c.beginPath();
      c.moveTo(b.x + 1, b.y + 3);
      c.lineTo(b.x + 4.5, b.y + 5.5);
      c.lineTo(b.x + 4.5, b.y + b.h - 5.5);
      c.lineTo(b.x + 1, b.y + b.h - 3);
      c.closePath();
      c.fill();

      c.fillStyle = 'rgba(0, 0, 0, 0.34)';
      c.beginPath();
      c.moveTo(b.x + 6, b.y + b.h - 4.5);
      c.lineTo(b.x + b.w - 6, b.y + b.h - 4.5);
      c.lineTo(b.x + b.w - 3, b.y + b.h - 1);
      c.lineTo(b.x + 3, b.y + b.h - 1);
      c.closePath();
      c.fill();

      // Material-specific rich prehistoric 3D models
      if (b.kind === 'egg') {
        // Recessed stone cradle holding a glossy 3D spotted turquoise-ivory Dino Egg!
        const ex = b.x + b.w / 2;
        const ey = b.y + b.h / 2;
        const eggGlow = c.createRadialGradient(ex, ey, 2, ex, ey, b.w * 0.44);
        eggGlow.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
        eggGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        c.fillStyle = eggGlow;
        c.fillRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4);

        const eggGrad = c.createRadialGradient(ex - 5, ey - 3.5, 1.5, ex, ey, 16);
        eggGrad.addColorStop(0, '#FFFFFF');
        eggGrad.addColorStop(0.35, '#BAE6FD');
        eggGrad.addColorStop(0.78, '#0284C7');
        eggGrad.addColorStop(1, '#0C4A6E');
        c.fillStyle = eggGrad;
        c.beginPath();
        c.ellipse(ex, ey, 15, 8.2, 0, 0, Math.PI * 2);
        c.fill();

        // Dino egg speckles
        c.fillStyle = 'rgba(12, 74, 110, 0.52)';
        c.beginPath();
        c.ellipse(ex - 6, ey + 1.5, 2.8, 2, -0.3, 0, Math.PI * 2);
        c.ellipse(ex + 5.5, ey - 1, 3.2, 2.1, 0.35, 0, Math.PI * 2);
        c.ellipse(ex + 1, ey + 3.4, 2.1, 1.4, 0, 0, Math.PI * 2);
        c.fill();

        // Glossy shell highlight
        c.fillStyle = 'rgba(255, 255, 255, 0.85)';
        c.beginPath();
        c.ellipse(ex - 5.5, ey - 3, 4.2, 1.8, -0.25, 0, Math.PI * 2);
        c.fill();
      } else if (b.kind === 'amber') {
        // Translucent volumetric amber resin with glowing inner heart & suspended fossil
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        const core = c.createRadialGradient(cx, cy, 1, cx, cy, b.w * 0.45);
        core.addColorStop(0, 'rgba(254, 249, 195, 0.72)');
        core.addColorStop(0.65, 'rgba(245, 158, 11, 0.2)');
        core.addColorStop(1, 'rgba(120, 53, 15, 0)');
        c.fillStyle = core;
        c.fillRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);

        // Suspended prehistoric fossil leaf speck
        c.fillStyle = 'rgba(92, 34, 8, 0.58)';
        c.beginPath();
        c.ellipse(cx + 2, cy + 1, 5, 2.6, -0.35, 0, Math.PI * 2);
        c.fill();

        // Diagonal crystal glass sheen
        c.fillStyle = 'rgba(255, 255, 255, 0.38)';
        c.beginPath();
        c.moveTo(b.x + 10, b.y + 3);
        c.lineTo(b.x + 24, b.y + 3);
        c.lineTo(b.x + 14, b.y + b.h - 4);
        c.lineTo(b.x + 5, b.y + b.h - 4);
        c.closePath();
        c.fill();
      } else if (b.kind === 'bone') {
        // Carved 3D fossilized bone with sculpted knuckle caps & marrow groove
        c.fillStyle = 'rgba(255, 253, 245, 0.52)';
        c.beginPath();
        c.roundRect(b.x + 4, b.y + 4, 8, b.h - 8, 3);
        c.roundRect(b.x + b.w - 12, b.y + 4, 8, b.h - 8, 3);
        c.fill();
        c.fillStyle = 'rgba(92, 77, 60, 0.28)';
        c.beginPath();
        c.roundRect(b.x + 15, b.y + 8, b.w - 30, b.h - 16, 3);
        c.fill();
      } else if (b.kind === 'fern') {
        // Embossed prehistoric jungle fern frond on jade stone
        const midY = b.y + b.h / 2;
        c.strokeStyle = 'rgba(20, 83, 45, 0.55)';
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(b.x + 10, midY);
        c.lineTo(b.x + b.w - 10, midY);
        for (let fx = b.x + 16; fx <= b.x + b.w - 16; fx += 9) {
          c.moveTo(fx, midY);
          c.lineTo(fx - 3.5, midY - 4.5);
          c.moveTo(fx, midY);
          c.lineTo(fx - 3.5, midY + 4.5);
        }
        c.stroke();
      } else if (b.kind === 'basalt') {
        // Heavy chiseled volcanic obsidian bevel plate with corner bolts
        c.strokeStyle = 'rgba(226, 232, 240, 0.22)';
        c.lineWidth = 1;
        c.strokeRect(b.x + 5.5, b.y + 5, b.w - 11, b.h - 10);
      }

      // Detailed damage cracks (pulsing molten magma inside volcanic basalt!)
      if (b.hp < b.maxHp) {
        const magmaPulse = 0.72 + Math.sin(time * 8 + b.id) * 0.28;
        c.save();
        if (b.kind === 'basalt') {
          c.shadowColor = '#F97316';
          c.shadowBlur = 7;
          c.strokeStyle = `rgba(251, 146, 60, ${magmaPulse.toFixed(3)})`;
          c.lineWidth = 2.4;
        } else {
          c.strokeStyle = '#261C14';
          c.lineWidth = 1.8;
        }
        c.beginPath();
        c.moveTo(b.x + b.w * 0.3, b.y + 2);
        c.lineTo(b.x + b.w * 0.43, b.y + b.h * 0.48);
        c.lineTo(b.x + b.w * 0.35, b.y + b.h - 2);
        c.moveTo(b.x + b.w * 0.43, b.y + b.h * 0.48);
        c.lineTo(b.x + b.w * 0.54, b.y + b.h * 0.64);
        if (b.maxHp - b.hp >= 2) {
          c.moveTo(b.x + b.w * 0.7, b.y + 2);
          c.lineTo(b.x + b.w * 0.59, b.y + b.h * 0.54);
          c.lineTo(b.x + b.w * 0.73, b.y + b.h - 2);
        }
        c.stroke();
        if (b.kind === 'basalt') {
          c.strokeStyle = '#FEF08A';
          c.lineWidth = 0.9;
          c.stroke();
        }
        c.restore();
      }

      c.strokeStyle = 'rgba(11, 11, 14, 0.72)';
      c.lineWidth = 1.3;
      c.beginPath();
      c.roundRect(b.x, b.y, b.w, b.h, 5);
      c.stroke();
      c.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.035, (now - lastTs) / 1000);
      lastTs = now;
      syncCanvasDpr();

      const s = simRef.current;
      s.elapsed += dt;

      if (s.shakeTimer > 0) s.shakeTimer = Math.max(0, s.shakeTimer - dt);
      if (s.stageBannerTimer > 0) s.stageBannerTimer = Math.max(0, s.stageBannerTimer - dt);

      if (phaseRef.current === 'PLAYING') {
        // Buff timers
        if (s.wideTimer > 0) s.wideTimer = Math.max(0, s.wideTimer - dt);
        if (s.fireballTimer > 0) s.fireballTimer = Math.max(0, s.fireballTimer - dt);
        if (s.slowTimer > 0) s.slowTimer = Math.max(0, s.slowTimer - dt);

        const targetW = s.wideTimer > 0 ? WIDE_PADDLE_W : BASE_PADDLE_W;
        s.paddleW += (targetW - s.paddleW) * Math.min(1, dt * 10);

        // Keyboard paddle movement
        let dir = 0;
        if (keysRef.current.left) dir -= 1;
        if (keysRef.current.right) dir += 1;
        if (dir !== 0) {
          s.paddleX += dir * PADDLE_KEY_SPEED * dt;
        }
        const halfP = s.paddleW / 2;
        s.paddleX = clamp(s.paddleX, PLAY_LEFT + halfP, PLAY_RIGHT - halfP);

        // Sync buff HUD ~5x/sec so React doesn't re-render every frame
        s.buffSyncTimer += dt;
        if (s.buffSyncTimer >= 0.2) {
          s.buffSyncTimer = 0;
          setActiveBuffs({
            wide: Math.ceil(s.wideTimer),
            fireball: Math.ceil(s.fireballTimer),
            slow: Math.ceil(s.slowTimer),
          });
        }

        // Brick hit flash decay
        for (const b of s.bricks) {
          if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 6);
        }

        // Powerup drops update
        for (let i = s.powerups.length - 1; i >= 0; i--) {
          const drop = s.powerups[i];
          drop.y += drop.vy * dt;

          // Catch check with paddle
          if (
            drop.y + drop.h / 2 >= PADDLE_Y &&
            drop.y - drop.h / 2 <= PADDLE_Y + PADDLE_H &&
            drop.x + drop.w / 2 >= s.paddleX - halfP &&
            drop.x - drop.w / 2 <= s.paddleX + halfP
          ) {
            applyPowerUp(drop);
            s.powerups.splice(i, 1);
            continue;
          }

          if (drop.y - drop.h > CANVAS_H) {
            s.powerups.splice(i, 1);
          }
        }

        // Balls physics (sub-stepped to prevent tunneling)
        const targetSpd = currentTargetSpeed(s.stage, s.slowTimer);
        const isFireball = s.fireballTimer > 0;

        for (let bi = s.balls.length - 1; bi >= 0; bi--) {
          const ball = s.balls[bi];
          if (ball.stuck) {
            ball.x = clamp(
              s.paddleX + ball.stuckOffset,
              PLAY_LEFT + BALL_R,
              PLAY_RIGHT - BALL_R
            );
            ball.y = PADDLE_Y - BALL_R - 2;
            ball.trail = [];
            continue;
          }

          // Smoothly normalize ball speed toward target speed
          const curSpd = Math.hypot(ball.vx, ball.vy) || targetSpd;
          const nextSpd = curSpd + (targetSpd - curSpd) * Math.min(1, dt * 4);
          ball.vx = (ball.vx / curSpd) * nextSpd;
          ball.vy = (ball.vy / curSpd) * nextSpd;

          // Sub-step movement
          const stepDist = nextSpd * dt;
          const steps = Math.max(1, Math.ceil(stepDist / 5));
          const subDt = dt / steps;

          for (let st = 0; st < steps; st++) {
            ball.x += ball.vx * subDt;
            ball.y += ball.vy * subDt;

            // Left / Right walls
            if (ball.x - BALL_R < PLAY_LEFT) {
              ball.x = PLAY_LEFT + BALL_R;
              ball.vx = Math.abs(ball.vx);
              audioRef.current?.playWall();
            } else if (ball.x + BALL_R > PLAY_RIGHT) {
              ball.x = PLAY_RIGHT - BALL_R;
              ball.vx = -Math.abs(ball.vx);
              audioRef.current?.playWall();
            }

            // Top wall
            if (ball.y - BALL_R < PLAY_TOP) {
              ball.y = PLAY_TOP + BALL_R;
              ball.vy = Math.abs(ball.vy);
              audioRef.current?.playWall();
            }

            // Paddle collision
            if (
              ball.vy > 0 &&
              ball.y + BALL_R >= PADDLE_Y &&
              ball.y - BALL_R <= PADDLE_Y + PADDLE_H &&
              ball.x + BALL_R >= s.paddleX - halfP &&
              ball.x - BALL_R <= s.paddleX + halfP
            ) {
              const hitNorm = clamp((ball.x - s.paddleX) / halfP, -1, 1);
              // Controlled bounce angle: -152° to -28° (never flat horizontal)
              const bounceAngle = -Math.PI / 2 + hitNorm * 1.06;
              ball.vx = Math.cos(bounceAngle) * nextSpd;
              ball.vy = Math.sin(bounceAngle) * nextSpd;
              ball.y = PADDLE_Y - BALL_R - 0.5;
              s.combo = 0;
              audioRef.current?.playPaddle();

              for (let k = 0; k < 5; k++) {
                s.particles.push({
                  x: ball.x,
                  y: PADDLE_Y,
                  vx: (Math.random() - 0.5) * 110,
                  vy: -40 - Math.random() * 80,
                  size: 2.2 + Math.random() * 2,
                  life: 0.25,
                  maxLife: 0.25,
                  color: '#FDE68A',
                });
              }
            }

            // Brick collisions
            for (let k = s.bricks.length - 1; k >= 0; k--) {
              const b = s.bricks[k];
              const closestX = clamp(ball.x, b.x, b.x + b.w);
              const closestY = clamp(ball.y, b.y, b.y + b.h);
              const dx = ball.x - closestX;
              const dy = ball.y - closestY;
              if (dx * dx + dy * dy <= BALL_R * BALL_R) {
                if (!isFireball) {
                  // Resolve along shallowest overlap axis
                  const overlapLeft = ball.x + BALL_R - b.x;
                  const overlapRight = b.x + b.w - (ball.x - BALL_R);
                  const overlapTop = ball.y + BALL_R - b.y;
                  const overlapBottom = b.y + b.h - (ball.y - BALL_R);
                  const minX = Math.min(overlapLeft, overlapRight);
                  const minY = Math.min(overlapTop, overlapBottom);
                  if (minX < minY) {
                    ball.vx = -ball.vx;
                    ball.x += overlapLeft < overlapRight ? -minX : minX;
                  } else {
                    ball.vy = -ball.vy;
                    ball.y += overlapTop < overlapBottom ? -minY : minY;
                  }
                  // Prevent near-horizontal infinite trap
                  if (Math.abs(ball.vy) < nextSpd * 0.22) {
                    const signY = ball.vy >= 0 ? 1 : -1;
                    ball.vy = signY * nextSpd * 0.28;
                    ball.vx =
                      Math.sign(ball.vx || 1) *
                      Math.sqrt(Math.max(1, nextSpd * nextSpd - ball.vy * ball.vy));
                  }
                }

                // Apply damage
                b.hp -= isFireball ? 3 : 1;
                b.hitFlash = 1;
                const meta = BRICK_META[b.kind];

                if (b.hp <= 0) {
                  s.combo += 1;
                  const mult = 1 + Math.min(s.combo - 1, 8) * 0.15;
                  const gained = Math.round(meta.points * mult);
                  s.score += gained;
                  setScore(s.score);
                  onReportProgressRef.current?.(s.score);
                  audioRef.current?.playBrick(s.combo, true);
                  spawnBrickParticles(b, isFireball ? '#F97316' : meta.fill, 10);

                  if (s.combo >= 3 || gained >= 55) {
                    s.popups.push({
                      x: b.x + b.w / 2,
                      y: b.y + b.h / 2,
                      text: s.combo >= 3 ? `+${gained} ×${s.combo}` : `+${gained}`,
                      color: isFireball ? '#FDBA74' : '#FEF08A',
                      life: 0.72,
                      maxLife: 0.72,
                    });
                  }

                  if (Math.random() < meta.dropRate && s.powerups.length < 4) {
                    const kind = pickRandomPowerUp(s.lives);
                    s.powerups.push({
                      id: s.nextDropId++,
                      x: b.x + b.w / 2,
                      y: b.y + b.h / 2,
                      vy: 145,
                      kind,
                      w: 64,
                      h: 22,
                    });
                  }

                  s.bricks.splice(k, 1);
                } else {
                  audioRef.current?.playBrick(s.combo, false);
                  spawnBrickParticles(b, meta.highlight, 4);
                }

                if (!isFireball) break;
              }
            }
          }

          // Update trail
          ball.trail.push({ x: ball.x, y: ball.y });
          if (ball.trail.length > (isFireball ? 12 : 8)) {
            ball.trail.shift();
          }

          // Fireball ember sparks
          if (isFireball && Math.random() < 0.55) {
            s.particles.push({
              x: ball.x + (Math.random() - 0.5) * 8,
              y: ball.y + (Math.random() - 0.5) * 8,
              vx: -ball.vx * 0.15 + (Math.random() - 0.5) * 40,
              vy: -ball.vy * 0.15 + (Math.random() - 0.5) * 40,
              size: 2.5 + Math.random() * 2.5,
              life: 0.22,
              maxLife: 0.22,
              color: Math.random() < 0.5 ? '#F97316' : '#FDE047',
            });
          }

          // Check bottom pit fall
          if (ball.y - BALL_R > CANVAS_H + 6) {
            s.balls.splice(bi, 1);
          }
        }

        // Lost all active balls
        if (s.balls.length === 0) {
          s.lives -= 1;
          setLives(s.lives);
          s.combo = 0;
          s.shakeTimer = 0.25;
          audioRef.current?.playLoseLife();

          if (s.lives <= 0) {
            void finishRun(s.score);
          } else {
            s.wideTimer = 0;
            s.fireballTimer = 0;
            s.slowTimer = 0;
            spawnStuckBall();
          }
        } else if (s.bricks.length === 0) {
          advanceStage();
        }
      }

      // Particles & popups decay
      for (let i = s.particles.length - 1; i >= 0; i--) {
        const pt = s.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 240 * dt;
        pt.life -= dt;
        if (pt.life <= 0) s.particles.splice(i, 1);
      }
      for (let i = s.popups.length - 1; i >= 0; i--) {
        const pop = s.popups[i];
        pop.y -= 32 * dt;
        pop.life -= dt;
        if (pop.life <= 0) s.popups.splice(i, 1);
      }

      // --- RENDER ---
      ctx.save();
      if (s.shakeTimer > 0) {
        const mag = s.shakeTimer * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Prehistoric Volcanic Cavern Arena Backdrop with Radial Depth
      const bgGrad = ctx.createRadialGradient(
        CANVAS_W * 0.5,
        CANVAS_H * 0.38,
        60,
        CANVAS_W * 0.5,
        CANVAS_H * 0.5,
        520
      );
      bgGrad.addColorStop(0, '#1B1C28');
      bgGrad.addColorStop(0.62, '#111119');
      bgGrad.addColorStop(1, '#09090D');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Pulsing molten magma chasm glow along bottom edge
      const lavaPulse = 0.24 + Math.sin(s.elapsed * 2.8) * 0.06;
      const lavaGlow = ctx.createLinearGradient(0, CANVAS_H - 92, 0, CANVAS_H);
      lavaGlow.addColorStop(0, 'rgba(234, 88, 12, 0)');
      lavaGlow.addColorStop(0.65, `rgba(234, 88, 12, ${(lavaPulse * 0.65).toFixed(3)})`);
      lavaGlow.addColorStop(1, `rgba(251, 146, 60, ${lavaPulse.toFixed(3)})`);
      ctx.fillStyle = lavaGlow;
      ctx.fillRect(PLAY_LEFT, CANVAS_H - 92, PLAY_RIGHT - PLAY_LEFT, 92);

      // Slowly rising background volcanic embers (atmospheric depth)
      for (let ei = 0; ei < 14; ei++) {
        const ex = PLAY_LEFT + 30 + ((ei * 79 + Math.sin(s.elapsed * 0.9 + ei) * 28) % (PLAY_RIGHT - PLAY_LEFT - 60));
        const ey = CANVAS_H - (((s.elapsed * (18 + (ei % 4) * 7) + ei * 67) % (CANVAS_H - 90)));
        const ea = clamp((ey / CANVAS_H) * 0.42, 0.05, 0.42);
        ctx.fillStyle = `rgba(251, 146, 60, ${ea.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, ei % 3 === 0 ? 2 : 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle carved dinosaur ribcage & ammonite fossils recessed into cavern floor
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.055)';
      ctx.lineWidth = 2.2;
      for (const [fx, fy, fr] of [
        [155, 365, 48],
        [645, 350, 56],
        [400, 315, 68],
      ]) {
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, Math.PI * 1.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(fx, fy, fr * 0.58, 0.4, Math.PI * 1.9);
        ctx.stroke();
      }

      // 3D Beveled Ancient Fossilized Stone Walls (Left, Right, Top)
      const leftWallGrad = ctx.createLinearGradient(0, 0, WALL_THICK, 0);
      leftWallGrad.addColorStop(0, '#1C1613');
      leftWallGrad.addColorStop(0.55, '#4A3C32');
      leftWallGrad.addColorStop(0.85, '#6B584A');
      leftWallGrad.addColorStop(1, '#2B221C');
      ctx.fillStyle = leftWallGrad;
      ctx.fillRect(0, 0, WALL_THICK, CANVAS_H);

      const rightWallGrad = ctx.createLinearGradient(CANVAS_W - WALL_THICK, 0, CANVAS_W, 0);
      rightWallGrad.addColorStop(0, '#2B221C');
      rightWallGrad.addColorStop(0.15, '#6B584A');
      rightWallGrad.addColorStop(0.45, '#4A3C32');
      rightWallGrad.addColorStop(1, '#1C1613');
      ctx.fillStyle = rightWallGrad;
      ctx.fillRect(CANVAS_W - WALL_THICK, 0, WALL_THICK, CANVAS_H);

      const topWallGrad = ctx.createLinearGradient(0, 0, 0, WALL_THICK);
      topWallGrad.addColorStop(0, '#1C1613');
      topWallGrad.addColorStop(0.55, '#544438');
      topWallGrad.addColorStop(0.88, '#7A6454');
      topWallGrad.addColorStop(1, '#261E19');
      ctx.fillStyle = topWallGrad;
      ctx.fillRect(0, 0, CANVAS_W, WALL_THICK);

      // Chiseled beveled stone seams + warm amber corner crystals
      for (let wy = 36; wy < CANVAS_H; wy += 40) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
        ctx.fillRect(0, wy, WALL_THICK, 2);
        ctx.fillRect(CANVAS_W - WALL_THICK, wy, WALL_THICK, 2);
        ctx.fillStyle = 'rgba(255, 232, 200, 0.14)';
        ctx.fillRect(1, wy + 2, WALL_THICK - 2, 1.5);
        ctx.fillRect(CANVAS_W - WALL_THICK + 1, wy + 2, WALL_THICK - 2, 1.5);
      }

      // Corner glowing amber torch gems
      for (const [cx, cy] of [
        [WALL_THICK / 2, WALL_THICK / 2],
        [CANVAS_W - WALL_THICK / 2, WALL_THICK / 2],
      ]) {
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 8);
        g.addColorStop(0, '#FEF9C3');
        g.addColorStop(0.5, '#F59E0B');
        g.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw volumetric 3D bricks
      for (const b of s.bricks) {
        drawBrick(ctx, b, s.elapsed);
      }

      // 3D Glossy Cylindrical Dino Powerup Capsules
      for (const drop of s.powerups) {
        const meta = POWERUP_META[drop.kind];
        const dx = drop.x - drop.w / 2;
        const dy = drop.y - drop.h / 2;
        ctx.save();

        // Outer luminous aura
        ctx.shadowColor = meta.glow;
        ctx.shadowBlur = 14;

        // Cylindrical 3D capsule gradient
        const capGrad = ctx.createLinearGradient(dx, dy, dx, dy + drop.h);
        capGrad.addColorStop(0, '#FFFFFF');
        capGrad.addColorStop(0.22, meta.color);
        capGrad.addColorStop(0.82, meta.color);
        capGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = capGrad;
        ctx.beginPath();
        ctx.roundRect(dx, dy, drop.w, drop.h, 11);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Ivory bone end-caps on capsule
        ctx.fillStyle = '#EFE2C6';
        ctx.beginPath();
        ctx.roundRect(dx, dy, 8, drop.h, [11, 2, 2, 11]);
        ctx.roundRect(dx + drop.w - 8, dy, 8, drop.h, [2, 11, 11, 2]);
        ctx.fill();

        // Top glossy glass specular strip
        ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.beginPath();
        ctx.roundRect(dx + 10, dy + 2, drop.w - 20, 4, 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(dx, dy, drop.w, drop.h, 11);
        ctx.stroke();

        ctx.font = '800 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = meta.text;
        ctx.fillText(meta.label, drop.x, drop.y + 0.5);
        ctx.restore();
      }

      // Volumetric 3D Dino Shield Paddle
      drawDinoPaddle(ctx, s.paddleX, PADDLE_Y, s.paddleW, s.wideTimer > 0, s.elapsed);

      // Draw volumetric Meteor / Dino-Egg balls & trails
      const isFire = s.fireballTimer > 0;
      for (const ball of s.balls) {
        // Dotted launch aim indicator when resting on paddle
        if (ball.stuck && phaseRef.current === 'PLAYING') {
          const sway = Math.sin(s.elapsed * 2.6) * 0.32;
          ctx.save();
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.5)';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.moveTo(ball.x, ball.y - BALL_R);
          ctx.lineTo(ball.x + Math.sin(sway) * 68, ball.y - BALL_R - Math.cos(sway) * 68);
          ctx.stroke();
          ctx.restore();
        }

        // Tapered fiery comet trail
        for (let i = 0; i < ball.trail.length; i++) {
          const t = ball.trail[i];
          const frac = (i + 1) / ball.trail.length;
          ctx.fillStyle = isFire
            ? `rgba(249, 115, 22, ${(frac * 0.52).toFixed(3)})`
            : `rgba(251, 191, 36, ${(frac * 0.36).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(t.x, t.y, BALL_R * frac * 0.92, 0, Math.PI * 2);
          ctx.fill();
        }

        // 3D Volumetric Meteor / Glowing Amber Orb
        ctx.save();
        if (isFire) {
          // Animated blazing outer flame corona
          const corona = ctx.createRadialGradient(ball.x, ball.y, BALL_R * 0.4, ball.x, ball.y, BALL_R * 2.2);
          corona.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
          corona.addColorStop(0.5, 'rgba(249, 115, 22, 0.55)');
          corona.addColorStop(1, 'rgba(220, 38, 38, 0)');
          ctx.fillStyle = corona;
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, BALL_R * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.shadowColor = isFire ? '#F97316' : '#F59E0B';
        ctx.shadowBlur = isFire ? 20 : 12;
        const orbGrad = ctx.createRadialGradient(
          ball.x - 3,
          ball.y - 3,
          1,
          ball.x,
          ball.y,
          BALL_R
        );
        if (isFire) {
          orbGrad.addColorStop(0, '#FFFFFF');
          orbGrad.addColorStop(0.32, '#FEF08A');
          orbGrad.addColorStop(0.68, '#F97316');
          orbGrad.addColorStop(1, '#991B1B');
        } else {
          orbGrad.addColorStop(0, '#FFFFFF');
          orbGrad.addColorStop(0.35, '#FEF08A');
          orbGrad.addColorStop(0.75, '#D97706');
          orbGrad.addColorStop(1, '#78350F');
        }
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Crisp 3D spherical specular catchlight & lower rim reflection
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.beginPath();
        ctx.ellipse(ball.x - 2.8, ball.y - 3, 2.8, 1.7, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 245, 220, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_R - 0.6, 0.4, 1.8);
        ctx.stroke();

        ctx.restore();
      }

      // Particles
      for (const pt of s.particles) {
        const a = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating popups
      for (const pop of s.popups) {
        const a = clamp(pop.life / pop.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0B0B0E';
        ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      // Non-blocking stage banner & launch hint
      if (phaseRef.current === 'PLAYING') {
        if (s.stageBannerTimer > 0) {
          const alpha = clamp(s.stageBannerTimer, 0, 1);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = '700 20px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(11, 11, 14, 0.8)';
          ctx.fillText(`Уровень ${s.stage} · ${s.stageName}`, CANVAS_W / 2 + 1.5, 365 + 1.5);
          ctx.fillStyle = '#FDE68A';
          ctx.fillText(`Уровень ${s.stage} · ${s.stageName}`, CANVAS_W / 2, 365);
          ctx.restore();
        }
        if (s.balls.some((b) => b.stuck)) {
          ctx.save();
          ctx.font = '600 14px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(245, 243, 238, 0.8)';
          ctx.fillText('Кликните или нажмите Пробел, чтобы запустить шар', CANVAS_W / 2, 418);
          ctx.restore();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [currentTargetSpeed, finishRun, spawnStuckBall]);

  const bestScore = Math.max(progress.best_score, lastResult?.best_score ?? 0, score);
  const rewardPreview = calculateMiniGameReward(score, config, progress.earned_today);

  return (
    <div className="rounded-xl border border-white/15 bg-[#12131A]/85 backdrop-blur-md overflow-hidden">
      {/* Unobtrusive Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-[#0B0B0E]/65">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
          <div className="flex items-center gap-1.5">
            <span className="text-[#9A968E] text-xs uppercase tracking-wider">Очки</span>
            <span className="font-mono text-base font-bold tabular-nums text-[#F5F3EE]">
              {score.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#9A968E] text-xs uppercase tracking-wider">Уровень</span>
            <span className="font-mono text-sm font-semibold tabular-nums text-[#E5E1D8]">
              {stage}
            </span>
            <span className="hidden md:inline text-xs text-[#9A968E]">· {stageName}</span>
          </div>
          <div className="flex items-center gap-1.5" aria-label={`Жизней: ${lives}`}>
            <Heart className="w-3.5 h-3.5 text-[#F43F5E] fill-[#F43F5E]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#FDA4AF]">
              {lives}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-[#D4A853]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#D4A853]">
              {bestScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-[#34D399]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#34D399]">
              +{rewardPreview.coins_awarded} Е
            </span>
          </div>

          {/* Active timed buff countdowns (inline text, zero static pill boxes) */}
          {activeBuffs.wide > 0 && (
            <span className="font-mono text-xs font-semibold tabular-nums text-[#4ADE80]">
              Хвост+ {activeBuffs.wide}с
            </span>
          )}
          {activeBuffs.fireball > 0 && (
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#FB923C]">
              <Flame className="w-3 h-3" />
              Метеор {activeBuffs.fireball}с
            </span>
          )}
          {activeBuffs.slow > 0 && (
            <span className="font-mono text-xs font-semibold tabular-nums text-[#FBBF24]">
              Янтарь {activeBuffs.slow}с
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {phase === 'PLAYING' && score > 0 && (
            <button
              type="button"
              onClick={handleEarlyFinish}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#F5F3EE] transition-colors cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5 text-[#D4A853]" />
              Закончить
            </button>
          )}
        </div>
      </div>

      {/* Canvas Arena */}
      <div className="relative w-full aspect-[20/13] bg-[#0B0B0E] select-none touch-none">
        <canvas
          ref={canvasRef}
          onPointerMove={(e) => movePaddleToClientX(e.clientX)}
          onPointerDown={(e) => {
            if (phase === 'PLAYING') {
              e.preventDefault();
              movePaddleToClientX(e.clientX);
              launchStuckBalls();
            }
          }}
          className="block w-full h-full cursor-pointer"
        />

        {/* Title Menu Overlay */}
        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0B0E]/72 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#14141B]/95 p-6 text-center shadow-2xl space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/30 text-[#D4A853] mx-auto">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                  Дино-Арканоид
                </h2>
                <p className="mt-1.5 text-sm text-[#A9A49A]">
                  Отбивайте огненный шар древним дино-щитом, разбивайте окаменелые формации и ловите бонусы из яиц динозавров.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-left text-xs text-[#C7C2B8] border-y border-white/[0.08] py-3">
                <div><span className="text-[#4ADE80] font-semibold">Хвост+</span> — широкий щит</div>
                <div><span className="text-[#38BDF8] font-semibold">Яйца×3</span> — тройной шар</div>
                <div><span className="text-[#FB923C] font-semibold">Метеор</span> — пробивает блоки</div>
                <div><span className="text-[#FBBF24] font-semibold">Янтарь</span> — замедляет шар</div>
              </div>
              <button
                type="button"
                disabled={isStarting || !config.enabled}
                onClick={() => void startNewRun()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#D4A853] hover:bg-[#E0B96A] disabled:opacity-50 text-[#0B0B0E] font-semibold text-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {isStarting ? 'Запуск...' : 'Начать игру'}
              </button>
            </div>
          </div>
        )}

        {/* Game Over Overlay */}
        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0B0E]/75 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#14141B]/95 p-6 text-center shadow-2xl space-y-4">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#F59E0B] font-semibold">
                  Партия завершена
                </p>
                <h3 className="mt-1 font-display text-2xl font-semibold text-[#F5F3EE]">
                  {score.toLocaleString('ru-RU')} очков
                </h3>
                <p className="mt-1 text-xs text-[#9A968E]">
                  Достигнутый уровень: {stage} ({stageName})
                </p>
              </div>

              {isSubmitting ? (
                <p className="text-sm text-[#A9A49A]">Сохраняем результат...</p>
              ) : submitError ? (
                <p className="text-sm text-[#FCA5A5]">{submitError}</p>
              ) : lastResult ? (
                <div className="rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-sm space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#9A968E]">Награда за игру</span>
                    <span className="font-mono font-semibold tabular-nums text-[#34D399]">
                      +{lastResult.coins_awarded} Е
                    </span>
                  </div>
                  {lastResult.is_new_best && (
                    <div className="text-xs font-medium text-[#D4A853]">
                      Новый личный рекорд!
                    </div>
                  )}
                  {lastResult.capped_by_daily_limit && (
                    <div className="text-xs text-[#9A968E]">
                      Достигнут дневной лимит е-баллов в этой игре.
                    </div>
                  )}
                </div>
              ) : null}

              <button
                type="button"
                disabled={isStarting || isSubmitting || !config.enabled}
                onClick={() => void startNewRun()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#D4A853] hover:bg-[#E0B96A] disabled:opacity-50 text-[#0B0B0E] font-semibold text-sm transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                {isStarting ? 'Запуск...' : 'Сыграть ещё раз'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Touch Controls Strip */}
      <div className="grid grid-cols-3 gap-2 p-3 sm:hidden border-t border-white/[0.08] bg-[#0B0B0E]/65">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            keysRef.current.left = true;
          }}
          onPointerUp={() => {
            keysRef.current.left = false;
          }}
          onPointerLeave={() => {
            keysRef.current.left = false;
          }}
          onPointerCancel={() => {
            keysRef.current.left = false;
          }}
          className="py-3 rounded-lg bg-white/[0.08] active:bg-white/[0.16] border border-white/15 text-[#F5F3EE] flex items-center justify-center touch-none select-none"
          aria-label="Сдвинуть влево"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            if (phase === 'PLAYING') {
              launchStuckBalls();
            } else if (
              !startingRef.current &&
              !submittingRef.current &&
              (phaseRef.current === 'TITLE_MENU' ||
                performance.now() - gameOverAtRef.current > 500)
            ) {
              void startNewRun();
            }
          }}
          className="py-3 rounded-lg bg-[#D4A853]/20 active:bg-[#D4A853]/35 border border-[#D4A853]/40 text-[#FDE68A] font-semibold text-xs touch-none select-none"
        >
          Запуск
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            keysRef.current.right = true;
          }}
          onPointerUp={() => {
            keysRef.current.right = false;
          }}
          onPointerLeave={() => {
            keysRef.current.right = false;
          }}
          onPointerCancel={() => {
            keysRef.current.right = false;
          }}
          className="py-3 rounded-lg bg-white/[0.08] active:bg-white/[0.16] border border-white/15 text-[#F5F3EE] flex items-center justify-center touch-none select-none"
          aria-label="Сдвинуть вправо"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
