// Procedural pixel-art textures, sprites, and 3 classic Episode 1 levels for DOOM (1993) mini-game.

export const TEX_SIZE = 64;

// Tile codes in level maps:
// 0 = empty floor
// 1 = STARTAN techbase metal panel
// 2 = COMPBLUE UAC computer terminal wall
// 3 = STONE Phobos grey brick masonry
// 4 = REDHELL demon brick & gore wall
// 5 = DOOR sliding UAC blast door
// 6 = EXIT switch wall (E1M1 exit)
// 7 = LOCKED RED DOOR (requires Red Keycard)
// 8 = NUKAGE corroded toxic pipe wall
// 9 = Floor nukage pit (walkable, deals light acid damage visually glowing green)

export type EnemyKind = 'zombieman' | 'imp' | 'pinky' | 'cacodemon' | 'barrel';
export type PickupKind = 'medikit' | 'stimpack' | 'armor' | 'bullets' | 'shells' | 'shotgun' | 'chaingun' | 'redkey';

export interface LevelEnemySpawn {
  kind: EnemyKind;
  x: number;
  y: number;
}

export interface LevelPickupSpawn {
  kind: PickupKind;
  x: number;
  y: number;
}

export interface DoomLevelDef {
  code: string;
  name: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  floorColor: string;
  ceilingColor: string;
  grid: number[][];
  playerStart: { x: number; y: number; angle: number };
  enemies: LevelEnemySpawn[];
  pickups: LevelPickupSpawn[];
}

export const DOOM_LEVELS: DoomLevelDef[] = [
  {
    code: 'E1M1',
    name: 'Ангар (Hangar)',
    skyTop: '#241418',
    skyMid: '#5A2A22',
    skyHorizon: '#9C5B38',
    floorColor: '#36322E',
    ceilingColor: '#25262B',
    grid: [
      [3, 3, 3, 3, 3, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3],
      [3, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 3],
      [3, 0, 1, 0, 0, 0, 1, 0, 5, 0, 2, 0, 0, 2, 0, 3],
      [3, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 3],
      [3, 0, 0, 1, 1, 0, 0, 0, 3, 3, 3, 5, 3, 3, 3, 3],
      [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3],
      [3, 1, 1, 5, 1, 1, 1, 0, 0, 8, 8, 0, 0, 1, 0, 3],
      [3, 0, 0, 0, 0, 0, 1, 0, 0, 9, 9, 0, 0, 0, 0, 3],
      [3, 0, 2, 0, 2, 0, 1, 0, 0, 9, 9, 0, 0, 1, 0, 3],
      [3, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 3],
      [3, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 4, 7, 4, 3],
      [3, 1, 5, 1, 1, 1, 1, 0, 0, 0, 0, 0, 4, 0, 4, 3],
      [3, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 4, 0, 4, 3],
      [3, 0, 4, 0, 0, 4, 0, 0, 0, 0, 0, 0, 4, 0, 4, 3],
      [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 6, 4, 3],
      [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 3],
    ],
    playerStart: { x: 2.5, y: 1.5, angle: 0.25 },
    enemies: [
      { kind: 'zombieman', x: 6.5, y: 1.5 },
      { kind: 'zombieman', x: 4.5, y: 5.5 },
      { kind: 'barrel', x: 5.6, y: 5.2 },
      { kind: 'imp', x: 11.5, y: 1.8 },
      { kind: 'zombieman', x: 13.8, y: 3.2 },
      { kind: 'imp', x: 11.5, y: 5.5 },
      { kind: 'barrel', x: 12.2, y: 6.0 },
      { kind: 'pinky', x: 3.5, y: 8.5 },
      { kind: 'zombieman', x: 1.8, y: 9.5 },
      { kind: 'imp', x: 12.5, y: 8.5 },
      { kind: 'cacodemon', x: 8.2, y: 12.5 },
      { kind: 'pinky', x: 3.8, y: 13.5 },
      { kind: 'imp', x: 13.5, y: 12.5 },
    ],
    pickups: [
      { kind: 'armor', x: 1.5, y: 3.5 },
      { kind: 'shotgun', x: 7.4, y: 3.5 },
      { kind: 'shells', x: 11.5, y: 2.5 },
      { kind: 'stimpack', x: 14.3, y: 1.5 },
      { kind: 'medikit', x: 3.5, y: 7.4 },
      { kind: 'bullets', x: 5.2, y: 9.4 },
      { kind: 'chaingun', x: 1.8, y: 14.2 },
      { kind: 'redkey', x: 4.5, y: 14.2 },
      { kind: 'shells', x: 10.5, y: 13.5 },
      { kind: 'medikit', x: 14.3, y: 7.5 },
    ],
  },
  {
    code: 'E1M2',
    name: 'Атомная станция (Nuclear Plant)',
    skyTop: '#161C24',
    skyMid: '#2D4A3E',
    skyHorizon: '#598258',
    floorColor: '#2E3430',
    ceilingColor: '#1E2226',
    grid: [
      [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
      [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 8, 0, 0, 0, 2],
      [2, 0, 2, 0, 0, 5, 0, 9, 9, 9, 0, 5, 0, 8, 0, 2],
      [2, 0, 0, 0, 0, 2, 0, 9, 0, 9, 0, 8, 0, 0, 0, 2],
      [2, 2, 5, 2, 2, 2, 0, 0, 0, 0, 0, 8, 8, 5, 8, 2],
      [2, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 2],
      [2, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 2],
      [2, 0, 1, 0, 0, 8, 8, 5, 8, 8, 0, 0, 0, 1, 0, 2],
      [2, 0, 0, 0, 0, 8, 0, 0, 0, 8, 0, 0, 0, 0, 0, 2],
      [2, 3, 3, 5, 3, 8, 0, 4, 0, 8, 3, 5, 3, 3, 3, 2],
      [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
      [2, 0, 4, 0, 4, 0, 0, 0, 0, 0, 0, 4, 7, 4, 0, 2],
      [2, 0, 0, 0, 0, 0, 3, 0, 3, 0, 0, 4, 0, 4, 0, 2],
      [2, 0, 4, 0, 4, 0, 0, 0, 0, 0, 0, 4, 0, 4, 0, 2],
      [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 6, 4, 0, 2],
      [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 4, 4, 4, 2, 2],
    ],
    playerStart: { x: 1.5, y: 1.5, angle: 0.1 },
    enemies: [
      { kind: 'zombieman', x: 4.2, y: 3.2 },
      { kind: 'imp', x: 8.5, y: 1.5 },
      { kind: 'barrel', x: 9.4, y: 1.6 },
      { kind: 'cacodemon', x: 12.5, y: 2.5 },
      { kind: 'zombieman', x: 4.5, y: 5.5 },
      { kind: 'pinky', x: 11.5, y: 5.5 },
      { kind: 'barrel', x: 8.5, y: 5.5 },
      { kind: 'imp', x: 7.5, y: 8.4 },
      { kind: 'pinky', x: 1.8, y: 10.5 },
      { kind: 'cacodemon', x: 7.5, y: 11.5 },
      { kind: 'imp', x: 3.5, y: 12.5 },
      { kind: 'zombieman', x: 14.3, y: 10.5 },
      { kind: 'imp', x: 12.5, y: 12.6 },
    ],
    pickups: [
      { kind: 'shotgun', x: 3.5, y: 1.5 },
      { kind: 'armor', x: 8.5, y: 3.5 },
      { kind: 'redkey', x: 14.3, y: 1.5 },
      { kind: 'medikit', x: 1.5, y: 7.5 },
      { kind: 'shells', x: 12.5, y: 7.5 },
      { kind: 'chaingun', x: 6.5, y: 8.4 },
      { kind: 'bullets', x: 8.5, y: 8.4 },
      { kind: 'medikit', x: 3.5, y: 14.2 },
      { kind: 'shells', x: 9.5, y: 14.2 },
    ],
  },
  {
    code: 'E1M3',
    name: 'Цитадель Ада (Phobos Anomaly)',
    skyTop: '#24090B',
    skyMid: '#6E1418',
    skyHorizon: '#C2410C',
    floorColor: '#2B2120',
    ceilingColor: '#1C1414',
    grid: [
      [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
      [4, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 4],
      [4, 0, 4, 0, 0, 4, 0, 5, 0, 4, 0, 0, 4, 0, 0, 4],
      [4, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 4],
      [4, 4, 5, 4, 4, 4, 4, 4, 4, 4, 5, 4, 4, 4, 4, 4],
      [4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4],
      [4, 0, 8, 9, 9, 8, 0, 0, 0, 0, 8, 9, 9, 8, 0, 4],
      [4, 0, 9, 9, 9, 9, 0, 4, 4, 0, 9, 9, 9, 9, 0, 4],
      [4, 0, 8, 9, 9, 8, 0, 4, 4, 0, 8, 9, 9, 8, 0, 4],
      [4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4],
      [4, 4, 4, 5, 4, 4, 0, 0, 0, 0, 4, 4, 7, 4, 4, 4],
      [4, 0, 0, 0, 0, 4, 0, 2, 2, 0, 4, 0, 0, 0, 4, 4],
      [4, 0, 4, 0, 0, 4, 0, 0, 0, 0, 4, 0, 0, 0, 4, 4],
      [4, 0, 0, 0, 0, 5, 0, 0, 0, 0, 4, 0, 6, 0, 4, 4],
      [4, 0, 0, 0, 0, 4, 0, 0, 0, 0, 4, 4, 4, 4, 4, 4],
      [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    ],
    playerStart: { x: 1.5, y: 1.5, angle: 0.2 },
    enemies: [
      { kind: 'imp', x: 5.5, y: 1.5 },
      { kind: 'pinky', x: 10.5, y: 1.5 },
      { kind: 'cacodemon', x: 13.5, y: 2.5 },
      { kind: 'barrel', x: 4.5, y: 5.5 },
      { kind: 'imp', x: 6.5, y: 5.5 },
      { kind: 'pinky', x: 9.5, y: 5.5 },
      { kind: 'cacodemon', x: 1.5, y: 7.5 },
      { kind: 'cacodemon', x: 14.3, y: 7.5 },
      { kind: 'barrel', x: 7.5, y: 9.5 },
      { kind: 'imp', x: 8.5, y: 9.5 },
      { kind: 'pinky', x: 3.5, y: 13.5 },
      { kind: 'cacodemon', x: 7.5, y: 13.5 },
      { kind: 'imp', x: 12.5, y: 11.8 },
    ],
    pickups: [
      { kind: 'shotgun', x: 3.5, y: 2.5 },
      { kind: 'chaingun', x: 11.5, y: 3.3 },
      { kind: 'armor', x: 14.3, y: 1.5 },
      { kind: 'shells', x: 1.5, y: 5.5 },
      { kind: 'medikit', x: 14.3, y: 5.5 },
      { kind: 'bullets', x: 7.5, y: 10.2 },
      { kind: 'redkey', x: 1.5, y: 14.2 },
      { kind: 'medikit', x: 8.5, y: 14.2 },
      { kind: 'shells', x: 13.5, y: 9.5 },
    ],
  },
];

// Deterministic PRNG for gritty 1993 pixel noise
function hash2d(x: number, y: number, seed: number): number {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export interface DoomTextureAtlas {
  walls: Record<number, HTMLCanvasElement>;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function addGrime(
  ctx: CanvasRenderingContext2D,
  seed: number,
  intensity = 18
) {
  const img = ctx.getImageData(0, 0, TEX_SIZE, TEX_SIZE);
  const d = img.data;
  for (let y = 0; y < TEX_SIZE; y += 1) {
    for (let x = 0; x < TEX_SIZE; x += 1) {
      const idx = (y * TEX_SIZE + x) * 4;
      const n = (hash2d(x, y, seed) - 0.5) * intensity * 2;
      d[idx] = Math.max(0, Math.min(255, d[idx] + n));
      d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + n));
      d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + n));
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Generates authentic 64x64 procedural DOOM 1993 wall textures once on mount.
 */
export function buildDoomTextureAtlas(): DoomTextureAtlas {
  const walls: Record<number, HTMLCanvasElement> = {};

  // 1: STARTAN — Classic E1M1 olive-tan riveted techbase plating
  {
    const [c, ctx] = makeCanvas(TEX_SIZE, TEX_SIZE);
    ctx.fillStyle = '#7A7463';
    ctx.fillRect(0, 0, 64, 64);

    // Lower darker metallic wainscoting
    ctx.fillStyle = '#53514B';
    ctx.fillRect(0, 44, 64, 20);
    ctx.fillStyle = '#363532';
    ctx.fillRect(0, 42, 64, 3);
    ctx.fillRect(0, 0, 64, 4);

    // Vertical panel seams
    ctx.fillStyle = '#3A372F';
    ctx.fillRect(0, 0, 2, 64);
    ctx.fillRect(31, 4, 2, 38);
    ctx.fillRect(62, 0, 2, 64);

    // Beveled inner highlights
    ctx.fillStyle = '#968F7A';
    ctx.fillRect(3, 5, 27, 2);
    ctx.fillRect(34, 5, 27, 2);
    ctx.fillRect(3, 46, 58, 2);

    // Rivets
    ctx.fillStyle = '#2B2A27';
    for (const rx of [6, 26, 37, 57]) {
      for (const ry of [9, 36, 50, 59]) {
        ctx.fillRect(rx, ry, 2, 2);
      }
    }

    // Subtle olive tech vent
    ctx.fillStyle = '#262520';
    for (let vy = 16; vy <= 28; vy += 4) {
      ctx.fillRect(8, vy, 16, 2);
      ctx.fillRect(40, vy, 16, 2);
    }

    addGrime(ctx, 11, 14);
    walls[1] = c;
  }

  // 2: COMPBLUE — UAC Computer Console & CRT screens
  {
    const [c, ctx] = makeCanvas(TEX_SIZE, TEX_SIZE);
    ctx.fillStyle = '#333946';
    ctx.fillRect(0, 0, 64, 64);

    // Frame border
    ctx.strokeStyle = '#191D26';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 60, 60);

    // Two glowing blue UAC CRT monitors
    ctx.fillStyle = '#0D2149';
    ctx.fillRect(6, 7, 24, 22);
    ctx.fillRect(34, 7, 24, 22);

    // Scanlines & readout bars
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(8, 10, 20, 4);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(8, 17, 14, 2);
    ctx.fillRect(8, 21, 18, 2);
    ctx.fillStyle = '#22C55E';
    ctx.fillRect(36, 10, 18, 3);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(36, 16, 12, 3);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(36, 22, 16, 3);

    // Blinking indicator LEDs & server grilles
    ctx.fillStyle = '#1E2430';
    ctx.fillRect(6, 34, 52, 24);
    for (let x = 10; x < 54; x += 6) {
      ctx.fillStyle = x % 12 === 4 ? '#EF4444' : '#38BDF8';
      ctx.fillRect(x, 38, 3, 3);
    }
    ctx.fillStyle = '#0F131A';
    for (let y = 45; y < 56; y += 3) {
      ctx.fillRect(10, y, 44, 2);
    }

    addGrime(ctx, 22, 10);
    walls[2] = c;
  }

  // 3: STONE — Classic Phobos grey industrial concrete blocks
  {
    const [c, ctx] = makeCanvas(TEX_SIZE, TEX_SIZE);
    ctx.fillStyle = '#585A60';
    ctx.fillRect(0, 0, 64, 64);

    for (let row = 0; row < 4; row += 1) {
      const y = row * 16;
      const offset = row % 2 === 0 ? 0 : 16;
      for (let col = -1; col < 3; col += 1) {
        const x = col * 32 + offset;
        const shade = ((row * 3 + col + 4) % 3) * 7;
        ctx.fillStyle = `rgb(${84 + shade}, ${86 + shade}, ${90 + shade})`;
        ctx.fillRect(x + 1, y + 1, 30, 14);
        ctx.fillStyle = '#73767E';
        ctx.fillRect(x + 1, y + 1, 30, 2);
        ctx.fillStyle = '#313338';
        ctx.fillRect(x, y + 15, 32, 1);
        ctx.fillRect(x, y, 1, 16);
      }
    }

    addGrime(ctx, 33, 16);
    walls[3] = c;
  }

  // 4: REDHELL — Demonic crimson stone & dark iron pentagram trim
  {
    const [c, ctx] = makeCanvas(TEX_SIZE, TEX_SIZE);
    ctx.fillStyle = '#5A1B1A';
    ctx.fillRect(0, 0, 64, 64);

    for (let row = 0; row < 4; row += 1) {
      const y = row * 16;
      const offset = row % 2 === 0 ? 0 : 16;
      for (let col = -1; col < 3; col += 1) {
        const x = col * 32 + offset;
        ctx.fillStyle = (row + col) % 2 === 0 ? '#6E221F' : '#581917';
        ctx.fillRect(x + 1, y + 1, 30, 14);
        ctx.fillStyle = '#8F322B';
        ctx.fillRect(x + 2, y + 2, 28, 2);
        ctx.fillStyle = '#2B0A0A';
        ctx.fillRect(x, y + 15, 32, 2);
        ctx.fillRect(x, y, 2, 16);
      }
    }

    // Demonic scorch emblem
    ctx.strokeStyle = '#A83226';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(32, 32, 12, 0, Math.PI * 2);
    ctx.stroke();

    addGrime(ctx, 44, 18);
    walls[4] = c;
  }

  // 5: DOOR — Sliding UAC heavy blast door with yellow/black hazard frame
  {
    const [c, ctx] = makeCanvas(TEX_SIZE, TEX_SIZE);
    ctx.fillStyle = '#4B505A';
    ctx.fillRect(0, 0, 64, 64);

    // Side rails
    ctx.fillStyle = '#262930';
    ctx.fillRect(0, 0, 6, 64);
    ctx.fillRect(58, 0, 6, 64);

    // Recessed metal door slab
    ctx.fillStyle = '#6B7280';
    ctx.fillRect(8, 4, 48, 56);
    ctx.fillStyle = '#374151';
    ctx.fillRect(12, 10, 40, 20);
    ctx.fillRect(12, 34, 40, 20);

    // Center seam + locking bars
    ctx.fillStyle = '#1F2937';
    ctx.fillRect(31, 4, 2, 56);

    // Top & bottom yellow-black hazard stripes
    for (let x = 6; x < 58; x += 8) {
      ctx.fillStyle = (x / 8) % 2 === 0 ? '#EAB308' : '#18181B';
      ctx.fillRect(x, 0, 8, 5);
      ctx.fillRect(x, 59, 8, 5);
    }

    // Green open-ready indicator light
    ctx.fillStyle = '#22C55E';
    ctx.fillRect(28, 29, 8, 4);

    addGrime(ctx, 55, 11);
    walls[5] = c;
  }

  // 6: EXIT — Iconic E1M1 Exit Switch Wall
  {
    const [c, ctx] = makeCanvas(TEX_SIZE, TEX_SIZE);
    ctx.fillStyle = '#43464E';
    ctx.fillRect(0, 0, 64, 64);

    // Red illuminated EXIT signboard at top
    ctx.fillStyle = '#18181B';
    ctx.fillRect(6, 5, 52, 16);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(8, 7, 48, 12);
    ctx.fillStyle = '#FEF08A';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', 32, 14);

    // Switch console housing
    ctx.fillStyle = '#27272A';
    ctx.fillRect(18, 26, 28, 26);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2;
    ctx.strokeRect(19, 27, 26, 24);

    // Red lever handle
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(24, 34, 16, 8);
    ctx.fillStyle = '#FCA5A5';
    ctx.fillRect(26, 35, 12, 2);

    // Bottom hazard strip
    for (let x = 0; x < 64; x += 8) {
      ctx.fillStyle = (x / 8) % 2 === 0 ? '#DC2626' : '#18181B';
      ctx.fillRect(x, 57, 8, 7);
    }

    addGrime(ctx, 66, 9);
    walls[6] = c;
  }

  // 7: LOCKED RED DOOR — Heavy blast door with crimson skull/keycard locks
  {
    const [c, ctx] = makeCanvas(TEX_SIZE, TEX_SIZE);
    ctx.drawImage(walls[5], 0, 0);
    // Red keycard lock strips on both edges
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(0, 0, 7, 64);
    ctx.fillRect(57, 0, 7, 64);
    ctx.fillStyle = '#FCA5A5';
    ctx.fillRect(2, 12, 3, 40);
    ctx.fillRect(59, 12, 3, 40);

    // Center red lock indicator
    ctx.fillStyle = '#7F1D1D';
    ctx.fillRect(20, 23, 24, 18);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(24, 27, 16, 10);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(29, 30, 6, 4);
    walls[7] = c;
  }

  // 8: NUKAGE — Corroded industrial pipe wall with glowing green ooze
  {
    const [c, ctx] = makeCanvas(TEX_SIZE, TEX_SIZE);
    ctx.fillStyle = '#3F4A3E';
    ctx.fillRect(0, 0, 64, 64);

    // Vertical corroded steel pipes
    for (const px of [8, 28, 48]) {
      ctx.fillStyle = '#2B332A';
      ctx.fillRect(px, 0, 10, 64);
      ctx.fillStyle = '#5B6B58';
      ctx.fillRect(px + 2, 0, 3, 64);
    }

    // Glowing green nukage slime drips at bottom
    ctx.fillStyle = '#16A34A';
    ctx.fillRect(0, 50, 64, 14);
    ctx.fillStyle = '#4ADE80';
    for (let x = 4; x < 60; x += 10) {
      ctx.fillRect(x, 52 + ((x * 3) % 6), 5, 3);
    }

    addGrime(ctx, 88, 15);
    walls[8] = c;
  }

  return { walls };
}
