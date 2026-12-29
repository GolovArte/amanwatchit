import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  Hand,
  Info,
  LayoutGrid,
  MessageCircle,
  Music,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import {
  CASTLE_RUNIC_SLOTS_BACKDROP,
  createSlotsQuipHistory,
  getCastleSlotsQuipAudioUrl,
  mapSlotOutcomeToMood,
  pickCastleSlotsQuip,
  RUNIC_SLOT_PAYTABLE,
  RUNIC_SLOT_SYMBOL_MAP,
  type SlotsSnezhokMood,
} from '../../idleRpg/castleSlots';
import type { CastleGameHost } from '../../idleRpg/castleLife';
import {
  isRpgSfxMuted,
  playChipBetSfx,
  playCustomAudioTrack,
  playSlotJackpotSfx,
  playSlotLeverPullSfx,
  playSlotReelStopSfx,
  playSlotReelTickSfx,
  playSlotSkullCurseSfx,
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
  CastleSlotsSpinDTO,
  IdleRpgStateDTO,
  RunicSlotOutcome,
  RunicSlotSymbolId,
} from '../../types';
import type { SnezhokDealerAnimState } from './SnezhokDealerPortrait';
import { SnezhokFullBodyPortrait } from './SnezhokFullBodyPortrait';
import { CastleGameHostToggle } from './CastleGameHostToggle';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  RunicSlots3DMachine,
  type RunicSlots3DMachineHandle,
} from './runicSlots3d/RunicSlots3DMachine';

interface CastleRunicSlotsOverlayProps {
  heroDisplayName: string;
  heroGold: number;
  gameHost: CastleGameHost;
  onChangeGameHost: (host: CastleGameHost) => void;
  onSyncIdleState: (nextState: IdleRpgStateDTO) => void;
  onBackToHub: () => void;
  onExit: () => void;
}

const BET_PRESETS = [10, 25, 50, 100, 250, 500] as const;
const EMPTY_HIGHLIGHTED_REELS: ReadonlySet<number> = new Set<number>();

function mapSlotStateToSnezhokAnim(
  isSpinning: boolean,
  outcome: RunicSlotOutcome
): SnezhokDealerAnimState {
  if (isSpinning) return 'dealing';
  switch (outcome) {
    case 'jackpot':
      return 'blackjack';
    case 'big_win':
      return 'win';
    case 'win':
      return 'dealer_bust';
    case 'small_win':
      return 'push';
    case 'skull_curse':
      return 'lose';
    case 'lose':
      return 'bust';
    default:
      return 'idle';
  }
}

function getOutcomeBadge(outcome: RunicSlotOutcome): {
  toneClass: string;
  accentText: string;
} | null {
  switch (outcome) {
    case 'jackpot':
      return {
        toneClass:
          'border-[#FBBF24]/85 bg-[#2A1D06]/96 text-[#FEF08A] shadow-[0_12px_32px_rgba(251,191,36,0.34)]',
        accentText: 'text-[#FDE047]',
      };
    case 'big_win':
      return {
        toneClass:
          'border-[#F59E0B]/80 bg-[#251808]/96 text-[#FDE68A] shadow-[0_10px_28px_rgba(245,158,11,0.24)]',
        accentText: 'text-[#FBBF24]',
      };
    case 'win':
    case 'small_win':
      return {
        toneClass:
          'border-[#4ADE80]/70 bg-[#0C2517]/96 text-[#BBF7D0] shadow-[0_10px_24px_rgba(34,197,94,0.2)]',
        accentText: 'text-[#4ADE80]',
      };
    case 'skull_curse':
      return {
        toneClass:
          'border-[#34D399]/65 bg-[#09201C]/96 text-[#A7F3D0] shadow-[0_10px_26px_rgba(16,185,129,0.22)]',
        accentText: 'text-[#6EE7B7]',
      };
    case 'lose':
      return {
        toneClass:
          'border-white/20 bg-[#17151D]/95 text-[#D5CEC2] shadow-[0_8px_22px_rgba(0,0,0,0.6)]',
        accentText: 'text-[#FCA5A5]',
      };
    default:
      return null;
  }
}

export const CastleRunicSlotsOverlay: React.FC<CastleRunicSlotsOverlayProps> = ({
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

  const machine3DRef = useRef<RunicSlots3DMachineHandle | null>(null);

  const [spinData, setSpinData] = useState<CastleSlotsSpinDTO | null>(null);
  const [betAmount, setBetAmount] = useState<number>(50);
  const [displayReels, setDisplayReels] = useState<
    [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId]
  >(['sword', 'chest', 'potion']);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [isReelThreeAnticipating, setIsReelThreeAnticipating] = useState<boolean>(false);
  const [leverHovered, setLeverHovered] = useState<boolean>(false);
  const [showOutcome, setShowOutcome] = useState<boolean>(false);
  const [revealedOutcome, setRevealedOutcome] = useState<RunicSlotOutcome>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [paytableOpen, setPaytableOpen] = useState<boolean>(false);
  const [backdropFailed, setBackdropFailed] = useState<boolean>(false);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => isRpgSfxMuted());
  const [bgmMuted, setBgmMuted] = useState<boolean>(() => isBlackjackBgmMuted());
  const [activeBgmTrack, setActiveBgmTrack] = useState<BlackjackBgmTrack | null>(null);
  const [actionSeq, setActionSeq] = useState<number>(0);
  const [danceTrigger, setDanceTrigger] = useState<number>(0);
  const [danceMode, setDanceMode] = useState<boolean>(false);

  // Optimistic / revealed gold display so gold updates visually when the final 3D reel settles
  const [displayedGold, setDisplayedGold] = useState<number>(heroGold);
  const pendingStateRef = useRef<IdleRpgStateDTO | null>(null);
  const onSyncIdleStateRef = useRef(onSyncIdleState);
  useEffect(() => {
    onSyncIdleStateRef.current = onSyncIdleState;
  }, [onSyncIdleState]);

  useEffect(() => {
    if (!isSpinning) {
      setDisplayedGold(heroGold);
    }
  }, [heroGold, isSpinning]);

  const quipHistoryRef = useRef(createSlotsQuipHistory());
  const [quipState, setQuipState] = useState<{
    mood: SlotsSnezhokMood;
    text: string;
    seq: number;
  }>(() => ({
    mood: 'idle',
    text: pickCastleSlotsQuip(gameHost, 'idle', null, quipHistoryRef.current),
    seq: 0,
  }));

  const pushQuip = useCallback((mood: SlotsSnezhokMood) => {
    setQuipState((prev) => ({
      mood,
      text: pickCastleSlotsQuip(gameHostRef.current, mood, prev.text, quipHistoryRef.current),
      seq: prev.seq + 1,
    }));
  }, []);

  const isMountedRef = useRef<boolean>(true);
  const tickIntervalRef = useRef<number | null>(null);
  const spinFallbackTimerRef = useRef<number | null>(null);

  const clearSpinFallbackTimer = useCallback(() => {
    if (spinFallbackTimerRef.current !== null) {
      window.clearTimeout(spinFallbackTimerRef.current);
      spinFallbackTimerRef.current = null;
    }
  }, []);

  const stopTickInterval = useCallback(() => {
    if (tickIntervalRef.current !== null) {
      window.clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopTickInterval();
      clearSpinFallbackTimer();
      if (pendingStateRef.current) {
        onSyncIdleStateRef.current(pendingStateRef.current);
        pendingStateRef.current = null;
      }
    };
  }, [clearSpinFallbackTimer, stopTickInterval]);

  // Load initial slot session state and snap 3D reels to last saved symbols
  useEffect(() => {
    let active = true;
    api
      .getCastleSlotsState()
      .then((res) => {
        if (!active) return;
        setSpinData(res.spin);
        setDisplayReels(res.spin.reels);
        setDisplayedGold(res.state.hero.gold);
        machine3DRef.current?.syncReelsInstant(res.spin.reels);
        onSyncIdleStateRef.current(res.state);
      })
      .catch(() => {
        // Non-fatal; machine remains playable with default initial display
      });
    return () => {
      active = false;
    };
  }, []);

  // Play active host's slots song (Snezhok or Ugolyok), then loop High Stakes
  useEffect(() => {
    startCastleGameMusicSequence('slots', {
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
    quipHistoryRef.current = createSlotsQuipHistory();
    setQuipState((prev) => ({
      mood: 'idle',
      text: pickCastleSlotsQuip(gameHost, 'idle', null, quipHistoryRef.current),
      seq: prev.seq + 1,
    }));
  }, [gameHost]);

  // Play voiced slots quip for active host (Snezhok voiced; Ugolyok silent until voiced)
  useEffect(() => {
    const audioUrl = getCastleSlotsQuipAudioUrl(gameHost, quipState.mood, quipState.text);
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

  const minBet = spinData?.min_bet ?? 10;
  const maxBet = spinData?.max_bet ?? 1000;
  const effectiveGold = displayedGold;

  const canSpin = !isSpinning && effectiveGold >= betAmount && betAmount >= minBet;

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

  const handleSelectBet = (value: number) => {
    if (isSpinning) return;
    const clamped = Math.max(minBet, Math.min(maxBet, Math.round(value)));
    setBetAmount(clamped);
    setErrorMsg(null);
    playChipBetSfx();
  };

  const handleSpin = useCallback(
    async (fromLeverDrag = false) => {
      if (isSpinning) return;
      if (effectiveGold < betAmount) {
        setErrorMsg('Недостаточно золота для этой ставки.');
        return;
      }

      stopTickInterval();
      setErrorMsg(null);
      setIsSpinning(true);
      setIsReelThreeAnticipating(false);
      setShowOutcome(false);
      setRevealedOutcome(null);
      setActionSeq((s) => s + 1);

      // Deduct wager visually right away for crisp arcade responsiveness
      setDisplayedGold((g) => Math.max(0, g - betAmount));

      playSlotLeverPullSfx();
      pushQuip('spinning');
      machine3DRef.current?.startSpin(fromLeverDrag);

      // Subtle mechanical ratchet ticking while 3D drums spin
      let tickStep = 0;
      tickIntervalRef.current = window.setInterval(() => {
        tickStep += 1;
        playSlotReelTickSfx(tickStep % 3);
      }, 115);

      try {
        const res = await api.spinCastleSlots(betAmount);
        if (!isMountedRef.current) {
          stopTickInterval();
          onSyncIdleStateRef.current(res.state);
          return;
        }
        pendingStateRef.current = res.state;
        const reducedMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        let settled = false;
        const completeSpinUi = () => {
          if (settled) return;
          settled = true;
          clearSpinFallbackTimer();
          if (!isMountedRef.current) return;
          stopTickInterval();
          setIsReelThreeAnticipating(false);
          setDisplayReels(res.spin.reels);
          setSpinData(res.spin);
          setDisplayedGold(res.state.hero.gold);
          setRevealedOutcome(res.spin.outcome);
          setShowOutcome(true);
          setIsSpinning(false);
          setActionSeq((s) => s + 1);

          if (pendingStateRef.current) {
            onSyncIdleStateRef.current(pendingStateRef.current);
            pendingStateRef.current = null;
          }

          if (res.quest_clue_awarded) {
            notifyEldoriaClueAwarded(res.quest_clue_awarded);
          }

          pushQuip(mapSlotOutcomeToMood(res.spin.outcome));

          if (res.spin.outcome === 'jackpot') {
            playSlotJackpotSfx(true);
          } else if (
            res.spin.outcome === 'big_win' ||
            res.spin.outcome === 'win' ||
            res.spin.outcome === 'small_win'
          ) {
            playSlotJackpotSfx(false);
          } else if (res.spin.outcome === 'skull_curse') {
            playSlotSkullCurseSfx();
          }
        };

        clearSpinFallbackTimer();
        if (machine3DRef.current) {
          spinFallbackTimerRef.current = window.setTimeout(completeSpinUi, 5500);
          machine3DRef.current.resolveSpin({
            reels: res.spin.reels,
            outcome: res.spin.outcome,
            reducedMotion,
            onAnticipationChange: (anticipating) => {
              if (!isMountedRef.current) return;
              setIsReelThreeAnticipating(anticipating);
            },
            onReelStopped: (idx, sym) => {
              if (!isMountedRef.current) return;
              const symKind =
                sym === 'rune' || sym === 'chest'
                  ? 'high'
                  : sym === 'skull'
                    ? 'skull'
                    : 'normal';
              setDisplayReels((prev) => {
                const next: [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId] = [
                  ...prev,
                ];
                next[idx] = sym;
                return next;
              });
              playSlotReelStopSfx(idx, symKind);
              if (idx === 2) {
                stopTickInterval();
                setIsReelThreeAnticipating(false);
              }
            },
            onAllSettled: completeSpinUi,
          });
        } else {
          spinFallbackTimerRef.current = window.setTimeout(completeSpinUi, 400);
        }
      } catch (err) {
        stopTickInterval();
        clearSpinFallbackTimer();
        if (!isMountedRef.current) return;
        machine3DRef.current?.abortSpin();
        setIsSpinning(false);
        setIsReelThreeAnticipating(false);
        setDisplayedGold(heroGold);
        const message =
          err instanceof ApiError
            ? err.message
            : 'Не удалось запустить Рунический автомат. Попробуйте ещё раз.';
        setErrorMsg(message);
      }
    },
    [
      betAmount,
      clearSpinFallbackTimer,
      effectiveGold,
      heroGold,
      isSpinning,
      pushQuip,
      stopTickInterval,
    ]
  );

  // Stable callback ref so memoized RunicSlots3DMachine never re-renders due to a new inline arrow function
  const handleSpinRef = useRef(handleSpin);
  handleSpinRef.current = handleSpin;
  const handlePullSpin = useCallback((fromLeverDrag: boolean) => {
    void handleSpinRef.current(fromLeverDrag);
  }, []);

  // Keyboard shortcuts: Space to spin, Esc to return
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') {
        if (paytableOpen) {
          e.preventDefault();
          setPaytableOpen(false);
        } else if (!isSpinning) {
          e.preventDefault();
          onBackToHub();
        }
      } else if (e.key === ' ' && !paytableOpen && canSpin) {
        e.preventDefault();
        void handleSpin(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canSpin, handleSpin, isSpinning, onBackToHub, paytableOpen]);

  const snezhokAnimState = useMemo(
    () => mapSlotStateToSnezhokAnim(isSpinning, showOutcome ? revealedOutcome : null),
    [isSpinning, revealedOutcome, showOutcome]
  );

  const outcomePresentation = showOutcome ? getOutcomeBadge(revealedOutcome) : null;

  // Highlight matching 3D reels on win or skull curse
  const highlightedReelIndices = useMemo(() => {
    if (!showOutcome || !revealedOutcome || revealedOutcome === 'lose') {
      return EMPTY_HIGHLIGHTED_REELS;
    }
    const counts: Record<string, number[]> = {};
    displayReels.forEach((sym, i) => {
      if (!counts[sym]) counts[sym] = [];
      counts[sym].push(i);
    });
    if (revealedOutcome === 'skull_curse') {
      return new Set<number>(counts.skull ?? []);
    }
    const winners = new Set<number>();
    Object.entries(counts).forEach(([sym, idxs]) => {
      if (sym === 'skull') return;
      if (idxs.length >= 2 || sym === 'rune') {
        idxs.forEach((i) => winners.add(i));
      }
    });
    return winners;
  }, [displayReels, revealedOutcome, showOutcome]);

  return (
    <section
      aria-label="Фэнтези-слоты: Рунический автомат"
      className="relative w-full min-h-[760px] sm:min-h-[820px] lg:min-h-[870px] xl:min-h-[910px] overflow-hidden bg-[#0A090D] flex flex-col justify-between select-none"
    >
      {/* Candlelit Dwarven Parlor Backdrop */}
      {!backdropFailed ? (
        <img
          src={CASTLE_RUNIC_SLOTS_BACKDROP}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none opacity-75"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#2B1A0E_0%,#140E0D_60%,#08070A_100%)] pointer-events-none"
        />
      )}

      {/* Measured contrast vignette & top/bottom scrims */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_42%_48%,rgba(16,11,8,0.28)_0%,rgba(8,7,10,0.78)_72%,rgba(5,5,8,0.94)_100%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-20 pointer-events-none bg-gradient-to-b from-[#07070A]/92 via-[#07070A]/60 to-transparent"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-28 pointer-events-none bg-gradient-to-t from-[#07070A]/96 to-transparent"
      />

      {/* TOP HUD BAR (solid surface, no backdrop-blur over WebGL) */}
      <header className="relative z-30 flex items-center justify-between gap-2.5 px-4 sm:px-6 pt-3 pb-2 border-b border-[#D4A853]/20 bg-[#0A080C]/85">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-display text-base sm:text-lg font-semibold text-[#F8E7BA] tracking-wide truncate">
              Рунический автомат
            </h3>
            <span className="hidden md:inline text-[11px] text-[#C8BEAA]/80">
              3D гномий автомат · 3 барабана · До ×35 · {heroDisplayName}
            </span>
          </div>
          {spinData && spinData.spins_played > 0 && (
            <div className="text-[11px] text-[#B9B2A3] tabular-nums mt-0.5">
              Круток: {spinData.spins_played} · Побед: {spinData.spins_won} · Сессия:{' '}
              <span
                className={
                  spinData.net_session_gold > 0
                    ? 'text-[#4ADE80] font-semibold'
                    : spinData.net_session_gold < 0
                      ? 'text-[#FCA5A5] font-semibold'
                      : 'text-[#E5E2DC]'
                }
              >
                {spinData.net_session_gold > 0
                  ? `+${spinData.net_session_gold}`
                  : spinData.net_session_gold}{' '}
                з.
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <CastleGameHostToggle
            host={gameHost}
            onChange={onChangeGameHost}
            disabled={isSpinning}
          />

          <div className="flex items-center gap-1.5 text-sm sm:text-base font-semibold text-[#FDE68A] tabular-nums">
            <Coins className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span>{effectiveGold.toLocaleString('ru-RU')} з.</span>
          </div>

          <button
            type="button"
            onClick={() => setPaytableOpen((v) => !v)}
            aria-expanded={paytableOpen}
            title="Таблица выплат и правил"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4A853]/35 bg-[#141118] hover:bg-[#1E1C24] hover:border-[#E5BC6B]/70 text-xs font-medium text-[#F5EFE2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
            <span className="hidden sm:inline">Выплаты</span>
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
                  : 'Включить музыку автомата'
                : activeBgmTrack
                  ? `Выключить музыку (${activeBgmTrack.title})`
                  : 'Выключить музыку автомата'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              bgmMuted
                ? 'border-white/15 bg-[#141118] text-[#8E867B] hover:bg-[#1E1C24]'
                : 'border-[#D4A853]/35 bg-[#141118] text-[#F5EFE2] hover:bg-[#1E1C24] hover:border-[#E5BC6B]/70'
            }`}
          >
            <Music
              className={`w-3.5 h-3.5 shrink-0 ${bgmMuted ? 'text-[#8E867B]' : 'text-[#FBBF24]'}`}
            />
            <span className="hidden md:inline max-w-[130px] truncate">
              {bgmMuted ? 'Без музыки' : activeBgmTrack ? activeBgmTrack.title : 'Музыка'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleSfx}
            aria-pressed={sfxMuted}
            title={sfxMuted ? 'Включить звуки автомата' : 'Выключить звуки автомата'}
            className={`inline-flex items-center justify-center p-1.5 rounded-lg border text-xs transition-colors shrink-0 cursor-pointer ${
              sfxMuted
                ? 'border-white/15 bg-[#141118] text-[#8E867B] hover:bg-[#1E1C24]'
                : 'border-[#D4A853]/35 bg-[#141118] text-[#FBBF24] hover:bg-[#1E1C24]'
            }`}
          >
            {sfxMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            disabled={isSpinning}
            onClick={onBackToHub}
            title={
              gameHost === 'ugolyok'
                ? 'Выбрать другую игру с Угольком'
                : 'Выбрать другую игру со Снежком'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#141118] hover:bg-[#1E1C24] hover:border-[#D4A853]/55 disabled:opacity-40 text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Все игры</span>
          </button>

          <button
            type="button"
            disabled={isSpinning}
            onClick={onExit}
            title="Вернуться в комнаты замка"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#141118] hover:bg-[#1E1C24] hover:border-[#D4A853]/55 disabled:opacity-40 text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">В замок</span>
          </button>
        </div>
      </header>

      {/* MAIN STAGE: Full 3D Dwarven Slot Machine + Full-Height Standing Snezhok (unclipped!) */}
      <div className="relative z-10 flex-1 flex flex-col lg:flex-row items-center lg:items-end justify-between gap-2 sm:gap-4 px-2 sm:px-5 lg:px-8 pt-2 pb-1">
        {/* LEFT/CENTER: Unobstructed Full 3D Slot Machine Viewport */}
        <div className="relative flex-1 w-full h-[520px] sm:h-[620px] lg:h-[700px] xl:h-[740px] min-w-0 flex flex-col items-center justify-center">
          <div className="relative w-full h-full">
            <RunicSlots3DMachine
              ref={machine3DRef}
              canSpin={canSpin}
              isSpinning={isSpinning}
              displayReels={displayReels}
              highlightedReelIndices={highlightedReelIndices}
              outcome={revealedOutcome}
              showOutcome={showOutcome}
              onPullSpin={handlePullSpin}
              onLeverHoverChange={setLeverHovered}
            />
          </div>

          {/* Floating Non-Blocking Outcome / Lever Hint Ribbon anchored cleanly near bottom of 3D stage */}
          <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex flex-col items-center justify-end px-3 gap-1.5">
            {errorMsg ? (
              <div className="pointer-events-auto rounded-lg border border-red-400/50 bg-[#2A0E12]/96 px-3.5 py-1.5 text-center text-xs text-red-200 shadow-lg">
                {errorMsg}
              </div>
            ) : showOutcome && outcomePresentation && spinData?.combo_label ? (
              <div
                className={`bj-outcome-pop pointer-events-auto inline-flex flex-wrap items-center justify-center gap-2.5 rounded-xl border px-4 py-1.5 text-xs sm:text-sm ${outcomePresentation.toneClass}`}
              >
                <span className="font-semibold tracking-wide">{spinData.combo_label}</span>
                <span className="opacity-50">·</span>
                <span className={`font-bold tabular-nums whitespace-nowrap ${outcomePresentation.accentText}`}>
                  {spinData.payout > 0
                    ? `+${spinData.payout.toLocaleString('ru-RU')} з. (×${spinData.multiplier})`
                    : `-${spinData.bet.toLocaleString('ru-RU')} з.`}
                </span>
              </div>
            ) : isReelThreeAnticipating ? (
              <div className="rounded-xl border border-[#FBBF24]/70 bg-[#261A07]/95 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-[#FEF08A] shadow-lg">
                Два совпадения! Третий барабан на взводе…
              </div>
            ) : leverHovered && canSpin ? (
              <div className="rounded-lg border border-[#FBBF24]/55 bg-[#1B1209]/94 px-3 py-1 flex items-center gap-1.5 text-xs text-[#FDE68A] shadow-lg">
                <Hand className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                <span>Потяните 3D-рычаг вниз или нажмите, чтобы запустить барабаны</span>
              </div>
            ) : null}
          </div>
        </div>

        {/* RIGHT EDGE: Full-Height Standing Snezhok (Head-to-Boots, pose changes & tavern dance!) */}
        <aside className="w-full lg:w-[360px] xl:w-[405px] shrink-0 flex flex-col items-center justify-end gap-2 pb-1">
          {/* Host Speech Bubble cleanly above her head */}
          <div className="relative w-full max-w-[345px] rounded-xl border border-[#D4A853]/55 bg-[#120F16]/96 px-3.5 py-2.5 shadow-[0_12px_30px_rgba(0,0,0,0.78)]">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span
                className={`text-[11px] font-semibold ${
                  isUgolyok ? 'text-[#FDA4AF]' : 'text-[#E5BC6B]'
                }`}
              >
                {isUgolyok ? 'Уголёк наблюдает' : 'Снежок наблюдает'}
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setDanceMode((prev) => {
                      const next = !prev;
                      if (next) setDanceTrigger((d) => d + 1);
                      return next;
                    });
                  }}
                  aria-pressed={danceMode}
                  title={
                    danceMode
                      ? 'Остановить танец'
                      : isUgolyok
                        ? 'Попросить Уголька станцевать'
                        : 'Попросить Снежка станцевать'
                  }
                  className={`inline-flex items-center gap-1 text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                    danceMode
                      ? 'text-[#FDE047] font-semibold'
                      : 'text-[#BFB4A2] hover:text-[#FDE68A]'
                  }`}
                >
                  <Music className="w-3 h-3" />
                  <span>{danceMode ? 'Танцует!' : 'Танец'}</span>
                </button>
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => pushQuip('tease')}
                  title={
                    isUgolyok ? 'Услышать ещё фразу от Уголька' : 'Услышать ещё шутку от Снежка'
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-[#BFB4A2] hover:text-[#FDE68A] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>Ещё шутку</span>
                </button>
              </div>
            </div>
            <p className="text-xs sm:text-[13px] leading-snug text-[#F6F0E4]">
              «{quipState.text}»
            </p>
            <span
              aria-hidden="true"
              className="hidden lg:block absolute -bottom-[7px] left-1/2 -translate-x-1/2 w-3 h-3 rotate-45 border-b border-r border-[#D4A853]/55 bg-[#120F16]/96"
            />
          </div>

          {/* Full-Body Standing Host (Head to Boots, full natural height, click to dance & tease!) */}
          <button
            type="button"
            disabled={isSpinning}
            onClick={() => {
              pushQuip('tease');
              setDanceTrigger((d) => d + 1);
            }}
            title={
              isUgolyok
                ? 'Нажмите на Уголька — станцует и пошутит!'
                : 'Нажмите на Снежка — станцует и пошутит!'
            }
            className="relative shrink-0 flex items-end justify-center cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]/70 rounded-xl overflow-visible"
          >
            <SnezhokFullBodyPortrait
              key={gameHost}
              host={gameHost}
              state={snezhokAnimState}
              quipTrigger={quipState.text}
              actionTrigger={actionSeq + quipState.seq}
              danceTrigger={danceTrigger}
              dancing={danceMode}
              className="h-[420px] w-[280px] sm:h-[490px] sm:w-[327px] lg:h-[550px] lg:w-[367px] xl:h-[600px] xl:w-[400px]"
            />
          </button>
        </aside>
      </div>

      {/* UNIFIED COMPACT BOTTOM CONTROL DOCK (no backdrop-blur over WebGL) */}
      <footer className="relative z-30 border-t border-[#D4A853]/25 bg-[#0C090F]/96 px-3 sm:px-6 py-2.5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
          {/* Bet Chip Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="hidden xl:inline text-[11px] text-[#A89F8F] mr-1">Ставка:</span>
            {BET_PRESETS.map((preset) => {
              const active = betAmount === preset;
              const unaffordable = effectiveGold < preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={isSpinning || unaffordable}
                  onClick={() => handleSelectBet(preset)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold tabular-nums transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap ${
                    active
                      ? 'border-[#FBBF24] bg-[#D4A853]/28 text-[#FEF08A]'
                      : 'border-white/15 bg-[#141118] text-[#C8C0B2] hover:border-[#D4A853]/55 hover:text-[#FAF0D7]'
                  }`}
                >
                  {preset} з.
                </button>
              );
            })}

            <button
              type="button"
              disabled={isSpinning || betAmount <= minBet}
              onClick={() => handleSelectBet(Math.max(minBet, Math.floor(betAmount / 2)))}
              className="px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#141118] hover:border-[#D4A853]/50 text-xs font-medium text-[#D5CEC2] disabled:opacity-35 cursor-pointer"
            >
              ½
            </button>
            <button
              type="button"
              disabled={isSpinning || betAmount >= Math.min(maxBet, effectiveGold)}
              onClick={() =>
                handleSelectBet(Math.min(maxBet, effectiveGold, betAmount * 2))
              }
              className="px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#141118] hover:border-[#D4A853]/50 text-xs font-medium text-[#D5CEC2] disabled:opacity-35 cursor-pointer"
            >
              ×2
            </button>
          </div>

          {/* Quick Reference Legend (desktop) */}
          <div className="hidden 2xl:flex items-center gap-2.5 text-[11px] text-[#B8AE9E] tabular-nums">
            <span>3× Руна: ×35</span>
            <span aria-hidden="true">·</span>
            <span>3× Сундук: ×15</span>
            <span aria-hidden="true">·</span>
            <span>3× Зелье: ×8</span>
            <span aria-hidden="true">·</span>
            <span>3× Меч: ×6</span>
          </div>

          {/* Primary Spin CTA Button */}
          <button
            type="button"
            disabled={!canSpin}
            onClick={() => void handleSpin(false)}
            title="Или потяните 3D-рычаг автомата вниз (Пробел)"
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl border border-[#FDE68A]/75 bg-gradient-to-b from-[#E5A72B] via-[#C68317] to-[#985E0C] hover:from-[#F0B63A] hover:via-[#D59120] hover:to-[#A86A10] active:translate-y-[1px] disabled:opacity-45 disabled:cursor-not-allowed text-xs sm:text-sm font-bold text-[#191005] shadow-[0_6px_22px_rgba(217,155,38,0.34)] transition-all cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {isSpinning
                ? 'Барабаны крутятся…'
                : `Дёрнуть рычаг · ${betAmount} з.`}
            </span>
          </button>
        </div>
      </footer>

      {/* PAYTABLE DRAWER / MODAL OVERLAY */}
      {paytableOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Таблица выплат Рунического автомата"
          className="absolute inset-0 z-40 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPaytableOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#D4A853]/55 bg-[#131118] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.9)] max-h-full overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-white/10">
              <div>
                <h4 className="font-display text-base font-semibold text-[#F8E7BA]">
                  Таблица выплат · Рунический автомат
                </h4>
                <p className="text-xs text-[#A8A093] mt-0.5">
                  Символы на 3 гномьих барабанах и множители ставки
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaytableOpen(false)}
                aria-label="Закрыть таблицу выплат"
                className="p-1.5 rounded-lg border border-white/15 text-[#C8C0B2] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {RUNIC_SLOT_PAYTABLE.map((row) => {
                const sym = RUNIC_SLOT_SYMBOL_MAP[row.symbol];
                return (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex items-center -space-x-1.5 shrink-0">
                        {Array.from({ length: row.count }).map((_, i) => (
                          <img
                            key={i}
                            src={sym.imageUrl}
                            alt={sym.name}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full border border-[#D4A853]/55 object-cover bg-[#0E0D12]"
                          />
                        ))}
                      </div>
                      <span
                        className={`text-xs sm:text-sm truncate ${
                          row.isCurse
                            ? 'text-[#6EE7B7]'
                            : row.highlight
                              ? 'text-[#FEF08A] font-semibold'
                              : 'text-[#EAE3D5]'
                        }`}
                      >
                        {row.title}
                      </span>
                    </div>
                    <span
                      className={`text-xs sm:text-sm font-bold tabular-nums shrink-0 ${
                        row.isCurse
                          ? 'text-[#FCA5A5]'
                          : row.highlight
                            ? 'text-[#FBBF24]'
                            : 'text-[#4ADE80]'
                      }`}
                    >
                      {row.multiplierText}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 pt-3 border-t border-white/10 text-[11px] leading-relaxed text-[#A8A093]">
              Три одинаковых символа приносят крупный выигрыш. Две одинаковые иконки без
              черепа на третьем барабане тоже платят! Проклятый череп сбивает парные
              комбинации, а два или три черепа вызывают насмешки{' '}
              {isUgolyok ? 'Уголька' : 'Снежка'}.
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
