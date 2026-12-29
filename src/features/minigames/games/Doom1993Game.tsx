import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crosshair,
  DoorOpen,
  Flag,
  Map as MapIcon,
  Music,
  Play,
  RotateCcw,
  Skull,
  Trophy,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  type MiniGameRunResultDTO,
} from '../../../types';
import type { MiniGameComponentProps } from '../registry';
import {
  buildDoomTextureAtlas,
  DOOM_LEVELS,
  TEX_SIZE,
  type DoomLevelDef,
  type DoomTextureAtlas,
  type EnemyKind,
  type PickupKind,
} from './doom/doomAssets';
import {
  drawAutomap,
  drawDoomStatusBar,
  drawEnemySprite,
  drawPickupSprite,
  drawProjectileSprite,
  drawWeaponViewmodel,
  type DoomEnemyState,
  type DoomPickupState,
  type DoomProjectileState,
  type WeaponId,
} from './doom/doomRenderer';
import { buildDoomSpriteBank, type DoomSpriteBank } from './doom/doomSprites';
import {
  resolveEnemyWallOverlap,
  stepEnemyMovement,
} from './doom/doomEnemyAi';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

const CANVAS_W = 480;
const CANVAS_H = 300;
const STBAR_H = 54;
const VIEW_H = CANVAS_H - STBAR_H;
const NUM_RAYS = 240;
const FOV = Math.PI / 3; // 60 degrees classic DOOM feel

const PLAYER_RADIUS = 0.28;
const MOVE_SPEED = 3.55;
const TURN_SPEED = 2.45;

interface DoorState {
  openAmount: number; // 0 = closed, 1 = fully raised
  state: 'closed' | 'opening' | 'open' | 'closing';
  holdTimer: number;
}

interface DoomWorld {
  phase: GamePhase;
  levelIndex: number;
  loopCount: number;
  level: DoomLevelDef;
  grid: number[][];
  doors: Map<string, DoorState>;
  playerX: number;
  playerY: number;
  playerAngle: number;
  health: number;
  armor: number;
  bullets: number;
  shells: number;
  activeWeapon: WeaponId;
  ownedWeapons: Record<WeaponId, boolean>;
  hasRedKey: boolean;
  score: number;
  totalKills: number;
  levelKills: number;
  levelTotalEnemies: number;
  bobPhase: number;
  isMoving: boolean;
  fireCooldown: number;
  fireAnim: number;
  muzzleFlash: number;
  hurtFlash: number;
  pickupFlash: number;
  hitMarkerTimer: number;
  grinTimer: number;
  nukageTick: number;
  message: string;
  messageTimer: number;
  showAutomap: boolean;
  enemies: DoomEnemyState[];
  pickups: DoomPickupState[];
  projectiles: DoomProjectileState[];
  nextEntityId: number;
  runStartMs: number;
  sessionToken: string | null;
}

const ENEMY_STATS: Record<
  EnemyKind,
  { hp: number; speed: number; points: number; range: number; cooldown: number; dmg: number }
> = {
  zombieman: { hp: 35, speed: 1.15, points: 100, range: 8.5, cooldown: 1.55, dmg: 7 },
  imp: { hp: 65, speed: 1.45, points: 200, range: 9.5, cooldown: 1.85, dmg: 11 },
  pinky: { hp: 110, speed: 2.25, points: 250, range: 1.25, cooldown: 0.95, dmg: 14 },
  cacodemon: { hp: 145, speed: 1.3, points: 400, range: 10.5, cooldown: 2.0, dmg: 15 },
  barrel: { hp: 20, speed: 0, points: 50, range: 0, cooldown: 99, dmg: 0 },
};

function cloneGrid(grid: number[][]): number[][] {
  return grid.map((row) => [...row]);
}

function buildLevelEntities(
  level: DoomLevelDef,
  loopCount: number,
  startId: number
): {
  enemies: DoomEnemyState[];
  pickups: DoomPickupState[];
  doors: Map<string, DoorState>;
  nextId: number;
  totalEnemies: number;
} {
  let id = startId;
  const hpMult = 1 + loopCount * 0.25;
  const doors = new Map<string, DoorState>();
  for (let y = 0; y < level.grid.length; y += 1) {
    for (let x = 0; x < level.grid[y].length; x += 1) {
      const tile = level.grid[y][x];
      if (tile === 5 || tile === 7) {
        doors.set(`${x},${y}`, {
          openAmount: 0,
          state: 'closed',
          holdTimer: 0,
        });
      }
    }
  }

  const enemies: DoomEnemyState[] = level.enemies.map((sp) => {
    const base = ENEMY_STATS[sp.kind];
    const maxHp = sp.kind === 'barrel' ? base.hp : Math.round(base.hp * hpMult);
    const pos =
      sp.kind === 'barrel'
        ? { x: sp.x, y: sp.y }
        : resolveEnemyWallOverlap(level.grid, doors, sp.x, sp.y);
    return {
      id: id++,
      kind: sp.kind,
      x: pos.x,
      y: pos.y,
      hp: maxHp,
      maxHp,
      alive: true,
      hurtTimer: 0,
      attackTimer: 0,
      cooldown: 0.5 + Math.random() * 0.8,
      deathTimer: 0,
      alert: false,
      animSeed: Math.random() * 10,
    };
  });

  const pickups: DoomPickupState[] = level.pickups.map((p) => ({
    id: id++,
    kind: p.kind,
    x: p.x,
    y: p.y,
    collected: false,
  }));

  const totalEnemies = enemies.filter((e) => e.kind !== 'barrel').length;
  return { enemies, pickups, doors, nextId: id, totalEnemies };
}

function createInitialWorld(): DoomWorld {
  const level = DOOM_LEVELS[0];
  const { enemies, pickups, doors, nextId, totalEnemies } = buildLevelEntities(level, 0, 1);
  return {
    phase: 'TITLE_MENU',
    levelIndex: 0,
    loopCount: 0,
    level,
    grid: cloneGrid(level.grid),
    doors,
    playerX: level.playerStart.x,
    playerY: level.playerStart.y,
    playerAngle: level.playerStart.angle,
    health: 100,
    armor: 0,
    bullets: 50,
    shells: 8,
    activeWeapon: 2,
    ownedWeapons: { 1: true, 2: true, 3: false, 4: false },
    hasRedKey: false,
    score: 0,
    totalKills: 0,
    levelKills: 0,
    levelTotalEnemies: totalEnemies,
    bobPhase: 0,
    isMoving: false,
    fireCooldown: 0,
    fireAnim: 0,
    muzzleFlash: 0,
    hurtFlash: 0,
    pickupFlash: 0,
    hitMarkerTimer: 0,
    grinTimer: 0,
    nukageTick: 0,
    message: 'E1M1: АНГАР — НАЙДИТЕ КРАСНУЮ КЛЮЧ-КАРТУ И ВЫХОД!',
    messageTimer: 4.5,
    showAutomap: true,
    enemies,
    pickups,
    projectiles: [],
    nextEntityId: nextId,
    runStartMs: 0,
    sessionToken: null,
  };
}

function getActiveAmmo(w: DoomWorld): number {
  if (w.activeWeapon === 1) return 999;
  if (w.activeWeapon === 3) return w.shells;
  return w.bullets;
}

// E1M1 "At Doom's Gate"-inspired classic E-minor riff sequence (MIDI note numbers)
const E1M1_RIFF_NOTES = [
  40, 40, 52, 40, 40, 50, 40, 40, 48, 40, 40, 46, 40, 40, 47, 48,
  40, 40, 52, 40, 40, 50, 40, 40, 48, 40, 40, 46, 46, 46, 46, 0,
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function Doom1993Game({
  config,
  progress,
  onStartSession,
  onCancelSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasRef = useRef<DoomTextureAtlas | null>(null);
  const spriteBankRef = useRef<DoomSpriteBank | null>(null);
  const worldRef = useRef<DoomWorld>(createInitialWorld());
  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number>(0);
  const keysRef = useRef<Set<string>>(new Set());
  const touchCtrlRef = useRef<{
    forward: boolean;
    back: boolean;
    left: boolean;
    right: boolean;
    fire: boolean;
  }>({ forward: false, back: false, left: false, right: false, fire: false });
  const dragLookRef = useRef<{ active: boolean; lastX: number; moved: boolean }>({
    active: false,
    lastX: 0,
    moved: false,
  });
  const mouseFireRef = useRef<boolean>(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef<boolean>(false);
  const musicOnRef = useRef<boolean>(true);
  const musicStepRef = useRef<number>(0);
  const musicIntervalRef = useRef<number | null>(null);
  const startingRef = useRef<boolean>(false);
  const submittingRef = useRef<boolean>(false);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [hudScore, setHudScore] = useState(0);
  useEffect(() => {
    if (phase === 'PLAYING' && hudScore > 0) {
      onReportProgress?.(hudScore);
    }
  }, [phase, hudScore, onReportProgress]);
  const [hudKills, setHudKills] = useState(0);
  const [hudLevel, setHudLevel] = useState('E1M1');
  const [hudWeapon, setHudWeapon] = useState<WeaponId>(2);
  const [hudOwned, setHudOwned] = useState<Record<WeaponId, boolean>>({
    1: true,
    2: true,
    3: false,
    4: false,
  });
  const [showMap, setShowMap] = useState(true);
  const [muted, setMuted] = useState(false);
  const [musicOn, setMusicOn] = useState(true);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<MiniGameRunResultDTO | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [localBest, setLocalBest] = useState(progress.best_score);

  useEffect(() => {
    setLocalBest((prev) => Math.max(prev, progress.best_score));
  }, [progress.best_score]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    musicOnRef.current = musicOn;
  }, [musicOn]);

  const ensureAudioCtx = useCallback((): AudioContext | null => {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtor();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const playSound = useCallback(
    (
      kind:
        | 'pistol'
        | 'shotgun'
        | 'chaingun'
        | 'chainsaw'
        | 'enemy_hit'
        | 'enemy_die'
        | 'explosion'
        | 'pickup'
        | 'keycard'
        | 'door'
        | 'locked'
        | 'hurt'
        | 'fireball'
        | 'level_clear'
    ) => {
      if (mutedRef.current) return;
      const ctx = ensureAudioCtx();
      if (!ctx) return;

      try {
        const now = ctx.currentTime;

        const playNoise = (duration: number, filterFreq: number, volume: number) => {
          const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
          const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < sampleCount; i += 1) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
          }
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(filterFreq, now);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(volume, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
          src.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          src.start(now);
        };

        if (kind === 'pistol') {
          playNoise(0.11, 2400, 0.14);
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(220, now);
          osc.frequency.exponentialRampToValueAtTime(70, now + 0.08);
          g.gain.setValueAtTime(0.08, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.095);
        } else if (kind === 'shotgun') {
          playNoise(0.28, 1600, 0.22);
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(140, now);
          osc.frequency.exponentialRampToValueAtTime(36, now + 0.2);
          g.gain.setValueAtTime(0.15, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.23);
        } else if (kind === 'chaingun') {
          playNoise(0.08, 2800, 0.13);
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(260, now);
          osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
          g.gain.setValueAtTime(0.08, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.075);
        } else if (kind === 'chainsaw') {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(92, now);
          osc.frequency.linearRampToValueAtTime(130, now + 0.09);
          g.gain.setValueAtTime(0.09, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.115);
        } else if (kind === 'explosion') {
          playNoise(0.45, 750, 0.25);
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(100, now);
          osc.frequency.exponentialRampToValueAtTime(28, now + 0.38);
          g.gain.setValueAtTime(0.18, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.42);
        } else if (kind === 'enemy_hit') {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(185, now);
          osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
          g.gain.setValueAtTime(0.07, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.095);
        } else if (kind === 'enemy_die') {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(220, now);
          osc.frequency.exponentialRampToValueAtTime(48, now + 0.28);
          g.gain.setValueAtTime(0.11, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.31);
        } else if (kind === 'pickup') {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.setValueAtTime(780, now + 0.06);
          g.gain.setValueAtTime(0.08, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.15);
        } else if (kind === 'keycard' || kind === 'level_clear') {
          const notes = kind === 'level_clear' ? [440, 554, 659, 880] : [587, 740, 880];
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          notes.forEach((n, i) => osc.frequency.setValueAtTime(n, now + i * 0.08));
          g.gain.setValueAtTime(0.08, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + notes.length * 0.09 + 0.08);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + notes.length * 0.09 + 0.1);
        } else if (kind === 'door') {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(110, now);
          osc.frequency.linearRampToValueAtTime(165, now + 0.22);
          g.gain.setValueAtTime(0.08, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.26);
        } else if (kind === 'locked') {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(140, now);
          osc.frequency.setValueAtTime(105, now + 0.07);
          g.gain.setValueAtTime(0.08, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.16);
        } else if (kind === 'hurt') {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(165, now);
          osc.frequency.exponentialRampToValueAtTime(65, now + 0.16);
          g.gain.setValueAtTime(0.12, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.19);
        } else if (kind === 'fireball') {
          playNoise(0.14, 1900, 0.08);
        }
      } catch {
        // Ignore audio errors
      }
    },
    [ensureAudioCtx]
  );

  // Classic E1M1-inspired driving metal bass loop while playing
  useEffect(() => {
    if (phase !== 'PLAYING') {
      if (musicIntervalRef.current !== null) {
        window.clearInterval(musicIntervalRef.current);
        musicIntervalRef.current = null;
      }
      return;
    }

    musicStepRef.current = 0;
    musicIntervalRef.current = window.setInterval(() => {
      if (mutedRef.current || !musicOnRef.current) return;
      if (worldRef.current.phase !== 'PLAYING') return;
      const ctx = audioCtxRef.current;
      if (!ctx || ctx.state !== 'running') return;

      const note = E1M1_RIFF_NOTES[musicStepRef.current % E1M1_RIFF_NOTES.length];
      musicStepRef.current += 1;
      if (note <= 0) return;

      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(note), now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(980, now);
        gain.gain.setValueAtTime(0.032, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.135);
      } catch {
        // ignore
      }
    }, 145);

    return () => {
      if (musicIntervalRef.current !== null) {
        window.clearInterval(musicIntervalRef.current);
        musicIntervalRef.current = null;
      }
    };
  }, [phase]);

  // Track pointer lock changes cleanly and release audio/pointer-lock on unmount
  useEffect(() => {
    const onLockChange = () => {
      setPointerLocked(document.pointerLockElement === canvasRef.current);
    };
    document.addEventListener('pointerlockchange', onLockChange);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      if (document.pointerLockElement === canvasRef.current) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      if (ctx) {
        void ctx.close().catch(() => {});
      }
    };
  }, []);

  const finalizeRun = useCallback(
    async (isManualEarly = false) => {
      const w = worldRef.current;
      if (w.phase !== 'PLAYING' || submittingRef.current) return;
      w.phase = 'GAME_OVER';
      setPhase('GAME_OVER');
      touchCtrlRef.current = { forward: false, back: false, left: false, right: false, fire: false };
      keysRef.current.clear();
      mouseFireRef.current = false;
      dragLookRef.current.active = false;

      if (document.pointerLockElement === canvasRef.current) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }

      const finalScore = Math.max(0, Math.floor(w.score));
      const rawDurationMs = Math.max(0, Math.round(performance.now() - w.runStartMs));
      const durationMs = Math.max(500, rawDurationMs);
      const token = w.sessionToken;
      w.sessionToken = null;

      setHudScore(finalScore);
      setHudKills(w.totalKills);
      setLocalBest((prev) => Math.max(prev, finalScore));

      if (!token) return;

      if (isManualEarly && rawDurationMs < 2000) {
        setLastResult(null);
        setRunError(null);
        onCancelSession?.();
        return;
      }

      submittingRef.current = true;
      setIsSubmitting(true);
      setRunError(null);
      try {
        const result = await onSubmitRun({
          session_token: token,
          score: finalScore,
          duration_ms: durationMs,
        });
        setLastResult(result);
        setLocalBest((prev) => Math.max(prev, result.best_score));
      } catch (err) {
        setRunError(err instanceof Error ? err.message : 'Не удалось сохранить результат.');
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [onCancelSession, onSubmitRun]
  );

  const handleFinishEarly = useCallback(() => {
    if (worldRef.current.phase !== 'PLAYING') return;
    void finalizeRun(true);
  }, [finalizeRun]);

  const selectWeapon = useCallback((weaponId: WeaponId) => {
    const w = worldRef.current;
    if (w.phase !== 'PLAYING') return;
    if (!w.ownedWeapons[weaponId]) return;
    w.activeWeapon = weaponId;
    setHudWeapon(weaponId);
  }, []);

  const toggleAutomap = useCallback(() => {
    const w = worldRef.current;
    w.showAutomap = !w.showAutomap;
    setShowMap(w.showAutomap);
  }, []);

  const setBannerMessage = useCallback((w: DoomWorld, text: string, duration = 2.6) => {
    w.message = text;
    w.messageTimer = duration;
  }, []);

  const advanceToNextLevel = useCallback(
    (w: DoomWorld) => {
      w.score += 600;
      const nextIdx = (w.levelIndex + 1) % DOOM_LEVELS.length;
      const nextLoop = nextIdx === 0 ? w.loopCount + 1 : w.loopCount;
      const nextLevel = DOOM_LEVELS[nextIdx];
      const built = buildLevelEntities(nextLevel, nextLoop, w.nextEntityId);

      w.levelIndex = nextIdx;
      w.loopCount = nextLoop;
      w.level = nextLevel;
      w.grid = cloneGrid(nextLevel.grid);
      w.doors = built.doors;
      w.enemies = built.enemies;
      w.pickups = built.pickups;
      w.projectiles = [];
      w.nextEntityId = built.nextId;
      w.levelKills = 0;
      w.levelTotalEnemies = built.totalEnemies;
      w.playerX = nextLevel.playerStart.x;
      w.playerY = nextLevel.playerStart.y;
      w.playerAngle = nextLevel.playerStart.angle;
      w.hasRedKey = false;
      w.health = Math.min(100, w.health + 25);
      w.pickupFlash = 0.45;
      w.grinTimer = 1.1;

      const loopTag = nextLoop > 0 ? ` (КРУГ ${nextLoop + 1})` : '';
      setBannerMessage(
        w,
        `УРОВЕНЬ ПРОЙДЕН (+600)! ${nextLevel.code}: ${nextLevel.name.toUpperCase()}${loopTag}`,
        4.2
      );
      setHudLevel(nextLevel.code);
      playSound('level_clear');
    },
    [playSound, setBannerMessage]
  );

  const interactAhead = useCallback(
    (w: DoomWorld) => {
      const checkDists = [0.75, 1.15, 1.55];
      for (const dist of checkDists) {
        const tx = Math.floor(w.playerX + Math.cos(w.playerAngle) * dist);
        const ty = Math.floor(w.playerY + Math.sin(w.playerAngle) * dist);
        if (ty < 0 || ty >= w.grid.length || tx < 0 || tx >= w.grid[0].length) continue;
        const tile = w.grid[ty][tx];

        if (tile === 6) {
          advanceToNextLevel(w);
          return true;
        }
        if (tile === 5 || tile === 7) {
          if (tile === 7 && !w.hasRedKey) {
            setBannerMessage(w, 'НУЖНА КРАСНАЯ КЛЮЧ-КАРТА!', 2.2);
            playSound('locked');
            return true;
          }
          const door = w.doors.get(`${tx},${ty}`);
          if (door && (door.state === 'closed' || door.state === 'closing')) {
            door.state = 'opening';
            playSound('door');
            return true;
          }
        }
      }
      return false;
    },
    [advanceToNextLevel, playSound, setBannerMessage]
  );

  const startGame = useCallback(async () => {
    if (!config.enabled || startingRef.current || submittingRef.current) return;
    ensureAudioCtx();
    startingRef.current = true;
    setIsStarting(true);
    setRunError(null);
    setLastResult(null);
    setHudScore(0);
    touchCtrlRef.current = { forward: false, back: false, left: false, right: false, fire: false };
    keysRef.current.clear();
    mouseFireRef.current = false;
    dragLookRef.current.active = false;
    try {
      const token = await onStartSession();
      const fresh = createInitialWorld();
      fresh.phase = 'PLAYING';
      fresh.sessionToken = token;
      fresh.runStartMs = performance.now();
      worldRef.current = fresh;
      lastFrameMsRef.current = performance.now();
      setHudScore(0);
      setHudKills(0);
      setHudLevel(fresh.level.code);
      setHudWeapon(2);
      setHudOwned({ ...fresh.ownedWeapons });
      setShowMap(true);
      setPhase('PLAYING');
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Не удалось запустить игру.');
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  }, [config.enabled, ensureAudioCtx, onStartSession]);

  // Keyboard & mouse-look handlers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const w = worldRef.current;
      if (w.phase !== 'PLAYING') {
        if ((e.code === 'Space' || e.code === 'Enter') && w.phase === 'TITLE_MENU') {
          e.preventDefault();
          void startGame();
        }
        return;
      }

      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space' ||
        e.code === 'Tab'
      ) {
        e.preventDefault();
      }

      keysRef.current.add(e.code);

      if (e.code === 'Digit1') selectWeapon(1);
      else if (e.code === 'Digit2') selectWeapon(2);
      else if (e.code === 'Digit3') selectWeapon(3);
      else if (e.code === 'Digit4') selectWeapon(4);
      else if (e.code === 'Tab' || e.code === 'KeyM') toggleAutomap();
      else if (e.code === 'KeyF' || e.code === 'Enter') {
        interactAhead(w);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onMouseMove = (e: MouseEvent) => {
      const w = worldRef.current;
      if (w.phase !== 'PLAYING') return;
      if (document.pointerLockElement === canvasRef.current) {
        w.playerAngle += e.movementX * 0.0032;
      }
    };

    const onMouseUp = () => {
      mouseFireRef.current = false;
      dragLookRef.current.active = false;
    };

    const clearAllInputs = () => {
      keysRef.current.clear();
      mouseFireRef.current = false;
      dragLookRef.current.active = false;
      touchCtrlRef.current = { forward: false, back: false, left: false, right: false, fire: false };
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearAllInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', clearAllInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', clearAllInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [interactAhead, selectWeapon, startGame, toggleAutomap]);

  // Main DOOM raycasting + game simulation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    if (!atlasRef.current) {
      atlasRef.current = buildDoomTextureAtlas();
    }
    if (!spriteBankRef.current) {
      spriteBankRef.current = buildDoomSpriteBank();
    }

    const zBuffer = new Float32Array(NUM_RAYS);
    let hudSyncAccum = 0;

    const isCellBlockedForWalk = (w: DoomWorld, gx: number, gy: number): boolean => {
      if (gy < 0 || gy >= w.grid.length || gx < 0 || gx >= w.grid[0].length) return true;
      const tile = w.grid[gy][gx];
      if (tile === 0 || tile === 9) return false;
      if (tile === 5 || tile === 7) {
        const d = w.doors.get(`${gx},${gy}`);
        return !d || d.openAmount < 0.82;
      }
      return true;
    };

    const canOccupy = (w: DoomWorld, nx: number, ny: number, radius = PLAYER_RADIUS): boolean => {
      const corners = [
        [nx - radius, ny - radius],
        [nx + radius, ny - radius],
        [nx - radius, ny + radius],
        [nx + radius, ny + radius],
      ];
      for (const [cx, cy] of corners) {
        if (isCellBlockedForWalk(w, Math.floor(cx), Math.floor(cy))) return false;
      }
      // Solid barrels block movement
      for (const e of w.enemies) {
        if (!e.alive || e.kind !== 'barrel') continue;
        if (Math.hypot(nx - e.x, ny - e.y) < radius + 0.25) return false;
      }
      return true;
    };

    const hasLineOfSight = (
      w: DoomWorld,
      x0: number,
      y0: number,
      x1: number,
      y1: number
    ): boolean => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      const steps = Math.ceil(dist * 6);
      for (let i = 1; i < steps; i += 1) {
        const t = i / steps;
        const gx = Math.floor(x0 + dx * t);
        const gy = Math.floor(y0 + dy * t);
        if (isCellBlockedForWalk(w, gx, gy)) return false;
      }
      return true;
    };

    const damagePlayer = (w: DoomWorld, rawDamage: number) => {
      if (w.phase !== 'PLAYING' || rawDamage <= 0) return;
      const absorbed = Math.min(w.armor, Math.round(rawDamage * 0.45));
      w.armor = Math.max(0, w.armor - absorbed);
      const hpLoss = Math.max(1, rawDamage - absorbed);
      w.health = Math.max(0, w.health - hpLoss);
      w.hurtFlash = Math.min(0.85, w.hurtFlash + 0.42);
      playSound('hurt');
      if (w.health <= 0) {
        void finalizeRun();
      }
    };

    const damageEnemy = (w: DoomWorld, target: DoomEnemyState, dmg: number) => {
      if (!target.alive) return;
      target.hp -= dmg;
      target.hurtTimer = 0.14;
      target.alert = true;
      w.hitMarkerTimer = 0.12;

      if (target.hp <= 0) {
        target.alive = false;
        target.deathTimer = 0.45;
        const stats = ENEMY_STATS[target.kind];
        w.score += stats.points;

        if (target.kind === 'barrel') {
          playSound('explosion');
          // AoE blast damages nearby demons & player only if unobstructed by walls
          for (const other of w.enemies) {
            if (other.id === target.id || !other.alive) continue;
            const d = Math.hypot(other.x - target.x, other.y - target.y);
            if (d < 2.65 && hasLineOfSight(w, target.x, target.y, other.x, other.y)) {
              damageEnemy(w, other, Math.round((1 - d / 2.65) * 95));
            }
          }
          const pd = Math.hypot(w.playerX - target.x, w.playerY - target.y);
          if (pd < 2.3 && hasLineOfSight(w, target.x, target.y, w.playerX, w.playerY)) {
            damagePlayer(w, Math.round((1 - pd / 2.3) * 32));
          }
        } else {
          w.totalKills += 1;
          w.levelKills += 1;
          playSound('enemy_die');
          // Zombiemen drop small ammo clip on death!
          if (target.kind === 'zombieman') {
            w.pickups.push({
              id: w.nextEntityId++,
              kind: 'bullets',
              x: target.x,
              y: target.y,
              collected: false,
            });
          }
        }
      } else if (target.kind !== 'barrel') {
        playSound('enemy_hit');
      }
    };

    const fireWeapon = (w: DoomWorld) => {
      if (w.fireCooldown > 0) return;

      // Check ammo; auto-fallback cleanly if empty
      if (w.activeWeapon === 3 && w.shells <= 0) {
        w.activeWeapon = w.bullets > 0 ? 2 : 1;
        setHudWeapon(w.activeWeapon);
        setBannerMessage(w, 'НЕТ КАРТЕЧИ! ПЕРЕКЛЮЧЕНО ОРУЖИЕ.', 2.0);
      } else if ((w.activeWeapon === 2 || w.activeWeapon === 4) && w.bullets <= 0) {
        w.activeWeapon = w.ownedWeapons[3] && w.shells > 0 ? 3 : 1;
        setHudWeapon(w.activeWeapon);
        setBannerMessage(w, 'НЕТ ПАТРОНОВ! БЕНЗОПИЛА ГОТОВА!', 2.0);
      }

      const wep = w.activeWeapon;
      if (wep === 1) {
        w.fireCooldown = 0.11;
        w.fireAnim = 0.55;
        playSound('chainsaw');
      } else if (wep === 2) {
        w.bullets = Math.max(0, w.bullets - 1);
        w.fireCooldown = 0.27;
        w.fireAnim = 0.7;
        w.muzzleFlash = 0.09;
        playSound('pistol');
      } else if (wep === 3) {
        w.shells = Math.max(0, w.shells - 1);
        w.fireCooldown = 0.68;
        w.fireAnim = 1.0;
        w.muzzleFlash = 0.12;
        playSound('shotgun');
      } else {
        w.bullets = Math.max(0, w.bullets - 1);
        w.fireCooldown = 0.1;
        w.fireAnim = 0.55;
        w.muzzleFlash = 0.08;
        playSound('chaingun');
      }

      // Wake up nearby enemies when gun fires
      if (wep !== 1) {
        for (const e of w.enemies) {
          if (!e.alive || e.kind === 'barrel') continue;
          if (Math.hypot(e.x - w.playerX, e.y - w.playerY) < 9.5) {
            e.alert = true;
          }
        }
      }

      // Hitscan ray(s)
      const pellets = wep === 3 ? 7 : 1;
      const spread = wep === 3 ? 0.16 : wep === 4 ? 0.055 : 0.02;
      const maxRange = wep === 1 ? 1.65 : 15;
      const dmgPerPellet = wep === 1 ? 22 : wep === 2 ? 19 : wep === 3 ? 12 : 16;

      for (let p = 0; p < pellets; p += 1) {
        const rayAngle = w.playerAngle + (Math.random() - 0.5) * spread;
        const rdx = Math.cos(rayAngle);
        const rdy = Math.sin(rayAngle);

        // Find wall distance along this shot ray
        let wallDist = maxRange;
        for (let d = 0.2; d < maxRange; d += 0.12) {
          const gx = Math.floor(w.playerX + rdx * d);
          const gy = Math.floor(w.playerY + rdy * d);
          if (isCellBlockedForWalk(w, gx, gy)) {
            wallDist = d;
            break;
          }
        }

        // Find closest living enemy intersected by the shot ray before wallDist
        let bestEnemy: DoomEnemyState | null = null;
        let bestDist = wallDist;
        for (const e of w.enemies) {
          if (!e.alive) continue;
          const ex = e.x - w.playerX;
          const ey = e.y - w.playerY;
          const proj = ex * rdx + ey * rdy;
          if (proj <= 0.1 || proj >= bestDist) continue;
          const perp = Math.abs(ex * -rdy + ey * rdx);
          const hitRadius = e.kind === 'pinky' || e.kind === 'cacodemon' ? 0.44 : 0.36;
          if (perp <= hitRadius) {
            bestDist = proj;
            bestEnemy = e;
          }
        }

        if (bestEnemy) {
          damageEnemy(w, bestEnemy, dmgPerPellet);
        }
      }
    };

    const update = (dt: number) => {
      const w = worldRef.current;

      if (w.phase !== 'PLAYING') {
        if (w.phase === 'TITLE_MENU') {
          // Gentle dramatic camera pan in E1M1 Hangar on title screen
          w.playerAngle = 0.25 + Math.sin(performance.now() * 0.00045) * 0.48;
        }
        return;
      }

      // Timers
      if (w.fireCooldown > 0) w.fireCooldown = Math.max(0, w.fireCooldown - dt);
      if (w.fireAnim > 0) w.fireAnim = Math.max(0, w.fireAnim - dt * 2.1);
      if (w.muzzleFlash > 0) w.muzzleFlash = Math.max(0, w.muzzleFlash - dt);
      if (w.hurtFlash > 0) w.hurtFlash = Math.max(0, w.hurtFlash - dt * 1.8);
      if (w.pickupFlash > 0) w.pickupFlash = Math.max(0, w.pickupFlash - dt * 2.4);
      if (w.hitMarkerTimer > 0) w.hitMarkerTimer = Math.max(0, w.hitMarkerTimer - dt);
      if (w.grinTimer > 0) w.grinTimer = Math.max(0, w.grinTimer - dt);
      if (w.messageTimer > 0) w.messageTimer = Math.max(0, w.messageTimer - dt);

      const keys = keysRef.current;
      const touch = touchCtrlRef.current;

      // Turning
      let turnDir = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyQ') || touch.left) turnDir -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyE') || touch.right) turnDir += 1;
      w.playerAngle += turnDir * TURN_SPEED * dt;

      // Movement (Forward/Back + Strafe)
      let fwd = 0;
      let strafe = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp') || touch.forward) fwd += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown') || touch.back) fwd -= 1;
      if (keys.has('KeyA')) strafe -= 1;
      if (keys.has('KeyD')) strafe += 1;

      const cosA = Math.cos(w.playerAngle);
      const sinA = Math.sin(w.playerAngle);
      let vx = cosA * fwd - sinA * strafe;
      let vy = sinA * fwd + cosA * strafe;
      const mag = Math.hypot(vx, vy);
      if (mag > 0.01) {
        vx = (vx / mag) * MOVE_SPEED * dt;
        vy = (vy / mag) * MOVE_SPEED * dt;

        // Auto-open unlocked doors or trigger EXIT when walking right up to them!
        const probeX = Math.floor(w.playerX + (vx / dt) * 0.22);
        const probeY = Math.floor(w.playerY + (vy / dt) * 0.22);
        if (
          probeY >= 0 &&
          probeY < w.grid.length &&
          probeX >= 0 &&
          probeX < w.grid[0].length
        ) {
          const probeTile = w.grid[probeY][probeX];
          if (probeTile === 5) {
            const door = w.doors.get(`${probeX},${probeY}`);
            if (door && door.state === 'closed') {
              door.state = 'opening';
              playSound('door');
            }
          } else if (probeTile === 7) {
            const door = w.doors.get(`${probeX},${probeY}`);
            if (w.hasRedKey && door && door.state === 'closed') {
              door.state = 'opening';
              playSound('door');
              setBannerMessage(w, 'КРАСНАЯ ДВЕРЬ ОТКРЫТА!', 2.2);
            } else if (!w.hasRedKey && w.messageTimer <= 0.1) {
              setBannerMessage(w, 'НУЖНА КРАСНАЯ КЛЮЧ-КАРТА!', 2.0);
              playSound('locked');
            }
          } else if (probeTile === 6) {
            advanceToNextLevel(w);
            return;
          }
        }

        if (canOccupy(w, w.playerX + vx, w.playerY)) w.playerX += vx;
        if (canOccupy(w, w.playerX, w.playerY + vy)) w.playerY += vy;
        w.bobPhase += dt * 10.5;
        w.isMoving = true;
      } else {
        w.isMoving = false;
      }

      // Toxic green nukage floor tick damage
      const curTile = w.grid[Math.floor(w.playerY)]?.[Math.floor(w.playerX)] ?? 0;
      if (curTile === 9) {
        w.nukageTick += dt;
        if (w.nukageTick >= 0.75) {
          w.nukageTick = 0;
          damagePlayer(w, 4);
          if (w.phase !== 'PLAYING') return;
        }
      } else {
        w.nukageTick = 0;
      }

      // Firing
      if (keys.has('Space') || keys.has('ControlLeft') || keys.has('ControlRight') || mouseFireRef.current || touch.fire) {
        fireWeapon(w);
      }

      // Update sliding doors
      for (const [key, door] of w.doors.entries()) {
        const [dxStr, dyStr] = key.split(',');
        const dcx = Number(dxStr) + 0.5;
        const dcy = Number(dyStr) + 0.5;
        const isDoorwayOccupied = () => {
          if (Math.hypot(w.playerX - dcx, w.playerY - dcy) <= 0.95) return true;
          for (const e of w.enemies) {
            if (!e.alive || e.kind === 'barrel') continue;
            if (Math.hypot(e.x - dcx, e.y - dcy) <= 0.9) return true;
          }
          return false;
        };

        if (door.state === 'opening') {
          door.openAmount = Math.min(1, door.openAmount + dt * 1.45);
          if (door.openAmount >= 1) {
            door.state = 'open';
            door.holdTimer = 4.5;
          }
        } else if (door.state === 'open') {
          door.holdTimer -= dt;
          if (door.holdTimer <= 0) {
            // Don't crush player or enemies standing in doorway
            if (!isDoorwayOccupied()) {
              door.state = 'closing';
            } else {
              door.holdTimer = 0.6;
            }
          }
        } else if (door.state === 'closing') {
          if (isDoorwayOccupied()) {
            // Classic DOOM behavior: reverse door if someone enters while closing
            door.state = 'opening';
          } else {
            door.openAmount = Math.max(0, door.openAmount - dt * 1.1);
            if (door.openAmount <= 0) {
              door.state = 'closed';
            }
          }
        }
      }

      // Collect pickups
      for (const pu of w.pickups) {
        if (pu.collected) continue;
        if (Math.hypot(w.playerX - pu.x, w.playerY - pu.y) < 0.62) {
          if ((pu.kind === 'medikit' || pu.kind === 'stimpack') && w.health >= 100) continue;
          if (pu.kind === 'armor' && w.armor >= 100) continue;
          if (pu.kind === 'bullets' && w.bullets >= 200) continue;
          if (pu.kind === 'shells' && w.shells >= 50) continue;

          pu.collected = true;
          w.pickupFlash = 0.35;
          w.score += pu.kind === 'redkey' ? 150 : 25;

          const labels: Record<PickupKind, string> = {
            medikit: 'АПТЕЧКА (+25 HP)',
            stimpack: 'СТИМПАК (+10 HP)',
            armor: 'ЗЕЛЁНАЯ БРОНЯ (+50%)',
            bullets: 'ПАТРОНЫ (+20)',
            shells: 'КАРТЕЧЬ (+8)',
            shotgun: 'ПОДОБРАН ДРОБОВИК!',
            chaingun: 'ПОДОБРАН ПУЛЕМЁТ!',
            redkey: 'КРАСНАЯ КЛЮЧ-КАРТА ПОЛУЧЕНА!',
          };

          if (pu.kind === 'medikit') w.health = Math.min(100, w.health + 25);
          else if (pu.kind === 'stimpack') w.health = Math.min(100, w.health + 10);
          else if (pu.kind === 'armor') w.armor = Math.min(100, w.armor + 50);
          else if (pu.kind === 'bullets') w.bullets = Math.min(200, w.bullets + 20);
          else if (pu.kind === 'shells') w.shells = Math.min(50, w.shells + 8);
          else if (pu.kind === 'shotgun') {
            w.ownedWeapons[3] = true;
            w.shells = Math.min(50, w.shells + 8);
            w.activeWeapon = 3;
            w.grinTimer = 1.2;
            setHudWeapon(3);
            setHudOwned({ ...w.ownedWeapons });
          } else if (pu.kind === 'chaingun') {
            w.ownedWeapons[4] = true;
            w.bullets = Math.min(200, w.bullets + 30);
            w.activeWeapon = 4;
            w.grinTimer = 1.2;
            setHudWeapon(4);
            setHudOwned({ ...w.ownedWeapons });
          } else if (pu.kind === 'redkey') {
            w.hasRedKey = true;
            w.grinTimer = 1.1;
          }

          setBannerMessage(w, labels[pu.kind], 2.5);
          playSound(pu.kind === 'redkey' ? 'keycard' : 'pickup');
        }
      }

      // Enemy AI & movement
      for (const e of w.enemies) {
        if (e.hurtTimer > 0) e.hurtTimer = Math.max(0, e.hurtTimer - dt);
        if (e.attackTimer > 0) e.attackTimer = Math.max(0, e.attackTimer - dt);
        if (!e.alive) {
          if (e.deathTimer > 0) e.deathTimer = Math.max(0, e.deathTimer - dt);
          continue;
        }
        if (e.kind === 'barrel') continue;

        const dx = w.playerX - e.x;
        const dy = w.playerY - e.y;
        const dist = Math.hypot(dx, dy);
        const canSee = dist < 11.5 && hasLineOfSight(w, e.x, e.y, w.playerX, w.playerY);
        if (canSee) e.alert = true;
        if (!e.alert) continue;

        const stats = ENEMY_STATS[e.kind];
        e.cooldown -= dt;

        // Chase player around walls/pillars/doorways with proper wall-radius clearance
        const desiredDist = e.kind === 'pinky' ? 0.72 : 2.3;
        stepEnemyMovement({
          grid: w.grid,
          doors: w.doors,
          enemies: w.enemies,
          enemy: e,
          playerX: w.playerX,
          playerY: w.playerY,
          speed: stats.speed,
          dt,
          desiredDist,
          canSeePlayer: canSee,
        });

        // Attack
        if (e.cooldown <= 0 && canSee && dist <= stats.range) {
          e.cooldown = stats.cooldown * (0.85 + Math.random() * 0.3);
          e.attackTimer = 0.24;

          if (e.kind === 'pinky') {
            if (dist <= 1.35) {
              damagePlayer(w, stats.dmg);
              if (w.phase !== 'PLAYING') return;
            }
          } else if (e.kind === 'zombieman') {
            playSound('pistol');
            // Slight hitscan scatter so strafing avoids hits
            const hitChance = Math.max(0.28, 0.78 - dist * 0.06);
            if (Math.random() < hitChance) {
              damagePlayer(w, stats.dmg);
              if (w.phase !== 'PLAYING') return;
            }
          } else {
            // Imp / Cacodemon shoots dodgeable glowing fireball!
            playSound('fireball');
            const speed = e.kind === 'cacodemon' ? 5.6 : 4.8;
            w.projectiles.push({
              id: w.nextEntityId++,
              x: e.x,
              y: e.y,
              vx: (dx / dist) * speed,
              vy: (dy / dist) * speed,
              fromEnemy: e.kind,
              damage: stats.dmg,
              life: 3.5,
            });
          }
        }
      }

      // Update enemy projectiles
      for (const proj of w.projectiles) {
        proj.life -= dt;
        proj.x += proj.vx * dt;
        proj.y += proj.vy * dt;
        if (isCellBlockedForWalk(w, Math.floor(proj.x), Math.floor(proj.y))) {
          proj.life = 0;
          continue;
        }
        if (Math.hypot(proj.x - w.playerX, proj.y - w.playerY) < 0.42) {
          proj.life = 0;
          damagePlayer(w, proj.damage);
          if (w.phase !== 'PLAYING') return;
        }
      }
      w.projectiles = w.projectiles.filter((p) => p.life > 0);

      // Sync React HUD periodically
      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.1) {
        hudSyncAccum = 0;
        setHudScore(Math.floor(w.score));
        setHudKills(w.totalKills);
      }
    };

    const render = () => {
      const w = worldRef.current;
      const atlas = atlasRef.current!;
      const spriteBank = spriteBankRef.current!;
      const timeSec = performance.now() / 1000;
      const colW = CANVAS_W / NUM_RAYS;

      // 1) Sky & gritty Phobos mountains ceiling + industrial floor
      const skyGrad = ctx.createLinearGradient(0, 0, 0, VIEW_H / 2);
      skyGrad.addColorStop(0, w.level.skyTop);
      skyGrad.addColorStop(0.6, w.level.skyMid);
      skyGrad.addColorStop(1, w.level.skyHorizon);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, CANVAS_W, VIEW_H / 2);

      // Jagged Phobos horizon peaks parallaxing with view angle
      const skyShift = (((w.playerAngle / (Math.PI * 2)) % 1) + 1) % 1;
      ctx.fillStyle = 'rgba(20, 12, 14, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, VIEW_H / 2);
      for (let sx = 0; sx <= CANVAS_W; sx += 16) {
        const phase = (sx / CANVAS_W + skyShift * 2) * Math.PI * 4;
        const ridge = 14 + Math.sin(phase) * 10 + Math.cos(phase * 2.3) * 6;
        ctx.lineTo(sx, VIEW_H / 2 - ridge);
      }
      ctx.lineTo(CANVAS_W, VIEW_H / 2);
      ctx.closePath();
      ctx.fill();

      // Floor gradient with classic DOOM distance shading
      const floorGrad = ctx.createLinearGradient(0, VIEW_H / 2, 0, VIEW_H);
      floorGrad.addColorStop(0, '#141316');
      floorGrad.addColorStop(0.35, w.level.floorColor);
      floorGrad.addColorStop(1, '#1C1B1E');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, VIEW_H / 2, CANVAS_W, VIEW_H / 2);

      // Subtle green radioactive floor glow when standing in nukage
      const standingTile = w.grid[Math.floor(w.playerY)]?.[Math.floor(w.playerX)] ?? 0;
      if (standingTile === 9) {
        const ng = ctx.createLinearGradient(0, VIEW_H * 0.65, 0, VIEW_H);
        ng.addColorStop(0, 'rgba(34, 197, 94, 0)');
        ng.addColorStop(1, 'rgba(34, 197, 94, 0.28)');
        ctx.fillStyle = ng;
        ctx.fillRect(0, VIEW_H * 0.65, CANVAS_W, VIEW_H * 0.35);
      }

      // 2) Textured DDA Raycasting with rising blast door overlays
      const mapRows = w.grid.length;
      const mapCols = w.grid[0].length;
      const lightBoost = w.muzzleFlash > 0 ? 0.22 : 0;

      for (let col = 0; col < NUM_RAYS; col += 1) {
        const cameraX = (2 * col) / NUM_RAYS - 1;
        const rayAngle = w.playerAngle + Math.atan(cameraX * Math.tan(FOV / 2));
        const rayDirX = Math.cos(rayAngle);
        const rayDirY = Math.sin(rayAngle);

        let mapX = Math.floor(w.playerX);
        let mapY = Math.floor(w.playerY);

        const deltaDistX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX);
        const deltaDistY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY);

        let stepX = 0;
        let stepY = 0;
        let sideDistX = 0;
        let sideDistY = 0;

        if (rayDirX < 0) {
          stepX = -1;
          sideDistX = (w.playerX - mapX) * deltaDistX;
        } else {
          stepX = 1;
          sideDistX = (mapX + 1.0 - w.playerX) * deltaDistX;
        }
        if (rayDirY < 0) {
          stepY = -1;
          sideDistY = (w.playerY - mapY) * deltaDistY;
        } else {
          stepY = 1;
          sideDistY = (mapY + 1.0 - w.playerY) * deltaDistY;
        }

        let hitTile = 0;
        let side = 0;
        let steps = 0;
        const doorOverlays: Array<{
          dist: number;
          tile: number;
          texX: number;
          side: number;
          openAmount: number;
        }> = [];

        while (hitTile === 0 && steps < 42) {
          steps += 1;
          if (sideDistX < sideDistY) {
            sideDistX += deltaDistX;
            mapX += stepX;
            side = 0;
          } else {
            sideDistY += deltaDistY;
            mapY += stepY;
            side = 1;
          }
          if (mapY < 0 || mapY >= mapRows || mapX < 0 || mapX >= mapCols) {
            hitTile = 3;
            break;
          }
          const cell = w.grid[mapY][mapX];
          if (cell === 0 || cell === 9) continue;

          if (cell === 5 || cell === 7) {
            const door = w.doors.get(`${mapX},${mapY}`);
            const openAmt = door ? door.openAmount : 0;
            if (openAmt >= 0.96) continue;
            if (openAmt > 0.02) {
              const rawDist = side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY;
              const perpDist = Math.max(0.12, rawDist * Math.cos(rayAngle - w.playerAngle));
              let wallX = side === 0 ? w.playerY + rawDist * rayDirY : w.playerX + rawDist * rayDirX;
              wallX -= Math.floor(wallX);
              doorOverlays.push({
                dist: perpDist,
                tile: cell,
                texX: Math.min(TEX_SIZE - 1, Math.floor(wallX * TEX_SIZE)),
                side,
                openAmount: openAmt,
              });
              continue; // Cast past rising door to show room behind!
            }
          }
          hitTile = cell;
        }

        const rawDist = side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY;
        const perpDist = Math.max(0.12, rawDist * Math.cos(rayAngle - w.playerAngle));
        zBuffer[col] = perpDist;

        const wallH = (VIEW_H / perpDist) * 0.92;
        const drawTop = VIEW_H / 2 - wallH / 2;

        let wallX = side === 0 ? w.playerY + rawDist * rayDirY : w.playerX + rawDist * rayDirX;
        wallX -= Math.floor(wallX);
        const texX = Math.min(TEX_SIZE - 1, Math.max(0, Math.floor(wallX * TEX_SIZE)));
        const tex = atlas.walls[hitTile] ?? atlas.walls[1];

        ctx.drawImage(tex, texX, 0, 1, TEX_SIZE, col * colW, drawTop, colW + 0.4, wallH);

        // Classic DOOM directional + distance light falloff
        const distShade = Math.max(0, Math.min(0.76, (perpDist - 1.2) / 13.5 - lightBoost));
        const sideShade = side === 1 ? 0.18 : 0;
        const totalShade = Math.min(0.82, distShade + sideShade);
        if (totalShade > 0.02) {
          ctx.fillStyle = `rgba(10, 8, 12, ${totalShade.toFixed(2)})`;
          ctx.fillRect(col * colW, drawTop, colW + 0.4, wallH);
        }

        // Draw any rising door overlays in front of the background wall (far to near)
        for (let di = doorOverlays.length - 1; di >= 0; di -= 1) {
          const ov = doorOverlays[di];
          const dWallH = (VIEW_H / ov.dist) * 0.92;
          const dTop = VIEW_H / 2 - dWallH / 2;
          const visibleFrac = Math.max(0, 1 - ov.openAmount);
          const visH = dWallH * visibleFrac;
          const srcY = Math.floor(ov.openAmount * TEX_SIZE);
          const srcH = Math.max(1, TEX_SIZE - srcY);
          const dTex = atlas.walls[ov.tile] ?? atlas.walls[5];
          ctx.drawImage(dTex, ov.texX, srcY, 1, srcH, col * colW, dTop, colW + 0.4, visH);
          if (ov.openAmount < 0.45) {
            zBuffer[col] = Math.min(zBuffer[col], ov.dist);
          }
        }
      }

      // 3) Depth-sorted billboarded sprites (Enemies, Barrels, Pickups, Fireballs) with Z-Buffer wall clipping!
      type SpriteEntry = {
        dist: number;
        x: number;
        y: number;
        kind: 'enemy' | 'pickup' | 'projectile';
        enemy?: DoomEnemyState;
        pickup?: DoomPickupState;
        projectile?: DoomProjectileState;
      };

      const sprites: SpriteEntry[] = [];
      for (const e of w.enemies) {
        if (!e.alive && e.kind === 'barrel' && e.deathTimer <= 0) continue;
        sprites.push({
          dist: Math.hypot(e.x - w.playerX, e.y - w.playerY),
          x: e.x,
          y: e.y,
          kind: 'enemy',
          enemy: e,
        });
      }
      for (const p of w.pickups) {
        if (p.collected) continue;
        sprites.push({
          dist: Math.hypot(p.x - w.playerX, p.y - w.playerY),
          x: p.x,
          y: p.y,
          kind: 'pickup',
          pickup: p,
        });
      }
      for (const proj of w.projectiles) {
        sprites.push({
          dist: Math.hypot(proj.x - w.playerX, proj.y - w.playerY),
          x: proj.x,
          y: proj.y,
          kind: 'projectile',
          projectile: proj,
        });
      }

      sprites.sort((a, b) => b.dist - a.dist);

      const halfTan = Math.tan(FOV / 2);
      for (const sp of sprites) {
        if (sp.dist < 0.22 || sp.dist > 18) continue;
        const dx = sp.x - w.playerX;
        const dy = sp.y - w.playerY;
        let relAngle = Math.atan2(dy, dx) - w.playerAngle;
        while (relAngle > Math.PI) relAngle -= Math.PI * 2;
        while (relAngle < -Math.PI) relAngle += Math.PI * 2;
        if (Math.abs(relAngle) > FOV * 0.78) continue;

        const perpDist = sp.dist * Math.cos(relAngle);
        if (perpDist <= 0.18) continue;

        const screenX = (0.5 + Math.tan(relAngle) / (2 * halfTan)) * CANVAS_W;
        const spriteH = (VIEW_H / perpDist) * 0.92;
        const spriteHalfW = spriteH * 0.45;
        const bottomY = VIEW_H / 2 + spriteH / 2;

        // Compute visible horizontal spans against zBuffer so sprites clip cleanly around walls!
        const startCol = Math.max(0, Math.floor((screenX - spriteHalfW) / colW));
        const endCol = Math.min(NUM_RAYS - 1, Math.ceil((screenX + spriteHalfW) / colW));
        if (endCol < startCol) continue;

        const spans: Array<[number, number]> = [];
        let runStart = -1;
        for (let c = startCol; c <= endCol; c += 1) {
          const visible = perpDist < zBuffer[c] + 0.12;
          if (visible && runStart === -1) runStart = c;
          else if (!visible && runStart !== -1) {
            spans.push([runStart, c - 1]);
            runStart = -1;
          }
        }
        if (runStart !== -1) spans.push([runStart, endCol]);
        if (spans.length === 0) continue;

        const fogAlpha = Math.max(0, Math.min(0.68, (perpDist - 1.8) / 14 - lightBoost));

        ctx.save();
        ctx.beginPath();
        for (const [s0, s1] of spans) {
          ctx.rect(s0 * colW, 0, (s1 - s0 + 1) * colW, VIEW_H);
        }
        ctx.clip();

        if (sp.kind === 'enemy' && sp.enemy) {
          drawEnemySprite(ctx, spriteBank, sp.enemy, screenX, bottomY, spriteH, fogAlpha, timeSec);
        } else if (sp.kind === 'pickup' && sp.pickup) {
          drawPickupSprite(ctx, spriteBank, sp.pickup, screenX, bottomY, spriteH, fogAlpha, timeSec);
        } else if (sp.kind === 'projectile' && sp.projectile) {
          drawProjectileSprite(ctx, sp.projectile, screenX, VIEW_H / 2, spriteH);
        }

        ctx.restore();
      }

      // 4) First-person weapon viewmodel (clipped strictly above STBAR)
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, CANVAS_W, VIEW_H);
      ctx.clip();
      drawWeaponViewmodel(
        ctx,
        spriteBank,
        CANVAS_W,
        VIEW_H,
        w.activeWeapon,
        w.bobPhase,
        w.isMoving,
        w.fireAnim,
        w.muzzleFlash,
        timeSec
      );

      // Subtle crosshair + hit marker
      if (w.phase === 'PLAYING') {
        const cx = CANVAS_W / 2;
        const cy = VIEW_H / 2;
        ctx.strokeStyle =
          w.hitMarkerTimer > 0 ? '#EF4444' : 'rgba(254, 240, 138, 0.72)';
        ctx.lineWidth = w.hitMarkerTimer > 0 ? 1.8 : 1.2;
        ctx.beginPath();
        ctx.moveTo(cx - 5, cy);
        ctx.lineTo(cx - 2, cy);
        ctx.moveTo(cx + 2, cy);
        ctx.lineTo(cx + 5, cy);
        ctx.moveTo(cx, cy - 5);
        ctx.lineTo(cx, cy - 2);
        ctx.moveTo(cx, cy + 2);
        ctx.lineTo(cx, cy + 5);
        ctx.stroke();
      }

      // Red damage pain flash & golden pickup flash
      if (w.hurtFlash > 0) {
        ctx.fillStyle = `rgba(220, 38, 38, ${(w.hurtFlash * 0.45).toFixed(2)})`;
        ctx.fillRect(0, 0, CANVAS_W, VIEW_H);
      }
      if (w.pickupFlash > 0) {
        ctx.fillStyle = `rgba(250, 204, 21, ${(w.pickupFlash * 0.26).toFixed(2)})`;
        ctx.fillRect(0, 0, CANVAS_W, VIEW_H);
      }

      // Classic top-left DOOM pickup / status banner message
      if (w.messageTimer > 0 && w.message) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(6, 6, Math.min(CANVAS_W - 120, w.message.length * 6.2 + 12), 16);
        ctx.fillStyle = '#FEF08A';
        ctx.font = '700 9px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(w.message, 10, 14);
      }

      // Optional wireframe Automap
      if (w.showAutomap && w.phase === 'PLAYING') {
        const doorOpenMap = new Map<string, number>();
        for (const [k, d] of w.doors.entries()) doorOpenMap.set(k, d.openAmount);
        drawAutomap(
          ctx,
          w.grid,
          doorOpenMap,
          w.playerX,
          w.playerY,
          w.playerAngle,
          w.enemies,
          w.pickups,
          CANVAS_W
        );
      }

      ctx.restore();

      // 5) Authentic 1993 DOOM Bottom Status Bar (STBAR)
      drawDoomStatusBar(ctx, spriteBank, CANVAS_W, CANVAS_H, STBAR_H, {
        ammo: getActiveAmmo(w),
        health: w.health,
        armor: w.armor,
        activeWeapon: w.activeWeapon,
        ownedWeapons: w.ownedWeapons,
        hasRedKey: w.hasRedKey,
        levelCode: w.level.code,
        kills: w.levelKills,
        totalEnemies: w.levelTotalEnemies,
        hurtFlash: w.hurtFlash,
        grinTimer: w.grinTimer,
        muzzleFlash: w.muzzleFlash,
        timeSec,
      });
    };

    const tick = (now: number) => {
      if (!lastFrameMsRef.current) lastFrameMsRef.current = now;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMsRef.current) / 1000));
      lastFrameMsRef.current = now;

      update(dt);
      render();
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [advanceToNextLevel, finalizeRun, playSound, setBannerMessage]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const w = worldRef.current;
    if (w.phase !== 'PLAYING') return;
    ensureAudioCtx();
    dragLookRef.current = { active: true, lastX: e.clientX, moved: false };
    mouseFireRef.current = true;
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const w = worldRef.current;
    if (w.phase !== 'PLAYING') return;
    if (document.pointerLockElement === canvasRef.current) return;
    if (!dragLookRef.current.active) return;
    const dx = e.clientX - dragLookRef.current.lastX;
    dragLookRef.current.lastX = e.clientX;
    if (Math.abs(dx) > 1) {
      dragLookRef.current.moved = true;
      w.playerAngle += dx * 0.0065;
    }
  };

  const handleCanvasPointerUp = () => {
    dragLookRef.current.active = false;
    mouseFireRef.current = false;
  };

  const requestMouseLook = () => {
    if (worldRef.current.phase !== 'PLAYING') return;
    try {
      canvasRef.current?.requestPointerLock?.();
    } catch {
      // Fallback drag/keyboard turning always works even if sandbox denies pointer lock
    }
  };

  const previewReward = calculateMiniGameReward(hudScore, config, progress.earned_today);

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
      {/* Compact Top Bar */}
      <div className="h-[92px] lg:h-[56px] px-3 sm:px-5 py-2 lg:py-0 border-b border-white/[0.08] flex flex-col justify-between lg:flex-row lg:items-center lg:justify-between gap-1.5 lg:gap-3 overflow-hidden">
        <div className="grid grid-cols-5 lg:flex lg:items-center gap-1.5 lg:gap-5 min-w-0 text-xs sm:text-sm">
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-center lg:gap-1.5 leading-tight">
            <span className="text-[10px] lg:text-xs text-[#9A968E] truncate">Очки</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] text-xs sm:text-sm truncate">
              {hudScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-center lg:gap-1.5 leading-tight">
            <span className="text-[10px] lg:hidden text-[#9A968E] truncate">Фраги</span>
            <span className="inline-flex items-center gap-1 min-w-0">
              <Skull className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-[#EF4444] shrink-0" />
              <span className="font-mono font-semibold tabular-nums text-[#FCA5A5] text-xs sm:text-sm truncate">
                {hudKills}
              </span>
            </span>
          </div>
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-center lg:gap-1.5 leading-tight">
            <span className="text-[10px] lg:text-xs text-[#9A968E] truncate">Карта</span>
            <span className="font-mono font-semibold text-[#FACC15] text-xs sm:text-sm truncate">
              {hudLevel}
            </span>
          </div>
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-center lg:gap-1.5 leading-tight">
            <span className="text-[10px] lg:text-xs text-[#9A968E] inline-flex items-center gap-1 truncate">
              <Trophy className="hidden lg:inline w-3.5 h-3.5 text-[#D4A853] shrink-0" />
              <span>Рекорд</span>
            </span>
            <span className="font-mono font-semibold tabular-nums text-[#D4A853] text-xs sm:text-sm truncate">
              {localBest.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-center lg:gap-1.5 leading-tight">
            <span className="text-[10px] lg:text-xs text-[#9A968E] truncate">Награда</span>
            <span className="font-mono font-semibold tabular-nums text-[#22C55E] text-xs sm:text-sm truncate">
              +{previewReward.coins_awarded} Е
            </span>
          </div>
        </div>

        <div className="h-9 flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
          {phase === 'PLAYING' && (
            <>
              <button
                type="button"
                onClick={requestMouseLook}
                title="Захват мыши для обзора (ESC — отпустить)"
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  pointerLocked
                    ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#4ADE80]'
                    : 'border-white/10 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{pointerLocked ? 'Мышь активна' : 'Обзор мышью'}</span>
              </button>

              <button
                type="button"
                onClick={toggleAutomap}
                aria-label="Переключить карту"
                className={`p-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                  showMap
                    ? 'border-[#D4A853]/40 text-[#D4A853] bg-[#D4A853]/10'
                    : 'border-white/10 text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                <MapIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleFinishEarly}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/12 text-xs font-medium text-[#D4A853] hover:bg-[#D4A853]/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Закончить</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMusicOn((m) => !m)}
            aria-label={musicOn ? 'Выключить музыку' : 'Включить музыку'}
            title={musicOn ? 'Выключить E1M1 рифф' : 'Включить E1M1 рифф'}
            className={`p-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
              musicOn && !muted
                ? 'border-white/15 text-[#D4A853] hover:border-white/30'
                : 'border-white/10 text-[#9A968E] hover:text-[#F5F3EE]'
            }`}
          >
            <Music className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Retro 1993 DOOM Viewport */}
      <div className="relative bg-[#09080A] select-none touch-none">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          style={{ imageRendering: 'pixelated' }}
          className="w-full h-auto block max-h-[560px] object-contain mx-auto cursor-crosshair"
        />

        {/* Title Screen Overlay */}
        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#0B0708]/80 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center">
            <p className="text-xs font-mono tracking-widest text-[#EF4444]">
              EPISODE I · KNEE-DEEP IN THE DEAD
            </p>
            <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#FACC15] tracking-wider">
              DOOM (1993)
            </h2>
            <p className="mt-2 max-w-md text-xs sm:text-sm text-[#D4D0C8] leading-relaxed">
              Пробивайтесь через 3 классических уровня Фобоса (E1M1–E1M3): подбирайте дробовик и
              пулемёт, взрывайте бочки, ищите красную ключ-карту и активируйте рубильник выхода.
            </p>
            <p className="mt-2 text-xs text-[#9A968E]">{config.controls_hint}</p>

            {runError && <p className="mt-3 text-xs text-[#FCA5A5]">{runError}</p>}

            <button
              type="button"
              disabled={!config.enabled || isStarting}
              onClick={() => void startGame()}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#DC2626] text-[#FEF08A] text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {!config.enabled
                  ? 'Игра временно на паузе'
                  : isStarting
                    ? 'Запуск...'
                    : 'Начать эпизод'}
              </span>
            </button>
          </div>
        )}

        {/* Game Over Overlay */}
        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#1A0607]/85 backdrop-blur-[3px] flex flex-col items-center justify-center p-6 text-center">
            <p className="text-xs font-mono font-semibold text-[#F87171]">
              {worldRef.current.health <= 0 ? 'ВЫ ПОГИБЛИ НА ФОБОСЕ' : 'ВЫЛАЗКА ЗАВЕРШЕНА'}
            </p>
            <h3 className="mt-1 font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE] font-mono tabular-nums">
              {hudScore.toLocaleString('ru-RU')} очков
            </h3>
            <p className="mt-1 text-xs text-[#D4D0C8] font-mono tabular-nums">
              Уничтожено демонов: {hudKills} · Карта: {hudLevel}
            </p>

            {isSubmitting ? (
              <p className="mt-3 text-xs text-[#9A968E]">Начисляем е-баллы...</p>
            ) : runError ? (
              <p className="mt-3 text-xs text-[#FCA5A5]">{runError}</p>
            ) : lastResult ? (
              <div className="mt-3 space-y-1 text-xs sm:text-sm">
                <p
                  className={
                    lastResult.coins_awarded > 0
                      ? 'font-semibold text-[#22C55E]'
                      : 'text-[#9A968E]'
                  }
                >
                  {lastResult.coins_awarded > 0
                    ? `Начислено +${lastResult.coins_awarded} Е на ваш счёт`
                    : lastResult.capped_by_daily_limit
                      ? 'Дневной лимит е-баллов в этой игре уже достигнут'
                      : `Для награды нужно минимум ${config.min_score_for_reward} очков`}
                </p>
                {lastResult.is_new_best && (
                  <p className="text-xs text-[#D4A853] font-medium">Новый личный рекорд!</p>
                )}
              </div>
            ) : null}

            <button
              type="button"
              disabled={!config.enabled || isStarting || isSubmitting}
              onClick={() => void startGame()}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#DC2626] text-[#FEF08A] text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isStarting ? 'Запуск...' : 'Играть ещё'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Controls & Weapon Switcher Footer */}
      <div className="px-4 py-3 border-t border-white/[0.08] bg-[#101015] flex flex-wrap items-center justify-between gap-3">
        {/* Weapon selector buttons 1-4 */}
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 1 as WeaponId, label: '1 Пила' },
              { id: 2 as WeaponId, label: '2 Пистолет' },
              { id: 3 as WeaponId, label: '3 Дробовик' },
              { id: 4 as WeaponId, label: '4 Пулемёт' },
            ] as const
          ).map((item) => {
            const owned = hudOwned[item.id];
            const active = hudWeapon === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={phase !== 'PLAYING' || !owned}
                onClick={() => selectWeapon(item.id)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                  active && phase === 'PLAYING'
                    ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#FEF08A]'
                    : owned
                      ? 'border-white/12 bg-[#141419] text-[#D4D0C8] hover:border-white/30'
                      : 'border-white/[0.05] bg-[#141419]/50 text-[#5A5750] opacity-50 cursor-not-allowed'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Touch / Quick movement & fire buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onPointerDown={() => {
              touchCtrlRef.current.left = true;
            }}
            onPointerUp={() => {
              touchCtrlRef.current.left = false;
            }}
            onPointerLeave={() => {
              touchCtrlRef.current.left = false;
            }}
            onPointerCancel={() => {
              touchCtrlRef.current.left = false;
            }}
            aria-label="Поворот влево"
            className="w-10 h-10 rounded-lg border border-white/12 bg-[#141419] text-[#F5F3EE] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onPointerDown={() => {
              touchCtrlRef.current.forward = true;
            }}
            onPointerUp={() => {
              touchCtrlRef.current.forward = false;
            }}
            onPointerLeave={() => {
              touchCtrlRef.current.forward = false;
            }}
            onPointerCancel={() => {
              touchCtrlRef.current.forward = false;
            }}
            aria-label="Вперёд"
            className="w-10 h-10 rounded-lg border border-white/12 bg-[#141419] text-[#F5F3EE] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onPointerDown={() => {
              touchCtrlRef.current.back = true;
            }}
            onPointerUp={() => {
              touchCtrlRef.current.back = false;
            }}
            onPointerLeave={() => {
              touchCtrlRef.current.back = false;
            }}
            onPointerCancel={() => {
              touchCtrlRef.current.back = false;
            }}
            aria-label="Назад"
            className="w-10 h-10 rounded-lg border border-white/12 bg-[#141419] text-[#F5F3EE] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onPointerDown={() => {
              touchCtrlRef.current.right = true;
            }}
            onPointerUp={() => {
              touchCtrlRef.current.right = false;
            }}
            onPointerLeave={() => {
              touchCtrlRef.current.right = false;
            }}
            onPointerCancel={() => {
              touchCtrlRef.current.right = false;
            }}
            aria-label="Поворот вправо"
            className="w-10 h-10 rounded-lg border border-white/12 bg-[#141419] text-[#F5F3EE] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onClick={() => interactAhead(worldRef.current)}
            aria-label="Открыть дверь или выход"
            title="Открыть дверь / Выход (F)"
            className="w-10 h-10 rounded-lg border border-white/12 bg-[#141419] text-[#D4A853] active:bg-[#D4A853]/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <DoorOpen className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onPointerDown={() => {
              touchCtrlRef.current.fire = true;
            }}
            onPointerUp={() => {
              touchCtrlRef.current.fire = false;
            }}
            onPointerLeave={() => {
              touchCtrlRef.current.fire = false;
            }}
            onPointerCancel={() => {
              touchCtrlRef.current.fire = false;
            }}
            className="h-10 px-3.5 rounded-lg border border-[#EF4444]/50 bg-[#DC2626]/25 text-xs font-semibold text-[#FCA5A5] active:bg-[#DC2626]/45 disabled:opacity-35 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Огонь</span>
          </button>
        </div>
      </div>
    </div>
  );
}
