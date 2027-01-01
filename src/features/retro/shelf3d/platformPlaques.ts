import * as THREE from 'three';
import type { EmulatorCore, RetroPlatform } from '../emulatorConfig';

export type PlaquePlatformKey =
  | 'nes'
  | 'snes'
  | 'segaMD'
  | 'n64'
  | 'gb'
  | 'gba'
  | 'neogeo'
  | 'cps'
  | 'psx'
  | 'saturn';

export interface PlatformPlaqueStyle {
  title: string;
  subtitle: string;
  accentColor: string;
  /** Optional path to an SVG/PNG console logo (e.g. `/assets/logos/nes.svg`). Falls back to procedural Canvas emblem. */
  logoUrl?: string;
}

export const PLATFORM_PLAQUE_STYLE: Record<PlaquePlatformKey, PlatformPlaqueStyle> = {
  nes: {
    title: 'NES',
    subtitle: '8-BIT',
    accentColor: '#e60012',
  },
  snes: {
    title: 'SUPER NINTENDO',
    subtitle: 'SUPER 16-BIT',
    accentColor: '#7b61ff',
  },
  segaMD: {
    title: 'SEGA MEGA DRIVE',
    subtitle: '16-BIT',
    accentColor: '#0089cf',
  },
  n64: {
    title: 'NINTENDO 64',
    subtitle: '64-BIT',
    accentColor: '#009e60',
  },
  gb: {
    title: 'GAME BOY',
    subtitle: 'DOT MATRIX',
    accentColor: '#8bac0f',
  },
  gba: {
    title: 'GAME BOY ADVANCE',
    subtitle: '32-BIT',
    accentColor: '#5b4b9e',
  },
  neogeo: {
    title: 'NEO GEO',
    subtitle: 'MAX 330 MEGA',
    accentColor: '#d4af37',
  },
  cps: {
    title: 'CAPCOM ARCADE',
    subtitle: 'CPS-1 / 2 / 3',
    accentColor: '#facc15',
  },
  psx: {
    title: 'PLAYSTATION',
    subtitle: 'CD-ROM',
    accentColor: '#003791',
  },
  saturn: {
    title: 'SEGA SATURN',
    subtitle: '32-BIT SATURN',
    accentColor: '#2563eb',
  },
};

export function mapCoreToPlaqueKey(
  core: EmulatorCore,
  platform?: RetroPlatform
): PlaquePlatformKey {
  if (platform === 'Capcom Arcade') return 'cps';
  if (core === 'fbneo') return 'neogeo';
  if (core === 'segaSaturn') return 'saturn';
  return core;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawProceduralPlatformIcon(
  ctx: CanvasRenderingContext2D,
  key: PlaquePlatformKey,
  cx: number,
  cy: number,
  size: number
) {
  ctx.save();
  ctx.translate(cx, cy);

  switch (key) {
    case 'nes': {
      // Iconic NES faceplate: brushed dark deck + bold red bar + two round crimson A/B buttons
      const w = size * 1.18;
      const h = size * 0.78;
      drawRoundedRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 12);
      ctx.fillStyle = '#252832';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Bold NES crimson stripe along top
      ctx.fillStyle = '#e60012';
      ctx.fillRect(-w * 0.44, -h * 0.34, w * 0.88, 12);

      // Left D-pad subtle grey silhouette
      ctx.fillStyle = '#111319';
      ctx.fillRect(-w * 0.34, -2, 28, 10);
      ctx.fillRect(-w * 0.34 + 9, -11, 10, 28);

      // Two signature red buttons on the right
      const btnY = 12;
      for (const bx of [w * 0.08, w * 0.3]) {
        ctx.fillStyle = '#d4d6dc';
        drawRoundedRectPath(ctx, bx - 15, btnY - 15, 30, 30, 6);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(bx, btnY, 10.5, 0, Math.PI * 2);
        ctx.fillStyle = '#e60012';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(bx - 3, btnY - 3, 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.fill();
      }
      break;
    }

    case 'snes': {
      // Four iconic Super Famicom / SNES colored circles (red, yellow, green, blue)
      const dots: Array<{ x: number; y: number; color: string }> = [
        { x: 0, y: -28, color: '#2563eb' }, // blue (X)
        { x: -28, y: 0, color: '#22c55e' }, // green (Y)
        { x: 28, y: 0, color: '#ef4444' }, // red (A)
        { x: 0, y: 28, color: '#facc15' }, // yellow (B)
      ];
      // Subtle angled grey button pod
      ctx.save();
      ctx.rotate(-0.42);
      drawRoundedRectPath(ctx, -56, -34, 112, 68, 34);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(123,97,255,0.45)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();

      for (const dot of dots) {
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, 16, 0, Math.PI * 2);
        ctx.fillStyle = dot.color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(dot.x - 4.5, dot.y - 4.5, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.fill();
      }
      break;
    }

    case 'segaMD': {
      // Blue retro synth grid + gleaming golden 16-BIT plaque badge
      const w = size * 1.18;
      const h = size * 0.86;
      ctx.save();
      drawRoundedRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 10);
      ctx.fillStyle = '#071529';
      ctx.fill();
      ctx.clip();

      ctx.strokeStyle = 'rgba(0, 137, 207, 0.58)';
      ctx.lineWidth = 2;
      for (let gx = -w * 0.5; gx <= w * 0.5; gx += 18) {
        ctx.beginPath();
        ctx.moveTo(gx, -h * 0.5);
        ctx.lineTo(gx, h * 0.5);
        ctx.stroke();
      }
      for (let gy = -h * 0.5; gy <= h * 0.5; gy += 18) {
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, gy);
        ctx.lineTo(w * 0.5, gy);
        ctx.stroke();
      }
      ctx.restore();

      drawRoundedRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 10);
      ctx.strokeStyle = '#0089cf';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Golden 16-BIT nameplate stamp
      const goldGrad = ctx.createLinearGradient(-46, -18, 46, 18);
      goldGrad.addColorStop(0, '#f8e396');
      goldGrad.addColorStop(0.5, '#d4af37');
      goldGrad.addColorStop(1, '#9c7818');
      drawRoundedRectPath(ctx, -48, -19, 96, 38, 6);
      ctx.fillStyle = goldGrad;
      ctx.fill();
      ctx.strokeStyle = '#111319';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#0b0d14';
      ctx.font = '900 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('16-BIT', 0, 1);
      break;
    }

    case 'n64': {
      // Stylized 4-color 3D block (red, blue, green, yellow) inspired by N64 prism
      const drawFace = (pts: Array<[number, number]>, color: string) => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i += 1) {
          ctx.lineTo(pts[i][0], pts[i][1]);
        }
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = '#0d1017';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      };

      // Left green pillar
      drawFace(
        [
          [-42, -26],
          [-18, -38],
          [-18, 28],
          [-42, 40],
        ],
        '#009e60'
      );
      // Right blue pillar
      drawFace(
        [
          [18, -38],
          [42, -26],
          [42, 40],
          [18, 28],
        ],
        '#1d4ed8'
      );
      // Diagonal crimson cross beam
      drawFace(
        [
          [-42, -26],
          [-18, -38],
          [42, 22],
          [18, 36],
        ],
        '#e60012'
      );
      // Top-right golden crown facet
      drawFace(
        [
          [-18, -38],
          [0, -47],
          [18, -38],
          [0, -29],
        ],
        '#facc15'
      );
      drawFace(
        [
          [18, -38],
          [34, -46],
          [42, -26],
          [18, -14],
        ],
        '#eab308'
      );
      break;
    }

    case 'gb':
    case 'gba': {
      // Iconic handheld screen bezel with glowing red BATTERY LED
      const isGba = key === 'gba';
      const w = size * 1.18;
      const h = size * 0.84;
      drawRoundedRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 10);
      ctx.fillStyle = isGba ? '#27233a' : '#2d3138';
      ctx.fill();
      ctx.strokeStyle = isGba ? '#5b4b9e' : '#8bac0f';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Inner LCD screen window
      const lcdX = -w * 0.14;
      const lcdY = -h * 0.34;
      const lcdW = w * 0.56;
      const lcdH = h * 0.68;
      drawRoundedRectPath(ctx, lcdX, lcdY, lcdW, lcdH, 5);
      ctx.fillStyle = isGba ? '#172542' : '#4a6120';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Subtle dot-matrix pixel lines inside LCD
      ctx.fillStyle = isGba ? 'rgba(139, 155, 255, 0.22)' : 'rgba(155, 188, 15, 0.32)';
      for (let py = lcdY + 8; py < lcdY + lcdH - 6; py += 10) {
        ctx.fillRect(lcdX + 8, py, lcdW - 16, 4);
      }

      // Glowing crimson BATTERY diode on left bezel
      const ledX = -w * 0.33;
      const ledY = -6;
      const glow = ctx.createRadialGradient(ledX, ledY, 2, ledX, ledY, 22);
      glow.addColorStop(0, 'rgba(255, 45, 45, 0.95)');
      glow.addColorStop(0.45, 'rgba(230, 0, 18, 0.45)');
      glow.addColorStop(1, 'rgba(230, 0, 18, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ledX, ledY, 22, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ledX, ledY, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ff2a2a';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ledX - 2, ledY - 2, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd5d5';
      ctx.fill();

      ctx.fillStyle = '#d4d6dc';
      ctx.font = '800 11px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('BATTERY', ledX, ledY + 13);
      break;
    }

    case 'neogeo': {
      // Luxurious golden double-line arcade museum emblem frame
      const w = size * 1.16;
      const h = size * 0.84;
      const goldGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
      goldGrad.addColorStop(0, '#fae596');
      goldGrad.addColorStop(0.5, '#d4af37');
      goldGrad.addColorStop(1, '#9f7b1a');

      drawRoundedRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 8);
      ctx.fillStyle = '#12100a';
      ctx.fill();
      ctx.strokeStyle = goldGrad;
      ctx.lineWidth = 4;
      ctx.stroke();

      drawRoundedRectPath(ctx, -w * 0.41, -h * 0.37, w * 0.82, h * 0.74, 4);
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.82)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = goldGrad;
      ctx.font = '900 26px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SNK', 0, -4);

      ctx.fillStyle = '#f3d97d';
      ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText('AES · MVS', 0, 20);
      break;
    }

    case 'cps': {
      // Signature Capcom blue badge (#1d4ed8) + Capcom yellow frame (#facc15)
      // with stylized arcade joystick (left) and 6 colorful fighting buttons (2x3 right)
      const w = size * 1.18;
      const h = size * 0.86;
      const bgGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
      bgGrad.addColorStop(0, '#2563eb');
      bgGrad.addColorStop(0.55, '#1d4ed8');
      bgGrad.addColorStop(1, '#1e3a8a');

      drawRoundedRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 12);
      ctx.fillStyle = bgGrad;
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // Subtle inner arcade control panel bevel
      drawRoundedRectPath(ctx, -w * 0.43, -h * 0.39, w * 0.86, h * 0.78, 7);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Left: arcade joystick dust washer + chrome shaft + glossy ball-top
      const jx = -w * 0.25;
      const jy = 14;
      ctx.beginPath();
      ctx.ellipse(jx, jy + 3, 17, 9.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8, 12, 28, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Metallic shaft
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(jx, jy + 1);
      ctx.lineTo(jx + 5, jy - 24);
      ctx.stroke();

      // Ball-top knob
      const ballX = jx + 6;
      const ballY = jy - 28;
      const ballGrad = ctx.createRadialGradient(ballX - 4, ballY - 4, 2, ballX, ballY, 14);
      ballGrad.addColorStop(0, '#fef08a');
      ballGrad.addColorStop(0.35, '#facc15');
      ballGrad.addColorStop(1, '#ca8a04');
      ctx.beginPath();
      ctx.arc(ballX, ballY, 13.5, 0, Math.PI * 2);
      ctx.fillStyle = ballGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ballX - 4, ballY - 4.5, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fill();

      // Right: 6 colorful Capcom fighting buttons (2 rows x 3 columns, classic slight arcade curve)
      const buttons: ReadonlyArray<{ x: number; y: number; color: string }> = [
        // Top row: LP, MP, HP
        { x: w * 0.04, y: -11, color: '#38bdf8' },
        { x: w * 0.21, y: -16, color: '#facc15' },
        { x: w * 0.37, y: -13, color: '#ef4444' },
        // Bottom row: LK, MK, HK
        { x: w * 0.02, y: 15, color: '#22c55e' },
        { x: w * 0.19, y: 10, color: '#f97316' },
        { x: w * 0.35, y: 13, color: '#a855f7' },
      ];
      for (const btn of buttons) {
        ctx.beginPath();
        ctx.arc(btn.x, btn.y, 10.5, 0, Math.PI * 2);
        ctx.fillStyle = '#0f172a';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(btn.x, btn.y, 8.2, 0, Math.PI * 2);
        ctx.fillStyle = btn.color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(btn.x - 2.4, btn.y - 2.6, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.fill();
      }
      break;
    }

    case 'psx': {
      // Authentic PlayStation symbols △ ○ × □ in their signature colors
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Top-left: Triangle (emerald green)
      ctx.strokeStyle = '#34d399';
      ctx.beginPath();
      ctx.moveTo(-26, -38);
      ctx.lineTo(-42, -10);
      ctx.lineTo(-10, -10);
      ctx.closePath();
      ctx.stroke();

      // Top-right: Circle (coral red)
      ctx.strokeStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(26, -24, 15, 0, Math.PI * 2);
      ctx.stroke();

      // Bottom-left: Cross (sky blue)
      ctx.strokeStyle = '#60a5fa';
      ctx.beginPath();
      ctx.moveTo(-39, 11);
      ctx.lineTo(-13, 37);
      ctx.moveTo(-13, 11);
      ctx.lineTo(-39, 37);
      ctx.stroke();

      // Bottom-right: Square (magenta pink)
      ctx.strokeStyle = '#f472b6';
      ctx.strokeRect(12, 10, 28, 28);
      break;
    }

    case 'saturn': {
      // Stylized metallic planet sphere with tilted glowing planetary ring
      ctx.save();
      // Back half of ring
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.55)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(0, 2, 54, 17, -0.34, Math.PI, Math.PI * 2);
      ctx.stroke();

      // Metallic planet sphere
      const sphereGrad = ctx.createRadialGradient(-10, -12, 4, 0, 0, 30);
      sphereGrad.addColorStop(0, '#f1f5f9');
      sphereGrad.addColorStop(0.55, '#64748b');
      sphereGrad.addColorStop(1, '#1e293b');
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fillStyle = sphereGrad;
      ctx.fill();

      // Front sweeping glowing ring
      const ringGrad = ctx.createLinearGradient(-56, 16, 56, -14);
      ringGrad.addColorStop(0, '#60a5fa');
      ringGrad.addColorStop(0.5, '#2563eb');
      ringGrad.addColorStop(1, '#93c5fd');
      ctx.strokeStyle = ringGrad;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(0, 2, 54, 17, -0.34, 0, Math.PI);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 2, 54, 17, -0.34, 0.15, Math.PI - 0.15);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

function paintMuseumPlaqueCanvas(
  canvas: HTMLCanvasElement,
  key: PlaquePlatformKey,
  style: PlatformPlaqueStyle,
  count: number,
  logoImg?: HTMLImageElement | null
) {
  const width = canvas.width; // 1024
  const height = canvas.height; // 256
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Deep brushed metallic obsidian-acrylic background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#171a24');
  bgGrad.addColorStop(0.45, '#101219');
  bgGrad.addColorStop(1, '#1a1d28');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle horizontal brushed-metal grain lines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.024)';
  for (let y = 0; y < height; y += 4) {
    ctx.fillRect(0, y, width, 1);
  }

  // Soft platform-colored ambient glow behind the left emblem
  const accentGlow = ctx.createRadialGradient(142, height * 0.5, 10, 142, height * 0.5, 230);
  accentGlow.addColorStop(0, `${style.accentColor}44`);
  accentGlow.addColorStop(0.6, `${style.accentColor}14`);
  accentGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = accentGlow;
  ctx.fillRect(0, 0, width, height);

  // Subtle glossy acrylic top-to-bottom reflection sheen
  const glassSheen = ctx.createLinearGradient(0, 0, 0, height * 0.55);
  glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
  glassSheen.addColorStop(0.35, 'rgba(255, 255, 255, 0.03)');
  glassSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glassSheen;
  ctx.fillRect(0, 0, width, height * 0.55);

  // 2. Thin museum inner frame border
  drawRoundedRectPath(ctx, 14, 14, width - 28, height - 28, 16);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawRoundedRectPath(ctx, 22, 22, width - 44, height - 44, 11);
  ctx.strokeStyle = `${style.accentColor}66`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle accent bar along bottom inner edge (complements the 3D emissive bar below)
  const bottomBarGrad = ctx.createLinearGradient(44, 0, width - 44, 0);
  bottomBarGrad.addColorStop(0, 'rgba(255,255,255,0)');
  bottomBarGrad.addColorStop(0.2, style.accentColor);
  bottomBarGrad.addColorStop(0.8, style.accentColor);
  bottomBarGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bottomBarGrad;
  ctx.fillRect(44, height - 26, width - 88, 3);

  // 3. Left emblem / optional SVG or PNG logo
  const emblemCx = 132;
  const emblemCy = height * 0.5;
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const maxW = 148;
    const maxH = 128;
    const ratio = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight);
    const dw = logoImg.naturalWidth * ratio;
    const dh = logoImg.naturalHeight * ratio;
    ctx.drawImage(logoImg, emblemCx - dw * 0.5, emblemCy - dh * 0.5, dw, dh);
  } else {
    drawProceduralPlatformIcon(ctx, key, emblemCx, emblemCy, 108);
  }

  // Vertical metallic separator between emblem and console typography
  const divGrad = ctx.createLinearGradient(0, 48, 0, height - 48);
  divGrad.addColorStop(0, 'rgba(255,255,255,0)');
  divGrad.addColorStop(0.25, `${style.accentColor}aa`);
  divGrad.addColorStop(0.75, 'rgba(255,255,255,0.22)');
  divGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(232, 46, 3, height - 92);

  // 4. Crisp museum typography (Title + Era Subtitle)
  const textX = 266;
  const maxTitleW = 604;
  let titleFontSize = 68;
  ctx.font = `800 ${titleFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  while (titleFontSize > 42 && ctx.measureText(style.title).width > maxTitleW) {
    titleFontSize -= 2;
    ctx.font = `800 ${titleFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // Subtle engraved shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillText(style.title, textX + 2, 134);
  ctx.fillStyle = '#f5f3ee';
  ctx.fillText(style.title, textX, 132);

  // Era subtitle with crisp tracking and accent lead bar
  ctx.fillStyle = style.accentColor;
  ctx.fillRect(textX, 158, 30, 5);

  ctx.fillStyle = '#c8c4bc';
  ctx.font = '700 28px ui-monospace, SFMono-Regular, Menlo, Monaco, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(style.subtitle, textX + 44, 161);

  // 5. Right-side museum catalog count readout
  const countX = width - 86;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  drawRoundedRectPath(ctx, countX - 42, 74, 84, 108, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#f5f3ee';
  ctx.font = '800 44px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(count).padStart(2, '0'), countX, 116);

  ctx.fillStyle = style.accentColor;
  ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('TITLES', countX, 156);
}

function createBeveledBackingGeometry(w: number, h: number, depth: number): THREE.ExtrudeGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const r = 0.026;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.014,
    bevelThickness: 0.014,
  });
  // Shift so back face starts cleanly at z = 0 and front beveled surface sits at z = depth + bevelThickness
  geo.translate(0, 0, 0.014);
  geo.computeVertexNormals();
  return geo;
}

interface CachedPlaqueAssets {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  faceMat: THREE.MeshStandardMaterial;
  neonMat: THREE.MeshStandardMaterial;
  logoRequested: boolean;
  loadedLogoImg: HTMLImageElement | null;
  lastCount: number;
}

export interface PlatformPlaquePool {
  createPlaqueGroup: (
    core: EmulatorCore,
    count: number,
    onTextureUpdated?: () => void,
    platform?: RetroPlatform
  ) => THREE.Group;
  pruneUnused: (activeKeys: ReadonlySet<PlaquePlatformKey>) => void;
  dispose: () => void;
}

/**
 * Shared museum plaque geometry/material/texture pool created once per shelf mount
 * and cleanly disposed on unmount (zero per-plaque PointLights).
 */
export function createPlatformPlaquePool(maxAnisotropy: number): PlatformPlaquePool {
  const faceW = 1.56;
  const faceH = 0.39; // Exact 4:1 aspect ratio matching 1024x256 CanvasTexture
  const backingW = faceW + 0.12;
  const backingH = faceH + 0.08;
  const backingDepth = 0.036;
  const frontZ = backingDepth + 0.028; // Flush just in front of the beveled backing

  const backingGeo = createBeveledBackingGeometry(backingW, backingH, backingDepth);
  const faceGeo = new THREE.PlaneGeometry(faceW, faceH);
  const neonGeo = new THREE.BoxGeometry(faceW - 0.04, 0.018, 0.022);
  const rivetGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.014, 12);
  rivetGeo.rotateX(Math.PI / 2);

  const backingMat = new THREE.MeshStandardMaterial({
    color: '#1b1d24',
    metalness: 0.7,
    roughness: 0.3,
    envMapIntensity: 0.9,
  });

  const rivetMat = new THREE.MeshStandardMaterial({
    color: '#9ca3af',
    metalness: 0.88,
    roughness: 0.22,
    envMapIntensity: 1.0,
  });

  const cache = new Map<PlaquePlatformKey, CachedPlaqueAssets>();
  const abortController = new AbortController();
  let disposed = false;

  const getOrCreateAssets = (
    core: EmulatorCore,
    count: number,
    onTextureUpdated?: () => void,
    platform?: RetroPlatform
  ): CachedPlaqueAssets => {
    const key = mapCoreToPlaqueKey(core, platform);
    const style = PLATFORM_PLAQUE_STYLE[key];
    const existing = cache.get(key);
    if (existing) {
      if (existing.lastCount !== count) {
        existing.lastCount = count;
        paintMuseumPlaqueCanvas(existing.canvas, key, style, count, existing.loadedLogoImg);
        existing.texture.needsUpdate = true;
      }
      return existing;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    paintMuseumPlaqueCanvas(canvas, key, style, count, null);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    texture.needsUpdate = true;

    const faceMat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.2,
      metalness: 0.2,
      envMapIntensity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const neonMat = new THREE.MeshStandardMaterial({
      color: style.accentColor,
      emissive: new THREE.Color(style.accentColor),
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.1,
    });

    const entry: CachedPlaqueAssets = {
      canvas,
      texture,
      faceMat,
      neonMat,
      logoRequested: false,
      loadedLogoImg: null,
      lastCount: count,
    };
    cache.set(key, entry);

    // Optional SVG/PNG logo loading: redraws CanvasTexture in-place when available
    if (style.logoUrl && !entry.logoRequested) {
      entry.logoRequested = true;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      const cleanup = () => {
        img.onload = null;
        img.onerror = null;
      };
      abortController.signal.addEventListener('abort', cleanup, { once: true });
      img.onload = () => {
        cleanup();
        if (disposed || abortController.signal.aborted || cache.get(key) !== entry) return;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          entry.loadedLogoImg = img;
          paintMuseumPlaqueCanvas(entry.canvas, key, style, entry.lastCount, img);
          entry.texture.needsUpdate = true;
          onTextureUpdated?.();
        }
      };
      img.onerror = () => {
        cleanup();
        // Keep procedural fallback icon cleanly without errors
      };
      img.src = style.logoUrl;
    }

    return entry;
  };

  const rivetOffsetX = backingW * 0.5 - 0.032;
  const rivetOffsetY = backingH * 0.5 - 0.028;

  return {
    createPlaqueGroup(core, count, onTextureUpdated, platform) {
      const assets = getOrCreateAssets(core, count, onTextureUpdated, platform);
      const group = new THREE.Group();

      // 1. Beveled dark brushed-metal backing housing
      const backingMesh = new THREE.Mesh(backingGeo, backingMat);
      group.add(backingMesh);

      // 2. High-resolution glossy acrylic faceplate
      const faceMesh = new THREE.Mesh(faceGeo, assets.faceMat);
      faceMesh.position.set(0, 0.006, frontZ + 0.002);
      group.add(faceMesh);

      // 3. Emissive neon accent bar along the bottom edge (zero PointLights)
      const neonMesh = new THREE.Mesh(neonGeo, assets.neonMat);
      neonMesh.position.set(0, -backingH * 0.5 - 0.004, frontZ - 0.006);
      group.add(neonMesh);

      // 4. Four metallic corner rivets / fasteners
      const corners: ReadonlyArray<[number, number]> = [
        [-rivetOffsetX, rivetOffsetY],
        [rivetOffsetX, rivetOffsetY],
        [-rivetOffsetX, -rivetOffsetY],
        [rivetOffsetX, -rivetOffsetY],
      ];
      for (const [rx, ry] of corners) {
        const rivet = new THREE.Mesh(rivetGeo, rivetMat);
        rivet.position.set(rx, ry, frontZ + 0.004);
        group.add(rivet);
      }

      return group;
    },

    pruneUnused(activeKeys) {
      for (const [key, entry] of cache.entries()) {
        if (!activeKeys.has(key)) {
          entry.texture.dispose();
          entry.faceMat.dispose();
          entry.neonMat.dispose();
          cache.delete(key);
        }
      }
    },

    dispose() {
      disposed = true;
      abortController.abort();
      for (const entry of cache.values()) {
        entry.texture.dispose();
        entry.faceMat.dispose();
        entry.neonMat.dispose();
      }
      cache.clear();
      backingGeo.dispose();
      faceGeo.dispose();
      neonGeo.dispose();
      rivetGeo.dispose();
      backingMat.dispose();
      rivetMat.dispose();
    },
  };
}
