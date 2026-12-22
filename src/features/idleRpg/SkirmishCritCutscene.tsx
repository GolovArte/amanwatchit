import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { SkirmishCriticalHitEvent, SkirmishUnit } from '../../idleRpg/skirmishEngine';
import {
  playSkirmishCritImpactSfx,
  playSkirmishCritIntroSfx,
  type SkirmishCritSfxStyle,
} from '../../idleRpg/soundEffects';
import { PixelEnemySprite, PixelHeroSprite, PixelNpcSprite } from './PixelSprites';
import critBgCrimsonEclipse from '../../assets/images/crit_bg_crimson_eclipse_1797768531130.jpg';
import critBgMoltenObsidian from '../../assets/images/crit_bg_molten_obsidian_1797768534125.jpg';
import critBgAstralTempest from '../../assets/images/crit_bg_astral_tempest_1797768533727.jpg';
import critBgVioletPhantom from '../../assets/images/crit_bg_violet_phantom_1797768533659.jpg';
import critBgGlacialAurora from '../../assets/images/crit_bg_glacial_aurora_1797768536271.jpg';
import critBgSolarCathedral from '../../assets/images/crit_bg_solar_cathedral_1797768536884.jpg';

const CRIT_BACKDROP_URLS = [
  critBgCrimsonEclipse,
  critBgMoltenObsidian,
  critBgAstralTempest,
  critBgVioletPhantom,
  critBgGlacialAurora,
  critBgSolarCathedral,
] as const;

let backdropsPreloaded = false;
export function preloadSkirmishCritBackdrops(): void {
  if (backdropsPreloaded || typeof window === 'undefined' || typeof Image === 'undefined') return;
  backdropsPreloaded = true;
  for (const url of CRIT_BACKDROP_URLS) {
    const img = new Image();
    img.src = url;
  }
}

export interface SkirmishCritSceneMeta {
  index: number;
  id: string;
  title: string;
  subtitle: string;
  sfxStyle: SkirmishCritSfxStyle;
  durationMs: number;
  impactMs: number;
  accentHex: string;
  secondaryHex: string;
  bgTop: string;
  bgBottom: string;
  backdropUrl: string;
  backdropFlipX?: boolean;
  backdropFilter?: string;
}

export const SKIRMISH_CRIT_SCENES: readonly SkirmishCritSceneMeta[] = [
  {
    index: 0,
    id: 'iaijutsu_eclipse',
    title: 'Рассечение Затмения',
    subtitle: 'Мгновенный рывок сквозь цель под багровой луной',
    sfxStyle: 'slash',
    durationMs: 2250,
    impactMs: 1080,
    accentHex: '#F43F5E',
    secondaryHex: '#FDE68A',
    bgTop: '#0A0610',
    bgBottom: '#2A0814',
    backdropUrl: critBgCrimsonEclipse,
    backdropFilter: 'brightness(0.88) contrast(1.08)',
  },
  {
    index: 1,
    id: 'meteor_breaker',
    title: 'Нисхождение Метеора',
    subtitle: 'Сокрушительный прыжок с небес и ударный кратер',
    sfxStyle: 'meteor',
    durationMs: 2250,
    impactMs: 1060,
    accentHex: '#F97316',
    secondaryHex: '#FEF08A',
    bgTop: '#140A06',
    bgBottom: '#3B1508',
    backdropUrl: critBgMoltenObsidian,
    backdropFilter: 'brightness(0.86) contrast(1.1)',
  },
  {
    index: 2,
    id: 'tempest_omni_slash',
    title: 'Вихрь Девяти Клинков',
    subtitle: 'Серия молниеносных рассечений со всех сторон',
    sfxStyle: 'flurry',
    durationMs: 2300,
    impactMs: 1180,
    accentHex: '#38BDF8',
    secondaryHex: '#E0F2FE',
    bgTop: '#040B1A',
    bgBottom: '#0C2446',
    backdropUrl: critBgAstralTempest,
    backdropFilter: 'brightness(0.84) contrast(1.1)',
  },
  {
    index: 3,
    id: 'thunder_judgment',
    title: 'Громовой Приговор',
    subtitle: 'Тройной разряд небесной молнии с небес',
    sfxStyle: 'lightning',
    durationMs: 2200,
    impactMs: 980,
    accentHex: '#A78BFA',
    secondaryHex: '#FEF08A',
    bgTop: '#07071A',
    bgBottom: '#1F164A',
    backdropUrl: critBgVioletPhantom,
    backdropFilter: 'brightness(0.86) contrast(1.12)',
  },
  {
    index: 4,
    id: 'crimson_uppercut_dive',
    title: 'Восход Дракона',
    subtitle: 'Подброс в небо и добивающий удар с высоты',
    sfxStyle: 'dragon',
    durationMs: 2300,
    impactMs: 1140,
    accentHex: '#EF4444',
    secondaryHex: '#FBBF24',
    bgTop: '#160508',
    bgBottom: '#431214',
    backdropUrl: critBgCrimsonEclipse,
    backdropFlipX: true,
    backdropFilter: 'hue-rotate(-14deg) saturate(1.22) brightness(0.92) contrast(1.1)',
  },
  {
    index: 5,
    id: 'arcane_nova_beam',
    title: 'Луч Звёздного Распада',
    subtitle: 'Сфокусированный поток астральной энергии',
    sfxStyle: 'beam',
    durationMs: 2250,
    impactMs: 940,
    accentHex: '#22D3EE',
    secondaryHex: '#FDE047',
    bgTop: '#040A18',
    bgBottom: '#0F2544',
    backdropUrl: critBgAstralTempest,
    backdropFlipX: true,
    backdropFilter: 'hue-rotate(-10deg) saturate(1.16) brightness(0.84) contrast(1.12)',
  },
  {
    index: 6,
    id: 'phantom_ambush',
    title: 'Теневой Захват',
    subtitle: 'Двойной фланговый удар теневых копий',
    sfxStyle: 'shadow',
    durationMs: 2250,
    impactMs: 1050,
    accentHex: '#C084FC',
    secondaryHex: '#F472B6',
    bgTop: '#0D0617',
    bgBottom: '#2B1142',
    backdropUrl: critBgVioletPhantom,
    backdropFlipX: true,
    backdropFilter: 'hue-rotate(18deg) saturate(1.18) brightness(0.8) contrast(1.14)',
  },
  {
    index: 7,
    id: 'earthshatter_tremor',
    title: 'Раскол Тверди',
    subtitle: 'Сейсмический разлом и извержение каменных пиков',
    sfxStyle: 'quake',
    durationMs: 2250,
    impactMs: 1020,
    accentHex: '#F59E0B',
    secondaryHex: '#FB923C',
    bgTop: '#150D06',
    bgBottom: '#3D220B',
    backdropUrl: critBgMoltenObsidian,
    backdropFlipX: true,
    backdropFilter: 'hue-rotate(8deg) saturate(1.15) brightness(0.84) contrast(1.14)',
  },
  {
    index: 8,
    id: 'frost_shatter_lance',
    title: 'Хрустальный Пролом',
    subtitle: 'Ледяная призма и пробивающий сквозной выпад',
    sfxStyle: 'frost',
    durationMs: 2250,
    impactMs: 1060,
    accentHex: '#67E8F9',
    secondaryHex: '#FFFFFF',
    bgTop: '#041220',
    bgBottom: '#0E3554',
    backdropUrl: critBgGlacialAurora,
    backdropFilter: 'brightness(0.86) contrast(1.08)',
  },
  {
    index: 9,
    id: 'solar_supernova_finale',
    title: 'Вспышка Элдории',
    subtitle: 'Сияющий перекрёстный удар золотого солнца',
    sfxStyle: 'solar',
    durationMs: 2300,
    impactMs: 1080,
    accentHex: '#FBBF24',
    secondaryHex: '#FFFBEB',
    bgTop: '#120C04',
    bgBottom: '#3A2508',
    backdropUrl: critBgSolarCathedral,
    backdropFilter: 'brightness(0.84) contrast(1.1)',
  },
] as const;

/**
 * Picks the next critical cutscene index (0..9) from a non-repeating shuffle bag.
 */
export function drawNextCritSceneIndex(bag: number[]): number {
  if (bag.length === 0) {
    const fresh = SKIRMISH_CRIT_SCENES.map((s) => s.index);
    for (let i = fresh.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = fresh[i];
      fresh[i] = fresh[j];
      fresh[j] = tmp;
    }
    bag.push(...fresh);
  }
  return bag.pop() ?? 0;
}

interface CutsceneParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  alpha: number;
  color: string;
  shape: 'spark' | 'shard' | 'petal' | 'rock' | 'ring';
}

interface SkirmishCritCutsceneProps {
  sceneIndex: number;
  attacker: SkirmishUnit;
  defender: SkirmishUnit;
  event: SkirmishCriticalHitEvent;
  onComplete: () => void;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const p = clamp01(t);
  return 1 - Math.pow(1 - p, 3);
}

function easeInQuad(t: number): number {
  const p = clamp01(t);
  return p * p;
}

function easeOutExpo(t: number): number {
  const p = clamp01(t);
  return p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function CutsceneUnitSprite({
  unit,
  className,
}: {
  unit: SkirmishUnit;
  className: string;
}) {
  if (unit.spriteKind === 'hero') {
    return (
      <PixelHeroSprite
        classId={unit.classId}
        gender={unit.gender}
        className={className}
      />
    );
  }
  if (unit.spriteKind === 'npc') {
    return (
      <PixelNpcSprite
        spriteKey={unit.spriteKey}
        name={unit.name}
        fallbackClassId={unit.classId}
        fallbackGender={unit.gender}
        className={className}
      />
    );
  }
  return (
    <PixelEnemySprite
      spriteKey={unit.spriteKey}
      name={unit.name}
      className={className}
    />
  );
}

/**
 * Full-arena 2D Critical Hit Cutscene that replaces the battlefield during a critical strike.
 * Dynamically inserts the actual attacking and defending unit sprites into 10 distinct 2D
 * anime/JRPG-choreographed impact scenes with hit-stop, camera trauma, and canvas VFX.
 */
export const SkirmishCritCutscene: React.FC<SkirmishCritCutsceneProps> = ({
  sceneIndex,
  attacker,
  defender,
  event,
  onComplete,
}) => {
  const scene = SKIRMISH_CRIT_SCENES[sceneIndex % SKIRMISH_CRIT_SCENES.length] ?? SKIRMISH_CRIT_SCENES[0];

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const attackerRef = useRef<HTMLDivElement | null>(null);
  const defenderRef = useRef<HTMLDivElement | null>(null);
  const ghost1Ref = useRef<HTMLDivElement | null>(null);
  const ghost2Ref = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);

  const completedRef = useRef(false);
  const impactFiredRef = useRef(false);
  const mountedAtRef = useRef<number>(performance.now());
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [impacted, setImpacted] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

  useEffect(() => {
    setBgFailed(false);
  }, [scene.backdropUrl]);

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  // Allow skip via Space / Enter / Escape after 420ms grace period
  useEffect(() => {
    const skipTimer = window.setTimeout(() => setCanSkip(true), 420);
    const onKeyDown = (e: KeyboardEvent) => {
      if (performance.now() - mountedAtRef.current < 420) return;
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finishOnce();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(skipTimer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  // Play intro sound on mount
  useEffect(() => {
    playSkirmishCritIntroSfx(scene.sfxStyle);
  }, [scene.sfxStyle]);

  // Main 60fps 2D Canvas + Actor Choreography Loop
  useEffect(() => {
    completedRef.current = false;
    impactFiredRef.current = false;
    mountedAtRef.current = performance.now();
    setImpacted(false);

    if (reducedMotion) {
      const impactTimer = window.setTimeout(() => {
        setImpacted(true);
        playSkirmishCritImpactSfx(scene.sfxStyle, event.isFatal);
      }, 360);
      const doneTimer = window.setTimeout(() => {
        finishOnce();
      }, 1350);
      return () => {
        window.clearTimeout(impactTimer);
        window.clearTimeout(doneTimer);
      };
    }

    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = Math.max(640, container.clientWidth || 1000);
    let height = Math.max(420, container.clientHeight || 640);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const resizeCanvas = () => {
      width = Math.max(480, container.clientWidth || 1000);
      height = Math.max(380, container.clientHeight || 640);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Deterministic seeded particles for crisp bursting VFX
    const particles: CutsceneParticle[] = [];
    const spawnBurst = (
      cx: number,
      cy: number,
      count: number,
      colors: string[],
      shape: CutsceneParticle['shape'],
      speedMin = 240,
      speedMax = 960
    ) => {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        particles.push({
          x: cx + (Math.random() - 0.5) * 28,
          y: cy + (Math.random() - 0.5) * 28,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (shape === 'rock' ? 280 : 60),
          size: shape === 'shard' ? 10 + Math.random() * 18 : shape === 'rock' ? 9 + Math.random() * 16 : 4 + Math.random() * 9,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
          alpha: 1,
          color: colors[i % colors.length],
          shape,
        });
      }
    };

    // Pre-generate speedline rays
    const speedLines = Array.from({ length: 42 }, (_, idx) => ({
      angle: (Math.PI * 2 * idx) / 42 + (Math.random() - 0.5) * 0.08,
      inner: 0.22 + Math.random() * 0.24,
      thickness: 1.5 + Math.random() * 4.5,
      speed: 0.8 + Math.random() * 1.4,
      yRatio: Math.random(),
    }));

    // Pre-generate jagged lightning bolts for Scene 3
    const buildLightningPath = (x0: number, y0: number, x1: number, y1: number, jitter: number) => {
      const pts: { x: number; y: number }[] = [{ x: x0, y: y0 }];
      const steps = 11;
      for (let i = 1; i < steps; i += 1) {
        const f = i / steps;
        pts.push({
          x: lerp(x0, x1, f) + (Math.random() - 0.5) * jitter,
          y: lerp(y0, y1, f) + (Math.random() - 0.5) * 14,
        });
      }
      pts.push({ x: x1, y: y1 });
      return pts;
    };
    const bolts = [
      buildLightningPath(width * 0.72, 0, width * 0.72, height * 0.64, 72),
      buildLightningPath(width * 0.64, 0, width * 0.72, height * 0.60, 56),
      buildLightningPath(width * 0.81, 0, width * 0.73, height * 0.62, 62),
    ];

    // Pre-generate 6 omnislash segments for Scene 2
    const omniSlashes = [
      { ax: -0.22, ay: -0.18, bx: 0.22, by: 0.16, t0: 0.44 },
      { ax: 0.24, ay: -0.15, bx: -0.22, by: 0.14, t0: 0.56 },
      { ax: -0.25, ay: 0.02, bx: 0.25, by: -0.04, t0: 0.68 },
      { ax: 0.18, ay: -0.24, bx: -0.16, by: 0.24, t0: 0.79 },
      { ax: -0.20, ay: 0.22, bx: 0.22, by: -0.22, t0: 0.90 },
      { ax: -0.28, ay: -0.24, bx: 0.28, by: 0.24, t0: 1.08 },
    ];

    const startTime = performance.now();
    let prevTime = startTime;
    let burstSpawned = false;
    let rafId = 0;

    const applyActorTransform = (
      el: HTMLDivElement | null,
      xPct: number,
      yPct: number,
      scaleX: number,
      scaleY: number,
      rotDeg: number,
      opacity: number,
      filter: string
    ) => {
      if (!el) return;
      el.style.left = `${xPct}%`;
      el.style.top = `${yPct}%`;
      el.style.opacity = `${clamp01(opacity)}`;
      el.style.transform = `translate3d(-50%, -50%, 0) rotate(${rotDeg.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
      el.style.filter = filter;
    };

    const drawSlashArc = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      outerColor: string,
      coreColor: string,
      thickness: number,
      alpha: number
    ) => {
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = clamp01(alpha);
      ctx.lineCap = 'round';
      ctx.shadowBlur = 24;
      ctx.shadowColor = outerColor;
      ctx.strokeStyle = outerColor;
      ctx.lineWidth = thickness;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.shadowBlur = 10;
      ctx.shadowColor = coreColor;
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = Math.max(2, thickness * 0.4);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    };

    const drawShockwaveRing = (
      cx: number,
      cy: number,
      radius: number,
      color: string,
      lineWidth: number,
      alpha: number,
      yScale = 1
    ) => {
      if (alpha <= 0.01 || radius <= 2) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, yScale);
      ctx.globalAlpha = clamp01(alpha);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.shadowBlur = 18;
      ctx.shadowColor = color;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const drawStarburst = (
      cx: number,
      cy: number,
      rays: number,
      outerR: number,
      innerR: number,
      color: string,
      alpha: number,
      rotation = 0
    ) => {
      if (alpha <= 0.01 || outerR <= 2) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotation);
      ctx.globalAlpha = clamp01(alpha);
      ctx.fillStyle = color;
      ctx.shadowBlur = 28;
      ctx.shadowColor = color;
      ctx.beginPath();
      for (let i = 0; i < rays * 2; i += 1) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (Math.PI * i) / rays;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const rawElapsed = now - startTime;
      const elapsedSec = rawElapsed / 1000;
      const impactSec = scene.impactMs / 1000;

      // Hit-stop freeze window (75ms right at impact for ultra-crunchy anime punch)
      const inHitStop = rawElapsed >= scene.impactMs && rawElapsed <= scene.impactMs + 78;

      if (rawElapsed >= scene.impactMs && !impactFiredRef.current) {
        impactFiredRef.current = true;
        setImpacted(true);
        playSkirmishCritImpactSfx(scene.sfxStyle, event.isFatal);
      }

      const defBaseX = width * 0.72;
      const defBaseY = height * 0.57;
      const atkBaseX = width * 0.25;
      const atkBaseY = height * 0.57;

      // Spawn scene-specific impact burst once
      if (rawElapsed >= scene.impactMs && !burstSpawned) {
        burstSpawned = true;
        const burstMap: Record<number, { count: number; colors: string[]; shape: CutsceneParticle['shape'] }> = {
          0: { count: 44, colors: ['#F43F5E', '#FFF1F2', '#FDE68A', '#9F1239'], shape: 'petal' },
          1: { count: 52, colors: ['#F97316', '#FEF08A', '#78350F', '#EF4444'], shape: 'rock' },
          2: { count: 48, colors: ['#38BDF8', '#FFFFFF', '#BAE6FD', '#0284C7'], shape: 'spark' },
          3: { count: 46, colors: ['#C4B5FD', '#FEF08A', '#FFFFFF', '#7C3AED'], shape: 'spark' },
          4: { count: 48, colors: ['#EF4444', '#FBBF24', '#FEF08A', '#FFFFFF'], shape: 'spark' },
          5: { count: 52, colors: ['#22D3EE', '#FDE047', '#FFFFFF', '#38BDF8'], shape: 'spark' },
          6: { count: 46, colors: ['#C084FC', '#F472B6', '#FFFFFF', '#581C87'], shape: 'shard' },
          7: { count: 50, colors: ['#F59E0B', '#FB923C', '#78350F', '#FEF3C7'], shape: 'rock' },
          8: { count: 54, colors: ['#67E8F9', '#E0F2FE', '#FFFFFF', '#06B6D4'], shape: 'shard' },
          9: { count: 56, colors: ['#FBBF24', '#FFFBEB', '#F59E0B', '#FFFFFF'], shape: 'spark' },
        };
        const cfg = burstMap[scene.index] ?? burstMap[0];
        spawnBurst(defBaseX, defBaseY - 12, cfg.count, cfg.colors, cfg.shape);
      }

      // Clear transparent VFX canvas so the painterly abstract backdrop shines through
      ctx.clearRect(0, 0, width, height);

      // Subtle translucent perspective 2D arena ground anchor beneath actors
      const floorY = height * 0.68;
      ctx.save();
      const floorGrad = ctx.createLinearGradient(0, floorY, 0, height);
      floorGrad.addColorStop(0, `${scene.accentHex}24`);
      floorGrad.addColorStop(0.28, 'rgba(9, 7, 14, 0.56)');
      floorGrad.addColorStop(1, 'rgba(5, 4, 8, 0.86)');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, floorY, width, height - floorY);

      // Horizon energy line
      ctx.strokeStyle = `${scene.accentHex}85`;
      ctx.lineWidth = 2;
      ctx.shadowBlur = 12;
      ctx.shadowColor = scene.accentHex;
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.lineTo(width, floorY);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Subtle perspective floor grid lines
      ctx.strokeStyle = `${scene.accentHex}28`;
      ctx.lineWidth = 1;
      for (let i = -7; i <= 7; i += 1) {
        ctx.beginPath();
        ctx.moveTo(width * 0.5 + i * 44, floorY);
        ctx.lineTo(width * 0.5 + i * 190, height);
        ctx.stroke();
      }
      ctx.restore();

      // Default actor state (percentage coordinates in stage)
      let atkX = 25;
      let atkY = 58;
      let atkScaleX = 1.05;
      let atkScaleY = 1.05;
      let atkRot = 0;
      let atkOpacity = 1;
      let atkFilter = `drop-shadow(0 0 18px ${scene.accentHex})`;

      let defX = 72;
      let defY = 58;
      let defScaleX = -1.05; // Facing left toward attacker
      let defScaleY = 1.05;
      let defRot = 0;
      let defOpacity = 1;
      let defFilter = 'drop-shadow(0 12px 16px rgba(0,0,0,0.75))';

      let g1Opacity = 0;
      let g1X = 25;
      let g1Y = 58;
      let g1ScaleX = 1;
      let g1Rot = 0;

      let g2Opacity = 0;
      let g2X = 72;
      let g2Y = 58;
      let g2ScaleX = -1;
      let g2Rot = 0;

      let camScale = 1.0;
      let camX = 0;
      let camY = 0;
      let flashOpacity = 0;
      let flashColor = '#FFFFFF';
      let invertImpact = false;

      const postImpact = Math.max(0, elapsedSec - impactSec);

      // =========================================================================
      // 10 DISTINCT 2D CRITICAL HIT CHOREOGRAPHIES
      // =========================================================================
      switch (scene.index) {
        // 0: IAIJUTSU ECLIPSE — Crimson moon, blink through target, delayed full-screen rip
        case 0: {
          // Subtle pulsing crimson corona ring complementing the painted eclipse backdrop
          const moonR = Math.min(width, height) * 0.21;
          ctx.save();
          ctx.globalAlpha = 0.55 + Math.sin(elapsedSec * 9) * 0.15;
          ctx.shadowBlur = 32;
          ctx.shadowColor = '#F43F5E';
          ctx.strokeStyle = '#FB7185';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(width * 0.5, height * 0.3, moonR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          if (elapsedSec < 0.55) {
            // Tense crouch charge on left
            const charge = easeOutCubic(elapsedSec / 0.55);
            atkX = lerp(18, 26, charge);
            atkY = 60;
            atkScaleX = 1.15;
            atkScaleY = 0.92;
            atkRot = 8;
            camScale = lerp(1.0, 1.09, charge);
            // Gleaming horizontal blade glint
            const glintR = 40 + Math.sin(elapsedSec * 24) * 14;
            drawStarburst(width * (atkX / 100) + 24, height * 0.54, 4, glintR, 5, '#FDE68A', 0.92);
          } else if (elapsedSec < 0.8) {
            // Supersonic blink dash across entire screen
            const dash = easeOutExpo((elapsedSec - 0.55) / 0.25);
            atkX = lerp(26, 86, dash);
            atkY = 56;
            atkScaleX = 1.45;
            atkScaleY = 0.85;
            atkRot = 14;
            g1Opacity = 0.55 * (1 - dash);
            g1X = lerp(26, 56, dash);
            g1Y = 57;
            g1ScaleX = 1.3;
            drawSlashArc(
              width * 0.14,
              height * 0.57,
              width * lerp(0.28, 0.94, dash),
              height * 0.53,
              '#F43F5E',
              '#FFFFFF',
              22,
              0.95
            );
          } else if (elapsedSec < impactSec) {
            // Eerie sheathe pause on right side before cut erupts!
            atkX = 86;
            atkY = 58;
            atkScaleX = -1.05;
            atkScaleY = 1.05;
            camScale = 1.12;
            // Thin glowing cut line forming across defender
            const build = (elapsedSec - 0.8) / (impactSec - 0.8);
            drawSlashArc(
              width * 0.42,
              height * 0.8,
              width * 0.95,
              height * 0.2,
              '#F43F5E',
              '#FFF1F2',
              4 + build * 10,
              0.5 + build * 0.5
            );
          } else {
            // Explosive delayed tear!
            atkX = 86;
            atkY = 58;
            atkScaleX = -1.08;
            const recoil = easeOutCubic(postImpact / 0.45);
            defX = lerp(72, 61, recoil);
            defY = 58 - Math.sin(clamp01(postImpact / 0.4) * Math.PI) * 7;
            defRot = lerp(0, -18, recoil);
            defScaleX = -1.05;
            camScale = lerp(1.18, 1.04, easeOutCubic(postImpact / 0.7));
            invertImpact = postImpact < 0.095;
            flashOpacity = Math.max(0, 0.85 - postImpact * 2.8);
            flashColor = '#FFF1F2';

            const slashFade = Math.max(0, 1 - postImpact * 1.4);
            drawSlashArc(width * 0.08, height * 0.94, width * 0.98, height * 0.08, '#F43F5E', '#FFFFFF', 44 * slashFade + 6, slashFade);
            drawSlashArc(width * 0.28, height * 0.88, width * 0.92, height * 0.24, '#FDE68A', '#FFFFFF', 18 * slashFade, slashFade * 0.8);
            drawShockwaveRing(defBaseX, defBaseY, 40 + postImpact * 540, '#F43F5E', 8 * slashFade, slashFade);
          }
          break;
        }

        // 1: METEOR BREAKER — Skyward rocket leap & fiery diagonal meteor crater slam
        case 1: {
          // Horizontal fiery speedlines during dive
          if (elapsedSec < 0.48) {
            const leap = easeInQuad(elapsedSec / 0.48);
            atkX = lerp(24, 30, leap);
            atkY = lerp(58, -28, leap);
            atkScaleX = 0.88;
            atkScaleY = 1.38;
            atkRot = -10;
            // Launch flame pillar
            const grad = ctx.createLinearGradient(0, height * 0.68, 0, 0);
            grad.addColorStop(0, 'rgba(249,115,22,0.75)');
            grad.addColorStop(1, 'rgba(254,240,138,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(atkBaseX - 36, 0, 72, height * 0.7);
          } else if (elapsedSec < impactSec) {
            // Meteor plummeting diagonally toward defender!
            const dive = easeInQuad((elapsedSec - 0.48) / (impactSec - 0.48));
            atkX = lerp(18, 67, dive);
            atkY = lerp(-24, 52, dive);
            atkScaleX = 1.25;
            atkScaleY = 1.25;
            atkRot = 36;
            camScale = lerp(1.02, 1.14, dive);
            camY = lerp(-24, 10, dive);

            const mx = width * (atkX / 100);
            const my = height * (atkY / 100);
            // Blazing meteor tail
            drawSlashArc(mx - 220, my - 210, mx + 20, my + 20, '#F97316', '#FEF08A', 56, 0.9);
            drawStarburst(mx + 14, my + 14, 10, 74, 32, '#FEF08A', 0.85, elapsedSec * 12);
          } else {
            // Gigantic ground crater explosion
            const settle = easeOutCubic(postImpact / 0.55);
            atkX = lerp(67, 54, settle);
            atkY = lerp(55, 58, settle);
            atkRot = lerp(24, 0, settle);
            defX = lerp(72, 84, settle);
            defY = 58 - Math.sin(clamp01(postImpact / 0.5) * Math.PI) * 18;
            defRot = lerp(0, 32, settle);
            camScale = lerp(1.22, 1.03, settle);
            invertImpact = postImpact < 0.085;
            flashOpacity = Math.max(0, 0.9 - postImpact * 2.5);
            flashColor = '#FEF08A';

            const fade = Math.max(0, 1 - postImpact * 1.25);
            // Crater ground scorch + magma glow
            ctx.save();
            ctx.globalAlpha = clamp01(fade * 1.2);
            const craterGrad = ctx.createRadialGradient(defBaseX, floorY + 8, 8, defBaseX, floorY + 8, 220);
            craterGrad.addColorStop(0, '#FEF08A');
            craterGrad.addColorStop(0.35, '#F97316');
            craterGrad.addColorStop(1, 'rgba(249,115,22,0)');
            ctx.fillStyle = craterGrad;
            ctx.beginPath();
            ctx.ellipse(defBaseX, floorY + 8, 220, 48, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            drawShockwaveRing(defBaseX, floorY + 4, 30 + postImpact * 580, '#F97316', 14 * fade, fade, 0.34);
            drawShockwaveRing(defBaseX, defBaseY, 20 + postImpact * 440, '#FEF08A', 8 * fade, fade);
            drawStarburst(defBaseX, defBaseY, 12, 170 * fade, 45 * fade, '#F97316', fade * 0.8, postImpact * 2);
          }
          break;
        }

        // 2: TEMPEST OMNI SLASH — 6-angle high-speed zigzag blitz + X-cross star finale
        case 2: {
          // Radial anime speedlines
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
          for (const sl of speedLines) {
            const x1 = defBaseX + Math.cos(sl.angle) * width * sl.inner;
            const y1 = defBaseY + Math.sin(sl.angle) * height * sl.inner;
            const x2 = defBaseX + Math.cos(sl.angle) * width * 0.95;
            const y2 = defBaseY + Math.sin(sl.angle) * height * 0.95;
            ctx.lineWidth = sl.thickness;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
          ctx.restore();

          if (elapsedSec < 0.42) {
            const prep = easeOutCubic(elapsedSec / 0.42);
            atkX = lerp(20, 38, prep);
            atkScaleX = 1.25;
            atkScaleY = 0.92;
            camScale = lerp(1.0, 1.08, prep);
          } else if (elapsedSec < impactSec) {
            // Rapidly darting through 5 surrounding angles leaving clones & glowing cyan slashes
            const phaseIdx = Math.min(4, Math.floor((elapsedSec - 0.42) / 0.145));
            const s = omniSlashes[phaseIdx];
            const prevS = omniSlashes[Math.max(0, phaseIdx - 1)];
            atkX = 72 + s.bx * 100;
            atkY = 56 + s.by * 100;
            atkScaleX = s.bx > 0 ? -1.15 : 1.15;
            atkRot = s.bx > 0 ? -14 : 14;
            g1Opacity = 0.5;
            g1X = 72 + prevS.ax * 100;
            g1Y = 56 + prevS.ay * 100;
            g1ScaleX = prevS.ax > 0 ? -1.05 : 1.05;
            g2Opacity = 0.3;
            g2X = 72 + prevS.bx * 100;
            g2Y = 56 + prevS.by * 100;

            // Defender flinches on every flurry cut
            defX = 72 + Math.sin(elapsedSec * 70) * 1.8;
            defY = 57 + Math.cos(elapsedSec * 60) * 1.4;
            defFilter = 'brightness(1.8) saturate(1.4) drop-shadow(0 0 18px #38BDF8)';
            camScale = 1.12;

            // Draw accumulated slash lattice!
            for (let k = 0; k <= phaseIdx; k += 1) {
              const seg = omniSlashes[k];
              const age = Math.max(0, elapsedSec - seg.t0);
              const a = Math.max(0.25, 1 - age * 1.1);
              drawSlashArc(
                defBaseX + seg.ax * width,
                defBaseY + seg.ay * height,
                defBaseX + seg.bx * width,
                defBaseY + seg.by * height,
                '#38BDF8',
                '#FFFFFF',
                16,
                a
              );
            }
          } else {
            // Finisher gigantic X-cleave!
            const finish = easeOutCubic(postImpact / 0.5);
            atkX = lerp(48, 30, finish);
            atkY = 58;
            atkScaleX = 1.1;
            defX = lerp(72, 84, finish);
            defRot = lerp(0, 22, finish);
            camScale = lerp(1.2, 1.04, finish);
            invertImpact = postImpact < 0.085;
            flashOpacity = Math.max(0, 0.88 - postImpact * 2.7);
            flashColor = '#E0F2FE';

            const fade = Math.max(0, 1 - postImpact * 1.35);
            drawSlashArc(defBaseX - 280, defBaseY - 210, defBaseX + 280, defBaseY + 210, '#38BDF8', '#FFFFFF', 42 * fade + 4, fade);
            drawSlashArc(defBaseX + 280, defBaseY - 210, defBaseX - 280, defBaseY + 210, '#0EA5E9', '#FFFFFF', 36 * fade + 4, fade);
            drawStarburst(defBaseX, defBaseY, 8, 190 * fade, 24 * fade, '#FFFFFF', fade, postImpact * 3);
            drawShockwaveRing(defBaseX, defBaseY, 35 + postImpact * 520, '#38BDF8', 10 * fade, fade);
          }
          break;
        }

        // 3: THUNDER JUDGMENT — Summoned lightning sigil & triple sky-to-ground lightning pillars
        case 3: {
          // Magic lightning sigil spinning under defender
          const sigilAlpha = elapsedSec < impactSec ? easeOutCubic(elapsedSec / 0.5) : Math.max(0, 1 - postImpact * 1.2);
          ctx.save();
          ctx.translate(defBaseX, floorY + 2);
          ctx.scale(1, 0.28);
          ctx.rotate(elapsedSec * 3.5);
          ctx.globalAlpha = sigilAlpha * 0.9;
          ctx.strokeStyle = '#C4B5FD';
          ctx.lineWidth = 4;
          ctx.shadowBlur = 22;
          ctx.shadowColor = '#A78BFA';
          ctx.beginPath();
          ctx.arc(0, 0, 130, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (let i = 0; i < 6; i += 1) {
            const a1 = (Math.PI * 2 * i) / 6;
            const a2 = (Math.PI * 2 * ((i + 2) % 6)) / 6;
            ctx.moveTo(Math.cos(a1) * 124, Math.sin(a1) * 124);
            ctx.lineTo(Math.cos(a2) * 124, Math.sin(a2) * 124);
          }
          ctx.stroke();
          ctx.restore();

          if (elapsedSec < impactSec) {
            const charge = easeOutCubic(elapsedSec / impactSec);
            atkX = lerp(22, 27, charge);
            atkY = lerp(58, 49, charge);
            atkScaleX = 1.12;
            atkScaleY = 1.12;
            atkFilter = 'drop-shadow(0 0 28px #FEF08A) brightness(1.15)';
            camScale = lerp(1.0, 1.1, charge);
            // Sky gathering storm glow above defender
            const stormGrad = ctx.createRadialGradient(defBaseX, 0, 12, defBaseX, 0, 260);
            stormGrad.addColorStop(0, `rgba(254,240,138,${0.7 * charge})`);
            stormGrad.addColorStop(0.5, `rgba(167,139,250,${0.45 * charge})`);
            stormGrad.addColorStop(1, 'rgba(167,139,250,0)');
            ctx.fillStyle = stormGrad;
            ctx.fillRect(0, 0, width, height * 0.55);
          } else {
            atkX = 27;
            atkY = 54;
            const settle = easeOutCubic(postImpact / 0.55);
            defX = 72 + (postImpact < 0.38 ? Math.sin(elapsedSec * 95) * 2.5 : lerp(0, 7, settle));
            defY = 58;
            defRot = postImpact < 0.35 ? Math.sin(elapsedSec * 85) * 9 : lerp(0, 14, settle);
            camScale = lerp(1.18, 1.03, settle);
            invertImpact = postImpact < 0.09;
            flashOpacity = Math.max(0, 0.92 - postImpact * 2.6);
            flashColor = '#FEF08A';

            const boltFade = Math.max(0, 1 - postImpact * 1.45);
            if (boltFade > 0.02) {
              // Central radiant thunder pillar
              ctx.save();
              ctx.globalAlpha = boltFade * 0.65;
              const pilGrad = ctx.createLinearGradient(defBaseX - 90, 0, defBaseX + 90, 0);
              pilGrad.addColorStop(0, 'rgba(167,139,250,0)');
              pilGrad.addColorStop(0.5, '#FFFFFF');
              pilGrad.addColorStop(1, 'rgba(167,139,250,0)');
              ctx.fillStyle = pilGrad;
              ctx.fillRect(defBaseX - 90, 0, 180, floorY + 12);
              ctx.restore();

              // Draw 3 jagged bolts with live jitter
              bolts.forEach((pts, bi) => {
                ctx.save();
                ctx.globalAlpha = boltFade;
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';
                ctx.shadowBlur = 24;
                ctx.shadowColor = bi === 0 ? '#FEF08A' : '#A78BFA';
                ctx.strokeStyle = bi === 0 ? '#FEF08A' : '#C4B5FD';
                ctx.lineWidth = bi === 0 ? 12 : 6;
                ctx.beginPath();
                pts.forEach((pt, pi) => {
                  const jx = pi === 0 || pi === pts.length - 1 ? 0 : Math.sin(elapsedSec * 60 + pi * 7 + bi) * 14;
                  if (pi === 0) ctx.moveTo(pt.x + jx, pt.y);
                  else ctx.lineTo(pt.x + jx, pt.y);
                });
                ctx.stroke();
                ctx.strokeStyle = '#FFFFFF';
                ctx.lineWidth = bi === 0 ? 4.5 : 2;
                ctx.stroke();
                ctx.restore();
              });
            }
            drawShockwaveRing(defBaseX, floorY, 30 + postImpact * 540, '#FEF08A', 10 * boltFade, boltFade, 0.3);
          }
          break;
        }

        // 4: CRIMSON UPPERCUT DIVE — Rising dragon fang launch + midair dive-slam finisher
        case 4: {
          if (elapsedSec < 0.56) {
            // Uppercut dash & launch defender high into the air!
            const up = easeOutCubic(elapsedSec / 0.56);
            atkX = lerp(22, 62, up);
            atkY = lerp(58, 42, up);
            atkRot = lerp(0, -18, up);
            defX = lerp(72, 76, up);
            defY = lerp(58, 22, easeOutCubic(Math.max(0, (elapsedSec - 0.18) / 0.38)));
            defRot = lerp(0, 26, up);
            // Sweeping crimson upward crescent arc
            if (elapsedSec > 0.16) {
              const arcFade = 1 - clamp01((elapsedSec - 0.16) / 0.42);
              ctx.save();
              ctx.globalAlpha = arcFade;
              ctx.strokeStyle = '#EF4444';
              ctx.lineWidth = 26;
              ctx.shadowBlur = 24;
              ctx.shadowColor = '#FBBF24';
              ctx.beginPath();
              ctx.arc(width * 0.58, height * 0.54, 150, -Math.PI * 0.65, Math.PI * 0.18);
              ctx.stroke();
              ctx.restore();
            }
          } else if (elapsedSec < impactSec) {
            // Attacker flash-steps above airborne defender & dives down!
            const dive = easeInQuad((elapsedSec - 0.56) / (impactSec - 0.56));
            g1Opacity = 0.45 * (1 - dive);
            g1X = 62;
            g1Y = 42;
            atkX = lerp(84, 70, dive);
            atkY = lerp(12, 48, dive);
            atkScaleX = -1.2;
            atkRot = -32;
            defX = lerp(76, 72, dive);
            defY = lerp(22, 58, dive);
            defRot = lerp(26, 65, dive);
            camScale = lerp(1.08, 1.18, dive);
            drawSlashArc(width * 0.86, height * 0.08, width * atkX / 100, height * atkY / 100, '#EF4444', '#FBBF24', 34, 0.9);
          } else {
            const settle = easeOutCubic(postImpact / 0.55);
            atkX = lerp(70, 56, settle);
            atkY = lerp(48, 57, settle);
            atkScaleX = 1.1;
            atkRot = 0;
            defX = lerp(72, 82, settle);
            defY = 60;
            defRot = lerp(65, 36, settle);
            camScale = lerp(1.22, 1.04, settle);
            invertImpact = postImpact < 0.09;
            flashOpacity = Math.max(0, 0.88 - postImpact * 2.6);
            flashColor = '#FBBF24';

            const fade = Math.max(0, 1 - postImpact * 1.3);
            drawShockwaveRing(defBaseX, floorY + 2, 35 + postImpact * 600, '#EF4444', 12 * fade, fade, 0.32);
            drawStarburst(defBaseX, defBaseY, 10, 185 * fade, 40 * fade, '#FBBF24', fade, postImpact * 4);
          }
          break;
        }

        // 5: ARCANE NOVA BEAM — Twin rotating magic circles + full-width horizontal plasma hyper-beam
        case 5: {
          const beamOriginX = width * 0.31;
          const beamOriginY = height * 0.54;

          // Concentric astral magic circles in front of attacker
          const ringScale = elapsedSec < impactSec ? easeOutCubic(elapsedSec / impactSec) : Math.max(0, 1 - postImpact * 1.1);
          if (ringScale > 0.02) {
            ctx.save();
            ctx.translate(beamOriginX, beamOriginY);
            ctx.scale(0.42, 1);
            ctx.rotate(elapsedSec * 4.2);
            ctx.globalAlpha = clamp01(ringScale);
            ctx.strokeStyle = '#22D3EE';
            ctx.lineWidth = 4;
            ctx.shadowBlur = 22;
            ctx.shadowColor = '#22D3EE';
            ctx.beginPath();
            ctx.arc(0, 0, 115 * ringScale, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = '#FDE047';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(0, 0, 74 * ringScale, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          if (elapsedSec < impactSec) {
            const charge = easeOutCubic(elapsedSec / impactSec);
            atkX = lerp(24, 21, charge);
            atkY = 55 - Math.sin(elapsedSec * 5) * 1.5;
            atkFilter = 'drop-shadow(0 0 26px #22D3EE) brightness(1.18)';
            camScale = lerp(1.0, 1.09, charge);
            // Compressing energy orb
            const coreR = lerp(8, 42, charge) + Math.sin(elapsedSec * 36) * 4;
            drawStarburst(beamOriginX, beamOriginY, 8, coreR * 1.7, coreR * 0.45, '#FDE047', 0.9, elapsedSec * 6);
          } else {
            // Massive horizontal plasma cannon blasting across the right 70% of the screen!
            atkX = 19;
            atkY = 56;
            const beamFade = Math.max(0, 1 - Math.max(0, postImpact - 0.45) * 1.65);
            const beamHeight = (112 + Math.sin(elapsedSec * 55) * 18) * beamFade;
            defX = lerp(72, 86, easeOutCubic(postImpact / 0.55));
            defY = 56 + Math.sin(elapsedSec * 80) * 1.8 * beamFade;
            defRot = lerp(0, 24, easeOutCubic(postImpact / 0.4));
            camScale = lerp(1.16, 1.04, easeOutCubic(postImpact / 0.6));
            invertImpact = postImpact < 0.08;
            flashOpacity = Math.max(0, 0.82 - postImpact * 2.6);
            flashColor = '#CFFAFE';

            if (beamFade > 0.02) {
              ctx.save();
              ctx.globalAlpha = beamFade;
              const bGrad = ctx.createLinearGradient(0, beamOriginY - beamHeight * 0.65, 0, beamOriginY + beamHeight * 0.65);
              bGrad.addColorStop(0, 'rgba(34,211,238,0)');
              bGrad.addColorStop(0.22, '#22D3EE');
              bGrad.addColorStop(0.5, '#FFFFFF');
              bGrad.addColorStop(0.78, '#FDE047');
              bGrad.addColorStop(1, 'rgba(34,211,238,0)');
              ctx.fillStyle = bGrad;
              ctx.fillRect(beamOriginX, beamOriginY - beamHeight * 0.65, width - beamOriginX + 40, beamHeight * 1.3);
              ctx.restore();

              // Plasma focus rings traveling along beam
              for (let r = 0; r < 4; r += 1) {
                const rx = beamOriginX + ((postImpact * 1400 + r * 190) % (width * 0.72));
                ctx.save();
                ctx.translate(rx, beamOriginY);
                ctx.scale(0.32, 1);
                ctx.strokeStyle = '#FFFFFF';
                ctx.globalAlpha = beamFade * 0.85;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(0, 0, beamHeight * 0.75, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
              }
            }
            drawStarburst(defBaseX + 20, beamOriginY, 10, 155 * beamFade, 42 * beamFade, '#FFFFFF', beamFade, elapsedSec * 9);
          }
          break;
        }

        // 6: PHANTOM AMBUSH — Dissolve into smoke, twin mirror clones pincer-strike from left & right
        case 6: {
          if (elapsedSec < 0.45) {
            const vanish = easeInQuad(elapsedSec / 0.45);
            atkX = 25;
            atkOpacity = 1 - vanish;
            atkScaleX = 1 + vanish * 0.35;
            atkScaleY = 1 - vanish * 0.25;
            atkFilter = 'drop-shadow(0 0 22px #C084FC) hue-rotate(40deg)';
          } else if (elapsedSec < impactSec) {
            // Twin shadow clones appear on BOTH flanks of the defender and close in!
            const pincer = easeInQuad((elapsedSec - 0.45) / (impactSec - 0.45));
            atkOpacity = 0;
            g1Opacity = 0.92;
            g1X = lerp(38, 63, pincer);
            g1Y = 56;
            g1ScaleX = 1.15;
            g1Rot = 14;

            g2Opacity = 0.92;
            g2X = lerp(96, 80, pincer);
            g2Y = 56;
            g2ScaleX = -1.15;
            g2Rot = -14;

            camScale = lerp(1.04, 1.16, pincer);
            // Converging violet blade trails
            drawSlashArc(width * 0.34, height * 0.48, width * g1X / 100, height * 0.56, '#C084FC', '#FFFFFF', 14, 0.85);
            drawSlashArc(width * 0.98, height * 0.48, width * g2X / 100, height * 0.56, '#F472B6', '#FFFFFF', 14, 0.85);
          } else {
            // Shattered stained-glass cross explosion at center!
            const out = easeOutCubic(postImpact / 0.5);
            atkOpacity = 1;
            atkX = lerp(63, 46, out);
            atkY = 58;
            atkScaleX = 1.1;
            g1Opacity = Math.max(0, 0.7 - postImpact * 1.6);
            g1X = lerp(63, 86, out);
            g1Y = 56;
            g2Opacity = Math.max(0, 0.7 - postImpact * 1.6);
            g2X = lerp(80, 56, out);
            g2Y = 56;

            defX = 72;
            defY = 58 - Math.sin(clamp01(postImpact / 0.42) * Math.PI) * 14;
            defRot = Math.sin(postImpact * 26) * 14 * Math.max(0, 1 - postImpact * 1.5);
            camScale = lerp(1.2, 1.03, out);
            invertImpact = postImpact < 0.09;
            flashOpacity = Math.max(0, 0.85 - postImpact * 2.5);
            flashColor = '#F5D0FE';

            const fade = Math.max(0, 1 - postImpact * 1.35);
            drawSlashArc(defBaseX - 240, defBaseY - 190, defBaseX + 240, defBaseY + 190, '#C084FC', '#FFFFFF', 36 * fade + 4, fade);
            drawSlashArc(defBaseX + 240, defBaseY - 190, defBaseX - 240, defBaseY + 190, '#F472B6', '#FFFFFF', 36 * fade + 4, fade);
            drawShockwaveRing(defBaseX, defBaseY, 25 + postImpact * 520, '#C084FC', 10 * fade, fade);
          }
          break;
        }

        // 7: EARTHSHATTER TREMOR — Ground slam sends magma tectonic fissure & basalt spires erupting
        case 7: {
          if (elapsedSec < 0.52) {
            // Attacker leaps slightly and slams earth
            const slam = easeInQuad(elapsedSec / 0.52);
            atkX = 26;
            atkY = 58 - Math.sin(slam * Math.PI) * 14;
            atkRot = lerp(-14, 16, slam);
            camScale = lerp(1.0, 1.07, slam);
          } else if (elapsedSec < impactSec) {
            // Molten seismic fissure races along the floor toward defender!
            const race = easeInQuad((elapsedSec - 0.52) / (impactSec - 0.52));
            atkX = 27;
            atkY = 60;
            atkRot = 10;
            const crackEndX = lerp(width * 0.28, defBaseX + 18, race);
            ctx.save();
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 10;
            ctx.shadowBlur = 24;
            ctx.shadowColor = '#FB923C';
            ctx.beginPath();
            ctx.moveTo(width * 0.28, floorY + 8);
            for (let s = 1; s <= 7; s += 1) {
              const fx = lerp(width * 0.28, crackEndX, s / 7);
              const fy = floorY + 8 + (s % 2 === 0 ? -9 : 11);
              ctx.lineTo(fx, fy);
            }
            ctx.stroke();
            ctx.strokeStyle = '#FEF3C7';
            ctx.lineWidth = 3.5;
            ctx.stroke();
            ctx.restore();
            camY = Math.sin(elapsedSec * 70) * 5;
          } else {
            // Erupting basalt spires & magma pillar under defender!
            atkX = 27;
            atkY = 59;
            const erupt = easeOutCubic(postImpact / 0.45);
            const fade = Math.max(0, 1 - postImpact * 1.15);
            defX = lerp(72, 79, erupt);
            defY = 58 - Math.sin(clamp01(postImpact / 0.55) * Math.PI) * 24;
            defRot = lerp(0, 28, erupt);
            camScale = lerp(1.18, 1.03, erupt);
            invertImpact = postImpact < 0.085;
            flashOpacity = Math.max(0, 0.85 - postImpact * 2.4);
            flashColor = '#FEF3C7';

            // 3 jagged stone spires erupting upward
            const spireH = 290 * easeOutExpo(Math.min(1, postImpact / 0.22)) * Math.max(0.25, fade);
            const spires = [
              { dx: -52, w: 38, h: spireH * 0.78, tilt: -0.18 },
              { dx: 0, w: 54, h: spireH, tilt: 0.02 },
              { dx: 54, w: 40, h: spireH * 0.82, tilt: 0.2 },
            ];
            spires.forEach((sp) => {
              ctx.save();
              ctx.translate(defBaseX + sp.dx, floorY + 14);
              ctx.rotate(sp.tilt);
              ctx.globalAlpha = clamp01(fade * 1.3);
              const g = ctx.createLinearGradient(0, 0, 0, -sp.h);
              g.addColorStop(0, '#F59E0B');
              g.addColorStop(0.45, '#78350F');
              g.addColorStop(1, '#292524');
              ctx.fillStyle = g;
              ctx.strokeStyle = '#FDBA74';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(-sp.w * 0.5, 0);
              ctx.lineTo(0, -sp.h);
              ctx.lineTo(sp.w * 0.5, 0);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            });
            drawShockwaveRing(defBaseX, floorY + 8, 36 + postImpact * 560, '#F59E0B', 11 * fade, fade, 0.3);
          }
          break;
        }

        // 8: FROST SHATTER LANCE — Diamond glacial prison snaps shut, lance impales & shatters
        case 8: {
          if (elapsedSec < impactSec) {
            const freeze = easeOutCubic(Math.min(1, elapsedSec / 0.52));
            // Glacial diamond crystal encasing defender
            ctx.save();
            ctx.translate(defBaseX, defBaseY);
            ctx.globalAlpha = 0.72 * freeze;
            const iceGrad = ctx.createLinearGradient(-85, -135, 85, 135);
            iceGrad.addColorStop(0, 'rgba(224,242,254,0.85)');
            iceGrad.addColorStop(0.5, 'rgba(103,232,249,0.45)');
            iceGrad.addColorStop(1, 'rgba(6,182,212,0.75)');
            ctx.fillStyle = iceGrad;
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 3;
            ctx.shadowBlur = 24;
            ctx.shadowColor = '#67E8F9';
            ctx.beginPath();
            ctx.moveTo(0, -135 * freeze);
            ctx.lineTo(95 * freeze, -18);
            ctx.lineTo(68 * freeze, 118 * freeze);
            ctx.lineTo(-68 * freeze, 118 * freeze);
            ctx.lineTo(-95 * freeze, -18);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            defFilter = 'hue-rotate(155deg) saturate(1.6) brightness(1.18) drop-shadow(0 0 18px #67E8F9)';

            if (elapsedSec < 0.65) {
              atkX = lerp(24, 18, easeOutCubic(elapsedSec / 0.65));
              atkScaleX = 1.12;
              drawStarburst(width * (atkX / 100) + 52, height * 0.56, 6, 48, 12, '#67E8F9', 0.9, elapsedSec * 5);
            } else {
              // Supersonic glacial lance thrust!
              const thrust = easeInQuad((elapsedSec - 0.65) / (impactSec - 0.65));
              atkX = lerp(18, 66, thrust);
              atkScaleX = 1.42;
              atkScaleY = 0.9;
              camScale = lerp(1.04, 1.16, thrust);
              drawSlashArc(width * 0.14, defBaseY, width * (atkX / 100) + 65, defBaseY, '#67E8F9', '#FFFFFF', 28, 0.95);
            }
          } else {
            // Shatter straight through the ice prism!
            const out = easeOutCubic(postImpact / 0.48);
            atkX = lerp(66, 86, out);
            atkY = 58;
            atkScaleX = 1.1;
            defX = lerp(72, 64, out);
            defRot = lerp(0, -24, out);
            camScale = lerp(1.2, 1.04, out);
            invertImpact = postImpact < 0.085;
            flashOpacity = Math.max(0, 0.9 - postImpact * 2.7);
            flashColor = '#ECFEFF';

            const fade = Math.max(0, 1 - postImpact * 1.35);
            drawSlashArc(width * 0.06, defBaseY, width * 0.98, defBaseY, '#67E8F9', '#FFFFFF', 38 * fade + 4, fade);
            drawStarburst(defBaseX, defBaseY, 10, 175 * fade, 28 * fade, '#FFFFFF', fade, postImpact * 2);
            drawShockwaveRing(defBaseX, defBaseY, 30 + postImpact * 540, '#67E8F9', 10 * fade, fade);
          }
          break;
        }

        // 9: SOLAR SUPERNOVA FINALE — Golden cathedral rays, tunnel charge, sovereign radiant cross-burst
        case 9:
        default: {
          // Radial golden tunnel speedlines
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';
          for (const sl of speedLines) {
            const cx = elapsedSec < impactSec ? width * 0.5 : defBaseX;
            const cy = height * 0.52;
            ctx.lineWidth = sl.thickness;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(sl.angle) * width * sl.inner * 0.85, cy + Math.sin(sl.angle) * height * sl.inner * 0.85);
            ctx.lineTo(cx + Math.cos(sl.angle) * width, cy + Math.sin(sl.angle) * height);
            ctx.stroke();
          }
          ctx.restore();

          if (elapsedSec < 0.58) {
            // Sovereign golden halo ignition
            const ign = easeOutCubic(elapsedSec / 0.58);
            atkX = lerp(24, 30, ign);
            atkScaleX = 1.15;
            atkScaleY = 1.15;
            atkFilter = 'drop-shadow(0 0 32px #FBBF24) brightness(1.22)';
            camScale = lerp(1.0, 1.12, ign);
            drawShockwaveRing(width * (atkX / 100), height * 0.56, 36 + ign * 90, '#FBBF24', 5, 0.85);
          } else if (elapsedSec < impactSec) {
            const rush = easeInQuad((elapsedSec - 0.58) / (impactSec - 0.58));
            atkX = lerp(30, 62, rush);
            atkScaleX = 1.32;
            atkScaleY = 0.96;
            atkRot = 12;
            atkFilter = 'drop-shadow(0 0 36px #FFFBEB) brightness(1.3)';
            camScale = lerp(1.12, 1.2, rush);
            g1Opacity = 0.48;
            g1X = lerp(24, 48, rush);
            g1Y = 58;
            drawSlashArc(width * 0.16, height * 0.58, width * (atkX / 100), height * 0.56, '#FBBF24', '#FFFBEB', 32, 0.92);
          } else {
            const out = easeOutCubic(postImpact / 0.55);
            atkX = lerp(62, 48, out);
            atkY = 58;
            atkScaleX = 1.12;
            defX = lerp(72, 85, out);
            defY = 58 - Math.sin(clamp01(postImpact / 0.45) * Math.PI) * 12;
            defRot = lerp(0, 24, out);
            camScale = lerp(1.24, 1.04, out);
            invertImpact = postImpact < 0.1;
            flashOpacity = Math.max(0, 0.95 - postImpact * 2.5);
            flashColor = '#FFFBEB';

            const fade = Math.max(0, 1 - postImpact * 1.25);
            // Monumental radiant golden cross-burst
            drawSlashArc(defBaseX - 380, defBaseY, defBaseX + 380, defBaseY, '#FBBF24', '#FFFFFF', 46 * fade + 6, fade);
            drawSlashArc(defBaseX, defBaseY - 300, defBaseX, defBaseY + 300, '#F59E0B', '#FFFFFF', 46 * fade + 6, fade);
            drawStarburst(defBaseX, defBaseY, 12, 230 * fade, 44 * fade, '#FFFBEB', fade, postImpact * 1.8);
            drawShockwaveRing(defBaseX, defBaseY, 35 + postImpact * 620, '#FBBF24', 12 * fade, fade);
            drawShockwaveRing(defBaseX, defBaseY, 15 + postImpact * 390, '#FFFFFF', 6 * fade, fade);
          }
          break;
        }
      }

      // Impact white-flash silhouette on defender right after hit
      if (postImpact > 0 && postImpact < 0.28) {
        defFilter = `brightness(3.2) contrast(1.5) drop-shadow(0 0 28px ${scene.accentHex})`;
      } else if (postImpact >= 0.28) {
        defFilter = event.isFatal
          ? `grayscale(0.55) brightness(0.82) drop-shadow(0 0 16px ${scene.accentHex})`
          : `drop-shadow(0 0 18px ${scene.accentHex})`;
      }

      // Update & draw canvas particles
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        if (!inHitStop) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.95;
          p.vy += (p.shape === 'rock' ? 980 : p.shape === 'petal' ? 160 : 320) * dt;
          p.rot += p.vrot * dt;
          p.alpha -= dt * (p.shape === 'petal' ? 0.85 : 1.15);
        }
        if (p.alpha <= 0.01) {
          particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = clamp01(p.alpha);
        ctx.fillStyle = p.color;
        if (p.shape === 'shard') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.55, 0);
          ctx.lineTo(0, p.size * 0.85);
          ctx.lineTo(-p.size * 0.55, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'petal') {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.2, p.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'rock') {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.85);
        } else {
          ctx.shadowBlur = 10;
          ctx.shadowColor = p.color;
          ctx.fillRect(-p.size * 1.5, -p.size * 0.28, p.size * 3, p.size * 0.56);
        }
        ctx.restore();
      }

      // Trauma camera shake on impact
      let shakeX = 0;
      let shakeY = 0;
      if (postImpact > 0 && postImpact < 0.42) {
        const mag = (1 - postImpact / 0.42) * 18;
        shakeX = (Math.random() * 2 - 1) * mag;
        shakeY = (Math.random() * 2 - 1) * mag;
      }

      if (cameraRef.current) {
        cameraRef.current.style.transform = `translate3d(${(camX + shakeX).toFixed(1)}px, ${(camY + shakeY).toFixed(1)}px, 0) scale(${camScale.toFixed(3)})`;
        cameraRef.current.style.filter = invertImpact ? 'invert(1) contrast(1.85)' : '';
      }

      applyActorTransform(attackerRef.current, atkX, atkY, atkScaleX, atkScaleY, atkRot, atkOpacity, atkFilter);
      applyActorTransform(defenderRef.current, defX, defY, defScaleX, defScaleY, defRot, defOpacity, defFilter);
      applyActorTransform(
        ghost1Ref.current,
        g1X,
        g1Y,
        g1ScaleX,
        1.05,
        g1Rot,
        g1Opacity,
        `brightness(1.4) drop-shadow(0 0 18px ${scene.accentHex})`
      );
      applyActorTransform(
        ghost2Ref.current,
        g2X,
        g2Y,
        g2ScaleX,
        1.05,
        g2Rot,
        g2Opacity,
        `brightness(1.4) drop-shadow(0 0 18px ${scene.secondaryHex})`
      );

      if (flashRef.current) {
        flashRef.current.style.opacity = `${clamp01(flashOpacity).toFixed(3)}`;
        flashRef.current.style.backgroundColor = flashColor;
      }

      if (rawElapsed >= scene.durationMs) {
        finishOnce();
        return;
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [event.isFatal, reducedMotion, scene]);

  const hpPctBefore = Math.max(0, Math.min(100, (event.targetHpBefore / Math.max(1, event.targetMaxHp)) * 100));
  const hpPctAfter = Math.max(0, Math.min(100, (event.targetHpAfter / Math.max(1, event.targetMaxHp)) * 100));

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={`Критический удар: ${scene.title}`}
      onClick={() => {
        if (canSkip) finishOnce();
      }}
      className="absolute inset-0 z-40 overflow-hidden bg-[#07060B] select-none cursor-pointer"
    >
      {/* CAMERA-SHAKABLE 2D CUTSCENE STAGE */}
      <div
        ref={cameraRef}
        className="absolute inset-0 will-change-transform"
        style={{
          background: `linear-gradient(180deg, ${scene.bgTop} 0%, ${scene.bgBottom} 68%, #07060B 100%)`,
        }}
      >
        {/* Painterly Abstract Generated Backdrop with Resilient Fallback & Atmospheric Scrim */}
        {!bgFailed && (
          <img
            src={scene.backdropUrl}
            alt={`Абстрактный фон критического удара: ${scene.title}`}
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setBgFailed(true)}
            className="pointer-events-none absolute inset-0 w-full h-full object-cover select-none"
            style={{
              transform: scene.backdropFlipX ? 'scale(-1.06, 1.06)' : 'scale(1.06)',
              filter: scene.backdropFilter,
            }}
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 50% 48%, rgba(7,6,11,0.06) 15%, rgba(7,6,11,0.52) 100%)',
          }}
        />

        {/* 2D Canvas Slash / Lightning / Beam / Crater / Shard VFX */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Dynamic Attacker Afterimage Ghost 1 */}
        <div
          ref={ghost1Ref}
          aria-hidden="true"
          className="pointer-events-none absolute opacity-0 will-change-transform"
          style={{ left: '25%', top: '58%' }}
        >
          <CutsceneUnitSprite
            unit={attacker}
            className="w-36 h-36 sm:w-48 sm:h-48 md:w-56 md:h-56"
          />
        </div>

        {/* Dynamic Attacker Afterimage Ghost 2 */}
        <div
          ref={ghost2Ref}
          aria-hidden="true"
          className="pointer-events-none absolute opacity-0 will-change-transform"
          style={{ left: '72%', top: '58%' }}
        >
          <CutsceneUnitSprite
            unit={attacker}
            className="w-36 h-36 sm:w-48 sm:h-48 md:w-56 md:h-56"
          />
        </div>

        {/* DYNAMIC DEFENDER ACTOR */}
        <div
          ref={defenderRef}
          className="pointer-events-none absolute will-change-transform z-10"
          style={{
            left: '72%',
            top: '58%',
            transform: 'translate3d(-50%, -50%, 0) scale(-1.05, 1.05)',
          }}
        >
          <CutsceneUnitSprite
            unit={defender}
            className="w-40 h-40 sm:w-52 sm:h-52 md:w-60 md:h-60"
          />
        </div>

        {/* DYNAMIC ATTACKER ACTOR */}
        <div
          ref={attackerRef}
          className="pointer-events-none absolute will-change-transform z-20"
          style={{
            left: '25%',
            top: '58%',
            transform: 'translate3d(-50%, -50%, 0) scale(1.05, 1.05)',
          }}
        >
          <CutsceneUnitSprite
            unit={attacker}
            className="w-40 h-40 sm:w-52 sm:h-52 md:w-60 md:h-60"
          />
        </div>
      </div>

      {/* ANIME IMPACT FLASH OVERLAY */}
      <div
        ref={flashRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-30 opacity-0"
      />

      {/* TOP CINEMA LETTERBOX BAR + ATTACKER CUT-IN TITLE */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-40 h-20 sm:h-24 bg-gradient-to-b from-black via-black/92 to-transparent px-5 sm:px-8 pt-3.5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] sm:text-xs font-mono tracking-[0.2em] uppercase">
            <span style={{ color: scene.accentHex }} className="font-extrabold">
              КРИТИЧЕСКИЙ УДАР
            </span>
            <span aria-hidden="true" className="text-white/35">
              /
            </span>
            <span className="text-white/75 truncate">
              {attacker.name} · «{event.skillName}»
            </span>
          </div>
          <h2 className="mt-0.5 font-display text-xl sm:text-3xl font-bold text-white tracking-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            {scene.title}
          </h2>
        </div>

        <div className="hidden sm:flex flex-col items-end text-right shrink-0">
          <span className="text-[11px] font-mono text-white/60">
            Сцена {scene.index + 1} / {SKIRMISH_CRIT_SCENES.length}
          </span>
          <span className="text-xs text-white/80 max-w-[260px] truncate">
            {scene.subtitle}
          </span>
        </div>
      </div>

      {/* MASSIVE KINETIC DAMAGE CALLOUT ON IMPACT */}
      {impacted && (
        <div
          className="pointer-events-none absolute right-[8%] sm:right-[14%] top-[24%] sm:top-[22%] z-40 flex flex-col items-end"
          style={{
            animation: 'watch-carousel-rise-up 240ms cubic-bezier(0.16, 1, 0.3, 1) both',
          }}
        >
          <span
            className="font-mono text-xs sm:text-sm font-black tracking-[0.22em] uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
            style={{ color: scene.secondaryHex }}
          >
            {event.isFatal ? 'СОКРУШЕНО!' : 'КРИТ ×1.65'}
          </span>
          <span
            className="font-mono text-5xl sm:text-7xl font-black tabular-nums leading-none tracking-tight text-white"
            style={{
              textShadow: `0 4px 0 rgba(0,0,0,0.9), 0 0 28px ${scene.accentHex}`,
            }}
          >
            -{event.damage}
          </span>
        </div>
      )}

      {/* BOTTOM CINEMA LETTERBOX BAR: DYNAMIC ATTACKER VS DEFENDER HP DROP */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 h-22 sm:h-24 bg-gradient-to-t from-black via-black/92 to-transparent px-5 sm:px-8 pb-4 flex items-end justify-between gap-4">
        {/* Attacker Plate */}
        <div className="min-w-0 flex flex-col">
          <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/55">
            Атакующий
          </span>
          <span className="text-sm sm:text-base font-bold text-white truncate max-w-[220px]">
            {attacker.name}
          </span>
        </div>

        {/* Defender Plate + Live HP Drop Bar */}
        <div className="flex-1 max-w-md flex flex-col items-end">
          <div className="w-full flex items-baseline justify-between gap-2 mb-1">
            <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/55 truncate">
              Цель · {defender.name}
            </span>
            <span className="font-mono text-xs font-bold tabular-nums text-white">
              {impacted ? event.targetHpAfter : event.targetHpBefore} / {event.targetMaxHp} HP
            </span>
          </div>
          <div className="w-full h-2.5 rounded-sm bg-white/15 overflow-hidden border border-white/20">
            <div
              className="h-full transition-[width] duration-500 ease-out"
              style={{
                width: `${impacted ? hpPctAfter : hpPctBefore}%`,
                backgroundColor: event.side === 'player' ? '#F43F5E' : '#F59E0B',
              }}
            />
          </div>
        </div>

        {/* Skip hint */}
        <div className="hidden md:flex items-center shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (canSkip) finishOnce();
            }}
            className={`pointer-events-auto px-3 py-1.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-medium text-white/85 transition-opacity cursor-pointer whitespace-nowrap ${
              canSkip ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            Пропустить · Space
          </button>
        </div>
      </div>
    </div>
  );
};
