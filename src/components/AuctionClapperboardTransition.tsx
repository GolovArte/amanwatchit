import { useEffect, useRef } from 'react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { playClapperboardTransitionSound, readWheelSoundMuted } from '../utils/wheelAudio';

interface AuctionClapperboardTransitionProps {
  active: boolean;
  auctionNumber?: number | string | null;
  auctionName?: string;
  roundNumber?: number;
  onRevealModal: () => void;
  onComplete: () => void;
}

interface BlastCloneItem {
  el: HTMLElement;
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  spinDegPerSec: number;
  gravity: number;
  delayMs: number;
}

interface ClapSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  lifeMs: number;
  isGold: boolean;
}

// Timeline choreography (ms)
const ENTER_END_MS = 520;
const ANTICIPATION_END_MS = 790;
const CLAP_IMPACT_MS = 880;
const EXIT_BOARD_START_MS = 1180;
const REVEAL_MODAL_MS = 1480;
const TOTAL_DURATION_MS = 2380;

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

function easeOutBack(t: number): number {
  const u = clamp(t, 0, 1);
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

function collectBlastTargets(viewW: number, viewH: number): HTMLElement[] {
  const root = document.querySelector('#root');
  if (!root) return [];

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

  const nodes = Array.from(root.querySelectorAll<HTMLElement>(selectors.join(',')));

  const isVisible = (el: HTMLElement): boolean => {
    if (el.closest('[data-clapperboard-overlay="true"]')) return false;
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

  const leafish = nodes.filter((el) => {
    if (!isVisible(el)) return false;
    const rect = el.getBoundingClientRect();
    const areaRatio = (rect.width * rect.height) / (viewW * viewH);
    if (areaRatio > 0.32) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'label' && el.querySelector('input')) return false;
    return true;
  });

  leafish.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const tagA = a.tagName.toLowerCase();
    const tagB = b.tagName.toLowerCase();
    const boostA = tagA === 'canvas' || tagA === 'button' || tagA === 'h1' || tagA === 'h2' ? -50000 : 0;
    const boostB = tagB === 'canvas' || tagB === 'button' || tagB === 'h1' || tagB === 'h2' ? -50000 : 0;
    return ra.width * ra.height + boostA - (rb.width * rb.height + boostB);
  });

  const picked = new Set<HTMLElement>();
  for (const el of leafish) {
    if (picked.size >= MAX_CLONES) break;
    let overlaps = false;
    for (const existing of picked) {
      if (existing.contains(el) || el.contains(existing)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    picked.add(el);
  }

  return Array.from(picked);
}

function buildDetachedClone(source: HTMLElement, rect: DOMRect): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  const cs = window.getComputedStyle(source);

  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  clone.querySelectorAll('button, input, select, textarea, a').forEach((node) => {
    (node as HTMLElement).setAttribute('tabindex', '-1');
  });

  // Preserve live canvas rendering (e.g. auction wheel!)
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
        // Ignore tainted canvas
      }
    }
  });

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

  if (source.tagName.toLowerCase() === 'tr') {
    wrap.style.backgroundColor = cs.backgroundColor || '#141419';
    wrap.style.borderBottom = cs.borderBottom || '1px solid rgba(255,255,255,0.08)';
    wrap.style.display = 'flex';
    wrap.style.alignItems = 'center';
    wrap.style.gap = '12px';
    wrap.style.padding = '6px 12px';
    wrap.style.fontSize = cs.fontSize;
    wrap.style.color = cs.color;
    wrap.textContent = (source.textContent ?? '').trim().slice(0, 120);
    return wrap;
  }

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

  wrap.appendChild(clone);
  return wrap;
}

export function AuctionClapperboardTransition({
  active,
  auctionNumber,
  auctionName = 'Аукцион',
  roundNumber = 1,
  onRevealModal,
  onComplete,
}: AuctionClapperboardTransitionProps) {
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const clonesLayerRef = useRef<HTMLDivElement | null>(null);
  const boardWrapRef = useRef<HTMLDivElement | null>(null);
  const topArmRef = useRef<HTMLDivElement | null>(null);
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

    playClapperboardTransitionSound(readWheelSoundMuted());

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

    const canvas = fxCanvasRef.current;
    const clonesLayer = clonesLayerRef.current;
    const boardWrap = boardWrapRef.current;
    const topArm = topArmRef.current;
    if (!canvas || !clonesLayer || !boardWrap || !topArm) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const viewCx = width * 0.5;
    const viewCy = height * 0.5;

    // 1. Snapshot visible page elements so they shatter outward at the exact CLAP moment
    clonesLayer.innerHTML = '';
    const targets = collectBlastTargets(width, height);
    const blastItems: BlastCloneItem[] = [];

    targets.forEach((srcEl) => {
      const rect = srcEl.getBoundingClientRect();
      const wrap = buildDetachedClone(srcEl, rect);
      clonesLayer.appendChild(wrap);

      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = cx - viewCx;
      const dy = cy - viewCy;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;

      // Stronger blast speed near the clapperboard center, sweeping outward in all directions
      const speed = 1150 + Math.random() * 1050;
      const angleJitter = (Math.random() - 0.5) * 0.55;
      const cosJ = Math.cos(angleJitter);
      const sinJ = Math.sin(angleJitter);
      const rx = nx * cosJ - ny * sinJ;
      const ry = nx * sinJ + ny * cosJ;

      blastItems.push({
        el: wrap,
        cx,
        cy,
        vx: rx * speed,
        vy: ry * speed - 180 - Math.random() * 180,
        spinDegPerSec: (Math.random() < 0.5 ? -1 : 1) * (220 + Math.random() * 420),
        gravity: 1350 + Math.random() * 450,
        delayMs: clamp(dist / 2600, 0, 0.08) * 1000,
      });
    });

    // 2. Sparks shooting horizontally along the clapper seam upon impact
    const seamY = viewCy - clamp(Math.min(width, height) * 0.16, 78, 128);
    const sparks: ClapSpark[] = Array.from({ length: 54 }, (_, i) => {
      const spreadX = (Math.random() - 0.5) * clamp(width * 0.56, 260, 560);
      const sideSign = spreadX >= 0 ? 1 : -1;
      return {
        x: viewCx + spreadX * 0.8,
        y: seamY + (Math.random() - 0.5) * 12,
        vx: sideSign * (240 + Math.random() * 760),
        vy: (Math.random() - 0.5) * 440 - 90,
        size: 2.5 + Math.random() * 5.5,
        lifeMs: 420 + Math.random() * 340,
        isGold: i % 3 !== 0,
      };
    });

    const startTime = performance.now();
    let revealed = false;
    let rafId = 0;

    const renderFrame = (now: number) => {
      const elapsed = now - startTime;

      if (!revealed && elapsed >= REVEAL_MODAL_MS) {
        revealed = true;
        onRevealRef.current();
      }

      // ── Screen shake triggered sharply at exact CLAP_IMPACT_MS ─────────
      let shakeX = 0;
      let shakeY = 0;
      let shakeRot = 0;
      if (elapsed >= CLAP_IMPACT_MS && elapsed < CLAP_IMPACT_MS + 420) {
        const st = (elapsed - CLAP_IMPACT_MS) / 420;
        const decay = Math.pow(1 - st, 2.1);
        shakeX = Math.sin((elapsed - CLAP_IMPACT_MS) * 0.085) * 14 * decay;
        shakeY = Math.cos((elapsed - CLAP_IMPACT_MS) * 0.11) * 11 * decay;
        shakeRot = Math.sin((elapsed - CLAP_IMPACT_MS) * 0.07) * 1.4 * decay;
      }

      // ── Clapperboard body & hinged top jaw animation ───────────────────
      let boardTx = 0;
      let boardTy = 0;
      let boardScale = 1;
      let boardRot = -2;
      let boardOpacity = 1;
      let jawAngle = -42;

      if (elapsed < ENTER_END_MS) {
        // Dramatic swoop-in from bottom-left
        const t = easeOutBack(elapsed / ENTER_END_MS);
        boardTx = (1 - t) * -width * 0.22;
        boardTy = (1 - t) * height * 0.65;
        boardScale = 0.72 + t * 0.28;
        boardRot = -11 + t * 9;
        boardOpacity = clamp(elapsed / 120, 0, 1);
        jawAngle = -34 - t * 8;
      } else if (elapsed < ANTICIPATION_END_MS) {
        // Anticipation pull-back before the clap
        const t = easeOutCubic((elapsed - ENTER_END_MS) / (ANTICIPATION_END_MS - ENTER_END_MS));
        boardTy = -t * 10;
        boardScale = 1 + t * 0.04;
        boardRot = -2 + t * 1.5;
        jawAngle = -42 - t * 8;
      } else if (elapsed < CLAP_IMPACT_MS) {
        // Lightning-fast slam shut (90ms)!
        const t = easeInCubic((elapsed - ANTICIPATION_END_MS) / (CLAP_IMPACT_MS - ANTICIPATION_END_MS));
        boardTy = -10 + t * 16;
        boardScale = 1.04 - t * 0.02;
        boardRot = -0.5 + t * 0.5;
        jawAngle = -50 * (1 - t);
      } else if (elapsed < EXIT_BOARD_START_MS) {
        // Recoil bounce right after impact
        const t = clamp((elapsed - CLAP_IMPACT_MS) / (EXIT_BOARD_START_MS - CLAP_IMPACT_MS), 0, 1);
        boardTy = Math.sin(t * Math.PI) * 10;
        boardScale = 1.02 - t * 0.02 + Math.exp(-t * 8) * 0.035;
        boardRot = 0;
        jawAngle = 0;
      } else {
        // Exit smoothly downward/zooming out to unveil the spinning wheel modal
        const t = easeInCubic(
          clamp((elapsed - EXIT_BOARD_START_MS) / 560, 0, 1)
        );
        boardTy = t * height * 0.75;
        boardScale = 1 + t * 0.22;
        boardRot = t * 5;
        boardOpacity = clamp(1 - t * 1.15, 0, 1);
        jawAngle = 0;
      }

      boardWrap.style.opacity = boardOpacity.toFixed(3);
      boardWrap.style.transform = `translate3d(${(boardTx + shakeX).toFixed(1)}px, ${(boardTy + shakeY).toFixed(1)}px, 0) rotate(${(boardRot + shakeRot).toFixed(2)}deg) scale(${boardScale.toFixed(3)})`;
      topArm.style.transform = `rotate(${jawAngle.toFixed(2)}deg)`;

      // ── Detached old UI clones: sit ready, then explode outward on CLAP ─
      for (const item of blastItems) {
        if (elapsed < CLAP_IMPACT_MS + item.delayMs) {
          // Subtle pre-clap anticipation shake
          item.el.style.opacity = '1';
          item.el.style.transform = `translate3d(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px, 0)`;
          continue;
        }
        const dt = (elapsed - (CLAP_IMPACT_MS + item.delayMs)) / 1000;
        const tx = item.vx * dt + shakeX;
        const ty = item.vy * dt + 0.5 * item.gravity * dt * dt + shakeY;
        const rot = item.spinDegPerSec * dt;
        const sc = clamp(1 - dt * 0.28, 0.35, 1);
        const op = clamp(1 - dt / 0.88, 0, 1);
        item.el.style.opacity = op.toFixed(3);
        item.el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
      }

      // ── Background cinema veil + impact shockwave flash + sparks ────────
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const postClapFade =
        elapsed < REVEAL_MODAL_MS + 100
          ? 1
          : clamp(1 - (elapsed - (REVEAL_MODAL_MS + 100)) / 560, 0, 1);
      const veilAlpha =
        elapsed < CLAP_IMPACT_MS
          ? 0.78 + clamp(elapsed / 300, 0, 1) * 0.14
          : 0.96 * postClapFade;
      ctx.fillStyle = `rgba(7, 7, 11, ${veilAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);

      // Subtle warm projector spotlight behind the clapperboard
      if (postClapFade > 0.02) {
        const spotGrad = ctx.createRadialGradient(
          viewCx,
          viewCy,
          0,
          viewCx,
          viewCy,
          Math.max(width, height) * 0.58
        );
        spotGrad.addColorStop(0, `rgba(212, 168, 83, ${(0.18 * postClapFade).toFixed(3)})`);
        spotGrad.addColorStop(0.55, `rgba(120, 88, 34, ${(0.07 * postClapFade).toFixed(3)})`);
        spotGrad.addColorStop(1, 'rgba(7, 7, 11, 0)');
        ctx.fillStyle = spotGrad;
        ctx.fillRect(0, 0, width, height);
      }

      // Sharp impact flash & horizontal shockwave band on clap!
      if (elapsed >= CLAP_IMPACT_MS && elapsed < CLAP_IMPACT_MS + 320) {
        const ft = (elapsed - CLAP_IMPACT_MS) / 320;
        const flashAlpha = Math.pow(1 - ft, 2) * 0.68;
        ctx.fillStyle = `rgba(255, 245, 210, ${flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);

        // Expanding shockwave ring from the clapperboard
        const ringT = easeOutCubic(ft);
        const ringR = 60 + ringT * Math.hypot(viewCx, viewCy) * 1.1;
        ctx.beginPath();
        ctx.arc(viewCx + shakeX, seamY + shakeY, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 224, 130, ${((1 - ringT) * 0.85).toFixed(3)})`;
        ctx.lineWidth = (1 - ringT) * 10 + 1;
        ctx.stroke();
      }

      // Flying golden & ivory sparks from the clap seam
      if (elapsed >= CLAP_IMPACT_MS) {
        const dtMs = elapsed - CLAP_IMPACT_MS;
        const dtSec = dtMs / 1000;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const sp of sparks) {
          if (dtMs > sp.lifeMs) continue;
          const lifeFrac = dtMs / sp.lifeMs;
          const px = sp.x + sp.vx * dtSec + shakeX;
          const py = sp.y + sp.vy * dtSec + 460 * dtSec * dtSec + shakeY;
          const alpha = Math.pow(1 - lifeFrac, 1.4);
          ctx.fillStyle = sp.isGold
            ? `rgba(255, 216, 112, ${(alpha * 0.92).toFixed(3)})`
            : `rgba(255, 250, 238, ${(alpha * 0.88).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, sp.size * (1 - lifeFrac * 0.45), 0, Math.PI * 2);
          ctx.fill();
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

  const displayNumber =
    auctionNumber !== undefined && auctionNumber !== null && String(auctionNumber).trim() !== ''
      ? String(auctionNumber)
      : '—';

  const stripeStyle = {
    backgroundImage:
      'repeating-linear-gradient(-55deg, #F5F3EE 0px, #F5F3EE 26px, #121216 26px, #121216 52px)',
  };

  return (
    <div
      data-clapperboard-overlay="true"
      aria-hidden="true"
      className="fixed inset-0 z-[48] pointer-events-auto select-none overflow-hidden flex items-center justify-center"
    >
      <canvas ref={fxCanvasRef} className="fixed inset-0 w-full h-full block" />
      <div
        ref={clonesLayerRef}
        className="fixed inset-0 pointer-events-none overflow-hidden"
      />

      {/* Giant Director's Clapperboard */}
      <div
        ref={boardWrapRef}
        className="relative z-10 w-[min(92vw,680px)] will-change-transform drop-shadow-[0_32px_90px_rgba(0,0,0,0.88)]"
      >
        {/* Top Hinged Clapper Arm */}
        <div
          ref={topArmRef}
          className="relative h-12 sm:h-16 w-full rounded-t-xl border-2 border-[#D4A853]/70 overflow-hidden shadow-[0_-6px_28px_rgba(0,0,0,0.6)] origin-bottom-left will-change-transform"
          style={stripeStyle}
        >
          <div className="absolute inset-0 bg-gradient-to-b from-white/15 via-transparent to-black/35" />
          {/* Gold metal hinge bracket */}
          <div className="absolute left-0 bottom-0 h-full w-14 sm:w-16 bg-gradient-to-br from-[#2B2B33] to-[#121216] border-r-2 border-[#D4A853]/70 flex items-center justify-center">
            <div className="w-3.5 h-3.5 rounded-full bg-[#D4A853] shadow-[0_0_8px_rgba(212,168,83,0.75)] ring-2 ring-[#0B0B0E]" />
          </div>
        </div>

        {/* Lower Fixed Stripe Bar */}
        <div
          className="relative h-10 sm:h-12 w-full border-x-2 border-b-2 border-[#D4A853]/65 overflow-hidden"
          style={stripeStyle}
        >
          <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/45" />
          <div className="absolute left-0 top-0 h-full w-14 sm:w-16 bg-gradient-to-br from-[#2B2B33] to-[#121216] border-r-2 border-[#D4A853]/70 flex flex-col items-center justify-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-[#D4A853]/90 ring-1 ring-[#0B0B0E]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#D4A853]/90 ring-1 ring-[#0B0B0E]" />
          </div>
        </div>

        {/* Slate Body */}
        <div className="relative w-full rounded-b-2xl border-x-2 border-b-2 border-[#D4A853]/60 bg-gradient-to-b from-[#17171D] to-[#0D0D12] px-5 sm:px-8 py-5 sm:py-7 text-[#F5F3EE] overflow-hidden">
          <div className="absolute inset-0 opacity-[0.06] pointer-events-none bg-[radial-gradient(circle_at_30%_20%,#FFFFFF_0%,transparent_55%)]" />

          {/* Giant Auction Number Header */}
          <div className="relative flex items-end justify-between gap-4 pb-3 sm:pb-4 border-b-2 border-white/25">
            <div>
              <p className="text-[10px] sm:text-xs font-mono uppercase tracking-[0.26em] text-[#D4A853]">
                Кинохлопушка · Мотор!
              </p>
              <p className="mt-1 font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F5F3EE]">
                АУКЦИОН
              </p>
            </div>
            <div className="text-right leading-none">
              <span className="block text-[10px] sm:text-xs font-mono uppercase tracking-[0.2em] text-[#9A968E]">
                Номер
              </span>
              <span className="font-mono text-4xl sm:text-6xl font-bold tabular-nums text-[#E5BC6B] drop-shadow-[0_0_24px_rgba(212,168,83,0.45)]">
                №{displayNumber}
              </span>
            </div>
          </div>

          {/* Slate Grid */}
          <div className="relative grid grid-cols-3 divide-x-2 divide-white/20 border-b-2 border-white/20 py-3 sm:py-4 text-center">
            <div className="px-2">
              <span className="block text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.18em] text-[#9A968E]">
                Раунд
              </span>
              <span className="mt-0.5 block font-mono text-xl sm:text-3xl font-bold tabular-nums text-[#F5F3EE]">
                {String(roundNumber).padStart(2, '0')}
              </span>
            </div>
            <div className="px-2">
              <span className="block text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.18em] text-[#9A968E]">
                Дубль
              </span>
              <span className="mt-0.5 block font-mono text-xl sm:text-3xl font-bold tabular-nums text-[#F5F3EE]">
                01
              </span>
            </div>
            <div className="px-2">
              <span className="block text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.18em] text-[#9A968E]">
                Режиссёр
              </span>
              <span className="mt-1 block font-display text-lg sm:text-2xl font-semibold text-[#D4A853] truncate">
                АМАН
              </span>
            </div>
          </div>

          {/* Production Title */}
          <div className="relative pt-3 sm:pt-4 flex items-baseline justify-between gap-4">
            <span className="text-[10px] sm:text-xs font-mono uppercase tracking-[0.18em] text-[#9A968E] shrink-0">
              Название
            </span>
            <span className="font-display text-base sm:text-xl font-semibold text-[#F5F3EE] truncate">
              {auctionName}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
