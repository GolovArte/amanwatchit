import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Flag,
  Flame,
  Lock,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  Zap,
  Moon,
  ChevronRight,
  ArrowLeft,
  Wrench,
  Infinity as InfinityIcon,
} from 'lucide-react';
import { api } from '../../../api/client';
import type {
  MiniGameRunResultDTO,
  Sector13BonusId,
  Sector13CampaignStateDTO,
  Sector13TotemId,
} from '../../../types';
import {
  SECTOR13_BONUS_IDS,
  SECTOR13_MAX_UPGRADE_LEVEL,
  SECTOR13_TOTEM_IDS,
  getSector13UpgradeCost,
} from '../../../types';
import type { MiniGameComponentProps } from '../registry';
import {
  GEM_VISUALS,
  LIVE_BANTER,
  SECTOR13_ART,
  SECTOR13_BONUSES,
  SECTOR13_GATES,
  SECTOR13_TOTEMS,
  type GateSpec,
  type GemColorId,
  type SpeakerId,
  type StoryLine,
} from './sector13/sector13Data';
import {
  activateTotemOnBoard,
  applyGravityAndRefill,
  canSwapCells,
  createEndlessBoard,
  createGateBoard,
  findMatches,
  findValidMoves,
  resolveMatchesOnBoard,
  shuffleBoard,
  type BoardGrid,
  type GridCoord,
} from './sector13/sector13Engine';
import {
  playBombSound,
  playCrossRaySound,
  playCrystalSound,
  playDefeatSound,
  playHourglassSound,
  playInvalidSwapSound,
  playLightningSound,
  playMatchSound,
  playSwapSound,
  playTotemGongSound,
  playVictoryFanfare,
  readSector13Muted,
  setSector13Muted,
} from './sector13/sector13Audio';
import {
  Sector13BoardCanvas,
  type Sector13BoardCanvasHandle,
} from './sector13/Sector13BoardCanvas';

type ScreenState =
  | 'MAP'
  | 'STORY_INTRO'
  | 'PLAYING'
  | 'PAUSED'
  | 'STORY_OUTRO'
  | 'SUMMARY'
  | 'UPGRADES';

type PlayMode = 'campaign' | 'endless';

interface ActiveBanter {
  speaker: SpeakerId;
  speakerName: string;
  text: string;
  accentHex?: string;
}

interface RunSummaryData {
  mode: PlayMode;
  gateId?: number;
  gateTitle: string;
  victory: boolean;
  score: number;
  timeBonus: number;
  starsEarned: number;
  crystalsCollected: number;
  crystalTarget: number;
  waveReached: number;
  rewardResult: MiniGameRunResultDTO | null;
  rewardError: string | null;
  campaignSaveError: string | null;
}

function createDefaultCampaignState(): Sector13CampaignStateDTO {
  return {
    unlocked_gate: 1,
    gates: {},
    totem_levels: {
      po_kong: 1,
      xiao_fung: 0,
      tchang_zu: 0,
      tso_lan: 0,
      dai_gui: 0,
      hsi_wu: 0,
      bai_tza: 0,
      shendu: 0,
    },
    equipped_totems: ['po_kong'],
    bonus_levels: {
      hourglass: 1,
      bomb_mastery: 1,
      lightning_mastery: 1,
      reshuffle_magnet: 1,
    },
    total_stars_earned: 0,
    stars_spent: 0,
    available_stars: 0,
    endless_best_wave: 0,
    endless_best_score: 0,
    updated_at: '',
  };
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function getReshuffleCooldownSec(level: number): number {
  if (level >= 3) return 12;
  if (level === 2) return 16;
  return 22;
}

function ElementIcon({
  element,
  className = 'w-5 h-5',
}: {
  element: string;
  className?: string;
}) {
  switch (element) {
    case 'Огонь':
      return <Flame className={className} />;
    case 'Гора':
    case 'Земля':
      return <Mountain className={className} />;
    case 'Вода':
      return <Waves className={className} />;
    case 'Гром':
      return <Zap className={className} />;
    case 'Луна':
      return <Moon className={className} />;
    case 'Ветер':
    case 'Небо':
      return <Wind className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

function SpeakerPortrait({
  speaker,
  gate,
  size = 'lg',
}: {
  speaker: SpeakerId;
  gate?: GateSpec | null;
  size?: 'sm' | 'lg';
}) {
  const dims = size === 'sm' ? 'w-11 h-11 rounded-lg' : 'w-24 h-24 sm:w-28 sm:h-28 rounded-2xl';
  if (speaker === 'aman') {
    return (
      <img
        src={SECTOR13_ART.amanPortrait}
        alt="Аман"
        referrerPolicy="no-referrer"
        className={`${dims} shrink-0 object-cover border-2 border-amber-400/80 bg-stone-900 shadow-lg`}
      />
    );
  }
  if (speaker === 'uncle') {
    return (
      <img
        src={SECTOR13_ART.unclePortrait}
        alt="Дядя"
        referrerPolicy="no-referrer"
        className={`${dims} shrink-0 object-cover border-2 border-emerald-400/80 bg-stone-900 shadow-lg`}
      />
    );
  }
  if (speaker === 'black') {
    return (
      <img
        src={SECTOR13_ART.captainBlackPortrait}
        alt="Капитан Блэк"
        referrerPolicy="no-referrer"
        className={`${dims} shrink-0 object-cover border-2 border-sky-400/80 bg-stone-900 shadow-lg`}
      />
    );
  }
  if (gate?.gateId === 8 || !gate) {
    return (
      <img
        src={SECTOR13_ART.shenduPortrait}
        alt="Шендю"
        referrerPolicy="no-referrer"
        className={`${dims} shrink-0 object-cover border-2 border-red-500/90 bg-stone-900 shadow-lg`}
      />
    );
  }

  // Stylized cel-shaded elemental demon medallion for sibling Demon Sorcerers (Gates 1–7)
  return (
    <div
      className={`${dims} shrink-0 flex flex-col items-center justify-center border-2 bg-stone-950/90 shadow-lg relative overflow-hidden`}
      style={{
        borderColor: gate.demonAccent,
        background: `radial-gradient(circle at 30% 25%, ${gate.demonAccent}55, #140f0c 78%)`,
      }}
    >
      <ElementIcon
        element={gate.demonElement}
        className={size === 'sm' ? 'w-5 h-5 text-amber-100' : 'w-10 h-10 text-amber-100'}
      />
      {size === 'lg' && (
        <span className="mt-1 text-[10px] font-black uppercase tracking-wider text-amber-200">
          {gate.demonElement}
        </span>
      )}
    </div>
  );
}

export const Sector13Match3Game: React.FC<MiniGameComponentProps> = ({
  config,
  progress,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}) => {
  const [campaign, setCampaign] = useState<Sector13CampaignStateDTO>(createDefaultCampaignState);
  const [campaignLoading, setCampaignLoading] = useState(true);
  const [campaignError, setCampaignError] = useState<string | null>(null);
  const [mutatingCampaign, setMutatingCampaign] = useState(false);

  const [screen, setScreen] = useState<ScreenState>('MAP');
  const [selectedGateId, setSelectedGateId] = useState<number>(1);
  const [playMode, setPlayMode] = useState<PlayMode>('campaign');
  const [muted, setMuted] = useState<boolean>(() => readSector13Muted());

  // Story dialogue state
  const [storyIndex, setStoryIndex] = useState(0);
  const [storyLines, setStoryLines] = useState<readonly StoryLine[]>([]);

  // Live Gameplay HUD state
  const [score, setScore] = useState(0);
  useEffect(() => {
    if (screen === 'PLAYING' && score > 0) {
      onReportProgress?.(score);
    }
  }, [screen, score, onReportProgress]);
  const [crystalsCollected, setCrystalsCollected] = useState(0);
  const [crystalTarget, setCrystalTarget] = useState(12);
  const [timeLeft, setTimeLeft] = useState(105);
  const [endlessWave, setEndlessWave] = useState(1);
  const [frenzyMeter, setFrenzyMeter] = useState(0); // 0..100
  const [frenzyMultiplier, setFrenzyMultiplier] = useState(1); // 1..5
  const [reshuffleCooldown, setReshuffleCooldown] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const [hintMove, setHintMove] = useState<{ from: GridCoord; to: GridCoord } | null>(null);
  const [banter, setBanter] = useState<ActiveBanter | null>(null);

  // Totem double-match charge state: color matched on previous player move
  const [totemStreakColor, setTotemStreakColor] = useState<GemColorId | null>(null);
  const [flashingTotemId, setFlashingTotemId] = useState<Sector13TotemId | null>(null);

  // Run summary state
  const [summary, setSummary] = useState<RunSummaryData | null>(null);

  // Imperative refs for 60 FPS board & race-free async cascade orchestration
  const boardRef = useRef<BoardGrid>([]);
  const canvasHandleRef = useRef<Sector13BoardCanvasHandle | null>(null);
  const runEpochRef = useRef<number>(0);
  const sessionTokenRef = useRef<string | null>(null);
  const sessionPromiseRef = useRef<Promise<string | null> | null>(null);
  const runStartedAtRef = useRef<number>(0);
  const runSubmittedRef = useRef<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const activeTimersRef = useRef<Set<number>>(new Set());
  const lastInteractionAtRef = useRef<number>(Date.now());
  const lowTimeWarnedRef = useRef<boolean>(false);
  const almostDoneWarnedRef = useRef<boolean>(false);

  // Mirror refs for callbacks inside timers / async loops
  const scoreRef = useRef(0);
  const crystalsRef = useRef(0);
  const crystalTargetRef = useRef(12);
  const timeLeftRef = useRef(105);
  const frenzyMeterRef = useRef(0);
  const frenzyMultRef = useRef(1);
  const waveRef = useRef(1);
  const playModeRef = useRef<PlayMode>('campaign');
  const totemStreakColorRef = useRef<GemColorId | null>(null);
  const isBusyRef = useRef(false);
  const hintMoveRef = useRef<{ from: GridCoord; to: GridCoord } | null>(null);
  const campaignRef = useRef(campaign);
  const activeGateRef = useRef<GateSpec>(SECTOR13_GATES[0]);

  campaignRef.current = campaign;
  playModeRef.current = playMode;
  isBusyRef.current = isBusy;
  hintMoveRef.current = hintMove;

  const selectedGate = useMemo(
    () => SECTOR13_GATES.find((g) => g.gateId === selectedGateId) ?? SECTOR13_GATES[0],
    [selectedGateId]
  );
  activeGateRef.current = selectedGate;

  // Load persisted campaign progress from server on mount
  const loadCampaign = useCallback(async () => {
    setCampaignLoading(true);
    setCampaignError(null);
    try {
      const data = await api.getSector13Campaign();
      setCampaign(data);
      setSelectedGateId((prev) => {
        if (prev >= 1 && prev <= 8 && prev <= data.unlocked_gate) return prev;
        return Math.min(8, Math.max(1, data.unlocked_gate));
      });
    } catch (err) {
      setCampaignError(
        err instanceof Error ? err.message : 'Не удалось загрузить прогресс кампании Сектора 13.'
      );
    } finally {
      setCampaignLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCampaign();
  }, [loadCampaign]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSector13Muted(next);
  };

  const pushBanter = useCallback(
    (speaker: SpeakerId, speakerName: string, text: string, accentHex?: string) => {
      setBanter({ speaker, speakerName, text, accentHex });
    },
    []
  );

  const pickBanter = useCallback(
    (list: ReadonlyArray<{ speaker: SpeakerId; name: string; text: string }>) => {
      if (list.length === 0) return;
      const item = list[Math.floor(Math.random() * list.length)];
      pushBanter(item.speaker, item.name, item.text);
    },
    [pushBanter]
  );

  const syncFrenzy = useCallback((nextMeter: number) => {
    const clamped = Math.max(0, Math.min(100, nextMeter));
    frenzyMeterRef.current = clamped;
    setFrenzyMeter(clamped);
    const mult = clamped >= 85 ? 5 : clamped >= 62 ? 4 : clamped >= 38 ? 3 : clamped >= 18 ? 2 : 1;
    if (mult > frenzyMultRef.current && mult >= 4) {
      pickBanter(LIVE_BANTER.onFrenzy);
    }
    frenzyMultRef.current = mult;
    setFrenzyMultiplier(mult);
  }, [pickBanter]);

  const clearActiveTimers = useCallback(() => {
    for (const id of activeTimersRef.current) {
      window.clearTimeout(id);
    }
    activeTimersRef.current.clear();
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number): number => {
    const id = window.setTimeout(() => {
      activeTimersRef.current.delete(id);
      fn();
    }, ms);
    activeTimersRef.current.add(id);
    return id;
  }, []);

  const delay = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        scheduleTimeout(resolve, ms);
      }),
    [scheduleTimeout]
  );

  // Cancel any in-flight cascade loop or flashing totem timer on unmount
  useEffect(() => {
    return () => {
      runEpochRef.current += 1;
      clearActiveTimers();
    };
  }, [clearActiveTimers]);

  const finalizeRun = useCallback(
    async (victory: boolean, mode: PlayMode) => {
      if (runSubmittedRef.current || submittingRef.current) return;
      runSubmittedRef.current = true;
      submittingRef.current = true;
      runEpochRef.current += 1;
      clearActiveTimers();
      setIsBusy(true);

      const gate = activeGateRef.current;
      const remainingSec = Math.max(0, timeLeftRef.current);
      const timeBonus = mode === 'campaign' && victory ? Math.round(remainingSec * 65) : 0;
      const finalScore = Math.max(0, Math.round(scoreRef.current + timeBonus));
      scoreRef.current = finalScore;
      setScore(finalScore);

      let starsEarned = 0;
      if (mode === 'campaign' && victory) {
        starsEarned =
          finalScore >= gate.star3Score ? 3 : finalScore >= gate.star2Score ? 2 : 1;
        playVictoryFanfare();
      } else {
        playDefeatSound();
      }

      const durationMs = Math.max(2000, Date.now() - runStartedAtRef.current);
      let rewardResult: MiniGameRunResultDTO | null = null;
      let rewardError: string | null = null;

      let token = sessionTokenRef.current;
      if (!token && sessionPromiseRef.current) {
        token = await sessionPromiseRef.current;
      }
      sessionTokenRef.current = null;
      sessionPromiseRef.current = null;

      if (finalScore > 0 && config.enabled) {
        try {
          if (!token) {
            rewardError = 'Игровая сессия не была открыта. Попробуйте запустить врата заново.';
          } else {
            rewardResult = await onSubmitRun({
              session_token: token,
              score: finalScore,
              duration_ms: durationMs,
            });
          }
        } catch (err) {
          rewardError = err instanceof Error && err.message
            ? err.message
            : 'Не удалось начислить е-баллы за забег.';
        }
      }

      // Persist campaign / endless progress to server SQLite using the verified session token
      let campaignSaveError: string | null = null;
      if (token) {
        try {
          if (mode === 'campaign') {
            const updated = await api.recordSector13GateResult({
              session_token: token,
              gate_id: gate.gateId,
              victory,
              stars: starsEarned,
              score: finalScore,
            });
            setCampaign(updated);
          } else {
            const updated = await api.recordSector13EndlessResult({
              session_token: token,
              wave: waveRef.current,
              score: finalScore,
            });
            setCampaign(updated);
          }
        } catch (err) {
          campaignSaveError =
            err instanceof Error && err.message
              ? err.message
              : 'Не удалось сохранить прогресс кампании на сервере.';
          setCampaignError(campaignSaveError);
        }
      } else if (victory || mode === 'endless') {
        campaignSaveError =
          'Игровая сессия не была подтверждена сервером — прогресс не сохранён.';
        setCampaignError(campaignSaveError);
      }

      const nextSummary: RunSummaryData = {
        mode,
        gateId: mode === 'campaign' ? gate.gateId : undefined,
        gateTitle:
          mode === 'campaign'
            ? `Врата ${gate.gateId} · ${gate.title}`
            : `Бесконечный разлом · Волна ${waveRef.current}`,
        victory,
        score: finalScore,
        timeBonus,
        starsEarned,
        crystalsCollected: crystalsRef.current,
        crystalTarget: crystalTargetRef.current,
        waveReached: waveRef.current,
        rewardResult,
        rewardError,
        campaignSaveError,
      };
      setSummary(nextSummary);
      submittingRef.current = false;
      setIsBusy(false);

      if (mode === 'campaign' && victory && !campaignSaveError && gate.outroLines.length > 0) {
        setStoryLines(gate.outroLines);
        setStoryIndex(0);
        setScreen('STORY_OUTRO');
      } else {
        setScreen('SUMMARY');
      }
    },
    [clearActiveTimers, config.enabled, onSubmitRun]
  );

  // Start actual gameplay session on board
  const startGameplaySession = useCallback(
    async (mode: PlayMode, gate: GateSpec) => {
      if (submittingRef.current) return;
      if (!config.enabled) {
        setCampaignError('Мини-игра временно отключена администратором.');
        return;
      }
      const startEpoch = runEpochRef.current + 1;
      runEpochRef.current = startEpoch;
      clearActiveTimers();
      runSubmittedRef.current = false;
      lowTimeWarnedRef.current = false;
      almostDoneWarnedRef.current = false;
      lastInteractionAtRef.current = Date.now();
      sessionTokenRef.current = null;
      sessionPromiseRef.current = null;
      runStartedAtRef.current = Date.now();

      setPlayMode(mode);
      playModeRef.current = mode;

      const bonuses = campaignRef.current.bonus_levels;
      if (mode === 'campaign') {
        boardRef.current = createGateBoard(gate, bonuses);
        crystalTargetRef.current = gate.crystalTarget;
        setCrystalTarget(gate.crystalTarget);
        timeLeftRef.current = gate.timeLimitSec;
        setTimeLeft(gate.timeLimitSec);
        waveRef.current = 1;
        setEndlessWave(1);
        pushBanter(
          'demon',
          `${gate.demonName} · ${gate.demonTitle}`,
          gate.banterDemon[0] ?? 'Попробуй запечатать мои врата, Аман!',
          gate.demonAccent
        );
      } else {
        waveRef.current = 1;
        setEndlessWave(1);
        boardRef.current = createEndlessBoard(1, bonuses);
        crystalTargetRef.current = 12;
        setCrystalTarget(12);
        timeLeftRef.current = 95;
        setTimeLeft(95);
        pushBanter(
          'uncle',
          'Дядя',
          'Бесконечный разлом открыт! Закрывай волны кристаллов — каждая волна добавляет +25 секунд!'
        );
      }

      scoreRef.current = 0;
      setScore(0);
      crystalsRef.current = 0;
      setCrystalsCollected(0);
      syncFrenzy(0);
      totemStreakColorRef.current = null;
      setTotemStreakColor(null);
      setFlashingTotemId(null);
      setReshuffleCooldown(0);
      setHintMove(null);
      setIsBusy(false);
      setSummary(null);
      canvasHandleRef.current?.clearVfx();
      setScreen('PLAYING');

      // Acquire server-signed mini-game session token for campaign progression & е-баллы
      const tokenPromise = onStartSession()
        .then((token) => {
          if (runEpochRef.current === startEpoch) {
            sessionTokenRef.current = token;
            if (scoreRef.current === 0) {
              runStartedAtRef.current = Date.now();
            }
          }
          return token;
        })
        .catch(() => null);
      sessionPromiseRef.current = tokenPromise;
      await tokenPromise;
    },
    [clearActiveTimers, config.enabled, onStartSession, pushBanter, syncFrenzy]
  );

  const handleLaunchGate = (gate: GateSpec, skipIntro = false) => {
    if (!config.enabled) {
      setCampaignError('Мини-игра временно отключена администратором.');
      return;
    }
    setSelectedGateId(gate.gateId);
    activeGateRef.current = gate;
    if (!skipIntro && gate.introLines.length > 0) {
      setStoryLines(gate.introLines);
      setStoryIndex(0);
      setScreen('STORY_INTRO');
    } else {
      void startGameplaySession('campaign', gate);
    }
  };

  const handleLaunchEndless = () => {
    if (!config.enabled) {
      setCampaignError('Мини-игра временно отключена администратором.');
      return;
    }
    void startGameplaySession('endless', selectedGate);
  };

  // Advance story comic panel
  const advanceStory = useCallback(() => {
    if (storyIndex + 1 < storyLines.length) {
      setStoryIndex((i) => i + 1);
      return;
    }
    if (screen === 'STORY_INTRO') {
      void startGameplaySession('campaign', activeGateRef.current);
    } else if (screen === 'STORY_OUTRO') {
      setScreen('SUMMARY');
    }
  }, [screen, startGameplaySession, storyIndex, storyLines.length]);

  const skipStory = useCallback(() => {
    if (screen === 'STORY_INTRO') {
      void startGameplaySession('campaign', activeGateRef.current);
    } else if (screen === 'STORY_OUTRO') {
      setScreen('SUMMARY');
    }
  }, [screen, startGameplaySession]);

  // Keyboard shortcuts during story dialogues & gameplay pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (screen === 'STORY_INTRO' || screen === 'STORY_OUTRO') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          advanceStory();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          skipStory();
        }
      } else if (screen === 'PLAYING' && e.key === 'Escape') {
        e.preventDefault();
        setScreen('PAUSED');
      } else if (screen === 'PAUSED' && e.key === 'Escape') {
        e.preventDefault();
        setScreen('PLAYING');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advanceStory, screen, skipStory]);

  // Gameplay 100ms tick loop: real-dt countdown timer, Frenzy decay, reshuffle cooldown, idle hint
  useEffect(() => {
    if (screen !== 'PLAYING') return;
    let lastTickMs = performance.now();
    const timer = window.setInterval(() => {
      if (runSubmittedRef.current) return;

      const now = performance.now();
      const dtSec = Math.min(1, Math.max(0, (now - lastTickMs) / 1000));
      lastTickMs = now;

      // 1. Countdown clock using real elapsed delta
      const nextTime = Math.max(0, timeLeftRef.current - dtSec);
      timeLeftRef.current = nextTime;
      setTimeLeft(nextTime);

      if (nextTime <= 15 && nextTime > 0 && !lowTimeWarnedRef.current) {
        lowTimeWarnedRef.current = true;
        pickBanter(LIVE_BANTER.onLowTime);
      }

      if (nextTime <= 0) {
        void finalizeRun(false, playModeRef.current);
        return;
      }

      // 2. Frenzy meter gradual decay (scaled to real elapsed time)
      if (frenzyMeterRef.current > 0) {
        syncFrenzy(frenzyMeterRef.current - 5.5 * dtSec);
      }

      // 3. Reshuffle magnet cooldown
      setReshuffleCooldown((prev) => (prev > 0 ? Math.max(0, Number((prev - dtSec).toFixed(1))) : 0));

      // 4. Idle move hint after 5 seconds without player swap
      if (
        Date.now() - lastInteractionAtRef.current >= 5000 &&
        !isBusyRef.current &&
        !hintMoveRef.current
      ) {
        const moves = findValidMoves(boardRef.current);
        if (moves.length > 0) {
          hintMoveRef.current = moves[0];
          setHintMove(moves[0]);
        }
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [finalizeRun, pickBanter, screen, syncFrenzy]);

  const advanceEndlessWave = useCallback(
    (bonuses: Sector13CampaignStateDTO['bonus_levels']) => {
      const nextWave = waveRef.current + 1;
      waveRef.current = nextWave;
      setEndlessWave(nextWave);
      const waveBonusScore = 1500 + nextWave * 450;
      scoreRef.current += waveBonusScore;
      setScore(scoreRef.current);
      timeLeftRef.current += 25;
      setTimeLeft(timeLeftRef.current);
      crystalsRef.current = 0;
      setCrystalsCollected(0);
      almostDoneWarnedRef.current = false;
      const nextTarget = 12 + Math.min(20, (nextWave - 1) * 3);
      crystalTargetRef.current = nextTarget;
      setCrystalTarget(nextTarget);
      boardRef.current = createEndlessBoard(nextWave, bonuses);
      hintMoveRef.current = null;
      setHintMove(null);
      playVictoryFanfare();
      canvasHandleRef.current?.pushVfx({
        bannerFlashColor: '#F59E0B',
        popups: [
          {
            row: 3.5,
            col: 3.5,
            text: `ВОЛНА ${nextWave}! +25с`,
            color: '#FDE047',
            scale: 1.35,
          },
        ],
      });
      pushBanter(
        'aman',
        'Аман',
        `Волна ${nextWave - 1} запечатана! +25 секунд и +${waveBonusScore} очков — идём дальше!`
      );
    },
    [pushBanter]
  );

  // Cascade + Totem + Endless Wave advancement loop
  const runBoardResolutionLoop = useCallback(
    async (preferredAnchors: GridCoord[], epoch: number) => {
      const gate = activeGateRef.current;
      const bonuses = campaignRef.current.bonus_levels;
      const colorCount =
        playModeRef.current === 'campaign'
          ? gate.colorCount
          : waveRef.current === 1
            ? 5
            : 6;

      let cascadeIndex = 0;
      const colorsMatchedThisMove = new Set<GemColorId>();

      while (epoch === runEpochRef.current && !runSubmittedRef.current) {
        const step = resolveMatchesOnBoard(
          boardRef.current,
          cascadeIndex === 0 ? preferredAnchors : [],
          bonuses,
          frenzyMultRef.current
        );

        if (!step.hadMatches) break;
        cascadeIndex += 1;

        for (const c of step.matchedColors) {
          colorsMatchedThisMove.add(c);
        }

        // Sounds
        playMatchSound(cascadeIndex);
        if (step.triggeredBomb) playBombSound();
        if (step.triggeredLightning) playLightningSound();
        if (step.triggeredCross) playCrossRaySound();
        if (step.triggeredHourglass) playHourglassSound();
        if (step.crystalsCollected > 0) playCrystalSound();

        // Update Score, Crystals, Time, Frenzy
        scoreRef.current += step.scoreDelta;
        setScore(scoreRef.current);

        if (step.crystalsCollected > 0) {
          crystalsRef.current += step.crystalsCollected;
          setCrystalsCollected(crystalsRef.current);
        }

        if (step.timeAddedSec > 0) {
          timeLeftRef.current += step.timeAddedSec;
          setTimeLeft(timeLeftRef.current);
        }

        syncFrenzy(
          frenzyMeterRef.current +
            14 +
            cascadeIndex * 5 +
            (step.triggeredBomb || step.triggeredLightning ? 10 : 0)
        );

        // Build VFX Popups
        const popups: Array<{ row: number; col: number; text: string; color: string; scale?: number }> =
          [];
        const firstCell = step.clearedCells[0];
        if (firstCell) {
          popups.push({
            row: firstCell.row,
            col: firstCell.col,
            text: `+${step.scoreDelta}`,
            color: frenzyMultRef.current >= 3 ? '#FDE047' : '#FFFBEB',
            scale: cascadeIndex >= 2 ? 1.18 : 1,
          });
        }
        if (step.timeAddedSec > 0 && firstCell) {
          popups.push({
            row: Math.max(0, firstCell.row - 0.5),
            col: firstCell.col,
            text: `+${step.timeAddedSec}с`,
            color: '#67E8F9',
            scale: 1.15,
          });
        }
        if (step.triggeredBomb && step.explosions[0]) {
          popups.push({
            row: step.explosions[0].row,
            col: step.explosions[0].col,
            text: 'БОМБА R4!',
            color: '#FBBF24',
            scale: 1.28,
          });
          pickBanter(LIVE_BANTER.onBomb);
        } else if (step.triggeredLightning && firstCell) {
          popups.push({
            row: firstCell.row,
            col: firstCell.col,
            text: 'МОЛНИЯ ЦИ!',
            color: '#FEF08A',
            scale: 1.28,
          });
          pickBanter(LIVE_BANTER.onLightning);
        } else if (step.triggeredCross && step.crossBeams[0]) {
          popups.push({
            row: step.crossBeams[0].row,
            col: step.crossBeams[0].col,
            text: 'КРЕСТ ЦИ!',
            color: '#FDA4AF',
            scale: 1.22,
          });
          pickBanter(LIVE_BANTER.onCross);
        }

        canvasHandleRef.current?.pushVfx({
          clearedCells: step.clearedCells,
          explosions: step.explosions,
          lightningArcs: step.lightningArcs,
          crossBeams: step.crossBeams,
          popups,
          shake: step.triggeredBomb ? 9 : step.triggeredLightning || step.triggeredCross ? 6 : 0,
        });

        await delay(175);
        if (epoch !== runEpochRef.current || runSubmittedRef.current) return;

        // Check victory / Endless wave clear immediately!
        if (crystalsRef.current >= crystalTargetRef.current) {
          if (playModeRef.current === 'campaign') {
            await finalizeRun(true, 'campaign');
            return;
          }
          advanceEndlessWave(bonuses);
          return;
        }

        // Almost done banter
        if (
          crystalTargetRef.current - crystalsRef.current <= 2 &&
          !almostDoneWarnedRef.current
        ) {
          almostDoneWarnedRef.current = true;
          pickBanter(LIVE_BANTER.onAlmostDone);
        }

        // Gravity & refill
        const remainingNeeded = Math.max(0, crystalTargetRef.current - crystalsRef.current);
        applyGravityAndRefill(boardRef.current, colorCount, remainingNeeded, bonuses);
        await delay(235);
      }

      if (epoch !== runEpochRef.current || runSubmittedRef.current) return;

      // Check Montezuma-style Double-Match Totem Awakening!
      if (colorsMatchedThisMove.size > 0) {
        const equipped = campaignRef.current.equipped_totems;
        const prevStreak = totemStreakColorRef.current;
        let triggeredTotem: Sector13TotemId | null = null;

        if (prevStreak && colorsMatchedThisMove.has(prevStreak)) {
          for (const tid of equipped) {
            if (
              SECTOR13_TOTEMS[tid].triggerColor === prevStreak &&
              (campaignRef.current.totem_levels[tid] ?? 0) > 0
            ) {
              triggeredTotem = tid;
              break;
            }
          }
        }

        if (triggeredTotem) {
          // Reset streak after awakening
          totemStreakColorRef.current = null;
          setTotemStreakColor(null);
          setFlashingTotemId(triggeredTotem);
          scheduleTimeout(() => setFlashingTotemId(null), 900);

          const spec = SECTOR13_TOTEMS[triggeredTotem];
          const lvl = campaignRef.current.totem_levels[triggeredTotem] ?? 1;
          playTotemGongSound();
          pickBanter(LIVE_BANTER.onTotem);

          const totemRes = activateTotemOnBoard(
            boardRef.current,
            triggeredTotem,
            lvl,
            frenzyMultRef.current
          );

          scoreRef.current += totemRes.scoreDelta;
          setScore(scoreRef.current);
          if (totemRes.crystalsCollected > 0) {
            crystalsRef.current += totemRes.crystalsCollected;
            setCrystalsCollected(crystalsRef.current);
            playCrystalSound();
          }
          if (totemRes.timeAddedSec > 0) {
            timeLeftRef.current += totemRes.timeAddedSec;
            setTimeLeft(timeLeftRef.current);
            playHourglassSound();
          }
          if (totemRes.frenzyBoost > 0) {
            syncFrenzy(frenzyMeterRef.current + totemRes.frenzyBoost * 100);
          }

          canvasHandleRef.current?.pushVfx({
            clearedCells: totemRes.clearedCells,
            explosions: totemRes.explosions,
            lightningArcs: totemRes.lightningArcs,
            crossBeams: totemRes.crossBeams,
            bannerFlashColor: spec.accentHex,
            shake: 7,
            popups: [
              {
                row: 3.4,
                col: 3.5,
                text: `${spec.title.toUpperCase()}!`,
                color: '#FEF08A',
                scale: 1.3,
              },
              ...(totemRes.timeAddedSec > 0
                ? [
                    {
                      row: 4.4,
                      col: 3.5,
                      text: `+${totemRes.timeAddedSec}с`,
                      color: '#67E8F9',
                      scale: 1.2,
                    },
                  ]
                : []),
            ],
          });

          await delay(240);
          if (epoch !== runEpochRef.current || runSubmittedRef.current) return;

          if (crystalsRef.current >= crystalTargetRef.current) {
            if (playModeRef.current === 'campaign') {
              await finalizeRun(true, 'campaign');
              return;
            }
            advanceEndlessWave(bonuses);
            return;
          }

          const remainingAfterTotem = Math.max(0, crystalTargetRef.current - crystalsRef.current);
          applyGravityAndRefill(boardRef.current, colorCount, remainingAfterTotem, bonuses);
          await delay(240);

          // Recurse in case totem created new matches (e.g. Xiao Fung recolor!)
          if (findMatches(boardRef.current).length > 0) {
            await runBoardResolutionLoop([], epoch);
            return;
          }
        } else {
          // Track the matched color if it matches any equipped totem's trigger color
          const matchingEquippedColor = Array.from(colorsMatchedThisMove).find((col) =>
            equipped.some((tid) => SECTOR13_TOTEMS[tid].triggerColor === col)
          );
          const nextStreak = matchingEquippedColor ?? Array.from(colorsMatchedThisMove)[0] ?? null;
          totemStreakColorRef.current = nextStreak;
          setTotemStreakColor(nextStreak);
        }
      }

      // Auto-reshuffle on deadlock
      if (findValidMoves(boardRef.current).length === 0) {
        shuffleBoard(boardRef.current, 0);
        canvasHandleRef.current?.pushVfx({
          bannerFlashColor: '#38BDF8',
          popups: [
            {
              row: 3.5,
              col: 3.5,
              text: 'НЕТ ХОДОВ · ПЕРЕТАСОВКА!',
              color: '#BAE6FD',
              scale: 1.15,
            },
          ],
        });
        await delay(260);
      }
    },
    [advanceEndlessWave, delay, finalizeRun, pickBanter, pushBanter, scheduleTimeout, syncFrenzy]
  );

  // Player attempts to swap two adjacent tiles
  const handleAttemptSwap = useCallback(
    async (from: GridCoord, to: GridCoord) => {
      if (isBusy || screen !== 'PLAYING' || runSubmittedRef.current) return;
      if (!canSwapCells(boardRef.current, from, to)) return;

      lastInteractionAtRef.current = Date.now();
      setHintMove(null);

      const cellA = boardRef.current[from.row][from.col];
      const cellB = boardRef.current[to.row][to.col];
      const tileA = cellA.tile;
      const tileB = cellB.tile;
      if (!tileA || !tileB) return;

      setIsBusy(true);
      const epoch = runEpochRef.current;

      // Test swap
      cellA.tile = tileB;
      cellB.tile = tileA;
      const matches = findMatches(boardRef.current);

      if (matches.length === 0) {
        // Revert invalid swap with bounce-back animation
        cellA.tile = tileA;
        cellB.tile = tileB;
        playInvalidSwapSound();
        canvasHandleRef.current?.playSwapAnim(from, to, true);
        await delay(215);
        if (epoch === runEpochRef.current) {
          setIsBusy(false);
        }
        return;
      }

      playSwapSound();
      canvasHandleRef.current?.playSwapAnim(from, to, false);
      await delay(145);
      if (epoch !== runEpochRef.current) return;

      await runBoardResolutionLoop([from, to], epoch);
      if (epoch === runEpochRef.current) {
        setIsBusy(false);
      }
    },
    [isBusy, runBoardResolutionLoop, screen]
  );

  // Active Compass Panku Reshuffle + Crystal Magnet button
  const handleCompassReshuffle = () => {
    if (isBusy || screen !== 'PLAYING' || reshuffleCooldown > 0) return;
    const lvl = campaign.bonus_levels.reshuffle_magnet ?? 1;
    const bonusCrystals = lvl >= 3 ? 3 : lvl === 2 ? 2 : 1;
    const grantBomb = lvl >= 3;
    shuffleBoard(boardRef.current, bonusCrystals, Math.random, grantBomb);
    playTotemGongSound();
    setReshuffleCooldown(getReshuffleCooldownSec(lvl));
    lastInteractionAtRef.current = Date.now();
    setHintMove(null);
    canvasHandleRef.current?.pushVfx({
      bannerFlashColor: '#F59E0B',
      popups: [
        {
          row: 3.5,
          col: 3.5,
          text: grantBomb
            ? `КОМПАС ПАНЬКУ! +${bonusCrystals}💎 +БОМБА`
            : `КОМПАС ПАНЬКУ! +${bonusCrystals}💎`,
          color: '#FDE047',
          scale: 1.12,
        },
      ],
    });
    pushBanter(
      'uncle',
      'Дядя',
      'Компас Паньку перевернул поле и притянул новые Кристаллы Печати!'
    );
  };

  // Workshop server mutations
  const handleUpgrade = async (kind: 'totem' | 'bonus', id: Sector13TotemId | Sector13BonusId) => {
    if (mutatingCampaign) return;
    setMutatingCampaign(true);
    setCampaignError(null);
    try {
      const updated = await api.upgradeSector13Item({ kind, id });
      setCampaign(updated);
      playCrystalSound();
    } catch (err) {
      setCampaignError(err instanceof Error ? err.message : 'Не удалось выполнить улучшение.');
    } finally {
      setMutatingCampaign(false);
    }
  };

  const handleToggleEquipTotem = async (totemId: Sector13TotemId) => {
    if (mutatingCampaign) return;
    const isEquipped = campaign.equipped_totems.includes(totemId);
    let nextEquipped: Sector13TotemId[];
    if (isEquipped) {
      nextEquipped = campaign.equipped_totems.filter((t) => t !== totemId);
    } else if (campaign.equipped_totems.length >= 2) {
      // Replace oldest equipped totem smoothly for snappy UX
      nextEquipped = [campaign.equipped_totems[1], totemId];
    } else {
      nextEquipped = [...campaign.equipped_totems, totemId];
    }
    setMutatingCampaign(true);
    setCampaignError(null);
    try {
      const updated = await api.equipSector13Totems(nextEquipped);
      setCampaign(updated);
      playSwapSound();
    } catch (err) {
      setCampaignError(err instanceof Error ? err.message : 'Не удалось изменить набор тотемов.');
    } finally {
      setMutatingCampaign(false);
    }
  };

  const handleExitToMap = () => {
    runEpochRef.current += 1;
    if (!runSubmittedRef.current) {
      sessionTokenRef.current = null;
      sessionPromiseRef.current = null;
      onCancelSession?.();
    }
    setIsBusy(false);
    setScreen('MAP');
  };

  const selectedGateProgress = campaign.gates[selectedGate.gateId];
  const isSelectedGateUnlocked = selectedGate.gateId <= campaign.unlocked_gate;
  const completedGatesCount = Object.values(campaign.gates).filter((g) => g.completed).length;

  // =========================================================================
  // RENDER: STORY CUTSCENE (INTRO / OUTRO)
  // =========================================================================
  if (screen === 'STORY_INTRO' || screen === 'STORY_OUTRO') {
    const line = storyLines[storyIndex] ?? storyLines[0];
    const isLast = storyIndex + 1 >= storyLines.length;
    return (
      <div className="relative overflow-hidden rounded-2xl border border-amber-500/30 bg-stone-950 text-amber-50 shadow-2xl">
        <img
          src={SECTOR13_ART.portalBackdrop}
          alt="Портал Демонов Сектора 13"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-stone-950/85 via-stone-950/65 to-stone-950/95" />

        <div className="relative z-10 flex min-h-[460px] flex-col justify-between p-5 sm:p-7">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                Врата {selectedGate.gateId} из 8 · {selectedGate.location}
              </p>
              <h3 className="mt-0.5 text-xl font-black tracking-tight text-white sm:text-2xl">
                {selectedGate.title} — {selectedGate.demonName}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/30 bg-stone-900/80 text-amber-200 transition hover:bg-stone-800"
                aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={skipStory}
                className="whitespace-nowrap rounded-lg border border-amber-400/30 bg-stone-900/80 px-3.5 py-2 text-xs font-bold text-amber-100 transition hover:bg-stone-800"
              >
                Пропустить
              </button>
            </div>
          </div>

          {/* Comic Panel Speech Box */}
          {line && (
            <div className="my-auto py-6">
              <div className="mx-auto max-w-2xl rounded-2xl border-2 border-amber-400/70 bg-stone-950/90 p-5 shadow-2xl backdrop-blur-md">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <SpeakerPortrait speaker={line.speaker} gate={selectedGate} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black uppercase tracking-wide text-amber-300">
                        {line.speakerName}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-stone-400">
                        {storyIndex + 1} / {storyLines.length}
                      </span>
                    </div>
                    <p className="mt-2 text-base leading-relaxed text-amber-50 sm:text-lg">
                      «{line.text}»
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Controls */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleExitToMap}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-700 bg-stone-900/80 px-3.5 py-2.5 text-sm font-semibold text-stone-200 transition hover:bg-stone-800"
            >
              <ArrowLeft className="h-4 w-4" />
              На карту
            </button>
            <button
              type="button"
              onClick={advanceStory}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3 text-sm font-black uppercase tracking-wide text-stone-950 shadow-lg transition hover:brightness-110"
            >
              {isLast
                ? screen === 'STORY_INTRO'
                  ? 'Начать испытание'
                  : 'К итогам врат'
                : 'Далее'}
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: TOTEM & BONUS WORKSHOP (UPGRADES)
  // =========================================================================
  if (screen === 'UPGRADES') {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-stone-950 p-4 text-amber-50 shadow-2xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setScreen('MAP')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-xs font-bold text-amber-100 transition hover:bg-stone-800"
            >
              <ArrowLeft className="h-4 w-4" />
              На карту
            </button>
            <div>
              <h3 className="text-lg font-black text-amber-100 sm:text-xl">
                Мастерская Тотемов Дяди
              </h3>
              <p className="text-xs text-stone-400">
                Экипировано тотемов: {campaign.equipped_totems.length} / 2 · Пробуждаются двойным совпадением своего цвета
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-950/50 px-4 py-2">
            <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
            <span className="text-base font-black tabular-nums text-amber-200">
              {campaign.available_stars}
            </span>
            <span className="text-xs font-semibold text-amber-300/80">звёзд духа</span>
          </div>
        </div>

        {campaignError && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-950/50 px-4 py-2.5 text-sm text-red-200">
            {campaignError}
          </div>
        )}

        {/* Section 1: 8 Demon Spirit Totems */}
        <div className="mt-5">
          <h4 className="text-sm font-black uppercase tracking-wider text-amber-300">
            Тотемы Восьми Демонов
          </h4>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SECTOR13_TOTEM_IDS.map((totemId) => {
              const spec = SECTOR13_TOTEMS[totemId];
              const level = campaign.totem_levels[totemId] ?? 0;
              const unlocked = level > 0;
              const equipped = campaign.equipped_totems.includes(totemId);
              const cost = getSector13UpgradeCost(level);
              const canUpgrade =
                unlocked &&
                level < SECTOR13_MAX_UPGRADE_LEVEL &&
                campaign.available_stars >= cost &&
                !mutatingCampaign;
              const triggerVis = GEM_VISUALS[spec.triggerColor];

              return (
                <div
                  key={totemId}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                    equipped
                      ? 'border-amber-400/80 bg-amber-950/30'
                      : unlocked
                        ? 'border-stone-700/80 bg-stone-900/80'
                        : 'border-stone-800 bg-stone-950/70 opacity-70'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-white"
                          style={{
                            borderColor: spec.accentHex,
                            backgroundColor: `${spec.accentHex}28`,
                          }}
                        >
                          {unlocked ? (
                            <ElementIcon element={spec.elementLabel} className="h-5 w-5" />
                          ) : (
                            <Lock className="h-4 w-4 text-stone-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-black text-amber-50">
                            {spec.title}
                          </div>
                          <div className="text-[11px] font-semibold text-stone-400">
                            {spec.demonName} · {unlocked ? `Ур. ${level}/3` : 'Закрыт'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-stone-300">
                      <span
                        className="inline-block h-3 w-3 rounded-sm border border-stone-950"
                        style={{ backgroundColor: triggerVis.base }}
                      />
                      <span>Цвет зарядки: {triggerVis.name}</span>
                    </div>

                    <p className="mt-2 text-xs leading-snug text-stone-300">
                      {unlocked
                        ? spec.levelDescriptions[Math.min(2, Math.max(0, level - 1))]
                        : spec.unlockHint}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    {unlocked ? (
                      <>
                        <button
                          type="button"
                          disabled={mutatingCampaign}
                          onClick={() => void handleToggleEquipTotem(totemId)}
                          className={`flex-1 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-bold transition ${
                            equipped
                              ? 'border border-amber-400/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                              : 'border border-stone-700 bg-stone-800 text-stone-200 hover:bg-stone-700'
                          }`}
                        >
                          {equipped ? 'Снять' : 'Надеть'}
                        </button>
                        {level < SECTOR13_MAX_UPGRADE_LEVEL ? (
                          <button
                            type="button"
                            disabled={!canUpgrade}
                            onClick={() => void handleUpgrade('totem', totemId)}
                            className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-amber-500 px-2.5 py-2 text-xs font-black text-stone-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-stone-800 disabled:text-stone-500"
                          >
                            <span>+{cost}</span>
                            <Star className="h-3.5 w-3.5 fill-current" />
                          </button>
                        ) : (
                          <span className="whitespace-nowrap px-2 text-xs font-bold text-emerald-400">
                            МАКС
                          </span>
                        )}
                      </>
                    ) : (
                      <div className="w-full py-1 text-center text-[11px] font-semibold text-stone-500">
                        Пройдите врата для открытия
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Section 2: 4 Montezuma Bonuses */}
        <div className="mt-6">
          <h4 className="text-sm font-black uppercase tracking-wider text-amber-300">
            Артефакты и Бонусы Монтесумы
          </h4>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SECTOR13_BONUS_IDS.map((bonusId) => {
              const spec = SECTOR13_BONUSES[bonusId];
              const level = campaign.bonus_levels[bonusId] ?? 1;
              const cost = getSector13UpgradeCost(level);
              const canUpgrade =
                level < SECTOR13_MAX_UPGRADE_LEVEL &&
                campaign.available_stars >= cost &&
                !mutatingCampaign;

              return (
                <div
                  key={bonusId}
                  className="flex flex-col justify-between rounded-xl border border-stone-700/80 bg-stone-900/80 p-3.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-amber-50">{spec.title}</span>
                      <span className="text-xs font-bold tabular-nums text-amber-300">
                        Ур. {level}/3
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-snug text-stone-300">
                      {spec.levelDescriptions[Math.min(2, Math.max(0, level - 1))]}
                    </p>
                    {level < SECTOR13_MAX_UPGRADE_LEVEL && (
                      <p className="mt-1.5 text-[11px] leading-snug text-amber-300/80">
                        Следующий: {spec.levelDescriptions[level]}
                      </p>
                    )}
                  </div>

                  <div className="mt-3">
                    {level < SECTOR13_MAX_UPGRADE_LEVEL ? (
                      <button
                        type="button"
                        disabled={!canUpgrade}
                        onClick={() => void handleUpgrade('bonus', bonusId)}
                        className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-3 py-2 text-xs font-black text-stone-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-stone-800 disabled:text-stone-500"
                      >
                        <span>Улучшить за {cost}</span>
                        <Star className="h-3.5 w-3.5 fill-current" />
                      </button>
                    ) : (
                      <div className="w-full rounded-lg border border-emerald-500/30 bg-emerald-950/30 py-1.5 text-center text-xs font-bold text-emerald-300">
                        Максимальный уровень
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: SUMMARY SCREEN
  // =========================================================================
  if (screen === 'SUMMARY' && summary) {
    const nextGate =
      summary.mode === 'campaign' && summary.gateId && summary.gateId < 8
        ? SECTOR13_GATES.find((g) => g.gateId === summary.gateId! + 1) ?? null
        : null;
    const canOpenNextGate =
      !summary.campaignSaveError &&
      nextGate !== null &&
      nextGate.gateId <= campaign.unlocked_gate;

    return (
      <div className="relative overflow-hidden rounded-2xl border border-amber-500/35 bg-stone-950 p-6 text-amber-50 shadow-2xl">
        <img
          src={SECTOR13_ART.portalBackdrop}
          alt="Итоги экспедиции"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-stone-950/85 via-stone-950/90 to-stone-950" />

        <div className="relative z-10 mx-auto max-w-xl text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
            {summary.gateTitle}
          </p>
          <h3 className="mt-1 text-2xl font-black text-white sm:text-3xl">
            {summary.campaignSaveError
              ? 'Не удалось сохранить прогресс'
              : summary.mode === 'endless'
                ? 'Разлом стабилизирован!'
                : summary.victory
                  ? 'Врата Демона запечатаны!'
                  : 'Время портала истекло'}
          </h3>

          {summary.campaignSaveError && (
            <div className="mt-3 rounded-xl border border-red-500/45 bg-red-950/55 px-4 py-2.5 text-xs font-medium text-red-200">
              {summary.campaignSaveError}
            </div>
          )}

          {/* Stars display for campaign victory */}
          {summary.mode === 'campaign' && (
            <div className="mt-4 flex items-center justify-center gap-3">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`h-10 w-10 transition ${
                    s <= summary.starsEarned
                      ? 'fill-amber-400 text-amber-300 drop-shadow'
                      : 'text-stone-700'
                  }`}
                />
              ))}
            </div>
          )}

          {/* Stats Grid */}
          <div className="mt-6 grid grid-cols-2 gap-3 text-left sm:grid-cols-3">
            <div className="rounded-xl border border-amber-500/25 bg-stone-900/90 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-stone-400">Итоговый счёт</div>
              <div className="mt-1 text-xl font-black tabular-nums text-amber-200">
                {summary.score.toLocaleString('ru-RU')}
              </div>
              {summary.timeBonus > 0 && (
                <div className="mt-0.5 text-[11px] text-emerald-300">
                  +{summary.timeBonus.toLocaleString('ru-RU')} за время
                </div>
              )}
            </div>

            <div className="rounded-xl border border-amber-500/25 bg-stone-900/90 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-stone-400">
                {summary.mode === 'endless' ? 'Достигнута волна' : 'Кристаллы Печати'}
              </div>
              <div className="mt-1 text-xl font-black tabular-nums text-sky-300">
                {summary.mode === 'endless'
                  ? `Волна ${summary.waveReached}`
                  : `${summary.crystalsCollected} / ${summary.crystalTarget}`}
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-amber-500/25 bg-stone-900/90 p-3.5 sm:col-span-1">
              <div className="text-[11px] font-semibold uppercase text-stone-400">Награда клуба</div>
              {summary.rewardResult ? (
                <>
                  <div className="mt-1 text-xl font-black tabular-nums text-emerald-300">
                    +{summary.rewardResult.coins_awarded} е-б.
                  </div>
                  <div className="mt-0.5 text-[11px] text-stone-400">
                    {summary.rewardResult.is_new_best
                      ? 'Новый личный рекорд!'
                      : summary.rewardResult.capped_by_daily_limit
                        ? 'Дневной лимит достигнут'
                        : `Баланс: ${summary.rewardResult.coins_balance}`}
                  </div>
                </>
              ) : (
                <div className="mt-1 text-sm font-bold text-stone-400">
                  {summary.rewardError ?? `От ${config.min_score_for_reward} очков`}
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {canOpenNextGate && nextGate && (
              <button
                type="button"
                onClick={() => handleLaunchGate(nextGate, false)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-3 text-sm font-black text-stone-950 shadow-lg transition hover:brightness-110"
              >
                <span>Врата {nextGate.gateId}: {nextGate.demonName}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                summary.mode === 'endless'
                  ? handleLaunchEndless()
                  : handleLaunchGate(selectedGate, true)
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/50 bg-stone-900 px-4 py-3 text-sm font-bold text-amber-100 transition hover:bg-stone-800"
            >
              <RotateCcw className="h-4 w-4" />
              Повторить
            </button>
            <button
              type="button"
              onClick={() => setScreen('UPGRADES')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-700 bg-stone-900 px-4 py-3 text-sm font-bold text-amber-200 transition hover:bg-stone-800"
            >
              <Wrench className="h-4 w-4" />
              Мастерская ({campaign.available_stars} ★)
            </button>
            <button
              type="button"
              onClick={handleExitToMap}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-700 bg-stone-900 px-4 py-3 text-sm font-bold text-stone-200 transition hover:bg-stone-800"
            >
              На карту
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: ACTIVE GAMEPLAY (PLAYING / PAUSED)
  // =========================================================================
  if (screen === 'PLAYING' || screen === 'PAUSED') {
    const equippedTotems = campaign.equipped_totems
      .map((id) => ({
        spec: SECTOR13_TOTEMS[id],
        level: campaign.totem_levels[id] ?? 1,
      }))
      .slice(0, 2);

    const crystalPct = Math.min(100, Math.round((crystalsCollected / Math.max(1, crystalTarget)) * 100));
    const isLowTime = timeLeft <= 15;
    const activeAccent = playMode === 'campaign' ? selectedGate.demonAccent : '#F59E0B';

    const renderTotemCard = (
      entry: { spec: (typeof SECTOR13_TOTEMS)[Sector13TotemId]; level: number } | undefined,
      slotLabel: string
    ) => {
      if (!entry) {
        return (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-800 bg-stone-950/60 p-3 text-center">
            <Shield className="h-5 w-5 text-stone-600" />
            <span className="mt-1 text-[11px] font-semibold text-stone-500">{slotLabel}</span>
            <span className="text-[10px] text-stone-600">Откройте 2-й тотем</span>
          </div>
        );
      }
      const { spec, level } = entry;
      const vis = GEM_VISUALS[spec.triggerColor];
      const chargedHalf = totemStreakColor === spec.triggerColor;
      const isFlashing = flashingTotemId === spec.id;

      return (
        <div
          className={`flex flex-col justify-between rounded-xl border p-3 transition ${
            isFlashing
              ? 'border-amber-300 bg-amber-500/25 shadow-lg'
              : chargedHalf
                ? 'border-amber-400/80 bg-stone-900'
                : 'border-stone-800 bg-stone-900/85'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-white"
              style={{
                borderColor: spec.accentHex,
                backgroundColor: `${spec.accentHex}30`,
              }}
            >
              <ElementIcon element={spec.elementLabel} className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-black text-amber-50">{spec.title}</div>
              <div className="text-[11px] font-semibold text-stone-400">
                {spec.demonName} · Ур. {level}
              </div>
            </div>
          </div>

          <div className="mt-2.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="flex items-center gap-1.5 text-stone-300">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: vis.base }}
                />
                {vis.element} ×2
              </span>
              <span className={isFlashing ? 'text-amber-300' : chargedHalf ? 'text-amber-200' : 'text-stone-400'}>
                {isFlashing ? 'УДАР!' : chargedHalf ? '1 / 2' : '0 / 2'}
              </span>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              <div
                className="h-1.5 rounded-full transition"
                style={{
                  backgroundColor: chargedHalf || isFlashing ? spec.accentHex : '#292524',
                }}
              />
              <div
                className="h-1.5 rounded-full transition"
                style={{
                  backgroundColor: isFlashing ? '#FDE047' : '#292524',
                }}
              />
            </div>
          </div>
        </div>
      );
    };

    return (
      <div className="relative rounded-2xl border border-amber-500/35 bg-stone-950 p-3 text-amber-50 shadow-2xl sm:p-4">
        {/* Top Gameplay HUD */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-amber-500/20 pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <span>
                {playMode === 'campaign'
                  ? `Врата ${selectedGate.gateId} · ${selectedGate.demonName}`
                  : `Бесконечный разлом · Волна ${endlessWave}`}
              </span>
              <span className="text-stone-600">·</span>
              <span className="text-stone-300">
                {playMode === 'campaign' ? selectedGate.location : 'Шкатулка Паньку'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {playMode === 'endless' && (
              <button
                type="button"
                disabled={isBusy || runSubmittedRef.current}
                onClick={() => void finalizeRun(false, 'endless')}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>Завершить разлом</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleMute}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-700 bg-stone-900 text-amber-200 transition hover:bg-stone-800"
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setScreen(screen === 'PAUSED' ? 'PLAYING' : 'PAUSED')}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-700 bg-stone-900 px-3 text-xs font-bold text-amber-100 transition hover:bg-stone-800"
            >
              {screen === 'PAUSED' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span>{screen === 'PAUSED' ? 'Играть' : 'Пауза'}</span>
            </button>
            <button
              type="button"
              onClick={handleExitToMap}
              className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-stone-700 bg-stone-900 px-3 text-xs font-bold text-stone-300 transition hover:bg-stone-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Карта
            </button>
          </div>
        </div>

        {/* Core 4 Metrics Row */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {/* Crystals Quota */}
          <div className="rounded-xl border border-sky-500/30 bg-stone-900/90 px-3 py-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
              <span>Кристаллы</span>
              <span className="tabular-nums">
                {crystalsCollected} / {crystalTarget}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-stone-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-all duration-300"
                style={{ width: `${crystalPct}%` }}
              />
            </div>
          </div>

          {/* Countdown Timer */}
          <div
            className={`rounded-xl border px-3 py-2 transition ${
              isLowTime
                ? 'border-red-500/80 bg-red-950/50 text-red-200'
                : 'border-amber-500/25 bg-stone-900/90 text-amber-100'
            }`}
          >
            <div className="flex items-center gap-1 text-[11px] font-bold opacity-80">
              <Timer className="h-3.5 w-3.5" />
              <span>Время портала</span>
            </div>
            <div className="mt-0.5 text-xl font-black tabular-nums leading-tight">
              {formatClock(timeLeft)}
            </div>
          </div>

          {/* Score */}
          <div className="rounded-xl border border-amber-500/25 bg-stone-900/90 px-3 py-2">
            <div className="text-[11px] font-bold text-stone-400">Очки</div>
            <div className="mt-0.5 text-xl font-black tabular-nums leading-tight text-amber-200">
              {score.toLocaleString('ru-RU')}
            </div>
          </div>

          {/* Chi Frenzy Multiplier */}
          <div className="rounded-xl border border-orange-500/30 bg-stone-900/90 px-3 py-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-orange-300">
              <span>Ярость Ци</span>
              <span className="tabular-nums">×{frenzyMultiplier}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-stone-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 transition-all duration-150"
                style={{ width: `${Math.round(frenzyMeter)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Reactive Story Banter Strip (unobtrusive above board) */}
        {banter && (
          <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-amber-500/25 bg-stone-900/85 px-3 py-2">
            <SpeakerPortrait
              speaker={banter.speaker}
              gate={playMode === 'campaign' ? selectedGate : null}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-black uppercase tracking-wide text-amber-300">
                {banter.speakerName}
              </div>
              <p className="truncate text-xs text-stone-200 sm:whitespace-normal sm:text-sm">
                {banter.text}
              </p>
            </div>
          </div>
        )}

        {/* Board + Flanking Totem Pedestals */}
        <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[200px_minmax(0,1fr)_200px]">
          {/* Left Pedestal (Desktop) */}
          <div className="hidden flex-col gap-3 lg:flex">
            {renderTotemCard(equippedTotems[0], 'Тотем 1')}
            <div className="rounded-xl border border-stone-800 bg-stone-900/75 p-3 text-xs text-stone-300">
              <div className="font-black text-amber-300">Комбинации</div>
              <ul className="mt-1.5 space-y-1 text-[11px] text-stone-300">
                <li>4 в ряд → Бомба (радиус 4)</li>
                <li>5 в ряд → Молния по цвету</li>
                <li>Г / Т форма → Крест Ци</li>
                <li>2× цвет тотема → Тотем</li>
              </ul>
            </div>
          </div>

          {/* Center 8x8 Canvas */}
          <div className="relative">
            <Sector13BoardCanvas
              ref={canvasHandleRef}
              boardRef={boardRef}
              disabled={isBusy || screen === 'PAUSED'}
              hintMove={hintMove}
              frenzyLevel={frenzyMultiplier}
              accentHex={activeAccent}
              onAttemptSwap={(a, b) => void handleAttemptSwap(a, b)}
            />

            {/* Pause Overlay */}
            {screen === 'PAUSED' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-stone-950/80 backdrop-blur-sm">
                <div className="w-full max-w-xs rounded-2xl border border-amber-400/50 bg-stone-900 p-5 text-center shadow-2xl">
                  <h4 className="text-lg font-black text-amber-100">Пауза</h4>
                  <p className="mt-1 text-xs text-stone-400">
                    Таймер портала остановлен.
                  </p>
                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setScreen('PLAYING')}
                      className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-black text-stone-950 transition hover:brightness-110"
                    >
                      Продолжить
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        playMode === 'endless'
                          ? handleLaunchEndless()
                          : handleLaunchGate(selectedGate, true)
                      }
                      className="w-full rounded-xl border border-stone-700 bg-stone-800 py-2.5 text-sm font-bold text-amber-100 transition hover:bg-stone-700"
                    >
                      Начать заново
                    </button>
                    {playMode === 'endless' && (
                      <button
                        type="button"
                        disabled={isBusy || runSubmittedRef.current}
                        onClick={() => void finalizeRun(false, 'endless')}
                        className="w-full rounded-xl border border-amber-400/50 bg-amber-500/15 py-2.5 text-sm font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Завершить разлом
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleExitToMap}
                      className="w-full rounded-xl border border-stone-800 bg-stone-950 py-2.5 text-sm font-semibold text-stone-300 transition hover:bg-stone-900"
                    >
                      Выйти на карту
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Pedestal (Desktop) + Compass Panku Button */}
          <div className="hidden flex-col gap-3 lg:flex">
            {renderTotemCard(equippedTotems[1], 'Тотем 2')}
            <button
              type="button"
              disabled={isBusy || reshuffleCooldown > 0}
              onClick={handleCompassReshuffle}
              className="flex flex-col items-center justify-center rounded-xl border border-amber-400/50 bg-gradient-to-b from-amber-500/20 to-stone-900 p-3.5 text-center transition hover:border-amber-300 hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:border-stone-800 disabled:opacity-55"
            >
              <Compass className="h-6 w-6 text-amber-300" />
              <span className="mt-1.5 text-xs font-black text-amber-100">Компас Паньку</span>
              <span className="mt-0.5 text-[11px] font-semibold tabular-nums text-stone-300">
                {reshuffleCooldown > 0
                  ? `Зарядка ${Math.ceil(reshuffleCooldown)}с`
                  : `Перемешать +${campaign.bonus_levels.reshuffle_magnet ?? 1}💎`}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Compact Totems & Compass Bar */}
        <div className="mt-3 grid grid-cols-2 gap-2 lg:hidden">
          {renderTotemCard(equippedTotems[0], 'Тотем 1')}
          {renderTotemCard(equippedTotems[1], 'Тотем 2')}
          <button
            type="button"
            disabled={isBusy || reshuffleCooldown > 0}
            onClick={handleCompassReshuffle}
            className="col-span-2 flex items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2.5 text-xs font-black text-amber-100 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:border-stone-800 disabled:opacity-55"
          >
            <Compass className="h-4 w-4 text-amber-300" />
            <span>
              {reshuffleCooldown > 0
                ? `Компас Паньку · перезарядка ${Math.ceil(reshuffleCooldown)}с`
                : `Компас Паньку · Перемешать +${campaign.bonus_levels.reshuffle_magnet ?? 1}💎`}
            </span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: EXPEDITION WORLD MAP HUB (DEFAULT)
  // =========================================================================
  return (
    <div className="rounded-2xl border border-amber-500/35 bg-stone-950 p-4 text-amber-50 shadow-2xl sm:p-5">
      {/* Top Expedition Hub Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 pb-3.5">
        <div className="flex items-center gap-3">
          <img
            src={SECTOR13_ART.amanPortrait}
            alt="Аман — агент-археолог Сектора 13"
            referrerPolicy="no-referrer"
            className="h-12 w-12 shrink-0 rounded-xl border-2 border-amber-400/80 object-cover shadow"
          />
          <div>
            <h3 className="text-lg font-black tracking-tight text-amber-50 sm:text-xl">
              Сокровища Сектора 13 · Врата Восьми Демонов
            </h3>
            <p className="text-xs text-stone-400">
              Запечатано врат: {completedGatesCount} / 8 · Рекорд клуба:{' '}
              <span className="font-bold tabular-nums text-amber-200">
                {progress.best_score.toLocaleString('ru-RU')}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScreen('UPGRADES')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/50 bg-amber-950/50 px-3.5 py-2 text-xs font-black text-amber-100 transition hover:bg-amber-900/60"
          >
            <Wrench className="h-4 w-4 text-amber-300" />
            <span>Мастерская</span>
            <span className="inline-flex items-center gap-0.5 tabular-nums text-amber-300">
              · {campaign.available_stars}
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            </span>
          </button>

          <button
            type="button"
            disabled={!config.enabled}
            onClick={handleLaunchEndless}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-cyan-400/45 bg-cyan-950/50 px-3.5 py-2 text-xs font-black text-cyan-100 transition hover:bg-cyan-900/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <InfinityIcon className="h-4 w-4 text-cyan-300" />
            <span>Бесконечный разлом</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-700 bg-stone-900 text-amber-200 transition hover:bg-stone-800"
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {!config.enabled && (
        <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-2.5 text-xs font-semibold text-amber-200">
          Мини-игра временно отключена администратором. Запуск врат и начисление е-баллов приостановлены.
        </div>
      )}

      {campaignError && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-2 text-xs text-red-200">
          <span>{campaignError}</span>
          <button
            type="button"
            onClick={() => void loadCampaign()}
            className="whitespace-nowrap font-bold underline"
          >
            Повторить
          </button>
        </div>
      )}

      {/* Expedition World Map + Selected Gate Briefing */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(290px,1fr)]">
        {/* Interactive Expedition World Map */}
        <div className="relative overflow-hidden rounded-2xl border-2 border-amber-500/40 bg-stone-900 shadow-xl aspect-[16/9]">
          <img
            src={SECTOR13_ART.worldMap}
            alt="Карта экспедиции Восьми Врат Демонов"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950/60 via-transparent to-stone-950/35" />

          {/* Connecting expedition route line */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <polyline
              fill="none"
              stroke="rgba(253, 224, 71, 0.55)"
              strokeWidth="0.55"
              strokeDasharray="1.4 1.2"
              points={SECTOR13_GATES.map((g) => `${g.mapX},${g.mapY}`).join(' ')}
            />
          </svg>

          {/* 8 Interactive Demon Gate Pins */}
          {SECTOR13_GATES.map((gate) => {
            const unlocked = gate.gateId <= campaign.unlocked_gate;
            const gp = campaign.gates[gate.gateId];
            const isSelected = gate.gateId === selectedGateId;
            const isFrontier = gate.gateId === campaign.unlocked_gate && !gp?.completed;

            return (
              <button
                key={gate.gateId}
                type="button"
                onClick={() => setSelectedGateId(gate.gateId)}
                style={{ left: `${gate.mapX}%`, top: `${gate.mapY}%` }}
                className={`group absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center focus:outline-none`}
                aria-label={`Врата ${gate.gateId}: ${gate.demonName}`}
              >
                <span
                  className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 text-xs sm:text-sm font-black shadow-lg transition ${
                    isSelected
                      ? 'scale-115 border-white bg-amber-400 text-stone-950 ring-4 ring-amber-400/40'
                      : gp?.completed
                        ? 'border-amber-300 bg-emerald-600 text-white hover:scale-110'
                        : unlocked
                          ? isFrontier
                            ? 'border-amber-200 bg-orange-500 text-stone-950 hover:scale-110'
                            : 'border-amber-400/80 bg-stone-900 text-amber-100 hover:scale-110'
                          : 'border-stone-600 bg-stone-900/90 text-stone-500'
                  }`}
                >
                  {unlocked ? gate.gateId : <Lock className="h-3.5 w-3.5" />}
                </span>

                {/* Compact stars under completed pin */}
                {gp?.completed && gp.stars > 0 && (
                  <span className="mt-0.5 flex items-center gap-0.5 rounded bg-stone-950/85 px-1 py-0.5">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`h-2.5 w-2.5 ${
                          s <= gp.stars ? 'fill-amber-400 text-amber-400' : 'text-stone-700'
                        }`}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}

          {campaignLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-stone-950/60 text-xs font-bold text-amber-200 backdrop-blur-xs">
              Загружаем карту Сектора 13…
            </div>
          )}
        </div>

        {/* Selected Gate Briefing Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-stone-900/90 p-4">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Врата {selectedGate.gateId} · {selectedGate.location}
                </p>
                <h4 className="mt-0.5 text-xl font-black text-white">
                  {selectedGate.title}
                </h4>
                <p className="text-xs font-semibold text-stone-300">
                  Босс: {selectedGate.demonName} ({selectedGate.demonTitle})
                </p>
              </div>
              <SpeakerPortrait speaker="demon" gate={selectedGate} size="sm" />
            </div>

            {/* Gate Parameters */}
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-stone-800 bg-stone-950/80 p-2">
                <div className="text-[10px] font-semibold uppercase text-stone-400">Кристаллы</div>
                <div className="mt-0.5 text-base font-black tabular-nums text-sky-300">
                  {selectedGate.crystalTarget}
                </div>
              </div>
              <div className="rounded-lg border border-stone-800 bg-stone-950/80 p-2">
                <div className="text-[10px] font-semibold uppercase text-stone-400">Таймер</div>
                <div className="mt-0.5 text-base font-black tabular-nums text-amber-200">
                  {formatClock(selectedGate.timeLimitSec)}
                </div>
              </div>
              <div className="rounded-lg border border-stone-800 bg-stone-950/80 p-2">
                <div className="text-[10px] font-semibold uppercase text-stone-400">Рекорд</div>
                <div className="mt-0.5 text-base font-black tabular-nums text-emerald-300">
                  {selectedGateProgress?.best_score
                    ? selectedGateProgress.best_score.toLocaleString('ru-RU')
                    : '—'}
                </div>
              </div>
            </div>

            {/* Star Thresholds */}
            <div className="mt-3 flex items-center justify-between text-[11px] text-stone-400">
              <span>2 ★ от {selectedGate.star2Score.toLocaleString('ru-RU')}</span>
              <span>3 ★ от {selectedGate.star3Score.toLocaleString('ru-RU')}</span>
            </div>

            {/* Equipped Totems Preview */}
            <div className="mt-4 border-t border-stone-800 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-stone-300">Активные тотемы:</span>
                <button
                  type="button"
                  onClick={() => setScreen('UPGRADES')}
                  className="font-bold text-amber-300 hover:underline"
                >
                  Настроить
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {campaign.equipped_totems.map((tid) => {
                  const t = SECTOR13_TOTEMS[tid];
                  return (
                    <div
                      key={tid}
                      className="flex items-center gap-1.5 rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs font-bold text-amber-100"
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: GEM_VISUALS[t.triggerColor].base }}
                      />
                      <span>{t.title}</span>
                      <span className="text-stone-400">Ур.{campaign.totem_levels[tid] ?? 1}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Endless Best Record Footer */}
            {campaign.endless_best_wave > 0 && (
              <div className="mt-3 flex items-center gap-2 text-xs text-cyan-300">
                <Trophy className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Бесконечный разлом: волна {campaign.endless_best_wave} ·{' '}
                  {campaign.endless_best_score.toLocaleString('ru-RU')} очков
                </span>
              </div>
            )}
          </div>

          {/* Primary Launch Action */}
          <div className="mt-4 flex flex-col gap-2">
            {isSelectedGateUnlocked ? (
              <>
                <button
                  type="button"
                  disabled={!config.enabled}
                  onClick={() => handleLaunchGate(selectedGate, false)}
                  className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-3 text-sm font-black uppercase tracking-wide text-stone-950 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {selectedGateProgress?.completed
                      ? `Переиграть Врата ${selectedGate.gateId}`
                      : `Открыть Врата ${selectedGate.gateId}`}
                  </span>
                </button>
                {selectedGateProgress?.completed && (
                  <button
                    type="button"
                    disabled={!config.enabled}
                    onClick={() => handleLaunchGate(selectedGate, true)}
                    className="w-full rounded-xl border border-stone-700 bg-stone-950 py-2 text-xs font-bold text-stone-300 transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Сразу в бой (без диалога)
                  </button>
                )}
              </>
            ) : (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-stone-800 bg-stone-950 py-3 text-xs font-bold text-stone-400">
                <Lock className="h-4 w-4" />
                <span>Сначала запечатайте Врата {selectedGate.gateId - 1}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Quick-Select Gate Strip for Mobile/Keyboard accessibility */}
      <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-8">
        {SECTOR13_GATES.map((gate) => {
          const unlocked = gate.gateId <= campaign.unlocked_gate;
          const gp = campaign.gates[gate.gateId];
          const isSelected = gate.gateId === selectedGateId;
          return (
            <button
              key={gate.gateId}
              type="button"
              onClick={() => setSelectedGateId(gate.gateId)}
              className={`rounded-xl border px-2 py-2 text-center transition ${
                isSelected
                  ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                  : unlocked
                    ? 'border-stone-800 bg-stone-900/80 text-stone-300 hover:border-stone-700'
                    : 'border-stone-900 bg-stone-950 text-stone-600'
              }`}
            >
              <div className="text-xs font-black">#{gate.gateId}</div>
              <div className="truncate text-[10px] font-semibold">{gate.demonName}</div>
              <div className="mt-0.5 flex items-center justify-center gap-0.5">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`h-2.5 w-2.5 ${
                      (gp?.stars ?? 0) >= s ? 'fill-amber-400 text-amber-400' : 'text-stone-700'
                    }`}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
