/**
 * High-detail 32-bit Eldoria pixel-art Pterodactyl sprite generator.
 * Renders crisp offscreen canvases (zero anti-aliasing blur, 1px dark ink outline,
 * multi-step color ramps, Bayer-dithered backlit wing membranes, bone ribs, claws,
 * scales, glowing slit eye) cached per cosmetic palette and animation frame.
 */

export interface PterodactylPalette {
  body: string;
  dark: string;
  belly: string;
  crest: string;
}

export type PteroFrameKey = 'up' | 'mid_up' | 'mid_down' | 'down';

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface SpriteRamp {
  outline: RGB;
  skinDeep: RGB;
  skinDark: RGB;
  skinMid: RGB;
  skinLight: RGB;
  skinRim: RGB;
  farDark: RGB;
  farMid: RGB;
  memDeep: RGB;
  memDark: RGB;
  memMid: RGB;
  memGlow: RGB;
  memVein: RGB;
  bellyDark: RGB;
  bellyMid: RGB;
  bellyLight: RGB;
  crestDark: RGB;
  crestMid: RGB;
  crestLight: RGB;
  beakDeep: RGB;
  beakDark: RGB;
  beakMid: RGB;
  beakLight: RGB;
  clawDark: RGB;
  clawLight: RGB;
  eyeGlow: RGB;
  eyeCore: RGB;
  pupil: RGB;
  mouthDark: RGB;
  tongue: RGB;
}

const SPRITE_W = 68;
const SPRITE_H = 56;
// Body core sits near (33, 29) so the sprite aligns cleanly with DINO_HIT_RADIUS around (0, 0)
export const PTERO_ANCHOR_X = 33;
export const PTERO_ANCHOR_Y = 29;
export const PTERO_WIDTH = SPRITE_W;
export const PTERO_HEIGHT = SPRITE_H;

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function parseHex(hex: string): RGB {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return {
    r: clampByte(a.r + (b.r - a.r) * t),
    g: clampByte(a.g + (b.g - a.g) * t),
    b: clampByte(a.b + (b.b - a.b) * t),
  };
}

function buildRamp(p: PterodactylPalette): SpriteRamp {
  const body = parseHex(p.body);
  const dark = parseHex(p.dark);
  const belly = parseHex(p.belly);
  const crest = parseHex(p.crest);
  const warmWhite: RGB = { r: 255, g: 248, b: 224 };
  const deepInk: RGB = { r: 20, g: 13, b: 10 };
  const amberHot: RGB = { r: 251, g: 176, b: 64 };
  const emberDeep: RGB = { r: 68, g: 24, b: 18 };

  // Backlit leathery wing membrane inspired by Eldoria's dragon.png
  const memBase = mixRgb(body, amberHot, 0.34);
  const memDark = mixRgb(dark, emberDeep, 0.42);
  const memDeep = mixRgb(memDark, deepInk, 0.45);
  const memMid = mixRgb(memBase, crest, 0.32);
  const memGlow = mixRgb(memMid, warmWhite, 0.38);
  const memVein = mixRgb(crest, { r: 254, g: 226, b: 138 }, 0.48);

  return {
    outline: deepInk,
    skinDeep: mixRgb(dark, deepInk, 0.48),
    skinDark: dark,
    skinMid: body,
    skinLight: mixRgb(body, warmWhite, 0.3),
    skinRim: mixRgb(body, warmWhite, 0.56),
    farDark: mixRgb(dark, deepInk, 0.58),
    farMid: mixRgb(dark, { r: 28, g: 24, b: 36 }, 0.34),
    memDeep,
    memDark,
    memMid,
    memGlow,
    memVein,
    bellyDark: mixRgb(belly, dark, 0.45),
    bellyMid: mixRgb(belly, warmWhite, 0.12),
    bellyLight: mixRgb(belly, warmWhite, 0.48),
    crestDark: mixRgb(crest, deepInk, 0.4),
    crestMid: crest,
    crestLight: mixRgb(crest, warmWhite, 0.45),
    beakDeep: { r: 92, g: 46, b: 18 },
    beakDark: mixRgb(crest, { r: 120, g: 62, b: 22 }, 0.52),
    beakMid: mixRgb(crest, { r: 245, g: 192, b: 78 }, 0.55),
    beakLight: { r: 255, g: 242, b: 188 },
    clawDark: { r: 162, g: 142, b: 112 },
    clawLight: { r: 248, g: 240, b: 214 },
    eyeGlow: { r: 251, g: 191, b: 36 },
    eyeCore: { r: 255, g: 251, b: 222 },
    pupil: { r: 18, g: 10, b: 8 },
    mouthDark: { r: 58, g: 16, b: 22 },
    tongue: { r: 218, g: 82, b: 74 },
  };
}

/** Simple integer pixel buffer with alpha + layer tagging for crisp outlining. */
class PixelCanvas {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray;
  readonly occupied: Uint8Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
    this.occupied = new Uint8Array(w * h);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.w && y >= 0 && y < this.h;
  }

  set(x: number, y: number, c: RGB, a = 255) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return;
    const idx = iy * this.w + ix;
    const p = idx * 4;
    this.data[p] = c.r;
    this.data[p + 1] = c.g;
    this.data[p + 2] = c.b;
    this.data[p + 3] = a;
    if (a > 0) this.occupied[idx] = 1;
  }

  isFilled(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    return this.occupied[y * this.w + x] === 1;
  }

  line(x0: number, y0: number, x1: number, y1: number, c: RGB, thickness = 1) {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      if (thickness <= 1) {
        this.set(ix0, iy0, c);
      } else {
        const r = Math.max(0, Math.round(thickness - 1));
        for (let oy = -r; oy <= r; oy++) {
          for (let ox = -r; ox <= r; ox++) {
            if (ox * ox + oy * oy <= r * r + 0.45) {
              this.set(ix0 + ox, iy0 + oy, c);
            }
          }
        }
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = err * 2;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  ellipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    colorAt: (x: number, y: number, nx: number, ny: number) => RGB | null
  ) {
    const minX = Math.max(0, Math.floor(cx - rx - 1));
    const maxX = Math.min(this.w - 1, Math.ceil(cx + rx + 1));
    const minY = Math.max(0, Math.floor(cy - ry - 1));
    const maxY = Math.min(this.h - 1, Math.ceil(cy + ry + 1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          const c = colorAt(x, y, nx, ny);
          if (c) this.set(x, y, c);
        }
      }
    }
  }

  /** Scanline polygon fill with per-pixel shader callback */
  poly(
    pts: ReadonlyArray<[number, number]>,
    colorAt: (x: number, y: number, minX: number, maxX: number, minY: number, maxY: number) => RGB | null
  ) {
    if (pts.length < 3) return;
    let minY = this.h;
    let maxY = 0;
    let minX = this.w;
    let maxX = 0;
    for (const [x, y] of pts) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
    const yStart = Math.max(0, Math.floor(minY));
    const yEnd = Math.min(this.h - 1, Math.ceil(maxY));
    const n = pts.length;

    for (let y = yStart; y <= yEnd; y++) {
      const scanY = y + 0.5;
      const intersections: number[] = [];
      for (let i = 0; i < n; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % n];
        if ((y1 <= scanY && y2 > scanY) || (y2 <= scanY && y1 > scanY)) {
          const t = (scanY - y1) / (y2 - y1);
          intersections.push(x1 + t * (x2 - x1));
        }
      }
      intersections.sort((a, b) => a - b);
      for (let i = 0; i + 1 < intersections.length; i += 2) {
        const xStart = Math.max(0, Math.ceil(intersections[i] - 0.5));
        const xEnd = Math.min(this.w - 1, Math.floor(intersections[i + 1] - 0.5));
        for (let x = xStart; x <= xEnd; x++) {
          const c = colorAt(x, y, minX, maxX, minY, maxY);
          if (c) this.set(x, y, c);
        }
      }
    }
  }

  /** Crisp 4-neighbor outer pixel outline (plus selective subtle dark corners) */
  applyOutline(outline: RGB) {
    const toOutline: Array<[number, number]> = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.isFilled(x, y)) continue;
        if (
          this.isFilled(x - 1, y) ||
          this.isFilled(x + 1, y) ||
          this.isFilled(x, y - 1) ||
          this.isFilled(x, y + 1)
        ) {
          toOutline.push([x, y]);
        }
      }
    }
    for (const [x, y] of toOutline) {
      this.set(x, y, outline);
    }
  }

  toCanvas(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = this.w;
    off.height = this.h;
    const ctx = off.getContext('2d');
    if (ctx) {
      const img = new ImageData(new Uint8ClampedArray(this.data), this.w, this.h);
      ctx.putImageData(img, 0, 0);
    }
    return off;
  }
}

interface WingPose {
  // Far wing (behind torso)
  farElbow: [number, number];
  farWrist: [number, number];
  farTip: [number, number];
  farScallop1: [number, number];
  farScallop2: [number, number];
  // Near wing (in front of torso)
  elbow: [number, number];
  wrist: [number, number];
  tip: [number, number];
  finger2: [number, number];
  finger3: [number, number];
  scallop1: [number, number];
  scallop2: [number, number];
  scallop3: [number, number];
  bodyLift: number;
  beakOpen: boolean;
  legsDrop: number;
}

const WING_POSES: Record<PteroFrameKey, WingPose> = {
  up: {
    farElbow: [35, 18],
    farWrist: [40, 10],
    farTip: [28, 3],
    farScallop1: [27, 12],
    farScallop2: [28, 20],
    elbow: [28, 19],
    wrist: [24, 9],
    tip: [9, 3],
    finger2: [15, 12],
    finger3: [19, 20],
    scallop1: [11, 10],
    scallop2: [16, 17],
    scallop3: [23, 24],
    bodyLift: 1,
    beakOpen: true,
    legsDrop: 1,
  },
  mid_up: {
    farElbow: [36, 20],
    farWrist: [44, 16],
    farTip: [37, 11],
    farScallop1: [34, 18],
    farScallop2: [31, 24],
    elbow: [27, 22],
    wrist: [20, 14],
    tip: [4, 13],
    finger2: [12, 19],
    finger3: [18, 25],
    scallop1: [9, 18],
    scallop2: [15, 22],
    scallop3: [23, 28],
    bodyLift: 0,
    beakOpen: false,
    legsDrop: 0,
  },
  mid_down: {
    farElbow: [36, 26],
    farWrist: [44, 29],
    farTip: [36, 36],
    farScallop1: [33, 33],
    farScallop2: [30, 31],
    elbow: [27, 30],
    wrist: [21, 34],
    tip: [5, 39],
    finger2: [13, 35],
    finger3: [19, 32],
    scallop1: [10, 37],
    scallop2: [17, 33],
    scallop3: [24, 32],
    bodyLift: -1,
    beakOpen: false,
    legsDrop: 0,
  },
  down: {
    farElbow: [35, 31],
    farWrist: [42, 41],
    farTip: [31, 49],
    farScallop1: [28, 42],
    farScallop2: [27, 36],
    elbow: [28, 33],
    wrist: [25, 43],
    tip: [9, 52],
    finger2: [15, 43],
    finger3: [20, 36],
    scallop1: [12, 46],
    scallop2: [18, 39],
    scallop3: [24, 34],
    bodyLift: -2,
    beakOpen: true,
    legsDrop: -1,
  },
};

function ditherPick(x: number, y: number, t: number, a: RGB, b: RGB): RGB {
  const threshold = (BAYER_4X4[y & 3][x & 3] + 0.5) / 16;
  return t > threshold ? b : a;
}

function renderPterodactylFrame(
  ramp: SpriteRamp,
  poseKey: PteroFrameKey,
  eyeMode: 'open' | 'blink' | 'dead'
): HTMLCanvasElement {
  const pc = new PixelCanvas(SPRITE_W, SPRITE_H);
  const pose = WING_POSES[poseKey] ?? WING_POSES.mid_up;
  const by = pose.bodyLift;

  // 1. Far wing (behind torso, shaded darker for strong 3D separation)
  const shoulderFar: [number, number] = [33, 27 + by];
  const farHip: [number, number] = [27, 31 + by];
  pc.poly(
    [
      shoulderFar,
      pose.farElbow,
      pose.farWrist,
      pose.farTip,
      pose.farScallop1,
      pose.farScallop2,
      farHip,
    ],
    (x, y, _minX, maxX, minY, maxY) => {
      const ty = maxY > minY ? (y - minY) / (maxY - minY) : 0;
      const tx = maxX > 0 ? (maxX - x) / 18 : 0;
      const lit = Math.max(0, Math.min(1, ty * 0.55 + (1 - tx) * 0.35));
      return ditherPick(x, y, lit, ramp.memDeep, ramp.farMid);
    }
  );
  // Far wing leading arm bone
  pc.line(shoulderFar[0], shoulderFar[1], pose.farElbow[0], pose.farElbow[1], ramp.farMid, 1.4);
  pc.line(pose.farElbow[0], pose.farElbow[1], pose.farWrist[0], pose.farWrist[1], ramp.farDark, 1.2);
  pc.line(pose.farWrist[0], pose.farWrist[1], pose.farTip[0], pose.farTip[1], ramp.farDark, 1);

  // 2. Trailing clawed hind legs & small tail stub (left side of torso)
  const ld = pose.legsDrop;
  // Back leg
  pc.line(25, 32 + by, 17, 36 + by + ld, ramp.farDark, 1.3);
  pc.line(17, 36 + by + ld, 13, 39 + by + ld, ramp.farDark, 1);
  pc.set(12, 39 + by + ld, ramp.clawDark);
  pc.set(12, 40 + by + ld, ramp.clawDark);
  // Front leg
  pc.line(24, 33 + by, 15, 39 + by + ld, ramp.skinDark, 1.6);
  pc.line(15, 39 + by + ld, 11, 41 + by + ld, ramp.skinMid, 1.2);
  pc.set(10, 41 + by + ld, ramp.clawLight);
  pc.set(10, 42 + by + ld, ramp.clawDark);
  pc.set(11, 43 + by + ld, ramp.clawDark);
  // Small spiked tail stub
  pc.poly(
    [
      [24, 29 + by],
      [18, 30 + by],
      [16, 32 + by],
      [24, 33 + by],
    ],
    (_x, y) => (y < 31 + by ? ramp.skinMid : ramp.skinDeep)
  );
  pc.set(18, 29 + by, ramp.crestDark);
  pc.set(20, 29 + by, ramp.crestMid);

  // 3. Swept-back cranial crest (behind skull edge)
  pc.poly(
    [
      [41, 21 + by],
      [35, 16 + by],
      [27, 13 + by],
      [20, 12 + by],
      [25, 16 + by],
      [32, 20 + by],
      [38, 23 + by],
    ],
    (x, y) => {
      const distTop = (23 + by - y) / 11;
      // Classic pteranodon banded stripes across crest
      const stripe = (x + y) % 5 === 0;
      if (distTop > 0.72) return stripe ? ramp.crestMid : ramp.crestLight;
      if (distTop > 0.35) return stripe ? ramp.crestDark : ramp.crestMid;
      return ramp.crestDark;
    }
  );
  // Bright sunlit upper crest rim
  pc.line(40, 20 + by, 21, 12 + by, ramp.crestLight, 1);

  // 4. Muscular arched torso + scaled chest
  pc.ellipse(31, 30 + by, 9.2, 6.4, (x, y, nx, ny) => {
    const shade = ny * 0.65 - nx * 0.25;
    // Armored underbelly plate on bottom half
    if (ny > 0.22 && nx > -0.55) {
      const rib = (x + 1) % 3 === 0;
      if (ny > 0.62) return ramp.bellyDark;
      return rib ? ramp.bellyDark : ditherPick(x, y, 0.75 - ny * 0.5, ramp.bellyMid, ramp.bellyLight);
    }
    // Back/flank pixel scales
    const scaleEdge = (x % 3 === 0 && (y + Math.floor(x / 3)) % 2 === 0);
    if (shade < -0.45) return ramp.skinRim;
    if (shade < -0.15) return scaleEdge ? ramp.skinMid : ramp.skinLight;
    if (shade < 0.25) return scaleEdge ? ramp.skinDark : ramp.skinMid;
    return ramp.skinDeep;
  });

  // 5. Dorsal ridge spikes down neck & back
  for (const [sx, sy] of [
    [25, 25 + by],
    [29, 24 + by],
    [33, 24 + by],
    [37, 23 + by],
  ]) {
    pc.set(sx, sy, ramp.crestMid);
    pc.set(sx - 1, sy, ramp.crestLight);
  }

  // 6. Arching neck connecting torso to head
  pc.poly(
    [
      [35, 24 + by],
      [41, 20 + by],
      [45, 25 + by],
      [40, 31 + by],
      [35, 34 + by],
    ],
    (x, y) => {
      if (y > 28 + by && x >= 37) {
        return (x + y) % 3 === 0 ? ramp.bellyDark : ramp.bellyMid;
      }
      if (y < 23 + by) return ramp.skinLight;
      return (x + y) % 4 === 0 ? ramp.skinDark : ramp.skinMid;
    }
  );

  // 7. Armored skull + long pointed beak
  const jawGap = pose.beakOpen ? 3 : 0;
  // Upper skull & long spear beak
  pc.poly(
    [
      [38, 22 + by],
      [42, 18 + by],
      [48, 20 + by],
      [64, 24 + by], // beak tip
      [62, 26 + by],
      [46, 26 + by],
      [39, 26 + by],
    ],
    (x, y) => {
      if (x >= 48) {
        // Long horned beak with upper specular ridge
        if (y <= 21 + by + (x - 48) * 0.22) return ramp.beakLight;
        if (y <= 24 + by + (x - 48) * 0.08) return ramp.beakMid;
        return ramp.beakDark;
      }
      if (y <= 20 + by) return ramp.skinRim;
      if (y <= 23 + by) return ramp.skinLight;
      return ramp.skinMid;
    }
  );
  // Crisp brow ridge over eye
  pc.line(41, 19 + by, 47, 21 + by, ramp.skinDeep, 1);
  // Nostril pixel notch on beak
  pc.set(50, 22 + by, ramp.beakDeep);
  pc.set(51, 22 + by, ramp.beakDeep);

  // Dark mouth interior & tongue when open during hard flap
  if (pose.beakOpen) {
    pc.poly(
      [
        [45, 25 + by],
        [57, 25 + by],
        [47, 26 + by + jawGap],
        [43, 26 + by + jawGap],
      ],
      (_x, y) => (y >= 26 + by + jawGap - 1 ? ramp.tongue : ramp.mouthDark)
    );
  }

  // Lower jaw
  pc.poly(
    [
      [40, 26 + by],
      [47, 26 + by],
      [60, 26 + by + jawGap],
      [58, 27 + by + jawGap],
      [45, 29 + by + Math.round(jawGap * 0.4)],
      [39, 28 + by],
    ],
    (x, y) => {
      if (x >= 48) {
        return y >= 27 + by + Math.round(jawGap * 0.5) ? ramp.beakDeep : ramp.beakDark;
      }
      return y >= 28 + by ? ramp.bellyDark : ramp.bellyMid;
    }
  );

  // Tiny sharp beak edge serration pixels
  if (pose.beakOpen) {
    for (let tx = 49; tx <= 55; tx += 3) {
      pc.set(tx, 26 + by, ramp.clawLight);
    }
  }

  // 8. Expressive glowing predator eye
  const ex = 44;
  const ey = 22 + by;
  if (eyeMode === 'open') {
    pc.set(ex - 1, ey, ramp.eyeGlow);
    pc.set(ex, ey - 1, ramp.eyeGlow);
    pc.set(ex, ey, ramp.eyeCore);
    pc.set(ex + 1, ey, ramp.eyeGlow);
    pc.set(ex, ey + 1, ramp.eyeGlow);
    // Fierce vertical slit pupil + tiny glint
    pc.set(ex + 1, ey, ramp.pupil);
    pc.set(ex + 1, ey + 1, ramp.pupil);
    pc.set(ex - 1, ey - 1, ramp.skinDeep); // angry brow corner
    pc.set(ex, ey - 2, ramp.skinDeep);
    pc.set(ex + 1, ey - 1, ramp.skinDeep);
    pc.set(ex, ey, { r: 255, g: 255, b: 255 }); // specular glint
  } else if (eyeMode === 'blink') {
    pc.line(ex - 1, ey, ex + 2, ey, ramp.skinDeep, 1);
    pc.set(ex, ey + 1, ramp.skinDark);
  } else {
    // Dead X-eye
    pc.set(ex - 1, ey - 1, ramp.outline);
    pc.set(ex + 1, ey - 1, ramp.outline);
    pc.set(ex, ey, ramp.outline);
    pc.set(ex - 1, ey + 1, ramp.outline);
    pc.set(ex + 1, ey + 1, ramp.outline);
    pc.set(ex + 2, ey, ramp.tongue);
  }

  // 9. Hero Near Wing (big dramatic leathery backlit wing with bone ribs & actinofibrils!)
  const shoulder: [number, number] = [31, 27 + by];
  const hip: [number, number] = [25, 31 + by];

  // Wing membrane polygon
  pc.poly(
    [
      shoulder,
      pose.elbow,
      pose.wrist,
      pose.tip,
      pose.scallop1,
      pose.finger2,
      pose.scallop2,
      pose.finger3,
      pose.scallop3,
      hip,
    ],
    (x, y, minX, maxX, minY, maxY) => {
      const distFromArm = Math.min(
        Math.abs(y - (shoulder[1] + ((pose.wrist[1] - shoulder[1]) * (x - shoulder[0])) / (pose.wrist[0] - shoulder[0] || 1))),
        Math.abs(y - (pose.wrist[1] + ((pose.tip[1] - pose.wrist[1]) * (x - pose.wrist[0])) / (pose.tip[0] - pose.wrist[0] || 1)))
      );
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      const u = (x - minX) / spanX; // 0 = tip, 1 = torso
      const v = (y - minY) / spanY;
      // Glowing warm translucent center membrane, dark leathery edges
      const glow = Math.max(0, Math.min(1, 0.85 - Math.hypot(u - 0.52, v - 0.48) * 1.15));
      if (distFromArm < 2.2) return ramp.memDeep;
      if (glow > 0.6) return ditherPick(x, y, (glow - 0.6) * 2.2, ramp.memMid, ramp.memGlow);
      if (glow > 0.28) return ditherPick(x, y, (glow - 0.28) * 2.8, ramp.memDark, ramp.memMid);
      return ditherPick(x, y, glow * 3.0, ramp.memDeep, ramp.memDark);
    }
  );

  // Subtle glowing dragon-style membrane veins radiating from wrist
  pc.line(pose.wrist[0], pose.wrist[1], pose.finger2[0], pose.finger2[1], ramp.memVein, 1);
  pc.line(pose.wrist[0], pose.wrist[1], pose.finger3[0], pose.finger3[1], ramp.memVein, 1);
  pc.line(
    Math.round((pose.wrist[0] + pose.tip[0]) * 0.5),
    Math.round((pose.wrist[1] + pose.tip[1]) * 0.5),
    pose.scallop1[0],
    pose.scallop1[1],
    ramp.memDark,
    1
  );
  pc.line(pose.elbow[0], pose.elbow[1], pose.scallop3[0], pose.scallop3[1], ramp.memDark, 1);

  // Strong sculpted leading wing-arm bone (with dark underside + bright rim highlight)
  pc.line(shoulder[0], shoulder[1], pose.elbow[0], pose.elbow[1], ramp.skinDark, 2.2);
  pc.line(shoulder[0], shoulder[1] - 1, pose.elbow[0], pose.elbow[1] - 1, ramp.skinLight, 1);
  pc.line(pose.elbow[0], pose.elbow[1], pose.wrist[0], pose.wrist[1], ramp.skinMid, 1.8);
  pc.line(pose.elbow[0], pose.elbow[1] - 1, pose.wrist[0], pose.wrist[1] - 1, ramp.skinRim, 1);
  pc.line(pose.wrist[0], pose.wrist[1], pose.tip[0], pose.tip[1], ramp.skinMid, 1.4);
  pc.line(pose.wrist[0], pose.wrist[1] - 1, pose.tip[0], pose.tip[1] - 1, ramp.skinRim, 1);

  // Three ivory wrist claws protruding forward from wing joint
  const wx = pose.wrist[0];
  const wy = pose.wrist[1];
  pc.line(wx + 1, wy, wx + 4, wy - 2, ramp.clawLight, 1);
  pc.set(wx + 4, wy - 1, ramp.clawDark);
  pc.line(wx + 2, wy + 1, wx + 5, wy + 1, ramp.clawLight, 1);
  pc.set(wx + 3, wy + 2, ramp.clawDark);

  // 10. Subtle rim highlight dots on shoulder muscle
  pc.set(shoulder[0], shoulder[1] - 1, ramp.skinRim);
  pc.set(shoulder[0] - 1, shoulder[1], ramp.skinLight);

  // 11. Final razor-sharp dark ink outline pass
  pc.applyOutline(ramp.outline);

  return pc.toCanvas();
}

const spriteCache = new Map<string, HTMLCanvasElement>();

export function getPterodactylSprite(
  paletteKey: string,
  palette: PterodactylPalette,
  pose: PteroFrameKey,
  eyeMode: 'open' | 'blink' | 'dead'
): HTMLCanvasElement {
  const key = `${paletteKey}:${pose}:${eyeMode}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  const ramp = buildRamp(palette);
  const canvas = renderPterodactylFrame(ramp, pose, eyeMode);
  spriteCache.set(key, canvas);
  return canvas;
}

/** Draw tiny crisp pixel-art pterodactyl silhouettes in the distant sky */
export function drawPixelBgPtero(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  phase: number,
  color: string
) {
  const px = Math.max(1, Math.round(scale * 2));
  const ix = Math.round(x);
  const iy = Math.round(y);
  const flap = Math.round(Math.sin(phase) * 2.2) * px;

  ctx.fillStyle = color;
  // Body + beak
  ctx.fillRect(ix - px, iy, px * 3, px);
  ctx.fillRect(ix + px * 2, iy - (flap < 0 ? 0 : 0), px * 2, Math.max(1, Math.floor(px * 0.8)));
  // Crest
  ctx.fillRect(ix - px, iy - px, px, px);
  // Left wing
  ctx.fillRect(ix - px * 2, iy + Math.round(flap * 0.5), px * 2, px);
  ctx.fillRect(ix - px * 4, iy + flap, px * 2, px);
  // Right wing (foreshortened)
  ctx.fillRect(ix + px, iy - px + Math.round(flap * 0.4), px * 2, px);
  ctx.fillRect(ix + px * 3, iy - px + flap, px * 2, px);
}
