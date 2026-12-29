import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Coins,
  Dices,
  Hand,
  Info,
  LayoutGrid,
  MessageCircle,
  Music,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import {
  CASTLE_DICE_POKER_BACKDROP,
  createDiceQuipHistory,
  DICE_POKER_COMBO_GUIDE,
  getCastleDiceQuipAudioUrl,
  mapDiceOutcomeToMood,
  pickCastleDiceQuip,
  type DicePokerSnezhokMood,
} from '../../idleRpg/castleDicePoker';
import type { CastleGameHost } from '../../idleRpg/castleLife';
import {
  isRpgSfxMuted,
  playBlackjackLoseSfx,
  playBlackjackWinSfx,
  playChipBetSfx,
  playCustomAudioTrack,
  playDiceSelectToggleSfx,
  playSlotJackpotSfx,
  setRpgSfxMuted,
  stopDialogueAudio,
} from '../../idleRpg/soundEffects';
import {
  isBlackjackBgmMuted,
  setBlackjackBgmDucked,
  setBlackjackBgmMuted,
  startCastleGameMusicSequence,
  stopBlackjackBgm,
  type BlackjackBgmTrack,
} from '../../idleRpg/blackjackMusic';
import type {
  CastleDicePokerRoundDTO,
  DicePokerDieValue,
  DicePokerOutcome,
  IdleRpgStateDTO,
} from '../../types';
import {
  deriveSnezhokDiceAnimState,
  SnezhokDicePortrait,
} from './SnezhokDicePortrait';
import { CastleGameHostToggle } from './CastleGameHostToggle';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import type { NyQuestClueDTO } from '../../types';
import {
  DicePoker3DTable,
  type DicePoker3DTableHandle,
  type ManualThrowHint,
} from './dicePoker3d/DicePoker3DTable';

interface CastleDicePokerOverlayProps {
  heroDisplayName: string;
  heroGold: number;
  gameHost: CastleGameHost;
  onChangeGameHost: (host: CastleGameHost) => void;
  onSyncIdleState: (nextState: IdleRpgStateDTO) => void;
  onBackToHub: () => void;
  onExit: () => void;
}

const BET_PRESETS = [10, 25, 50, 100, 250, 500] as const;

const DIE_UNICODE_FACE: Record<DicePokerDieValue, string> = {
  1: '⚀',
  2: '⚁',
  3: '⚂',
  4: '⚃',
  5: '⚄',
  6: '⚅',
};

function getOutcomeBanner(
  outcome: DicePokerOutcome,
  multiplier: number,
  host: CastleGameHost
): { title: string; toneClass: string; deltaClass: string } | null {
  switch (outcome) {
    case 'poker_win':
      return {
        title: `ПОКЕР · ПОБЕДА (×${multiplier})`,
        toneClass:
          'border-[#FBBF24]/85 bg-[#2A1E08]/95 text-[#FEF08A] shadow-[0_12px_32px_rgba(251,191,36,0.3)]',
        deltaClass: 'text-[#FDE047]',
      };
    case 'quads_win':
      return {
        title: `КАРЕ · ПОБЕДА (×${multiplier})`,
        toneClass:
          'border-[#F59E0B]/80 bg-[#261A08]/95 text-[#FDE68A] shadow-[0_10px_28px_rgba(245,158,11,0.25)]',
        deltaClass: 'text-[#FBBF24]',
      };
    case 'win':
      return {
        title: 'ВЫ ПОБЕДИЛИ',
        toneClass:
          'border-[#4ADE80]/75 bg-[#0C2617]/95 text-[#BBF7D0] shadow-[0_10px_28px_rgba(34,197,94,0.22)]',
        deltaClass: 'text-[#4ADE80]',
      };
    case 'draw':
      return {
        title: 'НИЧЬЯ · ВОЗВРАТ СТАВКИ',
        toneClass:
          'border-[#D4A853]/65 bg-[#1D1912]/95 text-[#F5E0A8] shadow-[0_8px_24px_rgba(0,0,0,0.6)]',
        deltaClass: 'text-[#F5E0A8]',
      };
    case 'lose':
      return {
        title: host === 'ugolyok' ? 'УГОЛЁК ВЫИГРАЛА' : 'СНЕЖОК ВЫИГРАЛА',
        toneClass:
          'border-[#F87171]/70 bg-[#2B1014]/95 text-[#FECACA] shadow-[0_10px_26px_rgba(239,68,68,0.22)]',
        deltaClass: 'text-[#FCA5A5]',
      };
    default:
      return null;
  }
}

export const CastleDicePokerOverlay: React.FC<CastleDicePokerOverlayProps> = ({
  heroDisplayName,
  heroGold,
  gameHost,
  onChangeGameHost,
  onSyncIdleState,
  onBackToHub,
  onExit,
}) => {
  const { notifyEldoriaClueAwarded } = useNyQuest();
  const isUgolyok = gameHost === 'ugolyok';
  const gameHostRef = useRef<CastleGameHost>(gameHost);
  gameHostRef.current = gameHost;
  const prevGameHostRef = useRef<CastleGameHost>(gameHost);

  const [round, setRound] = useState<CastleDicePokerRoundDTO | null>(null);
  const [betAmount, setBetAmount] = useState<number>(50);
  const [selectedReroll, setSelectedReroll] = useState<number[]>([]);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [outcomeRevealed, setOutcomeRevealed] = useState<boolean>(false);
  const [playerCupGrabbed, setPlayerCupGrabbed] = useState<boolean>(false);
  const [snezhokCupPhase, setSnezhokCupPhase] = useState<'idle' | 'shaking' | 'throwing'>('idle');
  const shakeBarRef = useRef<HTMLDivElement | null>(null);
  const [actionSeq, setActionSeq] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [backdropFailed, setBackdropFailed] = useState<boolean>(false);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => isRpgSfxMuted());
  const [bgmMuted, setBgmMuted] = useState<boolean>(() => isBlackjackBgmMuted());
  const [activeBgmTrack, setActiveBgmTrack] = useState<BlackjackBgmTrack | null>(null);

  const table3DRef = useRef<DicePoker3DTableHandle | null>(null);
  const rollFallbackTimerRef = useRef<number | null>(null);
  const clearRollFallbackTimer = useCallback(() => {
    if (rollFallbackTimerRef.current !== null) {
      window.clearTimeout(rollFallbackTimerRef.current);
      rollFallbackTimerRef.current = null;
    }
  }, []);
  const pendingResultRef = useRef<{
    round: CastleDicePokerRoundDTO;
    state: IdleRpgStateDTO;
    isResolution: boolean;
    questClueAwarded?: NyQuestClueDTO | null;
  } | null>(null);

  const onSyncIdleStateRef = useRef(onSyncIdleState);
  useEffect(() => {
    onSyncIdleStateRef.current = onSyncIdleState;
  }, [onSyncIdleState]);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearRollFallbackTimer();
      const pending = pendingResultRef.current;
      pendingResultRef.current = null;
      if (pending?.state) {
        onSyncIdleStateRef.current(pending.state);
      }
      table3DRef.current?.cancelPendingPour();
    };
  }, [clearRollFallbackTimer]);

  const quipHistoryRef = useRef(createDiceQuipHistory());
  const [quipState, setQuipState] = useState<{
    mood: DicePokerSnezhokMood;
    text: string;
    seq: number;
  }>(() => ({
    mood: 'idle',
    text: pickCastleDiceQuip(gameHost, 'idle', null, quipHistoryRef.current),
    seq: 0,
  }));

  const pushQuip = useCallback((mood: DicePokerSnezhokMood) => {
    setQuipState((prev) => ({
      mood,
      text: pickCastleDiceQuip(gameHostRef.current, mood, prev.text, quipHistoryRef.current),
      seq: prev.seq + 1,
    }));
  }, []);

  // Load initial server session state and sync 3D dice face-up immediately
  useEffect(() => {
    let active = true;
    api
      .getCastleDicePokerState()
      .then((res) => {
        if (!active) return;
        setRound(res.round);
        onSyncIdleStateRef.current(res.state);
        if (res.round.player_dice.length === 5 && res.round.snezhok_dice.length === 5) {
          table3DRef.current?.syncBoardInstant(res.round.player_dice, res.round.snezhok_dice);
        }
        if (res.round.phase === 'resolved') {
          setOutcomeRevealed(true);
        } else if (res.round.phase === 'player_reroll') {
          pushQuip('roll1');
        }
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [pushQuip]);

  // Play active host's dice poker song (Snezhok or Ugolyok), then loop High Stakes
  useEffect(() => {
    startCastleGameMusicSequence('dice_poker', {
      host: gameHost,
      onTrackChange: (track) => setActiveBgmTrack(track),
    });
    return () => {
      stopBlackjackBgm();
    };
  }, [gameHost]);

  // Swap quip line immediately when switching between Snezhok and Ugolyok
  useEffect(() => {
    if (prevGameHostRef.current === gameHost) return;
    prevGameHostRef.current = gameHost;
    stopDialogueAudio();
    setBlackjackBgmDucked(false);
    quipHistoryRef.current = createDiceQuipHistory();
    setQuipState((prev) => ({
      mood: 'idle',
      text: pickCastleDiceQuip(gameHost, 'idle', null, quipHistoryRef.current),
      seq: prev.seq + 1,
    }));
  }, [gameHost]);

  // Play voiced dice poker quip for active host (Snezhok voiced; Ugolyok silent until voiced)
  useEffect(() => {
    const audioUrl = getCastleDiceQuipAudioUrl(gameHost, quipState.mood, quipState.text);
    if (!audioUrl || sfxMuted) {
      stopDialogueAudio();
      setBlackjackBgmDucked(false);
      return;
    }
    setBlackjackBgmDucked(true);
    const started = playCustomAudioTrack(audioUrl, {
      onEnded: () => setBlackjackBgmDucked(false),
    });
    if (!started) {
      setBlackjackBgmDucked(false);
    }
    return () => {
      stopDialogueAudio();
      setBlackjackBgmDucked(false);
    };
  }, [gameHost, quipState.seq, quipState.mood, quipState.text, sfxMuted]);

  const phase = round?.phase ?? 'idle';
  const isRerollPhase = phase === 'player_reroll';
  const minBet = round?.min_bet ?? 10;
  const maxBet = round?.max_bet ?? 2000;
  const canStartNewRound = !isRolling && !isRerollPhase && heroGold >= betAmount;
  const canThrowPlayerCup =
    !isRolling && (canStartNewRound || (isRerollPhase && selectedReroll.length > 0));

  const handleToggleSfx = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    setRpgSfxMuted(next);
    if (next) {
      stopDialogueAudio();
      setBlackjackBgmDucked(false);
    }
  };

  const handleToggleBgmMute = useCallback(() => {
    setBgmMuted((prev) => {
      const next = !prev;
      setBlackjackBgmMuted(next);
      return next;
    });
  }, []);

  const handleSelectBet = (val: number) => {
    if (isRolling || isRerollPhase) return;
    const clamped = Math.max(minBet, Math.min(maxBet, Math.round(val)));
    setBetAmount(clamped);
    setErrorMsg(null);
    playChipBetSfx();
  };

  const handleToggleDie = useCallback(
    (index: number) => {
      if (!isRerollPhase || isRolling) return;
      setSelectedReroll((prev) => {
        const exists = prev.includes(index);
        playDiceSelectToggleSfx(!exists);
        return exists
          ? prev.filter((i) => i !== index)
          : [...prev, index].sort((a, b) => a - b);
      });
    },
    [isRerollPhase, isRolling]
  );

  // Called by 3D physics table when all thrown dice finish bouncing & land on exact server faces
  const handleRollSettled = useCallback(() => {
    clearRollFallbackTimer();
    const pending = pendingResultRef.current;
    pendingResultRef.current = null;
    if (!isMountedRef.current) {
      if (pending?.state) {
        onSyncIdleStateRef.current(pending.state);
      }
      return;
    }
    setIsRolling(false);

    if (!pending) return;

    setRound(pending.round);
    onSyncIdleStateRef.current(pending.state);
    setActionSeq((s) => s + 1);

    if (pending.isResolution) {
      setSelectedReroll([]);
      setOutcomeRevealed(true);
      pushQuip(mapDiceOutcomeToMood(pending.round.outcome));

      if (
        pending.round.outcome === 'poker_win' ||
        pending.round.outcome === 'quads_win'
      ) {
        playSlotJackpotSfx(pending.round.outcome === 'poker_win');
      } else if (pending.round.outcome === 'win') {
        playBlackjackWinSfx(false);
      } else if (pending.round.outcome === 'lose') {
        playBlackjackLoseSfx();
      }
      if (pending.questClueAwarded) {
        notifyEldoriaClueAwarded(pending.questClueAwarded);
      }
    } else {
      setOutcomeRevealed(false);
      pushQuip('roll1');
    }
  }, [notifyEldoriaClueAwarded, pushQuip]);

  const handleStartRound = useCallback(
    async (throwHint?: ManualThrowHint, fromManualCup = false) => {
      if (!canStartNewRound) {
        if (heroGold < betAmount) setErrorMsg('Недостаточно золота для этой ставки.');
        return;
      }
      setErrorMsg(null);
      setSelectedReroll([]);
      setOutcomeRevealed(false);
      setIsRolling(true);
      setActionSeq((s) => s + 1);
      pushQuip('rerolling');

      try {
        const res = await api.startCastleDicePoker(betAmount);
        if (!isMountedRef.current) {
          onSyncIdleStateRef.current(res.state);
          return;
        }
        pendingResultRef.current = {
          round: res.round,
          state: res.state,
          isResolution: false,
        };
        // Immediately sync gold deduction while keeping board outcome hidden until dice settle
        onSyncIdleStateRef.current(res.state);
        clearRollFallbackTimer();
        if (table3DRef.current) {
          rollFallbackTimerRef.current = window.setTimeout(handleRollSettled, 6500);
          table3DRef.current.triggerRoll({
            playerDice: res.round.player_dice,
            snezhokDice: res.round.snezhok_dice,
            playerRollIndices: [0, 1, 2, 3, 4],
            snezhokRollIndices: [0, 1, 2, 3, 4],
            playerThrowHint: throwHint,
            fromManualCup,
          });
        } else {
          rollFallbackTimerRef.current = window.setTimeout(handleRollSettled, 400);
        }
      } catch (err) {
        clearRollFallbackTimer();
        if (!isMountedRef.current) return;
        pendingResultRef.current = null;
        table3DRef.current?.cancelPendingPour();
        setIsRolling(false);
        const msg =
          err instanceof ApiError
            ? err.message
            : 'Не удалось начать партию в Покер на костях.';
        setErrorMsg(msg);
      }
    },
    [betAmount, canStartNewRound, clearRollFallbackTimer, handleRollSettled, heroGold, pushQuip]
  );

  const handleConfirmReroll = useCallback(
    async (throwHint?: ManualThrowHint, fromManualCup = false) => {
      if (!isRerollPhase || isRolling) return;
      setErrorMsg(null);
      setIsRolling(true);
      setActionSeq((s) => s + 1);
      pushQuip('rerolling');

      try {
        const res = await api.rerollCastleDicePoker(selectedReroll, gameHost);
        if (!isMountedRef.current) {
          onSyncIdleStateRef.current(res.state);
          return;
        }
        pendingResultRef.current = {
          round: res.round,
          state: res.state,
          isResolution: true,
          questClueAwarded: res.quest_clue_awarded ?? null,
        };
        clearRollFallbackTimer();
        if (table3DRef.current) {
          rollFallbackTimerRef.current = window.setTimeout(handleRollSettled, 6500);
          table3DRef.current.triggerRoll({
            playerDice: res.round.player_dice,
            snezhokDice: res.round.snezhok_dice,
            playerRollIndices: res.round.player_rerolled_indices,
            snezhokRollIndices: res.round.snezhok_rerolled_indices,
            playerThrowHint: throwHint,
            fromManualCup,
          });
        } else {
          rollFallbackTimerRef.current = window.setTimeout(handleRollSettled, 400);
        }
      } catch (err) {
        clearRollFallbackTimer();
        if (!isMountedRef.current) return;
        pendingResultRef.current = null;
        table3DRef.current?.cancelPendingPour();
        setIsRolling(false);
        const msg =
          err instanceof ApiError ? err.message : 'Не удалось выполнить второй бросок.';
        setErrorMsg(msg);
      }
    },
    [
      clearRollFallbackTimer,
      handleRollSettled,
      isRerollPhase,
      isRolling,
      pushQuip,
      selectedReroll,
    ]
  );

  const handleManualCupThrow = useCallback(
    (hint: ManualThrowHint) => {
      if (isRerollPhase) {
        void handleConfirmReroll(hint, true);
      } else {
        void handleStartRound(hint, true);
      }
    },
    [handleConfirmReroll, handleStartRound, isRerollPhase]
  );

  const handlePlayerCupGrabChange = useCallback((grabbed: boolean) => {
    setPlayerCupGrabbed(grabbed);
    if (!grabbed && shakeBarRef.current) {
      shakeBarRef.current.style.transform = 'scaleX(0.15)';
    }
  }, []);

  const handlePlayerCupShakeCharge = useCallback((charge: number) => {
    if (shakeBarRef.current) {
      shakeBarRef.current.style.transform = `scaleX(${Math.max(0.15, Math.min(1, charge))})`;
    }
  }, []);

  // Escape and Spacebar shortcuts (Space pours the dice cup right where the player holds it)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (guideOpen) {
          e.preventDefault();
          setGuideOpen(false);
        } else if (!isRerollPhase && !isRolling) {
          e.preventDefault();
          onBackToHub();
        }
        return;
      }

      if (e.code === 'Space' && !e.repeat && !guideOpen && !isRolling && canThrowPlayerCup) {
        const activeTag = document.activeElement?.tagName;
        if (
          activeTag === 'BUTTON' ||
          activeTag === 'INPUT' ||
          activeTag === 'TEXTAREA' ||
          activeTag === 'SELECT'
        ) {
          return;
        }
        e.preventDefault();
        if (isRerollPhase) {
          void handleConfirmReroll(undefined, false);
        } else {
          void handleStartRound(undefined, false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canThrowPlayerCup,
    guideOpen,
    handleConfirmReroll,
    handleStartRound,
    isRerollPhase,
    isRolling,
    onBackToHub,
  ]);

  const snezhokAnimState = useMemo(
    () =>
      deriveSnezhokDiceAnimState({
        snezhokCupPhase,
        playerCupGrabbed,
        isRolling,
        roundPhase: round?.phase,
        outcomeRevealed,
        outcome: round?.outcome ?? null,
      }),
    [
      isRolling,
      outcomeRevealed,
      playerCupGrabbed,
      round?.outcome,
      round?.phase,
      snezhokCupPhase,
    ]
  );

  const outcomeBanner =
    round?.phase === 'resolved' && outcomeRevealed && !isRolling
      ? getOutcomeBanner(round.outcome, round.multiplier, gameHost)
      : null;

  const hasActiveBoard = Boolean(round && round.player_dice.length === 5);

  return (
    <section
      aria-label={isUgolyok ? 'Покер на костях с Угольком' : 'Покер на костях со Снежком'}
      className="relative w-full h-[640px] sm:h-[760px] lg:h-[850px] xl:h-[900px] overflow-hidden bg-[#0A0709] flex flex-col justify-between select-none"
    >
      {/* Candlelit Castle Parlor Background behind Snezhok & 3D Table */}
      {!backdropFailed ? (
        <img
          src={CASTLE_DICE_POKER_BACKDROP}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-top pointer-events-none opacity-65"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_22%,#3E1A18_0%,#1A0C10_52%,#090608_100%)] pointer-events-none"
        />
      )}

      {/* Atmospheric hearth vignette framing Snezhok and the 3D table */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_50%_28%,rgba(26,12,10,0.28)_0%,rgba(10,6,9,0.78)_68%,rgba(6,4,7,0.95)_100%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-20 pointer-events-none bg-gradient-to-b from-[#070609]/92 via-[#070609]/60 to-transparent"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-44 pointer-events-none bg-gradient-to-t from-[#070609]/96 via-[#070609]/76 to-transparent"
      />

      {/* TOP HUD BAR (Clean single-row bar, zero backdrop-blur over WebGL) */}
      <header className="relative z-30 flex items-center justify-between gap-2.5 px-4 sm:px-6 pt-3 pb-2 border-b border-[#D4A853]/20 bg-[#0A080C]/85">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-display text-base sm:text-lg font-semibold text-[#F8E7BA] tracking-wide truncate">
              {isUgolyok ? 'Покер на костях с Угольком' : 'Покер на костях со Снежком'}
            </h3>
            <span className="hidden xl:inline text-[11px] text-[#C8BEAA]/80">
              3D-стол · 5 костей · 2 броска · Победа ×1.85 · Каре ×2.1 · Покер ×2.4
            </span>
          </div>
          {round && round.rounds_played > 0 && (
            <div className="text-[11px] text-[#B9B2A3] tabular-nums mt-0.5">
              Партий: {round.rounds_played} · Побед: {round.rounds_won} · Сессия:{' '}
              <span
                className={
                  round.net_session_gold > 0
                    ? 'text-[#4ADE80] font-semibold'
                    : round.net_session_gold < 0
                      ? 'text-[#FCA5A5] font-semibold'
                      : 'text-[#E5E2DC]'
                }
              >
                {round.net_session_gold > 0
                  ? `+${round.net_session_gold}`
                  : round.net_session_gold}{' '}
                з.
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <CastleGameHostToggle
            host={gameHost}
            onChange={onChangeGameHost}
            disabled={isRerollPhase || isRolling}
          />

          <div className="flex items-center gap-1.5 text-sm sm:text-base font-semibold text-[#FDE68A] tabular-nums">
            <Coins className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span>{heroGold.toLocaleString('ru-RU')} з.</span>
          </div>

          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            aria-expanded={guideOpen}
            title="Старшинство комбинаций и правила"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4A853]/35 bg-[#141118] hover:bg-[#1E1A24] hover:border-[#E5BC6B]/70 text-xs font-medium text-[#F5EFE2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
            <span className="hidden sm:inline">Комбинации</span>
          </button>

          <button
            type="button"
            onClick={handleToggleBgmMute}
            aria-pressed={bgmMuted}
            aria-label={bgmMuted ? 'Включить музыку' : 'Выключить музыку'}
            title={
              bgmMuted
                ? activeBgmTrack
                  ? `Включить музыку (${activeBgmTrack.title})`
                  : 'Включить музыку стола'
                : activeBgmTrack
                  ? `Выключить музыку (${activeBgmTrack.title})`
                  : 'Выключить музыку стола'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              bgmMuted
                ? 'border-white/15 bg-[#141118] text-[#8E867B] hover:bg-[#1E1A24]'
                : 'border-[#D4A853]/35 bg-[#141118] text-[#F5EFE2] hover:bg-[#1E1A24] hover:border-[#E5BC6B]/70'
            }`}
          >
            <Music
              className={`w-3.5 h-3.5 shrink-0 ${bgmMuted ? 'text-[#8E867B]' : 'text-[#FBBF24]'}`}
            />
            <span className="hidden md:inline max-w-[125px] truncate">
              {bgmMuted ? 'Без музыки' : activeBgmTrack ? activeBgmTrack.title : 'Музыка'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleSfx}
            aria-pressed={sfxMuted}
            title={sfxMuted ? 'Включить звуки костей' : 'Выключить звуки костей'}
            className={`inline-flex items-center justify-center p-1.5 rounded-lg border text-xs transition-colors shrink-0 cursor-pointer ${
              sfxMuted
                ? 'border-white/15 bg-[#141118] text-[#8E867B] hover:bg-[#1E1A24]'
                : 'border-[#D4A853]/35 bg-[#141118] text-[#FBBF24] hover:bg-[#1E1A24]'
            }`}
          >
            {sfxMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            disabled={isRerollPhase || isRolling}
            onClick={onBackToHub}
            title={
              isRerollPhase
                ? 'Сначала завершите второй бросок'
                : gameHost === 'ugolyok'
                  ? 'Выбрать другую игру с Угольком'
                  : 'Выбрать другую игру со Снежком'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#141118] hover:bg-[#1E1A24] hover:border-[#D4A853]/55 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Все игры</span>
          </button>

          <button
            type="button"
            disabled={isRerollPhase || isRolling}
            onClick={onExit}
            title={
              isRerollPhase
                ? 'Сначала завершите второй бросок'
                : 'Вернуться в комнаты замка'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#141118] hover:bg-[#1E1A24] hover:border-[#D4A853]/55 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">В замок</span>
          </button>
        </div>
      </header>

      {/* BEHIND-THE-TABLE LAYER: Snezhok seated higher & prominently behind the far oak rail of the 35° expanded 3D table */}
      <div
        aria-hidden="false"
        className="pointer-events-none absolute inset-x-0 top-[54px] sm:top-[60px] bottom-[48%] sm:bottom-[49%] z-[5] flex items-end justify-center overflow-visible"
      >
        <div className="relative h-full w-full flex items-end justify-center overflow-visible">
          <SnezhokDicePortrait
            key={gameHost}
            host={gameHost}
            state={snezhokAnimState}
            quipTrigger={quipState.text}
            actionTrigger={actionSeq + quipState.seq}
            className="h-[250px] w-[187px] sm:h-[322px] sm:w-[240px] lg:h-[364px] lg:w-[272px] xl:h-[388px] xl:w-[290px]"
          />
        </div>
      </div>

      {/* FULL-STAGE 3D WEBGL DICE POKER TABLE (extends seamlessly to bottom-0 right behind the compact footer — zero background gap!) */}
      <div className="absolute inset-x-0 top-[54px] sm:top-[60px] bottom-0 z-[10]">
        <DicePoker3DTable
          ref={table3DRef}
          phase={phase}
          canThrowPlayerCup={canThrowPlayerCup}
          isBusy={isRolling}
          selectedRerollIndices={selectedReroll}
          playerScoringIndices={hasActiveBoard ? (round?.player_hand?.scoring_indices ?? []) : []}
          snezhokScoringIndices={hasActiveBoard ? (round?.snezhok_hand?.scoring_indices ?? []) : []}
          onToggleDie={handleToggleDie}
          onManualCupThrow={handleManualCupThrow}
          onPlayerCupGrabChange={handlePlayerCupGrabChange}
          onPlayerCupShakeCharge={handlePlayerCupShakeCharge}
          onSnezhokCupPhaseChange={setSnezhokCupPhase}
          onRollSettled={handleRollSettled}
        />
      </div>

      {/* UPPER TABLE OVERLAYS: Opponent Speech Bubble (Left) + Hand Status Readout (Right) — pointer-events-none over 3D table */}
      <div className="pointer-events-none relative z-20 flex-1 flex flex-col justify-between px-3 sm:px-6 lg:px-8 pt-2 sm:pt-3 pb-2">
        <div className="flex items-start justify-between gap-3">
          {/* Opponent's Speech Bubble (Upper-Left, just like Blackjack) */}
          <div className="w-[48%] sm:w-[34%] lg:w-[30%] flex justify-start sm:justify-end">
            <div className="pointer-events-auto relative rounded-xl border border-[#D4A853]/55 bg-[#120D14]/94 px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.78)] max-w-[235px] sm:max-w-[275px] lg:max-w-[295px] text-left">
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span
                  className={`text-[10px] font-semibold tracking-wider ${
                    isUgolyok ? 'text-[#FDA4AF]' : 'text-[#E5BC6B]'
                  }`}
                >
                  {isUgolyok ? 'Соперница Уголёк' : 'Соперница Снежок'}
                </span>
                <button
                  type="button"
                  disabled={isRolling}
                  onClick={() => pushQuip('tease')}
                  title={
                    isUgolyok ? 'Услышать ещё фразу от Уголька' : 'Услышать ещё шутку от Снежка'
                  }
                  className="inline-flex items-center gap-1 text-[10px] text-[#BFB4A2] hover:text-[#FDE68A] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span className="hidden sm:inline">Ещё шутку</span>
                </button>
              </div>
              <p className="text-[11px] sm:text-xs lg:text-[13px] leading-snug text-[#F6F1E6]">
                «{quipState.text}»
              </p>
              <span
                aria-hidden="true"
                className="hidden sm:block absolute -right-[7px] top-6 w-3 h-3 rotate-45 border-t border-r border-[#D4A853]/55 bg-[#120D14]/94"
              />
            </div>
          </div>

          {/* Right Upper Corner: Unboxed Hand Combination Telemetry (Zero-Pill Discipline) */}
          <div className="w-[46%] sm:w-[34%] lg:w-[30%] flex flex-col items-end text-right gap-1.5 pt-0.5">
            <div className="rounded-xl border border-[#D4A853]/30 bg-[#120D14]/90 px-3 py-2 shadow-[0_10px_24px_rgba(0,0,0,0.7)] max-w-[245px]">
              <div className="text-[10px] text-[#C8BEAA]">
                {isUgolyok ? 'Кости Уголька' : 'Кости Снежка'}
                {round?.phase === 'resolved' &&
                  outcomeRevealed &&
                  round.snezhok_rerolled_indices.length > 0 && (
                    <span> · переброс {round.snezhok_rerolled_indices.length}</span>
                  )}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#F5D68E] truncate">
                {isRolling
                  ? 'Бросает кости…'
                  : hasActiveBoard && round?.snezhok_hand
                    ? round.snezhok_hand.label
                    : 'Ожидает броска'}
              </div>
              {hasActiveBoard && !isRolling && (
                <div className="text-[13px] tracking-widest text-[#E5BC6B]/90 tabular-nums mt-0.5">
                  {round!.snezhok_dice.map((v) => DIE_UNICODE_FACE[v]).join(' ')}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Floating Outcome / Error Ribbon (Positioned cleanly in mid-lower band without blocking dice) */}
        <div className="flex flex-col items-center justify-end pb-1 gap-1.5">
          {errorMsg && (
            <div className="pointer-events-auto rounded-lg border border-red-400/50 bg-[#2A0E12]/95 px-3.5 py-1.5 text-xs text-red-200 shadow-lg">
              {errorMsg}
            </div>
          )}

          {outcomeBanner && round && (
            <div
              className={`bj-outcome-pop pointer-events-auto inline-flex flex-wrap items-center justify-center gap-2.5 px-4 py-1.5 rounded-xl border ${outcomeBanner.toneClass}`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span className="font-display font-bold tracking-wider text-xs sm:text-sm">
                {outcomeBanner.title}
              </span>
              <span className="opacity-50">·</span>
              <span className={`text-xs sm:text-sm font-bold tabular-nums ${outcomeBanner.deltaClass}`}>
                {round.net_delta > 0
                  ? `+${round.payout.toLocaleString('ru-RU')} з.`
                  : round.net_delta === 0
                    ? `${round.bet.toLocaleString('ru-RU')} з. возврат`
                    : `-${round.bet.toLocaleString('ru-RU')} з.`}
              </span>
            </div>
          )}

          {playerCupGrabbed && (
            <div className="rounded-lg border border-[#FBBF24]/55 bg-[#1B1209]/92 px-3.5 py-1.5 flex items-center gap-2.5 text-xs text-[#FDE68A] shadow-lg">
              <Hand className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
              <span>Потрясите стакан над столом и кликните (или Пробел / кнопка), чтобы высыпать здесь!</span>
              <div className="w-16 h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  ref={shakeBarRef}
                  className="h-full bg-[#FBBF24] origin-left"
                  style={{ transform: 'scaleX(0.15)' }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* COMPACT HALF-HEIGHT SINGLE-ROW BOTTOM CONTROL DOCK (table sits flush against its top border) */}
      <footer className="relative z-30 border-t border-[#D4A853]/30 bg-[#0E0B10]/96 px-3 sm:px-5 py-1.5 sm:py-2">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          {/* Compact Left Hand Summary */}
          <div className="flex items-center gap-1.5 min-w-0 text-xs">
            <span className="font-semibold text-[#F8E7BA] truncate max-w-[110px]">
              {heroDisplayName}:
            </span>
            <span className="font-semibold text-[#BBF7D0] truncate">
              {isRolling
                ? 'Кости катятся…'
                : hasActiveBoard && round?.player_hand
                  ? round.player_hand.label
                  : 'Готовы к броску'}
            </span>
            {isRerollPhase && (
              <span className="hidden xl:inline text-[11px] text-[#D4C7B2] tabular-nums">
                · {round?.bet ?? betAmount} з.
              </span>
            )}
          </div>

          {/* Compact Center Controls (Reroll Die Toggles OR Bet Presets) */}
          {isRerollPhase && hasActiveBoard ? (
            <div className="flex items-center gap-1">
              {round!.player_dice.map((val, idx) => {
                const selected = selectedReroll.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={isRolling}
                    onClick={() => handleToggleDie(idx)}
                    aria-pressed={selected}
                    title={`Кость ${idx + 1} (${val}) — ${selected ? 'перебросить' : 'оставить'}`}
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-md border text-base leading-none transition-colors cursor-pointer tabular-nums ${
                      selected
                        ? 'border-[#FBBF24] bg-[#D4A853]/30 text-[#FEF08A]'
                        : 'border-white/15 bg-[#17131B] text-[#E5DED0] hover:border-[#D4A853]/55'
                    }`}
                  >
                    {DIE_UNICODE_FACE[val]}
                  </button>
                );
              })}
              <button
                type="button"
                disabled={isRolling || selectedReroll.length === 0}
                onClick={() => setSelectedReroll([])}
                className="ml-1 px-2 py-1 rounded-md border border-white/15 bg-[#17131B] hover:border-[#D4A853]/50 text-[11px] text-[#CFC7B8] disabled:opacity-35 cursor-pointer whitespace-nowrap"
              >
                Сброс
              </button>
              <button
                type="button"
                disabled={isRolling || selectedReroll.length === 5}
                onClick={() => setSelectedReroll([0, 1, 2, 3, 4])}
                className="px-2 py-1 rounded-md border border-white/15 bg-[#17131B] hover:border-[#D4A853]/50 text-[11px] text-[#CFC7B8] disabled:opacity-35 cursor-pointer whitespace-nowrap"
              >
                Все 5
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              {BET_PRESETS.map((preset) => {
                const active = betAmount === preset;
                const unaffordable = heroGold < preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={isRolling || unaffordable}
                    onClick={() => handleSelectBet(preset)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-semibold tabular-nums transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap ${
                      active
                        ? 'border-[#FBBF24] bg-[#D4A853]/25 text-[#FEF08A]'
                        : 'border-white/15 bg-[#16121A] text-[#C8C0B2] hover:border-[#D4A853]/55 hover:text-[#FAF0D7]'
                    }`}
                  >
                    {preset} з.
                  </button>
                );
              })}
              <button
                type="button"
                disabled={isRolling || betAmount <= minBet}
                onClick={() => handleSelectBet(Math.max(minBet, Math.floor(betAmount / 2)))}
                className="px-1.5 py-1 rounded-md border border-white/15 bg-[#16121A] hover:border-[#D4A853]/50 text-[11px] font-medium text-[#D5CEC2] disabled:opacity-35 cursor-pointer"
              >
                ½
              </button>
              <button
                type="button"
                disabled={isRolling || betAmount >= Math.min(maxBet, heroGold)}
                onClick={() => handleSelectBet(Math.min(maxBet, heroGold, betAmount * 2))}
                className="px-1.5 py-1 rounded-md border border-white/15 bg-[#16121A] hover:border-[#D4A853]/50 text-[11px] font-medium text-[#D5CEC2] disabled:opacity-35 cursor-pointer"
              >
                ×2
              </button>
            </div>
          )}

          {/* Compact Primary CTA */}
          {isRerollPhase ? (
            <button
              type="button"
              disabled={isRolling}
              onClick={() => void handleConfirmReroll(undefined, false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg border border-[#FDE68A]/75 bg-gradient-to-b from-[#E5A72B] via-[#C68317] to-[#985E0C] hover:from-[#F0B63A] hover:via-[#D59120] hover:to-[#A86A10] disabled:opacity-45 text-xs sm:text-sm font-bold text-[#191005] shadow-[0_6px_16px_rgba(217,155,38,0.28)] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              {selectedReroll.length > 0 ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Перебросить ({selectedReroll.length})</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Оставить и вскрыть</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={!canStartNewRound}
              onClick={() => void handleStartRound(undefined, false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg border border-[#FDE68A]/75 bg-gradient-to-b from-[#E5A72B] via-[#C68317] to-[#985E0C] hover:from-[#F0B63A] hover:via-[#D59120] hover:to-[#A86A10] disabled:opacity-45 disabled:cursor-not-allowed text-xs sm:text-sm font-bold text-[#191005] shadow-[0_6px_16px_rgba(217,155,38,0.3)] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Dices className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isRolling
                  ? 'Кости в воздухе…'
                  : phase === 'resolved'
                    ? `Ещё раз · ${betAmount} з.`
                    : `Бросить кости · ${betAmount} з.`}
              </span>
            </button>
          )}
        </div>
      </footer>

      {/* COMBINATIONS GUIDE MODAL */}
      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Старшинство комбинаций в Покере на костях"
          className="absolute inset-0 z-40 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#D4A853]/55 bg-[#131118] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.9)] max-h-full overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-white/10">
              <div>
                <h4 className="font-display text-base font-semibold text-[#F8E7BA]">
                  Комбинации · Покер на костях
                </h4>
                <p className="text-xs text-[#A8A093] mt-0.5">
                  От самой старшей к младшей (правила «Ведьмака»)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Закрыть правила"
                className="p-1.5 rounded-lg border border-white/15 text-[#C8C0B2] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {DICE_POKER_COMBO_GUIDE.map((row) => (
                <div
                  key={row.rank}
                  className="flex items-center justify-between gap-3 py-2 text-xs sm:text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#F5EFE2] truncate">{row.title}</div>
                    <div className="text-[11px] text-[#9E9587] font-mono tabular-nums">
                      Пример: {row.example}
                    </div>
                  </div>
                  <span
                    className={`font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      row.rank === 'five_of_a_kind'
                        ? 'text-[#FBBF24]'
                        : row.rank === 'four_of_a_kind'
                          ? 'text-[#F59E0B]'
                          : 'text-[#4ADE80]'
                    }`}
                  >
                    {row.note}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-3 pt-3 border-t border-white/10 text-[11px] leading-relaxed text-[#A8A093]">
              Наведите курсор на стол — 3D-стакан последует за рукой. Потрясите его движением
              мыши и нажмите на стол (или Пробел / кнопку броска): кости высыпятся на бархат
              именно в той точке, где вы держали стакан. После первого броска выберите нужные
              3D-кости для переброса и повторите бросок!
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
