import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Coins,
  Feather,
  Flag,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  calculateMiniGameReward,
  type MiniGameRunResultDTO,
} from '../../../types';
import type { MiniGameComponentProps } from '../registry';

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

function lerpHex(hexA: string, hexB: string, t: number): string {
  const ct = clamp(t, 0, 1);
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(lerp(ar, br, ct));
  const g = Math.round(lerp(ag, bg, ct));
  const bl = Math.round(lerp(ab, bb, ct));
  return `rgb(${r}, ${g}, ${bl})`;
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
  onSubmitRun,
}: MiniGameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<FlappyAudio | null>(null);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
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

  const palette = SUBWAY_COLOR_MAP[cosmetics?.subway_dino_color ?? 'emerald'] ?? SUBWAY_COLOR_MAP.emerald;
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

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
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        const result = await onSubmitRun({
          session_token: token,
          score: finalScore,
          duration_ms: durationMs,
        });
        setLastResult(result);
      } catch {
        setSubmitError('Не удалось сохранить результат. Попробуйте ещё раз.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [onSubmitRun]
  );

  const startNewRun = useCallback(async () => {
    if (isStarting || !config.enabled) return;
    setIsStarting(true);
    setSubmitError(null);
    try {
      const token = await onStartSession();
      sessionTokenRef.current = token;
      submittedRef.current = false;
      startedAtRef.current = performance.now();
      resetSimulation();
      phaseRef.current = 'READY';
      setPhase('READY');
    } catch {
      // Toast handled by parent
    } finally {
      setIsStarting(false);
    }
  }, [config.enabled, isStarting, onStartSession, resetSimulation]);

  const performFlap = useCallback(() => {
    const currentPhase = phaseRef.current;
    if (currentPhase === 'READY') {
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');
      startedAtRef.current = performance.now();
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

  const handleEarlyFinish = useCallback(() => {
    if (phaseRef.current !== 'PLAYING') return;
    void finishRun(simRef.current.score, false);
  }, [finishRun]);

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
        } else if (phaseRef.current === 'TITLE_MENU' || phaseRef.current === 'GAME_OVER') {
          e.preventDefault();
          void startNewRun();
        }
      } else if (e.code === 'KeyR' && phaseRef.current === 'GAME_OVER') {
        e.preventDefault();
        void startNewRun();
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

    // Pre-render a high-resolution procedural realistic wood-bark texture tile once
    const createWoodBarkTexture = (): HTMLCanvasElement => {
      const texW = 160;
      const texH = 320;
      const off = document.createElement('canvas');
      off.width = texW;
      off.height = texH;
      const tc = off.getContext('2d');
      if (!tc) return off;

      // Deterministic PRNG for repeatable organic bark grain
      let seed = 13379;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      // Rich organic redwood / aged oak base fill
      const base = tc.createLinearGradient(0, 0, texW, 0);
      base.addColorStop(0, '#4E301D');
      base.addColorStop(0.35, '#684127');
      base.addColorStop(0.7, '#54331F');
      base.addColorStop(1, '#4E301D');
      tc.fillStyle = base;
      tc.fillRect(0, 0, texW, texH);

      // Subtle vertical wood-fiber bands
      for (let i = 0; i < 140; i++) {
        const bx = rand() * texW;
        const bw = 0.8 + rand() * 3.2;
        const tone = rand();
        tc.fillStyle =
          tone < 0.35
            ? `rgba(34, 18, 9, ${(0.18 + rand() * 0.25).toFixed(3)})`
            : tone < 0.72
              ? `rgba(128, 84, 52, ${(0.14 + rand() * 0.2).toFixed(3)})`
              : `rgba(176, 126, 84, ${(0.12 + rand() * 0.16).toFixed(3)})`;
        tc.fillRect(bx, 0, bw, texH);
      }

      // Fine wavy fibrous wood grain strands running continuously top-to-bottom
      const knots = [
        { x: 42, y: 74, rx: 11, ry: 18 },
        { x: 118, y: 175, rx: 13, ry: 21 },
        { x: 64, y: 262, rx: 10, ry: 16 },
      ];

      for (let col = 0; col < texW; col += 2.6) {
        const phase = rand() * Math.PI * 2;
        const amp = 1.2 + rand() * 2.2;
        const isDark = rand() < 0.55;
        tc.strokeStyle = isDark
          ? `rgba(26, 13, 6, ${(0.22 + rand() * 0.34).toFixed(3)})`
          : `rgba(184, 136, 92, ${(0.14 + rand() * 0.22).toFixed(3)})`;
        tc.lineWidth = 0.7 + rand() * 1.1;
        tc.beginPath();
        for (let y = 0; y <= texH; y += 8) {
          let x = col + Math.sin((y / texH) * Math.PI * 4 + phase) * amp;
          // Deflect grain naturally around wood knots
          for (const kn of knots) {
            const dx = x - kn.x;
            const dy = y - kn.y;
            const dist = Math.hypot(dx / (kn.rx * 1.7), dy / (kn.ry * 1.6));
            if (dist < 1.25 && dist > 0.05) {
              const push = (1.25 - dist) * (dx >= 0 ? 5.5 : -5.5);
              x += push;
            }
          }
          if (y === 0) tc.moveTo(x, y);
          else tc.lineTo(x, y);
        }
        tc.stroke();
      }

      // Deep craggy bark fissures + raised sunlit ridge plates beside each crack
      for (let f = 0; f < 34; f++) {
        const fx = rand() * texW;
        const fy = rand() * texH;
        const flen = 36 + rand() * 88;
        const drift = (rand() - 0.5) * 10;

        // Raised sunlit bark ridge edge (left of crack)
        tc.strokeStyle = `rgba(196, 148, 102, ${(0.22 + rand() * 0.2).toFixed(3)})`;
        tc.lineWidth = 1.4 + rand() * 1.4;
        tc.beginPath();
        tc.moveTo(fx - 1.6, fy);
        tc.quadraticCurveTo(fx - 1.6 + drift * 0.6, fy + flen * 0.5, fx - 1.6 + drift, fy + flen);
        tc.stroke();

        // Deep dark recessed bark furrow
        tc.strokeStyle = `rgba(16, 8, 4, ${(0.55 + rand() * 0.32).toFixed(3)})`;
        tc.lineWidth = 1.1 + rand() * 1.9;
        tc.beginPath();
        tc.moveTo(fx, fy);
        tc.quadraticCurveTo(fx + drift * 0.6, fy + flen * 0.5, fx + drift, fy + flen);
        tc.stroke();
      }

      // Detailed organic wood knots (concentric dark heartwood whorls + outer rim)
      for (const kn of knots) {
        // Outer raised bark lip
        tc.strokeStyle = 'rgba(182, 134, 90, 0.36)';
        tc.lineWidth = 2.2;
        tc.beginPath();
        tc.ellipse(kn.x - 1, kn.y, kn.rx + 2, kn.ry + 2, 0.06, 0, Math.PI * 2);
        tc.stroke();

        // Dark recessed knot pit
        const kGrad = tc.createRadialGradient(kn.x - 2, kn.y - 2, 1, kn.x, kn.y, kn.ry);
        kGrad.addColorStop(0, '#1A0E07');
        kGrad.addColorStop(0.45, '#3B2214');
        kGrad.addColorStop(0.8, '#5C3822');
        kGrad.addColorStop(1, '#221209');
        tc.fillStyle = kGrad;
        tc.beginPath();
        tc.ellipse(kn.x, kn.y, kn.rx, kn.ry, 0.06, 0, Math.PI * 2);
        tc.fill();

        // Concentric growth whorls inside knot
        for (let r = 0.28; r <= 0.85; r += 0.24) {
          tc.strokeStyle = r < 0.5 ? 'rgba(14, 7, 3, 0.7)' : 'rgba(168, 118, 76, 0.34)';
          tc.lineWidth = 1.1;
          tc.beginPath();
          tc.ellipse(kn.x, kn.y, kn.rx * r, kn.ry * r, 0.06, 0, Math.PI * 2);
          tc.stroke();
        }
      }

      // Subtle horizontal bark lenticels & weathered micro-flakes
      for (let l = 0; l < 48; l++) {
        const lx = rand() * texW;
        const ly = rand() * texH;
        const lw = 4 + rand() * 11;
        tc.fillStyle =
          l % 2 === 0 ? 'rgba(20, 10, 5, 0.34)' : 'rgba(185, 145, 106, 0.2)';
        tc.fillRect(lx, ly, lw, 1.3);
      }

      // Occasional damp forest moss & lichen patches in bark crevices
      for (let m = 0; m < 10; m++) {
        const mx = rand() * texW;
        const my = rand() * texH;
        const mr = 4 + rand() * 8;
        const mGrad = tc.createRadialGradient(mx, my, 1, mx, my, mr);
        mGrad.addColorStop(0, 'rgba(101, 163, 13, 0.38)');
        mGrad.addColorStop(0.6, 'rgba(63, 98, 18, 0.24)');
        mGrad.addColorStop(1, 'rgba(54, 83, 20, 0)');
        tc.fillStyle = mGrad;
        tc.beginPath();
        tc.ellipse(mx, my, mr * 0.75, mr * 1.25, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
        tc.fill();
      }

      return off;
    };

    const woodBarkCanvas = createWoodBarkTexture();

    const drawPterodactyl = (
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      rot: number,
      wingAmt: number,
      isDead: boolean,
      isBlinking: boolean
    ) => {
      const pal = paletteRef.current;
      c.save();
      c.translate(x, y);
      c.rotate(rot);

      // Soft ambient flight shadow
      const shadowGrad = c.createRadialGradient(-2, 18, 2, -2, 18, 22);
      shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.28)');
      shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      c.fillStyle = shadowGrad;
      c.beginPath();
      c.ellipse(-2, 18, 22, 5, 0, 0, Math.PI * 2);
      c.fill();

      // Flap cycle: wingAmt in [0..1] drives dramatic full-stroke wing beats
      const flapLift = 1 - wingAmt * 1.75; // +1 = high upstroke glide, -0.75 = powerful downstroke

      // --- 1. FAR / BACK PTEROSAUR WING (recessed shadow for 3D depth) ---
      c.save();
      c.translate(-1, -4);
      const backTipX = -20 - flapLift * 11;
      const backTipY = -12 - flapLift * 24;
      const backElbowX = -9;
      const backElbowY = -11 - flapLift * 14;

      const backMemGrad = c.createLinearGradient(0, -16, backTipX, backTipY);
      backMemGrad.addColorStop(0, pal.dark);
      backMemGrad.addColorStop(0.65, '#1E293B');
      backMemGrad.addColorStop(1, '#0F172A');
      c.fillStyle = backMemGrad;
      c.beginPath();
      c.moveTo(4, -2);
      c.quadraticCurveTo(backElbowX, backElbowY - 4, backTipX, backTipY);
      c.quadraticCurveTo(backTipX + 9, backTipY + 14, -12, 1);
      c.quadraticCurveTo(-4, 2, 4, 2);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      c.lineWidth = 1.2;
      c.stroke();
      c.restore();

      // --- 2. STREAMLINED TRAILING LEGS & CLAWED FEET ---
      const drawTrailingLeg = (oy: number, color: string) => {
        c.strokeStyle = color;
        c.lineWidth = 2.6;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(-12, 4 + oy);
        c.quadraticCurveTo(-22, 6 + oy, -30, 3 + oy);
        c.stroke();
        // Tiny spread pterosaur toes/claws
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(-30, 3 + oy);
        c.lineTo(-35, 1 + oy);
        c.moveTo(-30, 3 + oy);
        c.lineTo(-35, 4 + oy);
        c.moveTo(-30, 3 + oy);
        c.lineTo(-34, 7 + oy);
        c.stroke();
      };
      drawTrailingLeg(-1.5, pal.dark);
      drawTrailingLeg(1.5, pal.body);

      // Tiny pointed pterodactyl tail stub
      c.fillStyle = pal.dark;
      c.beginPath();
      c.moveTo(-14, 1);
      c.lineTo(-24, -1.5);
      c.lineTo(-15, 5);
      c.closePath();
      c.fill();

      // --- 3. AERODYNAMIC SCULPTED TORSO & CURVED NECK ---
      const bodyGrad = c.createRadialGradient(0, -4, 2, -2, 2, 20);
      bodyGrad.addColorStop(0, '#E2F8B8');
      bodyGrad.addColorStop(0.28, pal.body);
      bodyGrad.addColorStop(0.8, pal.dark);
      bodyGrad.addColorStop(1, '#0F172A');
      c.fillStyle = bodyGrad;
      c.beginPath();
      c.moveTo(-16, 2);
      c.bezierCurveTo(-15, -7, -3, -9, 6, -7);
      c.bezierCurveTo(12, -6, 14, -2, 12, 4);
      c.bezierCurveTo(8, 10, -8, 11, -16, 4);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(10, 14, 12, 0.62)';
      c.lineWidth = 1.3;
      c.stroke();

      // Warm shaded pale chest & throat
      const chestGrad = c.createLinearGradient(0, 0, 8, 10);
      chestGrad.addColorStop(0, '#FFFBEB');
      chestGrad.addColorStop(0.55, pal.belly);
      chestGrad.addColorStop(1, '#B45309');
      c.fillStyle = chestGrad;
      c.beginPath();
      c.ellipse(2, 5.5, 10.5, 4.6, -0.18, 0, Math.PI * 2);
      c.fill();

      // --- 4. ICONIC PTERODACTYL HEAD, BACKWARD CRANIAL CREST & LONG POINTED BEAK ---
      // Swept-back volumetric bony head crest
      const crestGrad = c.createLinearGradient(-15, -24, 14, -9);
      crestGrad.addColorStop(0, '#FEF08A');
      crestGrad.addColorStop(0.32, pal.crest);
      crestGrad.addColorStop(0.78, pal.body);
      crestGrad.addColorStop(1, pal.dark);
      c.fillStyle = crestGrad;
      c.beginPath();
      c.moveTo(15, -13);
      c.bezierCurveTo(4, -20, -10, -24, -21, -21);
      c.bezierCurveTo(-11, -14, -1, -10, 8, -7);
      c.closePath();
      c.fill();

      // Sunlit upper ridge along head crest
      c.strokeStyle = 'rgba(255, 250, 220, 0.55)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(13, -13.5);
      c.quadraticCurveTo(0, -20, -18, -20.5);
      c.stroke();

      c.strokeStyle = 'rgba(15, 12, 10, 0.6)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(15, -13);
      c.bezierCurveTo(4, -20, -10, -24, -21, -21);
      c.bezierCurveTo(-11, -14, -1, -10, 8, -7);
      c.stroke();

      // Cranium & muscular cheek
      const headGrad = c.createRadialGradient(11, -12, 1.5, 12, -9, 11);
      headGrad.addColorStop(0, '#ECFCCB');
      headGrad.addColorStop(0.38, pal.body);
      headGrad.addColorStop(1, pal.dark);
      c.fillStyle = headGrad;
      c.beginPath();
      c.ellipse(11, -9, 8.5, 6.2, -0.15, 0, Math.PI * 2);
      c.fill();

      // Lower pointed mandible (opens slightly on strong flap!)
      const mouthOpen = clamp(wingAmt * 2.6, 0, 2.5);
      const lowerBeakGrad = c.createLinearGradient(15, -8, 36, -3);
      lowerBeakGrad.addColorStop(0, '#D97706');
      lowerBeakGrad.addColorStop(0.7, '#92400E');
      lowerBeakGrad.addColorStop(1, '#451A03');
      c.fillStyle = lowerBeakGrad;
      c.beginPath();
      c.moveTo(14, -6.5);
      c.lineTo(35, -6.5 + mouthOpen * 1.15);
      c.lineTo(14, -3.5 + mouthOpen * 0.45);
      c.closePath();
      c.fill();

      // Dark mouth cavity glint when beak opens
      if (mouthOpen > 0.4) {
        c.fillStyle = '#450A0A';
        c.beginPath();
        c.moveTo(16, -7.2);
        c.lineTo(31, -7.2 + mouthOpen * 0.65);
        c.lineTo(16, -5.8 + mouthOpen * 0.35);
        c.closePath();
        c.fill();
      }

      // Upper sculpted long pointed Pterodactyl Beak
      const upperBeakGrad = c.createLinearGradient(15, -13.5, 38, -7);
      upperBeakGrad.addColorStop(0, '#FEF3C7');
      upperBeakGrad.addColorStop(0.32, '#F59E0B');
      upperBeakGrad.addColorStop(0.82, '#B45309');
      upperBeakGrad.addColorStop(1, '#78350F');
      c.fillStyle = upperBeakGrad;
      c.beginPath();
      c.moveTo(14, -13.2);
      c.quadraticCurveTo(26, -12, 38.5, -8.5);
      c.lineTo(14.5, -6.4);
      c.closePath();
      c.fill();

      // Crisp specular highlight along upper beak ridge
      c.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(16, -12.3);
      c.quadraticCurveTo(25, -11.4, 34, -9.2);
      c.stroke();

      // Slanted aerodynamic nostril on beak
      c.fillStyle = '#451A03';
      c.beginPath();
      c.ellipse(21.5, -9.7, 2.2, 0.9, 0.14, 0, Math.PI * 2);
      c.fill();

      // Outline on beak
      c.strokeStyle = 'rgba(28, 15, 6, 0.72)';
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(14, -13.2);
      c.quadraticCurveTo(26, -12, 38.5, -8.5);
      c.lineTo(14.5, -6.4);
      c.stroke();

      // Glossy Reptile Eye
      const ex = 12.2;
      const ey = -10.2;
      if (isDead) {
        c.strokeStyle = '#FEF2F2';
        c.lineWidth = 2.2;
        c.beginPath();
        c.moveTo(ex - 2.8, ey - 2.8);
        c.lineTo(ex + 2.8, ey + 2.8);
        c.moveTo(ex + 2.8, ey - 2.8);
        c.lineTo(ex - 2.8, ey + 2.8);
        c.stroke();
      } else if (isBlinking) {
        c.strokeStyle = '#0F172A';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(ex - 3.2, ey);
        c.quadraticCurveTo(ex, ey + 1.4, ex + 3.2, ey);
        c.stroke();
      } else {
        c.fillStyle = 'rgba(0, 0, 0, 0.4)';
        c.beginPath();
        c.arc(ex, ey, 4.3, 0, Math.PI * 2);
        c.fill();

        const irisGrad = c.createRadialGradient(ex + 0.5, ey - 0.5, 0.5, ex, ey, 3.6);
        irisGrad.addColorStop(0, '#FEF08A');
        irisGrad.addColorStop(0.55, '#F59E0B');
        irisGrad.addColorStop(1, '#9A3412');
        c.fillStyle = irisGrad;
        c.beginPath();
        c.arc(ex, ey, 3.6, 0, Math.PI * 2);
        c.fill();

        // Sharp vertical predator slit pupil
        c.fillStyle = '#09090B';
        c.beginPath();
        c.ellipse(ex + 0.8, ey, 1.15, 2.5, 0, 0, Math.PI * 2);
        c.fill();

        // Specular catchlight
        c.fillStyle = '#FFFFFF';
        c.beginPath();
        c.arc(ex - 0.8, ey - 1.3, 1.05, 0, Math.PI * 2);
        c.fill();
      }

      // --- 5. DRAMATIC SWEEPING VOLUMETRIC FRONT PTEROSAUR WING ---
      c.save();
      c.translate(-1, 0);
      // Articulated shoulder -> wrist -> sweeping elongated 4th wing-finger tip
      const wristX = 1;
      const wristY = -4 - flapLift * 14;
      const tipX = -26 - Math.abs(flapLift) * 8;
      const tipY = -4 - flapLift * 29;
      const midTrailX = -15;
      const midTrailY = 5 - flapLift * 7;

      // Rich backlit translucent leathery wing membrane (patagium)
      const wingGrad = c.createLinearGradient(wristX, wristY, tipX, tipY + 12);
      wingGrad.addColorStop(0, '#FEF08A');
      wingGrad.addColorStop(0.3, pal.crest);
      wingGrad.addColorStop(0.75, '#C2410C');
      wingGrad.addColorStop(1, '#7C2D12');
      c.fillStyle = wingGrad;
      c.beginPath();
      c.moveTo(2, 0);
      c.quadraticCurveTo(wristX + 2, wristY - 2, wristX, wristY);
      c.quadraticCurveTo((wristX + tipX) * 0.45, (wristY + tipY) * 0.55 - 4, tipX, tipY);
      // Scalloped aerodynamic trailing wing edge
      c.quadraticCurveTo(tipX + 10, (tipY + midTrailY) * 0.55 + 4, midTrailX, midTrailY);
      c.quadraticCurveTo(-7, 7 - flapLift * 2, -10, 5);
      c.closePath();
      c.fill();

      // Subtle translucent membrane veins (actinofibrils) radiating from wrist spar
      c.strokeStyle = 'rgba(124, 45, 18, 0.42)';
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(wristX - 1, wristY + 1);
      c.lineTo(midTrailX, midTrailY);
      c.moveTo((wristX + tipX) * 0.42, (wristY + tipY) * 0.48);
      c.lineTo(midTrailX - 5, midTrailY - flapLift * 4);
      c.moveTo(wristX, wristY + 2);
      c.lineTo(-8, 5);
      c.stroke();

      // Wing membrane outer shadow outline
      c.strokeStyle = 'rgba(20, 10, 6, 0.62)';
      c.lineWidth = 1.25;
      c.beginPath();
      c.moveTo(2, 0);
      c.quadraticCurveTo(wristX + 2, wristY - 2, wristX, wristY);
      c.quadraticCurveTo((wristX + tipX) * 0.45, (wristY + tipY) * 0.55 - 4, tipX, tipY);
      c.quadraticCurveTo(tipX + 10, (tipY + midTrailY) * 0.55 + 4, midTrailX, midTrailY);
      c.quadraticCurveTo(-7, 7 - flapLift * 2, -10, 5);
      c.stroke();

      // Sculpted volumetric wing leading bone arm (humerus -> forearm -> elongated wing finger)
      c.strokeStyle = pal.dark;
      c.lineWidth = 4.2;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(1, 0);
      c.lineTo(wristX, wristY);
      c.quadraticCurveTo((wristX + tipX) * 0.45, (wristY + tipY) * 0.55 - 4, tipX, tipY);
      c.stroke();

      c.strokeStyle = pal.body;
      c.lineWidth = 2.2;
      c.beginPath();
      c.moveTo(1, 0);
      c.lineTo(wristX, wristY);
      c.quadraticCurveTo((wristX + tipX) * 0.45, (wristY + tipY) * 0.55 - 4, tipX + 3, tipY + 1);
      c.stroke();

      // Sunlit highlight on bone edge
      c.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(1, -0.8);
      c.lineTo(wristX, wristY - 0.8);
      c.stroke();

      // Three tiny iconic ivory pterosaur wrist claws!
      c.fillStyle = '#FFFBEB';
      for (let ci = 0; ci < 3; ci++) {
        const ang = -0.35 + ci * 0.34;
        c.beginPath();
        c.moveTo(wristX, wristY);
        c.lineTo(wristX + Math.cos(ang) * 5.2, wristY + Math.sin(ang) * 5.2 - 1.5);
        c.lineTo(wristX + Math.cos(ang + 0.25) * 2.5, wristY + Math.sin(ang + 0.25) * 2.5);
        c.closePath();
        c.fill();
      }

      c.restore();
      c.restore();
    };

    const drawPrehistoricTree = (c: CanvasRenderingContext2D, p: Pillar, time: number) => {
      const topH = Math.max(0, p.gapY - p.gapH / 2);
      const bottomY = p.gapY + p.gapH / 2;
      const bottomH = Math.max(0, PLAYABLE_H - bottomY);
      const crownH = 26;
      const crownExtra = 7;

      const drawTexturedTrunk = (x: number, y: number, w: number, h: number, isTop: boolean) => {
        if (h <= 0) return;

        c.save();
        // Slightly organic trunk path with subtle flared root/canopy base
        const flare = Math.min(10, h * 0.16);
        c.beginPath();
        if (isTop) {
          c.moveTo(x - flare, y);
          c.lineTo(x + w + flare, y);
          c.quadraticCurveTo(x + w + 1, y + Math.min(36, h * 0.45), x + w, y + h);
          c.lineTo(x, y + h);
          c.quadraticCurveTo(x - 1, y + Math.min(36, h * 0.45), x - flare, y);
        } else {
          c.moveTo(x, y);
          c.lineTo(x + w, y);
          c.quadraticCurveTo(x + w + 1, y + h - Math.min(38, h * 0.45), x + w + flare, y + h);
          c.lineTo(x - flare, y + h);
          c.quadraticCurveTo(x - 1, y + h - Math.min(38, h * 0.45), x, y);
        }
        c.closePath();
        c.clip();

        // Tile the high-detail procedural realistic wood-bark canvas with per-tree variation
        const texOffX = (p.id * 43) % 72;
        const texOffY = (p.id * 89) % 160;
        const tileH = woodBarkCanvas.height;
        const drawX = x - flare;
        const drawW = w + flare * 2;
        for (let ty = y - texOffY; ty < y + h; ty += tileH) {
          c.drawImage(
            woodBarkCanvas,
            texOffX,
            0,
            Math.min(woodBarkCanvas.width - texOffX, 88),
            tileH,
            drawX,
            ty,
            drawW,
            tileH
          );
        }

        // 3D Cylindrical Directional Lighting Overlay (warm sunlight left -> deep bark shadow right)
        const cylGrad = c.createLinearGradient(x - flare, y, x + w + flare, y);
        cylGrad.addColorStop(0, 'rgba(255, 224, 175, 0.24)');
        cylGrad.addColorStop(0.18, 'rgba(255, 212, 155, 0.16)');
        cylGrad.addColorStop(0.42, 'rgba(0, 0, 0, 0)');
        cylGrad.addColorStop(0.76, 'rgba(18, 8, 3, 0.48)');
        cylGrad.addColorStop(0.93, 'rgba(10, 4, 2, 0.66)');
        cylGrad.addColorStop(1, 'rgba(65, 42, 24, 0.22)');
        c.fillStyle = cylGrad;
        c.fillRect(drawX, y, drawW, h);

        // Ambient occlusion shadow under crown rim or canopy overhang
        const aoH = Math.min(h, 24);
        const aoGrad = isTop
          ? c.createLinearGradient(x, y + h - aoH, x, y + h)
          : c.createLinearGradient(x, y, x, y + aoH);
        if (isTop) {
          aoGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
          aoGrad.addColorStop(1, 'rgba(10, 5, 2, 0.62)');
          c.fillStyle = aoGrad;
          c.fillRect(drawX, y + h - aoH, drawW, aoH);
        } else {
          aoGrad.addColorStop(0, 'rgba(10, 5, 2, 0.66)');
          aoGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          c.fillStyle = aoGrad;
          c.fillRect(drawX, y, drawW, aoH);
        }

        // Sculpted flared root ridges at the forest floor (bottom tree)
        if (!isTop && h > 34) {
          c.strokeStyle = 'rgba(18, 9, 4, 0.55)';
          c.lineWidth = 2.4;
          c.beginPath();
          c.moveTo(x + w * 0.26, y + h - 26);
          c.quadraticCurveTo(x + w * 0.2, y + h - 8, x + w * 0.08, y + h);
          c.moveTo(x + w * 0.72, y + h - 22);
          c.quadraticCurveTo(x + w * 0.78, y + h - 7, x + w * 0.9, y + h);
          c.stroke();
        }

        c.restore();

        // Crisp organic bark silhouette outline
        c.strokeStyle = '#190E08';
        c.lineWidth = 1.9;
        c.beginPath();
        if (isTop) {
          c.moveTo(x - flare, y);
          c.quadraticCurveTo(x - 1, y + Math.min(36, h * 0.45), x, y + h);
          c.lineTo(x + w, y + h);
          c.quadraticCurveTo(x + w + 1, y + Math.min(36, h * 0.45), x + w + flare, y);
        } else {
          c.moveTo(x - flare, y + h);
          c.quadraticCurveTo(x - 1, y + h - Math.min(38, h * 0.45), x, y);
          c.lineTo(x + w, y);
          c.quadraticCurveTo(x + w + 1, y + h - Math.min(38, h * 0.45), x + w + flare, y + h);
        }
        c.stroke();
      };

      const drawWoodCrownCollar = (
        x: number,
        y: number,
        w: number,
        h: number,
        facingDown: boolean
      ) => {
        c.save();
        // Rounded gnarled bark collar silhouette
        c.beginPath();
        c.roundRect(x, y, w, h, 7);
        c.clip();

        // Fill with realistic bark grain texture
        const texOffX = (p.id * 29 + (facingDown ? 17 : 51)) % 72;
        c.drawImage(woodBarkCanvas, texOffX, 20, 88, 90, x, y, w, h);

        // Cylindrical lighting on timber collar
        const colGrad = c.createLinearGradient(x, y, x + w, y);
        colGrad.addColorStop(0, 'rgba(255, 224, 178, 0.3)');
        colGrad.addColorStop(0.24, 'rgba(255, 212, 160, 0.14)');
        colGrad.addColorStop(0.65, 'rgba(20, 10, 4, 0.35)');
        colGrad.addColorStop(1, 'rgba(12, 6, 3, 0.65)');
        c.fillStyle = colGrad;
        c.fillRect(x, y, w, h);

        // Vertical bevel on timber collar
        const vGrad = c.createLinearGradient(x, y, x, y + h);
        vGrad.addColorStop(0, 'rgba(255, 238, 205, 0.28)');
        vGrad.addColorStop(0.25, 'rgba(0, 0, 0, 0)');
        vGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
        vGrad.addColorStop(1, 'rgba(12, 6, 2, 0.55)');
        c.fillStyle = vGrad;
        c.fillRect(x, y, w, h);

        // Realistic exposed cut heartwood & concentric annual tree rings on the gap-facing rim!
        const ringY = facingDown ? y + h - 4.5 : y + 4.5;
        const ringRx = w * 0.43;
        const ringRy = 4.6;
        const heartGrad = c.createRadialGradient(
          x + w * 0.46,
          ringY,
          2,
          x + w * 0.5,
          ringY,
          ringRx
        );
        heartGrad.addColorStop(0, '#8A5832');
        heartGrad.addColorStop(0.35, '#C48D56');
        heartGrad.addColorStop(0.72, '#E5BC84');
        heartGrad.addColorStop(0.92, '#BA864F');
        heartGrad.addColorStop(1, '#472917');
        c.fillStyle = heartGrad;
        c.beginPath();
        c.ellipse(x + w / 2, ringY, ringRx, ringRy, 0, 0, Math.PI * 2);
        c.fill();

        // Concentric annual growth rings + subtle radial seasoning crack
        for (const frac of [0.28, 0.52, 0.74, 0.9]) {
          c.strokeStyle = 'rgba(84, 46, 22, 0.52)';
          c.lineWidth = 0.85;
          c.beginPath();
          c.ellipse(x + w / 2, ringY, ringRx * frac, ringRy * frac, 0, 0, Math.PI * 2);
          c.stroke();
        }
        c.strokeStyle = 'rgba(42, 22, 10, 0.65)';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x + w / 2, ringY);
        c.lineTo(x + w / 2 + ringRx * 0.75, ringY + 1.2);
        c.stroke();

        c.restore();

        // Lush layered moss cushion & fern fronds along the side edges (never protruding into gap!)
        const mossY = facingDown ? y + 2 : y + h - 2;
        const drawLeafCluster = (lx: number, ly: number, dir: number) => {
          c.save();
          c.translate(lx, ly);
          c.fillStyle = '#1A2E05';
          c.beginPath();
          c.ellipse(dir * 5, 1, 9, 4.5, dir * 0.25, 0, Math.PI * 2);
          c.fill();
          const leafGrad = c.createLinearGradient(0, -4, dir * 10, 4);
          leafGrad.addColorStop(0, '#84CC16');
          leafGrad.addColorStop(0.6, '#4D7C0F');
          leafGrad.addColorStop(1, '#365314');
          c.fillStyle = leafGrad;
          c.beginPath();
          c.ellipse(dir * 4.5, -0.5, 8, 3.6, dir * 0.22, 0, Math.PI * 2);
          c.fill();
          c.restore();
        };
        drawLeafCluster(x + 6, mossY, -1);
        drawLeafCluster(x + w - 6, mossY, 1);

        // Crisp dark bark rim border
        c.strokeStyle = '#1B0F08';
        c.lineWidth = 1.9;
        c.beginPath();
        c.roundRect(x, y, w, h, 7);
        c.stroke();
      };

      // Top hanging giant jungle canopy tree trunk
      if (topH > 0) {
        const shaftH = Math.max(0, topH - crownH);
        drawTexturedTrunk(p.x, 0, PILLAR_WIDTH, shaftH, true);

        // Dense prehistoric leafy canopy clusters framing top ceiling
        if (topH > 22) {
          for (const [fx, fy, fr] of [
            [p.x - 4, 8, 22],
            [p.x + PILLAR_WIDTH * 0.5, 6, 26],
            [p.x + PILLAR_WIDTH + 4, 10, 21],
          ]) {
            const fGrad = c.createRadialGradient(fx - 5, fy - 4, 3, fx, fy, fr);
            fGrad.addColorStop(0, '#65A30D');
            fGrad.addColorStop(0.55, '#365314');
            fGrad.addColorStop(1, '#1A2E05');
            c.fillStyle = fGrad;
            c.beginPath();
            c.arc(fx, fy, fr, 0, Math.PI * 2);
            c.fill();
          }
        }

        // Twisted woody aerial root / vine hugging the upper trunk
        if (shaftH > 32) {
          const sway = Math.sin(time * 2.3 + p.vineSeed) * 3;
          const vineTop = Math.max(0, shaftH - 64);
          const vineBot = shaftH + 2;
          c.strokeStyle = '#3F6212';
          c.lineWidth = 2.4;
          c.beginPath();
          c.moveTo(p.x + 11, vineTop);
          c.quadraticCurveTo(p.x + 2 + sway, (vineTop + vineBot) / 2, p.x + 14 + sway, vineBot);
          c.stroke();
          for (let lv = 0; lv < 4; lv++) {
            const t = 0.2 + lv * 0.22;
            const lx = p.x + 9 + sway * t;
            const ly = lerp(vineTop, vineBot, t);
            c.fillStyle = lv % 2 === 0 ? '#84CC16' : '#4D7C0F';
            c.beginPath();
            c.ellipse(
              lx + (lv % 2 === 0 ? -4.5 : 4.5),
              ly,
              5,
              2.3,
              lv % 2 === 0 ? -0.45 : 0.45,
              0,
              Math.PI * 2
            );
            c.fill();
          }
        }

        drawWoodCrownCollar(p.x - crownExtra, topH - crownH, PILLAR_WIDTH + crownExtra * 2, crownH, true);
      }

      // Bottom towering ancient sequoia / redwood trunk
      if (bottomH > 0) {
        const shaftH = Math.max(0, bottomH - crownH);
        drawTexturedTrunk(p.x, bottomY + crownH, PILLAR_WIDTH, shaftH, false);

        // Small woody side twig with shaded prehistoric leaves sprouting midway on taller trunks
        if (shaftH > 58) {
          const side = p.id % 2 === 0 ? -1 : 1;
          const bx = side < 0 ? p.x + 2 : p.x + PILLAR_WIDTH - 2;
          const by = bottomY + crownH + shaftH * 0.42;
          c.strokeStyle = '#3D2314';
          c.lineWidth = 4;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(bx, by);
          c.quadraticCurveTo(bx + side * 11, by - 5, bx + side * 16, by - 12);
          c.stroke();
          c.strokeStyle = '#7D5031';
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(bx, by - 1);
          c.quadraticCurveTo(bx + side * 10, by - 6, bx + side * 15, by - 12);
          c.stroke();
          // Shaded prehistoric fern leaf cluster on twig
          const lx = bx + side * 16;
          const ly = by - 13;
          const lGrad = c.createRadialGradient(lx - 2, ly - 2, 1, lx, ly, 10);
          lGrad.addColorStop(0, '#A3E635');
          lGrad.addColorStop(0.55, '#4D7C0F');
          lGrad.addColorStop(1, '#1A2E05');
          c.fillStyle = lGrad;
          c.beginPath();
          c.ellipse(lx, ly, 9, 5, side * -0.35, 0, Math.PI * 2);
          c.fill();
        }

        drawWoodCrownCollar(p.x - crownExtra, bottomY, PILLAR_WIDTH + crownExtra * 2, crownH, false);
      }

      // Volumetric Faceted Golden Amber Sap Drop floating between the trees
      if (p.hasAmber && !p.amberCollected) {
        const ax = p.x + PILLAR_WIDTH / 2;
        const ay = p.gapY + p.amberOffsetY + Math.sin(time * 4.2 + p.id) * 6;
        const pulse = 1 + Math.sin(time * 6 + p.id) * 0.08;
        c.save();
        c.translate(ax, ay);
        c.scale(pulse, pulse);

        const halo = c.createRadialGradient(0, 0, 3, 0, 0, 24);
        halo.addColorStop(0, 'rgba(253, 224, 71, 0.7)');
        halo.addColorStop(0.55, 'rgba(245, 158, 11, 0.28)');
        halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
        c.fillStyle = halo;
        c.beginPath();
        c.arc(0, 0, 24, 0, Math.PI * 2);
        c.fill();

        const ambGrad = c.createRadialGradient(-3, -4, 1.5, 0, 2, 14);
        ambGrad.addColorStop(0, '#FEF9C3');
        ambGrad.addColorStop(0.35, '#FBBF24');
        ambGrad.addColorStop(0.75, '#D97706');
        ambGrad.addColorStop(1, '#78350F');
        c.fillStyle = ambGrad;
        c.beginPath();
        c.moveTo(0, -14);
        c.bezierCurveTo(11, -4, 12, 8, 0, 13);
        c.bezierCurveTo(-12, 8, -11, -4, 0, -14);
        c.closePath();
        c.fill();

        c.fillStyle = 'rgba(255, 251, 235, 0.26)';
        c.beginPath();
        c.moveTo(0, -12);
        c.lineTo(5, -1);
        c.lineTo(0, 6);
        c.lineTo(-5, -1);
        c.closePath();
        c.fill();

        c.fillStyle = 'rgba(92, 34, 8, 0.72)';
        c.beginPath();
        c.ellipse(0.5, 2, 2.8, 4.2, 0.25, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = 'rgba(255, 255, 255, 0.9)';
        c.beginPath();
        c.ellipse(-3.8, -3.5, 2, 4.2, -0.35, 0, Math.PI * 2);
        c.fill();

        c.strokeStyle = '#FEF3C7';
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(0, -14);
        c.bezierCurveTo(11, -4, 12, 8, 0, 13);
        c.bezierCurveTo(-12, 8, -11, -4, 0, -14);
        c.stroke();

        c.restore();
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.04, (now - lastTs) / 1000);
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
        s.groundScroll = (s.groundScroll + scrollSpeed * dt) % 64;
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

            // Circle-vs-AABB collision with top and bottom bone pillars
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

      // Dynamic Prehistoric Sky Cycle
      const cycle = (s.gates % 36) / 36;
      let skyTop = '#1E3A5F';
      let skyMid = '#9A4B3C';
      let skyBot = '#F2A65A';
      let nightFactor = 0;

      if (cycle < 0.33) {
        const t = cycle / 0.33;
        skyTop = lerpHex('#173654', '#241B40', t);
        skyMid = lerpHex('#844E46', '#943548', t);
        skyBot = lerpHex('#F7B568', '#E56D3B', t);
        nightFactor = t * 0.25;
      } else if (cycle < 0.66) {
        const t = (cycle - 0.33) / 0.33;
        skyTop = lerpHex('#241B40', '#090E22', t);
        skyMid = lerpHex('#943548', '#1A244A', t);
        skyBot = lerpHex('#E56D3B', '#402B4A', t);
        nightFactor = 0.25 + t * 0.75;
      } else {
        const t = (cycle - 0.66) / 0.34;
        skyTop = lerpHex('#090E22', '#173654', t);
        skyMid = lerpHex('#1A244A', '#844E46', t);
        skyBot = lerpHex('#402B4A', '#F7B568', t);
        nightFactor = 1 - t;
      }

      const skyGrad = ctx.createLinearGradient(0, 0, 0, PLAYABLE_H);
      skyGrad.addColorStop(0, skyTop);
      skyGrad.addColorStop(0.56, skyMid);
      skyGrad.addColorStop(1, skyBot);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, CANVAS_W, PLAYABLE_H);

      // Twinkling stars at dusk & jurassic night
      if (nightFactor > 0.15) {
        for (const st of s.stars) {
          const twinkle = 0.55 + 0.45 * Math.sin(s.elapsed * 2.5 + st.phase);
          ctx.fillStyle = `rgba(255, 248, 220, ${(nightFactor * twinkle * 0.85).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Volumetric Prehistoric Sun / Cratered Moon
      const orbX = 650;
      const orbY = 88;
      const orbGlow = ctx.createRadialGradient(orbX, orbY, 8, orbX, orbY, 92);
      orbGlow.addColorStop(
        0,
        nightFactor > 0.55 ? 'rgba(226, 232, 240, 0.55)' : 'rgba(254, 240, 138, 0.65)'
      );
      orbGlow.addColorStop(
        0.5,
        nightFactor > 0.55 ? 'rgba(148, 163, 184, 0.18)' : 'rgba(251, 146, 60, 0.22)'
      );
      orbGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = orbGlow;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 92, 0, Math.PI * 2);
      ctx.fill();

      const discGrad = ctx.createRadialGradient(orbX - 6, orbY - 6, 2, orbX, orbY, 26);
      if (nightFactor > 0.55) {
        discGrad.addColorStop(0, '#FFFFFF');
        discGrad.addColorStop(0.7, '#E2E8F0');
        discGrad.addColorStop(1, '#94A3B8');
      } else {
        discGrad.addColorStop(0, '#FFFBEB');
        discGrad.addColorStop(0.65, '#FDE047');
        discGrad.addColorStop(1, '#F59E0B');
      }
      ctx.fillStyle = discGrad;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 26, 0, Math.PI * 2);
      ctx.fill();

      // Volumetric lit horizon clouds (slow parallax)
      const cloudShift = (s.volcanoScroll * 0.6) % (CANVAS_W + 240);
      for (const [cx0, cy0, sc] of [
        [140, 76, 1],
        [470, 112, 0.85],
        [790, 68, 1.1],
      ]) {
        const cx = ((cx0 - cloudShift) % (CANVAS_W + 240) + (CANVAS_W + 240)) % (CANVAS_W + 240) - 120;
        const cGrad = ctx.createLinearGradient(cx, cy0 - 20 * sc, cx, cy0 + 14 * sc);
        cGrad.addColorStop(0, nightFactor > 0.55 ? 'rgba(148,163,184,0.22)' : 'rgba(255,247,237,0.42)');
        cGrad.addColorStop(1, nightFactor > 0.55 ? 'rgba(30,41,59,0.18)' : 'rgba(234,88,12,0.18)');
        ctx.fillStyle = cGrad;
        ctx.beginPath();
        ctx.arc(cx, cy0, 22 * sc, 0, Math.PI * 2);
        ctx.arc(cx + 22 * sc, cy0 - 6 * sc, 26 * sc, 0, Math.PI * 2);
        ctx.arc(cx + 46 * sc, cy0, 20 * sc, 0, Math.PI * 2);
        ctx.fill();
      }

      // Volumetric smoke puffs behind volcanoes
      for (const puff of s.smokePuffs) {
        const pGrad = ctx.createRadialGradient(
          puff.x - puff.r * 0.25,
          puff.y - puff.r * 0.25,
          1,
          puff.x,
          puff.y,
          puff.r
        );
        pGrad.addColorStop(0, `rgba(120, 95, 95, ${puff.alpha.toFixed(3)})`);
        pGrad.addColorStop(1, `rgba(38, 30, 36, 0)`);
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sculpted Shaded Prehistoric Volcanoes with Glowing Lava Rivers
      for (const v of s.volcanoes) {
        const vx = ((v.x - s.volcanoScroll) % (CANVAS_W + 280) + (CANVAS_W + 280)) % (CANVAS_W + 280) - 140;
        const baseY = PLAYABLE_H;
        const topY = baseY - v.height;

        // Lit left slope & shadowed right slope for 3D ridge
        const vGrad = ctx.createLinearGradient(vx, topY, vx + v.width, baseY);
        vGrad.addColorStop(0, lerpHex('#6B4449', '#25263B', nightFactor));
        vGrad.addColorStop(0.48, lerpHex('#432A33', '#181829', nightFactor));
        vGrad.addColorStop(1, lerpHex('#24171E', '#0D0E1A', nightFactor));
        ctx.fillStyle = vGrad;
        ctx.beginPath();
        ctx.moveTo(vx, baseY);
        ctx.lineTo(vx + v.width * 0.34, topY + v.height * 0.32);
        ctx.lineTo(vx + v.width * 0.42, topY);
        ctx.lineTo(vx + v.width * 0.58, topY);
        ctx.lineTo(vx + v.width * 0.68, topY + v.height * 0.36);
        ctx.lineTo(vx + v.width, baseY);
        ctx.closePath();
        ctx.fill();

        // Dark shadow ridge on right half of cone
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.beginPath();
        ctx.moveTo(vx + v.width * 0.52, topY);
        ctx.lineTo(vx + v.width * 0.58, topY);
        ctx.lineTo(vx + v.width, baseY);
        ctx.lineTo(vx + v.width * 0.62, baseY);
        ctx.closePath();
        ctx.fill();

        if (v.active) {
          // Crater magma glow bloom
          const craterGlow = ctx.createRadialGradient(
            vx + v.width * 0.5,
            topY,
            3,
            vx + v.width * 0.5,
            topY,
            42
          );
          craterGlow.addColorStop(0, 'rgba(251, 146, 60, 0.65)');
          craterGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
          ctx.fillStyle = craterGlow;
          ctx.beginPath();
          ctx.arc(vx + v.width * 0.5, topY, 42, 0, Math.PI * 2);
          ctx.fill();

          // Glowing lava trickle down slope
          ctx.strokeStyle = '#F97316';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(vx + v.width * 0.5, topY + 1);
          ctx.quadraticCurveTo(vx + v.width * 0.46, topY + 26, vx + v.width * 0.52, topY + 52);
          ctx.stroke();
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      // Distant decorative pterodactyl silhouettes
      ctx.strokeStyle = 'rgba(20, 14, 24, 0.38)';
      ctx.lineWidth = 2;
      for (const pt of s.bgPteros) {
        const flap = Math.sin(pt.phase) * 7 * pt.scale;
        ctx.beginPath();
        ctx.moveTo(pt.x - 14 * pt.scale, pt.y + flap);
        ctx.quadraticCurveTo(pt.x - 5 * pt.scale, pt.y - 4 * pt.scale, pt.x, pt.y);
        ctx.quadraticCurveTo(pt.x + 5 * pt.scale, pt.y - 4 * pt.scale, pt.x + 14 * pt.scale, pt.y + flap);
        ctx.stroke();
      }

      // Layered Midground Canyon Mesas & Prehistoric Cycad Palms
      const mesaGrad = ctx.createLinearGradient(0, PLAYABLE_H - 90, 0, PLAYABLE_H);
      mesaGrad.addColorStop(0, lerpHex('#473035', '#1B1E30', nightFactor));
      mesaGrad.addColorStop(1, lerpHex('#21171A', '#0D0F1A', nightFactor));
      ctx.fillStyle = mesaGrad;
      for (let repeat = 0; repeat < 2; repeat++) {
        const ox = -s.mesaScroll + repeat * CANVAS_W;
        ctx.beginPath();
        ctx.moveTo(ox, PLAYABLE_H);
        ctx.lineTo(ox + 58, PLAYABLE_H - 60);
        ctx.lineTo(ox + 150, PLAYABLE_H - 60);
        ctx.lineTo(ox + 195, PLAYABLE_H - 30);
        ctx.lineTo(ox + 310, PLAYABLE_H - 80);
        ctx.lineTo(ox + 420, PLAYABLE_H - 80);
        ctx.lineTo(ox + 485, PLAYABLE_H - 34);
        ctx.lineTo(ox + 620, PLAYABLE_H - 66);
        ctx.lineTo(ox + 725, PLAYABLE_H - 66);
        ctx.lineTo(ox + CANVAS_W, PLAYABLE_H - 22);
        ctx.lineTo(ox + CANVAS_W, PLAYABLE_H);
        ctx.closePath();
        ctx.fill();

        // Subtle sunlit rim along mesa plateaus
        ctx.strokeStyle =
          nightFactor > 0.55
            ? 'rgba(148, 163, 184, 0.16)'
            : `rgba(253, 186, 116, ${(0.28 * (1 - nightFactor * 0.5)).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ox + 58, PLAYABLE_H - 60);
        ctx.lineTo(ox + 150, PLAYABLE_H - 60);
        ctx.moveTo(ox + 310, PLAYABLE_H - 80);
        ctx.lineTo(ox + 420, PLAYABLE_H - 80);
        ctx.moveTo(ox + 620, PLAYABLE_H - 66);
        ctx.lineTo(ox + 725, PLAYABLE_H - 66);
        ctx.stroke();

        // Silhouetted prehistoric palm / fern trees perched on canyon ledges
        for (const [tx, ty] of [
          [ox + 95, PLAYABLE_H - 60],
          [ox + 365, PLAYABLE_H - 80],
          [ox + 670, PLAYABLE_H - 66],
        ]) {
          ctx.strokeStyle = lerpHex('#291C20', '#0F1220', nightFactor);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.quadraticCurveTo(tx - 3, ty - 14, tx + 2, ty - 24);
          ctx.stroke();
          ctx.lineWidth = 1.8;
          for (const ang of [-2.4, -1.9, -1.2, -0.5, 0.1]) {
            ctx.beginPath();
            ctx.moveTo(tx + 2, ty - 24);
            ctx.quadraticCurveTo(
              tx + 2 + Math.cos(ang) * 10,
              ty - 28 + Math.sin(ang) * 7,
              tx + 2 + Math.cos(ang) * 16,
              ty - 20 + Math.sin(ang) * 10
            );
            ctx.stroke();
          }
        }
      }

      // Draw realistic wood-textured prehistoric trees & floating amber sap
      for (const p of s.pillars) {
        drawPrehistoricTree(ctx, p, s.elapsed);
      }

      // Rich Layered 3D Prehistoric Ground
      const groundGrad = ctx.createLinearGradient(0, PLAYABLE_H, 0, CANVAS_H);
      groundGrad.addColorStop(0, '#6B4735');
      groundGrad.addColorStop(0.28, '#462C20');
      groundGrad.addColorStop(0.7, '#2A1A13');
      groundGrad.addColorStop(1, '#160E0A');
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, PLAYABLE_H, CANVAS_W, GROUND_H);

      // Deep shadow directly below overhanging moss turf
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fillRect(0, PLAYABLE_H + 11, CANVAS_W, 6);

      // Shaded mossy prehistoric turf ledge
      const turfGrad = ctx.createLinearGradient(0, PLAYABLE_H, 0, PLAYABLE_H + 13);
      turfGrad.addColorStop(0, '#A3E635');
      turfGrad.addColorStop(0.32, '#65A30D');
      turfGrad.addColorStop(1, '#365314');
      ctx.fillStyle = turfGrad;
      ctx.fillRect(0, PLAYABLE_H, CANVAS_W, 12);

      // Scrolling 3D grass overhangs, rounded stones & fossilized bones
      for (let gx = -s.groundScroll; gx < CANVAS_W + 64; gx += 64) {
        // Overhanging shaded grass tuft
        ctx.fillStyle = '#4D7C0F';
        ctx.beginPath();
        ctx.moveTo(gx + 6, PLAYABLE_H + 11);
        ctx.quadraticCurveTo(gx + 16, PLAYABLE_H + 22, gx + 26, PLAYABLE_H + 11);
        ctx.closePath();
        ctx.fill();

        // 3D shaded embedded pebble
        const rockGrad = ctx.createRadialGradient(
          gx + 40,
          PLAYABLE_H + 31,
          1,
          gx + 42,
          PLAYABLE_H + 35,
          12
        );
        rockGrad.addColorStop(0, '#9C7E66');
        rockGrad.addColorStop(0.55, '#594233');
        rockGrad.addColorStop(1, '#261A13');
        ctx.fillStyle = rockGrad;
        ctx.beginPath();
        ctx.ellipse(gx + 42, PLAYABLE_H + 35, 11, 6, 0.12, 0, Math.PI * 2);
        ctx.fill();

        // Embedded fossilized spiral ammonite shell
        ctx.strokeStyle = 'rgba(237, 224, 200, 0.28)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(gx + 16, PLAYABLE_H + 46, 7.5, 0, Math.PI * 1.7);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(15, 10, 8, 0.38)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(gx + 16, PLAYABLE_H + 46, 4, 0.3, Math.PI * 1.8);
        ctx.stroke();
      }

      // Particles with soft glow
      for (const pt of s.particles) {
        const a = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Hero Volumetric Pterodactyl
      const wingAmt = activePhase === 'PLAYING' ? Math.sin((s.wingTimer / 0.22) * Math.PI) : s.wingTimer * 4;
      drawPterodactyl(
        ctx,
        DINO_X,
        s.dinoY,
        s.dinoRot,
        wingAmt,
        s.isDead,
        s.blinkTimer < 0
      );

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
          <div className="flex items-center gap-1.5">
            <span className="text-[#9A968E] text-xs uppercase tracking-wider">Очки</span>
            <span className="font-mono text-base font-bold tabular-nums text-[#F5F3EE]">
              {score.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#9A968E] text-xs uppercase tracking-wider">Деревья</span>
            <span className="font-mono text-sm font-semibold tabular-nums text-[#E5E1D8]">
              {gatesPassed}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#FDE68A]">
              {ambersCollected}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-[#D4A853]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#D4A853]">
              {bestScore.toLocaleString('ru-RU')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-[#34D399]" />
            <span className="font-mono text-sm font-semibold tabular-nums text-[#34D399]">
              +{rewardPreview.coins_awarded} Е
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {phase === 'PLAYING' && score > 0 && (
            <button
              type="button"
              onClick={handleEarlyFinish}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#F5F3EE] transition-colors cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5 text-[#D4A853]" />
              Закончить
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            className="p-2 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-[#D7D2C8] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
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
          className="block w-full h-full cursor-pointer"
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
                disabled={isStarting || !config.enabled}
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
            } else if (phase === 'TITLE_MENU' || phase === 'GAME_OVER') {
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
