import * as THREE from 'three';
import type { EmulatorCore, RetroGameEntry } from '../emulatorConfig';
import { getCoverUrlCandidates } from '../coverArt';
import nesShelfBackdropUrl from '../../../assets/images/retro_shelf_nes_1798667514517.jpg';
import snesShelfBackdropUrl from '../../../assets/images/retro_shelf_snes_1798667516855.jpg';
import segaMdShelfBackdropUrl from '../../../assets/images/retro_shelf_segamd_1798667515087.jpg';
import gbShelfBackdropUrl from '../../../assets/images/retro_shelf_gb_1798667517022.jpg';
import gbaShelfBackdropUrl from '../../../assets/images/retro_shelf_gba_1798667518873.jpg';
import psxShelfBackdropUrl from '../../../assets/images/retro_shelf_psx_1798667517689.jpg';

export const SHELF_BACKDROP_URLS: Record<EmulatorCore, string> = {
  nes: nesShelfBackdropUrl,
  snes: snesShelfBackdropUrl,
  segaMD: segaMdShelfBackdropUrl,
  gb: gbShelfBackdropUrl,
  gba: gbaShelfBackdropUrl,
  psx: psxShelfBackdropUrl,
};

export interface ConsoleVisualTheme {
  badge: string;
  shortBadge: string;
  shellHex: number;
  shellAccentHex: number;
  shellRoughness: number;
  labelBgTop: string;
  labelBgBottom: string;
  stripeHex: string;
  secondaryStripeHex: string;
  spineBg: string;
  spineText: string;
  spineAccent: string;
}

export const CONSOLE_THEMES: Record<EmulatorCore, ConsoleVisualTheme> = {
  nes: {
    badge: 'NINTENDO ENTERTAINMENT SYSTEM',
    shortBadge: 'NES',
    shellHex: 0x8e9199,
    shellAccentHex: 0x6f737c,
    shellRoughness: 0.72,
    labelBgTop: '#1b1d26',
    labelBgBottom: '#0d0e14',
    stripeHex: '#dc2626',
    secondaryStripeHex: '#e5bc6b',
    spineBg: '#1c1d24',
    spineText: '#f5f3ee',
    spineAccent: '#e11d48',
  },
  snes: {
    badge: 'SUPER NINTENDO',
    shortBadge: 'SNES',
    shellHex: 0xb9b8c2,
    shellAccentHex: 0x9796a4,
    shellRoughness: 0.68,
    labelBgTop: '#241e3a',
    labelBgBottom: '#131022',
    stripeHex: '#7c3aed',
    secondaryStripeHex: '#a78bfa',
    spineBg: '#231f34',
    spineText: '#f4f2fa',
    spineAccent: '#a78bfa',
  },
  segaMD: {
    badge: 'SEGA MEGA DRIVE',
    shortBadge: 'SEGA MD',
    shellHex: 0x1c1d22,
    shellAccentHex: 0x121318,
    shellRoughness: 0.56,
    labelBgTop: '#101828',
    labelBgBottom: '#080b13',
    stripeHex: '#ef4444',
    secondaryStripeHex: '#3b82f6',
    spineBg: '#101218',
    spineText: '#f8fafc',
    spineAccent: '#3b82f6',
  },
  gb: {
    badge: 'GAME BOY',
    shortBadge: 'GB',
    shellHex: 0xbcbab3,
    shellAccentHex: 0x9d9b93,
    shellRoughness: 0.74,
    labelBgTop: '#1d2b24',
    labelBgBottom: '#0f1814',
    stripeHex: '#10b981',
    secondaryStripeHex: '#84cc16',
    spineBg: '#242926',
    spineText: '#ecfdf5',
    spineAccent: '#34d399',
  },
  gba: {
    badge: 'GAME BOY ADVANCE',
    shortBadge: 'GBA',
    shellHex: 0x3b3f4c,
    shellAccentHex: 0x2a2d38,
    shellRoughness: 0.62,
    labelBgTop: '#122238',
    labelBgBottom: '#091220',
    stripeHex: '#0ea5e9',
    secondaryStripeHex: '#38bdf8',
    spineBg: '#141d2e',
    spineText: '#f0f9ff',
    spineAccent: '#38bdf8',
  },
  psx: {
    badge: 'PlayStation',
    shortBadge: 'PS1',
    shellHex: 0x15151a,
    shellAccentHex: 0x0b0b0f,
    shellRoughness: 0.42,
    labelBgTop: '#1b1420',
    labelBgBottom: '#0c0910',
    stripeHex: '#fb7185',
    secondaryStripeHex: '#38bdf8',
    spineBg: '#0b0b0f',
    spineText: '#ffffff',
    spineAccent: '#fb7185',
  },
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }
  lines.push(current);

  if (lines.length > maxLines) {
    lines.length = maxLines;
  }

  // Ellipsize last line if it still exceeds width
  const lastIdx = lines.length - 1;
  let lastLine = lines[lastIdx];
  while (lastLine.length > 3 && ctx.measureText(lastLine).width > maxWidth) {
    lastLine = `${lastLine.slice(0, -2)}…`;
  }
  lines[lastIdx] = lastLine;

  return lines;
}

function getLabelCanvasDimensions(core: EmulatorCore): { width: number; height: number } {
  // Exact 1:1 aspect ratio match with each console's 3D front label PlaneGeometry
  switch (core) {
    case 'psx':
      return { width: 540, height: 522 };
    case 'snes':
      return { width: 600, height: 416 };
    case 'gba':
      return { width: 628, height: 400 };
    case 'gb':
      return { width: 480, height: 446 };
    case 'segaMD':
      return { width: 460, height: 616 };
    case 'nes':
    default:
      return { width: 448, height: 626 };
  }
}

function configureColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Генерирует красивую процедурную ретро-этикетку на offscreen <canvas>
 * (используется сразу до загрузки внешней обложки и как постоянный fallback при 404).
 */
export function createFallbackLabelTexture(
  game: RetroGameEntry,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const theme = CONSOLE_THEMES[game.core];
  const { width, height } = getLabelCanvasDimensions(game.core);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return configureColorTexture(canvas, maxAnisotropy);
  }

  // Background metallic/retro gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, theme.labelBgTop);
  grad.addColorStop(1, theme.labelBgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle retro halftone / scanline texture
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let y = 0; y < height; y += 6) {
    ctx.fillRect(0, y, width, 2);
  }

  // Decorative console-specific graphic accent
  if (game.core === 'psx') {
    // Classic PlayStation black left spine bar on jewel case cover
    const barW = Math.round(width * 0.14);
    ctx.fillStyle = '#09090d';
    ctx.fillRect(0, 0, barW, height);
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(barW - 3, 0, 3, height);

    ctx.save();
    ctx.translate(barW * 0.5, height * 0.5);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#f5f3ee';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PlayStation', 0, 0);
    ctx.restore();
  } else if (game.core === 'segaMD') {
    // Iconic Sega Genesis / Mega Drive diagonal speed stripes + grid
    ctx.save();
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(0, 0, width, 16);
    ctx.fillStyle = theme.secondaryStripeHex;
    ctx.fillRect(0, 16, width, 8);
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.14)';
    ctx.lineWidth = 1.5;
    for (let x = 24; x < width; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 28);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // Top signature stripe + geometric framing
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(0, 0, width, 18);
    ctx.fillStyle = theme.secondaryStripeHex;
    ctx.fillRect(0, 18, width, 5);
  }

  // Warm ambient glow behind emblem
  const cx = game.core === 'psx' ? width * 0.57 : width * 0.5;
  const glow = ctx.createRadialGradient(cx, height * 0.44, 10, cx, height * 0.44, width * 0.44);
  glow.addColorStop(0, `${theme.stripeHex}44`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle inner frame border
  const leftMargin = game.core === 'psx' ? Math.round(width * 0.18) : 22;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(leftMargin, 34, width - leftMargin - 22, height - 56);

  // Platform badge pill header inside artwork
  const contentWidth = width - leftMargin - 52;
  const badgeX = leftMargin + 18;
  const badgeY = 52;
  ctx.fillStyle = theme.stripeHex;
  ctx.fillRect(badgeX, badgeY, Math.min(200, contentWidth), 28);
  ctx.fillStyle = '#0b0b0e';
  ctx.font = '800 13px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(theme.shortBadge, badgeX + 10, badgeY + 14);

  if (typeof game.year === 'number') {
    ctx.fillStyle = 'rgba(245, 243, 238, 0.72)';
    ctx.font = '600 14px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(game.year), width - 40, badgeY + 14);
  }

  // Main game title
  const cleanTitle = game.title.replace(/\s*\(пример[^)]*\)\s*/gi, '').trim() || game.title;
  const titleFontSize = height <= 340 ? 30 : 38;
  ctx.fillStyle = '#f5f3ee';
  ctx.font = `700 ${titleFontSize}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lines = wrapCanvasText(ctx, cleanTitle, contentWidth, height <= 340 ? 3 : 4);
  const lineHeight = Math.round(titleFontSize * 1.18);
  const blockHeight = lines.length * lineHeight;
  const startY = Math.max(96, Math.round((height - blockHeight) * 0.52));

  lines.forEach((line, idx) => {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillText(line, badgeX + 2, startY + idx * lineHeight + 2);
    ctx.fillStyle = '#f5f3ee';
    ctx.fillText(line, badgeX, startY + idx * lineHeight);
  });

  // Footer seal / console name
  ctx.fillStyle = 'rgba(229, 188, 107, 0.85)';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(theme.badge, badgeX, height - 34);

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Создаёт графическую fallback-текстуру корешка (без текстового названия)
 * до загрузки обложки или если обложка недоступна.
 */
export function createSpineTexture(
  game: RetroGameEntry,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const theme = CONSOLE_THEMES[game.core];
  const width = 144;
  const height = 576;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return configureColorTexture(canvas, maxAnisotropy);
  }

  // Rich console-themed vertical gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, theme.labelBgTop);
  bgGrad.addColorStop(0.5, theme.spineBg);
  bgGrad.addColorStop(1, theme.labelBgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle retro diagonal graphic lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 3;
  for (let y = -width; y < height + width; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y + width * 0.75);
    ctx.stroke();
  }

  // Soft center ambient emblem glow
  const glow = ctx.createRadialGradient(width / 2, height * 0.5, 6, width / 2, height * 0.5, width * 0.95);
  glow.addColorStop(0, `${theme.stripeHex}66`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Crisp top & bottom console accent bars
  ctx.fillStyle = theme.stripeHex;
  ctx.fillRect(0, 0, width, 24);
  ctx.fillStyle = theme.secondaryStripeHex;
  ctx.fillRect(0, 24, width, 6);
  ctx.fillStyle = theme.stripeHex;
  ctx.fillRect(0, height - 16, width, 16);

  // Subtle side shading for 3D curvature
  const sideGrad = ctx.createLinearGradient(0, 0, width, 0);
  sideGrad.addColorStop(0, 'rgba(0,0,0,0.38)');
  sideGrad.addColorStop(0.16, 'rgba(255,255,255,0.08)');
  sideGrad.addColorStop(0.84, 'rgba(255,255,255,0.04)');
  sideGrad.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, width, height);

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Процедурная текстура тёмного орехового дерева для полки коллекционера.
 */
export function createWoodShelfTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2d1c13';
    ctx.fillRect(0, 0, 512, 256);

    for (let y = 0; y < 256; y += 2) {
      const wave = Math.sin(y * 0.08) * 7 + Math.cos(y * 0.025) * 4;
      const shade = Math.floor(30 + ((y * 13 + Math.abs(wave) * 6) % 20));
      ctx.fillStyle = `rgb(${shade + 22}, ${shade + 5}, ${Math.max(8, shade - 8)})`;
      ctx.fillRect(0, y, 512, 2);
    }

    // Subtle dark wood pores
    ctx.fillStyle = 'rgba(8, 4, 2, 0.34)';
    for (let i = 0; i < 180; i += 1) {
      const px = (i * 73) % 512;
      const py = (i * 41) % 256;
      const len = 18 + (i % 46);
      ctx.fillRect(px, py, len, 1.5);
    }
  }
  const tex = configureColorTexture(canvas, maxAnisotropy);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * Генерирует латунную/тёмную табличку платформы на передний торец полки.
 */
export function createPlatformPlaqueTexture(
  platformLabel: string,
  count: number,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#121116';
    ctx.fillRect(0, 0, 512, 72);

    // Subtle metallic bevel border
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, 506, 66);

    // Platform accent stripe on left and right
    ctx.fillStyle = accentHex;
    ctx.fillRect(10, 14, 10, 44);
    ctx.fillRect(492, 14, 10, 44);

    // Platform title + count
    ctx.fillStyle = '#f5f3ee';
    ctx.font = '700 28px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = `${platformLabel.toUpperCase()}  ·  ${count}`;
    ctx.fillText(text, 256, 37);
  }
  return configureColorTexture(canvas, maxAnisotropy);
}

function loadImageWithCors(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort, { once: true });
    img.onload = () => {
      cleanup();
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('Empty image'));
      }
    };
    img.onerror = () => {
      cleanup();
      reject(new Error(`Failed to load ${url}`));
    };
    img.src = url;
  });
}

const CARTRIDGE_SERIAL_PREFIX: Record<EmulatorCore, string> = {
  nes: 'NES-001',
  snes: 'SNS-006',
  segaMD: 'MK-1600',
  gb: 'DMG-01',
  gba: 'AGB-002',
  psx: 'SLUS-00',
};

function sampleArtworkPalette(
  img: HTMLImageElement,
  fallbackHex: string
): { darkBg: string; edgeBg: string } {
  try {
    const sample = document.createElement('canvas');
    sample.width = 16;
    sample.height = 16;
    const sctx = sample.getContext('2d');
    if (!sctx) return { darkBg: fallbackHex, edgeBg: fallbackHex };
    sctx.drawImage(img, 0, 0, 16, 16);
    const data = sctx.getImageData(0, 0, 16, 16).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count += 1;
    }
    if (count === 0) return { darkBg: fallbackHex, edgeBg: fallbackHex };
    const ar = Math.round((r / count) * 0.42);
    const ag = Math.round((g / count) * 0.42);
    const ab = Math.round((b / count) * 0.42);
    const dr = Math.round((r / count) * 0.24);
    const dg = Math.round((g / count) * 0.24);
    const db = Math.round((b / count) * 0.24);
    return {
      edgeBg: `rgb(${Math.max(12, ar)}, ${Math.max(12, ag)}, ${Math.max(16, ab)})`,
      darkBg: `rgb(${Math.max(8, dr)}, ${Math.max(8, dg)}, ${Math.max(12, db)})`,
    };
  } catch {
    return { darkBg: fallbackHex, edgeBg: fallbackHex };
  }
}

function drawQualitySeal(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#c89b3c';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#f6df9b';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.78, 0, Math.PI * 2);
  ctx.fillStyle = '#18140d';
  ctx.fill();

  ctx.fillStyle = '#f6df9b';
  ctx.font = `800 ${Math.max(8, Math.round(radius * 0.36))}px ui-monospace, SFMono-Regular, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SEAL', cx, cy - radius * 0.16);
  ctx.fillText('CLUB', cx, cy + radius * 0.22);
  ctx.restore();
}

function drawCoverImageOntoLabelCanvas(
  img: HTMLImageElement,
  game: RetroGameEntry,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const theme = CONSOLE_THEMES[game.core];
  const { width, height } = getLabelCanvasDimensions(game.core);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return configureColorTexture(canvas, maxAnisotropy);
  }

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = width / height;
  const mismatch = Math.max(imgRatio / boxRatio, boxRatio / imgRatio);
  const cleanTitle = game.title.replace(/\s*\(пример[^)]*\)\s*/gi, '').trim() || game.title;
  const serial = CARTRIDGE_SERIAL_PREFIX[game.core];

  if (mismatch <= 1.26) {
    // Proportions match the physical cartridge sticker closely: fill 100% full-bleed edge-to-edge!
    ctx.drawImage(img, 0, 0, width, height);
  } else if (imgRatio < boxRatio) {
    // Wide cartridge sticker (e.g. GBA) + square/portrait cover:
    // Anchor full-height artwork flush-left (zero padding, zero blur!) and print a factory console label band on the right
    const palette = sampleArtworkPalette(img, theme.labelBgBottom);
    const artW = Math.min(Math.round(width * 0.72), Math.round(height * imgRatio));
    ctx.drawImage(img, 0, 0, artW, height);

    const panelX = artW;
    const panelW = width - panelX;
    const panelGrad = ctx.createLinearGradient(panelX, 0, width, height);
    panelGrad.addColorStop(0, palette.edgeBg);
    panelGrad.addColorStop(1, palette.darkBg);
    ctx.fillStyle = panelGrad;
    ctx.fillRect(panelX, 0, panelW, height);

    // Crisp vertical factory divider accent stripe
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(panelX, 0, 6, height);

    // Subtle metallic diagonal print lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 2;
    for (let y = -panelW; y < height + panelW; y += 22) {
      ctx.beginPath();
      ctx.moveTo(panelX + 8, y);
      ctx.lineTo(width, y + panelW * 0.55);
      ctx.stroke();
    }

    // Console badge top block
    const padX = 16;
    const innerX = panelX + padX;
    const innerW = panelW - padX * 2;
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(innerX, 22, innerW, 30);
    ctx.fillStyle = '#0b0b0e';
    ctx.font = '800 15px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(theme.shortBadge, innerX + innerW / 2, 37);

    // Printed title lines
    ctx.fillStyle = '#f5f3ee';
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = wrapCanvasText(ctx, cleanTitle, innerW, 4);
    lines.forEach((line, idx) => {
      ctx.fillText(line, innerX, 72 + idx * 25);
    });

    // Factory cartridge serial & year + Official Seal
    const sealR = Math.min(28, Math.floor(innerW * 0.24));
    drawQualitySeal(ctx, width - padX - sealR, height - 24 - sealR, sealR);

    ctx.fillStyle = 'rgba(245, 243, 238, 0.72)';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(serial, innerX, height - 40);
    if (typeof game.year === 'number') {
      ctx.fillStyle = 'rgba(229, 188, 107, 0.9)';
      ctx.fillText(String(game.year), innerX, height - 20);
    }
  } else {
    // Tall cartridge sticker (e.g. NES) + wide/horizontal cover (e.g. Famicom boxart):
    // Build authentic factory NES cartridge sticker: top console header + full-width artwork + printed footer
    const palette = sampleArtworkPalette(img, theme.labelBgBottom);
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, palette.darkBg);
    bgGrad.addColorStop(0.5, palette.edgeBg);
    bgGrad.addColorStop(1, palette.darkBg);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Top factory console header strip
    const headerH = 74;
    ctx.fillStyle = '#111218';
    ctx.fillRect(0, 0, width, headerH);
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(0, headerH - 6, width, 6);

    ctx.fillStyle = '#f5f3ee';
    ctx.font = '800 17px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(theme.shortBadge, 22, 34);

    ctx.fillStyle = 'rgba(245, 243, 238, 0.65)';
    ctx.font = '600 13px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(serial, width - 22, 34);

    // Full-width uncropped artwork band sitting cleanly wall-to-wall
    const footerH = 128;
    const maxArtH = height - headerH - footerH;
    const artH = Math.min(maxArtH, Math.round(width / imgRatio));
    const artY = headerH + Math.round((maxArtH - artH) * 0.5);

    ctx.drawImage(img, 0, artY, width, artH);

    // Thin crisp border hairlines framing the artwork strip
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(0, artY, width, 2);
    ctx.fillRect(0, artY + artH - 2, width, 2);

    // Bottom printed cartridge footer (title, year, official gold seal)
    const footerY = height - footerH;
    ctx.fillStyle = '#101117';
    ctx.fillRect(0, footerY, width, footerH);
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(0, footerY, width, 4);

    const sealR = 26;
    drawQualitySeal(ctx, width - 24 - sealR, footerY + footerH / 2 + 2, sealR);

    const textMaxW = width - 48 - sealR * 2 - 14;
    ctx.fillStyle = '#f5f3ee';
    ctx.font = '700 24px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const titleLines = wrapCanvasText(ctx, cleanTitle, textMaxW, 2);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, 22, footerY + 20 + idx * 28);
    });

    ctx.fillStyle = 'rgba(229, 188, 107, 0.88)';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const footerMeta =
      typeof game.year === 'number' ? `${theme.badge} · ${game.year}` : theme.badge;
    ctx.fillText(footerMeta, 22, height - 18);
  }

  // Subtle realistic glossy sticker laminate sheen & ultra-fine paper edge
  const sheen = ctx.createLinearGradient(0, 0, width, height);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(0.84, 'rgba(0, 0, 0, 0)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);

  return configureColorTexture(canvas, maxAnisotropy);
}

function drawCoverImageOntoSpineCanvas(
  img: HTMLImageElement,
  game: RetroGameEntry,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const theme = CONSOLE_THEMES[game.core];
  const width = 144;
  const height = 576;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return configureColorTexture(canvas, maxAnisotropy);
  }

  ctx.fillStyle = theme.spineBg;
  ctx.fillRect(0, 0, width, height);

  // Slim top console color accent stripe
  const topBandH = 22;
  ctx.fillStyle = theme.stripeHex;
  ctx.fillRect(0, 0, width, topBandH);
  ctx.fillStyle = '#09090d';
  ctx.fillRect(0, topBandH, width, 4);

  // Artwork slice filling the spine edge-to-edge below the accent band.
  // Bias crop center slightly right (0.56) so left boxart spine bars (GBA/Genesis/PS1) are skipped
  // and the hero game illustration sits front-and-center on the cartridge spine.
  const artY = topBandH + 4;
  const artH = height - artY;
  const imgW = img.naturalWidth;
  const imgH = img.naturalHeight;
  const spineRatio = width / artH;

  const srcH = imgH;
  const srcW = Math.min(imgW, Math.max(imgW * 0.34, srcH * spineRatio * 1.15));
  const preferredCenterX = imgW * (game.core === 'nes' || game.core === 'snes' ? 0.5 : 0.57);
  const srcX = Math.max(0, Math.min(imgW - srcW, preferredCenterX - srcW * 0.5));

  ctx.drawImage(img, srcX, 0, srcW, srcH, 0, artY, width, artH);

  // Subtle vertical 3D edge shading & paper sheen so the artwork spine reads crisply in 3D
  const sideGrad = ctx.createLinearGradient(0, 0, width, 0);
  sideGrad.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
  sideGrad.addColorStop(0.14, 'rgba(255, 255, 255, 0.08)');
  sideGrad.addColorStop(0.86, 'rgba(255, 255, 255, 0.03)');
  sideGrad.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, width, height);

  const bottomFade = ctx.createLinearGradient(0, height - 38, 0, height);
  bottomFade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  bottomFade.addColorStop(1, 'rgba(0, 0, 0, 0.36)');
  ctx.fillStyle = bottomFade;
  ctx.fillRect(0, height - 38, width, 38);

  return configureColorTexture(canvas, maxAnisotropy);
}

export interface LoadedCartridgeCoverTextures {
  frontTexture: THREE.CanvasTexture;
  spineTexture: THREE.CanvasTexture;
}

/**
 * Асинхронно пытается загрузить обложку игры (сначала `game.cover`, затем `libretro-thumbnails`)
 * и создаёт сразу обе текстуры: для лицевой наклейки и для бокового корешка.
 */
export async function loadCoverTexturesAsync(
  game: RetroGameEntry,
  maxAnisotropy: number,
  signal: AbortSignal
): Promise<LoadedCartridgeCoverTextures | null> {
  const candidates = getCoverUrlCandidates(game);
  for (const url of candidates) {
    if (signal.aborted) return null;
    try {
      const img = await loadImageWithCors(url, signal);
      if (signal.aborted) return null;
      return {
        frontTexture: drawCoverImageOntoLabelCanvas(img, game, maxAnisotropy),
        spineTexture: drawCoverImageOntoSpineCanvas(img, game, maxAnisotropy),
      };
    } catch {
      // Try next candidate or gracefully fall back to canvas label
    }
  }
  return null;
}

/**
 * Загружает тематический фон задней стенки для полки конкретной консоли
 * и аккуратно вписывает его в пропорции полки с мягкой виньеткой по бокам.
 */
export async function loadShelfBackdropTextureAsync(
  core: EmulatorCore,
  panelAspect: number,
  maxAnisotropy: number,
  signal: AbortSignal
): Promise<THREE.CanvasTexture | null> {
  const url = SHELF_BACKDROP_URLS[core];
  if (!url) return null;
  try {
    const img = await loadImageWithCors(url, signal);
    if (signal.aborted) return null;

    const clampedAspect = Math.max(1.8, Math.min(6, panelAspect));
    const height = 512;
    const width = Math.min(2048, Math.max(960, Math.round(height * clampedAspect)));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return configureColorTexture(canvas, maxAnisotropy);

    // Base deep obsidian matching the cabinet interior
    ctx.fillStyle = '#0e0f17';
    ctx.fillRect(0, 0, width, height);

    // Keep artwork crisp & unstretched, zoomed gently (1.14x) so full height fills shelf cleanly
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const drawH = height * 1.14;
    const drawW = drawH * imgRatio;
    const drawX = (width - drawW) * 0.5;
    const drawY = (height - drawH) * 0.5;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    // Feather left & right wings seamlessly into the dark cabinet back wall
    const leftEdge = Math.max(0, drawX);
    const rightEdge = Math.min(width, drawX + drawW);
    const fadeW = Math.min(220, drawW * 0.24);

    if (leftEdge > 0) {
      ctx.fillStyle = '#0e0f17';
      ctx.fillRect(0, 0, leftEdge + 2, height);
    }
    const leftFade = ctx.createLinearGradient(leftEdge, 0, leftEdge + fadeW, 0);
    leftFade.addColorStop(0, 'rgba(14, 15, 23, 1)');
    leftFade.addColorStop(1, 'rgba(14, 15, 23, 0)');
    ctx.fillStyle = leftFade;
    ctx.fillRect(leftEdge, 0, fadeW, height);

    if (rightEdge < width) {
      ctx.fillStyle = '#0e0f17';
      ctx.fillRect(rightEdge - 2, 0, width - rightEdge + 2, height);
    }
    const rightFade = ctx.createLinearGradient(rightEdge - fadeW, 0, rightEdge, 0);
    rightFade.addColorStop(0, 'rgba(14, 15, 23, 0)');
    rightFade.addColorStop(1, 'rgba(14, 15, 23, 1)');
    ctx.fillStyle = rightFade;
    ctx.fillRect(rightEdge - fadeW, 0, fadeW, height);

    // Gentle top/bottom ambient occlusion shadow under upper shelf & along plank seam
    const vertAo = ctx.createLinearGradient(0, 0, 0, height);
    vertAo.addColorStop(0, 'rgba(6, 7, 12, 0.58)');
    vertAo.addColorStop(0.18, 'rgba(6, 7, 12, 0.08)');
    vertAo.addColorStop(0.82, 'rgba(6, 7, 12, 0.08)');
    vertAo.addColorStop(1, 'rgba(6, 7, 12, 0.62)');
    ctx.fillStyle = vertAo;
    ctx.fillRect(0, 0, width, height);

    return configureColorTexture(canvas, maxAnisotropy);
  } catch {
    return null;
  }
}
