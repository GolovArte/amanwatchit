import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Clock,
  Coins,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
} from 'lucide-react';
import { calculateMiniGameReward, type MiniGameRunResultDTO } from '../../../types';
import {
  captureSessionPromise,
  resolveSessionToken,
  type MiniGameComponentProps,
  type SessionTokenResult,
} from '../registry';
import {
  ALL_SOLITAIRE_CARD_IMAGES,
  SolitaireCardBack,
  SolitaireCardFace,
} from './solitaire/DinoCardArt';
import {
  SCORE_VICTORY_BONUS,
  calculateVictorySpeedBonus,
  canAutoComplete,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  createInitialGame,
  drawFromStock,
  findBestHintResult,
  getMovingCards,
  isGameWon,
  moveCards,
  stepAutoComplete,
  tryAutoMoveToFoundation,
  undoLastMove,
} from './solitaire/engine';
import {
  SUIT_LIST,
  SUIT_META,
  type PileLocation,
  type SolitaireCard,
  type SolitaireGameState,
  type SolitaireHint,
} from './solitaire/types';

type SolitairePhase = 'READY' | 'PLAYING' | 'WON' | 'FINISHED';

interface DragState {
  from: PileLocation;
  cards: SolitaireCard[];
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  offsetX: number;
  offsetY: number;
  cardWidth: number;
  cardHeight: number;
  isDragging: boolean;
}

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.min(5999, Math.floor(seconds)));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function isSameLocation(a: PileLocation | null, b: PileLocation | null): boolean {
  if (!a || !b || a.zone !== b.zone) return false;
  if (a.zone === 'waste' && b.zone === 'waste') return true;
  if (a.zone === 'foundation' && b.zone === 'foundation') return a.index === b.index;
  if (a.zone === 'tableau' && b.zone === 'tableau') {
    return a.col === b.col && a.cardIndex === b.cardIndex;
  }
  return false;
}

export function DinoSolitaireGame({
  config,
  progress,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const [game, setGame] = useState<SolitaireGameState>(() => createInitialGame());
  const [phase, setPhase] = useState<SolitairePhase>('READY');
  useEffect(() => {
    if (phase === 'PLAYING' && game.score > 0) {
      onReportProgress?.(game.score, game.moves);
    }
  }, [phase, game.score, game.moves, onReportProgress]);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [selected, setSelected] = useState<PileLocation | null>(null);
  const [hint, setHint] = useState<SolitaireHint | null>(null);
  const [stockHintPulse, setStockHintPulse] = useState<boolean>(false);
  const [noMovesNotice, setNoMovesNotice] = useState<boolean>(false);
  const [autoCompleting, setAutoCompleting] = useState<boolean>(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [runResult, setRunResult] = useState<MiniGameRunResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionStartError, setSessionStartError] = useState<string | null>(null);
  const [finalScoreDisplay, setFinalScoreDisplay] = useState<number>(0);
  const [victoryBonusDisplay, setVictoryBonusDisplay] = useState<number>(0);

  const sessionPromiseRef = useRef<Promise<SessionTokenResult> | null>(null);
  const startedAtMsRef = useRef<number | null>(null);
  const submittedRef = useRef<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const activeDragCleanupRef = useRef<(() => void) | null>(null);
  const lastTapRef = useRef<{ cardId: string; ts: number } | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const gameRef = useRef<SolitaireGameState>(game);
  gameRef.current = game;
  const elapsedRef = useRef<number>(elapsedSec);
  elapsedRef.current = elapsedSec;

  // Responsive card stacking offsets
  const [isNarrow, setIsNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const faceDownOffset = isNarrow ? 8 : 13;
  const faceUpOffset = isNarrow ? 22 : 30;

  // Game clock while actively playing
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const id = window.setInterval(() => {
      if (startedAtMsRef.current !== null) {
        setElapsedSec(Math.floor((Date.now() - startedAtMsRef.current) / 1000));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [phase]);

  // Preload custom card artwork & back so flips and drags render instantaneously
  useEffect(() => {
    if (typeof window === 'undefined') return;
    for (const src of ALL_SOLITAIRE_CARD_IMAGES) {
      const img = new window.Image();
      img.src = src;
    }
  }, []);

  // Clear hint timer and active global drag listeners on unmount
  useEffect(() => {
    return () => {
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  const ensureSessionStarted = useCallback(
    (currentScore: number) => {
      if (!config.enabled) return;
      if (startedAtMsRef.current === null) {
        startedAtMsRef.current = Date.now();
      }
      if (phase === 'READY') {
        setPhase('PLAYING');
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
    [config.enabled, onStartSession, phase]
  );

  const submitFinalRun = useCallback(
    async (scoreToSubmit: number, targetPhase: 'WON' | 'FINISHED', bonusAwarded = 0) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setPhase(targetPhase);
      setAutoCompleting(false);
      setSelected(null);
      setHint(null);
      setFinalScoreDisplay(scoreToSubmit);
      setVictoryBonusDisplay(bonusAwarded);

      if (!config.enabled) return;

      const durationMs =
        startedAtMsRef.current !== null
          ? Math.max(1000, Date.now() - startedAtMsRef.current)
          : Math.max(1000, elapsedRef.current * 1000);

      submittingRef.current = true;
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        const token = await resolveSessionToken(sessionPromiseRef.current);
        const res = await onSubmitRun({
          session_token: token,
          score: scoreToSubmit,
          duration_ms: durationMs,
        });
        setRunResult(res);
      } catch (err) {
        setSubmitError(
          err instanceof Error && err.message
            ? err.message
            : 'Не удалось сохранить результат партии.'
        );
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [config.enabled, onSubmitRun]
  );

  const commitNextState = useCallback(
    (nextState: SolitaireGameState) => {
      ensureSessionStarted(gameRef.current.score);
      setHint(null);
      setStockHintPulse(false);
      setNoMovesNotice(false);
      setSelected(null);
      setGame(nextState);

      if (isGameWon(nextState) && !submittedRef.current) {
        const secs =
          startedAtMsRef.current !== null
            ? Math.floor((Date.now() - startedAtMsRef.current) / 1000)
            : elapsedRef.current;
        const speedBonus = calculateVictorySpeedBonus(secs);
        const totalBonus = SCORE_VICTORY_BONUS + speedBonus;
        const totalScore = nextState.score + totalBonus;
        void submitFinalRun(totalScore, 'WON', totalBonus);
      }
    },
    [ensureSessionStarted, submitFinalRun]
  );

  // Auto-complete cascade loop
  useEffect(() => {
    if (!autoCompleting || phase !== 'PLAYING') return;
    const timer = window.setTimeout(() => {
      const next = stepAutoComplete(gameRef.current);
      if (next) {
        commitNextState(next);
      } else {
        setAutoCompleting(false);
      }
    }, 85);
    return () => window.clearTimeout(timer);
  }, [autoCompleting, game, phase, commitNextState]);

  const handleNewDeal = useCallback(() => {
    if (submittingRef.current) return;
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    activeDragCleanupRef.current?.();
    activeDragCleanupRef.current = null;
    onCancelSession?.();
    setGame(createInitialGame());
    setPhase('READY');
    setElapsedSec(0);
    setSelected(null);
    setHint(null);
    setStockHintPulse(false);
    setNoMovesNotice(false);
    setAutoCompleting(false);
    setDrag(null);
    setRunResult(null);
    setSubmitError(null);
    setSessionStartError(null);
    setIsSubmitting(false);
    setFinalScoreDisplay(0);
    setVictoryBonusDisplay(0);
    sessionPromiseRef.current = null;
    startedAtMsRef.current = null;
    submittedRef.current = false;
  }, [onCancelSession]);

  const handleUndo = useCallback(() => {
    if (phase === 'WON' || phase === 'FINISHED' || autoCompleting) return;
    setSelected(null);
    setHint(null);
    setStockHintPulse(false);
    setNoMovesNotice(false);
    setGame((prev) => undoLastMove(prev));
  }, [autoCompleting, phase]);

  // Ctrl+Z shortcut for Undo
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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo]);

  const handleDrawStock = useCallback(() => {
    if (!config.enabled || phase === 'WON' || phase === 'FINISHED' || autoCompleting) return;
    if (game.stock.length === 0 && game.waste.length === 0) return;
    commitNextState(drawFromStock(game));
  }, [autoCompleting, commitNextState, config.enabled, game, phase]);

  const handleHint = useCallback(() => {
    if (!config.enabled || phase === 'WON' || phase === 'FINISHED' || autoCompleting) return;
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    const result = findBestHintResult(game);
    if (result.type === 'move') {
      setHint(result.move);
      setStockHintPulse(false);
      setNoMovesNotice(false);
      hintTimerRef.current = window.setTimeout(() => {
        setHint(null);
      }, 2400);
    } else if (result.type === 'draw') {
      setHint(null);
      setStockHintPulse(true);
      setNoMovesNotice(false);
      hintTimerRef.current = window.setTimeout(() => {
        setStockHintPulse(false);
      }, 2400);
    } else {
      setHint(null);
      setStockHintPulse(false);
      setNoMovesNotice(true);
      hintTimerRef.current = window.setTimeout(() => {
        setNoMovesNotice(false);
      }, 4200);
    }
  }, [autoCompleting, config.enabled, game, phase]);

  const handleFinishEarly = useCallback(() => {
    if (!config.enabled || phase !== 'PLAYING' || game.score <= 0 || submittedRef.current) return;
    void submitFinalRun(game.score, 'FINISHED', 0);
  }, [config.enabled, game.score, phase, submitFinalRun]);

  // Clicking a destination slot when a card is selected
  const handleSelectOrPlace = useCallback(
    (
      clickedLoc: PileLocation | null,
      dropTarget: { zone: 'foundation'; index: number } | { zone: 'tableau'; col: number }
    ) => {
      if (!config.enabled || phase === 'WON' || phase === 'FINISHED' || autoCompleting) return;

      // If we already have a selected card/stack, try placing it on the target first
      if (selected) {
        if (clickedLoc && isSameLocation(selected, clickedLoc)) {
          setSelected(null);
          return;
        }
        const moved = moveCards(game, selected, dropTarget);
        if (moved) {
          commitNextState(moved);
          return;
        }
      }

      // Otherwise select the clicked playable card (if any)
      if (clickedLoc && getMovingCards(game, clickedLoc).length > 0) {
        setSelected(clickedLoc);
      } else {
        setSelected(null);
      }
    },
    [autoCompleting, commitNextState, config.enabled, game, phase, selected]
  );

  // Start pointer tracking on a playable card (handles drag, click, and double-click cleanly)
  const handleCardPointerDown = useCallback(
    (
      e: React.PointerEvent<HTMLDivElement>,
      from: PileLocation,
      card: SolitaireCard
    ) => {
      if (e.button !== 0) return;
      if (!config.enabled || phase === 'WON' || phase === 'FINISHED' || autoCompleting) return;
      const moving = getMovingCards(game, from);
      if (moving.length === 0) return;

      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const nextDrag: DragState = {
        from,
        cards: moving,
        startX: e.clientX,
        startY: e.clientY,
        currentX: e.clientX,
        currentY: e.clientY,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        cardWidth: rect.width,
        cardHeight: rect.height,
        isDragging: false,
      };
      setDrag(nextDrag);

      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;

      const handlePointerMove = (moveEvt: PointerEvent) => {
        const active = dragRef.current;
        if (!active) return;
        const dx = moveEvt.clientX - active.startX;
        const dy = moveEvt.clientY - active.startY;
        const movedEnough = active.isDragging || Math.hypot(dx, dy) > 6;
        setDrag((prev) =>
          prev
            ? {
                ...prev,
                currentX: moveEvt.clientX,
                currentY: moveEvt.clientY,
                isDragging: movedEnough,
              }
            : null
        );
      };

      const cleanupListeners = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);
        if (activeDragCleanupRef.current === cleanupListeners) {
          activeDragCleanupRef.current = null;
        }
      };

      const handlePointerUp = (upEvt: PointerEvent) => {
        cleanupListeners();

        const active = dragRef.current;
        setDrag(null);
        if (!active) return;

        if (active.isDragging) {
          // Hit-test drop zone underneath pointer first, then dragged card center as forgiving fallback
          const cardCenterX = upEvt.clientX - active.offsetX + active.cardWidth / 2;
          const cardCenterY = upEvt.clientY - active.offsetY + active.cardHeight / 2;
          const probePoints: Array<[number, number]> = [
            [upEvt.clientX, upEvt.clientY],
            [cardCenterX, cardCenterY],
          ];
          const seenZones = new Set<string>();

          for (const [px, py] of probePoints) {
            const elements = document.elementsFromPoint(px, py);
            for (const el of elements) {
              const zoneAttr = (el as HTMLElement).dataset?.dropZone;
              if (!zoneAttr || seenZones.has(zoneAttr)) continue;
              seenZones.add(zoneAttr);
              const [zoneKind, idxStr] = zoneAttr.split(':');
              const idx = Number(idxStr);
              if (zoneKind === 'foundation' && Number.isInteger(idx)) {
                const moved = moveCards(gameRef.current, active.from, {
                  zone: 'foundation',
                  index: idx,
                });
                if (moved) {
                  commitNextState(moved);
                  return;
                }
              } else if (zoneKind === 'tableau' && Number.isInteger(idx)) {
                const moved = moveCards(gameRef.current, active.from, {
                  zone: 'tableau',
                  col: idx,
                });
                if (moved) {
                  commitNextState(moved);
                  return;
                }
              }
            }
          }
          return;
        }

        // Not dragged -> treat as click or double-click
        const now = Date.now();
        const isDoubleTap =
          lastTapRef.current !== null &&
          lastTapRef.current.cardId === card.id &&
          now - lastTapRef.current.ts < 330;

        if (isDoubleTap) {
          lastTapRef.current = null;
          const autoMoved = tryAutoMoveToFoundation(gameRef.current, active.from);
          if (autoMoved) {
            commitNextState(autoMoved);
            return;
          }
        } else {
          lastTapRef.current = { cardId: card.id, ts: now };
        }

        // Single click selection / placement
        if (active.from.zone === 'waste') {
          setSelected((prev) => (isSameLocation(prev, active.from) ? null : active.from));
        } else if (active.from.zone === 'foundation') {
          handleSelectOrPlace(active.from, { zone: 'foundation', index: active.from.index });
        } else {
          handleSelectOrPlace(active.from, { zone: 'tableau', col: active.from.col });
        }
      };

      activeDragCleanupRef.current = cleanupListeners;
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
    },
    [autoCompleting, commitNextState, config.enabled, game, handleSelectOrPlace, phase]
  );

  const activeMovingCards = useMemo(() => {
    if (drag?.isDragging) return drag.cards;
    if (selected) return getMovingCards(game, selected);
    return [];
  }, [drag, game, selected]);

  const activeMovingIds = useMemo(() => {
    if (!drag?.isDragging) return new Set<string>();
    return new Set(drag.cards.map((c) => c.id));
  }, [drag]);

  const showAutoComplete = useMemo(
    () => phase === 'PLAYING' && !autoCompleting && canAutoComplete(game),
    [autoCompleting, game, phase]
  );

  const displayScore = phase === 'WON' || phase === 'FINISHED' ? finalScoreDisplay : game.score;
  const rewardPreview = useMemo(
    () => calculateMiniGameReward(displayScore, config, progress.earned_today),
    [config, displayScore, progress.earned_today]
  );

  const maxTableauHeightPx = useMemo(() => {
    let maxH = isNarrow ? 180 : 280;
    for (const col of game.tableau) {
      let y = 0;
      for (let i = 0; i < col.length - 1; i++) {
        y += col[i].faceUp ? faceUpOffset : faceDownOffset;
      }
      const cardH = isNarrow ? 88 : 168;
      maxH = Math.max(maxH, y + cardH + 24);
    }
    return maxH;
  }, [faceDownOffset, faceUpOffset, game.tableau, isNarrow]);

  const foundationsFilled = game.foundations.reduce((sum, pile) => sum + pile.length, 0);

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/40 backdrop-blur-md overflow-hidden select-none">
      {/* Top Game HUD — clean tabular readouts + functional single-line controls */}
      <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] bg-[#0B0B0E]/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
          <div className="flex items-center gap-1.5">
            <span className="text-[#9A968E]">Счёт</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
              {displayScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <span aria-hidden="true" className="text-white/15">
            ·
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-[#9A968E]">Ходы</span>
            <span className="font-mono tabular-nums text-[#F5F3EE]">{game.moves}</span>
          </div>
          <span aria-hidden="true" className="text-white/15">
            ·
          </span>
          <div className="flex items-center gap-1.5 text-[#C7C2B8]">
            <Clock className="w-3.5 h-3.5 text-[#9A968E] shrink-0" />
            <span className="font-mono tabular-nums">{formatTimer(elapsedSec)}</span>
          </div>
          <span aria-hidden="true" className="text-white/15 hidden sm:inline">
            ·
          </span>
          <div className="hidden sm:flex items-center gap-1.5 text-[#D4A853]">
            <Coins className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono font-semibold tabular-nums">
              +{rewardPreview.coins_awarded} Е
            </span>
          </div>
          <span aria-hidden="true" className="text-white/15 hidden md:inline">
            ·
          </span>
          <span className="hidden md:inline font-mono text-xs tabular-nums text-[#9A968E]">
            Собрано {foundationsFilled}/52
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {showAutoComplete && (
            <button
              type="button"
              onClick={() => setAutoCompleting(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Собрать автоматически</span>
            </button>
          )}

          <button
            type="button"
            disabled={game.history.length === 0 || phase === 'WON' || phase === 'FINISHED' || autoCompleting}
            onClick={handleUndo}
            title="Отменить последний ход (Ctrl+Z)"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] hover:border-white/25 disabled:opacity-40 text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
            <span>Отменить</span>
          </button>

          <button
            type="button"
            disabled={!config.enabled || phase === 'WON' || phase === 'FINISHED' || autoCompleting}
            onClick={handleHint}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] hover:border-[#D4A853]/50 disabled:opacity-40 text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Lightbulb className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
            <span>Подсказка</span>
          </button>

          {phase === 'PLAYING' && game.score >= config.min_score_for_reward && (
            <button
              type="button"
              disabled={isSubmitting || autoCompleting}
              onClick={handleFinishEarly}
              title="Завершить текущую партию и получить заработанные е-баллы"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#22C55E]/45 bg-[#22C55E]/15 hover:bg-[#22C55E]/25 text-xs font-semibold text-[#86EFAC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Завершить</span>
            </button>
          )}

          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleNewDeal}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/12 hover:bg-[#D4A853]/22 disabled:opacity-45 text-xs font-semibold text-[#F6DF9C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Новая игра</span>
          </button>
        </div>
      </div>

      {sessionStartError && phase === 'PLAYING' && (
        <div
          role="alert"
          className="px-4 sm:px-5 py-2 border-b border-[#F59E0B]/30 bg-[#F59E0B]/10 text-xs text-[#FDE68A] flex items-center justify-between gap-3"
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

      {noMovesNotice && (
        <div
          role="status"
          className="px-4 sm:px-5 py-2 border-b border-[#F59E0B]/25 bg-[#F59E0B]/10 text-xs text-[#FDE68A] flex items-center justify-between gap-3"
        >
          <span>
            Полезных ходов не осталось — попробуйте «Отменить» (Ctrl+Z) или начните «Новую игру».
          </span>
        </div>
      )}

      {/* Main Felt Card Table */}
      <div
        onClick={() => setSelected(null)}
        className="relative p-2.5 sm:p-5 md:p-6 bg-[radial-gradient(ellipse_at_top,#134D34_0%,#0B3122_52%,#061B13_100%)]"
      >
        {/* Subtle inner gold trim line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 sm:inset-3 rounded-lg border border-[#D4A853]/15"
        />

        <div className="relative z-10 max-w-[960px] mx-auto space-y-4 sm:space-y-6">
          {/* Top Row: Stock · Waste · Spacer · 4 Foundations */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 md:gap-3">
            {/* Stock Pile */}
            <div className="relative aspect-[5/7]">
              <button
                type="button"
                disabled={!config.enabled || autoCompleting}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDrawStock();
                }}
                aria-label={
                  game.stock.length > 0
                    ? `Открыть карту из колоды (осталось ${game.stock.length})`
                    : 'Перевернуть сброс обратно в колоду'
                }
                className={`relative w-full h-full rounded-lg transition-transform active:scale-[0.98] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${
                  stockHintPulse ? 'ring-2 ring-[#F59E0B] shadow-[0_0_20px_rgba(245,158,11,0.55)]' : ''
                }`}
              >
                {game.stock.length > 0 ? (
                  <>
                    <SolitaireCardBack />
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#071A13]/85 border border-[#D4A853]/35 font-mono text-[10px] font-semibold tabular-nums text-[#F6DF9C] leading-none">
                      {game.stock.length}
                    </span>
                  </>
                ) : (
                  <div className="w-full h-full rounded-lg border-2 border-dashed border-[#D4A853]/35 bg-[#061A12]/45 hover:bg-[#0B2B1E]/60 flex flex-col items-center justify-center gap-1 text-[#D4A853]/70 transition-colors">
                    <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6" />
                    <span className="text-[9px] sm:text-[10px] font-medium">
                      {game.waste.length > 0 ? 'Заново' : 'Пусто'}
                    </span>
                  </div>
                )}
              </button>
            </div>

            {/* Waste Pile (fanned top 3 cards) */}
            <div className="relative aspect-[5/7]">
              <div className="w-full h-full rounded-lg border border-white/10 bg-[#061A12]/35" />
              {game.waste.slice(-3).map((card, idx, arr) => {
                const isTop = idx === arr.length - 1;
                const offsetX = idx * (isNarrow ? 6 : 12);
                const isCardSelected = isTop && selected?.zone === 'waste';
                const isCardHinted = isTop && hint?.from.zone === 'waste';
                const isHiddenByDrag = isTop && activeMovingIds.has(card.id);

                return (
                  <div
                    key={card.id}
                    onPointerDown={
                      isTop
                        ? (e) => handleCardPointerDown(e, { zone: 'waste' }, card)
                        : undefined
                    }
                    onClick={
                      isTop
                        ? (e) => e.stopPropagation()
                        : undefined
                    }
                    style={{
                      transform: `translate3d(${offsetX}px, 0, 0)`,
                      zIndex: idx + 1,
                    }}
                    className={`absolute inset-0 transition-opacity ${
                      isTop ? 'cursor-grab active:cursor-grabbing touch-none' : 'pointer-events-none'
                    } ${isHiddenByDrag ? 'opacity-25' : 'opacity-100'}`}
                  >
                    <SolitaireCardFace
                      card={card}
                      selected={isCardSelected}
                      hinted={isCardHinted}
                    />
                  </div>
                );
              })}
            </div>

            {/* Spacer Column */}
            <div className="aspect-[5/7] flex items-center justify-center">
              <div className="hidden sm:flex flex-col items-center text-center opacity-35 pointer-events-none">
                <span className="font-display text-xs tracking-widest text-[#F6DF9C]">ДИНО</span>
                <span className="text-[10px] text-[#9A968E]">52 карты</span>
              </div>
            </div>

            {/* 4 Foundations (Spades, Hearts, Diamonds, Clubs) */}
            {SUIT_LIST.map((suit, fIdx) => {
              const pile = game.foundations[fIdx];
              const topCard = pile.length > 0 ? pile[pile.length - 1] : null;
              const suitInfo = SUIT_META[suit];
              const canDropHere =
                activeMovingCards.length === 1 &&
                canPlaceOnFoundation(activeMovingCards[0], pile, fIdx);
              const isHintTarget = hint?.to.zone === 'foundation' && hint.to.index === fIdx;
              const isSelectedCard =
                selected?.zone === 'foundation' && selected.index === fIdx;
              const isHiddenByDrag = topCard ? activeMovingIds.has(topCard.id) : false;

              return (
                <div
                  key={suit}
                  data-drop-zone={`foundation:${fIdx}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectOrPlace(
                      topCard ? { zone: 'foundation', index: fIdx } : null,
                      { zone: 'foundation', index: fIdx }
                    );
                  }}
                  className={`relative aspect-[5/7] rounded-lg border-2 transition-all cursor-pointer ${
                    isHintTarget
                      ? 'border-[#F59E0B] bg-[#F59E0B]/15 ring-2 ring-[#F59E0B]'
                      : canDropHere
                        ? 'border-[#D4A853] bg-[#D4A853]/15 shadow-[0_0_18px_rgba(212,168,83,0.3)]'
                        : 'border-white/15 bg-[#061A12]/45 hover:border-white/25'
                  }`}
                >
                  {/* Empty foundation suit guide */}
                  {!topCard && (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 pointer-events-none">
                      <span
                        className={`text-2xl sm:text-3xl leading-none ${
                          suitInfo.color === 'red' ? 'text-[#EF4444]/40' : 'text-white/25'
                        }`}
                      >
                        {suitInfo.symbol}
                      </span>
                      <span className="text-[9px] sm:text-[10px] font-mono text-white/30">Т</span>
                    </div>
                  )}

                  {topCard && (
                    <div
                      onPointerDown={(e) =>
                        handleCardPointerDown(e, { zone: 'foundation', index: fIdx }, topCard)
                      }
                      className={`absolute inset-0 cursor-grab active:cursor-grabbing touch-none ${
                        isHiddenByDrag ? 'opacity-25' : 'opacity-100'
                      }`}
                    >
                      <SolitaireCardFace card={topCard} selected={isSelectedCard} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 7 Tableau Columns */}
          <div
            className="grid grid-cols-7 gap-1.5 sm:gap-2.5 md:gap-3"
            style={{ minHeight: `${maxTableauHeightPx}px` }}
          >
            {game.tableau.map((column, colIdx) => {
              const canDropHere =
                activeMovingCards.length > 0 && canPlaceOnTableau(activeMovingCards[0], column);
              const isHintTarget = hint?.to.zone === 'tableau' && hint.to.col === colIdx;

              // Pre-compute cumulative vertical positions for stacked cards
              let runningTop = 0;
              const cardTops = column.map((card, idx) => {
                const top = runningTop;
                if (idx < column.length - 1) {
                  runningTop += card.faceUp ? faceUpOffset : faceDownOffset;
                }
                return top;
              });

              return (
                <div
                  key={`tableau-col-${colIdx}`}
                  data-drop-zone={`tableau:${colIdx}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectOrPlace(null, { zone: 'tableau', col: colIdx });
                  }}
                  className="relative"
                >
                  {/* Base empty slot (accepts Kings) */}
                  <div
                    className={`aspect-[5/7] w-full rounded-lg border-2 border-dashed flex items-center justify-center transition-all ${
                      column.length === 0 && isHintTarget
                        ? 'border-[#F59E0B] bg-[#F59E0B]/15 ring-2 ring-[#F59E0B]'
                        : column.length === 0 && canDropHere
                          ? 'border-[#D4A853] bg-[#D4A853]/15 shadow-[0_0_18px_rgba(212,168,83,0.28)]'
                          : 'border-white/12 bg-[#061A12]/30'
                    }`}
                  >
                    {column.length === 0 && (
                      <span className="font-mono text-sm sm:text-base font-bold text-white/20">
                        К
                      </span>
                    )}
                  </div>

                  {/* Stacked cards */}
                  {column.map((card, cardIdx) => {
                    const topPx = cardTops[cardIdx];
                    const isBottomCard = cardIdx === column.length - 1;
                    const isCardSelected =
                      selected?.zone === 'tableau' &&
                      selected.col === colIdx &&
                      cardIdx >= selected.cardIndex;
                    const isCardHintSource =
                      hint?.from.zone === 'tableau' &&
                      hint.from.col === colIdx &&
                      cardIdx === hint.from.cardIndex;
                    const isCardHintDest = isBottomCard && isHintTarget;
                    const isDropHighlight = isBottomCard && canDropHere;
                    const isHiddenByDrag = activeMovingIds.has(card.id);

                    return (
                      <div
                        key={card.id}
                        data-drop-zone={`tableau:${colIdx}`}
                        onPointerDown={
                          card.faceUp
                            ? (e) =>
                                handleCardPointerDown(
                                  e,
                                  { zone: 'tableau', col: colIdx, cardIndex: cardIdx },
                                  card
                                )
                            : undefined
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!card.faceUp) return;
                          // Handled inside pointerup when not dragging
                        }}
                        style={{
                          top: `${topPx}px`,
                          zIndex: cardIdx + 2,
                        }}
                        className={`absolute inset-x-0 aspect-[5/7] transition-opacity ${
                          card.faceUp
                            ? 'cursor-grab active:cursor-grabbing touch-none'
                            : 'pointer-events-none'
                        } ${isHiddenByDrag ? 'opacity-20' : 'opacity-100'}`}
                      >
                        {card.faceUp ? (
                          <div
                            className={`w-full h-full rounded-lg ${
                              isDropHighlight
                                ? 'ring-2 ring-[#D4A853] shadow-[0_0_18px_rgba(212,168,83,0.4)]'
                                : ''
                            }`}
                          >
                            <SolitaireCardFace
                              card={card}
                              selected={isCardSelected}
                              hinted={isCardHintSource || isCardHintDest}
                              isStackedHeaderOnly={!isBottomCard}
                            />
                          </div>
                        ) : (
                          <SolitaireCardBack compact />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {/* Disabled Game Overlay */}
        {!config.enabled && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B0B0E]/80 backdrop-blur-sm p-6">
            <div className="max-w-sm rounded-xl border border-white/15 bg-[#141419]/95 p-6 text-center space-y-2">
              <p className="font-display text-xl font-semibold text-[#F5F3EE]">
                Игра временно отключена
              </p>
              <p className="text-xs text-[#9A968E]">
                Администратор временно отключил начисление наград в этой мини-игре.
              </p>
            </div>
          </div>
        )}

        {/* Victory / Finished Summary Overlay */}
        {(phase === 'WON' || phase === 'FINISHED') && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#06120D]/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl border border-[#D4A853]/45 bg-[#141419]/95 p-6 text-center space-y-5 shadow-[0_0_48px_rgba(0,0,0,0.65)]">
              <div className="space-y-1.5">
                <div className="mx-auto w-12 h-12 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center text-[#D4A853]">
                  <Trophy className="w-6 h-6" />
                </div>
                <h3 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                  {phase === 'WON' ? 'Пасьянс собран!' : 'Партия завершена'}
                </h3>
                <p className="text-xs text-[#9A968E]">
                  {phase === 'WON'
                    ? 'Все 4 масти динозавров собраны от туза до короля.'
                    : 'Заработанные очки зафиксированы в статистике клуба.'}
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/65 p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#9A968E]">Итоговый счёт</span>
                  <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
                    {finalScoreDisplay.toLocaleString('ru-RU')}
                  </span>
                </div>
                {victoryBonusDisplay > 0 && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#9A968E]">Бонус за победу и скорость</span>
                    <span className="font-mono tabular-nums text-[#22C55E]">
                      +{victoryBonusDisplay.toLocaleString('ru-RU')}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9A968E]">Ходы · Время</span>
                  <span className="font-mono tabular-nums text-[#C7C2B8]">
                    {game.moves} · {formatTimer(elapsedSec)}
                  </span>
                </div>
                <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
                  <span className="text-[#9A968E]">Награда</span>
                  {isSubmitting ? (
                    <span className="text-xs text-[#9A968E]">Сохраняем...</span>
                  ) : submitError ? (
                    <span className="text-xs text-[#FCA5A5]">{submitError}</span>
                  ) : runResult ? (
                    <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
                      +{runResult.coins_awarded} Е
                    </span>
                  ) : (
                    <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
                      +{rewardPreview.coins_awarded} Е
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleNewDeal}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Новая игра</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floating Drag Layer portaled to document.body so fixed coordinates match viewport clientX/clientY even inside backdrop-blur containers */}
      {drag &&
        drag.isDragging &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-hidden="true"
            className="fixed top-0 left-0 z-[100] pointer-events-none will-change-transform select-none"
            style={{
              width: `${drag.cardWidth}px`,
              height: `${drag.cardHeight}px`,
              transformOrigin: `${drag.offsetX}px ${drag.offsetY}px`,
              transform: `translate3d(${drag.currentX - drag.offsetX}px, ${drag.currentY - drag.offsetY}px, 0) scale(1.02)`,
            }}
          >
            {drag.cards.map((card, idx) => (
              <div
                key={card.id}
                style={{
                  top: `${idx * faceUpOffset}px`,
                  width: `${drag.cardWidth}px`,
                  height: `${drag.cardHeight}px`,
                }}
                className="absolute left-0"
              >
                <SolitaireCardFace
                  card={card}
                  selected
                  isStackedHeaderOnly={idx < drag.cards.length - 1}
                />
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
