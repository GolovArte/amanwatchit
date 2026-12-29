import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bomb,
  Clock,
  Coins,
  Flag,
  Monitor,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  type MiniGameRunResultDTO,
} from '../../../types';
import type { MiniGameComponentProps } from '../registry';
import { DinoSpectator, type DinoMood } from './minesweeper/DinoSpectator';
import {
  playDangerClusterSound,
  playFlagSound,
  playMineExplosionSound,
  playRevealSound,
  playVictorySound,
  readMinesweeperMuted,
  saveMinesweeperMuted,
} from './minesweeper/audio';
import {
  MINESWEEPER_DIFFICULTIES,
  calculateVictoryBonus,
  chordCellAt,
  countBoardStats,
  createEmptyBoard,
  getNeighbors,
  placeMinesOnBoard,
  revealCellsAt,
  toggleFlagAt,
  type MineBoard,
  type MinesweeperDifficultyId,
} from './minesweeper/engine';

type MinesweeperPhase = 'READY' | 'PLAYING' | 'WON' | 'LOST';

const NUMBER_COLORS: Record<number, string> = {
  1: 'text-[#60A5FA]',
  2: 'text-[#4ADE80]',
  3: 'text-[#F87171]',
  4: 'text-[#A78BFA]',
  5: 'text-[#FB923C]',
  6: 'text-[#2DD4BF]',
  7: 'text-[#F472B6]',
  8: 'text-[#E5E7EB]',
};

const DIFFICULTY_LIST: MinesweeperDifficultyId[] = ['beginner', 'intermediate', 'expert'];

const WATCHING_QUOTES = [
  'Отличный темп! Держи курс.',
  'Так-так, проверяем углы...',
  'Флажки помогают не ошибиться.',
  'Уверенная рука сапёра!',
  'Чувствую, победа близко.',
];

function formatTimer(seconds: number): string {
  const clamped = Math.min(5999, Math.max(0, seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function MinesweeperGame({
  config,
  progress,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktopViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const [difficultyId, setDifficultyId] = useState<MinesweeperDifficultyId>('intermediate');
  const difficulty = MINESWEEPER_DIFFICULTIES[difficultyId];

  const [phase, setPhase] = useState<MinesweeperPhase>('READY');
  const [board, setBoard] = useState<MineBoard>(() =>
    createEmptyBoard(difficulty.rows, difficulty.cols)
  );
  const [score, setScore] = useState<number>(0);
  useEffect(() => {
    if (phase === 'PLAYING' && score > 0) {
      onReportProgress?.(score);
    }
  }, [phase, score, onReportProgress]);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [muted, setMuted] = useState<boolean>(() => readMinesweeperMuted());
  const [boardShake, setBoardShake] = useState<boolean>(false);

  // Dino spectator state
  const [dinoMood, setDinoMood] = useState<DinoMood>('idle');
  const [dinoMessage, setDinoMessage] = useState<string>(
    'Кликни по любой клетке — первый ход всегда безопасен!'
  );
  const [lookPos, setLookPos] = useState<{ x: number; y: number }>({ x: 0, y: 0.35 });
  const [pressedCells, setPressedCells] = useState<Set<string>>(() => new Set());

  // Server run session & submission state
  const sessionTokenRef = useRef<string | null>(null);
  const sessionPromiseRef = useRef<Promise<string | null> | null>(null);
  const sessionStartedAtRef = useRef<number>(0);
  const sessionGenerationRef = useRef<number>(0);
  const runStartMsRef = useRef<number>(0);
  const submittedRef = useRef<boolean>(false);
  const moodTimeoutRef = useRef<number | null>(null);
  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const moveCounterRef = useRef<number>(0);
  const submittingRef = useRef<boolean>(false);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [runResult, setRunResult] = useState<MiniGameRunResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionStartError, setSessionStartError] = useState<string | null>(null);

  const clearMoodTimer = useCallback(() => {
    if (moodTimeoutRef.current !== null) {
      window.clearTimeout(moodTimeoutRef.current);
      moodTimeoutRef.current = null;
    }
  }, []);

  const triggerTemporaryMood = useCallback(
    (mood: DinoMood, msg: string, durationMs: number) => {
      clearMoodTimer();
      setDinoMood(mood);
      setDinoMessage(msg);
      moodTimeoutRef.current = window.setTimeout(() => {
        setDinoMood((current) => (current === mood ? 'watching' : current));
        moodTimeoutRef.current = null;
      }, durationMs);
    },
    [clearMoodTimer]
  );

  // Reset board whenever difficulty changes or user restarts
  const startNewGame = useCallback(
    (nextDifficultyId?: MinesweeperDifficultyId) => {
      if (submittingRef.current) return;
      clearMoodTimer();
      sessionGenerationRef.current += 1;
      onCancelSession?.();
      const targetId = nextDifficultyId ?? difficultyId;
      const cfg = MINESWEEPER_DIFFICULTIES[targetId];
      if (nextDifficultyId && nextDifficultyId !== difficultyId) {
        setDifficultyId(nextDifficultyId);
      }
      setBoard(createEmptyBoard(cfg.rows, cfg.cols));
      setPhase('READY');
      setScore(0);
      setElapsedSec(0);
      setBoardShake(false);
      setPressedCells(new Set());
      setRunResult(null);
      setSubmitError(null);
      setSessionStartError(null);
      setSubmitting(false);
      setDinoMood('idle');
      setDinoMessage('Кликни по любой клетке — первый ход всегда безопасен!');
      sessionTokenRef.current = null;
      sessionPromiseRef.current = null;
      sessionStartedAtRef.current = 0;
      runStartMsRef.current = 0;
      submittedRef.current = false;
      moveCounterRef.current = 0;
    },
    [clearMoodTimer, difficultyId, onCancelSession]
  );

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      clearMoodTimer();
    };
  }, [clearMoodTimer]);

  // Game clock ticking once per second while PLAYING
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const id = window.setInterval(() => {
      if (runStartMsRef.current > 0) {
        setElapsedSec(Math.floor((Date.now() - runStartMsRef.current) / 1000));
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [phase]);

  // Release pressed preview if mouseup happens outside the board
  useEffect(() => {
    const handleGlobalMouseUp = () => {
      setPressedCells((prev) => (prev.size > 0 ? new Set() : prev));
      setDinoMood((current) => (current === 'suspense' ? 'watching' : current));
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      saveMinesweeperMuted(next);
      return next;
    });
  }, []);

  // Keyboard shortcuts tailored for desktop players
  useEffect(() => {
    if (!isDesktopViewport) return;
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

      if (e.code === 'KeyR') {
        e.preventDefault();
        startNewGame();
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
      } else if (phase !== 'PLAYING') {
        if (e.key === '1') startNewGame('beginner');
        else if (e.key === '2') startNewGame('intermediate');
        else if (e.key === '3') startNewGame('expert');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleMute, isDesktopViewport, phase, startNewGame]);

  const ensureSessionStarted = useCallback(
    (currentScore: number) => {
      if (sessionTokenRef.current) {
        return Promise.resolve(sessionTokenRef.current);
      }
      if (sessionPromiseRef.current) {
        return sessionPromiseRef.current;
      }
      // Never start a fresh session once score has already been accrued
      if (currentScore > 0) {
        return Promise.resolve(null);
      }
      setSessionStartError(null);
      const generation = sessionGenerationRef.current;
      const promise = onStartSession()
        .then((token) => {
          if (generation !== sessionGenerationRef.current) {
            return null;
          }
          sessionTokenRef.current = token;
          sessionStartedAtRef.current = Date.now();
          setSessionStartError(null);
          return token;
        })
        .catch(() => {
          if (generation === sessionGenerationRef.current) {
            sessionPromiseRef.current = null;
            setSessionStartError(
              'Не удалось открыть игровую сессию. Повторите попытку до набора очков или начните новую партию.'
            );
          }
          return null;
        });
      sessionPromiseRef.current = promise;
      return promise;
    },
    [onStartSession]
  );

  const finalizeAndSubmitRun = useCallback(
    async (finalScore: number, durationMs: number) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      if (!config.enabled || finalScore <= 0) return;

      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      try {
        const token =
          sessionTokenRef.current ??
          (sessionPromiseRef.current ? await sessionPromiseRef.current : null);
        if (!token) {
          setSubmitError(
            'Игровая сессия не была открыта на старте партии — результат не сохранён.'
          );
          return;
        }
        const result = await onSubmitRun({
          session_token: token,
          score: finalScore,
          duration_ms: Math.max(0, Math.floor(durationMs)),
        });
        setRunResult(result);
      } catch (err) {
        setSubmitError(
          err instanceof Error && err.message
            ? err.message
            : 'Не удалось сохранить результат партии.'
        );
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [config.enabled, onSubmitRun]
  );

  const handleBoardOutcome = useCallback(
    (
      outcome: ReturnType<typeof revealCellsAt>,
      previousScore: number,
      startedAtMs: number
    ) => {
      setBoard(outcome.board);

      if (outcome.hitMine) {
        clearMoodTimer();
        playMineExplosionSound(muted);
        setPhase('LOST');
        setBoardShake(true);
        window.setTimeout(() => setBoardShake(false), 360);

        const keptScore = Math.floor(previousScore * 0.5);
        setScore(keptScore);
        setDinoMood('exploded');
        setDinoMessage('БАБАХ! Мои чешуйки... Кликни по мне, чтобы начать заново!');

        const durationMs = startedAtMs > 0 ? Date.now() - startedAtMs : 0;
        const sessionElapsedMs =
          sessionStartedAtRef.current > 0 ? Date.now() - sessionStartedAtRef.current : 0;
        if (durationMs < 2000 || sessionElapsedMs < 2000) {
          sessionGenerationRef.current += 1;
          submittedRef.current = true;
          sessionTokenRef.current = null;
          sessionPromiseRef.current = null;
          sessionStartedAtRef.current = 0;
          onCancelSession?.();
          return;
        }
        void finalizeAndSubmitRun(keptScore, durationMs);
        return;
      }

      const nextBaseScore = previousScore + outcome.pointsEarned;

      if (outcome.won) {
        clearMoodTimer();
        const durationMs = startedAtMs > 0 ? Date.now() - startedAtMs : 1000;
        const clearSeconds = Math.max(1, Math.round(durationMs / 1000));
        setElapsedSec(clearSeconds);
        const bonus = calculateVictoryBonus(difficulty, clearSeconds);
        const finalScore = nextBaseScore + bonus;
        setScore(finalScore);
        setPhase('WON');
        playVictorySound(muted);
        setDinoMood('victory');
        setDinoMessage(
          `ПОБЕДА за ${formatTimer(clearSeconds)}! Сапёр высшего класса (+${bonus} бонус)!`
        );
        void finalizeAndSubmitRun(finalScore, durationMs);
        return;
      }

      setScore(nextBaseScore);
      moveCounterRef.current += 1;

      if (outcome.maxAdjacentRevealed >= 4) {
        playDangerClusterSound(muted);
        const n = outcome.maxAdjacentRevealed;
        triggerTemporaryMood(
          'sweating',
          n >= 6
            ? `КОШМАР! Вокруг сразу ${n} бомб — не дрогни!`
            : `Ого! Целых ${n} бомб рядом — динозаврик уже потеет!`,
          2800
        );
      } else if (outcome.newlyRevealedCount >= 14) {
        playRevealSound(muted, outcome.newlyRevealedCount);
        triggerTemporaryMood(
          'impressed',
          `Вот это зачистка! Открыто сразу ${outcome.newlyRevealedCount} клеток!`,
          2000
        );
      } else if (outcome.newlyRevealedCount > 0) {
        playRevealSound(muted, outcome.newlyRevealedCount);
        // Check if player uncovered many high-density cells or is near the finale
        const stats = countBoardStats(outcome.board);
        const remainingSafe = stats.totalCells - stats.minesCount - stats.revealedSafe;
        if (remainingSafe > 0 && remainingSafe <= 5) {
          triggerTemporaryMood(
            'sweating',
            `Осталось всего ${remainingSafe} безопасных клеток! Держи нервы в кулаке!`,
            2600
          );
        } else if (moveCounterRef.current % 5 === 0) {
          const quote = WATCHING_QUOTES[moveCounterRef.current % WATCHING_QUOTES.length];
          setDinoMood('watching');
          setDinoMessage(quote);
        } else if (dinoMood === 'idle') {
          setDinoMood('watching');
          setDinoMessage('Слежу за каждым кликом...');
        }
      }
    },
    [
      clearMoodTimer,
      difficulty,
      dinoMood,
      finalizeAndSubmitRun,
      muted,
      onCancelSession,
      triggerTemporaryMood,
    ]
  );

  const handleCellLeftClick = (row: number, col: number) => {
    if (phase === 'WON' || phase === 'LOST') return;
    const cell = board[row]?.[col];
    if (!cell) return;

    // Clicking an already revealed number performs fast desktop chording
    if (cell.isRevealed) {
      if (phase !== 'PLAYING' || cell.adjacentMines <= 0) return;
      const chordOutcome = chordCellAt(board, row, col, difficulty);
      if (chordOutcome) {
        handleBoardOutcome(chordOutcome, score, runStartMsRef.current);
      }
      return;
    }

    if (cell.isFlagged) return;

    let workingBoard = board;
    let startedAt = runStartMsRef.current;

    if (phase === 'READY') {
      workingBoard = placeMinesOnBoard(board, difficulty.mines, row, col);
      startedAt = Date.now();
      runStartMsRef.current = startedAt;
      setPhase('PLAYING');
      setElapsedSec(0);
      if (config.enabled) {
        void ensureSessionStarted(0);
      }
    }

    const outcome = revealCellsAt(workingBoard, [[row, col]], difficulty);
    handleBoardOutcome(outcome, score, startedAt);
  };

  const handleCellRightClick = (e: React.MouseEvent, row: number, col: number) => {
    e.preventDefault();
    if (phase !== 'PLAYING') return;
    const cell = board[row]?.[col];
    if (!cell || cell.isRevealed) return;

    const wasFlagged = cell.isFlagged;
    const nextBoard = toggleFlagAt(board, row, col);
    setBoard(nextBoard);
    playFlagSound(muted, !wasFlagged);

    // Count how many flags are placed around any adjacent revealed cell
    if (!wasFlagged && phase === 'PLAYING') {
      const stats = countBoardStats(nextBoard);
      if (stats.flaggedCount >= Math.floor(difficulty.mines * 0.75) && dinoMood === 'watching') {
        setDinoMessage('Почти все мины отмечены — отлично идёшь!');
      }
    }
  };

  const handleCellMouseDown = (e: React.MouseEvent, row: number, col: number) => {
    if (phase === 'WON' || phase === 'LOST') return;
    const cell = board[row]?.[col];
    if (!cell) return;

    // Middle click immediately previews / executes chord on mouseup
    if (e.button === 1) {
      e.preventDefault();
      if (cell.isRevealed && cell.adjacentMines > 0) {
        const preview = new Set<string>();
        for (const [nr, nc] of getNeighbors(difficulty.rows, difficulty.cols, row, col)) {
          const n = board[nr][nc];
          if (!n.isRevealed && !n.isFlagged) {
            preview.add(`${nr},${nc}`);
          }
        }
        setPressedCells(preview);
        if (preview.size > 0) {
          setDinoMood('suspense');
        }
      }
      return;
    }

    if (e.button === 0) {
      if (!cell.isRevealed && !cell.isFlagged) {
        setPressedCells(new Set([`${row},${col}`]));
        setDinoMood('suspense');
      } else if (cell.isRevealed && cell.adjacentMines > 0) {
        const preview = new Set<string>();
        for (const [nr, nc] of getNeighbors(difficulty.rows, difficulty.cols, row, col)) {
          const n = board[nr][nc];
          if (!n.isRevealed && !n.isFlagged) {
            preview.add(`${nr},${nc}`);
          }
        }
        setPressedCells(preview);
        if (preview.size > 0) {
          setDinoMood('suspense');
        }
      }
    }
  };

  const handleCellAuxClick = (e: React.MouseEvent, row: number, col: number) => {
    // Middle mouse button chord
    if (e.button !== 1) return;
    e.preventDefault();
    if (phase !== 'PLAYING') return;
    const chordOutcome = chordCellAt(board, row, col, difficulty);
    if (chordOutcome) {
      handleBoardOutcome(chordOutcome, score, runStartMsRef.current);
    }
  };

  const handleBoardPointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = boardContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setLookPos({ x: nx, y: Math.max(-0.5, ny) });
  };

  const boardStats = useMemo(() => countBoardStats(board), [board]);
  const minesRemaining = difficulty.mines - boardStats.flaggedCount;
  const totalSafeCells = difficulty.rows * difficulty.cols - difficulty.mines;
  const progressPercent =
    totalSafeCells > 0 ? Math.round((boardStats.revealedSafe / totalSafeCells) * 100) : 0;

  const rewardPreview = useMemo(
    () => calculateMiniGameReward(score, config, progress.earned_today),
    [config, progress.earned_today, score]
  );

  // Explicit desktop-only fallback if viewport is below 1024px
  if (!isDesktopViewport) {
    return (
      <div className="rounded-xl border border-white/15 bg-[#141419]/60 backdrop-blur-md p-8 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-xl border border-[#D4A853]/35 bg-[#D4A853]/10 flex items-center justify-center text-[#D4A853]">
          <Monitor className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
            Дино-Сапёр доступен только на ПК
          </h2>
          <p className="text-sm text-[#9A968E] max-w-md mx-auto leading-relaxed">
            Для комфортного управления мышью (ЛКМ — открыть, ПКМ — флажок, СКМ — быстрый аккорд) и
            полного поля Профи 30×16 откройте эту игру на компьютере с экраном от 1024px.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/15 bg-[#12131A]/85 backdrop-blur-md overflow-hidden shadow-2xl">
      {/* Top Bar: Difficulty Switcher + Numeric Telemetry + Audio/Reset */}
      <div className="h-[100px] lg:h-[60px] px-3 sm:px-5 py-2 lg:py-0 border-b border-white/[0.08] bg-[#0D0E14]/90 flex flex-col justify-between lg:flex-row lg:items-center lg:justify-between gap-2 lg:gap-4 overflow-hidden">
        {/* Difficulty segmented control */}
        <div className="grid grid-cols-3 lg:flex items-center gap-1 p-1 rounded-lg bg-[#191B24] border border-white/[0.08] w-full lg:w-auto shrink-0">
          {DIFFICULTY_LIST.map((id, idx) => {
            const opt = MINESWEEPER_DIFFICULTIES[id];
            const active = id === difficultyId;
            return (
              <button
                key={id}
                type="button"
                disabled={submitting}
                onClick={() => startNewGame(id)}
                className={`px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer disabled:opacity-45 text-center ${
                  active
                    ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                    : 'text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                {opt.label}{' '}
                <span
                  className={`hidden sm:inline font-mono ${
                    active ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
                  }`}
                >
                  ({opt.cols}×{opt.rows})
                </span>
                <span className="sr-only">Клавиша {idx + 1}</span>
              </button>
            );
          })}
        </div>

        {/* Clean tabular HUD strip */}
        <div className="h-9 flex items-center justify-between lg:justify-end gap-2 sm:gap-4 text-xs min-w-0">
          <div className="grid grid-cols-4 lg:flex lg:items-center gap-2 sm:gap-4 flex-1 lg:flex-none min-w-0">
            <div className="flex items-center gap-1 min-w-0" title="Осталось отметить мин">
              <Bomb className="w-3.5 h-3.5 text-red-400 shrink-0" />
              <span className="hidden xl:inline text-[#9A968E]">Мины:</span>
              <span
                className={`font-mono font-bold tabular-nums text-xs sm:text-sm truncate ${
                  minesRemaining < 0 ? 'text-red-400' : 'text-[#F5F3EE]'
                }`}
              >
                {minesRemaining}
              </span>
            </div>

            <div className="flex items-center gap-1 min-w-0" title="Время партии">
              <Clock className="w-3.5 h-3.5 text-[#9A968E] shrink-0" />
              <span className="font-mono font-semibold tabular-nums text-xs sm:text-sm text-[#F5F3EE] truncate">
                {formatTimer(elapsedSec)}
              </span>
            </div>

            <div className="flex items-center gap-1 min-w-0" title="Текущие очки">
              <Trophy className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
              <span className="font-mono font-bold tabular-nums text-xs sm:text-sm text-[#D4A853] truncate">
                {score.toLocaleString('ru-RU')}
              </span>
            </div>

            <div className="flex items-center gap-1 min-w-0" title="Прогноз награды за партию">
              <Coins className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
              <span className="font-mono font-semibold tabular-nums text-xs sm:text-sm text-[#FCE199] truncate">
                +{rewardPreview.coins_awarded} Е
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pl-2 border-l border-white/[0.08] shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={() => startNewGame()}
              title="Новая партия (R)"
              aria-label="Новая партия"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-white/12 bg-[#191B24] text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Заново</span>
            </button>
          </div>
        </div>
      </div>

      {sessionStartError && phase === 'PLAYING' && (
        <div
          role="alert"
          className="px-5 py-2.5 border-b border-[#F59E0B]/30 bg-[#F59E0B]/10 text-xs text-[#FDE68A] flex items-center justify-between gap-3"
        >
          <span>{sessionStartError}</span>
          {score === 0 && (
            <button
              type="button"
              onClick={() => void ensureSessionStarted(0)}
              className="px-2.5 py-1 rounded-md border border-[#F59E0B]/50 bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 text-[#FEF3C7] font-semibold whitespace-nowrap cursor-pointer"
            >
              Повторить
            </button>
          )}
        </div>
      )}

      {/* Dino Spectator Gallery Bar */}
      <div className="px-5 py-3.5 border-b border-white/[0.08] bg-gradient-to-r from-[#141720]/90 via-[#12131A]/90 to-[#141620]/90 flex items-center justify-between gap-6">
        <DinoSpectator
          mood={dinoMood}
          message={dinoMessage}
          lookX={lookPos.x}
          lookY={lookPos.y}
          onResetClick={() => startNewGame()}
        />

        {/* Progress & Result summary on the right (never obscures the minefield) */}
        <div className="shrink-0 flex items-center gap-4">
          {phase === 'WON' || phase === 'LOST' ? (
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p
                  className={`text-sm font-semibold ${
                    phase === 'WON' ? 'text-[#FCE199]' : 'text-red-400'
                  }`}
                >
                  {phase === 'WON' ? 'Поле разминировано!' : 'Подрыв на мине'}
                </p>
                <p
                  className={`text-xs font-mono tabular-nums mt-0.5 ${
                    submitError ? 'text-[#FCA5A5] font-sans' : 'text-[#9A968E]'
                  }`}
                >
                  {submitting
                    ? 'Сохраняем результат...'
                    : submitError
                      ? submitError
                      : runResult
                        ? `Счёт: ${runResult.score.toLocaleString('ru-RU')} · +${runResult.coins_awarded} Е${
                            runResult.is_new_best ? ' · Новый рекорд!' : ''
                          }`
                        : `Счёт: ${score.toLocaleString('ru-RU')} · Открыто ${progressPercent}%`}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => startNewGame()}
                className="px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Играть снова
              </button>
            </div>
          ) : (
            <div className="text-right space-y-1.5 min-w-[160px]">
              <div className="flex items-center justify-between text-[11px] text-[#9A968E] font-mono tabular-nums">
                <span>Зачистка поля</span>
                <span className="text-[#F5F3EE] font-semibold">{progressPercent}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-[#D4A853] transition-transform duration-200 origin-left"
                  style={{ transform: `scaleX(${progressPercent / 100})` }}
                />
              </div>
              <p className="text-[11px] text-[#68655F] font-mono tabular-nums">
                {boardStats.revealedSafe}/{totalSafeCells} клеток · {difficulty.shortLabel}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Main Minefield Stage */}
      <div
        ref={boardContainerRef}
        onMouseMove={handleBoardPointerMove}
        onContextMenu={(e) => e.preventDefault()}
        className="p-5 sm:p-6 bg-[#0B0C11] flex flex-col items-center justify-center overflow-x-auto select-none"
      >
        <div
          className={`inline-grid rounded-xl p-2 bg-[#161822] border border-white/[0.1] shadow-[inset_0_2px_12px_rgba(0,0,0,0.65)] transition-transform duration-150 ${
            boardShake ? 'translate-x-1 -translate-y-0.5' : ''
          }`}
          style={{
            gridTemplateColumns: `repeat(${difficulty.cols}, ${difficulty.cellSizePx}px)`,
            gap: '2px',
          }}
          role="grid"
          aria-label={`Игровое поле Сапёр ${difficulty.cols} на ${difficulty.rows}`}
        >
          {board.map((row) =>
            row.map((cell) => {
              const coordKey = `${cell.row},${cell.col}`;
              const isPressed = pressedCells.has(coordKey);
              const numColor = NUMBER_COLORS[cell.adjacentMines] ?? 'text-[#F5F3EE]';
              const isHighDanger = cell.isRevealed && !cell.isMine && cell.adjacentMines >= 4;

              const isConfirmedMineFlag =
                (phase === 'LOST' || phase === 'WON') && cell.isMine && cell.isFlagged;

              let cellClasses =
                'relative flex items-center justify-center rounded-[5px] font-mono font-bold tabular-nums select-none transition-[background-color,transform] duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]';

              if (cell.isRevealed) {
                if (cell.isExploded) {
                  cellClasses +=
                    ' bg-red-600/85 border border-red-300/70 text-white shadow-[inset_0_0_12px_rgba(0,0,0,0.45)]';
                } else if (cell.isMine) {
                  cellClasses += ' bg-[#1F1519] border border-red-500/25 text-red-300';
                } else if (isHighDanger) {
                  cellClasses +=
                    ' bg-[#17141F] border border-orange-400/25';
                } else {
                  cellClasses += ' bg-[#101218] border border-white/[0.04]';
                }
              } else if (cell.isWrongFlag) {
                cellClasses += ' bg-red-950/70 border border-red-400/45';
              } else if (isConfirmedMineFlag) {
                cellClasses += ' bg-emerald-950/65 border border-emerald-400/50';
              } else if (isPressed) {
                cellClasses += ' bg-[#181A24] border border-[#D4A853]/35 scale-[0.95]';
              } else {
                cellClasses +=
                  ' bg-[#252836] hover:bg-[#2E3244] border-t border-l border-white/[0.15] border-r border-b border-black/55 cursor-pointer';
              }

              return (
                <button
                  key={coordKey}
                  type="button"
                  role="gridcell"
                  title={
                    cell.isWrongFlag
                      ? 'Ошибочный флаг — мины здесь не было'
                      : isConfirmedMineFlag
                        ? 'Верный флаг — здесь была мина'
                        : undefined
                  }
                  aria-label={
                    cell.isRevealed
                      ? cell.isMine
                        ? 'Мина'
                        : cell.adjacentMines > 0
                          ? `Открыто: ${cell.adjacentMines}`
                          : 'Пустая клетка'
                      : cell.isWrongFlag
                        ? 'Ошибочный флаг'
                        : isConfirmedMineFlag
                          ? 'Обезвреженная мина'
                          : cell.isFlagged
                            ? 'Флажок'
                            : 'Закрытая клетка'
                  }
                  onClick={() => handleCellLeftClick(cell.row, cell.col)}
                  onContextMenu={(e) => handleCellRightClick(e, cell.row, cell.col)}
                  onMouseDown={(e) => handleCellMouseDown(e, cell.row, cell.col)}
                  onAuxClick={(e) => handleCellAuxClick(e, cell.row, cell.col)}
                  style={{
                    width: `${difficulty.cellSizePx}px`,
                    height: `${difficulty.cellSizePx}px`,
                    fontSize: difficulty.cellSizePx >= 40 ? '18px' : '15px',
                  }}
                  className={cellClasses}
                >
                  {cell.isRevealed ? (
                    cell.isMine ? (
                      <Bomb
                        className={
                          cell.isExploded
                            ? 'w-5 h-5 text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]'
                            : 'w-4 h-4 text-red-300'
                        }
                      />
                    ) : cell.adjacentMines > 0 ? (
                      <span className={numColor}>{cell.adjacentMines}</span>
                    ) : null
                  ) : cell.isWrongFlag ? (
                    <span className="relative inline-flex items-center justify-center">
                      <Flag className="w-4 h-4 text-red-300/60" />
                      <span className="absolute w-5 h-[2px] bg-red-400 rotate-45" />
                    </span>
                  ) : isConfirmedMineFlag ? (
                    <span className="relative inline-flex items-center justify-center">
                      <Bomb className="w-4 h-4 text-emerald-300/90" />
                      <Flag className="w-2.5 h-2.5 text-emerald-200 fill-emerald-400 absolute -top-1 -right-1.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
                    </span>
                  ) : cell.isFlagged ? (
                    <Flag className="w-4 h-4 text-red-400 fill-red-500/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]" />
                  ) : null}
                </button>
              );
            })
          )}
        </div>

        {/* Concise desktop control footer legend */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[11px] text-[#9A968E]">
          <span>
            <strong className="text-[#D4D0C8] font-medium">ЛКМ</strong> — открыть клетку
          </span>
          <span aria-hidden="true" className="text-[#68655F]">
            ·
          </span>
          <span>
            <strong className="text-[#D4D0C8] font-medium">ПКМ</strong> — поставить / снять флаг
          </span>
          <span aria-hidden="true" className="text-[#68655F]">
            ·
          </span>
          <span>
            <strong className="text-[#D4D0C8] font-medium">СКМ или ЛКМ по цифре</strong> — быстрое
            раскрытие соседей
          </span>
          <span aria-hidden="true" className="text-[#68655F]">
            ·
          </span>
          <span>
            <strong className="text-[#D4D0C8] font-medium">R</strong> — новая игра
          </span>
        </div>
      </div>
    </div>
  );
}
