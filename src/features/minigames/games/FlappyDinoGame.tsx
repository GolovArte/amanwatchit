import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Coins,
  Feather,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  TreePine,
  Trophy,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  type MiniGameRunResultDTO,
} from '../../../types';
import type { MiniGameComponentProps } from '../registry';
import eldoriaDawnUrl from '../../../assets/images/flappy_eldoria_dawn_1798377077614.jpg';
import eldoriaDuskUrl from '../../../assets/images/flappy_eldoria_dusk_1798377076048.jpg';
import eldoriaNightUrl from '../../../assets/images/flappy_eldoria_night_1798377075731.jpg';
import {
  GROUND_TILE_W,
  drawEldoriaFireflies,
  drawEldoriaTreePillar,
  drawProceduralEldoriaSky,
  getEldoriaGroundTile,
} from './flappy/flappyEldoriaArt';
import {
  PTERO_ANCHOR_X,
  PTERO_ANCHOR_Y,
  PTERO_HEIGHT,
  PTERO_WIDTH,
  drawPixelBgPtero,
  getPterodactylSprite,
  type PteroFrameKey,
} from './flappy/flappyPterodactylSprite';

type GamePhase = 'TITLE_MENU' | 'READY' | 'PLAYING' | 'GAME_OVER';

const CANVAS_W = 800;
const CANVAS_H = 480;
const GROUND_H = 66;
const PLAYABLE_H = CANVAS_H - GROUND_H;

const DINO_X = 185;
const DINO_HIT_RADIUS = 13.5;

const GRAVITY = 1420;
const FLAP_VELOCITY = -435;
const MAX_FALL_SPEED = 540;

const BASE_SPEED = 212;
const MAX_SPEED = 286;
const PILLAR_WIDTH = 68;
const PILLAR_SPACING = 278;
const INITIAL_GAP = 148;
const MIN_GAP = 118;

const SUBWAY_COLOR_MAP: Record<string, { body: string; dark: string; belly: string; crest: string }> = {
  emerald: { body: '#22C55E', dark: '#15803D', belly: '#FEF08A', crest: '#F59E0B' },
  gold: { body: '#EAB308', dark: '#A16207', belly: '#FEF9C3', crest: '#F97316' },
  crimson: { body: '#EF4444', dark: '#991B1B', belly: '#FECACA', crest: '#FBBF24' },
  cobalt: { body: '#3B82F6', dark: '#1D4ED8', belly: '#DBEAFE', crest: '#38BDF8' },
  violet: { body: '#A855F7', dark: '#6B21A8', belly: '#F3E8FF', crest: '#F472B6' },
  obsidian: { body: '#475569', dark: '#1E293B', belly: '#CBD5E1', crest: '#D4A853' },
};

interface Pillar {
  id: number;
  x: number;
  gapY: number;
  gapH: number;
  passed: boolean;
  hasAmber: boolean;
  amberCollected: boolean;
  amberOffsetY: number;
  vineSeed: number;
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

interface Volcano {
  x: number;
  width: number;
  height: number;
  active: boolean;
}

interface SmokePuff {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
}

interface BgPtero {
  x: number;
  y: number;
  speed: number;
  scale: number;
  phase: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

class FlappyAudio {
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

  playFlap() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(470, now + 0.085);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playGate() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.setValueAtTime(880, now + 0.06);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playAmber() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.04;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  playHit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.24);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export function FlappyDinoGame({
  config,
  progress,
  cosmetics,
  onStartSession,
  onReportProgress,
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<FlappyAudio | null>(null);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  useEffect(() => {
    if (phase === 'PLAYING' && score > 0) {
      onReportProgress?.(score);
    }
  }, [phase, score, onReportProgress]);
  const [gatesPassed, setGatesPassed] = useState(0);
  const [ambersCollected, setAmbersCollected] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<MiniGameRunResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const sessionTokenRef = useRef<string | null>(null);
  const startedAtRef = useRef<number>(0);
  const submittedRef = useRef<boolean>(false);
  const startingRef = useRef<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const gameOverAtRef = useRef<number>(0);
  const phaseRef = useRef<GamePhase>('TITLE_MENU');

  // Mutable simulation state stored in ref for smooth 60fps loop
  const simRef = useRef({
    dinoY: PLAYABLE_H * 0.46,
    dinoVy: 0,
    dinoRot: 0,
    wingTimer: 0,
    blinkTimer: 2.5,
    isDead: false,
    score: 0,
    gates: 0,
    ambers: 0,
    nextPillarId: 1,
    lastGapY: PLAYABLE_H * 0.48,
    groundScroll: 0,
    mesaScroll: 0,
    volcanoScroll: 0,
    elapsed: 0,
    shakeTimer: 0,
    flashAlpha: 0,
    pillars: [] as Pillar[],
    particles: [] as Particle[],
    popups: [] as FloatingPopup[],
    volcanoes: [
      { x: 110, width: 220, height: 155, active: true },
      { x: 430, width: 270, height: 185, active: false },
      { x: 740, width: 210, height: 145, active: true },
    ] as Volcano[],
    smokePuffs: [] as SmokePuff[],
    bgPteros: [
      { x: 260, y: 78, speed: 24, scale: 0.72, phase: 0.4 },
      { x: 610, y: 120, speed: 18, scale: 0.55, phase: 2.2 },
    ] as BgPtero[],
    stars: Array.from({ length: 42 }, (_, idx) => ({
      x: ((idx * 173 + 37) % CANVAS_W),
      y: ((idx * 89 + 19) % Math.floor(PLAYABLE_H * 0.62)),
      r: (idx % 3 === 0 ? 1.8 : 1.1),
      phase: idx * 0.7,
    })) as Star[],
  });

  const paletteKey =
    cosmetics?.subway_dino_color && SUBWAY_COLOR_MAP[cosmetics.subway_dino_color]
      ? cosmetics.subway_dino_color
      : 'emerald';
  const palette = SUBWAY_COLOR_MAP[paletteKey] ?? SUBWAY_COLOR_MAP.emerald;
  const paletteKeyRef = useRef(paletteKey);
  paletteKeyRef.current = paletteKey;
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  // Preload Eldoria pixel-art backdrop images once on mount (graceful fallback if slow/missing)
  const backdropImgsRef = useRef<{
    dawn: HTMLImageElement | null;
    dusk: HTMLImageElement | null;
    night: HTMLImageElement | null;
  }>({ dawn: null, dusk: null, night: null });

  useEffect(() => {
    const loadImg = (url: string, key: 'dawn' | 'dusk' | 'night') => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        backdropImgsRef.current[key] = img;
      };
      img.src = url;
    };
    loadImg(eldoriaDawnUrl, 'dawn');
    loadImg(eldoriaDuskUrl, 'dusk');
    loadImg(eldoriaNightUrl, 'night');
  }, []);

  useEffect(() => {
    audioRef.current = new FlappyAudio();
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

  const resetSimulation = useCallback(() => {
    const s = simRef.current;
    s.dinoY = PLAYABLE_H * 0.46;
    s.dinoVy = 0;
    s.dinoRot = 0;
    s.wingTimer = 0;
    s.isDead = false;
    s.score = 0;
    s.gates = 0;
    s.ambers = 0;
    s.nextPillarId = 1;
    s.lastGapY = PLAYABLE_H * 0.48;
    s.shakeTimer = 0;
    s.flashAlpha = 0;
    s.pillars = [];
    s.particles = [];
    s.popups = [];
    setScore(0);
    setGatesPassed(0);
    setAmbersCollected(0);
    setLastResult(null);
    setSubmitError(null);
  }, []);

  const spawnPillar = useCallback((xPos: number) => {
    const s = simRef.current;
    const progressFactor = clamp(s.gates / 35, 0, 1);
    const gapH = Math.round(lerp(INITIAL_GAP, MIN_GAP, progressFactor));
    const minCenter = gapH / 2 + 44;
    const maxCenter = PLAYABLE_H - gapH / 2 - 44;
    const maxDelta = 118;
    const low = Math.max(minCenter, s.lastGapY - maxDelta);
    const high = Math.min(maxCenter, s.lastGapY + maxDelta);
    const gapY = low + Math.random() * (high - low);
    s.lastGapY = gapY;

    const hasAmber = Math.random() < 0.56;
    const amberOffsetY = (Math.random() - 0.5) * (gapH * 0.34);

    s.pillars.push({
      id: s.nextPillarId++,
      x: xPos,
      gapY,
      gapH,
      passed: false,
      hasAmber,
      amberCollected: false,
      amberOffsetY,
      vineSeed: Math.random() * Math.PI * 2,
    });
  }, []);

  const finishRun = useCallback(
    async (finalScore: number, triggerHitFx: boolean) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      gameOverAtRef.current = performance.now();
      phaseRef.current = 'GAME_OVER';
      setPhase('GAME_OVER');

      if (triggerHitFx) {
        const s = simRef.current;
        s.isDead = true;
        s.shakeTimer = 0.28;
        s.flashAlpha = 0.55;
        audioRef.current?.playHit();
        for (let i = 0; i < 18; i++) {
          const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.2;
          const speed = 70 + Math.random() * 170;
          s.particles.push({
            x: DINO_X,
            y: s.dinoY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 40,
            size: 3 + Math.random() * 4,
            life: 0.45 + Math.random() * 0.25,
            maxLife: 0.7,
            color: i % 3 === 0 ? '#F59E0B' : paletteRef.current.body,
          });
        }
      }

      const token = sessionTokenRef.current;
      sessionTokenRef.current = null;
      if (!token) return;

      const durationMs = Math.max(400, Math.round(performance.now() - startedAtRef.current));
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
      } catch (err) {
        setSubmitError(
          err instanceof Error && err.message
            ? err.message
            : 'Не удалось сохранить результат. Попробуйте ещё раз.'
        );
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [onSubmitRun]
  );

  const startNewRun = useCallback(async () => {
    if (startingRef.current || submittingRef.current || !config.enabled) return;
    startingRef.current = true;
    setIsStarting(true);
    setSubmitError(null);
    resetSimulation();
    try {
      const token = await onStartSession();
      sessionTokenRef.current = token;
      submittedRef.current = false;
      startedAtRef.current = performance.now();
      phaseRef.current = 'READY';
      setPhase('READY');
    } catch {
      // Toast handled by parent
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  }, [config.enabled, onStartSession, resetSimulation]);

  const performFlap = useCallback(() => {
    const currentPhase = phaseRef.current;
    if (currentPhase === 'READY') {
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');
      const s = simRef.current;
      s.pillars = [];
      spawnPillar(CANVAS_W + 110);
      spawnPillar(CANVAS_W + 110 + PILLAR_SPACING);
      spawnPillar(CANVAS_W + 110 + PILLAR_SPACING * 2);
    }

    if (phaseRef.current !== 'PLAYING') return;
    const s = simRef.current;
    s.dinoVy = FLAP_VELOCITY;
    s.wingTimer = 0.22;
    audioRef.current?.playFlap();

    // Wing flap dust/feather puffs
    for (let i = 0; i < 6; i++) {
      s.particles.push({
        x: DINO_X - 10 + (Math.random() - 0.5) * 8,
        y: s.dinoY + 4 + (Math.random() - 0.5) * 6,
        vx: -55 - Math.random() * 80,
        vy: 35 + Math.random() * 90,
        size: 2.5 + Math.random() * 3,
        life: 0.28 + Math.random() * 0.16,
        maxLife: 0.44,
        color: i % 2 === 0 ? '#FEF08A' : paletteRef.current.crest,
      });
    }
  }, [spawnPillar]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (phaseRef.current === 'READY' || phaseRef.current === 'PLAYING') {
          e.preventDefault();
          performFlap();
        } else if (phaseRef.current === 'TITLE_MENU') {
          e.preventDefault();
          void startNewRun();
        } else if (phaseRef.current === 'GAME_OVER') {
          e.preventDefault();
          if (
            !submittingRef.current &&
            !startingRef.current &&
            performance.now() - gameOverAtRef.current > 500
          ) {
            void startNewRun();
          }
        }
      } else if (e.code === 'KeyR' && phaseRef.current === 'GAME_OVER') {
        e.preventDefault();
        if (
          !submittingRef.current &&
          !startingRef.current &&
          performance.now() - gameOverAtRef.current > 500
        ) {
          void startNewRun();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [performFlap, startNewRun]);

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

    const groundTile = getEldoriaGroundTile(GROUND_H);

    // Seamless mirror-tiled horizontal scroll for generated Eldoria sky backdrops
    const drawMirroredBackdrop = (img: HTMLImageElement, scrollX: number, alpha: number) => {
      if (alpha <= 0.01) return;
      const drawH = PLAYABLE_H + 14;
      const aspect = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 16 / 9;
      const tileW = Math.max(CANVAS_W, Math.round(drawH * aspect));
      const period = tileW * 2;
      const offset = ((scrollX % period) + period) % period;

      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      for (let i = -1; i <= 2; i++) {
        const baseX = Math.round(i * tileW - offset);
        if (baseX >= CANVAS_W || baseX + tileW <= 0) continue;
        const isMirrored = Math.abs(i) % 2 === 1;
        if (isMirrored) {
          ctx.save();
          ctx.translate(baseX + tileW, -8);
          ctx.scale(-1, 1);
          ctx.drawImage(img, 0, 0, tileW, drawH);
          ctx.restore();
        } else {
          ctx.drawImage(img, baseX, -8, tileW, drawH);
        }
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.04, (now - lastTs) / 1000));
      lastTs = now;
      syncCanvasDpr();

      const s = simRef.current;
      s.elapsed += dt;

      // Blink timer
      s.blinkTimer -= dt;
      if (s.blinkTimer <= -0.11) {
        s.blinkTimer = 2.4 + Math.random() * 2.8;
      }

      const activePhase = phaseRef.current;
      const scrollSpeed =
        activePhase === 'PLAYING'
          ? lerp(BASE_SPEED, MAX_SPEED, clamp(s.gates / 42, 0, 1))
          : activePhase === 'GAME_OVER'
            ? 0
            : 88;

      if (scrollSpeed > 0) {
        s.groundScroll = (s.groundScroll + scrollSpeed * dt) % GROUND_TILE_W;
        s.mesaScroll = (s.mesaScroll + scrollSpeed * 0.24 * dt) % CANVAS_W;
        s.volcanoScroll = (s.volcanoScroll + scrollSpeed * 0.08 * dt) % CANVAS_W;
      }

      // Volcano smoke particles
      if (Math.random() < dt * 4.5) {
        for (const v of s.volcanoes) {
          if (!v.active) continue;
          const vx = ((v.x - s.volcanoScroll) % (CANVAS_W + 280) + (CANVAS_W + 280)) % (CANVAS_W + 280) - 140;
          s.smokePuffs.push({
            x: vx + v.width * 0.5 + (Math.random() - 0.5) * 14,
            y: PLAYABLE_H - v.height + 6,
            r: 7 + Math.random() * 8,
            vx: -12 - Math.random() * 14,
            vy: -16 - Math.random() * 14,
            alpha: 0.36,
          });
        }
      }
      for (let i = s.smokePuffs.length - 1; i >= 0; i--) {
        const puff = s.smokePuffs[i];
        puff.x += puff.vx * dt;
        puff.y += puff.vy * dt;
        puff.r += dt * 7;
        puff.alpha -= dt * 0.11;
        if (puff.alpha <= 0.01) s.smokePuffs.splice(i, 1);
      }

      // Decorative background pterodactyls
      for (const pt of s.bgPteros) {
        pt.x -= (pt.speed + scrollSpeed * 0.08) * dt;
        pt.phase += dt * 5.2;
        if (pt.x < -50) {
          pt.x = CANVAS_W + 60 + Math.random() * 140;
          pt.y = 48 + Math.random() * 120;
        }
      }

      // Physics update
      if (activePhase === 'TITLE_MENU' || activePhase === 'READY') {
        s.dinoY = PLAYABLE_H * 0.45 + Math.sin(s.elapsed * 4.2) * 11;
        s.dinoRot = Math.cos(s.elapsed * 4.2) * 0.09;
        s.wingTimer = (Math.sin(s.elapsed * 9) + 1) * 0.11;
      } else if (activePhase === 'PLAYING') {
        s.dinoVy = Math.min(MAX_FALL_SPEED, s.dinoVy + GRAVITY * dt);
        s.dinoY += s.dinoVy * dt;
        s.wingTimer = Math.max(0, s.wingTimer - dt);

        // Smooth velocity-driven nose pitch
        const targetRot =
          s.dinoVy < 0
            ? clamp((s.dinoVy / Math.abs(FLAP_VELOCITY)) * 0.42, -0.44, 0)
            : clamp((s.dinoVy / MAX_FALL_SPEED) * 1.12, 0, 1.15);
        s.dinoRot = lerp(s.dinoRot, targetRot, Math.min(1, dt * 11));

        // Ceiling soft clamp (like classic Flappy Bird — prevents flying over pillars)
        if (s.dinoY < DINO_HIT_RADIUS + 4) {
          s.dinoY = DINO_HIT_RADIUS + 4;
          if (s.dinoVy < 0) s.dinoVy = 0;
        }

        // Ground collision
        if (s.dinoY + DINO_HIT_RADIUS >= PLAYABLE_H) {
          s.dinoY = PLAYABLE_H - DINO_HIT_RADIUS;
          void finishRun(s.score, true);
        }

        // Update pillars & check scoring / collisions
        if (phaseRef.current === 'PLAYING') {
          let rightmostX = 0;
          for (const p of s.pillars) {
            p.x -= scrollSpeed * dt;
            if (p.x > rightmostX) rightmostX = p.x;

            // Circle-vs-AABB collision with top and bottom bone pillars (checked before awarding gate points)
            const topH = p.gapY - p.gapH / 2;
            const bottomY = p.gapY + p.gapH / 2;
            const checkRect = (rx: number, ry: number, rw: number, rh: number) => {
              const closestX = clamp(DINO_X, rx, rx + rw);
              const closestY = clamp(s.dinoY, ry, ry + rh);
              const dx = DINO_X - closestX;
              const dy = s.dinoY - closestY;
              return dx * dx + dy * dy < DINO_HIT_RADIUS * DINO_HIT_RADIUS;
            };

            if (
              checkRect(p.x - 4, 0, PILLAR_WIDTH + 8, topH) ||
              checkRect(p.x - 4, bottomY, PILLAR_WIDTH + 8, PLAYABLE_H - bottomY)
            ) {
              void finishRun(s.score, true);
              break;
            }

            // Passing gate awards +10 points
            if (!p.passed && p.x + PILLAR_WIDTH / 2 < DINO_X) {
              p.passed = true;
              s.gates += 1;
              s.score += 10;
              setGatesPassed(s.gates);
              setScore(s.score);
              audioRef.current?.playGate();
              s.popups.push({
                x: DINO_X + 18,
                y: s.dinoY - 22,
                text: '+10',
                color: '#FEF08A',
                life: 0.7,
                maxLife: 0.7,
              });
            }

            // Collecting golden amber awards +5 points
            if (p.hasAmber && !p.amberCollected) {
              const ax = p.x + PILLAR_WIDTH / 2;
              const ay = p.gapY + p.amberOffsetY + Math.sin(s.elapsed * 4.2 + p.id) * 6;
              const dx = DINO_X - ax;
              const dy = s.dinoY - ay;
              if (dx * dx + dy * dy <= (DINO_HIT_RADIUS + 14) * (DINO_HIT_RADIUS + 14)) {
                p.amberCollected = true;
                s.ambers += 1;
                s.score += 5;
                setAmbersCollected(s.ambers);
                setScore(s.score);
                audioRef.current?.playAmber();
                s.popups.push({
                  x: ax,
                  y: ay - 14,
                  text: '+5 Янтарь',
                  color: '#FBBF24',
                  life: 0.85,
                  maxLife: 0.85,
                });
                for (let k = 0; k < 10; k++) {
                  const ang = (Math.PI * 2 * k) / 10;
                  s.particles.push({
                    x: ax,
                    y: ay,
                    vx: Math.cos(ang) * (50 + Math.random() * 80),
                    vy: Math.sin(ang) * (50 + Math.random() * 80),
                    size: 2.5 + Math.random() * 2.5,
                    life: 0.35 + Math.random() * 0.2,
                    maxLife: 0.55,
                    color: k % 2 === 0 ? '#FDE68A' : '#F59E0B',
                  });
                }
              }
            }
          }

          // Remove offscreen pillars & spawn new ones
          while (s.pillars.length > 0 && s.pillars[0].x + PILLAR_WIDTH + 20 < 0) {
            s.pillars.shift();
          }
          if (rightmostX < CANVAS_W + 40) {
            spawnPillar(Math.max(CANVAS_W + 60, rightmostX + PILLAR_SPACING));
          }
        }
      } else if (activePhase === 'GAME_OVER') {
        if (s.dinoY + DINO_HIT_RADIUS < PLAYABLE_H) {
          s.dinoVy = Math.min(MAX_FALL_SPEED, s.dinoVy + GRAVITY * dt);
          s.dinoY = Math.min(PLAYABLE_H - DINO_HIT_RADIUS, s.dinoY + s.dinoVy * dt);
          s.dinoRot = lerp(s.dinoRot, 1.35, Math.min(1, dt * 8));
        }
      }

      // Particles & popups
      for (let i = s.particles.length - 1; i >= 0; i--) {
        const pt = s.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 320 * dt;
        pt.life -= dt;
        if (pt.life <= 0) s.particles.splice(i, 1);
      }
      for (let i = s.popups.length - 1; i >= 0; i--) {
        const pop = s.popups[i];
        pop.y -= 34 * dt;
        pop.life -= dt;
        if (pop.life <= 0) s.popups.splice(i, 1);
      }

      if (s.shakeTimer > 0) s.shakeTimer = Math.max(0, s.shakeTimer - dt);
      if (s.flashAlpha > 0) s.flashAlpha = Math.max(0, s.flashAlpha - dt * 2.2);

      // --- RENDER ---
      ctx.save();
      if (s.shakeTimer > 0) {
        const mag = s.shakeTimer * 20;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Dynamic Eldoria Day / Dusk / Night Pixel-Art Backdrop Cycle
      const cycle = (s.gates % 36) / 36;
      let nightFactor = 0;
      let dawnW = 0;
      let duskW = 0;
      let nightW = 0;

      if (cycle < 0.33) {
        const t = cycle / 0.33;
        dawnW = 1 - t;
        duskW = t;
        nightFactor = t * 0.35;
      } else if (cycle < 0.66) {
        const t = (cycle - 0.33) / 0.33;
        duskW = 1 - t;
        nightW = t;
        nightFactor = 0.35 + t * 0.65;
      } else {
        const t = (cycle - 0.66) / 0.34;
        nightW = 1 - t;
        dawnW = t;
        nightFactor = 1 - t;
      }

      // Crisp pixel-art rendering across the entire scene
      ctx.imageSmoothingEnabled = false;

      // Procedural fallback sky beneath images so frames never flash black while loading
      drawProceduralEldoriaSky(ctx, CANVAS_W, PLAYABLE_H, nightFactor);

      // Generated Eldoria 32-bit pixel-art parallax backdrops cross-faded seamlessly
      const { dawn, dusk, night } = backdropImgsRef.current;
      const bgScroll = s.volcanoScroll * 0.55;
      if (dawn && dawnW > 0.01) {
        drawMirroredBackdrop(dawn, bgScroll, dawnW > 0.01 && duskW === 0 && nightW === 0 ? 1 : dawnW);
      }
      if (dusk && duskW > 0.01) {
        drawMirroredBackdrop(dusk, bgScroll, duskW);
      }
      if (night && nightW > 0.01) {
        drawMirroredBackdrop(night, bgScroll, nightW);
      }

      // Subtle atmospheric twilight vignette so pillars & hero sprite pop cleanly
      const hazeGrad = ctx.createLinearGradient(0, 0, 0, PLAYABLE_H);
      hazeGrad.addColorStop(0, `rgba(10, 12, 24, ${(0.06 + nightFactor * 0.14).toFixed(3)})`);
      hazeGrad.addColorStop(0.75, 'rgba(10, 12, 24, 0)');
      hazeGrad.addColorStop(1, `rgba(16, 22, 16, ${(0.18 + nightFactor * 0.12).toFixed(3)})`);
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, 0, CANVAS_W, PLAYABLE_H);

      // Crisp twinkling pixel stars emerging during dusk & night
      if (nightFactor > 0.18) {
        for (const st of s.stars) {
          const twinkle = 0.45 + 0.55 * Math.sin(s.elapsed * 2.8 + st.phase);
          const a = nightFactor * twinkle * 0.85;
          if (a < 0.12) continue;
          ctx.fillStyle = `rgba(255, 248, 220, ${a.toFixed(3)})`;
          const sz = st.r > 1.4 ? 2 : 1;
          ctx.fillRect(Math.round(st.x), Math.round(st.y), sz, sz);
        }
      }

      // Subtle drifting pixel smoke puffs rising above distant volcanic horizon
      for (const puff of s.smokePuffs) {
        const ps = Math.max(4, Math.round(puff.r * 0.9));
        ctx.fillStyle =
          nightFactor > 0.55
            ? `rgba(74, 82, 108, ${(puff.alpha * 0.35).toFixed(3)})`
            : `rgba(128, 104, 96, ${(puff.alpha * 0.32).toFixed(3)})`;
        ctx.fillRect(Math.round(puff.x - ps / 2), Math.round(puff.y - ps / 2), ps, Math.max(3, Math.round(ps * 0.7)));
      }

      // Distant flapping pixel pterodactyl silhouettes
      const bgPteroColor = nightFactor > 0.55 ? 'rgba(18, 24, 42, 0.58)' : 'rgba(34, 24, 28, 0.42)';
      for (const pt of s.bgPteros) {
        drawPixelBgPtero(ctx, pt.x, pt.y, pt.scale, pt.phase, bgPteroColor);
      }

      // Floating golden Eldoria fireflies / spores
      drawEldoriaFireflies(ctx, CANVAS_W, PLAYABLE_H, s.elapsed, nightFactor);

      // Eldoria ancient oak/ent-inspired tree pillars & golden amber sap
      for (const p of s.pillars) {
        drawEldoriaTreePillar(ctx, p, PILLAR_WIDTH, PLAYABLE_H, s.elapsed);
      }

      // Seamless Eldoria mossy forest soil ground tile
      const gScroll = Math.round(s.groundScroll);
      for (let gx = -gScroll; gx < CANVAS_W + GROUND_TILE_W; gx += GROUND_TILE_W) {
        ctx.drawImage(groundTile, gx, PLAYABLE_H);
      }

      // Crisp pixel particles
      for (const pt of s.particles) {
        const a = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.globalAlpha = a;
        const sz = Math.max(2, Math.round(pt.size));
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
      }
      ctx.globalAlpha = 1;

      // High-detail 32-bit pixel-art Pterodactyl sprite (4 wing poses + blink + dead)
      let pteroPose: PteroFrameKey = 'mid_up';
      if (activePhase === 'PLAYING') {
        const norm = s.wingTimer / 0.22; // 1 -> 0 after flap
        if (norm > 0.72) pteroPose = 'down';
        else if (norm > 0.42) pteroPose = 'mid_down';
        else if (norm > 0.14) pteroPose = 'up';
        else pteroPose = s.dinoVy > 150 ? 'mid_down' : 'mid_up';
      } else if (activePhase === 'GAME_OVER') {
        pteroPose = 'down';
      } else {
        const cycleIdx = ((Math.floor(s.elapsed * 7.5) % 4) + 4) % 4;
        pteroPose = (['up', 'mid_up', 'mid_down', 'down'] as const)[cycleIdx];
      }
      const eyeMode = s.isDead ? 'dead' : s.blinkTimer < 0 ? 'blink' : 'open';
      const pteroSprite = getPterodactylSprite(
        paletteKeyRef.current,
        paletteRef.current,
        pteroPose,
        eyeMode
      );

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(Math.round(DINO_X), Math.round(s.dinoY));
      ctx.rotate(s.dinoRot);
      // Slight subtle drop shadow directly behind sprite for crisp pop over bright sky/trees
      ctx.drawImage(pteroSprite, -PTERO_ANCHOR_X, -PTERO_ANCHOR_Y, PTERO_WIDTH, PTERO_HEIGHT);
      ctx.restore();

      // Floating score popups
      for (const pop of s.popups) {
        const a = clamp(pop.life / pop.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0B0B0E';
        ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      // READY prompt directly on open canvas sky (clear of dino)
      if (activePhase === 'READY') {
        ctx.save();
        ctx.font = '700 22px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(11, 11, 14, 0.72)';
        ctx.fillText('Нажмите Пробел или кликните, чтобы взлететь!', CANVAS_W / 2 + 1.5, 110 + 1.5);
        ctx.fillStyle = '#FDE68A';
        ctx.fillText('Нажмите Пробел или кликните, чтобы взлететь!', CANVAS_W / 2, 110);
        ctx.restore();
      }

      // Brief impact flash
      if (s.flashAlpha > 0) {
        ctx.fillStyle = `rgba(255, 240, 220, ${s.flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [finishRun, spawnPillar]);

  const bestScore = Math.max(progress.best_score, lastResult?.best_score ?? 0, score);
  const rewardPreview = calculateMiniGameReward(score, config, progress.earned_today);

  return (
    <div className="rounded-xl border border-white/15 bg-[#12131A]/85 backdrop-blur-md overflow-hidden">
      {/* Unobtrusive Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-[#0B0B0E]/65">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
          <div className="flex items-center gap-1.5" title="Очки">
            <Star className="w-3.5 h-3.5 text-[#F5F3EE]/85" aria-label="Очки" />
            <span className="font-mono text-base font-bold tabular-nums text-[#F5F3EE]">
              {score.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex items-center gap-1.5" title="Деревья">
            <TreePine className="w-3.5 h-3.5 text-[#4ADE80]" aria-label="Деревья" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#E5E1D8]">
              {gatesPassed}
            </span>
          </div>
          <div className="flex items-center gap-1.5" title="Янтарь">
            <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#FDE68A]">
              {ambersCollected}
            </span>
          </div>
          <div className="flex items-center gap-1.5" title="Рекорд">
            <Trophy className="w-3.5 h-3.5 text-[#D4A853]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#D4A853]">
              {bestScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex items-center gap-1.5" title="Награда">
            <Coins className="w-3.5 h-3.5 text-[#34D399]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#34D399]">
              +{rewardPreview.coins_awarded} Е
            </span>
          </div>
        </div>
      </div>

      {/* Canvas Play Area */}
      <div className="relative w-full aspect-[5/3] bg-[#0B0B0E] select-none touch-none">
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            if (phase === 'READY' || phase === 'PLAYING') {
              e.preventDefault();
              performFlap();
            }
          }}
          className="block w-full h-full cursor-pointer [image-rendering:pixelated]"
        />

        {/* Title Menu Overlay */}
        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0B0E]/68 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#14141B]/95 p-6 text-center shadow-2xl space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/30 text-[#D4A853] mx-auto">
                <Feather className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                  Флаппи Дино
                </h2>
                <p className="mt-1.5 text-sm text-[#A9A49A]">
                  Пролетайте птеродактилем между древними деревьями (+10 очков) и собирайте золотой янтарь (+5 очков).
                </p>
              </div>
              <div className="text-xs text-[#9A968E] border-y border-white/[0.08] py-2.5">
                Пробел / ↑ / W / клик по полю — взмах крыльями
              </div>
              <button
                type="button"
                disabled={isStarting || !config.enabled}
                onClick={() => void startNewRun()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#D4A853] hover:bg-[#E0B96A] disabled:opacity-50 text-[#0B0B0E] font-semibold text-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {isStarting ? 'Запуск...' : 'Начать полёт'}
              </button>
            </div>
          </div>
        )}

        {/* Game Over Overlay */}
        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0B0E]/72 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#14141B]/95 p-6 text-center shadow-2xl space-y-4">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#F59E0B] font-semibold">
                  Полёт окончен
                </p>
                <h3 className="mt-1 font-display text-2xl font-semibold text-[#F5F3EE]">
                  {score.toLocaleString('ru-RU')} очков
                </h3>
                <p className="mt-1 text-xs text-[#9A968E]">
                  Деревьев пройдено: {gatesPassed} · Янтаря собрано: {ambersCollected}
                </p>
              </div>

              {isSubmitting ? (
                <p className="text-sm text-[#A9A49A]">Сохраняем результат...</p>
              ) : submitError ? (
                <p className="text-sm text-[#FCA5A5]">{submitError}</p>
              ) : lastResult ? (
                <div className="rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-sm space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#9A968E]">Награда за полёт</span>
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
                {isStarting ? 'Запуск...' : 'Лететь ещё раз'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile / Touch Action Strip */}
      <div className="flex sm:hidden items-center justify-center p-3 border-t border-white/[0.08] bg-[#0B0B0E]/65">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            if (phase === 'READY' || phase === 'PLAYING') {
              performFlap();
            } else if (phase === 'TITLE_MENU') {
              void startNewRun();
            } else if (
              phase === 'GAME_OVER' &&
              !submittingRef.current &&
              !startingRef.current &&
              performance.now() - gameOverAtRef.current > 500
            ) {
              void startNewRun();
            }
          }}
          className="w-full py-3.5 rounded-lg bg-[#D4A853]/20 active:bg-[#D4A853]/35 border border-[#D4A853]/40 text-[#FDE68A] font-semibold text-sm flex items-center justify-center gap-2 touch-none select-none"
        >
          <Feather className="w-4 h-4" />
          Взмах крыльями
        </button>
      </div>
    </div>
  );
}
