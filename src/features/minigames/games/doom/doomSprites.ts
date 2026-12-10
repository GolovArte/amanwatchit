// Handcrafted 1993 DOS-style pixel-art sprite baker for DOOM (1993) mini-game.
// All sprites are baked once into offscreen crisp pixel canvases with 100% alpha transparency,
// multi-tone PLAYPAL-inspired shading ramps, dark pixel outlines, and multi-frame animations.

import type { EnemyKind, PickupKind } from './doomAssets';

function createPixelCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

/**
 * Renders a compact ASCII pixel-art matrix onto a crisp pixel canvas using a color palette map.
 * Spaces or '.' are transparent.
 */
function bakeAsciiSprite(
  rows: string[],
  palette: Record<string, string>,
  scale = 1
): HTMLCanvasElement {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const [canvas, ctx] = createPixelCanvas(w * scale, h * scale);
  for (let y = 0; y < h; y += 1) {
    const row = rows[y];
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return canvas;
}

/**
 * Adds a crisp 1px dark retro outline around non-transparent pixels for 1993 sprite pop.
 */
function addDarkOutline(src: HTMLCanvasElement, outlineColor = '#0E0A0C'): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const [out, ctx] = createPixelCanvas(w, h);
  const sCtx = src.getContext('2d')!;
  const data = sCtx.getImageData(0, 0, w, h).data;

  const isOpaque = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return data[(y * w + x) * 4 + 3] > 20;
  };

  ctx.fillStyle = outlineColor;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (isOpaque(x, y)) continue;
      if (isOpaque(x - 1, y) || isOpaque(x + 1, y) || isOpaque(x, y - 1) || isOpaque(x, y + 1)) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.drawImage(src, 0, 0);
  return out;
}

/**
 * Creates a red/white pain-flash version of any baked sprite canvas.
 */
function tintHurtSprite(src: HTMLCanvasElement): HTMLCanvasElement {
  const [out, ctx] = createPixelCanvas(src.width, src.height);
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(248, 113, 113, 0.62)';
  ctx.fillRect(0, 0, src.width, src.height);
  return out;
}

export interface EnemySpriteFrames {
  walk1: HTMLCanvasElement;
  walk2: HTMLCanvasElement;
  attack: HTMLCanvasElement;
  hurt: HTMLCanvasElement;
  dead: HTMLCanvasElement;
  explode?: HTMLCanvasElement[];
}

export interface WeaponSpriteSet {
  chainsaw: [HTMLCanvasElement, HTMLCanvasElement];
  pistol: { idle: HTMLCanvasElement; fire: HTMLCanvasElement; recoil: HTMLCanvasElement };
  shotgun: {
    idle: HTMLCanvasElement;
    fire: HTMLCanvasElement;
    pump1: HTMLCanvasElement;
    pump2: HTMLCanvasElement;
  };
  chaingun: {
    idle1: HTMLCanvasElement;
    idle2: HTMLCanvasElement;
    fire1: HTMLCanvasElement;
    fire2: HTMLCanvasElement;
  };
}

export type FaceTier = 0 | 1 | 2 | 3; // 0=healthy, 1=scratched, 2=bloodied, 3=critical

export interface DoomFaceSprites {
  tiers: Record<
    FaceTier,
    {
      center: HTMLCanvasElement;
      left: HTMLCanvasElement;
      right: HTMLCanvasElement;
      grin: HTMLCanvasElement;
      pain: HTMLCanvasElement;
    }
  >;
  dead: HTMLCanvasElement;
}

export interface DoomSpriteBank {
  enemies: Record<EnemyKind, EnemySpriteFrames>;
  pickups: Record<PickupKind, HTMLCanvasElement>;
  weapons: WeaponSpriteSet;
  faces: DoomFaceSprites;
}

// ---------------------------------------------------------------------------
// 1. ENEMY PIXEL-ART SPRITES (Authentic 1993 DOOM silhouette & multi-tone ramps)
// ---------------------------------------------------------------------------

function bakeZombieman(pose: 'walk1' | 'walk2' | 'attack' | 'dead'): HTMLCanvasElement {
  const pal: Record<string, string> = {
    h: '#4D7C0F', // green zombie hair
    H: '#365314', // dark hair
    s: '#D6B89C', // pale skin
    S: '#A6886D', // shadowed skin
    e: '#EF4444', // glowing red eyes
    g: '#6B8E5E', // light olive armor
    G: '#4B6B42', // mid olive armor
    d: '#2D4228', // dark olive shadow
    r: '#991B1B', // dried blood
    R: '#DC2626', // bright blood
    p: '#57534E', // pants mid
    P: '#35322F', // pants dark
    b: '#292524', // boots
    B: '#1C1917', // boot sole
    m: '#6B7280', // gun metal light
    M: '#374151', // gun metal dark
    k: '#18181B', // black
    f: '#FEF08A', // muzzle core
    F: '#F97316', // muzzle outer
  };

  if (pose === 'dead') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '.........rRrrr..............',
          '.....rRRrGGGgGdr............',
          '...rRRGsSGGdRGgGppPrr.......',
          '..rRrshHsdGGgGGpppPPbBrr....',
          '.rRrrsSSddGGGGppPPPbbbBrr...',
          '..rrRrrrddddppppPPbbbbbrr...',
          '....rrrrrrRRRRrrrrrRRRRr....',
          '............................',
          '............................',
        ],
        pal
      )
    );
  }

  const head = [
    '............................',
    '...........hHhh.............',
    '..........hHHHHh............',
    '..........ssSsSs............',
    '..........sesSes............',
    '..........sSSSSs............',
    '...........srrs.............',
  ];

  const torsoWalk = [
    '.........dgGGGGgd...........',
    '........gGGgrRGGGd..........',
    '.......gGGgGRrGGgGd.........',
    '.......gGdGGGGGGdGd.........',
    '......ssGddGGGGddGss........',
    '......sSmmmmMMmmMMss........',
    '.......kMMMMmmMMMk..........',
    '........dGGGGGGGGd..........',
    '........dkkkkkkkkd..........',
    '.........dGddGdGd...........',
  ];

  const torsoAttack = [
    '.........dgGGGGgd...........',
    '........gGGgrRGGGd..........',
    '.......gGGgGRrGGgGd.........',
    '......ssGdGGGGGGdGss........',
    '......sSGdFFffFFdGSs........',
    '.......sGFFffffFFGs.........',
    '........dGmmMMmmGd..........',
    '........dGkkkkkkGd..........',
    '........dkkkkkkkkd..........',
    '.........dGddGdGd...........',
  ];

  const legs1 = [
    '........pppP..Pppp..........',
    '.......pppP....Pppp.........',
    '.......ppP......Ppp.........',
    '.......ppP......Ppp.........',
    '......pppP......Ppp.........',
    '......ppP........Ppp........',
    '......bbB........Bbb........',
    '.....bbbB........Bbb........',
    '.....BBBB........BBB........',
    '............................',
  ];

  const legs2 = [
    '.........ppP..Ppp...........',
    '........pppP..Pppp..........',
    '........ppP....Ppp..........',
    '........ppP....Ppp..........',
    '........ppP....Ppp..........',
    '........bbB....Ppp..........',
    '.......bbbB....Bbb..........',
    '.......BBBB....Bbbb.........',
    '...............BBBB.........',
    '............................',
  ];

  const legsAtk = [
    '........pppP..Pppp..........',
    '.......pppP....Pppp.........',
    '.......ppP......Ppp.........',
    '.......ppP......Ppp.........',
    '.......ppP......Ppp.........',
    '.......bbB......Bbb.........',
    '......bbbB......Bbbb........',
    '......BBBB......BBBB........',
    '............................',
    '............................',
  ];

  const torso = pose === 'attack' ? torsoAttack : torsoWalk;
  const legs = pose === 'attack' ? legsAtk : pose === 'walk1' ? legs1 : legs2;
  return addDarkOutline(bakeAsciiSprite([...head, ...torso, ...legs], pal));
}

function bakeImp(pose: 'walk1' | 'walk2' | 'attack' | 'dead'): HTMLCanvasElement {
  const pal: Record<string, string> = {
    b: '#A3653C', // warm brown highlight
    B: '#7C482B', // mid brown muscle
    d: '#522C18', // deep brown shadow
    k: '#2B140A', // dark crease
    w: '#F5F5F4', // bone spike / teeth
    W: '#D6D3D1', // bone shadow
    e: '#EF4444', // red eye
    E: '#FEF08A', // eye/fire core
    f: '#F97316', // fireball orange
    F: '#DC2626', // fireball red
    r: '#991B1B', // blood
    R: '#DC2626', // bright blood
  };

  if (pose === 'dead') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '............................',
          '..........rrRrr.............',
          '......rrRrwBBBddrr..........',
          '....rRRddBBbbBBdRrr.........',
          '...rRdwBddBBBBdBBRddrr......',
          '..rRrddBBdRrrddBBbBBddrr....',
          '...rrRrrddddkddBBBBddrr.....',
          '.....rrrrRRRRrrrrrrRRr......',
          '............................',
        ],
        pal
      )
    );
  }

  const head = [
    '............................',
    '.........w......w...........',
    '.........WbBBBBbW...........',
    '.........dBBbbBBd...........',
    '.........dBeBBeBd...........',
    '.........dBdkkdBd...........',
    '..........dwWWwd............',
  ];

  const torsoWalk = [
    '.......w.dBbBBbBd.w.........',
    '......WbdBBbBBbBBdbW........',
    '.....dBBdBBwBBwBBdBBd.......',
    '.....dBd.dBbkBkbBd.dBd......',
    '....dBBd..dBbBBbd..dBBd.....',
    '....Wwd...dBdkdBd...dwW.....',
    '....w......dBBBd......w.....',
    '..........dBBkBBd...........',
    '.........dBBd.dBBd..........',
  ];

  const torsoAttack = [
    '....FfE..dBbBBbBd..EfF......',
    '...FfEEfdBBbBBbBBdfEEfF.....',
    '...fFEEBdBBwBBwBBdBEEFf.....',
    '....dBBd.dBbkBkbBd.dBBd.....',
    '.....dd...dBbBBbd...dd......',
    '..........dBdkdBd...........',
    '..........dBBBBBd...........',
    '.........dBBkdkBBd..........',
    '.........dBBd.dBBd..........',
  ];

  const legs1 = [
    '........dBBd...dBBd.........',
    '.......dBBd.....dBBd........',
    '.......dBw.......wBd........',
    '.......dBd.......dBd........',
    '......dBBd.......dBd........',
    '......dBd........dBBd.......',
    '.....dBBd.........dBd.......',
    '....wWWd..........dWWw......',
    '............................',
  ];

  const legs2 = [
    '.........dBd...dBBd.........',
    '........dBBd...dBBd.........',
    '........dBw.....wBd.........',
    '........dBd.....dBd.........',
    '........dBd.....dBBd........',
    '.......dBBd......dBd........',
    '.......dWWw......dBBd.......',
    '.................dWWw.......',
    '............................',
  ];

  const torso = pose === 'attack' ? torsoAttack : torsoWalk;
  const legs = pose === 'walk2' ? legs2 : legs1;
  return addDarkOutline(bakeAsciiSprite([...head, ...torso, ...legs], pal));
}

function bakePinky(pose: 'walk1' | 'walk2' | 'attack' | 'dead'): HTMLCanvasElement {
  const pal: Record<string, string> = {
    p: '#F47292', // pink muscle highlight
    P: '#D95474', // mid pinky
    d: '#9D2D49', // dark pink shadow
    k: '#4C0D1D', // mouth / crease
    w: '#F8FAFC', // fangs & horns
    W: '#CBD5E1', // horn shadow
    y: '#FACC15', // yellow eyes
    r: '#991B1B', // blood
    R: '#DC2626', // bright blood
    h: '#27272A', // hooves
  };

  if (pose === 'dead') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '.........rrRrrr.................',
          '.....rrRRdPPPpPPdrrr............',
          '...rRRdPPppPPPPPpPPdRr..........',
          '..rRdwdPPPPPddPPdRPPddrr........',
          '.rRrrddPPPPddRRrdddPPPddrr......',
          '..rrrRRdddddddddddddddddrr......',
          '....rrrrrRRRRrrrrrrRRRRrr.......',
          '................................',
        ],
        pal
      )
    );
  }

  const headBase = [
    '................................',
    '.....wW..................Ww.....',
    '....wWWd...dPPPPPPd...dWWw......',
    '.....dWPdPPppPPPPppPPdPWd.......',
    '......dPPPpppPPPPpppPPPd........',
    '.....dPPpPPyPPddPPyPPpPPd.......',
    '.....dPPPPPyyPddPyyPPPPPd.......',
    '....dPPPpPPPddddddPPPpPPPd......',
  ];

  const mouthClosed = [
    '....dPPdPdkwkwkwkwkdPdPPd.......',
    '...dPPPdPdkkkkkkkkkdPdPPPd......',
    '...dPPPdPdkwkwkwkwkdPdPPPd......',
    '...dPPPddPPddddddddPPddPPPd.....',
  ];

  const mouthBite = [
    '...dPPPdPdkwkwkwkwkdPdPPPd......',
    '..dPPPPdPdkkkRRkkkkdPdPPPPd.....',
    '..dPPPPdPdkkRRRRkkkdPdPPPPd.....',
    '...dPPPdPdkwkwkwkwkdPdPPPd......',
  ];

  const body = [
    '..dPPpPPdPPppPPPPppPPdPPpPPd....',
    '..dPPPpPdPPPPPPPPPPPPdPpPPPd....',
    '..dPPddPdPPpPPddPPpPPdPddPPd....',
    '...dd..dPPPdddPPdddPPPd..dd.....',
    '......dPPPPd..dd..dPPPPd........',
  ];

  const legs1 = [
    '.....dPPpPd........dPpPPd.......',
    '.....dPPPd..........dPPPd.......',
    '....dPPPd............dPPPd......',
    '....dPPd..............dPPd......',
    '...dPPd................dPPd.....',
    '...hhh..................hhh.....',
    '..hhhhh................hhhhh....',
    '................................',
  ];

  const legs2 = [
    '......dPPd..........dPPd........',
    '.....dPPPd..........dPPPd.......',
    '.....dPPd............dPPd.......',
    '.....dPPd............dPPd.......',
    '.....hhh..............dPPd......',
    '....hhhhh.............hhh.......',
    '.....................hhhhh......',
    '................................',
  ];

  const mouth = pose === 'attack' ? mouthBite : mouthClosed;
  const legs = pose === 'walk2' ? legs2 : legs1;
  return addDarkOutline(bakeAsciiSprite([...headBase, ...mouth, ...body, ...legs], pal));
}

function bakeCacodemon(pose: 'idle' | 'attack' | 'dead'): HTMLCanvasElement {
  const pal: Record<string, string> = {
    h: '#FCA5A5', // bright red scale gleam
    r: '#EF4444', // vivid crimson
    R: '#B91C1C', // mid crimson
    d: '#7F1D1D', // deep crimson shadow
    k: '#3B080A', // dark rim
    w: '#F5F5F4', // bone horns / teeth
    W: '#D6D3D1', // horn shadow
    g: '#4ADE80', // bright green iris
    G: '#16A34A', // mid green eye
    y: '#FEF08A', // pupil glow / plasma
    e: '#052E16', // slit pupil
    b: '#2563EB', // iconic caco blue mouth/blood
    B: '#1E3A8A', // deep blue mouth
    f: '#F97316', // attack plasma orange
    m: '#EC4899', // plasma magenta
  };

  if (pose === 'dead') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '................................',
          '..........bbBbb.................',
          '......bbBbdRRRRRdBbb............',
          '....bBBdRRrrRRrRRRdbBb..........',
          '...bBdRwRRddGggddRRwRdBb........',
          '..bBddRRRdBBBBBBBBdRRRddBb......',
          '...bbBBddddBBBBBBddddBBbb.......',
          '.....bbbbBBbbbbbbBBbbbb.........',
          '................................',
        ],
        pal
      )
    );
  }

  const top = [
    '................................',
    '............w......w............',
    '........w...W......W...w........',
    '........W..dRrRRRRrRd..W........',
    '......dWrRRrhhrrrrhhRrRWd.......',
    '.....dRRrrhrrrrrrrrrrhrRRd......',
    '....dRRrhrRRRRrrrrRRRRrhRRd.....',
    '...dRRrrrRrrGGGGGGrrRrrrRRd.....',
    '..wWRRrrRrrGggyyggGrrRrrRRWw....',
    '..WdRRrrRrrGgyeeygGrrRrrRRdW....',
    '...dRRrrRrrGggyyggGrrRrrRRd.....',
    '..dRRrrrRRrrGGGGGGrrRRrrrRRd....',
    '..dRRrrrrRRRRrrrrRRRRrrrrRRd....',
    '..dRRRrrrrrrRRRRRRrrrrrrRRRd....',
  ];

  const mouthIdle = [
    '..dRRRRrkkwkwkwkwkwkkrrRRRRd....',
    '...dRRRkBBBBBBBBBBBBBBkRRRd.....',
    '...dRRRkBBbbbBBBBbbbBBkRRRd.....',
    '....dRRkBBBBbbbbbbBBBBkRRd......',
    '....dRRdkkwkwkwkwkwkkdRRd.......',
    '.....dRRRddddddddddddRRRd.......',
    '......dRRRRddddddddRRRRd........',
    '........ddRRRRRRRRRRdd..........',
    '...........dddddddd.............',
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
  ];

  const mouthAttack = [
    '..dRRRRrkkwkwkwkwkwkkrrRRRRd....',
    '...dRRRkBBmmffyyffmmBBkRRRd.....',
    '...dRRRkBmmfyyyyyyfmmBkRRRd.....',
    '....dRRkBBmmffyyffmmBBkRRd......',
    '....dRRdkkwkwkwkwkwkkdRRd.......',
    '.....dRRRddddddddddddRRRd.......',
    '......dRRRRddddddddRRRRd........',
    '........ddRRRRRRRRRRdd..........',
    '...........dddddddd.............',
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
  ];

  return addDarkOutline(
    bakeAsciiSprite([...top, ...(pose === 'attack' ? mouthAttack : mouthIdle)], pal)
  );
}

function bakeBarrel(frame: 'idle' | 'exp1' | 'exp2' | 'exp3'): HTMLCanvasElement {
  const pal: Record<string, string> = {
    g: '#4ADE80', // bright nukage
    G: '#16A34A', // mid nukage
    d: '#14532D', // dark nukage
    m: '#71717A', // steel highlight
    M: '#52525B', // steel mid
    s: '#3F3F46', // steel shadow
    k: '#18181B', // dark band
    y: '#FACC15', // hazard yellow
    w: '#FFFFFF', // blast core
    c: '#FEF08A', // blast yellow
    o: '#F97316', // blast orange
    r: '#DC2626', // blast red
    R: '#7F1D1D', // smoke crimson
  };

  if (frame === 'idle') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '....................',
          '....................',
          '....................',
          '....................',
          '....................',
          '....................',
          '....................',
          '....................',
          '....................',
          '.....kggggggggk.....',
          '....kggGGGGGGggk....',
          '....kmmMMMMMMssk....',
          '....kkkkkkkkkkkk....',
          '....kmmMMMMMMssk....',
          '....kmmMMyyMMssk....',
          '....kmmMykkyMssk....',
          '....kmmMMyyMMssk....',
          '....kkkkkkkkkkkk....',
          '....kmmMMMMMMssk....',
          '....kmmMMMMMMssk....',
          '....kmmMMMMMMssk....',
          '....kkkkkkkkkkkk....',
          '....kmmMMMMMMssk....',
          '....kssssssssssk....',
          '....................',
        ],
        pal
      )
    );
  }

  if (frame === 'exp1') {
    return bakeAsciiSprite(
      [
        '........................',
        '.........rroor..........',
        '.......rrooccoor........',
        '......roocwwwwcor.......',
        '.....roocwwwwwwcor......',
        '.....rocwwwwwwwwcor.....',
        '....rroocwwwwwwcoor.....',
        '....rroocccccccoorr.....',
        '.....rrooooooooorr......',
        '......rrRRrrrrRRr.......',
        '........rRRrrRRr........',
        '........................',
      ],
      pal,
      2
    );
  }

  if (frame === 'exp2') {
    return bakeAsciiSprite(
      [
        '.......Rrr..rrR.........',
        '.....RrrooooorrR........',
        '....RroocccccoorR.......',
        '...RroocwwwwccoorR......',
        '..RroocwwwwwwccoorR.....',
        '..RrooccccccccooorR.....',
        '...RrooooooooooorR......',
        '....RRrroooooorRR.......',
        '.....RRRrrrrrRRR........',
        '.......RR...RR..........',
        '........................',
        '........................',
      ],
      pal,
      2
    );
  }

  return bakeAsciiSprite(
    [
      '......RR....RR..........',
      '....RRrR....RrRR........',
      '...RRrrro..orrrRR.......',
      '..RRrroocccoorrrRR......',
      '..RRrrrooooorrrrRR......',
      '...RRrrrrrrrrrrRR.......',
      '....RRRrrrrrrRRR........',
      '......RRR..RRR..........',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    pal,
    2
  );
}

// ---------------------------------------------------------------------------
// 2. PICKUP PIXEL-ART SPRITES
// ---------------------------------------------------------------------------

function bakePickup(kind: PickupKind): HTMLCanvasElement {
  const pal: Record<string, string> = {
    w: '#F8FAFC',
    W: '#CBD5E1',
    s: '#64748B',
    k: '#18181B',
    r: '#EF4444',
    R: '#B91C1C',
    g: '#4ADE80',
    G: '#16A34A',
    d: '#14532D',
    y: '#FACC15',
    Y: '#CA8A04',
    b: '#92400E',
    B: '#57361E',
    m: '#9CA3AF',
    M: '#4B5563',
    a: '#6B7280',
  };

  if (kind === 'medikit') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '....................',
          '....................',
          '......kkkkkkkk......',
          '.....kWWWWWWWWk.....',
          '....kwwwwwwwwWWk....',
          '....kwWWrrWWWWWk....',
          '....kwWWrrWWWWWk....',
          '....kWRRrrRRWWWk....',
          '....kWRRrrRRWWWk....',
          '....kwWWrrWWWWWk....',
          '....kwWWrrWWWWWk....',
          '....kWWWWWWWWWsk....',
          '....kssssssssssk....',
          '.....kkkkkkkkkk.....',
        ],
        pal
      )
    );
  }

  if (kind === 'stimpack') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '................',
          '................',
          '....kkkkkkkk....',
          '...kwwwwwwwwk...',
          '...kwWWrrWWwk...',
          '...kwWRrrRWwk...',
          '...kwWWrrWWwk...',
          '...kWWWWWWssk...',
          '...kssssssssk...',
          '....kkkkkkkk....',
        ],
        pal
      )
    );
  }

  if (kind === 'armor') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '....................',
          '....GGG......GGG....',
          '...GgggG....GgggG...',
          '...GggGGddddGGggG...',
          '..GgggGGGGGGGGgggG..',
          '..GggGGggggggGGggG..',
          '..GggGGggGGggGGggG..',
          '...GGGGGddddGGGGG...',
          '...GdddGGGGGGdddG...',
          '...GddGGddddGGddG...',
          '....GddddddddddG....',
          '.....GGGGGGGGGG.....',
          '....................',
        ],
        pal
      )
    );
  }

  if (kind === 'bullets') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '................',
          '................',
          '...yyyyyyyyyy...',
          '...YYYYYYYYYY...',
          '..kbbbbbbbbbbk..',
          '..kbBBBBBBBBbk..',
          '..kbBYYYYYYBbk..',
          '..kbBBBBBBBBbk..',
          '..kBBBBBBBBBBk..',
          '...kkkkkkkkkk...',
        ],
        pal
      )
    );
  }

  if (kind === 'shells') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '................',
          '................',
          '..ky.ky.ky.ky...',
          '..kY.kY.kY.kY...',
          '..kr.kr.kr.kr...',
          '..kR.kR.kR.kR...',
          '..kRRRRRRRRRRk..',
          '..kBBBBBBBBBBk..',
          '...kkkkkkkkkk...',
        ],
        pal
      )
    );
  }

  if (kind === 'shotgun') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '............................',
          '............................',
          '.......mmmmmmmmmmmmmmmmm....',
          '......kMMMMMMMMMMMMMMMMMk...',
          '....kbbBBBBBBBBkMMMMMMMMk...',
          '...kbbbBkkkkkkk.............',
          '..kbbbBk....................',
          '..kkkkk.....................',
        ],
        pal
      )
    );
  }

  if (kind === 'chaingun') {
    return addDarkOutline(
      bakeAsciiSprite(
        [
          '............................',
          '........mmmmmmmkmmmmmmmm....',
          '.......kMMMMMMMkMMMMMMMMk...',
          '.....kkYYYYMMMMkmmmmmmmmk...',
          '....kMMYYYYMMMMkMMMMMMMMk...',
          '....kMMMMMMMMMMkkkkkkkkk....',
          '.....kkkkkkkkkk.............',
        ],
        pal
      )
    );
  }

  // Red keycard
  return addDarkOutline(
    bakeAsciiSprite(
      [
        '................',
        '................',
        '..kkkkkkkkkkkk..',
        '.krrrrrrrrrrrrk.',
        '.krRRRRRRRRRRrk.',
        '.krRyyyyyyyyRrk.',
        '.krRYYYYYYYYRrk.',
        '.krRRRRRRRRRRrk.',
        '.krrrrrrrrrrrrk.',
        '..kkkkkkkkkkkk..',
      ],
      pal
    )
  );
}

// ---------------------------------------------------------------------------
// 3. FIRST-PERSON WEAPON SPRITES (Authentic centered 1993 DOOM viewmodels)
// ---------------------------------------------------------------------------

function bakeWeapons(): WeaponSpriteSet {
  // Helper for pixel rectangles on crisp 96x80 weapon canvas
  const buildWeapon = (
    drawFn: (ctx: CanvasRenderingContext2D) => void
  ): HTMLCanvasElement => {
    const [c, ctx] = createPixelCanvas(96, 80);
    drawFn(ctx);
    return addDarkOutline(c, '#0A080A');
  };

  // --- CHAINSAW (2 animated tooth frames) ---
  const makeChainsaw = (phase: 0 | 1) =>
    buildWeapon((ctx) => {
      // Blade bar in perspective
      ctx.fillStyle = '#4B5563';
      ctx.beginPath();
      ctx.moveTo(37, 50);
      ctx.lineTo(43, 8);
      ctx.lineTo(53, 8);
      ctx.lineTo(59, 50);
      ctx.closePath();
      ctx.fill();

      // Inner dark slot + center gleam
      ctx.fillStyle = '#1F2937';
      ctx.fillRect(45, 13, 6, 34);
      ctx.fillStyle = '#9CA3AF';
      ctx.fillRect(44, 10, 2, 38);
      ctx.fillRect(50, 10, 2, 38);

      // Animated jagged steel teeth along left & right chain edge
      const shift = phase * 3;
      ctx.fillStyle = '#E5E7EB';
      for (let y = 10 + shift; y < 48; y += 6) {
        const inset = Math.round(((48 - y) / 40) * 5);
        ctx.fillRect(36 + inset, y, 4, 3);
        ctx.fillRect(56 - inset, y, 4, 3);
      }

      // Motor body (classic yellow & steel DOOM saw housing)
      ctx.fillStyle = '#CA8A04';
      ctx.fillRect(26, 48, 44, 28);
      ctx.fillStyle = '#EAB308';
      ctx.fillRect(28, 50, 40, 7);
      ctx.fillStyle = '#854D0E';
      ctx.fillRect(26, 68, 44, 8);

      // Black engine exhaust grille
      ctx.fillStyle = '#18181B';
      for (let gy = 58; gy <= 66; gy += 3) {
        ctx.fillRect(32, gy, 32, 2);
      }

      // Gloved marine hands gripping side handles
      ctx.fillStyle = '#78350F';
      ctx.fillRect(18, 56, 11, 20);
      ctx.fillRect(67, 56, 11, 20);
      ctx.fillStyle = '#92400E';
      ctx.fillRect(20, 58, 7, 6);
      ctx.fillRect(69, 58, 7, 6);
    });

  // --- PISTOL (idle, fire with classic jagged flash, recoil) ---
  const makePistol = (state: 'idle' | 'fire' | 'recoil') =>
    buildWeapon((ctx) => {
      const oy = state === 'recoil' ? 7 : state === 'fire' ? 3 : 0;

      if (state === 'fire') {
        // Iconic jagged 1993 pixel muzzle flash
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(38, 12, 20, 18);
        ctx.fillStyle = '#F97316';
        ctx.fillRect(40, 8, 16, 22);
        ctx.fillRect(34, 16, 28, 10);
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(43, 12, 10, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(45, 16, 6, 8);
      }

      // Gunmetal slide & beveled top
      ctx.fillStyle = '#374151';
      ctx.fillRect(41, 26 + oy, 14, 26);
      ctx.fillStyle = '#6B7280';
      ctx.fillRect(43, 26 + oy, 10, 22);
      ctx.fillStyle = '#D1D5DB';
      ctx.fillRect(45, 27 + oy, 4, 18);
      // Barrel bore & iron sights
      ctx.fillStyle = '#111827';
      ctx.fillRect(46, 24 + oy, 4, 4);
      ctx.fillRect(41, 46 + oy, 14, 3);

      // Doomguy gloved/tanned hands gripping pistol
      ctx.fillStyle = '#8C593B';
      ctx.fillRect(34, 50 + oy, 28, 30);
      ctx.fillStyle = '#C68B63';
      ctx.fillRect(36, 52 + oy, 24, 22);
      // Finger knuckles shading
      ctx.fillStyle = '#6B3E26';
      ctx.fillRect(38, 56 + oy, 20, 3);
      ctx.fillRect(38, 63 + oy, 20, 3);
      ctx.fillRect(38, 70 + oy, 20, 3);
      // Green marine wrist sleeve at bottom
      ctx.fillStyle = '#3F6212';
      ctx.fillRect(32, 74, 32, 6);
    });

  // --- SHOTGUN (idle, fire, pump1, pump2) ---
  const makeShotgun = (state: 'idle' | 'fire' | 'pump1' | 'pump2') =>
    buildWeapon((ctx) => {
      if (state === 'fire') {
        // Huge jagged 1993 DOOM shotgun sunburst flash!
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(30, 4, 36, 26);
        ctx.fillStyle = '#F97316';
        ctx.fillRect(34, 2, 28, 28);
        ctx.fillRect(24, 10, 48, 14);
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(38, 6, 20, 20);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(42, 10, 12, 12);
      }

      ctx.save();
      if (state === 'pump1') {
        ctx.translate(46, 58);
        ctx.rotate(-0.26);
        ctx.translate(-46, -54);
      } else if (state === 'pump2') {
        ctx.translate(46, 62);
        ctx.rotate(-0.14);
        ctx.translate(-46, -54);
      }

      // Long tapering blued-steel barrel
      ctx.fillStyle = '#1F2937';
      ctx.beginPath();
      ctx.moveTo(43, 16);
      ctx.lineTo(53, 16);
      ctx.lineTo(56, 56);
      ctx.lineTo(40, 56);
      ctx.closePath();
      ctx.fill();

      // Metallic specular barrel highlight
      ctx.fillStyle = '#4B5563';
      ctx.fillRect(45, 17, 6, 38);
      ctx.fillStyle = '#9CA3AF';
      ctx.fillRect(46, 17, 2, 34);
      // Iconic brass front bead sight
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(47, 14, 2, 3);

      // Dark mahogany wooden pump forend (shifts back on pump2!)
      const pumpShift = state === 'pump2' ? 6 : 0;
      ctx.fillStyle = '#57280B';
      ctx.fillRect(38, 44 + pumpShift, 20, 20);
      ctx.fillStyle = '#92400E';
      ctx.fillRect(40, 46 + pumpShift, 16, 16);
      ctx.fillStyle = '#B45309';
      ctx.fillRect(42, 48 + pumpShift, 6, 12);
      // Grip ribs
      ctx.fillStyle = '#3B1806';
      for (let ry = 48 + pumpShift; ry <= 60 + pumpShift; ry += 4) {
        ctx.fillRect(40, ry, 16, 1);
      }

      // Marine brown glove cradling pump
      ctx.fillStyle = '#57361E';
      ctx.fillRect(33, 60 + pumpShift * 0.5, 30, 22);
      ctx.fillStyle = '#784A2A';
      ctx.fillRect(36, 63 + pumpShift * 0.5, 24, 14);
      ctx.restore();
    });

  // --- CHAINGUN (2 barrel rotation frames x idle/fire) ---
  const makeChaingun = (spin: 0 | 1, firing: boolean) =>
    buildWeapon((ctx) => {
      const oy = firing ? 3 : 0;

      if (firing) {
        const fx = spin === 0 ? 34 : 44;
        ctx.fillStyle = '#F97316';
        ctx.fillRect(fx - 6, 8, 28, 22);
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(fx, 11, 16, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(fx + 4, 14, 8, 10);
      }

      // Main barrel shroud
      ctx.fillStyle = '#1F2937';
      ctx.fillRect(28, 24 + oy, 40, 32);

      // 6 rotating steel barrels
      for (let i = 0; i < 6; i += 1) {
        const bx = 30 + i * 6 + spin * 2;
        ctx.fillStyle = '#4B5563';
        ctx.fillRect(bx, 22 + oy, 4, 34);
        ctx.fillStyle = '#D1D5DB';
        ctx.fillRect(bx + 1, 22 + oy, 2, 30);
      }

      // Heavy steel clamp rings
      ctx.fillStyle = '#374151';
      ctx.fillRect(26, 30 + oy, 44, 5);
      ctx.fillRect(26, 46 + oy, 44, 6);
      ctx.fillStyle = '#9CA3AF';
      ctx.fillRect(27, 31 + oy, 42, 1);
      ctx.fillRect(27, 47 + oy, 42, 1);

      // Lower receiver & brass ammo belt
      ctx.fillStyle = '#18181B';
      ctx.fillRect(22, 54 + oy, 52, 26);
      ctx.fillStyle = '#3F3F46';
      ctx.fillRect(25, 56 + oy, 46, 20);
      // Gleaming brass cartridges on belt
      ctx.fillStyle = '#EAB308';
      for (let ax = 28 + spin * 2; ax <= 64; ax += 6) {
        ctx.fillRect(ax, 61 + oy, 4, 9);
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(ax + 1, 62 + oy, 2, 3);
        ctx.fillStyle = '#EAB308';
      }
    });

  return {
    chainsaw: [makeChainsaw(0), makeChainsaw(1)],
    pistol: {
      idle: makePistol('idle'),
      fire: makePistol('fire'),
      recoil: makePistol('recoil'),
    },
    shotgun: {
      idle: makeShotgun('idle'),
      fire: makeShotgun('fire'),
      pump1: makeShotgun('pump1'),
      pump2: makeShotgun('pump2'),
    },
    chaingun: {
      idle1: makeChaingun(0, false),
      idle2: makeChaingun(1, false),
      fire1: makeChaingun(0, true),
      fire2: makeChaingun(1, true),
    },
  };
}

// ---------------------------------------------------------------------------
// 4. CLASSIC DOOMGUY STATUS BAR PORTRAIT (24x28 crisp pixel-art face)
// ---------------------------------------------------------------------------

function bakeDoomguyPortrait(
  tier: FaceTier | 'dead',
  expr: 'center' | 'left' | 'right' | 'grin' | 'pain'
): HTMLCanvasElement {
  const [c, ctx] = createPixelCanvas(24, 28);

  const dead = tier === 'dead';
  const skinLight = dead ? '#9CA3AF' : '#E5AE87';
  const skinMid = dead ? '#6B7280' : '#CC8E67';
  const skinDark = dead ? '#4B5563' : '#9A6040';

  // Marine neck & collar
  ctx.fillStyle = '#365314';
  ctx.fillRect(2, 23, 20, 5);
  ctx.fillStyle = '#4D7C0F';
  ctx.fillRect(4, 24, 16, 3);
  ctx.fillStyle = skinDark;
  ctx.fillRect(7, 21, 10, 4);

  // Square heroic jaw & head
  ctx.fillStyle = skinDark;
  ctx.fillRect(4, 4, 16, 18);
  ctx.fillStyle = skinMid;
  ctx.fillRect(5, 4, 14, 16);
  ctx.fillStyle = skinLight;
  ctx.fillRect(6, 5, 12, 11);
  // Ears
  ctx.fillStyle = skinMid;
  ctx.fillRect(3, 10, 2, 5);
  ctx.fillRect(19, 10, 2, 5);

  // Classic brown buzzcut hair with highlight pixels
  ctx.fillStyle = '#3B2014';
  ctx.fillRect(4, 1, 16, 5);
  ctx.fillRect(3, 3, 2, 6);
  ctx.fillRect(19, 3, 2, 6);
  ctx.fillStyle = '#5C3724';
  ctx.fillRect(6, 2, 12, 2);
  ctx.fillRect(5, 4, 3, 1);
  ctx.fillRect(16, 4, 3, 1);

  // Furrowed brow shadow
  ctx.fillStyle = '#5C3020';
  ctx.fillRect(6, 9, 5, 2);
  ctx.fillRect(13, 9, 5, 2);

  // Eyes (glancing left/right/center, clenched in pain, or closed dead)
  if (dead) {
    ctx.fillStyle = '#18181B';
    ctx.fillRect(6, 12, 4, 1);
    ctx.fillRect(14, 12, 4, 1);
  } else if (expr === 'pain') {
    ctx.fillStyle = '#18181B';
    ctx.fillRect(6, 11, 4, 2);
    ctx.fillRect(14, 11, 4, 2);
  } else {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(6, 11, 4, 2);
    ctx.fillRect(14, 11, 4, 2);
    const shift = expr === 'left' ? 0 : expr === 'right' ? 2 : 1;
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(6 + shift, 11, 2, 2);
    ctx.fillRect(14 + shift, 11, 2, 2);
  }

  // Nose bridge & nostrils
  ctx.fillStyle = skinLight;
  ctx.fillRect(11, 11, 2, 4);
  ctx.fillStyle = skinDark;
  ctx.fillRect(10, 15, 4, 1);

  // Mouth
  if (expr === 'pain') {
    ctx.fillStyle = '#450A0A';
    ctx.fillRect(8, 17, 8, 4);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(9, 17, 6, 1);
    ctx.fillRect(9, 20, 6, 1);
  } else if (expr === 'grin') {
    ctx.fillStyle = '#450A0A';
    ctx.fillRect(7, 17, 10, 3);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(8, 17, 8, 2);
    ctx.fillStyle = '#52525B';
    ctx.fillRect(8, 18, 8, 1);
  } else if (dead) {
    ctx.fillStyle = '#3F3F46';
    ctx.fillRect(9, 18, 6, 2);
  } else {
    ctx.fillStyle = '#5C2C1E';
    ctx.fillRect(9, 18, 6, 1);
    ctx.fillStyle = skinDark;
    ctx.fillRect(10, 19, 4, 1);
  }

  // Progressive battle blood & bruises (tiers 1..3 & dead)
  const dmgLevel = dead ? 3 : tier;
  if (dmgLevel >= 1) {
    // Cheek scratch & minor blood drop
    ctx.fillStyle = '#991B1B';
    ctx.fillRect(15, 14, 2, 2);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(16, 15, 1, 2);
  }
  if (dmgLevel >= 2) {
    // Forehead cut dripping blood + bruised left eye
    ctx.fillStyle = '#7F1D1D';
    ctx.fillRect(14, 6, 2, 3);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(15, 7, 1, 3);
    ctx.fillStyle = '#6B21A8';
    ctx.fillRect(6, 13, 4, 1);
    ctx.fillStyle = '#991B1B';
    ctx.fillRect(7, 16, 2, 3);
  }
  if (dmgLevel >= 3) {
    // Heavy battle grime & bloodied chin/cheek
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(12, 16, 2, 5);
    ctx.fillRect(5, 14, 2, 4);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(13, 18, 1, 3);
    ctx.fillRect(8, 5, 2, 3);
  }

  return addDarkOutline(c, '#110D0F');
}

function bakeAllFaces(): DoomFaceSprites {
  const tiers = {} as DoomFaceSprites['tiers'];
  for (const tier of [0, 1, 2, 3] as FaceTier[]) {
    tiers[tier] = {
      center: bakeDoomguyPortrait(tier, 'center'),
      left: bakeDoomguyPortrait(tier, 'left'),
      right: bakeDoomguyPortrait(tier, 'right'),
      grin: bakeDoomguyPortrait(tier, 'grin'),
      pain: bakeDoomguyPortrait(tier, 'pain'),
    };
  }
  return {
    tiers,
    dead: bakeDoomguyPortrait('dead', 'center'),
  };
}

/**
 * Bakes the entire 1993 DOOM pixel-art sprite bank once on game mount.
 */
export function buildDoomSpriteBank(): DoomSpriteBank {
  const zWalk1 = bakeZombieman('walk1');
  const zWalk2 = bakeZombieman('walk2');
  const zAtk = bakeZombieman('attack');
  const zDead = bakeZombieman('dead');

  const iWalk1 = bakeImp('walk1');
  const iWalk2 = bakeImp('walk2');
  const iAtk = bakeImp('attack');
  const iDead = bakeImp('dead');

  const pWalk1 = bakePinky('walk1');
  const pWalk2 = bakePinky('walk2');
  const pAtk = bakePinky('attack');
  const pDead = bakePinky('dead');

  const cIdle = bakeCacodemon('idle');
  const cAtk = bakeCacodemon('attack');
  const cDead = bakeCacodemon('dead');

  const bIdle = bakeBarrel('idle');
  const bExp = [bakeBarrel('exp1'), bakeBarrel('exp2'), bakeBarrel('exp3')];

  return {
    enemies: {
      zombieman: {
        walk1: zWalk1,
        walk2: zWalk2,
        attack: zAtk,
        hurt: tintHurtSprite(zWalk1),
        dead: zDead,
      },
      imp: {
        walk1: iWalk1,
        walk2: iWalk2,
        attack: iAtk,
        hurt: tintHurtSprite(iWalk1),
        dead: iDead,
      },
      pinky: {
        walk1: pWalk1,
        walk2: pWalk2,
        attack: pAtk,
        hurt: tintHurtSprite(pWalk1),
        dead: pDead,
      },
      cacodemon: {
        walk1: cIdle,
        walk2: cIdle,
        attack: cAtk,
        hurt: tintHurtSprite(cIdle),
        dead: cDead,
      },
      barrel: {
        walk1: bIdle,
        walk2: bIdle,
        attack: bIdle,
        hurt: tintHurtSprite(bIdle),
        dead: bExp[2],
        explode: bExp,
      },
    },
    pickups: {
      medikit: bakePickup('medikit'),
      stimpack: bakePickup('stimpack'),
      armor: bakePickup('armor'),
      bullets: bakePickup('bullets'),
      shells: bakePickup('shells'),
      shotgun: bakePickup('shotgun'),
      chaingun: bakePickup('chaingun'),
      redkey: bakePickup('redkey'),
    },
    weapons: bakeWeapons(),
    faces: bakeAllFaces(),
  };
}
