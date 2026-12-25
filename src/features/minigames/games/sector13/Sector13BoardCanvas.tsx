import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { GEM_COLORS, GEM_VISUALS, TILE_ANIME_ART, type GemColorId } from './sector13Data';

const tilePortraitCache: Partial<Record<GemColorId, HTMLImageElement>> = {};

function getTilePortraitImage(color: GemColorId): HTMLImageElement | null {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  let img = tilePortraitCache[color];
  if (!img) {
    img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = TILE_ANIME_ART[color];
    tilePortraitCache[color] = img;
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function preloadAllTilePortraits(): void {
  for (const color of GEM_COLORS) {
    getTilePortraitImage(color);
  }
}
import {
  BOARD_SIZE,
  canSwapCells,
  type BoardGrid,
  type GridCoord,
  type Tile,
  type VfxClearedCell,
  type VfxCrossBeam,
  type VfxExplosion,
  type VfxLightningArc,
} from './sector13Engine';

export interface BoardSwapAnim {
  from: GridCoord;
  to: GridCoord;
  invalid: boolean;
  startTime: number;
  durationMs: number;
}

export interface BoardPopupInput {
  row: number;
  col: number;
  text: string;
  color: string;
  scale?: number;
}

export interface BoardVfxBurst {
  clearedCells?: VfxClearedCell[];
  explosions?: VfxExplosion[];
  lightningArcs?: VfxLightningArc[];
  crossBeams?: VfxCrossBeam[];
  popups?: BoardPopupInput[];
  shake?: number;
  bannerFlashColor?: string;
}

export interface Sector13BoardCanvasHandle {
  pushVfx: (burst: BoardVfxBurst) => void;
  playSwapAnim: (from: GridCoord, to: GridCoord, invalid: boolean) => void;
  clearVfx: () => void;
}

interface Sector13BoardCanvasProps {
  boardRef: React.MutableRefObject<BoardGrid>;
  disabled: boolean;
  hintMove: { from: GridCoord; to: GridCoord } | null;
  frenzyLevel: number;
  accentHex: string;
  onAttemptSwap: (from: GridCoord, to: GridCoord) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'shard' | 'crystal' | 'spark';
  rotation: number;
  vRot: number;
}

interface Shockwave {
  row: number;
  col: number;
  radiusCells: number;
  color: string;
  life: number;
  maxLife: number;
}

interface ActiveLightning {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  color: string;
  life: number;
  maxLife: number;
  seed: number;
}

interface ActiveCrossBeam {
  row: number;
  col: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawGemSymbol(
  ctx: CanvasRenderingContext2D,
  symbol: 'flame' | 'mountain' | 'wave' | 'bolt' | 'moon' | 'wind',
  cx: number,
  cy: number,
  size: number,
  strokeColor: string,
  fillColor: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fillColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(1.4, size * 0.09);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const r = size * 0.36;
  ctx.beginPath();
  if (symbol === 'flame') {
    ctx.moveTo(0, -r * 1.05);
    ctx.bezierCurveTo(r * 0.9, -r * 0.35, r * 0.95, r * 0.75, 0, r * 1.05);
    ctx.bezierCurveTo(-r * 0.95, r * 0.75, -r * 0.9, -r * 0.35, 0, -r * 1.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (symbol === 'mountain') {
    ctx.moveTo(-r * 1.05, r * 0.8);
    ctx.lineTo(-r * 0.25, -r * 0.85);
    ctx.lineTo(r * 0.12, -r * 0.15);
    ctx.lineTo(r * 0.52, -r * 0.62);
    ctx.lineTo(r * 1.05, r * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (symbol === 'wave') {
    ctx.moveTo(-r * 0.95, r * 0.35);
    ctx.bezierCurveTo(-r * 0.75, -r * 0.85, r * 0.55, -r * 0.95, r * 0.85, -r * 0.2);
    ctx.bezierCurveTo(r * 0.3, -r * 0.35, r * 0.1, r * 0.1, r * 0.4, r * 0.4);
    ctx.bezierCurveTo(r * 0.95, r * 0.3, r * 0.8, r * 0.9, -r * 0.1, r * 0.85);
    ctx.bezierCurveTo(-r * 0.75, r * 0.85, -r * 1.05, r * 0.65, -r * 0.95, r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (symbol === 'bolt') {
    ctx.moveTo(r * 0.22, -r * 1.05);
    ctx.lineTo(-r * 0.72, r * 0.08);
    ctx.lineTo(-r * 0.05, r * 0.08);
    ctx.lineTo(-r * 0.28, r * 1.05);
    ctx.lineTo(r * 0.72, -r * 0.12);
    ctx.lineTo(r * 0.08, -r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (symbol === 'moon') {
    ctx.arc(0, 0, r * 0.9, 0.35 * Math.PI, 1.65 * Math.PI, false);
    ctx.arc(r * 0.36, 0, r * 0.66, 1.52 * Math.PI, 0.48 * Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (symbol === 'wind') {
    ctx.lineWidth = Math.max(2, size * 0.12);
    ctx.strokeStyle = fillColor;
    ctx.moveTo(-r * 0.9, -r * 0.35);
    ctx.quadraticCurveTo(0, -r * 0.8, r * 0.75, -r * 0.25);
    ctx.moveTo(-r * 0.75, r * 0.05);
    ctx.quadraticCurveTo(r * 0.1, -r * 0.15, r * 0.9, r * 0.15);
    ctx.moveTo(-r * 0.85, r * 0.55);
    ctx.quadraticCurveTo(0, r * 0.25, r * 0.6, r * 0.65);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpecialOverlay(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  cx: number,
  cy: number,
  cellSize: number,
  nowSec: number
) {
  if (tile.special === 'none') return;
  const pulse = 1 + Math.sin(nowSec * 6.5) * 0.07;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);

  if (tile.special === 'bomb') {
    const br = cellSize * 0.27;
    // Outer warning halo
    ctx.beginPath();
    ctx.arc(0, 0, br * 1.32, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.fill();

    // Fuse stem
    ctx.beginPath();
    ctx.moveTo(br * 0.35, -br * 0.78);
    ctx.quadraticCurveTo(br * 0.78, -br * 1.32, br * 1.02, -br * 1.05);
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = Math.max(2, cellSize * 0.055);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Glowing cartoon fuse spark
    const sparkR = br * (0.3 + Math.abs(Math.sin(nowSec * 14)) * 0.18);
    ctx.beginPath();
    ctx.arc(br * 1.02, -br * 1.05, sparkR, 0, Math.PI * 2);
    ctx.fillStyle = '#FEF08A';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(br * 1.02, -br * 1.05, sparkR * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = '#F97316';
    ctx.fill();

    // Bomb iron sphere
    const grad = ctx.createRadialGradient(-br * 0.3, -br * 0.3, br * 0.15, 0, 0, br);
    grad.addColorStop(0, '#52525B');
    grad.addColorStop(0.55, '#18181B');
    grad.addColorStop(1, '#09090B');
    ctx.beginPath();
    ctx.arc(0, br * 0.08, br, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = Math.max(1.8, cellSize * 0.045);
    ctx.strokeStyle = '#FDE047';
    ctx.stroke();

    // R4 Crisp emblem inside bomb
    ctx.font = `900 ${Math.max(9, Math.round(cellSize * 0.21))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FEF08A';
    ctx.fillText('R4', 0, br * 0.12);
  } else if (tile.special === 'lightning') {
    const lr = cellSize * 0.36;
    // Crackling electric ring
    ctx.beginPath();
    ctx.arc(0, 0, lr * 1.05, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
    ctx.lineWidth = Math.max(1.8, cellSize * 0.045);
    ctx.setLineDash([4, 3]);
    ctx.lineDashOffset = -nowSec * 28;
    ctx.stroke();
    ctx.setLineDash([]);

    // Core dark medallion for contrast
    ctx.beginPath();
    ctx.arc(0, 0, lr * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fill();

    // Jagged electric bolt
    ctx.beginPath();
    ctx.moveTo(lr * 0.16, -lr * 0.86);
    ctx.lineTo(-lr * 0.54, lr * 0.06);
    ctx.lineTo(-lr * 0.04, lr * 0.06);
    ctx.lineTo(-lr * 0.2, lr * 0.86);
    ctx.lineTo(lr * 0.56, -lr * 0.08);
    ctx.lineTo(lr * 0.06, -lr * 0.08);
    ctx.closePath();
    ctx.fillStyle = '#FEF08A';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, cellSize * 0.04);
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
  } else if (tile.special === 'cross') {
    const cr = cellSize * 0.34;
    ctx.fillStyle = '#FEF3C7';
    ctx.strokeStyle = '#991B1B';
    ctx.lineWidth = Math.max(1.5, cellSize * 0.04);
    const dirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    for (const [dx, dy] of dirs) {
      ctx.save();
      ctx.rotate(Math.atan2(dy, dx));
      ctx.beginPath();
      ctx.moveTo(cr * 0.25, -cr * 0.22);
      ctx.lineTo(cr * 0.98, 0);
      ctx.lineTo(cr * 0.25, cr * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, cr * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = '#FDE047';
    ctx.fill();
    ctx.stroke();
  } else if (tile.special === 'hourglass') {
    const hr = cellSize * 0.28;
    ctx.beginPath();
    ctx.arc(0, 0, hr * 1.18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.strokeStyle = '#FCD34D';
    ctx.lineWidth = Math.max(1.5, cellSize * 0.04);
    ctx.stroke();

    // Hourglass triangles
    ctx.beginPath();
    ctx.moveTo(-hr * 0.65, -hr * 0.75);
    ctx.lineTo(hr * 0.65, -hr * 0.75);
    ctx.lineTo(0, 0);
    ctx.lineTo(hr * 0.65, hr * 0.75);
    ctx.lineTo(-hr * 0.65, hr * 0.75);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = '#FEF08A';
    ctx.fill();
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = Math.max(1.4, cellSize * 0.038);
    ctx.stroke();
  }

  ctx.restore();
}

function drawEmbeddedCrystal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  nowSec: number
) {
  const cr = cellSize * 0.19;
  const ox = cellSize * 0.22;
  const oy = -cellSize * 0.21;
  const glint = 0.75 + Math.sin(nowSec * 5.2 + cx * 0.05) * 0.25;

  ctx.save();
  ctx.translate(cx + ox, cy + oy);

  // Soft aqua-gold aura
  ctx.beginPath();
  ctx.arc(0, 0, cr * 1.45, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(125, 211, 252, ${0.32 * glint})`;
  ctx.fill();

  // Faceted diamond crystal
  ctx.beginPath();
  ctx.moveTo(0, -cr * 1.2);
  ctx.lineTo(cr * 0.9, 0);
  ctx.lineTo(0, cr * 1.2);
  ctx.lineTo(-cr * 0.9, 0);
  ctx.closePath();

  const grad = ctx.createLinearGradient(-cr, -cr, cr, cr);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.42, '#7DD3FC');
  grad.addColorStop(1, '#0284C7');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, cellSize * 0.036);
  ctx.strokeStyle = '#0F172A';
  ctx.stroke();

  // Inner facet highlight
  ctx.beginPath();
  ctx.moveTo(0, -cr * 0.78);
  ctx.lineTo(cr * 0.45, -cr * 0.08);
  ctx.lineTo(0, cr * 0.25);
  ctx.lineTo(-cr * 0.45, -cr * 0.08);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();

  ctx.restore();
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  x: number,
  y: number,
  cellSize: number,
  nowSec: number,
  isSelected: boolean
) {
  const visual = GEM_VISUALS[tile.color];
  const pad = Math.max(3, cellSize * 0.075);
  const size = cellSize - pad * 2;
  const cx = x + cellSize / 2;
  const cy = y + cellSize / 2;
  const scale = Math.max(0.2, Math.min(1.15, tile.spawnScale));

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Drop shadow for cel-shaded pop
  drawRoundedRect(ctx, -size / 2, -size / 2 + 2.5, size, size, size * 0.24);
  ctx.fillStyle = 'rgba(8, 6, 4, 0.48)';
  ctx.fill();

  // Outer color-coded jewel frame behind portrait for instant Match-3 color recognition
  const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  grad.addColorStop(0, visual.light);
  grad.addColorStop(0.4, visual.base);
  grad.addColorStop(1, visual.dark);
  drawRoundedRect(ctx, -size / 2, -size / 2, size, size, size * 0.24);
  ctx.fillStyle = grad;
  ctx.fill();

  const portrait = getTilePortraitImage(tile.color);
  const frameInset = Math.max(2.2, size * 0.065);
  const innerSize = size - frameInset * 2;
  const innerRadius = Math.max(4, size * 0.19);

  if (portrait) {
    // Draw cropped anime heroine portrait inside rounded jewel frame (cropping 8% margin cleanly removes outer borders)
    ctx.save();
    drawRoundedRect(ctx, -innerSize / 2, -innerSize / 2, innerSize, innerSize, innerRadius);
    ctx.clip();
    const crop = Math.round(Math.min(portrait.naturalWidth, portrait.naturalHeight) * 0.08);
    const sw = Math.max(1, portrait.naturalWidth - crop * 2);
    const sh = Math.max(1, portrait.naturalHeight - crop * 2);
    ctx.drawImage(portrait, crop, crop, sw, sh, -innerSize / 2, -innerSize / 2, innerSize, innerSize);

    // Subtle dim when a special icon (Bomb / Lightning / Cross / Hourglass) overlays the tile
    if (tile.special !== 'none') {
      ctx.fillStyle = 'rgba(12, 10, 9, 0.42)';
      ctx.fillRect(-innerSize / 2, -innerSize / 2, innerSize, innerSize);
    }

    // Subtle top glossy highlight for tactile gem sheen
    const sheen = ctx.createLinearGradient(0, -innerSize / 2, 0, -innerSize * 0.08);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-innerSize / 2, -innerSize / 2, innerSize, innerSize * 0.42);
    ctx.restore();

    // Inner color-matched rim highlight
    drawRoundedRect(ctx, -innerSize / 2, -innerSize / 2, innerSize, innerSize, innerRadius);
    ctx.strokeStyle = visual.light;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = Math.max(1.2, cellSize * 0.024);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else {
    // Clean fallback while portrait is still loading
    ctx.save();
    if (tile.special !== 'none') {
      ctx.globalAlpha = 0.28;
    }
    drawGemSymbol(ctx, visual.symbol, 0, 1, size * 0.92, visual.dark, visual.rim);
    ctx.restore();
  }

  // Cel-shaded comic ink outline around full tile
  drawRoundedRect(ctx, -size / 2, -size / 2, size, size, size * 0.24);
  ctx.lineWidth = Math.max(2, cellSize * 0.048);
  ctx.strokeStyle = isSelected ? '#FEF08A' : '#1A110C';
  ctx.stroke();

  // Special power-up badge
  if (tile.special !== 'none') {
    drawSpecialOverlay(ctx, tile, 0, 0, cellSize, nowSec);
  }

  // Embedded Seal Crystal
  if (tile.hasCrystal) {
    drawEmbeddedCrystal(ctx, 0, 0, cellSize, nowSec);
  }

  ctx.restore();
}

export const Sector13BoardCanvas = React.forwardRef<
  Sector13BoardCanvasHandle,
  Sector13BoardCanvasProps
>(function Sector13BoardCanvas(
  { boardRef, disabled, hintMove, frenzyLevel, accentHex, onAttemptSwap },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<number>(480);

  const selectedRef = useRef<GridCoord | null>(null);
  const dragStartRef = useRef<{ coord: GridCoord; x: number; y: number } | null>(null);
  const swapAnimRef = useRef<BoardSwapAnim | null>(null);

  const particlesRef = useRef<Particle[]>([]);
  const shockwavesRef = useRef<Shockwave[]>([]);
  const lightningRef = useRef<ActiveLightning[]>([]);
  const crossBeamsRef = useRef<ActiveCrossBeam[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const shakeRef = useRef<number>(0);
  const flashRef = useRef<{ color: string; alpha: number } | null>(null);

  const reducedMotionRef = useRef<boolean>(false);
  const disabledRef = useRef<boolean>(disabled);
  const hintRef = useRef<{ from: GridCoord; to: GridCoord } | null>(hintMove);
  const frenzyRef = useRef<number>(frenzyLevel);
  const accentRef = useRef<string>(accentHex);
  const onSwapRef = useRef(onAttemptSwap);

  disabledRef.current = disabled;
  hintRef.current = hintMove;
  frenzyRef.current = frenzyLevel;
  accentRef.current = accentHex;
  onSwapRef.current = onAttemptSwap;

  useEffect(() => {
    preloadAllTilePortraits();
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      clearVfx: () => {
        particlesRef.current = [];
        shockwavesRef.current = [];
        lightningRef.current = [];
        crossBeamsRef.current = [];
        popupsRef.current = [];
        shakeRef.current = 0;
        flashRef.current = null;
        selectedRef.current = null;
        swapAnimRef.current = null;
      },
      playSwapAnim: (from, to, invalid) => {
        selectedRef.current = null;
        swapAnimRef.current = {
          from,
          to,
          invalid,
          startTime: performance.now(),
          durationMs: invalid ? 210 : 140,
        };
      },
      pushVfx: (burst) => {
        const boardPx = sizeRef.current;
        const pad = Math.round(boardPx * 0.025);
        const cellSize = (boardPx - pad * 2) / BOARD_SIZE;
        const reduced = reducedMotionRef.current;

        if (burst.clearedCells) {
          const perTile = reduced ? 2 : 5;
          for (const item of burst.clearedCells) {
            const cx = pad + (item.col + 0.5) * cellSize;
            const cy = pad + (item.row + 0.5) * cellSize;
            const vis = GEM_VISUALS[item.color as GemColorId];
            for (let i = 0; i < perTile; i += 1) {
              const angle = Math.random() * Math.PI * 2;
              const speed = (65 + Math.random() * 145) * (cellSize / 56);
              particlesRef.current.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 40,
                size: 4 + Math.random() * 5,
                color: i % 2 === 0 ? vis.base : vis.light,
                alpha: 1,
                life: 0,
                maxLife: 0.45 + Math.random() * 0.25,
                kind: 'shard',
                rotation: Math.random() * Math.PI,
                vRot: (Math.random() - 0.5) * 10,
              });
            }
            if (item.hadCrystal) {
              for (let i = 0; i < (reduced ? 3 : 8); i += 1) {
                const angle = (Math.PI * 2 * i) / 8;
                const speed = (80 + Math.random() * 110) * (cellSize / 56);
                particlesRef.current.push({
                  x: cx,
                  y: cy,
                  vx: Math.cos(angle) * speed,
                  vy: Math.sin(angle) * speed - 75,
                  size: 5 + Math.random() * 4,
                  color: i % 2 === 0 ? '#7DD3FC' : '#FEF08A',
                  alpha: 1,
                  life: 0,
                  maxLife: 0.65 + Math.random() * 0.25,
                  kind: 'crystal',
                  rotation: 0,
                  vRot: 6,
                });
              }
            }
          }
        }

        if (burst.explosions) {
          for (const exp of burst.explosions) {
            shockwavesRef.current.push({
              row: exp.row,
              col: exp.col,
              radiusCells: exp.radius,
              color: exp.color,
              life: 0,
              maxLife: 0.48,
            });
          }
        }

        if (burst.lightningArcs) {
          for (const arc of burst.lightningArcs) {
            lightningRef.current.push({
              fromRow: arc.fromRow,
              fromCol: arc.fromCol,
              toRow: arc.toRow,
              toCol: arc.toCol,
              color: arc.color,
              life: 0,
              maxLife: 0.36,
              seed: Math.random() * 1000,
            });
          }
        }

        if (burst.crossBeams) {
          for (const beam of burst.crossBeams) {
            crossBeamsRef.current.push({
              row: beam.row,
              col: beam.col,
              color: beam.color,
              life: 0,
              maxLife: 0.4,
            });
          }
        }

        if (burst.popups) {
          for (const p of burst.popups) {
            popupsRef.current.push({
              x: pad + (p.col + 0.5) * cellSize,
              y: pad + (p.row + 0.35) * cellSize,
              text: p.text,
              color: p.color,
              scale: p.scale ?? 1,
              life: 0,
              maxLife: 0.95,
            });
          }
        }

        if (burst.shake && !reduced) {
          shakeRef.current = Math.min(12, Math.max(shakeRef.current, burst.shake));
        }

        if (burst.bannerFlashColor && !reduced) {
          flashRef.current = { color: burst.bannerFlashColor, alpha: 0.34 };
        }
      },
    }),
    []
  );

  // ResizeObserver for crisp DPR square canvas
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const cssSize = Math.max(280, Math.min(544, Math.floor(rect.width)));
      sizeRef.current = cssSize;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(cssSize * dpr);
      canvas.height = Math.round(cssSize * dpr);
      canvas.style.width = `${cssSize}px`;
      canvas.style.height = `${cssSize}px`;
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Main 60 FPS Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const nowSec = now / 1000;

      const cssSize = sizeRef.current;
      const dpr = canvas.width / Math.max(1, cssSize);
      const pad = Math.round(cssSize * 0.025);
      const cellSize = (cssSize - pad * 2) / BOARD_SIZE;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Screen shake decay
      let shakeX = 0;
      let shakeY = 0;
      if (shakeRef.current > 0.1) {
        shakeX = (Math.random() - 0.5) * 2 * shakeRef.current;
        shakeY = (Math.random() - 0.5) * 2 * shakeRef.current;
        shakeRef.current *= Math.pow(0.04, dt);
      } else {
        shakeRef.current = 0;
      }

      // Temple board stone base background
      ctx.clearRect(0, 0, cssSize, cssSize);
      ctx.translate(shakeX, shakeY);

      const bgGrad = ctx.createLinearGradient(0, 0, cssSize, cssSize);
      bgGrad.addColorStop(0, '#1B1410');
      bgGrad.addColorStop(0.5, '#130E0B');
      bgGrad.addColorStop(1, '#1E1510');
      drawRoundedRect(ctx, 0, 0, cssSize, cssSize, 16);
      ctx.fillStyle = bgGrad;
      ctx.fill();

      // Golden Montezuma outer rim (glows hotter during high Frenzy)
      ctx.lineWidth = 3;
      ctx.strokeStyle = frenzyRef.current >= 3 ? '#F59E0B' : '#926B2C';
      ctx.stroke();

      const board = boardRef.current;

      // 1. Draw recessed carved grid cells
      for (let r = 0; r < BOARD_SIZE; r += 1) {
        for (let c = 0; c < BOARD_SIZE; c += 1) {
          const cell = board[r]?.[c];
          if (!cell) continue;
          const x = pad + c * cellSize;
          const y = pad + r * cellSize;

          if (!cell.playable) {
            // Void temple cutout
            drawRoundedRect(ctx, x + 2, y + 2, cellSize - 4, cellSize - 4, 8);
            ctx.fillStyle = 'rgba(7, 5, 4, 0.85)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(146, 107, 44, 0.22)';
            ctx.lineWidth = 1;
            ctx.stroke();
            continue;
          }

          drawRoundedRect(ctx, x + 1.5, y + 1.5, cellSize - 3, cellSize - 3, 8);
          const isAlt = (r + c) % 2 === 0;
          ctx.fillStyle = isAlt ? 'rgba(54, 41, 31, 0.84)' : 'rgba(42, 31, 23, 0.86)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(217, 179, 106, 0.14)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // 2. Check active swap animation
      const swapAnim = swapAnimRef.current;
      let swapT = 0;
      if (swapAnim) {
        const elapsed = now - swapAnim.startTime;
        if (elapsed >= swapAnim.durationMs) {
          swapAnimRef.current = null;
        } else {
          const raw = elapsed / swapAnim.durationMs;
          // If invalid, slide out to 0.5 then bounce back; if valid, slide smoothly from old cell to new cell
          swapT = swapAnim.invalid ? Math.sin(raw * Math.PI) * 0.55 : 1 - raw;
        }
      }

      // 3. Draw tiles, stones, ice, and chains
      for (let r = 0; r < BOARD_SIZE; r += 1) {
        for (let c = 0; c < BOARD_SIZE; c += 1) {
          const cell = board[r]?.[c];
          if (!cell || !cell.playable) continue;
          const baseX = pad + c * cellSize;
          const baseY = pad + r * cellSize;

          if (cell.stoneHp > 0) {
            // Ancient carved stone obstacle
            const sp = 3;
            const sg = ctx.createLinearGradient(baseX, baseY, baseX + cellSize, baseY + cellSize);
            sg.addColorStop(0, '#78716C');
            sg.addColorStop(0.5, '#57534E');
            sg.addColorStop(1, '#292524');
            drawRoundedRect(ctx, baseX + sp, baseY + sp, cellSize - sp * 2, cellSize - sp * 2, 9);
            ctx.fillStyle = sg;
            ctx.fill();
            ctx.lineWidth = 2.2;
            ctx.strokeStyle = '#1C1917';
            ctx.stroke();

            // Carved stone rune square
            drawRoundedRect(
              ctx,
              baseX + cellSize * 0.24,
              baseY + cellSize * 0.24,
              cellSize * 0.52,
              cellSize * 0.52,
              4
            );
            ctx.strokeStyle = 'rgba(254, 240, 138, 0.22)';
            ctx.lineWidth = 1.4;
            ctx.stroke();

            // Cracks if HP == 1
            if (cell.stoneHp === 1) {
              ctx.beginPath();
              ctx.moveTo(baseX + cellSize * 0.22, baseY + cellSize * 0.2);
              ctx.lineTo(baseX + cellSize * 0.48, baseY + cellSize * 0.52);
              ctx.lineTo(baseX + cellSize * 0.78, baseY + cellSize * 0.36);
              ctx.moveTo(baseX + cellSize * 0.48, baseY + cellSize * 0.52);
              ctx.lineTo(baseX + cellSize * 0.35, baseY + cellSize * 0.82);
              ctx.strokeStyle = '#18181B';
              ctx.lineWidth = 2.2;
              ctx.stroke();
            }
            continue;
          }

          const tile = cell.tile;
          if (!tile) continue;

          // Smooth gravity settle & spawn pop
          if (Math.abs(tile.yOffset) > 0.005) {
            const dropSpeed = 14.5 * dt;
            if (tile.yOffset < 0) {
              tile.yOffset = Math.min(0, tile.yOffset + dropSpeed);
            } else {
              tile.yOffset = Math.max(0, tile.yOffset - dropSpeed);
            }
          } else {
            tile.yOffset = 0;
          }

          if (tile.spawnScale < 1) {
            tile.spawnScale = Math.min(1, tile.spawnScale + 5.2 * dt);
          }

          let drawX = baseX;
          let drawY = baseY + tile.yOffset * cellSize;

          if (swapAnim && swapAnimRef.current) {
            const { from, to, invalid } = swapAnim;
            if (r === from.row && c === from.col) {
              const dirC = to.col - from.col;
              const dirR = to.row - from.row;
              const factor = invalid ? swapT : swapT;
              drawX += dirC * cellSize * factor;
              drawY += dirR * cellSize * factor;
            } else if (r === to.row && c === to.col) {
              const dirC = from.col - to.col;
              const dirR = from.row - to.row;
              const factor = invalid ? swapT : swapT;
              drawX += dirC * cellSize * factor;
              drawY += dirR * cellSize * factor;
            }
          }

          const isSelected =
            selectedRef.current?.row === r && selectedRef.current?.col === c;

          drawTile(ctx, tile, drawX, drawY, cellSize, nowSec, isSelected);

          // Lunar Frost overlay
          if (cell.iceHp > 0) {
            drawRoundedRect(ctx, baseX + 3, baseY + 3, cellSize - 6, cellSize - 6, 10);
            ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(baseX + cellSize * 0.22, baseY + cellSize * 0.72);
            ctx.lineTo(baseX + cellSize * 0.72, baseY + cellSize * 0.22);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // Demon Iron Chains lock
          if (cell.locked) {
            ctx.save();
            ctx.strokeStyle = '#18181B';
            ctx.lineWidth = Math.max(4.5, cellSize * 0.11);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(baseX + 7, baseY + 7);
            ctx.lineTo(baseX + cellSize - 7, baseY + cellSize - 7);
            ctx.moveTo(baseX + cellSize - 7, baseY + 7);
            ctx.lineTo(baseX + 7, baseY + cellSize - 7);
            ctx.stroke();

            ctx.strokeStyle = '#94A3B8';
            ctx.lineWidth = Math.max(2, cellSize * 0.045);
            ctx.setLineDash([5, 4]);
            ctx.stroke();
            ctx.setLineDash([]);

            // Center iron clasp
            ctx.beginPath();
            ctx.arc(baseX + cellSize / 2, baseY + cellSize / 2, cellSize * 0.13, 0, Math.PI * 2);
            ctx.fillStyle = '#334155';
            ctx.fill();
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 4. Selected tile corner brackets
      if (selectedRef.current) {
        const { row, col } = selectedRef.current;
        const sx = pad + col * cellSize;
        const sy = pad + row * cellSize;
        const pulse = Math.sin(nowSec * 9) * 2;
        ctx.save();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        drawRoundedRect(
          ctx,
          sx + 2 - pulse * 0.4,
          sy + 2 - pulse * 0.4,
          cellSize - 4 + pulse * 0.8,
          cellSize - 4 + pulse * 0.8,
          11
        );
        ctx.stroke();
        ctx.restore();
      }

      // 5. Idle Hint Highlight
      if (hintRef.current && !disabledRef.current) {
        const hintAlpha = 0.42 + Math.sin(nowSec * 6.5) * 0.34;
        ctx.save();
        ctx.strokeStyle = `rgba(253, 224, 71, ${hintAlpha})`;
        ctx.lineWidth = 3.2;
        for (const pt of [hintRef.current.from, hintRef.current.to]) {
          const hx = pad + pt.col * cellSize;
          const hy = pad + pt.row * cellSize;
          drawRoundedRect(ctx, hx + 4, hy + 4, cellSize - 8, cellSize - 8, 10);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 6. VFX: Cross-Ray Beams
      for (let i = crossBeamsRef.current.length - 1; i >= 0; i -= 1) {
        const beam = crossBeamsRef.current[i];
        beam.life += dt;
        if (beam.life >= beam.maxLife) {
          crossBeamsRef.current.splice(i, 1);
          continue;
        }
        const t = 1 - beam.life / beam.maxLife;
        const cy = pad + (beam.row + 0.5) * cellSize;
        const cx = pad + (beam.col + 0.5) * cellSize;
        const thickness = cellSize * 0.65 * t;

        ctx.save();
        ctx.globalAlpha = t * 0.88;
        ctx.fillStyle = beam.color;
        ctx.fillRect(pad, cy - thickness / 2, cssSize - pad * 2, thickness);
        ctx.fillRect(cx - thickness / 2, pad, thickness, cssSize - pad * 2);

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(pad, cy - thickness * 0.22, cssSize - pad * 2, thickness * 0.44);
        ctx.fillRect(cx - thickness * 0.22, pad, thickness * 0.44, cssSize - pad * 2);
        ctx.restore();
      }

      // 7. VFX: Bomb Radius-4 Shockwaves
      for (let i = shockwavesRef.current.length - 1; i >= 0; i -= 1) {
        const sw = shockwavesRef.current[i];
        sw.life += dt;
        if (sw.life >= sw.maxLife) {
          shockwavesRef.current.splice(i, 1);
          continue;
        }
        const p = sw.life / sw.maxLife;
        const ease = 1 - Math.pow(1 - p, 3);
        const cx = pad + (sw.col + 0.5) * cellSize;
        const cy = pad + (sw.row + 0.5) * cellSize;
        const r = Math.max(8, ease * (sw.radiusCells + 0.4) * cellSize);

        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.85;
        // Diamond wave reflecting radius-4 blast
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = Math.max(2, (1 - p) * 10);
        ctx.stroke();

        // Inner circular energy ring
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(254, 240, 138, ${(1 - p) * 0.22})`;
        ctx.fill();
        ctx.restore();
      }

      // 8. VFX: Lightning Arcs
      for (let i = lightningRef.current.length - 1; i >= 0; i -= 1) {
        const arc = lightningRef.current[i];
        arc.life += dt;
        if (arc.life >= arc.maxLife) {
          lightningRef.current.splice(i, 1);
          continue;
        }
        const t = 1 - arc.life / arc.maxLife;
        const x1 = pad + (arc.fromCol + 0.5) * cellSize;
        const y1 = pad + (arc.fromRow + 0.5) * cellSize;
        const x2 = pad + (arc.toCol + 0.5) * cellSize;
        const y2 = pad + (arc.toRow + 0.5) * cellSize;

        ctx.save();
        ctx.globalAlpha = t;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        const segments = 5;
        for (let s = 1; s < segments; s += 1) {
          const frac = s / segments;
          const jitter = Math.sin(arc.seed + s * 13 + nowSec * 45) * 11;
          ctx.lineTo(x1 + (x2 - x1) * frac + jitter, y1 + (y2 - y1) * frac - jitter * 0.6);
        }
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = arc.color;
        ctx.lineWidth = 4.2 * t + 1.2;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      // 9. VFX: Shards & Crystal Sparkles
      for (let i = particlesRef.current.length - 1; i >= 0; i -= 1) {
        const pt = particlesRef.current[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        pt.vy += 320 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rotation += pt.vRot * dt;
        const alpha = 1 - pt.life / pt.maxLife;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rotation);
        ctx.fillStyle = pt.color;
        if (pt.kind === 'crystal') {
          ctx.beginPath();
          ctx.moveTo(0, -pt.size);
          ctx.lineTo(pt.size * 0.7, 0);
          ctx.lineTo(0, pt.size);
          ctx.lineTo(-pt.size * 0.7, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size);
        }
        ctx.restore();
      }

      // 10. Full-board Totem / Frenzy flash tint
      if (flashRef.current) {
        ctx.save();
        drawRoundedRect(ctx, 2, 2, cssSize - 4, cssSize - 4, 15);
        ctx.fillStyle = flashRef.current.color;
        ctx.globalAlpha = flashRef.current.alpha;
        ctx.fill();
        ctx.restore();
        flashRef.current.alpha = Math.max(0, flashRef.current.alpha - dt * 1.1);
        if (flashRef.current.alpha <= 0.01) flashRef.current = null;
      }

      // 11. Floating comic popups
      for (let i = popupsRef.current.length - 1; i >= 0; i -= 1) {
        const pop = popupsRef.current[i];
        pop.life += dt;
        if (pop.life >= pop.maxLife) {
          popupsRef.current.splice(i, 1);
          continue;
        }
        const p = pop.life / pop.maxLife;
        const yPos = pop.y - p * 42;
        const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${Math.round(16 * pop.scale)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#120D0A';
        ctx.strokeText(pop.text, pop.x, yPos);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, yPos);
        ctx.restore();
      }

      // Subtle Demon Gate accent corner gems on frame
      const cornerOffsets = [
        [10, 10],
        [cssSize - 10, 10],
        [10, cssSize - 10],
        [cssSize - 10, cssSize - 10],
      ];
      for (const [cx, cy] of cornerOffsets) {
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = accentRef.current;
        ctx.fill();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.restore();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [boardRef]);

  const pointToCoord = (clientX: number, clientY: number): GridCoord | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cssSize = rect.width;
    const pad = Math.round(cssSize * 0.025);
    const cellSize = (cssSize - pad * 2) / BOARD_SIZE;
    const x = clientX - rect.left - pad;
    const y = clientY - rect.top - pad;
    const col = Math.floor(x / cellSize);
    const row = Math.floor(y / cellSize);
    if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return null;
    return { row, col };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabledRef.current) return;
    const coord = pointToCoord(e.clientX, e.clientY);
    if (!coord) return;
    const cell = boardRef.current[coord.row]?.[coord.col];
    if (!cell || !cell.playable || cell.stoneHp > 0 || cell.locked || !cell.tile) return;

    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragStartRef.current = { coord, x: e.clientX, y: e.clientY };

    const prev = selectedRef.current;
    if (prev) {
      if (prev.row === coord.row && prev.col === coord.col) {
        selectedRef.current = null;
        return;
      }
      if (canSwapCells(boardRef.current, prev, coord)) {
        selectedRef.current = null;
        dragStartRef.current = null;
        onSwapRef.current(prev, coord);
        return;
      }
    }
    selectedRef.current = coord;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabledRef.current || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const threshold = Math.max(16, (sizeRef.current / BOARD_SIZE) * 0.32);
    if (Math.hypot(dx, dy) < threshold) return;

    const { coord } = dragStartRef.current;
    const target: GridCoord =
      Math.abs(dx) >= Math.abs(dy)
        ? { row: coord.row, col: coord.col + (dx > 0 ? 1 : -1) }
        : { row: coord.row + (dy > 0 ? 1 : -1), col: coord.col };

    dragStartRef.current = null;
    if (canSwapCells(boardRef.current, coord, target)) {
      selectedRef.current = null;
      onSwapRef.current(coord, target);
    }
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  return (
    <div
      ref={containerRef}
      className="relative mx-auto flex w-full max-w-[544px] items-center justify-center select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="touch-none rounded-2xl shadow-2xl cursor-pointer"
        aria-label="Игровое поле 3 в ряд Сектор 13"
      />
    </div>
  );
});
