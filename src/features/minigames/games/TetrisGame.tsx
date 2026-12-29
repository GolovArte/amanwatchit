import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Coins,
  Flag,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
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

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';
type PieceType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';

const COLS = 10;
const VISIBLE_ROWS = 20;
const BUFFER_ROWS = 2;
const TOTAL_ROWS = VISIBLE_ROWS + BUFFER_ROWS;

const CANVAS_W = 660;
const CANVAS_H = 560;
const CELL = 26;
const BOARD_W = COLS * CELL; // 260
const BOARD_H = VISIBLE_ROWS * CELL; // 520
const BOARD_X = Math.floor((CANVAS_W - BOARD_W) / 2); // 200
const BOARD_Y = 20;

const LOCK_DELAY_SEC = 0.44;
const MAX_LOCK_RESETS = 10;
const LINE_CLEAR_FLASH_SEC = 0.14;
const DAS_SEC = 0.14;
const ARR_SEC = 0.042;
const SOFT_DROP_INTERVAL_SEC = 0.042;

const ALL_PIECES: readonly PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

interface PieceStyle {
  base: string;
  light: string;
  dark: string;
  ghost: string;
}

const PIECE_STYLES: Record<PieceType, PieceStyle> = {
  I: { base: '#22D3EE', light: '#A5F3FC', dark: '#0E7490', ghost: 'rgba(34, 211, 238, 0.34)' },
  O: { base: '#E2B14C', light: '#FEF08A', dark: '#855D16', ghost: 'rgba(226, 177, 76, 0.36)' },
  T: { base: '#A855F7', light: '#E9D5FF', dark: '#6B21A8', ghost: 'rgba(168, 85, 247, 0.36)' },
  S: { base: '#2EB872', light: '#A7F3D0', dark: '#115E38', ghost: 'rgba(46, 184, 114, 0.36)' },
  Z: { base: '#E14D5A', light: '#FDA4AF', dark: '#881337', ghost: 'rgba(225, 77, 90, 0.36)' },
  J: { base: '#3B82F6', light: '#BFDBFE', dark: '#1D4ED8', ghost: 'rgba(59, 130, 246, 0.36)' },
  L: { base: '#F97316', light: '#FED7AA', dark: '#9A3412', ghost: 'rgba(249, 115, 22, 0.36)' },
};

// Base spawn orientation matrices (canonical SRS shapes)
const BASE_SHAPES: Record<PieceType, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

function rotateMatrixCW(mat: number[][]): number[][] {
  const n = mat.length;
  const out = Array.from({ length: n }, () => Array<number>(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      out[c][n - 1 - r] = mat[r][c];
    }
  }
  return out;
}

function buildRotations(type: PieceType): number[][][] {
  const r0 = BASE_SHAPES[type];
  if (type === 'O') return [r0, r0, r0, r0];
  const r1 = rotateMatrixCW(r0);
  const r2 = rotateMatrixCW(r1);
  const r3 = rotateMatrixCW(r2);
  return [r0, r1, r2, r3];
}

const PIECE_ROTATIONS: Record<PieceType, number[][][]> = {
  I: buildRotations('I'),
  O: buildRotations('O'),
  T: buildRotations('T'),
  S: buildRotations('S'),
  Z: buildRotations('Z'),
  J: buildRotations('J'),
  L: buildRotations('L'),
};

const KICKS_STANDARD: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
  [0, 1],
  [-2, 0],
  [2, 0],
];

const KICKS_I: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [-2, 0],
  [2, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
  [0, -2],
];

function createEmptyBoard(): Array<Array<PieceType | null>> {
  return Array.from({ length: TOTAL_ROWS }, () => Array<PieceType | null>(COLS).fill(null));
}

function shuffledBag(): PieceType[] {
  const bag = [...ALL_PIECES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  return bag;
}

function gravityIntervalSec(level: number): number {
  // Smooth classic curve: ~0.82s at Lv1 -> ~0.075s at Lv15+
  return Math.max(0.07, 0.82 * Math.pow(0.84, Math.max(0, level - 1)));
}

interface ActivePiece {
  type: PieceType;
  rot: number;
  x: number;
  y: number;
}

interface DropTrail {
  cells: Array<{ x: number; y: number }>;
  color: string;
  alpha: number;
}

interface FloatingCallout {
  text: string;
  subtext?: string;
  y: number;
  progress: number;
  gold: boolean;
}

function drawBlockCell(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  size: number,
  type: PieceType,
  alpha = 1
) {
  const style = PIECE_STYLES[type];
  ctx.save();
  ctx.globalAlpha = alpha;

  // Base fill
  ctx.fillStyle = style.base;
  ctx.fillRect(px + 1, py + 1, size - 2, size - 2);

  // Top & left specular bevel
  ctx.fillStyle = style.light;
  ctx.globalAlpha = alpha * 0.45;
  ctx.fillRect(px + 1, py + 1, size - 2, 3);
  ctx.fillRect(px + 1, py + 1, 3, size - 2);

  // Bottom & right deep bevel
  ctx.fillStyle = style.dark;
  ctx.globalAlpha = alpha * 0.6;
  ctx.fillRect(px + 1, py + size - 4, size - 2, 3);
  ctx.fillRect(px + size - 4, py + 1, 3, size - 2);

  // Inner refined gem facet
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.globalAlpha = alpha;
  ctx.fillRect(px + 5, py + 5, size - 10, size - 10);

  ctx.restore();
}

function drawPreviewPiece(
  ctx: CanvasRenderingContext2D,
  type: PieceType,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  cellSize: number,
  alpha = 1
) {
  const mat = BASE_SHAPES[type];
  let minR = 99;
  let maxR = -1;
  let minC = 99;
  let maxC = -1;
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat[r].length; c++) {
      if (mat[r][c]) {
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
      }
    }
  }
  const pieceW = (maxC - minC + 1) * cellSize;
  const pieceH = (maxR - minR + 1) * cellSize;
  const startX = Math.round(boxX + (boxW - pieceW) / 2);
  const startY = Math.round(boxY + (boxH - pieceH) / 2);

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (mat[r][c]) {
        drawBlockCell(
          ctx,
          startX + (c - minC) * cellSize,
          startY + (r - minR) * cellSize,
          cellSize,
          type,
          alpha
        );
      }
    }
  }
}

function createTetrisAudio() {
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
      const t = ctx.currentTime + delaySec;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(gainPeak, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + durationSec + 0.02);
    } catch {
      // Ignore locked audio context
    }
  };

  return {
    move: () => playNote(260, 0.032, 'triangle', 0.03),
    rotate: () => playNote(420, 0.045, 'triangle', 0.038),
    hold: () => playNote(340, 0.055, 'sine', 0.04),
    drop: () => playNote(145, 0.085, 'triangle', 0.065),
    lock: () => playNote(185, 0.055, 'sine', 0.045),
    clear: (lines: number) => {
      if (lines >= 4) {
        // Sparkling Tetris 4-line fanfare
        playNote(523.25, 0.11, 'square', 0.045, 0);
        playNote(659.25, 0.11, 'square', 0.045, 0.065);
        playNote(783.99, 0.12, 'square', 0.048, 0.13);
        playNote(1046.5, 0.24, 'triangle', 0.075, 0.195);
      } else {
        const base = 392 + lines * 75;
        playNote(base, 0.11, 'triangle', 0.06, 0);
        playNote(base * 1.25, 0.14, 'sine', 0.06, 0.06);
      }
    },
    gameOver: () => {
      playNote(240, 0.15, 'sawtooth', 0.045, 0);
      playNote(185, 0.17, 'sawtooth', 0.045, 0.12);
      playNote(125, 0.28, 'triangle', 0.06, 0.24);
    },
    close: () => {
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
    },
  };
}

export function TetrisGame({
  config,
  progress,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const soundRef = useRef<ReturnType<typeof createTetrisAudio> | null>(null);
  const mutedRef = useRef(false);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [liveScore, setLiveScore] = useState(0);
  useEffect(() => {
    if (phase === 'PLAYING' && liveScore > 0) {
      onReportProgress?.(liveScore);
    }
  }, [phase, liveScore, onReportProgress]);
  const [liveLines, setLiveLines] = useState(0);
  const [liveLevel, setLiveLevel] = useState(1);
  const [muted, setMuted] = useState(false);
  const [submittingRun, setSubmittingRun] = useState(false);
  const submittingRef = useRef(false);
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
    board: createEmptyBoard(),
    active: null as ActivePiece | null,
    queue: [] as PieceType[],
    hold: null as PieceType | null,
    holdUsed: false,
    score: 0,
    lines: 0,
    level: 1,
    combo: -1,
    fallAccum: 0,
    lockTimer: 0,
    lockResets: 0,
    clearingRows: [] as number[],
    clearTimer: 0,
    trails: [] as DropTrail[],
    callouts: [] as FloatingCallout[],
    // Input hold state (DAS / ARR)
    leftHeld: false,
    rightHeld: false,
    downHeld: false,
    horizDir: 0 as -1 | 0 | 1,
    dasTimer: 0,
    arrTimer: 0,
    softDropTimer: 0,
    startedAtMs: 0,
    gameOverAtMs: 0,
    sessionPromise: null as Promise<SessionTokenResult> | null,
    runSubmitted: false,
  });

  useEffect(() => {
    soundRef.current = createTetrisAudio();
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
            : 'Не удалось сохранить результат. Попробуйте сыграть ещё раз.'
        );
      } finally {
        submittingRef.current = false;
        setSubmittingRun(false);
      }
    },
    [onSubmitRun]
  );

  const canPlace = (
    board: Array<Array<PieceType | null>>,
    type: PieceType,
    rot: number,
    px: number,
    py: number
  ): boolean => {
    const mat = PIECE_ROTATIONS[type][rot];
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        const nx = px + c;
        const ny = py + r;
        if (nx < 0 || nx >= COLS || ny >= TOTAL_ROWS) return false;
        if (ny >= 0 && board[ny][nx] !== null) return false;
      }
    }
    return true;
  };

  const ensureQueue = () => {
    const sim = simRef.current;
    while (sim.queue.length < 7) {
      sim.queue.push(...shuffledBag());
    }
  };

  const triggerGameOver = useCallback(
    (manual = false) => {
      const sim = simRef.current;
      if (sim.phase === 'GAME_OVER' || sim.phase === 'TITLE_MENU') return;
      sim.phase = 'GAME_OVER';
      sim.gameOverAtMs = performance.now();
      sim.leftHeld = false;
      sim.rightHeld = false;
      sim.downHeld = false;
      sim.horizDir = 0;
      sim.clearingRows = [];
      setEndedByUser(manual);
      setPhase('GAME_OVER');
      if (!manual && !mutedRef.current) soundRef.current?.gameOver();
      if (!sim.runSubmitted) {
        sim.runSubmitted = true;
        const durationMs = Math.max(0, Math.round(sim.gameOverAtMs - sim.startedAtMs));
        if ((manual && durationMs < 2000) || (durationMs < 2000 && sim.score <= 0)) {
          sim.sessionPromise = null;
          onCancelSession?.();
          setLastResult(null);
          setSubmitError(null);
          submittingRef.current = false;
          setSubmittingRun(false);
        } else {
          void finalizeRun(sim.score, durationMs, sim.sessionPromise);
        }
      }
    },
    [finalizeRun, onCancelSession]
  );

  const finishRunEarly = useCallback(() => {
    triggerGameOver(true);
  }, [triggerGameOver]);

  const spawnPiece = useCallback(
    (forcedType?: PieceType) => {
      const sim = simRef.current;
      ensureQueue();
      const type = forcedType ?? sim.queue.shift()!;
      ensureQueue();

      const mat = PIECE_ROTATIONS[type][0];
      const spawnX = Math.floor((COLS - mat[0].length) / 2);
      const spawnY = type === 'I' ? 0 : 1;

      if (!canPlace(sim.board, type, 0, spawnX, spawnY)) {
        // Try one row higher before declaring top-out
        if (!canPlace(sim.board, type, 0, spawnX, spawnY - 1)) {
          sim.active = { type, rot: 0, x: spawnX, y: spawnY };
          triggerGameOver();
          return;
        }
        sim.active = { type, rot: 0, x: spawnX, y: spawnY - 1 };
      } else {
        sim.active = { type, rot: 0, x: spawnX, y: spawnY };
      }

      sim.fallAccum = 0;
      sim.lockTimer = 0;
      sim.lockResets = 0;
    },
    [triggerGameOver]
  );

  const lockActivePiece = useCallback(() => {
    const sim = simRef.current;
    const act = sim.active;
    if (!act) return;

    const mat = PIECE_ROTATIONS[act.type][act.rot];
    let lockedEntirelyAboveVisible = true;
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        const bx = act.x + c;
        const by = act.y + r;
        if (by >= BUFFER_ROWS) {
          lockedEntirelyAboveVisible = false;
        }
        if (by >= 0 && by < TOTAL_ROWS && bx >= 0 && bx < COLS) {
          sim.board[by][bx] = act.type;
        }
      }
    }

    sim.active = null;
    sim.holdUsed = false;

    if (lockedEntirelyAboveVisible) {
      triggerGameOver();
      return;
    }

    // Detect filled rows
    const fullRows: number[] = [];
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (sim.board[r].every((cell) => cell !== null)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length > 0) {
      sim.clearingRows = fullRows;
      sim.clearTimer = LINE_CLEAR_FLASH_SEC;
      sim.combo += 1;

      const basePoints =
        fullRows.length === 1
          ? 100
          : fullRows.length === 2
            ? 300
            : fullRows.length === 3
              ? 500
              : 800;
      const comboBonus = sim.combo > 0 ? sim.combo * 50 * sim.level : 0;
      const gained = basePoints * sim.level + comboBonus;

      sim.score += gained;
      sim.lines += fullRows.length;
      sim.level = Math.floor(sim.lines / 10) + 1;

      setLiveScore(sim.score);
      setLiveLines(sim.lines);
      setLiveLevel(sim.level);

      const avgRow = fullRows.reduce((s, r) => s + r, 0) / fullRows.length;
      const calloutY = BOARD_Y + Math.max(2, avgRow - BUFFER_ROWS) * CELL;
      const label =
        fullRows.length === 4
          ? `ТЕТРИС! +${gained}`
          : fullRows.length === 3
            ? `ТРОЙНАЯ +${gained}`
            : fullRows.length === 2
              ? `ДВОЙНАЯ +${gained}`
              : `+${gained}`;

      sim.callouts.push({
        text: label,
        subtext: sim.combo >= 1 ? `Комбо ×${sim.combo + 1}` : undefined,
        y: calloutY,
        progress: 0,
        gold: fullRows.length >= 4 || sim.combo >= 1,
      });

      if (!mutedRef.current) soundRef.current?.clear(fullRows.length);
    } else {
      sim.combo = -1;
      if (!mutedRef.current) soundRef.current?.lock();
      spawnPiece();
    }
  }, [spawnPiece, triggerGameOver]);

  const moveHorizontal = useCallback((dx: -1 | 1): boolean => {
    const sim = simRef.current;
    if (sim.phase !== 'PLAYING' || !sim.active || sim.clearingRows.length > 0) return false;
    const act = sim.active;
    if (canPlace(sim.board, act.type, act.rot, act.x + dx, act.y)) {
      act.x += dx;
      if (
        !canPlace(sim.board, act.type, act.rot, act.x, act.y + 1) &&
        sim.lockResets < MAX_LOCK_RESETS
      ) {
        sim.lockTimer = 0;
        sim.lockResets += 1;
      }
      if (!mutedRef.current) soundRef.current?.move();
      return true;
    }
    return false;
  }, []);

  const rotatePiece = useCallback((dir: 1 | -1) => {
    const sim = simRef.current;
    if (sim.phase !== 'PLAYING' || !sim.active || sim.clearingRows.length > 0) return;
    const act = sim.active;
    const nextRot = (act.rot + dir + 4) % 4;
    const kicks = act.type === 'I' ? KICKS_I : KICKS_STANDARD;

    for (const [kx, ky] of kicks) {
      if (canPlace(sim.board, act.type, nextRot, act.x + kx, act.y + ky)) {
        act.rot = nextRot;
        act.x += kx;
        act.y += ky;
        if (
          !canPlace(sim.board, act.type, act.rot, act.x, act.y + 1) &&
          sim.lockResets < MAX_LOCK_RESETS
        ) {
          sim.lockTimer = 0;
          sim.lockResets += 1;
        }
        if (!mutedRef.current) soundRef.current?.rotate();
        return;
      }
    }
  }, []);

  const softDropStep = useCallback((): boolean => {
    const sim = simRef.current;
    if (sim.phase !== 'PLAYING' || !sim.active || sim.clearingRows.length > 0) return false;
    const act = sim.active;
    if (canPlace(sim.board, act.type, act.rot, act.x, act.y + 1)) {
      act.y += 1;
      sim.fallAccum = 0;
      sim.score += 1;
      setLiveScore(sim.score);
      return true;
    }
    return false;
  }, []);

  const hardDrop = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'PLAYING' || !sim.active || sim.clearingRows.length > 0) return;
    const act = sim.active;
    const startY = act.y;
    let dropped = 0;
    while (canPlace(sim.board, act.type, act.rot, act.x, act.y + 1)) {
      act.y += 1;
      dropped += 1;
    }

    if (dropped > 0) {
      sim.score += dropped * 2;
      setLiveScore(sim.score);

      const mat = PIECE_ROTATIONS[act.type][act.rot];
      const trailCells: Array<{ x: number; y: number }> = [];
      for (let r = 0; r < mat.length; r++) {
        for (let c = 0; c < mat[r].length; c++) {
          if (mat[r][c]) {
            for (let ty = startY + r; ty < act.y + r; ty++) {
              if (ty >= BUFFER_ROWS) {
                trailCells.push({ x: act.x + c, y: ty });
              }
            }
          }
        }
      }
      if (trailCells.length > 0) {
        sim.trails.push({
          cells: trailCells,
          color: PIECE_STYLES[act.type].base,
          alpha: 0.28,
        });
      }
    }

    if (!mutedRef.current) soundRef.current?.drop();
    lockActivePiece();
  }, [lockActivePiece]);

  const holdCurrentPiece = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'PLAYING' || !sim.active || sim.holdUsed || sim.clearingRows.length > 0) {
      return;
    }
    const currentType = sim.active.type;
    const prevHold = sim.hold;
    sim.hold = currentType;
    sim.holdUsed = true;
    if (!mutedRef.current) soundRef.current?.hold();
    if (prevHold) {
      spawnPiece(prevHold);
    } else {
      spawnPiece();
    }
  }, [spawnPiece]);

  const togglePause = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase === 'PLAYING') {
      sim.phase = 'PAUSED';
      sim.leftHeld = false;
      sim.rightHeld = false;
      sim.downHeld = false;
      sim.horizDir = 0;
      setPhase('PAUSED');
    } else if (sim.phase === 'PAUSED') {
      sim.phase = 'PLAYING';
      setPhase('PLAYING');
    }
  }, []);

  const startNewRun = useCallback(() => {
    if (!configRef.current.enabled || submittingRef.current) return;
    const sim = simRef.current;
    sim.phase = 'PLAYING';
    sim.board = createEmptyBoard();
    sim.active = null;
    sim.queue = [...shuffledBag(), ...shuffledBag()];
    sim.hold = null;
    sim.holdUsed = false;
    sim.score = 0;
    sim.lines = 0;
    sim.level = 1;
    sim.combo = -1;
    sim.fallAccum = 0;
    sim.lockTimer = 0;
    sim.lockResets = 0;
    sim.clearingRows = [];
    sim.clearTimer = 0;
    sim.trails = [];
    sim.callouts = [];
    sim.leftHeld = false;
    sim.rightHeld = false;
    sim.downHeld = false;
    sim.horizDir = 0;
    sim.startedAtMs = performance.now();
    sim.gameOverAtMs = 0;
    sim.runSubmitted = false;

    setLastResult(null);
    setSubmitError(null);
    setEndedByUser(false);
    setLiveScore(0);
    setLiveLines(0);
    setLiveLevel(1);
    setPhase('PLAYING');

    sim.sessionPromise = captureSessionPromise(onStartSession());
    spawnPiece();
  }, [onStartSession, spawnPiece]);

  const setHorizontalHold = useCallback(
    (dir: -1 | 1, pressed: boolean) => {
      const sim = simRef.current;
      if (dir === -1) sim.leftHeld = pressed;
      else sim.rightHeld = pressed;

      if (pressed) {
        sim.horizDir = dir;
        sim.dasTimer = 0;
        sim.arrTimer = 0;
        moveHorizontal(dir);
      } else {
        if (sim.leftHeld) {
          sim.horizDir = -1;
          sim.dasTimer = 0;
          sim.arrTimer = 0;
        } else if (sim.rightHeld) {
          sim.horizDir = 1;
          sim.dasTimer = 0;
          sim.arrTimer = 0;
        } else {
          sim.horizDir = 0;
        }
      }
    },
    [moveHorizontal]
  );

  const setDownHold = useCallback(
    (pressed: boolean) => {
      const sim = simRef.current;
      sim.downHeld = pressed;
      if (pressed) {
        sim.softDropTimer = 0;
        softDropStep();
      }
    },
    [softDropStep]
  );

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

      const sim = simRef.current;
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (sim.phase === 'PLAYING' || sim.phase === 'PAUSED') {
          e.preventDefault();
          if (!e.repeat) togglePause();
        }
        return;
      }

      if (sim.phase !== 'PLAYING') {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          if (sim.phase === 'PAUSED') {
            togglePause();
          } else if (
            sim.phase === 'TITLE_MENU' ||
            performance.now() - sim.gameOverAtMs > 460
          ) {
            startNewRun();
          }
        }
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        if (!e.repeat) setHorizontalHold(-1, true);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        if (!e.repeat) setHorizontalHold(1, true);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        if (!e.repeat) setDownHold(true);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'KeyX') {
        e.preventDefault();
        if (!e.repeat) rotatePiece(1);
      } else if (e.code === 'KeyZ') {
        e.preventDefault();
        if (!e.repeat) rotatePiece(-1);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) hardDrop();
      } else if (e.code === 'KeyC' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        e.preventDefault();
        if (!e.repeat) holdCurrentPiece();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        setHorizontalHold(-1, false);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        setHorizontalHold(1, false);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        setDownHold(false);
      }
    };

    const clearHeldInputs = () => {
      const sim = simRef.current;
      sim.leftHeld = false;
      sim.rightHeld = false;
      sim.downHeld = false;
      sim.horizDir = 0;
      sim.dasTimer = 0;
      sim.arrTimer = 0;
      sim.softDropTimer = 0;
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
  }, [
    setHorizontalHold,
    setDownHold,
    rotatePiece,
    hardDrop,
    holdCurrentPiece,
    togglePause,
    startNewRun,
  ]);

  // Main simulation & rendering loop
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

      if (sim.phase === 'PLAYING') {
        if (sim.clearingRows.length > 0) {
          sim.clearTimer -= dtSec;
          if (sim.clearTimer <= 0) {
            // Collapse cleared rows cleanly
            const remaining = sim.board.filter((_, idx) => !sim.clearingRows.includes(idx));
            while (remaining.length < TOTAL_ROWS) {
              remaining.unshift(Array<PieceType | null>(COLS).fill(null));
            }
            sim.board = remaining;
            sim.clearingRows = [];
            spawnPiece();
          }
        } else if (sim.active) {
          // DAS / ARR horizontal repeat
          if (sim.horizDir !== 0) {
            sim.dasTimer += dtSec;
            if (sim.dasTimer >= DAS_SEC) {
              sim.arrTimer += dtSec;
              while (sim.arrTimer >= ARR_SEC) {
                sim.arrTimer -= ARR_SEC;
                if (!moveHorizontal(sim.horizDir)) break;
              }
            }
          }

          // Soft drop repeat
          if (sim.downHeld) {
            sim.softDropTimer += dtSec;
            while (sim.softDropTimer >= SOFT_DROP_INTERVAL_SEC) {
              sim.softDropTimer -= SOFT_DROP_INTERVAL_SEC;
              if (!softDropStep()) break;
            }
          }

          // Gravity & lock delay
          const act = sim.active;
          const onGround = !canPlace(sim.board, act.type, act.rot, act.x, act.y + 1);
          if (onGround) {
            sim.lockTimer += dtSec;
            if (sim.lockTimer >= LOCK_DELAY_SEC) {
              lockActivePiece();
            }
          } else {
            sim.lockTimer = 0;
            const interval = gravityIntervalSec(sim.level);
            sim.fallAccum += dtSec;
            while (sim.fallAccum >= interval) {
              sim.fallAccum -= interval;
              if (canPlace(sim.board, act.type, act.rot, act.x, act.y + 1)) {
                act.y += 1;
              } else {
                break;
              }
            }
          }
        }
      }

      // Decay trails & callouts
      for (const t of sim.trails) {
        t.alpha = Math.max(0, t.alpha - dtSec * 1.9);
      }
      sim.trails = sim.trails.filter((t) => t.alpha > 0.01);

      for (const c of sim.callouts) {
        c.progress = Math.min(1, c.progress + dtSec * 1.15);
        c.y -= 28 * dtSec;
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

      // Background
      ctx.fillStyle = '#0F0F15';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle central vertical glow behind well
      const glow = ctx.createRadialGradient(
        CANVAS_W / 2,
        CANVAS_H / 2,
        40,
        CANVAS_W / 2,
        CANVAS_H / 2,
        340
      );
      glow.addColorStop(0, 'rgba(212, 168, 83, 0.06)');
      glow.addColorStop(1, 'rgba(15, 15, 21, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Left Panel: HOLD + Stats
      const leftX = 24;
      const sideW = 152;
      ctx.fillStyle = '#14141C';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(leftX, BOARD_Y, sideW, 112, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#9A968E';
      ctx.textAlign = 'left';
      ctx.fillText('Удержание (Hold)', leftX + 14, BOARD_Y + 22);

      if (sim.hold) {
        drawPreviewPiece(
          ctx,
          sim.hold,
          leftX + 12,
          BOARD_Y + 32,
          sideW - 24,
          70,
          18,
          sim.holdUsed ? 0.35 : 1
        );
      } else {
        ctx.font = '400 11px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = 'rgba(154, 150, 142, 0.45)';
        ctx.textAlign = 'center';
        ctx.fillText('C / Shift', leftX + sideW / 2, BOARD_Y + 72);
      }

      // Left stats (clean unboxed typography)
      ctx.textAlign = 'left';
      ctx.font = '500 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#9A968E';
      ctx.fillText('Уровень', leftX + 4, BOARD_Y + 162);
      ctx.font = '600 24px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#F5F3EE';
      ctx.fillText(String(sim.level), leftX + 4, BOARD_Y + 190);

      ctx.font = '500 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#9A968E';
      ctx.fillText('Линии', leftX + 4, BOARD_Y + 230);
      ctx.font = '600 24px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#F5F3EE';
      ctx.fillText(String(sim.lines), leftX + 4, BOARD_Y + 258);

      if (sim.combo >= 1 && sim.phase === 'PLAYING') {
        ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#D4A853';
        ctx.fillText(`Комбо ×${sim.combo + 1}`, leftX + 4, BOARD_Y + 296);
      }

      // Right Panel: NEXT (3 upcoming pieces) + Score
      const rightX = BOARD_X + BOARD_W + 24;
      ctx.fillStyle = '#14141C';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(rightX, BOARD_Y, sideW, 252, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#9A968E';
      ctx.textAlign = 'left';
      ctx.fillText('Следующие', rightX + 14, BOARD_Y + 22);

      for (let i = 0; i < 3; i++) {
        const nextType = sim.queue[i];
        if (nextType) {
          drawPreviewPiece(
            ctx,
            nextType,
            rightX + 12,
            BOARD_Y + 34 + i * 70,
            sideW - 24,
            62,
            i === 0 ? 18 : 15,
            i === 0 ? 1 : 0.78
          );
        }
      }

      // Right stats (Score & Best)
      ctx.textAlign = 'left';
      ctx.font = '500 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#9A968E';
      ctx.fillText('Счёт', rightX + 4, BOARD_Y + 302);
      ctx.font = '600 22px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#F5F3EE';
      ctx.fillText(sim.score.toLocaleString('ru-RU'), rightX + 4, BOARD_Y + 328);

      const bestDisplay = Math.max(progressRef.current.best_score, sim.score);
      ctx.font = '500 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#9A968E';
      ctx.fillText('Рекорд', rightX + 4, BOARD_Y + 366);
      ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#D4A853';
      ctx.fillText(bestDisplay.toLocaleString('ru-RU'), rightX + 4, BOARD_Y + 390);

      // Playfield Well Background
      ctx.fillStyle = '#09090D';
      ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);

      // Subtle architectural grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      for (let c = 1; c < COLS; c++) {
        const gx = BOARD_X + c * CELL + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, BOARD_Y);
        ctx.lineTo(gx, BOARD_Y + BOARD_H);
        ctx.stroke();
      }
      for (let r = 1; r < VISIBLE_ROWS; r++) {
        const gy = BOARD_Y + r * CELL + 0.5;
        ctx.beginPath();
        ctx.moveTo(BOARD_X, gy);
        ctx.lineTo(BOARD_X + BOARD_W, gy);
        ctx.stroke();
      }

      // Hard-drop impact trails
      for (const tr of sim.trails) {
        ctx.save();
        ctx.globalAlpha = tr.alpha;
        ctx.fillStyle = tr.color;
        for (const cell of tr.cells) {
          ctx.fillRect(
            BOARD_X + cell.x * CELL + 2,
            BOARD_Y + (cell.y - BUFFER_ROWS) * CELL,
            CELL - 4,
            CELL
          );
        }
        ctx.restore();
      }

      // Locked board blocks
      for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
        const isClearing = sim.clearingRows.includes(r);
        for (let c = 0; c < COLS; c++) {
          const cell = sim.board[r][c];
          if (!cell) continue;
          const px = BOARD_X + c * CELL;
          const py = BOARD_Y + (r - BUFFER_ROWS) * CELL;
          if (isClearing) {
            ctx.fillStyle = '#F5F3EE';
            ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
            ctx.fillStyle = 'rgba(212, 168, 83, 0.55)';
            ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          } else {
            drawBlockCell(ctx, px, py, CELL, cell);
          }
        }
      }

      // Ghost Piece & Active Piece
      if (sim.active && sim.clearingRows.length === 0) {
        const act = sim.active;
        const mat = PIECE_ROTATIONS[act.type][act.rot];

        // Compute ghost Y
        let ghostY = act.y;
        while (canPlace(sim.board, act.type, act.rot, act.x, ghostY + 1)) {
          ghostY += 1;
        }

        // Draw crisp ghost outline
        if (ghostY > act.y) {
          ctx.save();
          ctx.strokeStyle = PIECE_STYLES[act.type].ghost;
          ctx.fillStyle = PIECE_STYLES[act.type].ghost;
          ctx.lineWidth = 1.5;
          for (let r = 0; r < mat.length; r++) {
            for (let c = 0; c < mat[r].length; c++) {
              if (!mat[r][c]) continue;
              const vr = ghostY + r - BUFFER_ROWS;
              if (vr < 0) continue;
              const px = BOARD_X + (act.x + c) * CELL;
              const py = BOARD_Y + vr * CELL;
              ctx.globalAlpha = 0.14;
              ctx.fillRect(px + 2, py + 2, CELL - 4, CELL - 4);
              ctx.globalAlpha = 0.85;
              ctx.strokeRect(px + 2.5, py + 2.5, CELL - 5, CELL - 5);
            }
          }
          ctx.restore();
        }

        // Draw active falling piece
        for (let r = 0; r < mat.length; r++) {
          for (let c = 0; c < mat[r].length; c++) {
            if (!mat[r][c]) continue;
            const vr = act.y + r - BUFFER_ROWS;
            if (vr < 0) continue;
            drawBlockCell(
              ctx,
              BOARD_X + (act.x + c) * CELL,
              BOARD_Y + vr * CELL,
              CELL,
              act.type
            );
          }
        }
      }

      // Well outer frame
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(BOARD_X - 0.75, BOARD_Y - 0.75, BOARD_W + 1.5, BOARD_H + 1.5);

      // Floating line-clear callouts
      for (const c of sim.callouts) {
        const alpha = Math.max(0, 1 - c.progress);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'center';
        ctx.font = c.gold
          ? '700 16px ui-sans-serif, system-ui, sans-serif'
          : '600 14px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = c.gold ? '#D4A853' : '#F5F3EE';
        ctx.fillText(c.text, BOARD_X + BOARD_W / 2, c.y);
        if (c.subtext) {
          ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = '#86EFAC';
          ctx.fillText(c.subtext, BOARD_X + BOARD_W / 2, c.y + 16);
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
  }, [lockActivePiece, moveHorizontal, softDropStep, spawnPiece]);

  const previewReward = calculateMiniGameReward(liveScore, config, progress.earned_today);
  const effectiveBest = Math.max(progress.best_score, liveScore, lastResult?.best_score ?? 0);

  return (
    <div className="rounded-2xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
      {/* Unobtrusive Top HUD Bar (fixed height so mobile canvas never jumps) */}
      <div className="h-[88px] sm:h-[56px] px-3 sm:px-5 py-2 sm:py-0 border-b border-white/[0.08] flex flex-col justify-between sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3 overflow-hidden">
        <div className="grid grid-cols-5 sm:flex sm:items-center gap-1.5 sm:gap-5 min-w-0 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Счёт</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-sm truncate">
              {liveScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Линии</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-sm truncate">
              {liveLines}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 min-w-0 leading-tight">
            <span className="text-[10px] sm:text-xs text-[#9A968E] whitespace-nowrap">Ур.</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-sm truncate">
              {liveLevel}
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
        </div>

        <div className="h-8 flex items-center justify-end gap-2 shrink-0">
          {(phase === 'PLAYING' || phase === 'PAUSED') && (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#D4D0C8] hover:text-[#F5F3EE] hover:border-white/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                {phase === 'PAUSED' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{phase === 'PAUSED' ? 'Продолжить' : 'Пауза'}</span>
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
        </div>
      </div>

      {/* Tetris Canvas Stage */}
      <div className="relative bg-[#0F0F15] flex items-center justify-center select-none touch-manipulation">
        <canvas
          ref={canvasRef}
          className="block w-full max-w-[660px] h-auto aspect-[33/28]"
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
          <div className="absolute inset-0 bg-[#0B0B0E]/74 backdrop-blur-[1px] flex flex-col items-center justify-center p-5 text-center space-y-4">
            <div className="space-y-1.5 max-w-lg">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                {config.title}
              </h2>
              <p className="text-xs sm:text-sm text-[#C8C4BC] leading-relaxed">
                {config.coins_per_step > 0
                  ? `Собирайте линии и получайте +${config.coins_per_step} Е за каждые ${config.score_per_coin} очков (от ${config.min_score_for_reward}).`
                  : 'Режим тренировки (награда сейчас равна 0 Е).'}
              </p>
            </div>
            <button
              type="button"
              onClick={startNewRun}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Начать игру</span>
            </button>
            <p className="text-[11px] text-[#9A968E]">{config.controls_hint}</p>
          </div>
        )}

        {/* Paused Overlay */}
        {config.enabled && phase === 'PAUSED' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/78 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-4">
            <p className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
              Пауза
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Продолжить</span>
              </button>
              <button
                type="button"
                onClick={finishRunEarly}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/15 bg-[#141419] text-sm font-medium text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-4 h-4" />
                <span>Закончить и забрать баллы</span>
              </button>
            </div>
          </div>
        )}

        {/* Game Over Overlay */}
        {config.enabled && phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#0B0B0E]/80 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-3.5">
            <div className="space-y-1">
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                {endedByUser ? 'Игра завершена' : 'Игра окончена'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm font-mono tabular-nums">
                <span className="text-[#C8C4BC]">
                  Счёт: <strong className="text-[#F5F3EE]">{liveScore.toLocaleString('ru-RU')}</strong> · Линий: {liveLines}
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

      {/* Footer & Mobile Arcade Touch Controls */}
      <div className="px-4 sm:px-5 py-3.5 border-t border-white/[0.08] bg-[#111116] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#9A968E] hidden sm:block">{config.controls_hint}</p>

        {/* Dedicated large mobile-friendly Tetris keypad (>= 48px touch targets) */}
        <div className="sm:hidden space-y-2.5">
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              disabled={!config.enabled || phase !== 'PLAYING'}
              aria-label="Сдвинуть влево"
              onPointerDown={(e) => {
                e.preventDefault();
                setHorizontalHold(-1, true);
              }}
              onPointerUp={() => setHorizontalHold(-1, false)}
              onPointerCancel={() => setHorizontalHold(-1, false)}
              onPointerLeave={() => setHorizontalHold(-1, false)}
              className="h-12 rounded-xl border border-white/12 bg-[#16161D] active:bg-[#D4A853]/20 text-[#F5F3EE] inline-flex items-center justify-center touch-manipulation select-none disabled:opacity-40"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              disabled={!config.enabled || phase !== 'PLAYING'}
              aria-label="Ускорить падение"
              onPointerDown={(e) => {
                e.preventDefault();
                setDownHold(true);
              }}
              onPointerUp={() => setDownHold(false)}
              onPointerCancel={() => setDownHold(false)}
              onPointerLeave={() => setDownHold(false)}
              className="h-12 rounded-xl border border-white/12 bg-[#16161D] active:bg-[#D4A853]/20 text-[#F5F3EE] inline-flex items-center justify-center touch-manipulation select-none disabled:opacity-40"
            >
              <ArrowDown className="w-5 h-5" />
            </button>
            <button
              type="button"
              disabled={!config.enabled || phase !== 'PLAYING'}
              aria-label="Сдвинуть вправо"
              onPointerDown={(e) => {
                e.preventDefault();
                setHorizontalHold(1, true);
              }}
              onPointerUp={() => setHorizontalHold(1, false)}
              onPointerCancel={() => setHorizontalHold(1, false)}
              onPointerLeave={() => setHorizontalHold(1, false)}
              className="h-12 rounded-xl border border-white/12 bg-[#16161D] active:bg-[#D4A853]/20 text-[#F5F3EE] inline-flex items-center justify-center touch-manipulation select-none disabled:opacity-40"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <button
              type="button"
              disabled={!config.enabled || phase !== 'PLAYING'}
              aria-label="Повернуть фигуру"
              onPointerDown={(e) => {
                e.preventDefault();
                rotatePiece(1);
              }}
              className="h-12 rounded-xl border border-[#D4A853]/40 bg-[#1B1813] active:bg-[#D4A853]/25 text-[#D4A853] inline-flex items-center justify-center touch-manipulation select-none disabled:opacity-40"
            >
              <RotateCw className="w-5 h-5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!config.enabled || phase !== 'PLAYING'}
              onPointerDown={(e) => {
                e.preventDefault();
                holdCurrentPiece();
              }}
              className="h-12 rounded-xl border border-white/12 bg-[#16161D] active:bg-[#D4A853]/20 text-xs font-semibold text-[#F5F3EE] inline-flex items-center justify-center gap-2 touch-manipulation select-none disabled:opacity-40"
            >
              <Repeat className="w-4 h-4 text-[#D4A853]" />
              <span>Удержать</span>
            </button>
            <button
              type="button"
              disabled={!config.enabled || phase !== 'PLAYING'}
              onPointerDown={(e) => {
                e.preventDefault();
                hardDrop();
              }}
              className="h-12 rounded-xl bg-[#D4A853] active:bg-[#E5BC6B] text-xs font-semibold text-[#0B0B0E] inline-flex items-center justify-center gap-2 touch-manipulation select-none disabled:opacity-40"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>Сбросить</span>
            </button>
          </div>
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
