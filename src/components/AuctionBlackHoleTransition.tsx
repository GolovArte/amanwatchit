import { useEffect, useRef } from 'react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { playBlackHoleTransitionSound, readWheelSoundMuted } from '../utils/wheelAudio';

interface AuctionBlackHoleTransitionProps {
  active: boolean;
  onRevealModal: () => void;
  onComplete: () => void;
}

interface FallingCloneItem {
  el: HTMLElement;
  originX: number;
  originY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  // Phase 1: gravity fall to bottom floor
  fallDelayMs: number;
  gravity: number;
  driftX: number;
  hopVy: number;
  fallSpin: number;
  floorY: number;
  bounceFactor: number;
  // Phase 3: vortex suction into central black hole
  suckStartMs: number;
  suckDurationMs: number;
  spiralTurns: number;
  spiralDir: number;
}

interface VortexSpark {
  angle: number;
  radius: number;
  speed: number;
  angVel: number;
  size: number;
  hue: 'gold' | 'violet' | 'white';
  seed: number;
}

interface StarPoint {
  x: number;
  y: number;
  r: number;
  twinklePhase: number;
  alpha: number;
}

// Timeline choreography (ms)
const BH_OPEN_START_MS = 680;
const BH_OPEN_FULL_MS = 1220;
const SUCK_WINDOW_START_MS = 960;
const SUCK_WINDOW_END_MS = 2200;
const REVEAL_MODAL_MS = 2240;
const TOTAL_DURATION_MS = 3060;

const REDUCED_MOTION_REVEAL_MS = 140;
const REDUCED_MOTION_TOTAL_MS = 320;

const MAX_CLONES = 46;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function easeOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - (1 - u) * (1 - u) * (1 - u);
}

function easeInCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u;
}

function easeInOutQuad(t: number): number {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}

function easeOutBack(t: number): number {
  const u = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

/** Picks visually meaningful, non-overlapping DOM blocks currently visible in the viewport. */
function collectFallingTargets(viewW: number, viewH: number): HTMLElement[] {
  const root = document.querySelector('#root');
  if (!root) return [];

  const candidates = new Set<HTMLElement>();

  // Gather visible cards, buttons, headings, table rows, nav links, and form controls
  const selectors = [
    'header a',
    'header button',
    'header h1',
    'main h1',
    'main h2',
    'main h3',
    'main p',
    'main button',
    'main input',
    'main select',
    'main label',
    'main img',
    'main canvas',
    'main tr',
    'main [class*="rounded-xl"]',
    'main [class*="rounded-lg"]',
  ];

  // Prioritize visible inner elements so individual UI pieces tumble separately
  const preferNodes = Array.from(root.querySelectorAll<HTMLElement>(selectors.join(',')));

  const isVisible = (el: HTMLElement): boolean => {
    if (el.closest('[data-black-hole-overlay="true"]')) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 18 || rect.height < 14) return false;
    if (rect.bottom < -40 || rect.top > viewH + 40) return false;
    if (rect.right < -40 || rect.left > viewW + 40) return false;
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.08) {
      return false;
    }
    return true;
  };

  // Pick compact leaf-like elements first (avoid grabbing the entire giant page wrapper)
  const leafish = preferNodes.filter((el) => {
    if (!isVisible(el)) return false;
    const rect = el.getBoundingClientRect();
    const areaRatio = (rect.width * rect.height) / (viewW * viewH);
    // Skip huge container wrappers covering most of the screen
    if (areaRatio > 0.32) return false;
    // Always keep canvas elements (live wheel!) and buttons/cards
    const tag = el.tagName.toLowerCase();
    if (tag === 'canvas' || tag === 'button' || tag === 'img' || tag === 'h1' || tag === 'h2') {
      return true;
    }
    // Skip paragraphs nested inside a button or card we might already want
    if (tag === 'label' && el.querySelector('input')) return false;
    return true;
  });

  // Sort smaller-to-medium elements first so we get rich debris instead of just 3 big boxes
  leafish.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const tagA = a.tagName.toLowerCase();
    const tagB = b.tagName.toLowerCase();
    const boostA = tagA === 'canvas' || tagA === 'button' || tagA === 'h1' || tagA === 'h2' ? -50000 : 0;
    const boostB = tagB === 'canvas' || tagB === 'button' || tagB === 'h1' || tagB === 'h2' ? -50000 : 0;
    return ra.width * ra.height + boostA - (rb.width * rb.height + boostB);
  });

  for (const el of leafish) {
    if (candidates.size >= MAX_CLONES) break;
    // Avoid nesting: skip if an ancestor or descendant is already picked
    let overlapsTree = false;
    for (const existing of candidates) {
      if (existing.contains(el) || el.contains(existing)) {
        overlapsTree = true;
        break;
      }
    }
    if (overlapsTree) continue;
    candidates.add(el);
  }

  return Array.from(candidates);
}

/** Clones an element with key computed styles & live canvas pixels so it detaches cleanly. */
function buildDetachedClone(source: HTMLElement, rect: DOMRect): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  const cs = window.getComputedStyle(source);

  // Strip IDs & interactivity so clones never collide with real DOM nodes
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  clone.querySelectorAll('button, input, select, textarea, a').forEach((node) => {
    (node as HTMLElement).setAttribute('tabindex', '-1');
  });

  // Copy pixels for <canvas> nodes (e.g. live auction wheel!)
  const sourceCanvases =
    source.tagName.toLowerCase() === 'canvas'
      ? [source as HTMLCanvasElement]
      : Array.from(source.querySelectorAll('canvas'));
  const cloneCanvases =
    clone.tagName.toLowerCase() === 'canvas'
      ? [clone as HTMLCanvasElement]
      : Array.from(clone.querySelectorAll('canvas'));

  sourceCanvases.forEach((srcCanvas, idx) => {
    const dstCanvas = cloneCanvases[idx];
    if (!dstCanvas || srcCanvas.width === 0 || srcCanvas.height === 0) return;
    dstCanvas.width = srcCanvas.width;
    dstCanvas.height = srcCanvas.height;
    const dstCtx = dstCanvas.getContext('2d');
    if (dstCtx) {
      try {
        dstCtx.drawImage(srcCanvas, 0, 0);
      } catch {
        // Ignore tainted canvas errors
      }
    }
  });

  // Wrapper pinned at exact viewport coordinates for GPU-only transform animation
  const wrap = document.createElement('div');
  wrap.style.position = 'fixed';
  wrap.style.left = `${rect.left}px`;
  wrap.style.top = `${rect.top}px`;
  wrap.style.width = `${rect.width}px`;
  wrap.style.height = `${rect.height}px`;
  wrap.style.margin = '0';
  wrap.style.pointerEvents = 'none';
  wrap.style.transformOrigin = '50% 50%';
  wrap.style.willChange = 'transform, opacity';
  wrap.style.boxSizing = 'border-box';
  wrap.style.overflow = 'hidden';

  // Copy key visual computed properties onto the cloned root so it stays faithful detached
  clone.style.margin = '0';
  clone.style.width = '100%';
  clone.style.height = '100%';
  clone.style.boxSizing = 'border-box';
  clone.style.color = cs.color;
  clone.style.backgroundColor = cs.backgroundColor;
  clone.style.backgroundImage = cs.backgroundImage;
  clone.style.borderRadius = cs.borderRadius;
  clone.style.borderTopWidth = cs.borderTopWidth;
  clone.style.borderRightWidth = cs.borderRightWidth;
  clone.style.borderBottomWidth = cs.borderBottomWidth;
  clone.style.borderLeftWidth = cs.borderLeftWidth;
  clone.style.borderTopStyle = cs.borderTopStyle;
  clone.style.borderRightStyle = cs.borderRightStyle;
  clone.style.borderBottomStyle = cs.borderBottomStyle;
  clone.style.borderLeftStyle = cs.borderLeftStyle;
  clone.style.borderTopColor = cs.borderTopColor;
  clone.style.borderRightColor = cs.borderRightColor;
  clone.style.borderBottomColor = cs.borderBottomColor;
  clone.style.borderLeftColor = cs.borderLeftColor;
  clone.style.boxShadow = cs.boxShadow;
  clone.style.fontFamily = cs.fontFamily;
  clone.style.fontSize = cs.fontSize;
  clone.style.fontWeight = cs.fontWeight;
  clone.style.lineHeight = cs.lineHeight;
  clone.style.letterSpacing = cs.letterSpacing;
  clone.style.textAlign = cs.textAlign;
  clone.style.padding = cs.padding;
  clone.style.display = cs.display === 'none' ? 'block' : cs.display;
  clone.style.alignItems = cs.alignItems;
  clone.style.justifyContent = cs.justifyContent;
  clone.style.gap = cs.gap;
  clone.style.transition = 'none';
  clone.style.animation = 'none';
  clone.style.pointerEvents = 'none';

  // Ensure table row clones render cleanly inside a div wrapper
  if (source.tagName.toLowerCase() === 'tr') {
    wrap.style.backgroundColor = cs.backgroundColor || '#141419';
    wrap.style.borderBottom = cs.borderBottom || '1px solid rgba(255,255,255,0.08)';
    wrap.style.display = 'flex';
    wrap.style.alignItems = 'center';
    wrap.style.gap = '12px';
    wrap.style.padding = '6px 12px';
    wrap.style.fontSize = cs.fontSize;
    wrap.style.color = cs.color;
    const text = (source.textContent ?? '').trim().slice(0, 120);
    wrap.textContent = text;
    return wrap;
  }

  wrap.appendChild(clone);
  return wrap;
}

export function AuctionBlackHoleTransition({
  active,
  onRevealModal,
  onComplete,
}: AuctionBlackHoleTransitionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clonesLayerRef = useRef<HTMLDivElement | null>(null);
  const onRevealRef = useRef(onRevealModal);
  const onCompleteRef = useRef(onComplete);

  useBodyScrollLock(active);

  useEffect(() => {
    onRevealRef.current = onRevealModal;
    onCompleteRef.current = onComplete;
  }, [onRevealModal, onComplete]);

  useEffect(() => {
    if (!active) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    playBlackHoleTransitionSound(readWheelSoundMuted());

    if (prefersReduced) {
      const revealTimer = window.setTimeout(() => {
        onRevealRef.current();
      }, REDUCED_MOTION_REVEAL_MS);
      const completeTimer = window.setTimeout(() => {
        onCompleteRef.current();
      }, REDUCED_MOTION_TOTAL_MS);
      return () => {
        window.clearTimeout(revealTimer);
        window.clearTimeout(completeTimer);
      };
    }

    const canvas = canvasRef.current;
    const clonesLayer = clonesLayerRef.current;
    if (!canvas || !clonesLayer) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const viewCx = width * 0.5;
    const viewCy = height * 0.5;
    const maxRadius = Math.hypot(viewCx, viewCy);
    const bhBaseRadius = clamp(Math.min(width, height) * 0.125, 62, 118);

    // 1. Capture live page DOM elements as detached falling clones
    clonesLayer.innerHTML = '';
    const targets = collectFallingTargets(width, height);
    const fallingItems: FallingCloneItem[] = [];

    targets.forEach((srcEl, idx) => {
      const rect = srcEl.getBoundingClientRect();
      const cloneWrap = buildDetachedClone(srcEl, rect);
      clonesLayer.appendChild(cloneWrap);

      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      // Lower elements drop first slightly for a visceral cascading collapse
      const heightRatio = clamp(1 - cy / Math.max(height, 1), 0, 1);
      const fallDelayMs = heightRatio * 145 + (idx % 5) * 18 + Math.random() * 45;
      const floorMargin = clamp(rect.height * 0.35, 16, 48);
      const floorY = height - floorMargin - (idx % 6) * 8;

      const suckProgressOrder = Math.hypot(cx - viewCx, cy - viewCy) / Math.max(maxRadius, 1);
      const suckStartMs =
        SUCK_WINDOW_START_MS +
        suckProgressOrder * 340 +
        (idx / Math.max(targets.length, 1)) * 280;
      const suckDurationMs = 560 + Math.random() * 240;

      fallingItems.push({
        el: cloneWrap,
        originX: rect.left,
        originY: rect.top,
        width: rect.width,
        height: rect.height,
        cx,
        cy,
        fallDelayMs,
        gravity: 2500 + Math.random() * 900,
        driftX: (Math.random() - 0.5) * 140,
        hopVy: -85 - Math.random() * 140,
        fallSpin: (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 52),
        floorY,
        bounceFactor: 0.24 + Math.random() * 0.16,
        suckStartMs,
        suckDurationMs,
        spiralTurns: 1.15 + Math.random() * 0.9,
        spiralDir: Math.random() < 0.5 ? 1 : -1,
      });
    });

    // 2. Build ambient cosmic stars & accretion disk particles
    const stars: StarPoint[] = Array.from({ length: 110 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.6 + Math.random() * 1.5,
      twinklePhase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.65,
    }));

    const sparks: VortexSpark[] = Array.from({ length: 92 }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      radius: bhBaseRadius * (1.25 + Math.random() * 4.4),
      speed: 220 + Math.random() * 340,
      angVel: (1.5 + Math.random() * 2.2) * (i % 2 === 0 ? 1 : 1),
      size: 1.4 + Math.random() * 2.8,
      hue: i % 5 === 0 ? 'white' : i % 3 === 0 ? 'violet' : 'gold',
      seed: Math.random() * 1000,
    }));

    const startTime = performance.now();
    let revealed = false;
    let rafId = 0;

    const renderFrame = (now: number) => {
      const elapsed = now - startTime;

      if (!revealed && elapsed >= REVEAL_MODAL_MS) {
        revealed = true;
        onRevealRef.current();
      }

      // Compute black hole scale lifecycle
      const openT = clamp((elapsed - BH_OPEN_START_MS) / (BH_OPEN_FULL_MS - BH_OPEN_START_MS), 0, 1);
      const openScale = openT <= 0 ? 0 : easeOutBack(openT);

      // Slight compression right before bursting open the auction modal
      let bhScale = openScale;
      if (elapsed > 2050 && elapsed < REVEAL_MODAL_MS) {
        const shrinkT = (elapsed - 2050) / (REVEAL_MODAL_MS - 2050);
        bhScale *= 1 - 0.16 * easeInCubic(shrinkT);
      } else if (elapsed >= REVEAL_MODAL_MS) {
        const expandT = (elapsed - REVEAL_MODAL_MS) / (TOTAL_DURATION_MS - REVEAL_MODAL_MS);
        bhScale = 1 + easeOutCubic(expandT) * 5.2;
      }

      const bhRadius = Math.max(0, bhBaseRadius * bhScale);
      const voidFadeOut =
        elapsed < REVEAL_MODAL_MS + 140
          ? 1
          : clamp(1 - (elapsed - (REVEAL_MODAL_MS + 140)) / 620, 0, 1);

      // Subtle micro-shake on initial drop and peak suction
      let shakeX = 0;
      let shakeY = 0;
      if (elapsed < 180) {
        const d = 1 - elapsed / 180;
        shakeX = Math.sin(elapsed * 0.25) * 4.5 * d;
        shakeY = Math.cos(elapsed * 0.31) * 3.8 * d;
      } else if (elapsed > 1400 && elapsed < REVEAL_MODAL_MS) {
        const intensity = clamp((elapsed - 1400) / (REVEAL_MODAL_MS - 1400), 0, 1);
        shakeX = Math.sin(elapsed * 0.44) * 3.2 * intensity;
        shakeY = Math.cos(elapsed * 0.39) * 2.8 * intensity;
      }

      // ── Update Falling & Spiraling DOM Clones ──────────────────────────
      for (const item of fallingItems) {
        if (elapsed >= item.suckStartMs + item.suckDurationMs) {
          item.el.style.opacity = '0';
          continue;
        }

        // Compute resting/falling position from Phase 1 kinematics
        const dtFallSec = Math.max(0, (elapsed - item.fallDelayMs) / 1000);
        const freeY = item.cy + item.hopVy * dtFallSec + 0.5 * item.gravity * dtFallSec * dtFallSec;
        let curX = item.cx + item.driftX * Math.min(dtFallSec, 0.9);
        let curY = freeY;
        let rotDeg = item.fallSpin * Math.min(dtFallSec, 0.95);

        // Single realistic bounce off the bottom viewport floor so debris visibly piles up
        if (freeY > item.floorY) {
          const overshoot = freeY - item.floorY;
          const bounceDamp = Math.exp(-dtFallSec * 2.2);
          const bounceOffset = Math.min(overshoot * item.bounceFactor * bounceDamp, 64);
          curY = item.floorY - Math.sin(clamp(overshoot / 120, 0, Math.PI)) * bounceOffset;
          rotDeg = item.fallSpin * 0.95 + Math.sin(overshoot * 0.03) * 6;
        }

        let scaleX = 1;
        let scaleY = 1;
        let opacity = 1;

        // Phase 3: spiral suction + spaghettification stretch into the central black hole
        if (elapsed > item.suckStartMs) {
          const suckT = clamp((elapsed - item.suckStartMs) / item.suckDurationMs, 0, 1);
          const pull = easeInCubic(suckT);
          const angleBase = Math.atan2(curY - viewCy, curX - viewCx);
          const startDist = Math.hypot(curX - viewCx, curY - viewCy);
          const swirlAngle = angleBase + item.spiralDir * item.spiralTurns * Math.PI * 2 * easeInOutQuad(suckT);
          const currentDist = startDist * (1 - pull);

          curX = viewCx + Math.cos(swirlAngle) * currentDist;
          curY = viewCy + Math.sin(swirlAngle) * currentDist;

          // Stretch along the tangent/radial pull as it nears the event horizon
          const stretch = 1 + Math.sin(suckT * Math.PI) * 0.85;
          const shrink = Math.max(0.02, 1 - pull * 0.98);
          scaleX = shrink * stretch;
          scaleY = shrink / Math.max(0.7, Math.sqrt(stretch));
          rotDeg = (swirlAngle * 180) / Math.PI + item.spiralDir * 90 * suckT;
          const horizonFade = clamp((currentDist - bhRadius * 0.48) / Math.max(bhRadius * 0.65, 1), 0, 1);
          opacity = clamp(1 - Math.max(0, suckT - 0.72) / 0.28, 0, 1) * horizonFade;
        }

        const tx = curX - item.cx;
        const ty = curY - item.cy;
        item.el.style.opacity = opacity.toFixed(3);
        item.el.style.transform = `translate3d(${(tx + shakeX).toFixed(1)}px, ${(ty + shakeY).toFixed(1)}px, 0) rotate(${rotDeg.toFixed(1)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
      }

      // ── Render Cosmic Void & Black Hole Canvas ─────────────────────────
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Deep space backdrop covering static page behind falling clones
      ctx.fillStyle = `rgba(5, 5, 10, ${voidFadeOut.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);

      // Starfield slightly bent inward toward the black hole as it opens
      for (const s of stars) {
        const dx = s.x - viewCx;
        const dy = s.y - viewCy;
        const dist = Math.hypot(dx, dy) || 1;
        const warpStrength = bhRadius > 0 ? clamp(1 - dist / maxRadius, 0, 1) * 0.28 * clamp(openT, 0, 1) : 0;
        const wx = s.x - dx * warpStrength;
        const wy = s.y - dy * warpStrength;
        const twinkle = 0.75 + 0.25 * Math.sin(elapsed * 0.004 + s.twinklePhase);
        ctx.fillStyle = `rgba(235, 228, 255, ${(s.alpha * twinkle * voidFadeOut).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(wx, wy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (bhRadius > 1 && voidFadeOut > 0.01) {
        ctx.save();
        ctx.translate(viewCx + shakeX, viewCy + shakeY);

        // Gravitational shockwave ring when the black hole first rips open
        if (elapsed > BH_OPEN_START_MS && elapsed < BH_OPEN_START_MS + 680) {
          const shockT = easeOutCubic((elapsed - BH_OPEN_START_MS) / 680);
          const shockR = bhBaseRadius * (0.4 + shockT * 4.8);
          ctx.beginPath();
          ctx.arc(0, 0, shockR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(212, 168, 83, ${((1 - shockT) * 0.58).toFixed(3)})`;
          ctx.lineWidth = (1 - shockT) * 5 + 1;
          ctx.stroke();
        }

        // Broad cosmic violet-gold lensing nebula behind accretion disk
        const nebulaGrad = ctx.createRadialGradient(0, 0, bhRadius * 0.7, 0, 0, bhRadius * 4.4);
        nebulaGrad.addColorStop(0, `rgba(255, 200, 102, ${(0.34 * voidFadeOut).toFixed(3)})`);
        nebulaGrad.addColorStop(0.28, `rgba(147, 51, 234, ${(0.24 * voidFadeOut).toFixed(3)})`);
        nebulaGrad.addColorStop(0.62, `rgba(38, 20, 68, ${(0.16 * voidFadeOut).toFixed(3)})`);
        nebulaGrad.addColorStop(1, 'rgba(5, 5, 10, 0)');
        ctx.fillStyle = nebulaGrad;
        ctx.beginPath();
        ctx.arc(0, 0, bhRadius * 4.4, 0, Math.PI * 2);
        ctx.fill();

        // Swirling accretion disk rings (tilted elliptical plasma inspired by Gargantua)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const diskSpin = elapsed * 0.0024;
        ctx.rotate(-0.26);

        for (let ring = 0; ring < 4; ring += 1) {
          const rx = bhRadius * (1.85 + ring * 0.52);
          const ry = bhRadius * (0.42 + ring * 0.14);
          const startAng = diskSpin * (1.4 - ring * 0.22) + ring * 1.4;
          const arcSpan = Math.PI * (1.25 + (ring % 2) * 0.45);
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, startAng, startAng + arcSpan);
          ctx.strokeStyle =
            ring % 2 === 0
              ? `rgba(255, 205, 110, ${((0.68 - ring * 0.12) * voidFadeOut).toFixed(3)})`
              : `rgba(168, 85, 247, ${((0.55 - ring * 0.1) * voidFadeOut).toFixed(3)})`;
          ctx.lineWidth = Math.max(2, bhRadius * (0.18 - ring * 0.03));
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        ctx.restore();

        // Swirling energy sparks spiraling inward during suction window
        if (elapsed > BH_OPEN_START_MS) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const pullTime = (elapsed - BH_OPEN_START_MS) / 1000;
          for (const sp of sparks) {
            const lifeFrac = (pullTime * (sp.speed / 280) + (sp.seed % 1)) % 1;
            const r = bhRadius * (0.95 + (1 - lifeFrac) * 4.2);
            const ang = sp.angle + pullTime * sp.angVel + lifeFrac * 3.8;
            const px = Math.cos(ang) * r;
            const py = Math.sin(ang) * r * 0.72;
            const tx = Math.cos(ang - 0.16) * (r + 14 * (1 - lifeFrac));
            const ty = Math.sin(ang - 0.16) * (r + 14 * (1 - lifeFrac)) * 0.72;
            const spAlpha = Math.sin(lifeFrac * Math.PI) * 0.82 * voidFadeOut;
            if (spAlpha <= 0.02) continue;

            ctx.strokeStyle =
              sp.hue === 'white'
                ? `rgba(255, 250, 240, ${spAlpha.toFixed(3)})`
                : sp.hue === 'violet'
                  ? `rgba(192, 132, 252, ${spAlpha.toFixed(3)})`
                  : `rgba(255, 214, 108, ${spAlpha.toFixed(3)})`;
            ctx.lineWidth = sp.size;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(px, py);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Photon ring (blazing razor-thin bent light halo hugging the event horizon)
        const photonGrad = ctx.createRadialGradient(
          0,
          0,
          bhRadius * 0.88,
          0,
          0,
          bhRadius * 1.48
        );
        photonGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
        photonGrad.addColorStop(0.28, `rgba(255, 248, 224, ${(0.95 * voidFadeOut).toFixed(3)})`);
        photonGrad.addColorStop(0.46, `rgba(229, 180, 78, ${(0.72 * voidFadeOut).toFixed(3)})`);
        photonGrad.addColorStop(0.75, `rgba(139, 92, 246, ${(0.36 * voidFadeOut).toFixed(3)})`);
        photonGrad.addColorStop(1, 'rgba(5, 5, 10, 0)');
        ctx.fillStyle = photonGrad;
        ctx.beginPath();
        ctx.arc(0, 0, bhRadius * 1.48, 0, Math.PI * 2);
        ctx.fill();

        // Pitch-black Event Horizon core
        ctx.fillStyle = '#010103';
        ctx.beginPath();
        ctx.arc(0, 0, bhRadius, 0, Math.PI * 2);
        ctx.fill();

        // Crisp glowing inner rim
        ctx.strokeStyle = `rgba(255, 236, 179, ${(0.88 * voidFadeOut).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, bhRadius, 0, Math.PI * 2);
        ctx.stroke();

        // Emergence white-gold flash as the auction window blooms out from the singularity
        if (elapsed >= REVEAL_MODAL_MS - 120 && elapsed <= REVEAL_MODAL_MS + 480) {
          const flashT = clamp((elapsed - (REVEAL_MODAL_MS - 120)) / 600, 0, 1);
          const flashAlpha = Math.sin(flashT * Math.PI) * 0.72;
          const burstGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, maxRadius * (0.28 + flashT * 0.9));
          burstGrad.addColorStop(0, `rgba(255, 253, 245, ${flashAlpha.toFixed(3)})`);
          burstGrad.addColorStop(0.35, `rgba(212, 168, 83, ${(flashAlpha * 0.65).toFixed(3)})`);
          burstGrad.addColorStop(0.7, `rgba(147, 51, 234, ${(flashAlpha * 0.25).toFixed(3)})`);
          burstGrad.addColorStop(1, 'rgba(5, 5, 10, 0)');
          ctx.fillStyle = burstGrad;
          ctx.fillRect(-viewCx - 20, -viewCy - 20, width + 40, height + 40);
        }

        ctx.restore();
      }

      ctx.restore();

      if (elapsed < TOTAL_DURATION_MS) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        clonesLayer.innerHTML = '';
        onCompleteRef.current();
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      if (clonesLayer) {
        clonesLayer.innerHTML = '';
      }
    };
  }, [active]);

  if (!active) return null;

  return (
    <div
      data-black-hole-overlay="true"
      aria-hidden="true"
      className="fixed inset-0 z-[48] pointer-events-auto select-none overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div
        ref={clonesLayerRef}
        className="fixed inset-0 pointer-events-none overflow-hidden"
      />
    </div>
  );
}
