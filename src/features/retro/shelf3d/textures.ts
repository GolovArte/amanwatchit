import * as THREE from 'three';
import type { EmulatorCore, RetroGameEntry, RetroPlatform } from '../emulatorConfig';
import {
  getCachedCoverUrl,
  getCoverUrlCandidates,
  setCachedCoverUrl,
} from '../coverArt';

export type MediaVisualKey = EmulatorCore | 'cps';

export function getMediaVisualKey(item: {
  core: EmulatorCore;
  platform?: RetroPlatform;
}): MediaVisualKey {
  return item.platform === 'Capcom Arcade' ? 'cps' : item.core;
}

// Боковые наклейки/корешки отображаются и рисуются для коробок Sega Saturn, Neo Geo, Capcom Arcade CPS и PlayStation.
export const SPINE_COVER_CORES: ReadonlySet<MediaVisualKey> = new Set([
  'segaSaturn',
  'fbneo',
  'cps',
  'psx',
]);

export function hasSpineCover(key: MediaVisualKey): boolean {
  return SPINE_COVER_CORES.has(key);
}

const SHELF_BACKDROP_URLS: Partial<Record<MediaVisualKey, string>> = {
  nes: '/assets/aistudio/nes_0da9677e.jpg',
  snes: '/assets/aistudio/snes_c2afee87.jpg',
  segaMD: '/assets/aistudio/megadrive_d7d098cd.jpg',
  gb: '/assets/aistudio/gb_cb712d20.jpg',
  gba: '/assets/aistudio/gba_03cdc3f8.jpg',
  n64: '/assets/aistudio/n64_39a8887e.jpg',
  psx: '/assets/aistudio/psx_f55bb786.jpg',
  fbneo: '/assets/aistudio/neogeo_da12374a.jpg',
  cps: '/assets/aistudio/cps2_eb0d71d8.jpg',
  segaSaturn: '/assets/aistudio/saturn_46bb337d.jpg',
};

// Vertical crop anchor (0 = bottom, 0.5 = center, 1 = top) for cover-scaled shelf backdrops.
// New wide platform banners fade to white along the bottom edge, so bias upward to frame logos & characters cleanly.
const SHELF_BACKDROP_VERTICAL_ANCHOR: Partial<Record<MediaVisualKey, number>> = {
  nes: 0.78,
  snes: 0.68,
  segaMD: 0.74,
  gb: 0.76,
  gba: 0.76,
  n64: 0.76,
  psx: 0.8,
  fbneo: 0.74,
  cps: 0.76,
  segaSaturn: 0.8,
};

interface ConsoleVisualTheme {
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

export const CONSOLE_THEMES: Record<MediaVisualKey, ConsoleVisualTheme> = {
  nes: {
    badge: 'NINTENDO ENTERTAINMENT SYSTEM',
    shortBadge: 'NES',
    shellHex: 0x7e828c,
    shellAccentHex: 0x60646e,
    shellRoughness: 0.62,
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
    shellHex: 0x9897a4,
    shellAccentHex: 0x787785,
    shellRoughness: 0.6,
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
    shellRoughness: 0.58,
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
    shellHex: 0x9a9890,
    shellAccentHex: 0x7b7972,
    shellRoughness: 0.62,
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
    shellRoughness: 0.6,
    labelBgTop: '#122238',
    labelBgBottom: '#091220',
    stripeHex: '#0ea5e9',
    secondaryStripeHex: '#38bdf8',
    spineBg: '#141d2e',
    spineText: '#f0f9ff',
    spineAccent: '#38bdf8',
  },
  n64: {
    badge: 'NINTENDO 64 · 64-BIT',
    shortBadge: 'N64',
    shellHex: 0x7a7e8a,
    shellAccentHex: 0x5c606c,
    shellRoughness: 0.6,
    labelBgTop: '#16241f',
    labelBgBottom: '#0b1216',
    stripeHex: '#22c55e',
    secondaryStripeHex: '#3b82f6',
    spineBg: '#1a1c24',
    spineText: '#f8fafc',
    spineAccent: '#22c55e',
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
  fbneo: {
    badge: 'SNK NEO GEO · MAX 330 MEGA',
    shortBadge: 'NEO GEO',
    shellHex: 0x16171c,
    shellAccentHex: 0x0e0f14,
    shellRoughness: 0.56,
    labelBgTop: '#241b0b',
    labelBgBottom: '#0c0b10',
    stripeHex: '#f59e0b',
    secondaryStripeHex: '#fde047',
    spineBg: '#121318',
    spineText: '#fef3c7',
    spineAccent: '#f59e0b',
  },
  cps: {
    badge: 'CAPCOM ARCADE · CPS-1 / 2 / 3',
    shortBadge: 'CAPCOM CPS',
    shellHex: 0x1e3a8a,
    shellAccentHex: 0x172554,
    shellRoughness: 0.54,
    labelBgTop: '#172554',
    labelBgBottom: '#091026',
    stripeHex: '#facc15',
    secondaryStripeHex: '#1d4ed8',
    spineBg: '#172554',
    spineText: '#facc15',
    spineAccent: '#facc15',
  },
  segaSaturn: {
    badge: 'SEGA SATURN',
    shortBadge: 'SATURN',
    shellHex: 0x181a22,
    shellAccentHex: 0x0f1117,
    shellRoughness: 0.4,
    labelBgTop: '#151c2e',
    labelBgBottom: '#0a0e18',
    stripeHex: '#dc2626',
    secondaryStripeHex: '#f87171',
    spineBg: '#f3f2ee',
    spineText: '#11131a',
    spineAccent: '#dc2626',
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

function getLabelCanvasDimensions(key: MediaVisualKey): { width: number; height: number } {
  // Exact 1:1 aspect ratio match with each console's 3D front label PlaneGeometry
  switch (key) {
    case 'psx':
    case 'segaSaturn':
      return { width: 540, height: 522 };
    case 'cps':
      return { width: 640, height: 500 };
    case 'fbneo':
      return { width: 616, height: 482 };
    case 'snes':
      return { width: 640, height: 300 };
    case 'gba':
      return { width: 628, height: 400 };
    case 'gb':
      return { width: 480, height: 446 };
    case 'n64':
      return { width: 466, height: 536 };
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
  const visualKey = getMediaVisualKey(game);
  const theme = CONSOLE_THEMES[visualKey];
  const { width, height } = getLabelCanvasDimensions(visualKey);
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
  if (game.core === 'psx' || game.core === 'segaSaturn') {
    // Classic PlayStation black left bar OR Japanese Sega Saturn white/red obi left strip
    const isSaturn = game.core === 'segaSaturn';
    const barW = Math.round(width * 0.14);
    ctx.fillStyle = isSaturn ? '#f3f2ee' : '#09090d';
    ctx.fillRect(0, 0, barW, height);
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(barW - (isSaturn ? 8 : 3), 0, isSaturn ? 8 : 3, height);

    ctx.save();
    ctx.translate((barW - (isSaturn ? 4 : 0)) * 0.5, height * 0.5);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = isSaturn ? '#11131a' : '#f5f3ee';
    ctx.font = '800 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isSaturn ? 'SEGA SATURN' : 'PlayStation', 0, 0);
    ctx.restore();
  } else if (visualKey === 'cps') {
    // Signature Capcom CPS-2 blue + golden yellow arcade header & diagonal sheen
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, width, 24);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, width, 12);
    ctx.fillStyle = '#0a1026';
    ctx.fillRect(0, 24, width, 4);
  } else if (visualKey === 'fbneo') {
    // Iconic Neo Geo AES gold arcade banner & diagonal pro-gear spec stripes
    ctx.fillStyle = '#0d0d11';
    ctx.fillRect(0, 0, width, 24);
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(0, 0, width, 16);
    ctx.fillStyle = theme.secondaryStripeHex;
    ctx.fillRect(0, 16, width, 4);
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
  } else if (game.core === 'n64') {
    // Classic 4-color Nintendo 64 ribbon (red, blue, green, yellow) along top edge
    const segW = Math.ceil(width / 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, 0, segW, 18);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(segW, 0, segW, 18);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(segW * 2, 0, segW, 18);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(segW * 3, 0, width - segW * 3, 18);
    ctx.fillStyle = '#0b0b0e';
    ctx.fillRect(0, 18, width, 4);
  } else {
    // Top signature stripe + geometric framing
    ctx.fillStyle = theme.stripeHex;
    ctx.fillRect(0, 0, width, 18);
    ctx.fillStyle = theme.secondaryStripeHex;
    ctx.fillRect(0, 18, width, 5);
  }

  // Warm ambient glow behind emblem
  const hasLeftBar = game.core === 'psx' || game.core === 'segaSaturn';
  const cx = hasLeftBar ? width * 0.57 : width * 0.5;
  const glow = ctx.createRadialGradient(cx, height * 0.44, 10, cx, height * 0.44, width * 0.44);
  glow.addColorStop(0, `${theme.stripeHex}44`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle inner frame border
  const leftMargin = hasLeftBar ? Math.round(width * 0.18) : 22;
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
 * Создаёт общую графическую fallback-текстуру корешка для платформы (без текстового названия)
 * до загрузки обложки или если обложка недоступна. Переиспользуется всеми картриджами ядра.
 */
export function createFallbackSpineTexture(
  key: MediaVisualKey,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const theme = CONSOLE_THEMES[key];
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
 * Создаёт аутентичную японскую spine-карточку (obi) для Sega Saturn CD Jewel Case:
 * фирменная красная полоса Saturn, логотип вверху и вертикальное название игры.
 */
export function createSaturnSpineCardTexture(
  game: RetroGameEntry,
  maxAnisotropy: number,
  coverImg?: HTMLImageElement
): THREE.CanvasTexture {
  const width = 144;
  const height = 576;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return configureColorTexture(canvas, maxAnisotropy);
  }

  // Clean Japanese jewel-case paper obi base
  ctx.fillStyle = '#f3f2ed';
  ctx.fillRect(0, 0, width, height);

  // Signature Sega Saturn vertical red stripe running down the right side of the spine
  const redStripeW = 24;
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(width - redStripeW, 0, redStripeW, height);
  ctx.fillStyle = '#fca5a5';
  ctx.fillRect(width - redStripeW, 0, 3, height);

  // Top Japanese Saturn logo cap (bold red block + planetary ring mark)
  const headerH = 92;
  ctx.fillStyle = '#141722';
  ctx.fillRect(0, 0, width - redStripeW, headerH);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, headerH - 8, width, 8);

  // Minimalist Saturn planet ring icon
  ctx.save();
  ctx.translate((width - redStripeW) * 0.5, 32);
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(0, 1, 24, 7, -0.28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 15px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SATURN', (width - redStripeW) * 0.5, 68);

  // Optional mini artwork inset right below header when cover image has loaded
  let titleTopY = headerH + 14;
  if (coverImg && coverImg.naturalWidth > 0 && coverImg.naturalHeight > 0) {
    const thumbH = 74;
    const thumbW = width - redStripeW - 14;
    ctx.drawImage(coverImg, 7, headerH + 8, thumbW, thumbH);
    ctx.strokeStyle = 'rgba(17, 19, 26, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(7, headerH + 8, thumbW, thumbH);
    titleTopY = headerH + thumbH + 18;
  }

  // Bottom Japanese SEGA catalog footer block
  const footerH = 68;
  const footerY = height - footerH;
  ctx.fillStyle = '#181b26';
  ctx.fillRect(0, footerY, width - redStripeW, footerH);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, footerY, width, 4);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SEGA', (width - redStripeW) * 0.5, footerY + 26);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
  const yearTag = typeof game.year === 'number' ? `GS-${game.year}` : 'GS-9001';
  ctx.fillText(yearTag, (width - redStripeW) * 0.5, footerY + 49);

  // Crisp vertical game title rotated along the white obi strip
  const cleanTitle = game.title.replace(/\s*\(пример[^)]*\)\s*/gi, '').trim() || game.title;
  const titleAreaH = Math.max(120, footerY - titleTopY - 12);
  const titleCenterX = (width - redStripeW) * 0.5;
  const titleCenterY = titleTopY + titleAreaH * 0.5;

  ctx.save();
  ctx.translate(titleCenterX, titleCenterY);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#11131a';
  let fontSize = 26;
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  while (fontSize > 15 && ctx.measureText(cleanTitle).width > titleAreaH) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  }
  let displayTitle = cleanTitle;
  while (displayTitle.length > 4 && ctx.measureText(displayTitle).width > titleAreaH) {
    displayTitle = `${displayTitle.slice(0, -2)}…`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(displayTitle, 0, 0);
  ctx.restore();

  // Subtle translucent jewel-case side reflection & edge bevel
  const sideGrad = ctx.createLinearGradient(0, 0, width, 0);
  sideGrad.addColorStop(0, 'rgba(0,0,0,0.28)');
  sideGrad.addColorStop(0.12, 'rgba(255,255,255,0.12)');
  sideGrad.addColorStop(0.86, 'rgba(255,255,255,0.04)');
  sideGrad.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, width, height);

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Создаёт аутентичную торцевую наклейку (End Label) для аркадной платы Capcom CPS-2:
 * фирменный сине-жёлтый блок CAPCOM CPS, мини-превью обложки (при загрузке) и чёткое название игры.
 */
export function createCpsEndLabelTexture(
  game: RetroGameEntry,
  maxAnisotropy: number,
  coverImg?: HTMLImageElement
): THREE.CanvasTexture {
  const width = 168;
  const height = 576;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return configureColorTexture(canvas, maxAnisotropy);
  }

  // Deep Capcom CPS-2 cobalt blue casing border & dark arcade label inset
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#1e3a8a');
  bgGrad.addColorStop(0.5, '#172554');
  bgGrad.addColorStop(1, '#0c1638');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Outer signature Capcom yellow accent frame
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, width - 12, height - 12);

  // Top CAPCOM CPS arcade marquee cap
  const headerH = 98;
  const headerGrad = ctx.createLinearGradient(8, 8, width - 8, headerH);
  headerGrad.addColorStop(0, '#2563eb');
  headerGrad.addColorStop(1, '#1d4ed8');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(8, 8, width - 16, headerH - 8);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(8, headerH, width - 16, 6);

  ctx.fillStyle = '#facc15';
  ctx.font = '900 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CAPCOM', width * 0.5, 42);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = '800 13px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('CPS ARCADE', width * 0.5, 74);

  // Optional crisp cover art thumbnail inset right below header when loaded
  let titleTopY = headerH + 18;
  if (coverImg && coverImg.naturalWidth > 0 && coverImg.naturalHeight > 0) {
    const thumbH = 88;
    const thumbW = width - 28;
    ctx.drawImage(coverImg, 14, headerH + 14, thumbW, thumbH);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, headerH + 14, thumbW, thumbH);
    titleTopY = headerH + thumbH + 26;
  }

  // Bottom CPS board serial / year footer
  const footerH = 62;
  const footerY = height - 8 - footerH;
  ctx.fillStyle = '#0d1530';
  ctx.fillRect(8, footerY, width - 16, footerH);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(8, footerY, width - 16, 4);

  ctx.fillStyle = '#facc15';
  ctx.font = '800 14px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const serialTag = typeof game.year === 'number' ? `CPS · ${game.year}` : 'CPS-2 BOARD';
  ctx.fillText(serialTag, width * 0.5, footerY + 24);

  if (game.romSet) {
    ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(game.romSet.toUpperCase(), width * 0.5, footerY + 46);
  }

  // Crisp vertical game title along the End Label
  const cleanTitle = game.title.replace(/\s*\(пример[^)]*\)\s*/gi, '').trim() || game.title;
  const titleAreaH = Math.max(120, footerY - titleTopY - 14);
  const titleCenterY = titleTopY + titleAreaH * 0.5;

  ctx.save();
  ctx.translate(width * 0.5, titleCenterY);
  ctx.rotate(Math.PI / 2);
  let fontSize = 26;
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  while (fontSize > 14 && ctx.measureText(cleanTitle).width > titleAreaH) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  }
  let displayTitle = cleanTitle;
  while (displayTitle.length > 4 && ctx.measureText(displayTitle).width > titleAreaH) {
    displayTitle = `${displayTitle.slice(0, -2)}…`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.fillText(displayTitle, 2, 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(displayTitle, 0, 0);
  ctx.restore();

  // Subtle 3D side shading along spine curvature
  const sideGrad = ctx.createLinearGradient(0, 0, width, 0);
  sideGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
  sideGrad.addColorStop(0.14, 'rgba(255,255,255,0.09)');
  sideGrad.addColorStop(0.86, 'rgba(255,255,255,0.04)');
  sideGrad.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, width, height);

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Создаёт узкий корешок картриджа Nintendo 64 с 4-цветным акцентом N64
 * и чётким вертикальным названием игры для удобного чтения при хранении боком.
 */
export function createN64SpineTexture(
  game: RetroGameEntry,
  maxAnisotropy: number,
  coverImg?: HTMLImageElement
): THREE.CanvasTexture {
  const width = 144;
  const height = 576;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return configureColorTexture(canvas, maxAnisotropy);
  }

  // Collector end-label dark charcoal base framed by cool N64 gray border
  ctx.fillStyle = '#8b8e98';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#181a22';
  ctx.fillRect(8, 8, width - 16, height - 16);

  // Iconic 4-color N64 quad bar at the top cap (red, blue, green, yellow)
  const innerX = 8;
  const innerW = width - 16;
  const segW = innerW / 4;
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(innerX, 8, segW, 16);
  ctx.fillStyle = '#3b82f6';
  ctx.fillRect(innerX + segW, 8, segW, 16);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(innerX + segW * 2, 8, segW, 16);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(innerX + segW * 3, 8, segW, 16);

  // N64 monogram header block
  const headerH = 74;
  ctx.fillStyle = '#101218';
  ctx.fillRect(innerX, 24, innerW, headerH - 24);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(innerX, headerH, innerW, 4);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 26px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N64', width * 0.5, 50);

  // Optional mini cover art inset right below the N64 badge once artwork loads
  let titleTopY = headerH + 14;
  if (coverImg && coverImg.naturalWidth > 0 && coverImg.naturalHeight > 0) {
    const thumbH = 72;
    const thumbW = innerW - 14;
    ctx.drawImage(coverImg, innerX + 7, headerH + 10, thumbW, thumbH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(innerX + 7, headerH + 10, thumbW, thumbH);
    titleTopY = headerH + thumbH + 20;
  }

  // Bottom NUS-006 serial stamp
  const footerH = 52;
  const footerY = height - 8 - footerH;
  ctx.fillStyle = '#11131a';
  ctx.fillRect(innerX, footerY, innerW, footerH);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(innerX, footerY, innerW, 2);

  ctx.fillStyle = '#a3a8b5';
  ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const serialTag = typeof game.year === 'number' ? `NUS · ${game.year}` : 'NUS-006';
  ctx.fillText(serialTag, width * 0.5, footerY + footerH * 0.5);

  // Crisp vertical game title along the narrow spine
  const cleanTitle = game.title.replace(/\s*\(пример[^)]*\)\s*/gi, '').trim() || game.title;
  const titleAreaH = Math.max(120, footerY - titleTopY - 12);
  const titleCenterY = titleTopY + titleAreaH * 0.5;

  ctx.save();
  ctx.translate(width * 0.5, titleCenterY);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#f8fafc';
  let fontSize = 27;
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  while (fontSize > 15 && ctx.measureText(cleanTitle).width > titleAreaH) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  }
  let displayTitle = cleanTitle;
  while (displayTitle.length > 4 && ctx.measureText(displayTitle).width > titleAreaH) {
    displayTitle = `${displayTitle.slice(0, -2)}…`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(displayTitle, 0, 0);
  ctx.restore();

  // Subtle 3D side shading for cylindrical cartridge edge realism
  const sideGrad = ctx.createLinearGradient(0, 0, width, 0);
  sideGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
  sideGrad.addColorStop(0.14, 'rgba(255,255,255,0.09)');
  sideGrad.addColorStop(0.86, 'rgba(255,255,255,0.04)');
  sideGrad.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, width, height);

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Создаёт деликатную бесшовную монохромную текстуру микрошума (alpha 3–5%, без полос и волн)
 * для сатинового тёмного графита / благородного тёмного венге полок и боковин.
 * Предназначена для умножения на базовый цвет материала (`#221c18` / `#1b1a1c`).
 */
export function createDarkSatinShelfTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Neutral off-white base so material.color defines the exact dark satin graphite/wenge hue
    ctx.fillStyle = '#f6f6f6';
    ctx.fillRect(0, 0, size, size);

    // Very fine monochrome micro-grain (3–5% opacity, zero stripes or sine waves)
    const imgData = ctx.getImageData(0, 0, size, size);
    const data = imgData.data;
    let seed = 133742;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const rand = (seed >>> 24) / 255; // [0..1]
      // +/- 4% subtle monochrome variation around 244
      const delta = Math.round((rand - 0.5) * 20);
      const v = Math.max(228, Math.min(255, 244 + delta));
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.repeat.set(4, 2);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Создаёт общую полупрозрачную текстуру лёгкой виньетки только по самым краям ниши полки:
 * центр остаётся полностью чистым и ярким, а к боковым стенкам и стыкам полок идёт мягкое затемнение.
 */
export function createBackdropVignetteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, width, height);

    // Subtle left & right edge shadow strictly near the cabinet side walls
    const horiz = ctx.createLinearGradient(0, 0, width, 0);
    horiz.addColorStop(0, 'rgba(6, 7, 13, 0.56)');
    horiz.addColorStop(0.11, 'rgba(6, 7, 13, 0.14)');
    horiz.addColorStop(0.22, 'rgba(6, 7, 13, 0)');
    horiz.addColorStop(0.78, 'rgba(6, 7, 13, 0)');
    horiz.addColorStop(0.89, 'rgba(6, 7, 13, 0.14)');
    horiz.addColorStop(1, 'rgba(6, 7, 13, 0.56)');
    ctx.fillStyle = horiz;
    ctx.fillRect(0, 0, width, height);

    // Gentle top/bottom contact AO along the upper & lower wooden shelf planks
    const vert = ctx.createLinearGradient(0, 0, 0, height);
    vert.addColorStop(0, 'rgba(6, 7, 13, 0.42)');
    vert.addColorStop(0.14, 'rgba(6, 7, 13, 0.05)');
    vert.addColorStop(0.25, 'rgba(6, 7, 13, 0)');
    vert.addColorStop(0.76, 'rgba(6, 7, 13, 0)');
    vert.addColorStop(0.88, 'rgba(6, 7, 13, 0.08)');
    vert.addColorStop(1, 'rgba(6, 7, 13, 0.46)');
    ctx.fillStyle = vert;
    ctx.fillRect(0, 0, width, height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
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

const COVER_IMAGE_TIMEOUT_MS = 12000;

function loadImageWithCors(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      img.src = '';
      reject(new DOMException(`Timed out loading ${url}`, 'TimeoutError'));
    }, COVER_IMAGE_TIMEOUT_MS);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      img.onload = null;
      img.onerror = null;
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      img.src = '';
      reject(new DOMException('Aborted', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort, { once: true });
    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('Empty image'));
      }
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Failed to load ${url}`));
    };
    img.src = url;
  });
}

const CARTRIDGE_SERIAL_PREFIX: Record<MediaVisualKey, string> = {
  nes: 'NES-001',
  snes: 'SNS-006',
  segaMD: 'MK-1600',
  gb: 'DMG-01',
  gba: 'AGB-002',
  n64: 'NUS-006',
  psx: 'SLUS-00',
  fbneo: 'NGH-001',
  cps: 'CPS2-00',
  segaSaturn: 'GS-9001',
};

let sharedSampleCanvas: HTMLCanvasElement | null = null;
let sharedSampleCtx: CanvasRenderingContext2D | null = null;

function sampleArtworkPalette(
  img: HTMLImageElement,
  fallbackHex: string
): { darkBg: string; edgeBg: string } {
  try {
    if (!sharedSampleCanvas) {
      sharedSampleCanvas = document.createElement('canvas');
      sharedSampleCanvas.width = 16;
      sharedSampleCanvas.height = 16;
      sharedSampleCtx = sharedSampleCanvas.getContext('2d', { willReadFrequently: true });
    }
    const sctx = sharedSampleCtx;
    if (!sctx) return { darkBg: fallbackHex, edgeBg: fallbackHex };
    sctx.clearRect(0, 0, 16, 16);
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
  const visualKey = getMediaVisualKey(game);
  const theme = CONSOLE_THEMES[visualKey];
  const { width, height } = getLabelCanvasDimensions(visualKey);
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
  const serial = CARTRIDGE_SERIAL_PREFIX[visualKey];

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

  return configureColorTexture(canvas, maxAnisotropy);
}

function drawCoverImageOntoSpineCanvas(
  img: HTMLImageElement,
  game: RetroGameEntry,
  maxAnisotropy: number
): THREE.CanvasTexture | null {
  const visualKey = getMediaVisualKey(game);
  if (!hasSpineCover(visualKey)) {
    return null;
  }
  // Sega Saturn Japanese CD Jewel Case keeps its signature obi spine card (game title + red Saturn stripe)
  if (visualKey === 'segaSaturn') {
    return createSaturnSpineCardTexture(game, maxAnisotropy, img);
  }
  // Capcom Arcade CPS-2 Board Case uses its signature cobalt-blue & gold End Label with thumbnail inset
  if (visualKey === 'cps') {
    return createCpsEndLabelTexture(game, maxAnisotropy, img);
  }
  const theme = CONSOLE_THEMES[visualKey];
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
  // Bias crop center slightly right (0.57) so left boxart spine bars are skipped
  // and the hero game illustration sits front-and-center on the spine.
  const artY = topBandH + 4;
  const artH = height - artY;
  const imgW = img.naturalWidth;
  const imgH = img.naturalHeight;
  const spineRatio = width / artH;

  const srcH = imgH;
  const srcW = Math.min(imgW, Math.max(imgW * 0.34, srcH * spineRatio * 1.15));
  const preferredCenterX = imgW * 0.57;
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
  spineTexture: THREE.CanvasTexture | null;
}

/**
 * Асинхронно пытается загрузить обложку игры (сначала `game.cover`, затем `libretro-thumbnails`)
 * и создаёт текстуру лицевой наклейки (и корешка строго для платформ из `SPINE_COVER_CORES`).
 */
export async function loadCoverTexturesAsync(
  game: RetroGameEntry,
  maxAnisotropy: number,
  signal: AbortSignal
): Promise<LoadedCartridgeCoverTextures | null> {
  const cached = getCachedCoverUrl(game);
  if (cached === null) {
    return null;
  }
  if (typeof cached === 'string') {
    try {
      const img = await loadImageWithCors(cached, signal);
      if (signal.aborted) return null;
      return {
        frontTexture: drawCoverImageOntoLabelCanvas(img, game, maxAnisotropy),
        spineTexture: drawCoverImageOntoSpineCanvas(img, game, maxAnisotropy),
      };
    } catch {
      if (signal.aborted) return null;
    }
  }

  const candidates = getCoverUrlCandidates(game);
  let hadTransientFailure = false;

  for (const url of candidates) {
    if (signal.aborted) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      hadTransientFailure = true;
      break;
    }
    try {
      const img = await loadImageWithCors(url, signal);
      if (signal.aborted) return null;
      setCachedCoverUrl(game, url);
      return {
        frontTexture: drawCoverImageOntoLabelCanvas(img, game, maxAnisotropy),
        spineTexture: drawCoverImageOntoSpineCanvas(img, game, maxAnisotropy),
      };
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
        hadTransientFailure = true;
        if (err.name === 'AbortError') return null;
      }
      // Try next candidate or gracefully fall back to canvas label
    }
  }

  if (!signal.aborted) {
    setCachedCoverUrl(game, null, { isTransientFailure: hadTransientFailure });
  }
  return null;
}

export interface CoverTextureQueue {
  enqueue: (
    key: string,
    game: RetroGameEntry,
    priority: 'high' | 'low',
    onLoaded: (loaded: LoadedCartridgeCoverTextures) => void
  ) => void;
  prioritize: (key: string) => void;
  reset: (signal: AbortSignal) => void;
}

/**
 * Очередь асинхронной загрузки обложек с ограничением параллельности (по умолчанию 5)
 * и приоритизацией видимых на экране картриджей.
 */
export function createCoverTextureQueue(
  maxAnisotropy: number,
  maxConcurrent = 5
): CoverTextureQueue {
  interface QueuedTask {
    key: string;
    game: RetroGameEntry;
    onLoaded: (loaded: LoadedCartridgeCoverTextures) => void;
  }

  let currentSignal: AbortSignal = new AbortController().signal;
  let generation = 0;
  let inFlight = 0;
  const highQueue: QueuedTask[] = [];
  const lowQueue: QueuedTask[] = [];
  const queuedKeys = new Set<string>();

  const drain = () => {
    const myGen = generation;
    const signal = currentSignal;
    while (inFlight < maxConcurrent && !signal.aborted && myGen === generation) {
      const next = highQueue.shift() ?? lowQueue.shift();
      if (!next) break;
      queuedKeys.delete(next.key);
      inFlight += 1;

      void loadCoverTexturesAsync(next.game, maxAnisotropy, signal)
        .then((loaded) => {
          if (!loaded) return;
          if (signal.aborted || myGen !== generation) {
            loaded.frontTexture.dispose();
            loaded.spineTexture?.dispose();
            return;
          }
          next.onLoaded(loaded);
        })
        .catch(() => {
          // Ignore transient/aborted cover load errors
        })
        .finally(() => {
          if (myGen !== generation) return;
          inFlight = Math.max(0, inFlight - 1);
          if (!signal.aborted) {
            drain();
          }
        });
    }
  };

  return {
    enqueue(key, game, priority, onLoaded) {
      if (currentSignal.aborted || queuedKeys.has(key)) return;
      queuedKeys.add(key);
      const task: QueuedTask = { key, game, onLoaded };
      if (priority === 'high') {
        highQueue.push(task);
      } else {
        lowQueue.push(task);
      }
      drain();
    },
    prioritize(key) {
      const lowIdx = lowQueue.findIndex((t) => t.key === key);
      if (lowIdx >= 0) {
        const [task] = lowQueue.splice(lowIdx, 1);
        highQueue.unshift(task);
        drain();
      }
    },
    reset(signal) {
      generation += 1;
      inFlight = 0;
      currentSignal = signal;
      highQueue.length = 0;
      lowQueue.length = 0;
      queuedKeys.clear();
    },
  };
}

/**
 * Создаёт процедурный тёмно-синий с золотым аркадный градиент-фон для полки Capcom Arcade (CPS)
 * без сетевых запросов и ошибок 404.
 */
export function createCpsArcadeBackdropTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep arcade cabinet navy-to-cobalt gradient
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#050b1f');
    bg.addColorStop(0.42, '#0f2154');
    bg.addColorStop(0.76, '#172554');
    bg.addColorStop(1, '#091028');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Dual atmospheric neon arcade glows (Capcom blue + warm golden horizon)
    const blueGlow = ctx.createRadialGradient(width * 0.28, height * 0.36, 18, width * 0.28, height * 0.36, width * 0.44);
    blueGlow.addColorStop(0, 'rgba(37, 99, 235, 0.46)');
    blueGlow.addColorStop(0.55, 'rgba(29, 78, 216, 0.16)');
    blueGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = blueGlow;
    ctx.fillRect(0, 0, width, height);

    const goldGlow = ctx.createRadialGradient(width * 0.72, height * 0.68, 12, width * 0.72, height * 0.68, width * 0.42);
    goldGlow.addColorStop(0, 'rgba(250, 204, 21, 0.32)');
    goldGlow.addColorStop(0.5, 'rgba(234, 179, 8, 0.11)');
    goldGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = goldGlow;
    ctx.fillRect(0, 0, width, height);

    // Subtle 90s Capcom fighting stage perspective floor grid
    const horizonY = Math.round(height * 0.62);
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.14)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      const y = horizonY + Math.pow(t, 1.75) * (height - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.14)';
    const vanishX = width * 0.5;
    for (let i = -8; i <= 8; i += 1) {
      ctx.beginPath();
      ctx.moveTo(vanishX + i * 24, horizonY);
      ctx.lineTo(vanishX + i * 140, height);
      ctx.stroke();
    }
    ctx.restore();

    // Glowing golden arcade horizon ribbon
    const horizonGrad = ctx.createLinearGradient(0, horizonY - 12, 0, horizonY + 12);
    horizonGrad.addColorStop(0, 'rgba(250, 204, 21, 0)');
    horizonGrad.addColorStop(0.5, 'rgba(250, 204, 21, 0.32)');
    horizonGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(0, horizonY - 12, width, 24);

    // Faint diagonal arcade energy beams
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.06)';
    ctx.lineWidth = 18;
    for (let x = -180; x < width + 240; x += 220) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 180, horizonY);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle CRT scanline texture across the backdrop
    ctx.fillStyle = 'rgba(2, 6, 20, 0.16)';
    for (let y = 0; y < height; y += 6) {
      ctx.fillRect(0, y, width, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Загружает тематический фон задней стенки для полки конкретной консоли
 * с точным cover-масштабированием через texture.repeat и texture.offset —
 * изображение занимает всю ширину и высоту ниши без пустых чёрных зон и искажения пропорций.
 */
export async function loadShelfBackdropTextureAsync(
  key: MediaVisualKey,
  panelAspect: number,
  maxAnisotropy: number,
  signal: AbortSignal
): Promise<THREE.Texture | null> {
  const url = SHELF_BACKDROP_URLS[key];
  if (!url) {
    if (key === 'cps' && !signal.aborted) {
      return createCpsArcadeBackdropTexture(maxAnisotropy);
    }
    return null;
  }
  try {
    const img = await loadImageWithCors(url, signal);
    if (signal.aborted) return null;

    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;

    // Exact CSS object-fit: cover mapping via repeat & offset (zero black side gaps, preserved aspect ratio)
    const safePanelAspect = Math.max(0.5, panelAspect);
    const imgAspect = img.naturalWidth / img.naturalHeight;
    if (safePanelAspect > imgAspect) {
      // Shelf niche is wider than the artwork: span 100% width and crop vertically around the platform anchor
      const repeatY = imgAspect / safePanelAspect;
      const vAnchor = SHELF_BACKDROP_VERTICAL_ANCHOR[key] ?? 0.5;
      tex.repeat.set(1, repeatY);
      tex.offset.set(0, (1 - repeatY) * vAnchor);
    } else {
      // Shelf niche is taller than the artwork: span 100% height and crop left/right evenly
      const repeatX = safePanelAspect / imgAspect;
      tex.repeat.set(repeatX, 1);
      tex.offset.set((1 - repeatX) * 0.5, 0);
    }

    tex.needsUpdate = true;
    return tex;
  } catch {
    if (key === 'cps' && !signal.aborted) {
      return createCpsArcadeBackdropTexture(maxAnisotropy);
    }
    return null;
  }
}
