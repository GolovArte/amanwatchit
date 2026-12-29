import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  Hand,
  Layers,
  LayoutGrid,
  Music,
  Plus,
  Sparkles,
  TrendingUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import {
  CASTLE_BLACKJACK_TABLE_BACKDROP,
  createBlackjackQuipHistory,
  getCastleBlackjackQuipAudioUrl,
  pickCastleBlackjackQuip,
  type BlackjackSnezhokMood,
  type CastleGameHost,
} from '../../idleRpg/castleLife';
import {
  playBlackjackLoseSfx,
  playBlackjackWinSfx,
  playCardDealSfx,
  playCardFlipSfx,
  playChipBetSfx,
  playCustomAudioTrack,
  stopDialogueAudio,
} from '../../idleRpg/soundEffects';
import {
  isBlackjackBgmMuted,
  isCastleIntroVocalTrack,
  setBlackjackBgmMuted,
  startBlackjackBetMusicSequence,
  stopBlackjackBgm,
  type BlackjackBgmTrack,
} from '../../idleRpg/blackjackMusic';
import type {
  BlackjackCardDTO,
  BlackjackOutcome,
  BlackjackSuit,
  CastleBlackjackAction,
  CastleBlackjackHandDTO,
  IdleRpgStateDTO,
} from '../../types';
import {
  deriveSnezhokDealerAnimState,
  SnezhokDealerPortrait,
} from './SnezhokDealerPortrait';
import { CastleGameHostToggle } from './CastleGameHostToggle';
import { useNyQuest } from '../nyQuest/NyQuestProvider';

interface CastleBlackjackOverlayProps {
  heroDisplayName: string;
  heroGold: number;
  gameHost: CastleGameHost;
  onChangeGameHost: (host: CastleGameHost) => void;
  onSyncIdleState: (nextState: IdleRpgStateDTO) => void;
  onBackToHub?: () => void;
  onExit: () => void;
}

const CHIP_PRESETS = [10, 25, 50, 100, 250, 500] as const;

const SUIT_GLYPH: Record<BlackjackSuit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const SUIT_IS_RED: Record<BlackjackSuit, boolean> = {
  spades: false,
  hearts: true,
  diamonds: true,
  clubs: false,
};

function computeVisibleCardsTotal(cards: BlackjackCardDTO[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.hidden) continue;
    if (card.rank === 'A') {
      total += 11;
      aces += 1;
    } else if (card.rank === 'K' || card.rank === 'Q' || card.rank === 'J') {
      total += 10;
    } else {
      total += Number(card.rank) || 0;
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return { total, soft: aces > 0 && total <= 21 };
}

function getOutcomePresentation(
  outcome: BlackjackOutcome | null,
  host: CastleGameHost
): {
  title: string;
  toneClass: string;
  mood: BlackjackSnezhokMood;
} | null {
  const isUgolyok = host === 'ugolyok';
  switch (outcome) {
    case 'blackjack':
      return {
        title: 'БЛЭКДЖЕК · 3 К 2',
        toneClass:
          'border-[#FBBF24]/80 bg-[#2A1E08]/95 text-[#FEF08A] shadow-[0_12px_32px_rgba(251,191,36,0.28)]',
        mood: 'blackjack',
      };
    case 'win':
      return {
        title: 'ПОБЕДА',
        toneClass:
          'border-[#4ADE80]/75 bg-[#0C2617]/95 text-[#BBF7D0] shadow-[0_12px_32px_rgba(34,197,94,0.22)]',
        mood: 'win',
      };
    case 'dealer_bust':
      return {
        title: isUgolyok ? 'ПЕРЕБОР У УГОЛЬКА' : 'ПЕРЕБОР У СНЕЖКА',
        toneClass:
          'border-[#4ADE80]/75 bg-[#0C2617]/95 text-[#BBF7D0] shadow-[0_12px_32px_rgba(34,197,94,0.22)]',
        mood: 'dealer_bust',
      };
    case 'push':
      return {
        title: 'НИЧЬЯ',
        toneClass:
          'border-[#D4A853]/65 bg-[#1D1912]/95 text-[#F5E0A8] shadow-[0_10px_28px_rgba(0,0,0,0.6)]',
        mood: 'push',
      };
    case 'bust':
      return {
        title: 'ПЕРЕБОР',
        toneClass:
          'border-[#F87171]/70 bg-[#2B1014]/95 text-[#FECACA] shadow-[0_12px_32px_rgba(239,68,68,0.22)]',
        mood: 'bust',
      };
    case 'lose':
      return {
        title: isUgolyok ? 'УГОЛЁК ВЫИГРАЛА' : 'СНЕЖОК ВЫИГРАЛА',
        toneClass:
          'border-[#F87171]/70 bg-[#2B1014]/95 text-[#FECACA] shadow-[0_12px_32px_rgba(239,68,68,0.22)]',
        mood: 'lose',
      };
    default:
      return null;
  }
}

interface PlayingCardViewProps {
  card: BlackjackCardDTO;
  owner: 'dealer' | 'player';
  index: number;
  faceUp: boolean;
  dealDelayMs?: number;
  highlightGold?: boolean;
  dimmed?: boolean;
}

const PlayingCardView: React.FC<PlayingCardViewProps> = ({
  card,
  owner,
  index,
  faceUp,
  dealDelayMs = 0,
  highlightGold = false,
  dimmed = false,
}) => {
  const glyph = SUIT_GLYPH[card.suit] ?? '♠';
  const isRed = SUIT_IS_RED[card.suit] ?? false;
  const inkColor = isRed ? 'text-[#B91C1C]' : 'text-[#16161D]';
  const dealAnimClass = owner === 'dealer' ? 'bj-card-deal-dealer' : 'bj-card-deal-player';

  return (
    <div
      style={{
        animationDelay: `${dealDelayMs}ms`,
        marginLeft: index === 0 ? 0 : '-18px',
        zIndex: 10 + index,
      }}
      className={`${dealAnimClass} bj-card-perspective relative w-[64px] h-[94px] sm:w-[82px] sm:h-[118px] md:w-[92px] md:h-[132px] shrink-0 select-none transition-opacity duration-200 ${
        dimmed ? 'opacity-65' : 'opacity-100'
      }`}
    >
      <div className={`bj-card-3d-inner ${faceUp ? 'is-face-up' : ''}`}>
        {/* Card Back (Ornate Crimson & Gold Filigree) */}
        <div
          aria-hidden={faceUp}
          className="bj-card-face rounded-xl border-2 border-[#D4A853]/85 bg-gradient-to-br from-[#5C121D] via-[#3A0A13] to-[#23060C] p-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.75)]"
        >
          <div className="w-full h-full rounded-lg border border-[#F5D076]/55 bg-[radial-gradient(circle_at_center,rgba(212,168,83,0.22)_0%,transparent_66%)] flex items-center justify-center relative overflow-hidden">
            <div className="w-7 h-7 sm:w-9 sm:h-9 rotate-45 border border-[#E5BC6B]/65 bg-[#4B0E18]/80 flex items-center justify-center">
              <span className="-rotate-45 text-[#F5D076] text-xs sm:text-sm font-display font-bold">
                ✦
              </span>
            </div>
          </div>
        </div>

        {/* Card Front (Crisp Ivory Playing Card) */}
        <div
          aria-hidden={!faceUp}
          className={`bj-card-face bj-card-front rounded-xl border-2 bg-gradient-to-b from-[#FFFDF8] via-[#FBF7EE] to-[#F2E9D6] shadow-[0_12px_26px_rgba(0,0,0,0.72)] flex flex-col justify-between p-1.5 sm:p-2 ${
            highlightGold
              ? 'border-[#FBBF24] ring-2 ring-[#FBBF24]/50'
              : 'border-[#E6DCC6]'
          }`}
        >
          <div className={`flex flex-col items-start leading-none font-bold ${inkColor}`}>
            <span className="text-sm sm:text-base md:text-lg tracking-tight tabular-nums">
              {card.rank}
            </span>
            <span className="text-xs sm:text-sm -mt-0.5">{glyph}</span>
          </div>

          <div
            className={`self-center text-2xl sm:text-3xl md:text-4xl leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.08)] ${inkColor}`}
          >
            {glyph}
          </div>

          <div
            className={`flex flex-col items-end leading-none font-bold rotate-180 self-end ${inkColor}`}
          >
            <span className="text-sm sm:text-base md:text-lg tracking-tight tabular-nums">
              {card.rank}
            </span>
            <span className="text-xs sm:text-sm -mt-0.5">{glyph}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CastleBlackjackOverlay: React.FC<CastleBlackjackOverlayProps> = ({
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

  const [hand, setHand] = useState<CastleBlackjackHandDTO | null>(null);
  const [betAmount, setBetAmount] = useState<number>(50);
  const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [backdropFailed, setBackdropFailed] = useState<boolean>(false);

  // Staggered dealer reveal state
  const [revealedDealerCount, setRevealedDealerCount] = useState<number>(2);
  const [dealerHoleFlipped, setDealerHoleFlipped] = useState<boolean>(false);
  const [outcomeRevealed, setOutcomeRevealed] = useState<boolean>(false);
  const [isRevealingDealer, setIsRevealingDealer] = useState<boolean>(false);
  const [isDealingBurst, setIsDealingBurst] = useState<boolean>(false);
  const [dealActionSeq, setDealActionSeq] = useState<number>(0);

  // Blackjack table background music state
  const [bgmMuted, setBgmMuted] = useState<boolean>(() => isBlackjackBgmMuted());
  const bgmMutedRef = useRef<boolean>(bgmMuted);
  const [activeBgmTrack, setActiveBgmTrack] = useState<BlackjackBgmTrack | null>(null);
  const activeBgmTrackRef = useRef<BlackjackBgmTrack | null>(null);

  // Session counters & host dealer banter (recency-weighted anti-repetition history)
  const quipHistoryRef = useRef(createBlackjackQuipHistory());
  const [sessionStats, setSessionStats] = useState({ hands: 0, wins: 0, netGold: 0 });
  const [dealerQuipState, setDealerQuipState] = useState<{
    mood: BlackjackSnezhokMood;
    text: string;
    isWelcome: boolean;
    seq: number;
  }>(() => ({
    mood: 'idle',
    text: pickCastleBlackjackQuip(gameHost, 'idle', null, quipHistoryRef.current),
    isWelcome: true,
    seq: 0,
  }));
  const dealerQuip = dealerQuipState.text;

  const onSyncIdleStateRef = useRef(onSyncIdleState);
  useEffect(() => {
    onSyncIdleStateRef.current = onSyncIdleState;
  }, [onSyncIdleState]);

  const dealBurstTimerRef = useRef<number | null>(null);
  const triggerDealBurst = useCallback((durationMs = 640) => {
    if (dealBurstTimerRef.current !== null) {
      window.clearTimeout(dealBurstTimerRef.current);
    }
    setIsDealingBurst(true);
    setDealActionSeq((seq) => seq + 1);
    dealBurstTimerRef.current = window.setTimeout(() => {
      dealBurstTimerRef.current = null;
      setIsDealingBurst(false);
    }, durationMs);
  }, []);

  const timersRef = useRef<number[]>([]);
  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, delayMs);
    timersRef.current.push(id);
  }, []);

  const isMountedRef = useRef<boolean>(true);
  const hasStartedBetMusicRef = useRef<boolean>(false);
  const pendingIdleStateRef = useRef<IdleRpgStateDTO | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearAllTimers();
      if (dealBurstTimerRef.current !== null) {
        window.clearTimeout(dealBurstTimerRef.current);
      }
      const pendingState = pendingIdleStateRef.current;
      pendingIdleStateRef.current = null;
      if (pendingState) {
        onSyncIdleStateRef.current(pendingState);
      }
      hasStartedBetMusicRef.current = false;
      stopDialogueAudio();
      stopBlackjackBgm();
    };
  }, [clearAllTimers]);

  const handleToggleBgmMute = useCallback(() => {
    setBgmMuted((prev) => {
      const next = !prev;
      bgmMutedRef.current = next;
      setBlackjackBgmMuted(next);
      return next;
    });
  }, []);

  // Play voiced blackjack quip for active host (both Snezhok and Ugolyok are voiced)
  useEffect(() => {
    const audioUrl = getCastleBlackjackQuipAudioUrl(
      gameHost,
      dealerQuipState.mood,
      dealerQuipState.text
    );
    if (!audioUrl) {
      stopDialogueAudio();
      return;
    }
    const isIntroVocalsPlaying =
      isCastleIntroVocalTrack(activeBgmTrackRef.current?.id) && !bgmMutedRef.current;
    if (!dealerQuipState.isWelcome && isIntroVocalsPlaying) {
      return;
    }
    playCustomAudioTrack(audioUrl);
    return () => {
      stopDialogueAudio();
    };
  }, [
    gameHost,
    dealerQuipState.seq,
    dealerQuipState.mood,
    dealerQuipState.text,
    dealerQuipState.isWelcome,
  ]);

  // Swap quip line & active game song immediately when switching between Snezhok and Ugolyok
  useEffect(() => {
    if (prevGameHostRef.current === gameHost) return;
    prevGameHostRef.current = gameHost;
    stopDialogueAudio();
    quipHistoryRef.current = createBlackjackQuipHistory();
    if (hasStartedBetMusicRef.current) {
      startBlackjackBetMusicSequence({
        host: gameHost,
        onTrackChange: (track) => {
          activeBgmTrackRef.current = track;
          setActiveBgmTrack(track);
        },
      });
    }
    setDealerQuipState((prev) => ({
      mood: 'idle',
      text: pickCastleBlackjackQuip(gameHost, 'idle', null, quipHistoryRef.current),
      isWelcome: !hasStartedBetMusicRef.current,
      seq: prev.seq + 1,
    }));
  }, [gameHost]);

  const setNextQuip = useCallback((mood: BlackjackSnezhokMood, isWelcome = false) => {
    setDealerQuipState((prev) => ({
      mood,
      text: pickCastleBlackjackQuip(gameHostRef.current, mood, prev.text, quipHistoryRef.current),
      isWelcome,
      seq: prev.seq + 1,
    }));
  }, []);

  // Load current blackjack session state strictly once on mount
  useEffect(() => {
    let cancelled = false;
    setLoadingInitial(true);
    setErrorMsg(null);
    api
      .getCastleBlackjackState()
      .then((res) => {
        if (cancelled) return;
        onSyncIdleStateRef.current(res.state);
        setHand(res.hand);
        const preferredBet = Math.max(
          res.hand.min_bet,
          Math.min(res.hand.max_bet, Math.min(res.state.hero.gold, res.hand.bet || 50))
        );
        if (preferredBet >= res.hand.min_bet) {
          setBetAmount(preferredBet);
        }
        if (res.hand.hands_played > 0) {
          setSessionStats({
            hands: res.hand.hands_played,
            wins: res.hand.hands_won,
            netGold: res.hand.net_session_gold,
          });
        }
        if (res.hand.status === 'resolved') {
          setRevealedDealerCount(res.hand.dealer_cards.length);
          setDealerHoleFlipped(true);
          setOutcomeRevealed(true);
          setIsRevealingDealer(false);
          const pres = getOutcomePresentation(res.hand.outcome, gameHostRef.current);
          if (pres) setNextQuip(pres.mood, true);
        } else if (res.hand.status === 'player_turn') {
          setRevealedDealerCount(res.hand.dealer_cards.length);
          setDealerHoleFlipped(false);
          setOutcomeRevealed(false);
          setIsRevealingDealer(false);
          setNextQuip('deal', true);
        } else {
          setRevealedDealerCount(0);
          setDealerHoleFlipped(false);
          setOutcomeRevealed(false);
          setIsRevealingDealer(false);
          // Keep the initial welcome greeting playing seamlessly on idle table entry
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof ApiError ? err.message : 'Не удалось открыть карточный стол.');
      })
      .finally(() => {
        if (!cancelled) setLoadingInitial(false);
      });

    return () => {
      cancelled = true;
    };
  }, [setNextQuip]);

  const runResolvedSequence = useCallback(
    (
      resolvedHand: CastleBlackjackHandDTO,
      nextIdleState: IdleRpgStateDTO,
      fromNaturalDeal: boolean
    ) => {
      clearAllTimers();
      pendingIdleStateRef.current = nextIdleState;
      const totalDealerCards = resolvedHand.dealer_cards.length;
      const pres = getOutcomePresentation(resolvedHand.outcome, gameHostRef.current);

      const finalizeOutcome = () => {
        pendingIdleStateRef.current = null;
        if (!isMountedRef.current) {
          onSyncIdleStateRef.current(nextIdleState);
          return;
        }
        setOutcomeRevealed(true);
        setIsRevealingDealer(false);
        onSyncIdleStateRef.current(nextIdleState);
        setBetAmount((prev) =>
          nextIdleState.hero.gold >= resolvedHand.min_bet
            ? Math.min(prev, nextIdleState.hero.gold, resolvedHand.max_bet)
            : prev
        );
        setSessionStats({
          hands: resolvedHand.hands_played,
          wins: resolvedHand.hands_won,
          netGold: resolvedHand.net_session_gold,
        });
        if (pres) setNextQuip(pres.mood);
        if (
          resolvedHand.outcome === 'blackjack' ||
          resolvedHand.outcome === 'win' ||
          resolvedHand.outcome === 'dealer_bust'
        ) {
          playBlackjackWinSfx(resolvedHand.outcome === 'blackjack');
        } else if (resolvedHand.outcome === 'lose' || resolvedHand.outcome === 'bust') {
          playBlackjackLoseSfx();
        } else {
          playCardFlipSfx();
        }
      };

      // Player busted immediately: reveal Snezhok's hole card with a brief beat, no extra draws
      if (resolvedHand.outcome === 'bust') {
        setRevealedDealerCount(Math.min(2, totalDealerCards));
        setDealerHoleFlipped(false);
        setOutcomeRevealed(false);
        setIsRevealingDealer(true);
        schedule(() => {
          setDealerHoleFlipped(true);
          playCardFlipSfx();
          schedule(finalizeOutcome, 260);
        }, 320);
        return;
      }

      // Natural blackjack on deal or dealer stand/draw sequence
      setIsRevealingDealer(true);
      setOutcomeRevealed(false);
      setRevealedDealerCount(Math.min(2, totalDealerCards));
      setDealerHoleFlipped(false);

      const holeFlipDelay = fromNaturalDeal ? 520 : 220;
      schedule(() => {
        setDealerHoleFlipped(true);
        playCardFlipSfx();

        const extraDraws = Math.max(0, totalDealerCards - 2);
        if (extraDraws === 0) {
          schedule(finalizeOutcome, 360);
          return;
        }

        for (let i = 0; i < extraDraws; i += 1) {
          const nextCount = 3 + i;
          schedule(() => {
            setRevealedDealerCount(nextCount);
            setDealActionSeq((seq) => seq + 1);
            playCardDealSfx();
          }, 420 * (i + 1));
        }

        schedule(finalizeOutcome, 420 * extraDraws + 380);
      }, holeFlipDelay);
    },
    [clearAllTimers, schedule, setNextQuip]
  );

  const minBet = hand?.min_bet ?? 10;
  const maxBet = hand?.max_bet ?? 5000;
  const effectiveGold = heroGold;
  const maxAffordableBet = Math.min(maxBet, effectiveGold);

  const handleSelectChip = useCallback(
    (amount: number) => {
      const clamped = Math.max(minBet, Math.min(maxAffordableBet || maxBet, amount));
      setBetAmount(clamped);
      playChipBetSfx();
    },
    [maxAffordableBet, maxBet, minBet]
  );

  const handleDeal = useCallback(async () => {
    if (isMutating || isRevealingDealer || loadingInitial) return;
    const wager = Math.floor(betAmount);
    if (wager < minBet || wager > maxBet) {
      setErrorMsg(`Ставка должна быть от ${minBet} до ${maxBet} з.`);
      return;
    }
    if (wager > effectiveGold) {
      setErrorMsg('Недостаточно золота для этой ставки.');
      return;
    }

    clearAllTimers();
    setErrorMsg(null);
    setIsMutating(true);
    triggerDealBurst(680);
    setOutcomeRevealed(false);
    setDealerHoleFlipped(false);
    playChipBetSfx();

    if (!hasStartedBetMusicRef.current) {
      hasStartedBetMusicRef.current = true;
      startBlackjackBetMusicSequence({
        host: gameHostRef.current,
        onTrackChange: (track) => {
          activeBgmTrackRef.current = track;
          setActiveBgmTrack(track);
        },
      });
    }

    try {
      const res = await api.dealCastleBlackjack(wager);
      if (!isMountedRef.current) {
        onSyncIdleStateRef.current(res.state);
        return;
      }
      setHand(res.hand);
      setRevealedDealerCount(Math.min(2, res.hand.dealer_cards.length));
      playCardDealSfx();
      schedule(() => playCardDealSfx(), 150);

      if (res.hand.status === 'resolved') {
        // Immediate natural blackjack or dealer blackjack — delay gold sync until reveal completes
        runResolvedSequence(res.hand, res.state, true);
        if (res.quest_clue_awarded) {
          schedule(() => notifyEldoriaClueAwarded(res.quest_clue_awarded), 900);
        }
      } else {
        onSyncIdleState(res.state);
        setNextQuip('deal');
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setErrorMsg(err instanceof ApiError ? err.message : 'Не удалось начать раздачу.');
    } finally {
      if (isMountedRef.current) {
        setIsMutating(false);
      }
    }
  }, [
    betAmount,
    clearAllTimers,
    effectiveGold,
    isMutating,
    isRevealingDealer,
    loadingInitial,
    maxBet,
    minBet,
    onSyncIdleState,
    runResolvedSequence,
    schedule,
    setNextQuip,
    triggerDealBurst,
  ]);

  const handleAction = useCallback(
    async (action: CastleBlackjackAction) => {
      if (isMutating || isRevealingDealer || hand?.status !== 'player_turn') return;
      setErrorMsg(null);
      setIsMutating(true);
      if (action === 'double') {
        playChipBetSfx();
      }
      if (action === 'hit' || action === 'double') {
        triggerDealBurst(600);
        playCardDealSfx();
      }

      try {
        const res = await api.actCastleBlackjack(action);
        if (!isMountedRef.current) {
          onSyncIdleStateRef.current(res.state);
          return;
        }
        setHand(res.hand);

        if (res.hand.status === 'resolved') {
          if (action === 'stand') {
            setNextQuip('stand');
          } else if (action === 'double') {
            setNextQuip('double');
          }
          runResolvedSequence(res.hand, res.state, false);
          if (res.quest_clue_awarded) {
            schedule(() => notifyEldoriaClueAwarded(res.quest_clue_awarded), 950);
          }
        } else {
          onSyncIdleState(res.state);
          setNextQuip(action === 'double' ? 'double' : 'hit');
        }
      } catch (err) {
        if (!isMountedRef.current) return;
        setErrorMsg(err instanceof ApiError ? err.message : 'Не удалось выполнить ход.');
      } finally {
        if (isMountedRef.current) {
          setIsMutating(false);
        }
      }
    },
    [
      hand?.status,
      isMutating,
      isRevealingDealer,
      onSyncIdleState,
      runResolvedSequence,
      setNextQuip,
      triggerDealBurst,
    ]
  );

  // Keyboard shortcuts for snappy play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (isMutating || isRevealingDealer || loadingInitial) return;

      const key = e.key.toLowerCase();
      if (hand?.status === 'player_turn') {
        if (key === 'h' || key === 'р' || e.key === ' ') {
          e.preventDefault();
          void handleAction('hit');
        } else if (key === 's' || key === 'ы') {
          e.preventDefault();
          void handleAction('stand');
        } else if ((key === 'd' || key === 'в') && hand.can_double) {
          e.preventDefault();
          void handleAction('double');
        }
      } else {
        if (e.key === 'Enter' && effectiveGold >= minBet) {
          e.preventDefault();
          void handleDeal();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onExit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    effectiveGold,
    handleAction,
    handleDeal,
    hand?.can_double,
    hand?.status,
    isMutating,
    isRevealingDealer,
    loadingInitial,
    minBet,
    onExit,
  ]);

  // Compute currently displayed dealer cards & visible score during reveal
  const visibleDealerCards = useMemo(() => {
    if (!hand || hand.dealer_cards.length === 0) return [];
    const sliceLen =
      hand.status === 'resolved'
        ? Math.max(2, Math.min(revealedDealerCount, hand.dealer_cards.length))
        : hand.dealer_cards.length;
    return hand.dealer_cards.slice(0, sliceLen);
  }, [hand, revealedDealerCount]);

  const dealerVisibleScore = useMemo(() => {
    if (!hand || visibleDealerCards.length === 0) return null;
    const cardsToScore = visibleDealerCards.map((c, idx) =>
      idx === 1 && !dealerHoleFlipped ? { ...c, hidden: true } : { ...c, hidden: false }
    );
    return computeVisibleCardsTotal(cardsToScore);
  }, [dealerHoleFlipped, hand, visibleDealerCards]);

  const outcomePres =
    hand?.status === 'resolved' && outcomeRevealed
      ? getOutcomePresentation(hand.outcome, gameHost)
      : null;

  const isPlayerTurn = hand?.status === 'player_turn' && !isRevealingDealer;
  const canStartNewRound =
    !loadingInitial && !isMutating && !isRevealingDealer && hand?.status !== 'player_turn';

  const dealerAnimState = useMemo(
    () =>
      deriveSnezhokDealerAnimState({
        isMutating,
        isDealingBurst,
        isRevealingDealer,
        handStatus: hand?.status,
        outcomeRevealed,
        outcome: hand?.outcome,
      }),
    [hand?.outcome, hand?.status, isDealingBurst, isMutating, isRevealingDealer, outcomeRevealed]
  );

  return (
    <div className="relative w-full h-[620px] sm:h-[760px] lg:h-[850px] xl:h-[910px] overflow-hidden bg-[#071410] select-none flex flex-col justify-between">
      {/* Dedicated Generated Castle Blackjack Table Backdrop */}
      {!backdropFailed ? (
        <img
          src={CASTLE_BLACKJACK_TABLE_BACKDROP}
          alt="Карточный стол в замке"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#144634_0%,#0B281E_58%,#06130F_100%)] pointer-events-none"
        />
      )}

      {/* Atmospheric candlelit felt vignette for crisp contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_50%_46%,rgba(8,26,20,0.22)_0%,rgba(6,13,11,0.72)_72%,rgba(5,7,9,0.92)_100%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-20 pointer-events-none bg-gradient-to-b from-[#07070A]/90 via-[#07070A]/55 to-transparent"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-32 pointer-events-none bg-gradient-to-t from-[#07070A]/95 via-[#07070A]/75 to-transparent"
      />

      {/* TOP HUD BAR (Unboxed editorial typography + clean single-line exit) */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-4 sm:px-6 pt-3 pb-2 border-b border-[#D4A853]/20">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-display text-base sm:text-lg font-semibold text-[#F8E7BA] tracking-wide truncate">
              {isUgolyok ? 'Блэкджек с Угольком' : 'Блэкджек со Снежком'}
            </h3>
            <span className="hidden lg:inline text-[11px] text-[#C8BEAA]/80 tracking-wide">
              Дилер стоит на 17 · Блэкджек 3 к 2
            </span>
          </div>
          {sessionStats.hands > 0 && (
            <div className="text-[11px] text-[#B9B2A3] tabular-nums mt-0.5">
              Раздач: {sessionStats.hands} · Побед: {sessionStats.wins} · Сессия:{' '}
              <span
                className={
                  sessionStats.netGold > 0
                    ? 'text-[#4ADE80] font-semibold'
                    : sessionStats.netGold < 0
                      ? 'text-[#FCA5A5] font-semibold'
                      : 'text-[#E5E2DC]'
                }
              >
                {sessionStats.netGold > 0
                  ? `+${sessionStats.netGold}`
                  : sessionStats.netGold}{' '}
                з.
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <CastleGameHostToggle
            host={gameHost}
            onChange={onChangeGameHost}
            disabled={isPlayerTurn || isRevealingDealer}
          />

          <div className="flex items-center gap-1.5 text-sm sm:text-base font-semibold text-[#FDE68A] tabular-nums">
            <Coins className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span>{effectiveGold.toLocaleString('ru-RU')} з.</span>
          </div>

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
                ? 'border-white/15 bg-[#121116]/75 hover:bg-[#1E1C24] text-[#9F988C]'
                : 'border-[#D4A853]/40 bg-[#121116]/85 hover:bg-[#1E1C24] hover:border-[#E5BC6B]/70 text-[#F5EFE2]'
            }`}
          >
            {bgmMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-[#8E867B] shrink-0" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
            )}
            <Music className="w-3 h-3 text-[#D4A853]/75 hidden md:inline shrink-0" />
            <span className="hidden sm:inline max-w-[140px] truncate">
              {bgmMuted ? 'Без музыки' : activeBgmTrack ? activeBgmTrack.title : 'Музыка'}
            </span>
          </button>

          {onBackToHub && (
            <button
              type="button"
              disabled={isPlayerTurn || isRevealingDealer}
              onClick={onBackToHub}
              title={
                isPlayerTurn
                  ? 'Сначала завершите текущую раздачу'
                  : gameHost === 'ugolyok'
                    ? 'Выбрать другую игру с Угольком'
                    : 'Выбрать другую игру со Снежком'
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#121116]/85 hover:bg-[#1E1C24] hover:border-[#D4A853]/55 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Все игры</span>
            </button>
          )}

          <button
            type="button"
            disabled={isPlayerTurn || isRevealingDealer}
            onClick={onExit}
            title={
              isPlayerTurn
                ? 'Сначала завершите текущую раздачу'
                : 'Вернуться в комнаты замка (Esc)'
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#121116]/85 hover:bg-[#1E1C24] hover:border-[#D4A853]/55 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Вернуться в замок</span>
          </button>
        </div>
      </header>

      {/* BEHIND-THE-TABLE LAYER: Pixel-art Snezhok standing strictly behind the far mahogany edge of the table */}
      <div
        aria-hidden="false"
        className="pointer-events-none absolute inset-x-0 top-[56px] sm:top-[62px] bottom-[59%] z-[5] flex items-end justify-center overflow-visible"
      >
        <div className="relative h-full w-full flex items-end justify-center overflow-visible">
          <div className="relative h-full flex items-end justify-center -translate-x-[3%] sm:-translate-x-[5%] [clip-path:polygon(-120px_-120px,calc(100%+120px)_-120px,calc(100%+120px)_91%,100%_91%,0_100%,-120px_100%)]">
            <SnezhokDealerPortrait
              key={gameHost}
              host={gameHost}
              state={dealerAnimState}
              quipTrigger={dealerQuip}
              actionTrigger={dealActionSeq}
              className="h-[190px] w-[142px] sm:h-[250px] sm:w-[186px] lg:h-[286px] lg:w-[214px] xl:h-[312px] xl:w-[232px] translate-y-[4%]"
            />
          </div>
        </div>
      </div>

      {/* Subtle shadow seam hugging the far wooden table edge so dealer's waist sits behind the rail */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-[39.5%] h-8 z-[6] bg-gradient-to-b from-transparent via-[#1B0E07]/45 to-transparent"
      />

      {/* MIDDLE CARD TABLE STAGE: Speech Bubble above rail + Dealer Hand, Outcome & Player Hand across the green felt */}
      <div className="relative z-10 flex-1 flex flex-col justify-between px-3 sm:px-6 lg:px-8 py-2 sm:py-3 overflow-hidden">
        {/* UPPER ZONE (Left of Dealer, above the far table edge): Dealer Speech Bubble */}
        <div className="relative z-10 flex items-start justify-start pt-1 sm:pt-3 lg:pt-5 pointer-events-none">
          <div className="w-[46%] sm:w-[32%] lg:w-[30%] flex justify-start sm:justify-end">
            <div className="relative rounded-xl border border-[#D4A853]/55 bg-[#120F16]/88 backdrop-blur-[2px] px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.72)] max-w-[210px] sm:max-w-[260px] lg:max-w-[285px] text-left">
              <div
                className={`text-[9px] sm:text-[10px] uppercase tracking-[0.14em] font-semibold mb-0.5 ${
                  isUgolyok ? 'text-[#FDA4AF]' : 'text-[#E5BC6B]'
                }`}
              >
                {isUgolyok ? 'Крупье Уголёк' : 'Крупье Снежок'}
              </div>
              <p className="text-[10px] sm:text-xs lg:text-[13px] leading-snug text-[#F6F1E6]">
                «{dealerQuip}»
              </p>
              <span
                aria-hidden="true"
                className="hidden sm:block absolute -right-[7px] top-6 w-3 h-3 rotate-45 border-t border-r border-[#D4A853]/55 bg-[#120F16]/90"
              />
            </div>
          </div>
        </div>

        {/* GREEN FELT PLAYING SURFACE (strictly below the far mahogany rail) */}
        <div className="relative z-10 flex flex-col items-center justify-between gap-2 sm:gap-3 mt-auto pt-2 pb-1 sm:pb-2 min-h-[54%] sm:min-h-[55%]">
          {/* DEALER HAND ON UPPER GREEN FELT */}
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 mb-1 sm:mb-1.5 text-[11px] sm:text-xs font-medium tracking-wide text-[#E6DFCF] drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]">
              <span>{isUgolyok ? 'Рука Уголька' : 'Рука Снежка'}</span>
              {dealerVisibleScore && visibleDealerCards.length > 0 && (
                <>
                  <span className="text-[#D4A853]/60">·</span>
                  <span className="font-bold text-[#FDE68A] tabular-nums text-xs sm:text-sm">
                    {dealerVisibleScore.total}
                    {dealerHoleFlipped && dealerVisibleScore.soft ? ' мягк.' : ''}
                  </span>
                </>
              )}
            </div>

            <div className="min-h-[96px] sm:min-h-[120px] md:min-h-[134px] flex items-center justify-center">
              {visibleDealerCards.length > 0 ? (
                <div className="flex items-center justify-center pl-4">
                  {visibleDealerCards.map((card, idx) => {
                    const isHoleCard = idx === 1;
                    const faceUp = !isHoleCard ? !card.hidden : dealerHoleFlipped && !card.hidden;
                    return (
                      <PlayingCardView
                        key={`dealer-${hand?.hand_id ?? 'idle'}-${idx}-${card.rank}-${card.suit}`}
                        card={card}
                        owner="dealer"
                        index={idx}
                        faceUp={faceUp}
                        dealDelayMs={idx < 2 ? idx * 140 : 0}
                        highlightGold={
                          outcomeRevealed &&
                          (hand?.outcome === 'lose' || hand?.outcome === 'bust')
                        }
                        dimmed={outcomeRevealed && hand?.outcome === 'dealer_bust'}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="w-[64px] h-[94px] sm:w-[82px] sm:h-[118px] md:w-[92px] md:h-[132px] rounded-xl border border-dashed border-[#D4A853]/35 bg-[#091812]/55 flex items-center justify-center">
                  <Layers className="w-5 h-5 text-[#D4A853]/45" />
                </div>
              )}
            </div>
          </div>

          {/* CENTER RESULT / ACTIVE WAGER RIBBON */}
          <div className="relative z-10 flex flex-col items-center justify-center min-h-[38px] sm:min-h-[42px]">
            {outcomePres && hand ? (
              <div
                className={`bj-outcome-pop inline-flex flex-wrap items-center justify-center gap-2.5 px-4 py-1.5 rounded-xl border ${outcomePres.toneClass}`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="font-display font-bold tracking-wider text-sm sm:text-base">
                  {outcomePres.title}
                </span>
                <span className="opacity-50">·</span>
                <span className="text-xs sm:text-sm font-semibold tabular-nums">
                  {hand.net_delta > 0
                    ? `+${hand.net_delta} з.`
                    : hand.net_delta < 0
                      ? `${hand.net_delta} з.`
                      : 'Ставка возвращена'}
                </span>
              </div>
            ) : hand && hand.status === 'player_turn' ? (
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-lg bg-[#081A14]/75 border border-[#D4A853]/30 text-xs sm:text-sm text-[#E9DFC9] font-medium shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
                <Coins className="w-4 h-4 text-[#D4A853]" />
                <span>На кону:</span>
                <span className="font-bold text-[#FDE68A] tabular-nums">{hand.bet} з.</span>
              </div>
            ) : (
              <div className="text-xs sm:text-sm text-[#EAE3D2]/90 text-center drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                Выберите ставку внизу и нажмите «Раздать», чтобы обыграть{' '}
                {isUgolyok ? 'Уголька' : 'Снежка'}.
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="mt-1.5 text-xs font-medium text-[#FCA5A5] bg-[#2D1014]/90 border border-[#F87171]/45 px-3 py-1 rounded-lg"
              >
                {errorMsg}
              </div>
            )}
          </div>

          {/* PLAYER HAND ON LOWER GREEN FELT */}
          <div className="relative z-10 flex flex-col items-center">
            <div className="min-h-[96px] sm:min-h-[120px] md:min-h-[134px] flex items-center justify-center">
              {hand && hand.player_cards.length > 0 ? (
                <div className="flex items-center justify-center pl-4">
                  {hand.player_cards.map((card, idx) => (
                    <PlayingCardView
                      key={`player-${hand.hand_id}-${idx}-${card.rank}-${card.suit}`}
                      card={card}
                      owner="player"
                      index={idx}
                      faceUp={true}
                      dealDelayMs={idx < 2 ? 80 + idx * 140 : 0}
                      highlightGold={
                        outcomeRevealed &&
                        (hand.outcome === 'blackjack' ||
                          hand.outcome === 'win' ||
                          hand.outcome === 'dealer_bust')
                      }
                      dimmed={outcomeRevealed && hand.outcome === 'bust'}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="w-[64px] h-[94px] sm:w-[82px] sm:h-[118px] rounded-xl border border-dashed border-[#D4A853]/30 bg-black/25 flex items-center justify-center text-[#D4A853]/40 text-lg font-display">
                    ♠
                  </div>
                  <div className="w-[64px] h-[94px] sm:w-[82px] sm:h-[118px] rounded-xl border border-dashed border-[#D4A853]/30 bg-black/25 flex items-center justify-center text-[#D4A853]/40 text-lg font-display">
                    ♥
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 mt-1.5 text-xs font-medium tracking-wide text-[#E5E0D5]">
              <span>{heroDisplayName}</span>
              {hand && hand.player_cards.length > 0 && (
                <>
                  <span className="text-[#D4A853]/60">·</span>
                  <span
                    className={`font-bold tabular-nums text-sm ${
                      hand.player_total > 21
                        ? 'text-[#FCA5A5]'
                        : hand.player_total === 21
                          ? 'text-[#FEF08A]'
                          : 'text-[#86EFAC]'
                    }`}
                  >
                    {hand.player_total}
                    {hand.player_soft && hand.player_total < 21 ? ' мягк.' : ''}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM ACTION DOCK: Betting Controls OR Turn Actions */}
      <footer className="relative z-20 border-t border-[#D4A853]/25 bg-[#0C0B10]/92 px-4 sm:px-6 py-3">
        {isPlayerTurn ? (
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              disabled={isMutating}
              onClick={() => void handleAction('hit')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#4ADE80]/60 bg-[#113120] hover:bg-[#16422B] disabled:opacity-45 text-sm font-semibold text-[#DCFCE7] shadow-[0_6px_18px_rgba(0,0,0,0.5)] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Ещё карту</span>
              <span className="hidden sm:inline text-[11px] opacity-65 font-mono">[H]</span>
            </button>

            <button
              type="button"
              disabled={isMutating}
              onClick={() => void handleAction('stand')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#D4A853]/75 bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-sm font-bold text-[#0B0B0E] shadow-[0_6px_18px_rgba(212,168,83,0.28)] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Hand className="w-4 h-4 shrink-0" />
              <span>Хватит</span>
              <span className="hidden sm:inline text-[11px] opacity-70 font-mono">[S]</span>
            </button>

            {hand?.can_double && (
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleAction('double')}
                title={`Удвоить ставку (+${hand.bet} з.), взять ровно 1 карту и остановиться`}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#FBBF24]/60 bg-[#2C200B] hover:bg-[#3B2B0E] disabled:opacity-45 text-sm font-semibold text-[#FDE68A] transition-colors whitespace-nowrap cursor-pointer"
              >
                <TrendingUp className="w-4 h-4 shrink-0" />
                <span>Удвоить (+{hand.bet} з.)</span>
                <span className="hidden sm:inline text-[11px] opacity-65 font-mono">[D]</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            {/* Chip Presets & Quick Multipliers */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-1.5">
              {CHIP_PRESETS.map((chip) => {
                const disabled = !canStartNewRound || effectiveGold < chip;
                const selected = betAmount === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelectChip(chip)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold tabular-nums transition-colors whitespace-nowrap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      selected
                        ? 'border-[#FBBF24] bg-[#D4A853]/25 text-[#FEF08A]'
                        : 'border-white/15 bg-white/[0.04] text-[#D7D2C7] hover:border-[#D4A853]/50 hover:text-[#F5F3EE]'
                    }`}
                  >
                    {chip} з.
                  </button>
                );
              })}

              <span className="hidden sm:inline text-white/20 mx-0.5">|</span>

              <button
                type="button"
                disabled={!canStartNewRound || effectiveGold < minBet}
                onClick={() =>
                  handleSelectChip(Math.max(minBet, Math.floor(betAmount / 2)))
                }
                className="px-2 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-35 text-xs font-semibold text-[#CFCAC0] cursor-pointer whitespace-nowrap"
              >
                ½
              </button>
              <button
                type="button"
                disabled={!canStartNewRound || effectiveGold < minBet}
                onClick={() =>
                  handleSelectChip(Math.min(maxAffordableBet, betAmount * 2))
                }
                className="px-2 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-35 text-xs font-semibold text-[#CFCAC0] cursor-pointer whitespace-nowrap"
              >
                2×
              </button>
              <button
                type="button"
                disabled={!canStartNewRound || effectiveGold < minBet}
                onClick={() => handleSelectChip(maxAffordableBet)}
                className="px-2.5 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-35 text-xs font-semibold text-[#E5BC6B] cursor-pointer whitespace-nowrap"
              >
                Макс
              </button>
            </div>

            {/* Wager Summary & Deal CTA */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-xs sm:text-sm text-[#CFCAC0] tabular-nums whitespace-nowrap">
                Ставка:{' '}
                <span className="font-bold text-[#FDE68A]">{betAmount} з.</span>
              </div>

              <button
                type="button"
                disabled={!canStartNewRound || effectiveGold < minBet || betAmount > effectiveGold}
                onClick={() => void handleDeal()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 disabled:cursor-not-allowed text-sm font-bold text-[#0B0B0E] shadow-[0_6px_20px_rgba(212,168,83,0.3)] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {loadingInitial
                    ? 'Загрузка стола...'
                    : isRevealingDealer
                      ? gameHost === 'ugolyok'
                        ? 'Уголёк открывает карты...'
                        : 'Снежок открывает карты...'
                      : effectiveGold < minBet
                        ? `Нужно от ${minBet} з.`
                        : hand?.status === 'resolved'
                          ? 'Сыграть ещё'
                          : 'Раздать'}
                </span>
              </button>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
};
