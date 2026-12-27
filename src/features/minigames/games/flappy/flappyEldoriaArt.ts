/**
 * 32-bit Eldoria pixel-art environment renderers for Flappy Dino:
 * - Gnarled ancient oak/ent-inspired tree pillars with mossy collars, shelf mushrooms,
 *   glowing runes, hanging vines, canopy tufts, flared roots & faceted golden amber sap.
 * - Seamless mossy forest soil ground tile with stones, roots, mushrooms & ammonite fossil.
 * - Seamless midground parallax ridge with ancient pines, ruined stone archways & warm specks.
 * - Pixel smoke puffs, fireflies & procedural pixel-art sky fallback.
 */

export interface EldoriaPillar {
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

const OUTLINE = '#130C08';

function hash2d(x: number, y: number, seed = 0): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function pxRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

// ---------------------------------------------------------------------------
// 1. Pre-rendered Eldoria Pixel Bark Textures (normal & rune-carved variants)
// ---------------------------------------------------------------------------

function buildBarkTexture(pillarWidth: number, hasRunes: boolean): HTMLCanvasElement {
  const texW = pillarWidth;
  const texH = 192;
  const off = document.createElement('canvas');
  off.width = texW;
  off.height = texH;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  const P = 2; // crisp 2px pixel texels matching Eldoria 32-bit landscape art
  const cols = Math.ceil(texW / P);
  const rows = Math.ceil(texH / P);

  // Cylindrical bark palette inspired directly by Eldoria's ent.png
  const barkRamp = ['#18100B', '#281B12', '#3B281A', '#523A26', '#6C5035', '#886845', '#A28056'];
  const mossRamp = ['#1D3512', '#2F5418', '#4D7C0F', '#84CC16', '#BEF264'];

  // Deterministic vertical furrow lanes
  const furrowSeed = hasRunes ? 19 : 7;

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const u = (gx + 0.5) / cols; // 0 (left sunlit) -> 1 (right deep shadow)

      // Outer 1-texel dark ink border
      if (gx === 0 || gx === cols - 1) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(gx * P, gy * P, P, P);
        continue;
      }

      // Cylindrical directional light (warm sun from top-left)
      const cyl = Math.sin(u * Math.PI); // 0..1..0
      const sunBias = (1 - u) * 0.42;
      let lum = cyl * 0.52 + sunBias;

      // Wavy vertical bark ridges & deep dark fissures
      const wobble =
        Math.sin(gy * 0.14 + gx * 0.35 + furrowSeed) * 0.9 +
        Math.sin(gy * 0.055 - gx * 0.18 + furrowSeed * 2) * 1.1;
      const ridgePos = gx + wobble;
      const furrow = Math.abs(((ridgePos % 4.6) + 4.6) % 4.6 - 2.3) / 2.3;
      const isDeepCrack = furrow < 0.24 && hash2d(gx, Math.floor(gy / 3), furrowSeed) > 0.18;
      const isRidgeEdge = furrow > 0.72;

      if (isDeepCrack) {
        lum -= 0.48;
      } else if (isRidgeEdge) {
        lum += 0.18;
      }

      // Subtle wood knot rings
      const knotDx = gx - (hasRunes ? 11 : 21);
      const knotDy = ((gy + (hasRunes ? 18 : 44)) % rows) - 48;
      const knotDist = Math.hypot(knotDx * 1.2, knotDy * 0.75);
      if (knotDist < 5.5) {
        const ring = Math.sin(knotDist * 2.1);
        lum += ring > 0.25 ? 0.14 : -0.28;
        if (knotDist < 1.5) lum = 0.05;
      }

      // Subtle horizontal bark plate breaks
      const plateBreak = hash2d(Math.floor(gx / 2), gy, furrowSeed + 5) > 0.92;
      if (plateBreak) lum -= 0.22;

      // Subtle pixel dithering
      const dither = ((gx + gy) & 1) === 0 ? 0.035 : -0.035;
      const idx = Math.max(
        0,
        Math.min(barkRamp.length - 1, Math.floor((lum + dither) * barkRamp.length))
      );
      ctx.fillStyle = barkRamp[idx];
      ctx.fillRect(gx * P, gy * P, P, P);

      // Warm subtle specular rim highlight near left edge
      if (gx === 2 && !isDeepCrack && hash2d(gx, gy, 3) > 0.25) {
        ctx.fillStyle = '#9D7B52';
        ctx.fillRect(gx * P, gy * P, P, P);
      }

      // Clinging emerald/olive moss patches along sunlit left side & cracks
      const mossNoise =
        Math.sin(gy * 0.11 + gx * 0.42 + furrowSeed) * 0.5 +
        Math.cos(gy * 0.27 - gx * 0.21) * 0.5;
      if (
        gx >= 1 &&
        gx <= cols - 2 &&
        ((u < 0.36 && mossNoise > 0.42) || (u > 0.68 && mossNoise > 0.68))
      ) {
        const mLit = Math.min(1, Math.max(0, 0.35 + (1 - u) * 0.45 + (hash2d(gx, gy, 11) - 0.5) * 0.25));
        const mIdx = Math.min(mossRamp.length - 1, Math.floor(mLit * mossRamp.length));
        ctx.fillStyle = mossRamp[mIdx];
        ctx.fillRect(gx * P, gy * P, P, P);
      }
    }
  }

  // Glowing Eldoria carved emerald rune glyph on select trunks (straight out of ent.png!)
  if (hasRunes) {
    const runeMasks: Array<{ ox: number; oy: number; pattern: string[] }> = [
      {
        ox: Math.floor(cols / 2) - 4,
        oy: 18,
        pattern: [
          '..####..',
          '.#....#.',
          '#..##..#',
          '#..##..#',
          '.#....#.',
          '..####..',
          '...##...',
          '..#..#..',
          '...##...',
        ],
      },
      {
        ox: Math.floor(cols / 2) - 3,
        oy: 58,
        pattern: [
          '..#..#..',
          '.######.',
          '..#..#..',
          '...##...',
          '.##..##.',
          '...##...',
          '...##...',
        ],
      },
    ];
    for (const r of runeMasks) {
      // Soft emerald halo
      ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
      for (let ry = 0; ry < r.pattern.length; ry++) {
        for (let rx = 0; rx < r.pattern[ry].length; rx++) {
          if (r.pattern[ry][rx] !== '#') continue;
          ctx.fillRect((r.ox + rx - 1) * P, (r.oy + ry - 1) * P, P * 3, P * 3);
        }
      }
      // Crisp glowing rune core
      for (let ry = 0; ry < r.pattern.length; ry++) {
        for (let rx = 0; rx < r.pattern[ry].length; rx++) {
          if (r.pattern[ry][rx] !== '#') continue;
          ctx.fillStyle = ry % 3 === 0 ? '#DCFCE7' : '#4ADE80';
          ctx.fillRect((r.ox + rx) * P, (r.oy + ry) * P, P, P);
        }
      }
    }
  } else {
    // Warm golden amber resin droplets oozing from bark crevices
    for (const [rx, ry, len] of [
      [10, 26, 7],
      [22, 54, 6],
      [14, 78, 5],
    ]) {
      for (let i = 0; i < len; i++) {
        ctx.fillStyle = i === len - 1 ? '#FEF3C7' : i > len - 3 ? '#FBBF24' : '#B45309';
        ctx.fillRect(rx * P, (ry + i) * P, P, P);
      }
      ctx.fillStyle = '#78350F';
      ctx.fillRect((rx - 1) * P, (ry + len - 2) * P, P, P);
    }
  }

  return off;
}

const barkCache = new Map<string, HTMLCanvasElement>();

function getBarkTile(pillarWidth: number, hasRunes: boolean): HTMLCanvasElement {
  const key = `${pillarWidth}:${hasRunes ? 'r' : 's'}`;
  let tile = barkCache.get(key);
  if (!tile) {
    tile = buildBarkTexture(pillarWidth, hasRunes);
    barkCache.set(key, tile);
  }
  return tile;
}

/** Draw tiny crisp glowing Eldoria shelf mushrooms (inspired by ent.png) */
function drawPixelMushroomCluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: -1 | 1,
  scale = 1
) {
  const P = 2 * scale;
  const ix = Math.round(x);
  const iy = Math.round(y);
  // Outer cap outline
  pxRect(ctx, ix + (side === 1 ? -P : -P * 4), iy - P * 2, P * 5, P * 3, OUTLINE);
  pxRect(ctx, ix + (side === 1 ? 0 : -P * 3), iy - P * 3, P * 3, P, OUTLINE);
  // Warm golden-amber glowing cap
  pxRect(ctx, ix + (side === 1 ? 0 : -P * 3), iy - P * 2, P * 3, P, '#FBBF24');
  pxRect(ctx, ix + (side === 1 ? -P * 0.5 : -P * 3.5), iy - P, P * 4, P, '#D97706');
  // Highlight pixel
  pxRect(ctx, ix + (side === 1 ? P * 0.5 : -P * 2.5), iy - P * 2, P, P, '#FEF3C7');
  // Underside gills / glow
  pxRect(ctx, ix + (side === 1 ? 0 : -P * 2.5), iy, P * 2.5, P * 0.5, '#92400E');
  // Tiny companion cap
  const sx = ix + side * P * 0.5;
  const sy = iy + P * 2.5;
  pxRect(ctx, sx + (side === 1 ? -P * 0.5 : -P * 2.5), sy - P * 1.5, P * 3, P * 2, OUTLINE);
  pxRect(ctx, sx + (side === 1 ? 0 : -P * 2), sy - P, P * 2, P, '#F59E0B');
  pxRect(ctx, sx + (side === 1 ? 0 : -P * 1.5), sy - P, P, P * 0.5, '#FEF08A');
}

/** Draw a pixel-art crown collar with overhanging moss & exposed wood rings */
function drawPixelCrownCollar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  isTop: boolean,
  hasRunes: boolean,
  elapsed: number
) {
  const P = 2;
  const cx = Math.round(x - 6);
  const cw = w + 12;
  const ch = 22;
  const cy = Math.round(isTop ? y - ch : y);

  // Drop shadow cast on trunk beneath/above collar
  pxRect(ctx, x, isTop ? cy - 5 : cy + ch, w, 5, 'rgba(12, 8, 5, 0.55)');

  // Dark outer ink silhouette (slightly rounded pixel corners)
  pxRect(ctx, cx + P, cy, cw - P * 2, ch, OUTLINE);
  pxRect(ctx, cx, cy + P, cw, ch - P * 2, OUTLINE);

  // Horizontal cylindrical timber band
  const cols = Math.floor((cw - P * 2) / P);
  for (let gx = 0; gx < cols; gx++) {
    const u = gx / cols;
    const isEndCap = gx === 0 || gx === cols - 1;
    const topCol = isEndCap ? '#2B1D12' : u < 0.35 ? '#9B784E' : u < 0.65 ? '#6D4E32' : '#402B1B';
    const midCol = isEndCap ? '#1F140C' : u < 0.35 ? '#7E5E3B' : u < 0.65 ? '#553B24' : '#2E1F13';
    const botCol = isEndCap ? '#170E08' : u < 0.35 ? '#533A23' : u < 0.65 ? '#362415' : '#1E140C';

    const px = cx + P + gx * P;
    pxRect(ctx, px, cy + P, P, 4, topCol);
    pxRect(ctx, px, cy + P + 4, P, ch - P * 2 - 8, midCol);
    pxRect(ctx, px, cy + ch - P - 4, P, 4, botCol);

    // Subtle vertical bark groove on collar
    if (gx % 5 === 2) {
      pxRect(ctx, px, cy + P + 2, P, ch - P * 2 - 4, '#24170E');
    }
  }

  // Exposed pale heartwood cut face with concentric ring ticks facing the gap
  const ringY = isTop ? cy + ch - 4 : cy + P;
  pxRect(ctx, cx + P * 2, ringY, cw - P * 4, 3, '#D8BA8E');
  pxRect(ctx, cx + P * 3, ringY + 1, cw - P * 6, 1, '#A68356');
  pxRect(ctx, cx + P * 6, ringY + 1, cw - P * 12, 1, '#7D5E3A');

  // Lush pixel moss blanket draped over the outer edge of the collar
  const mossTopY = isTop ? cy - 2 : cy + ch - 5;
  for (let gx = 0; gx < cols; gx++) {
    const wave = Math.sin(gx * 0.72 + (isTop ? 1.2 : 3.5));
    if (wave < -0.55) continue;
    const mH = wave > 0.45 ? 6 : 4;
    const px = cx + P + gx * P;
    const mY = isTop ? mossTopY : mossTopY + (6 - mH) - 1;
    pxRect(ctx, px, mY - 2, P, mH + 4, OUTLINE);
    pxRect(ctx, px, mY, P, mH, gx < cols * 0.42 ? '#65A30D' : '#3F6212');
    pxRect(ctx, px, mY, P, 2, gx < cols * 0.38 ? '#BEF264' : '#84CC16');
  }

  // Faint pulsing emerald rune pips along collar center on rune trees
  if (hasRunes) {
    const glow = 0.55 + 0.45 * Math.sin(elapsed * 3.1);
    ctx.save();
    ctx.globalAlpha = glow;
    for (const rx of [cx + 16, cx + cw * 0.5 - 2, cx + cw - 20]) {
      pxRect(ctx, rx, cy + 8, 4, 4, '#4ADE80');
      pxRect(ctx, rx + 1, cy + 9, 2, 2, '#DCFCE7');
    }
    ctx.restore();
  }
}

/** Draw hanging swaying pixel vines with tiny leaves */
function drawPixelVine(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  length: number,
  seed: number,
  elapsed: number
) {
  const segs = Math.max(3, Math.floor(length / 6));
  let vx = anchorX;
  let vy = anchorY;
  for (let i = 0; i < segs; i++) {
    const sway = Math.sin(elapsed * 2.2 + seed + i * 0.55) * (0.4 + i * 0.25);
    const nx = vx + sway;
    const ny = vy + 6;
    pxRect(ctx, nx - 1, vy, 4, 6, OUTLINE);
    pxRect(ctx, nx, vy, 2, 6, i % 2 === 0 ? '#4D7C0F' : '#365314');
    if (i % 2 === 1) {
      const side = i % 4 === 1 ? -4 : 2;
      pxRect(ctx, nx + side - 1, ny - 4, 5, 4, OUTLINE);
      pxRect(ctx, nx + side, ny - 3, 3, 2, i < segs - 1 ? '#84CC16' : '#A3E635');
    }
    vx = nx;
    vy = ny;
  }
}

/** Draw a lush pixel-art canopy leaf cluster clinging to the ceiling */
function drawCeilingCanopy(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  width: number
) {
  const puffs = [
    { ox: -width * 0.52, oy: 8, rx: 18, ry: 12 },
    { ox: -width * 0.16, oy: 12, rx: 22, ry: 14 },
    { ox: width * 0.22, oy: 10, rx: 20, ry: 13 },
    { ox: width * 0.54, oy: 7, rx: 17, ry: 11 },
  ];
  // Outline silhouettes
  for (const p of puffs) {
    pxRect(ctx, centerX + p.ox - p.rx - 2, p.oy - p.ry, p.rx * 2 + 4, p.ry * 2 + 2, OUTLINE);
  }
  // Shaded deep green base
  for (const p of puffs) {
    pxRect(ctx, centerX + p.ox - p.rx, p.oy - p.ry, p.rx * 2, p.ry * 2, '#1A3414');
    pxRect(ctx, centerX + p.ox - p.rx + 2, p.oy - p.ry + 2, p.rx * 2 - 6, p.ry * 1.4, '#365314');
    pxRect(ctx, centerX + p.ox - p.rx + 4, p.oy - p.ry + 2, p.rx * 1.2, Math.max(4, p.ry * 0.7), '#65A30D');
    pxRect(ctx, centerX + p.ox - p.rx + 6, p.oy - p.ry + 2, Math.max(4, p.rx * 0.5), 4, '#A3E635');
  }
}

/** Draw gnarled flared pixel roots gripping the mossy earth */
function drawGroundRoots(
  ctx: CanvasRenderingContext2D,
  x: number,
  w: number,
  playableH: number
) {
  // Left flaring root
  pxRect(ctx, x - 14, playableH - 10, 16, 10, OUTLINE);
  pxRect(ctx, x - 8, playableH - 18, 12, 18, OUTLINE);
  pxRect(ctx, x - 12, playableH - 8, 14, 8, '#5E422B');
  pxRect(ctx, x - 6, playableH - 16, 10, 16, '#6F5036');
  pxRect(ctx, x - 10, playableH - 8, 10, 2, '#8F6C48');
  // Moss tuft on left root
  pxRect(ctx, x - 10, playableH - 11, 8, 3, '#65A30D');
  pxRect(ctx, x - 8, playableH - 11, 4, 2, '#A3E635');

  // Right flaring root (darker shadow side)
  pxRect(ctx, x + w - 2, playableH - 10, 16, 10, OUTLINE);
  pxRect(ctx, x + w - 4, playableH - 18, 12, 18, OUTLINE);
  pxRect(ctx, x + w - 2, playableH - 8, 14, 8, '#332215');
  pxRect(ctx, x + w - 4, playableH - 16, 10, 16, '#271A10');
  pxRect(ctx, x + w, playableH - 10, 8, 2, '#4D7C0F');

  // Cute tiny glowing mushroom beside root
  drawPixelMushroomCluster(ctx, x - 10, playableH - 4, -1, 0.75);
}

/** Draw pixel-art faceted glowing Golden Amber sap drop between pillars */
export function drawPixelAmber(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  elapsed: number,
  pillarId: number
) {
  const pulse = 0.75 + 0.25 * Math.sin(elapsed * 5.2 + pillarId);
  const ix = Math.round(ax);
  const iy = Math.round(ay);

  // Soft pixel radial glow halo (warm Eldoria amber firelight)
  const glow = ctx.createRadialGradient(ix, iy, 3, ix, iy, 28 * pulse);
  glow.addColorStop(0, 'rgba(253, 224, 71, 0.52)');
  glow.addColorStop(0.5, 'rgba(245, 158, 11, 0.24)');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(ix, iy, 28 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Crisp 2px pixel teardrop crystal
  const rows: Array<[number, number, string]> = [
    [-1, -10, OUTLINE],
    [-2, -8, OUTLINE],
    [-4, -6, OUTLINE],
    [-5, -4, OUTLINE],
    [-6, -2, OUTLINE],
    [-7, 0, OUTLINE],
    [-7, 2, OUTLINE],
    [-6, 4, OUTLINE],
    [-5, 6, OUTLINE],
    [-3, 8, OUTLINE],
  ];
  const widths = [2, 4, 8, 10, 12, 14, 14, 12, 10, 6];
  for (let i = 0; i < rows.length; i++) {
    pxRect(ctx, ix + rows[i][0], iy + rows[i][1], widths[i], 2, OUTLINE);
  }
  // Inner glowing amber facets
  pxRect(ctx, ix - 1, iy - 8, 2, 2, '#FEF3C7');
  pxRect(ctx, ix - 2, iy - 6, 4, 2, '#FDE047');
  pxRect(ctx, ix - 3, iy - 4, 6, 2, '#FBBF24');
  pxRect(ctx, ix - 4, iy - 2, 8, 2, '#F59E0B');
  pxRect(ctx, ix - 5, iy, 10, 2, '#F59E0B');
  pxRect(ctx, ix - 5, iy + 2, 10, 2, '#D97706');
  pxRect(ctx, ix - 4, iy + 4, 8, 2, '#B45309');
  pxRect(ctx, ix - 2, iy + 6, 4, 2, '#92400E');

  // Bright left specular facet & tiny fossilized speck inside amber
  pxRect(ctx, ix - 3, iy - 2, 2, 4, '#FEF9C3');
  pxRect(ctx, ix - 2, iy - 4, 2, 2, '#FFFFFF');
  pxRect(ctx, ix + 1, iy + 1, 2, 2, '#78350F');
  pxRect(ctx, ix + 2, iy + 2, 1, 1, '#451A03');

  // Orbiting pixel firefly sparkles
  for (let s = 0; s < 2; s++) {
    const ang = elapsed * 3.1 + pillarId + s * Math.PI;
    const sx = Math.round(ix + Math.cos(ang) * 16);
    const sy = Math.round(iy + Math.sin(ang) * 12);
    pxRect(ctx, sx - 1, sy - 1, 2, 2, s === 0 ? '#FEF08A' : '#FBBF24');
  }
}

/** Main ancient Eldoria tree pillar renderer (preserves exact pillar width & gap bounds) */
export function drawEldoriaTreePillar(
  ctx: CanvasRenderingContext2D,
  p: EldoriaPillar,
  pillarWidth: number,
  playableH: number,
  elapsed: number
) {
  const topH = Math.round(p.gapY - p.gapH / 2);
  const bottomY = Math.round(p.gapY + p.gapH / 2);
  const bottomH = playableH - bottomY;
  const hasRunes = p.id % 3 === 0;
  const barkTile = getBarkTile(pillarWidth, hasRunes);
  const texH = barkTile.height;
  const px = Math.round(p.x);

  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;

  // --- TOP ANCIENT TREE TRUNK ---
  if (topH > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, 0, pillarWidth, Math.max(0, topH - 18));
    ctx.clip();
    const yOff = (p.id * 47) % texH;
    for (let ty = -yOff; ty < topH; ty += texH) {
      ctx.drawImage(barkTile, px, ty);
    }
    ctx.restore();

    // Shelf mushrooms tucked on outer edges well above the gap collar
    if (topH > 72) {
      drawPixelMushroomCluster(ctx, px + 2, topH - 52, -1, 0.9);
    }
    if (topH > 110) {
      drawPixelMushroomCluster(ctx, px + pillarWidth - 2, 54, 1, 0.8);
    }

    // Lush ceiling canopy foliage hugging the top border
    drawCeilingCanopy(ctx, px + pillarWidth * 0.5, pillarWidth);

    // Rounded gnarled crown collar facing the flyable gap
    drawPixelCrownCollar(ctx, px, topH, pillarWidth, true, hasRunes, elapsed);

    // Hanging swaying mossy vines tucked cleanly to outer sides
    const vineLen1 = 18 + (p.id % 3) * 7;
    const vineLen2 = 12 + ((p.id + 1) % 3) * 6;
    drawPixelVine(ctx, px - 1, Math.max(4, topH - 8), vineLen1, p.vineSeed, elapsed);
    drawPixelVine(ctx, px + pillarWidth - 1, Math.max(4, topH - 6), vineLen2, p.vineSeed + 2.1, elapsed);
  }

  // --- BOTTOM ANCIENT TREE TRUNK ---
  if (bottomH > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, bottomY + 18, pillarWidth, Math.max(0, bottomH - 18));
    ctx.clip();
    const yOff = (p.id * 73) % texH;
    for (let ty = bottomY - yOff; ty < playableH; ty += texH) {
      ctx.drawImage(barkTile, px, ty);
    }
    ctx.restore();

    // Cute sprouting leafy twig on lower trunk side
    if (bottomH > 76) {
      const twigY = bottomY + Math.min(bottomH - 38, 62);
      pxRect(ctx, px - 10, twigY - 2, 12, 6, OUTLINE);
      pxRect(ctx, px - 8, twigY, 10, 3, '#6C5035');
      pxRect(ctx, px - 14, twigY - 7, 10, 8, OUTLINE);
      pxRect(ctx, px - 12, twigY - 5, 6, 4, '#65A30D');
      pxRect(ctx, px - 12, twigY - 5, 3, 2, '#BEF264');
    }

    // Glowing shelf mushrooms on outer bark edge
    if (bottomH > 95) {
      drawPixelMushroomCluster(ctx, px + pillarWidth - 2, bottomY + 56, 1, 0.85);
    }

    // Flared mossy roots gripping the Eldoria earth
    drawGroundRoots(ctx, px, pillarWidth, playableH);

    // Rounded gnarled crown collar facing the flyable gap
    drawPixelCrownCollar(ctx, px, bottomY, pillarWidth, false, hasRunes, elapsed);
  }

  // --- GOLDEN AMBER SAP DROP ---
  if (p.hasAmber && !p.amberCollected) {
    const ax = px + pillarWidth / 2;
    const ay = p.gapY + p.amberOffsetY + Math.sin(elapsed * 4.2 + p.id) * 6;
    drawPixelAmber(ctx, ax, ay, elapsed, p.id);
  }

  ctx.imageSmoothingEnabled = prevSmooth;
}

// ---------------------------------------------------------------------------
// 2. Seamless Eldoria Mossy Earth Ground Tile (256 × 66 crisp pixels)
// ---------------------------------------------------------------------------

let groundTileCache: HTMLCanvasElement | null = null;
export const GROUND_TILE_W = 256;

export function getEldoriaGroundTile(groundH: number): HTMLCanvasElement {
  if (groundTileCache && groundTileCache.height === groundH) {
    return groundTileCache;
  }
  const off = document.createElement('canvas');
  off.width = GROUND_TILE_W;
  off.height = groundH;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  const P = 2;
  const cols = GROUND_TILE_W / P;
  const rows = Math.ceil(groundH / P);
  const soilRamp = ['#140C08', '#22140D', '#352014', '#4B2F1D', '#623E27', '#7A5034'];

  // Layered pixel-dithered forest soil
  for (let gy = 0; gy < rows; gy++) {
    const depth = gy / rows;
    for (let gx = 0; gx < cols; gx++) {
      const n = hash2d(gx, gy, 42);
      const strata = Math.sin(gy * 0.45 + Math.sin(gx * 0.16) * 1.4) * 0.12;
      const lum = (1 - depth) * 0.85 + strata + (n - 0.5) * 0.25;
      const idx = Math.max(0, Math.min(soilRamp.length - 1, Math.floor(lum * soilRamp.length)));
      ctx.fillStyle = soilRamp[idx];
      ctx.fillRect(gx * P, gy * P, P, P);
    }
  }

  // Tangled dark underground tree roots
  for (const [rx, ry, rw] of [
    [18, 22, 34],
    [122, 38, 42],
    [194, 24, 30],
  ]) {
    pxRect(ctx, rx, ry, rw, 6, '#1E120B');
    pxRect(ctx, rx + 2, ry + 1, rw - 4, 2, '#593A25');
  }

  // Mossy embedded cobblestones & pebbles
  for (const [sx, sy, sw, sh] of [
    [38, 32, 22, 12],
    [98, 28, 18, 10],
    [168, 36, 24, 12],
    [226, 30, 18, 10],
  ]) {
    pxRect(ctx, sx, sy, sw, sh, OUTLINE);
    pxRect(ctx, sx + 2, sy + 2, sw - 4, sh - 4, '#5B534B');
    pxRect(ctx, sx + 2, sy + 2, sw - 8, 3, '#8A8177');
    pxRect(ctx, sx + 2, sy + 2, 6, 2, '#65A30D'); // tiny moss speck on stone
  }

  // Embedded spiral ammonite fossil (nod to original dino theme!)
  for (const fx of [72, 200]) {
    const fy = 46;
    pxRect(ctx, fx - 8, fy - 8, 16, 16, '#1A110C');
    pxRect(ctx, fx - 6, fy - 6, 12, 12, '#B6A07C');
    pxRect(ctx, fx - 4, fy - 4, 8, 8, '#6B563D');
    pxRect(ctx, fx - 2, fy - 2, 6, 6, '#D9C7A3');
    pxRect(ctx, fx, fy, 2, 2, '#3D2B1D');
  }

  // Cast dark shadow under overhanging moss turf
  pxRect(ctx, 0, 12, GROUND_TILE_W, 6, 'rgba(10, 6, 4, 0.62)');

  // Lush overhanging Eldoria moss & grass ledge
  for (let gx = 0; gx < cols; gx++) {
    const overhang = Math.sin(gx * 0.48) > 0.25 ? 2 : Math.cos(gx * 0.31) > 0.5 ? 1 : 0;
    const h = 6 + overhang;
    const px = gx * P;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(px, h * P, P, P);
    for (let gy = 0; gy < h; gy++) {
      if (gy === 0) {
        ctx.fillStyle = (gx & 1) === 0 ? '#BEF264' : '#A3E635';
      } else if (gy === 1) {
        ctx.fillStyle = hash2d(gx, gy, 9) > 0.4 ? '#84CC16' : '#A3E635';
      } else if (gy < h - 2) {
        ctx.fillStyle = hash2d(gx, gy, 9) > 0.35 ? '#4D7C0F' : '#65A30D';
      } else {
        ctx.fillStyle = '#365314';
      }
      ctx.fillRect(px, gy * P, P, P);
    }
    // Crisp dark top lip line separating play area from ground
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(px, 0, P, P);
  }

  // Tiny glowing golden mushroom tufts & fallen amber leaves on top edge
  for (const mx of [24, 148, 214]) {
    pxRect(ctx, mx, 2, 6, 4, '#F59E0B');
    pxRect(ctx, mx + 1, 2, 2, 2, '#FEF08A');
  }
  for (const lx of [64, 112, 182]) {
    pxRect(ctx, lx, 3, 4, 2, '#D97706');
  }

  groundTileCache = off;
  return off;
}

// ---------------------------------------------------------------------------
// 3. Procedural Pixel-Art Sky Fallback (when backdrop JPGs load or fail)
// ---------------------------------------------------------------------------

export function drawProceduralEldoriaSky(
  ctx: CanvasRenderingContext2D,
  w: number,
  playableH: number,
  nightFactor: number
) {
  const bands = 14;
  const bandH = Math.ceil(playableH / bands);
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    const dayCols = ['#1F4258', '#2F5A6A', '#4E7A74', '#8DA584', '#DFB67B', '#F2C98A'];
    const nightCols = ['#090F24', '#111A3A', '#1B2852', '#263963', '#2E4F6C', '#386274'];
    const pal = nightFactor > 0.5 ? nightCols : dayCols;
    const idx = Math.min(pal.length - 1, Math.floor(t * pal.length));
    ctx.fillStyle = pal[idx];
    ctx.fillRect(0, i * bandH, w, bandH + 1);
  }
}

/** Floating golden Eldoria fireflies / spores drifting across the forest air */
export function drawEldoriaFireflies(
  ctx: CanvasRenderingContext2D,
  w: number,
  playableH: number,
  elapsed: number,
  nightFactor: number
) {
  const count = 18;
  const visibility = 0.45 + nightFactor * 0.55;
  for (let i = 0; i < count; i++) {
    const fx = ((i * 97 + elapsed * (8 + (i % 4) * 3)) % (w + 40)) - 20;
    const fy =
      playableH -
      48 -
      ((i * 53) % Math.round(playableH * 0.72)) +
      Math.sin(elapsed * (1.6 + (i % 3) * 0.4) + i) * 14;
    const blink = 0.35 + 0.65 * Math.max(0, Math.sin(elapsed * 2.8 + i * 1.9));
    const a = blink * visibility;
    if (a < 0.08) continue;

    ctx.globalAlpha = a * 0.36;
    pxRect(ctx, fx - 2, fy - 2, 6, 6, '#FDE047');
    ctx.globalAlpha = a;
    pxRect(ctx, fx, fy, 2, 2, i % 4 === 0 ? '#86EFAC' : '#FEF9C3');
  }
  ctx.globalAlpha = 1;
}
