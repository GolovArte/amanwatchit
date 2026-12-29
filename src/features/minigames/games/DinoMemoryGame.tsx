import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Coins,
  Lightbulb,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { calculateMiniGameReward, type MiniGameRunResultDTO } from '../../../types';
import {
  captureSessionPromise,
  resolveSessionToken,
  type MiniGameComponentProps,
  type SessionTokenResult,
} from '../registry';
import {
  loadMemoryMuted,
  playFlipSound,
  playHintSound,
  playMatchSound,
  playMismatchSound,
  playVictorySound,
  saveMemoryMuted,
} from './memory/audio';
import {
  applyHintPenalty,
  calculateFinalScoreBreakdown,
  clearMismatchedOpenCards,
  createMemoryGame,
  findHintPairIndices,
  flipMemoryCard,
  isMemoryGameWon,
} from './memory/engine';
import {
  ALL_MEMORY_IMAGES,
  DINO_SPECIES_BY_ID,
  MEMORY_CARD_BACK_IMAGE,
} from './memory/species';
import {
  MEMORY_DIFFICULTIES,
  MEMORY_DIFFICULTY_ORDER,
  type DinoMemorySpecies,
  type MemoryDifficultyId,
  type MemoryGameState,
  type MemoryPhase,
  type MemoryScoreBreakdown,
} from './memory/types';

const MISMATCH_CLOSE_DELAY_MS = 680;
const HINT_DURATION_MS = 1650;
const MAX_HINTS_PER_ROUND = 2;

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatCoinsWord(n: number): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 19) return 'е-баллов';
  if (last === 1) return 'е-балл';
  if (last >= 2 && last <= 4) return 'е-балла';
  return 'е-баллов';
}

interface MemoryCardTileProps {
  species: DinoMemorySpecies;
  index: number;
  isFlipped: boolean;
  isMatched: boolean;
  isMismatch: boolean;
  isHinted: boolean;
  isJustMatched: boolean;
  compact: boolean;
  disabled: boolean;
  buttonRef: (el: HTMLButtonElement | null) => void;
  onFlip: (index: number) => void;
  onKeyNav: (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => void;
}

const MemoryCardTile = React.memo(function MemoryCardTile({
  species,
  index,
  isFlipped,
  isMatched,
  isMismatch,
  isHinted,
  isJustMatched,
  compact,
  disabled,
  buttonRef,
  onFlip,
  onKeyNav,
}: MemoryCardTileProps) {
  const [imgError, setImgError] = useState(false);
  const [backImgError, setBackImgError] = useState(false);

  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      onClick={() => onFlip(index)}
      onKeyDown={(e) => onKeyNav(e, index)}
      aria-label={
        isFlipped || isMatched
          ? `${species.name}${isMatched ? ' — пара найдена' : ''}`
          : `Закрытая карта ${index + 1}`
      }
      aria-pressed={isFlipped || isMatched}
      className={`memory-card-scene group relative block w-full aspect-[3/4] rounded-xl text-left select-none transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0C1D16] ${
        !isFlipped && !isMatched && !disabled
          ? 'cursor-pointer hover:-translate-y-0.5 active:scale-[0.98]'
          : isMatched
            ? 'cursor-default'
            : 'cursor-pointer'
      }`}
    >
      <div
        className={`memory-card-inner ${isFlipped || isMatched ? 'is-flipped' : ''} ${
          isJustMatched ? 'is-just-matched' : ''
        }`}
      >
        {/* Card Back (Emerald Velvet & Golden Fossil Footprint) */}
        <div
          className={`memory-card-face rounded-xl overflow-hidden border transition-shadow duration-200 bg-[#0B231B] ${
            isHinted
              ? 'border-[#F59E0B] ring-2 ring-[#F59E0B] shadow-[0_0_24px_rgba(245,158,11,0.58)]'
              : 'border-[#D4A853]/45 group-hover:border-[#D4A853]/85 shadow-[0_6px_16px_rgba(0,0,0,0.45)]'
          }`}
        >
          {!backImgError ? (
            <img
              src={MEMORY_CARD_BACK_IMAGE}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              draggable={false}
              decoding="async"
              onError={() => setBackImgError(true)}
              className="w-full h-full object-cover object-center scale-[1.15] pointer-events-none select-none transition-transform duration-200 group-hover:scale-[1.18]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#103025] to-[#081A14] p-2">
              <div className="w-full h-full rounded-lg border border-[#D4A853]/40 flex items-center justify-center">
                <span className="font-display text-xl text-[#D4A853]/80">?</span>
              </div>
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-t from-black/25 via-transparent to-white/[0.06]"
          />
          {isHinted && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-xl bg-[#F59E0B]/15"
            />
          )}
        </div>

        {/* Card Front (Naturalist Parchment & Watercolor Dinosaur) */}
        <div
          className={`memory-card-face memory-card-front rounded-xl overflow-hidden border bg-[#F9F5ED] flex flex-col transition-shadow duration-200 ${
            isMatched
              ? 'border-[#D4A853] ring-1 ring-[#D4A853]/65 shadow-[0_0_18px_rgba(212,168,83,0.28)]'
              : isMismatch
                ? 'border-[#EF4444] ring-2 ring-[#EF4444]/75 shadow-[0_0_18px_rgba(239,68,68,0.35)]'
                : isHinted
                  ? 'border-[#F59E0B] ring-2 ring-[#F59E0B] shadow-[0_0_20px_rgba(245,158,11,0.5)]'
                  : 'border-[#D8D0C0] shadow-[0_8px_20px_rgba(0,0,0,0.42)]'
          }`}
        >
          {/* Matched check icon (non-hue-only affordance) */}
          {isMatched && (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 z-10 w-5 h-5 rounded-full bg-[#10291F]/90 border border-[#D4A853]/80 flex items-center justify-center text-[#E5BC6B]"
            >
              <Check className="w-3 h-3 stroke-[2.6]" />
            </span>
          )}

          {/* Dinosaur Watercolor Medallion */}
          <div className="relative flex-1 min-h-0 flex items-center justify-center px-1.5 pt-1.5">
            {!imgError ? (
              <img
                src={species.imageUrl}
                alt={species.name}
                referrerPolicy="no-referrer"
                draggable={false}
                decoding="async"
                onError={() => setImgError(true)}
                style={{
                  maskImage:
                    'linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 7%, black 93%, transparent 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 7%, black 93%, transparent 100%)',
                  maskComposite: 'intersect',
                  WebkitMaskComposite: 'source-in',
                }}
                className="w-full h-full object-contain scale-[1.08] pointer-events-none select-none"
              />
            ) : (
              <div
                className="w-4/5 aspect-square rounded-full flex items-center justify-center border border-[#D4A853]/40"
                style={{ backgroundColor: `${species.accentHex}22` }}
              >
                <span className="font-display text-lg font-semibold text-[#1D1D24]">
                  {species.name.slice(0, 2)}
                </span>
              </div>
            )}
          </div>

          {/* Species Nameplate */}
          <div
            className={`shrink-0 border-t border-[#E6DEC8] bg-[#F4EEE0]/95 text-center ${
              compact ? 'px-1 py-1' : 'px-1.5 py-1.5'
            }`}
          >
            <div
              className={`font-semibold text-[#1B1A17] leading-tight truncate ${
                compact ? 'text-[10px] sm:text-[11px]' : 'text-[11px] sm:text-xs'
              }`}
            >
              {species.name}
            </div>
            {!compact && (
              <div className="hidden sm:block text-[10px] text-[#6B6456] leading-tight truncate mt-0.5">
                {species.era}
              </div>
            )}
          </div>
        </div>
      </div>
    </button>
  );
});

export function DinoMemoryGame({
  config,
  progress,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const [difficulty, setDifficulty] = useState<MemoryDifficultyId>('medium');
  const [game, setGame] = useState<MemoryGameState>(() => createMemoryGame('medium'));
  const [phase, setPhase] = useState<MemoryPhase>('READY');
  useEffect(() => {
    if (phase === 'PLAYING' && game.score > 0) {
      onReportProgress?.(game.score, game.moves);
    }
  }, [phase, game.score, game.moves, onReportProgress]);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [muted, setMuted] = useState<boolean>(() => loadMemoryMuted());
  const [hintPair, setHintPair] = useState<[number, number] | null>(null);
  const [justMatchedPair, setJustMatchedPair] = useState<[number, number] | null>(null);
  const [lastDiscoveredId, setLastDiscoveredId] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [runResult, setRunResult] = useState<MiniGameRunResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionStartError, setSessionStartError] = useState<string | null>(null);
  const [finalBreakdown, setFinalBreakdown] = useState<MemoryScoreBreakdown | null>(null);

  const sessionPromiseRef = useRef<Promise<SessionTokenResult> | null>(null);
  const startedAtMsRef = useRef<number | null>(null);
  const submittedRef = useRef<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const mismatchTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const matchPopTimerRef = useRef<number | null>(null);
  const cardButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const mutedRef = useRef<boolean>(muted);
  mutedRef.current = muted;

  const diffCfg = MEMORY_DIFFICULTIES[difficulty];

  // Preload all dinosaur illustrations & bespoke card back so flips are instantaneous
  useEffect(() => {
    if (typeof window === 'undefined') return;
    for (const src of ALL_MEMORY_IMAGES) {
      const img = new window.Image();
      img.src = src;
    }
  }, []);

  // Clean up all timers on unmount
  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current !== null) window.clearTimeout(mismatchTimerRef.current);
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
      if (matchPopTimerRef.current !== null) window.clearTimeout(matchPopTimerRef.current);
    };
  }, []);

  // Live clock while playing
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const id = window.setInterval(() => {
      if (startedAtMsRef.current !== null) {
        setElapsedSec(Math.floor((Date.now() - startedAtMsRef.current) / 1000));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [phase]);

  const clearPendingTimers = useCallback(() => {
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    if (matchPopTimerRef.current !== null) {
      window.clearTimeout(matchPopTimerRef.current);
      matchPopTimerRef.current = null;
    }
  }, []);

  const ensureSessionStarted = useCallback(
    (currentScore: number) => {
      if (!config.enabled) return;
      if (startedAtMsRef.current === null) {
        startedAtMsRef.current = Date.now();
      }
      if (!sessionPromiseRef.current && currentScore === 0) {
        setSessionStartError(null);
        const wrapped = captureSessionPromise(onStartSession());
        sessionPromiseRef.current = wrapped;
        void wrapped.then((res) => {
          if (sessionPromiseRef.current !== wrapped) return;
          if (!res.ok) {
            sessionPromiseRef.current = null;
            setSessionStartError(
              'Не удалось открыть игровую сессию. Нажмите «Повторить» до набора очков или начните новую игру.'
            );
          } else {
            setSessionStartError(null);
          }
        });
      }
    },
    [config.enabled, onStartSession]
  );

  const submitVictoryRun = useCallback(
    async (breakdown: MemoryScoreBreakdown) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setFinalBreakdown(breakdown);
      setPhase('WON');

      if (!config.enabled || breakdown.totalScore <= 0) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      setSubmitError(null);

      try {
        const sessionToken = await resolveSessionToken(sessionPromiseRef.current);
        const durationMs =
          startedAtMsRef.current !== null ? Math.max(1000, Date.now() - startedAtMsRef.current) : 1000;
        const result = await onSubmitRun({
          session_token: sessionToken,
          score: breakdown.totalScore,
          duration_ms: durationMs,
        });
        setRunResult(result);
      } catch (err) {
        setSubmitError(
          err instanceof Error && err.message
            ? err.message
            : 'Не удалось сохранить результат. Попробуйте сыграть ещё раз.'
        );
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [config.enabled, onSubmitRun]
  );

  const startFreshDeal = useCallback(
    (nextDifficulty: MemoryDifficultyId) => {
      if (submittingRef.current) return;
      clearPendingTimers();
      onCancelSession?.();
      setDifficulty(nextDifficulty);
      setGame(createMemoryGame(nextDifficulty));
      setPhase('READY');
      setElapsedSec(0);
      setHintPair(null);
      setJustMatchedPair(null);
      setLastDiscoveredId(null);
      setRunResult(null);
      setSubmitError(null);
      setSessionStartError(null);
      setIsSubmitting(false);
      setFinalBreakdown(null);
      sessionPromiseRef.current = null;
      startedAtMsRef.current = null;
      submittedRef.current = false;
      cardButtonRefs.current = [];
    },
    [clearPendingTimers, onCancelSession]
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      saveMemoryMuted(next);
      return next;
    });
  }, []);

  const handleHint = useCallback(() => {
    if (!config.enabled || phase === 'WON') return;
    if (game.hintsUsed >= MAX_HINTS_PER_ROUND) return;
    const pair = findHintPairIndices(game);
    if (!pair) return;

    if (phase === 'READY') {
      ensureSessionStarted(game.score);
      setPhase('PLAYING');
    }

    setGame((prev) => applyHintPenalty(prev));
    setHintPair(pair);
    playHintSound(mutedRef.current);

    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    hintTimerRef.current = window.setTimeout(() => {
      setHintPair(null);
      hintTimerRef.current = null;
    }, HINT_DURATION_MS);
  }, [config.enabled, ensureSessionStarted, game, phase]);

  const handleFlipCard = useCallback(
    (index: number) => {
      if (!config.enabled || phase === 'WON') return;

      const currentCard = game.cards[index];
      if (!currentCard || currentCard.isMatched) return;
      if (game.openIndices.includes(index)) return;

      if (phase === 'READY') {
        ensureSessionStarted(game.score);
        setPhase('PLAYING');
      }

      // Cancel pending mismatch close timer if user quick-flips a third card
      if (mismatchTimerRef.current !== null) {
        window.clearTimeout(mismatchTimerRef.current);
        mismatchTimerRef.current = null;
      }

      const nextState = flipMemoryCard(game, index);
      if (nextState === game) return;

      // Clear hint highlight once user interacts with either hinted card
      if (hintPair && (hintPair[0] === index || hintPair[1] === index)) {
        setHintPair(null);
        if (hintTimerRef.current !== null) {
          window.clearTimeout(hintTimerRef.current);
          hintTimerRef.current = null;
        }
      }

      setGame(nextState);

      if (nextState.lastEvent?.type === 'match') {
        setLastDiscoveredId(nextState.lastEvent.speciesId);
        setJustMatchedPair(nextState.lastEvent.cardIndices);
        if (matchPopTimerRef.current !== null) {
          window.clearTimeout(matchPopTimerRef.current);
        }
        matchPopTimerRef.current = window.setTimeout(() => {
          setJustMatchedPair(null);
          matchPopTimerRef.current = null;
        }, 380);

        if (isMemoryGameWon(nextState)) {
          playVictorySound(mutedRef.current);
          const finalSec =
            startedAtMsRef.current !== null
              ? Math.max(1, Math.round((Date.now() - startedAtMsRef.current) / 1000))
              : Math.max(1, elapsedSec);
          setElapsedSec(finalSec);
          const breakdown = calculateFinalScoreBreakdown(nextState, finalSec);
          void submitVictoryRun(breakdown);
        } else {
          playMatchSound(mutedRef.current, nextState.streak);
        }
      } else if (nextState.lastEvent?.type === 'mismatch') {
        playMismatchSound(mutedRef.current);
        mismatchTimerRef.current = window.setTimeout(() => {
          setGame((prev) => clearMismatchedOpenCards(prev));
          mismatchTimerRef.current = null;
        }, MISMATCH_CLOSE_DELAY_MS);
      } else {
        playFlipSound(mutedRef.current);
      }
    },
    [
      config.enabled,
      elapsedSec,
      ensureSessionStarted,
      game,
      hintPair,
      phase,
      submitVictoryRun,
    ]
  );

  // Keyboard shortcut: R for new deal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'r' || e.key.toLowerCase() === 'к') {
        e.preventDefault();
        startFreshDeal(difficulty);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [difficulty, startFreshDeal]);

  const handleCardKeyNav = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      const cols = diffCfg.cols;
      const total = game.cards.length;
      let nextIdx: number | null = null;

      if (e.key === 'ArrowRight') nextIdx = (index + 1) % total;
      else if (e.key === 'ArrowLeft') nextIdx = (index - 1 + total) % total;
      else if (e.key === 'ArrowDown') nextIdx = index + cols < total ? index + cols : index % cols;
      else if (e.key === 'ArrowUp') {
        if (index - cols >= 0) {
          nextIdx = index - cols;
        } else {
          const col = index % cols;
          const lastRowStart = Math.floor((total - 1) / cols) * cols;
          nextIdx = Math.min(total - 1, lastRowStart + col);
        }
      }

      if (nextIdx !== null) {
        e.preventDefault();
        cardButtonRefs.current[nextIdx]?.focus();
      }
    },
    [diffCfg.cols, game.cards.length]
  );

  const displayedScore = finalBreakdown ? finalBreakdown.totalScore : game.score;

  const rewardPreview = useMemo(
    () => calculateMiniGameReward(displayedScore, config, progress.earned_today),
    [config, displayedScore, progress.earned_today]
  );

  const lastDiscoveredSpecies = lastDiscoveredId ? DINO_SPECIES_BY_ID[lastDiscoveredId] : null;
  const hintsRemaining = Math.max(0, MAX_HINTS_PER_ROUND - game.hintsUsed);
  const isMismatchShowing = game.openIndices.length === 2;

  const gridClasses =
    difficulty === 'hard'
      ? 'grid-cols-4 sm:grid-cols-6 max-w-[780px] gap-2 sm:gap-2.5'
      : difficulty === 'medium'
        ? 'grid-cols-4 max-w-[580px] gap-2.5 sm:gap-3.5'
        : 'grid-cols-3 sm:grid-cols-4 max-w-[560px] gap-2.5 sm:gap-3.5';

  return (
    <div className="space-y-4">
      {/* Compact Top Bar: Segmented Difficulty + Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Segmented difficulty selector */}
        <div
          role="group"
          aria-label="Сложность поля"
          className="inline-flex items-center gap-1 p-1 rounded-lg border border-white/[0.1] bg-[#141419]/80"
        >
          {MEMORY_DIFFICULTY_ORDER.map((diffId) => {
            const item = MEMORY_DIFFICULTIES[diffId];
            const active = difficulty === diffId;
            return (
              <button
                key={diffId}
                type="button"
                disabled={isSubmitting}
                onClick={() => startFreshDeal(diffId)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${
                  active
                    ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                    : 'text-[#B5B0A6] hover:text-[#F5F3EE] hover:bg-white/[0.06]'
                }`}
              >
                {item.label}{' '}
                <span className={active ? 'text-[#0B0B0E]/75' : 'text-[#78746C]'}>
                  {item.gridLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Utility controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!config.enabled || phase === 'WON' || hintsRemaining <= 0}
            onClick={handleHint}
            title={`Подсветить одну ненайденную пару (−${diffCfg.hintPenalty} очков)`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#141419]/80 text-xs font-medium text-[#E5BC6B] hover:bg-white/[0.08] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5 shrink-0" />
            <span>Подсказка</span>
            <span className="font-mono tabular-nums text-[#9A968E]">({hintsRemaining})</span>
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => startFreshDeal(difficulty)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#141419]/80 text-xs font-medium text-[#F5F3EE] hover:bg-white/[0.08] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Новая игра</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            title={muted ? 'Включить звук' : 'Выключить звук'}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/[0.12] bg-[#141419]/80 text-[#B5B0A6] hover:text-[#F5F3EE] hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Felt Paleontology Table Arena */}
      <div className="relative rounded-2xl border border-[#D4A853]/25 bg-[radial-gradient(ellipse_at_top,#163529_0%,#0D2119_58%,#081410_100%)] shadow-[0_20px_50px_rgba(0,0,0,0.55)] overflow-hidden">
        {/* Clean Unboxed HUD Strip (fixed height +30% so the board never jumps on score/streak changes) */}
        <div className="h-[96px] min-h-[96px] max-h-[96px] sm:h-[68px] sm:min-h-[68px] sm:max-h-[68px] px-3 sm:px-6 border-b border-[#D4A853]/15 bg-black/20 text-[11px] sm:text-sm leading-none flex flex-col justify-center sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4 overflow-hidden shrink-0">
          <div className="flex flex-nowrap items-center gap-x-3 sm:gap-x-4 min-w-0 whitespace-nowrap overflow-hidden">
            <div className="flex items-baseline gap-1 sm:gap-1.5 shrink-0">
              <span className="text-[#9AA8A1]">Очки</span>
              <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-base min-w-[5.5ch] inline-block">
                {displayedScore.toLocaleString('ru-RU')}
              </span>
            </div>

            <span aria-hidden="true" className="hidden sm:inline text-white/15 shrink-0">
              ·
            </span>

            <div className="flex items-baseline gap-1 sm:gap-1.5 shrink-0">
              <span className="text-[#9AA8A1]">Пары</span>
              <span className="font-mono font-semibold tabular-nums text-[#E5BC6B]">
                {game.matchedPairs}/{game.totalPairs}
              </span>
            </div>

            <span aria-hidden="true" className="hidden sm:inline text-white/15 shrink-0">
              ·
            </span>

            <div className="flex items-baseline gap-1 sm:gap-1.5 shrink-0">
              <span className="text-[#9AA8A1]">Ходы</span>
              <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] min-w-[3ch] inline-block">
                {game.moves}
              </span>
            </div>

            <span
              aria-hidden="true"
              className={`hidden sm:inline text-white/15 shrink-0 transition-opacity duration-150 ${
                game.streak >= 2 ? 'opacity-100' : 'opacity-0'
              }`}
            >
              ·
            </span>
            <div
              aria-hidden={game.streak < 2}
              className={`flex items-baseline gap-1 sm:gap-1.5 shrink-0 transition-opacity duration-150 ${
                game.streak >= 2 ? 'opacity-100' : 'opacity-0 pointer-events-none select-none'
              }`}
            >
              <span className="text-[#9AA8A1]">Серия</span>
              <span className="font-mono font-semibold tabular-nums text-[#34D399] min-w-[2.5ch] inline-block">
                ×{Math.max(2, game.streak)}
              </span>
            </div>
          </div>

          <div className="flex flex-nowrap items-center gap-3.5 sm:gap-4 shrink-0 whitespace-nowrap">
            <div className="flex items-baseline gap-1 sm:gap-1.5 shrink-0">
              <span className="text-[#9AA8A1]">Время</span>
              <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] min-w-[5ch] inline-block">
                {formatClock(elapsedSec)}
              </span>
            </div>

            {config.enabled && (
              <div className="flex items-center gap-1 sm:gap-1.5 text-[#D4A853] shrink-0">
                <Coins className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono font-semibold tabular-nums min-w-[6ch] inline-block">
                  +{rewardPreview.coins_awarded} Е
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Card Grid Stage */}
        <div className="px-4 sm:px-6 py-5 sm:py-7">
          {!config.enabled && (
            <div className="mb-4 rounded-lg border border-[#EF4444]/30 bg-[#1D1214]/70 px-4 py-2.5 text-xs text-[#FCA5A5]">
              Эта мини-игра временно отключена администратором.
            </div>
          )}
          {sessionStartError && phase === 'PLAYING' && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#FDE68A] flex items-center justify-between gap-3"
            >
              <span>{sessionStartError}</span>
              {game.score === 0 && (
                <button
                  type="button"
                  onClick={() => ensureSessionStarted(0)}
                  className="px-2.5 py-1 rounded-md border border-[#F59E0B]/50 bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 text-[#FEF3C7] font-semibold whitespace-nowrap cursor-pointer"
                >
                  Повторить
                </button>
              )}
            </div>
          )}
          {sessionStartError && phase === 'PLAYING' && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#FDE68A] flex items-center justify-between gap-3"
            >
              <span>{sessionStartError}</span>
              {game.score === 0 && (
                <button
                  type="button"
                  onClick={() => ensureSessionStarted(0)}
                  className="px-2.5 py-1 rounded-md border border-[#F59E0B]/50 bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 text-[#FEF3C7] font-semibold whitespace-nowrap cursor-pointer"
                >
                  Повторить
                </button>
              )}
            </div>
          )}

          <div
            role="grid"
            aria-label="Поле игры Найди пару с динозаврами"
            className={`grid mx-auto ${gridClasses}`}
          >
            {game.cards.map((card) => {
              const species = DINO_SPECIES_BY_ID[card.speciesId];
              const isOpen = game.openIndices.includes(card.index);
              const isMismatch = isMismatchShowing && isOpen;
              const isHinted =
                hintPair !== null && (hintPair[0] === card.index || hintPair[1] === card.index);
              const isJustMatched =
                justMatchedPair !== null &&
                (justMatchedPair[0] === card.index || justMatchedPair[1] === card.index);

              return (
                <MemoryCardTile
                  key={card.uid}
                  species={species}
                  index={card.index}
                  isFlipped={isOpen}
                  isMatched={card.isMatched}
                  isMismatch={isMismatch}
                  isHinted={isHinted}
                  isJustMatched={isJustMatched}
                  compact={difficulty === 'hard'}
                  disabled={!config.enabled || phase === 'WON'}
                  buttonRef={(el) => {
                    cardButtonRefs.current[card.index] = el;
                  }}
                  onFlip={handleFlipCard}
                  onKeyNav={handleCardKeyNav}
                />
              );
            })}
          </div>
        </div>

        {/* Quiet Paleontology Field Note Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-[#D4A853]/15 bg-black/25 min-h-[46px] flex items-center justify-between gap-4 text-xs">
          {lastDiscoveredSpecies ? (
            <p className="text-[#C8D0CC] leading-relaxed">
              <span className="font-semibold text-[#E5BC6B]">{lastDiscoveredSpecies.name}</span>
              <span className="mx-1.5 text-white/25" aria-hidden="true">
                ·
              </span>
              <span className="text-[#9AA8A1]">{lastDiscoveredSpecies.era}</span>
              <span className="mx-1.5 text-white/25" aria-hidden="true">
                —
              </span>
              <span>{lastDiscoveredSpecies.fact}</span>
            </p>
          ) : (
            <p className="text-[#9AA8A1]">
              Откройте любые две карточки, чтобы найти парных динозавров. Серии совпадений подряд
              увеличивают комбо-бонус.
            </p>
          )}
          <span className="hidden md:inline text-[#7D8C85] whitespace-nowrap shrink-0 tabular-nums">
            Рекорд: {progress.best_score.toLocaleString('ru-RU')}
          </span>
        </div>

        {/* Victory Summary Overlay */}
        {phase === 'WON' && finalBreakdown && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#07110D]/85 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-[#D4A853]/40 bg-[#121917] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.72)] space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#D4A853] font-medium">
                    Все {game.totalPairs} пар найдены · {diffCfg.label} ({diffCfg.gridLabel})
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-[#F5F3EE]">
                    Коллекция собрана
                  </h3>
                </div>
                <div className="w-10 h-10 rounded-xl border border-[#D4A853]/35 bg-[#D4A853]/10 flex items-center justify-center text-[#D4A853] shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
              </div>

              {/* Clean Tabular Breakdown */}
              <div className="space-y-2 border-y border-white/[0.08] py-4 text-sm">
                <div className="flex items-center justify-between text-[#B8C0BC]">
                  <span>Найденные пары ({game.totalPairs})</span>
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    +{finalBreakdown.matchPoints.toLocaleString('ru-RU')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#B8C0BC]">
                  <span>Комбо-серия (макс. ×{Math.max(1, game.bestStreak)})</span>
                  <span className="font-mono tabular-nums text-[#34D399]">
                    +{finalBreakdown.comboPoints.toLocaleString('ru-RU')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#B8C0BC]">
                  <span>Точность ({finalBreakdown.accuracyPercent}%)</span>
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    +{finalBreakdown.accuracyBonus.toLocaleString('ru-RU')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#B8C0BC]">
                  <span>Скорость ({formatClock(elapsedSec)})</span>
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    +{finalBreakdown.speedBonus.toLocaleString('ru-RU')}
                  </span>
                </div>
                {finalBreakdown.hintPenaltyTotal > 0 && (
                  <div className="flex items-center justify-between text-[#FCA5A5]">
                    <span>Подсказки ({game.hintsUsed})</span>
                    <span className="font-mono tabular-nums">
                      −{finalBreakdown.hintPenaltyTotal.toLocaleString('ru-RU')}
                    </span>
                  </div>
                )}
                <div className="pt-2 mt-2 border-t border-white/[0.08] flex items-baseline justify-between">
                  <span className="font-semibold text-[#F5F3EE]">Итоговый счёт</span>
                  <span className="font-mono text-xl font-bold tabular-nums text-[#E5BC6B]">
                    {finalBreakdown.totalScore.toLocaleString('ru-RU')}
                  </span>
                </div>
              </div>

              {/* Reward / Submission Status */}
              <div className="text-sm">
                {isSubmitting ? (
                  <p className="text-[#9AA8A1]">Сохраняем результат и начисляем е-баллы...</p>
                ) : submitError ? (
                  <p className="text-[#FCA5A5]">{submitError}</p>
                ) : runResult ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                    <span className="text-[#E5BC6B] font-semibold">
                      {runResult.coins_awarded > 0
                        ? `Начислено +${runResult.coins_awarded} ${formatCoinsWord(runResult.coins_awarded)}`
                        : runResult.capped_by_daily_limit
                          ? 'Дневной лимит е-баллов исчерпан'
                          : 'Результат сохранён'}
                    </span>
                    {runResult.is_new_best && (
                      <span className="text-[#34D399] font-medium">Новый личный рекорд</span>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => startFreshDeal(difficulty)}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  Сыграть ещё
                </button>
                {difficulty !== 'hard' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      startFreshDeal(difficulty === 'easy' ? 'medium' : 'hard')
                    }
                    className="px-4 py-2.5 rounded-lg border border-white/[0.15] hover:bg-white/[0.08] disabled:opacity-45 text-[#F5F3EE] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Сложнее ({difficulty === 'easy' ? '4×4' : '6×4'})
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
