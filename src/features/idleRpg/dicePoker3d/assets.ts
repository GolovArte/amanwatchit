import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { DicePokerDieValue } from '../../../types';

// Shared tabletop dimensional constants (world units)
export const TABLE_FELT_Y = 0;
export const ARENA_HALF_W = 4.55;
export const ARENA_HALF_D = 2.95;
export const DIE_SIZE = 0.72;
export const DIE_HALF = DIE_SIZE * 0.5;
export const CUP_HEIGHT = 1.48;
export const CUP_BASE_RADIUS = 0.52;
export const CUP_TOP_RADIUS = 0.66;

/** Classic 3x3 normalized pip coordinates for values 1..6 */
const PIP_COORDS: Record<DicePokerDieValue, readonly [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.27, 0.27],
    [0.5, 0.5],
    [0.73, 0.73],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.5, 0.5],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  6: [
    [0.27, 0.24],
    [0.73, 0.24],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.27, 0.76],
    [0.73, 0.76],
  ],
};

/**
 * Box / RoundedBoxGeometry material face index order:
 * 0: +X (right)  -> 3
 * 1: -X (left)   -> 4
 * 2: +Y (top)    -> 1
 * 3: -Y (bottom) -> 6
 * 4: +Z (front)  -> 2
 * 5: -Z (back)   -> 5
 */
export const DIE_FACE_ORDER: readonly DicePokerDieValue[] = [3, 4, 1, 6, 2, 5];

const _qYaw = new THREE.Quaternion();
const _qFace = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);

const BASE_FACE_QUATERNIONS: Record<DicePokerDieValue, THREE.Quaternion> = {
  1: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)),
  6: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0)),
  2: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
  5: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
  3: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
  4: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)),
};

/** Computes the exact quaternion placing `value` strictly face-up (+Y) at any yaw angle. */
export function writeDieTargetQuaternion(
  value: DicePokerDieValue,
  yawRad: number,
  out: THREE.Quaternion
): THREE.Quaternion {
  _qFace.copy(BASE_FACE_QUATERNIONS[value] ?? BASE_FACE_QUATERNIONS[1]);
  _qYaw.setFromAxisAngle(_upAxis, yawRad);
  return out.copy(_qYaw).multiply(_qFace).normalize();
}

export interface DisposablePool {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  dispose: () => void;
}

export function createDisposablePool(): DisposablePool {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  return {
    geometries,
    materials,
    textures,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
    },
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createWoodTextures(
  pool: DisposablePool,
  maxAniso: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [canvas, ctx] = makeCanvas(512, 512);
  const [bumpCanvas, bCtx] = makeCanvas(512, 512);

  // Rich warm antique chestnut / roasted walnut base (warm wood depth, never black or pale grey)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#5a2d18');
  grad.addColorStop(0.28, '#462111');
  grad.addColorStop(0.56, '#64331b');
  grad.addColorStop(0.82, '#411e0f');
  grad.addColorStop(1, '#542a16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);

  // Plank seams for authentic medieval banquet tabletop boards
  for (const seamY of [128, 256, 384]) {
    ctx.fillStyle = 'rgba(18, 7, 3, 0.68)';
    ctx.fillRect(0, seamY - 2, 512, 4);
    ctx.fillStyle = 'rgba(176, 108, 56, 0.28)';
    ctx.fillRect(0, seamY + 2, 512, 2);

    bCtx.fillStyle = '#181818';
    bCtx.fillRect(0, seamY - 2, 512, 4);
  }

  // Deep organic walnut/mahogany wood grain fibers
  for (let i = 0; i < 210; i += 1) {
    const y = (i / 210) * 512;
    const isDark = i % 3 !== 1;
    ctx.strokeStyle = isDark
      ? 'rgba(24, 9, 3, 0.42)'
      : 'rgba(185, 112, 56, 0.25)';
    ctx.lineWidth = 1.1 + (i % 4) * 0.75;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.014 + i * 0.31) * 4.2 + Math.cos(x * 0.008 - i) * 2.1;
      ctx.lineTo(x, y + wave);
    }
    ctx.stroke();

    bCtx.strokeStyle = isDark ? 'rgba(42, 42, 42, 0.55)' : 'rgba(182, 182, 182, 0.35)';
    bCtx.lineWidth = 1 + (i % 3) * 0.5;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.014 + i * 0.31) * 4.2 + Math.cos(x * 0.008 - i) * 2.1;
      bCtx.lineTo(x, y + wave);
    }
    bCtx.stroke();
  }

  // Warm varnished dark knots
  for (const [kx, ky, kr] of [
    [118, 92, 18],
    [392, 214, 22],
    [252, 338, 16],
    [158, 452, 20],
  ]) {
    const kg = ctx.createRadialGradient(kx, ky, 2, kx, ky, kr);
    kg.addColorStop(0, 'rgba(8, 2, 1, 0.72)');
    kg.addColorStop(0.6, 'rgba(38, 16, 7, 0.35)');
    kg.addColorStop(1, 'rgba(16, 7, 3, 0)');
    ctx.fillStyle = kg;
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 1.45, kr * 0.68, 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = maxAniso;

  pool.textures.push(map, bumpMap);
  return { map, bumpMap };
}

function createVelvetFeltTexture(pool: DisposablePool, maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 768);
  const bg = ctx.createRadialGradient(512, 384, 50, 512, 384, 590);
  bg.addColorStop(0, '#861e31');
  bg.addColorStop(0.55, '#5a1220');
  bg.addColorStop(1, '#2c0810');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 768);

  // Fine woven velvet micro-speckle
  for (let i = 0; i < 9000; i += 1) {
    const x = (i * 197.3) % 1024;
    const y = (i * 353.7) % 768;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(255, 220, 185, 0.032)' : 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Ornate gilded castle poker tray inlays
  ctx.strokeStyle = 'rgba(228, 182, 92, 0.52)';
  ctx.lineWidth = 4;
  ctx.strokeRect(34, 34, 956, 700);

  ctx.strokeStyle = 'rgba(228, 182, 92, 0.26)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, 928, 672);

  // Subtle horizontal midline separating Snezhok's far side and Hero's near side
  ctx.strokeStyle = 'rgba(228, 182, 92, 0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(74, 384);
  ctx.lineTo(448, 384);
  ctx.moveTo(576, 384);
  ctx.lineTo(950, 384);
  ctx.stroke();

  // Center heraldic compass rose / diamond emblem
  ctx.save();
  ctx.translate(512, 384);
  ctx.strokeStyle = 'rgba(235, 194, 110, 0.44)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -40);
  ctx.lineTo(40, 0);
  ctx.lineTo(0, 40);
  ctx.lineTo(-40, 0);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = 'rgba(235, 194, 110, 0.34)';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Corner flourishes
  const corners: [number, number][] = [
    [68, 68],
    [956, 68],
    [68, 700],
    [956, 700],
  ];
  ctx.strokeStyle = 'rgba(228, 182, 92, 0.4)';
  ctx.lineWidth = 2;
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  pool.textures.push(tex);
  return tex;
}

function createLeatherTexture(
  pool: DisposablePool,
  maxAniso: number,
  owner: 'player' | 'snezhok'
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  if (owner === 'player') {
    grad.addColorStop(0, '#8b4c2b');
    grad.addColorStop(0.5, '#6d371c');
    grad.addColorStop(1, '#4c2412');
  } else {
    grad.addColorStop(0, '#5a3150');
    grad.addColorStop(0.5, '#412039');
    grad.addColorStop(1, '#2b1426');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Pebbled leather grain
  for (let i = 0; i < 4200; i += 1) {
    const x = (i * 173.1) % 512;
    const y = (i * 293.7) % 512;
    const r = 1.5 + (i % 3) * 0.9;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(255, 224, 185, 0.05)' : 'rgba(0, 0, 0, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Saddle stitching vertical seam lines
  ctx.strokeStyle = owner === 'player' ? 'rgba(232, 188, 114, 0.45)' : 'rgba(218, 174, 92, 0.42)';
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(24, 0);
  ctx.lineTo(24, 512);
  ctx.moveTo(488, 0);
  ctx.lineTo(488, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  pool.textures.push(tex);
  return tex;
}

function createDieFaceTextures(
  pool: DisposablePool,
  maxAniso: number,
  owner: 'player' | 'snezhok',
  value: DicePokerDieValue
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const [albedoCanvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  const isPlayer = owner === 'player';

  // Base face gradient (carved aged bone vs polished obsidian slate)
  const bg = ctx.createRadialGradient(size * 0.44, size * 0.4, 16, size * 0.5, size * 0.5, size * 0.72);
  if (isPlayer) {
    bg.addColorStop(0, '#fdf7e7');
    bg.addColorStop(0.68, '#efe2c3');
    bg.addColorStop(1, '#cfba92');
  } else {
    bg.addColorStop(0, '#4c3c60');
    bg.addColorStop(0.65, '#302440');
    bg.addColorStop(1, '#1b1426');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle carved frame line & micro grain
  for (let i = 0; i < 650; i += 1) {
    const x = (i * 89.3) % size;
    const y = (i * 137.7) % size;
    ctx.fillStyle = isPlayer ? 'rgba(130, 96, 48, 0.045)' : 'rgba(255, 224, 160, 0.03)';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = isPlayer ? 'rgba(160, 128, 78, 0.22)' : 'rgba(228, 184, 92, 0.25)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  // Bump base (flat mid-high = 215)
  bCtx.fillStyle = '#d8d8d8';
  bCtx.fillRect(0, 0, size, size);
  bCtx.strokeStyle = '#b0b0b0';
  bCtx.lineWidth = 4;
  bCtx.strokeRect(18, 18, size - 36, size - 36);

  // Pips with concave shaded sockets
  const pips = PIP_COORDS[value] ?? PIP_COORDS[1];
  const pipRadius = value === 1 ? 30 : 21;

  for (const [nx, ny] of pips) {
    const px = nx * size;
    const py = ny * size;

    // Outer beveled ring around socket
    ctx.beginPath();
    ctx.arc(px, py, pipRadius + 3.5, 0, Math.PI * 2);
    ctx.fillStyle = isPlayer ? 'rgba(145, 118, 78, 0.35)' : 'rgba(246, 200, 94, 0.26)';
    ctx.fill();

    // Concave pip fill
    const pipGrad = ctx.createRadialGradient(
      px - pipRadius * 0.24,
      py - pipRadius * 0.24,
      2,
      px,
      py,
      pipRadius
    );
    if (isPlayer) {
      if (value === 1 || value === 6) {
        pipGrad.addColorStop(0, '#c82323');
        pipGrad.addColorStop(0.6, '#8f1313');
        pipGrad.addColorStop(1, '#580a0a');
      } else {
        pipGrad.addColorStop(0, '#3a3028');
        pipGrad.addColorStop(0.65, '#1d1713');
        pipGrad.addColorStop(1, '#0e0b09');
      }
    } else {
      if (value === 1 || value === 6) {
        pipGrad.addColorStop(0, '#fff3b0');
        pipGrad.addColorStop(0.5, '#f6be3b');
        pipGrad.addColorStop(1, '#b67410');
      } else {
        pipGrad.addColorStop(0, '#fce9a8');
        pipGrad.addColorStop(0.55, '#dfa83f');
        pipGrad.addColorStop(1, '#8c5c12');
      }
    }
    ctx.beginPath();
    ctx.arc(px, py, pipRadius, 0, Math.PI * 2);
    ctx.fillStyle = pipGrad;
    ctx.fill();

    // Concave indent on bump map
    const bGrad = bCtx.createRadialGradient(px, py, 2, px, py, pipRadius + 4);
    bGrad.addColorStop(0, '#181818');
    bGrad.addColorStop(0.75, '#424242');
    bGrad.addColorStop(1, '#d8d8d8');
    bCtx.beginPath();
    bCtx.arc(px, py, pipRadius + 4, 0, Math.PI * 2);
    bCtx.fillStyle = bGrad;
    bCtx.fill();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAniso;

  pool.textures.push(map, bumpMap);
  return { map, bumpMap };
}

function createSoftShadowTexture(pool: DisposablePool): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  pool.textures.push(tex);
  return tex;
}

/**
 * Builds the composite carved-oak & crimson-velvet castle dice poker table (10+ distinct PBR parts).
 */
export function createDiceTableGroup(pool: DisposablePool, maxAniso: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CastleDicePokerTable';

  const railWood = createWoodTextures(pool, maxAniso);
  const slabWood = createWoodTextures(pool, maxAniso);
  slabWood.map.repeat.set(5, 2.6);
  slabWood.bumpMap.repeat.set(5, 2.6);
  const velvetTex = createVelvetFeltTexture(pool, maxAniso);

  const woodMat = new THREE.MeshStandardMaterial({
    map: railWood.map,
    bumpMap: railWood.bumpMap,
    bumpScale: 0.028,
    color: new THREE.Color('#a67752'),
    roughness: 0.62,
    metalness: 0.05,
    envMapIntensity: 0.35,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: slabWood.map,
    bumpMap: slabWood.bumpMap,
    bumpScale: 0.036,
    color: new THREE.Color('#8c6242'),
    roughness: 0.68,
    metalness: 0.04,
    envMapIntensity: 0.28,
  });
  const velvetMat = new THREE.MeshStandardMaterial({
    map: velvetTex,
    color: new THREE.Color('#b88b8b'),
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c9922c'),
    roughness: 0.26,
    metalness: 0.92,
    envMapIntensity: 0.85,
  });
  pool.materials.push(woodMat, darkWoodMat, velvetMat, brassMat);

  // 1. Extended full-width heavy oak tabletop slab (reaches cleanly past bottom edge & sides with zero gaps)
  const farTableEdgeZ = -(ARENA_HALF_D + 0.62);
  const nearTableEdgeZ = ARENA_HALF_D + 14.0;
  const outerW = 30;
  const outerD = nearTableEdgeZ - farTableEdgeZ;
  const slabCenterZ = (farTableEdgeZ + nearTableEdgeZ) * 0.5;
  const slabGeo = new RoundedBoxGeometry(outerW, 0.52, outerD, 2, 0.12);
  pool.geometries.push(slabGeo);
  const slab = new THREE.Mesh(slabGeo, darkWoodMat);
  slab.position.set(0, TABLE_FELT_Y - 0.29, slabCenterZ);
  group.add(slab);

  // Carved oak & inlaid brass trim strip along the far table edge behind the dice arena
  const farTrimGeo = new RoundedBoxGeometry(outerW, 0.14, 0.2, 2, 0.04);
  const farBrassGeo = new THREE.BoxGeometry(outerW - 0.4, 0.025, 0.05);
  pool.geometries.push(farTrimGeo, farBrassGeo);
  const farTrim = new THREE.Mesh(farTrimGeo, woodMat);
  farTrim.position.set(0, TABLE_FELT_Y - 0.03, farTableEdgeZ + 0.1);
  farTrim.receiveShadow = true;
  group.add(farTrim);

  const farBrass = new THREE.Mesh(farBrassGeo, brassMat);
  farBrass.position.set(0, TABLE_FELT_Y + 0.032, farTableEdgeZ + 0.17);
  group.add(farBrass);

  // 2. Crimson velvet playing pit floor (sits flush at TABLE_FELT_Y)
  const feltGeo = new THREE.PlaneGeometry(ARENA_HALF_W * 2 + 0.16, ARENA_HALF_D * 2 + 0.16);
  pool.geometries.push(feltGeo);
  const felt = new THREE.Mesh(feltGeo, velvetMat);
  felt.rotation.x = -Math.PI / 2;
  felt.position.set(0, TABLE_FELT_Y, 0);
  felt.receiveShadow = true;
  group.add(felt);

  // 3. Raised carved oak bumper rails framing the 4 sides of the expanded dice arena
  const railHeight = 0.42;
  const railThick = 0.36;
  const railY = TABLE_FELT_Y + railHeight * 0.5 - 0.03;

  const hRailGeo = new RoundedBoxGeometry(
    ARENA_HALF_W * 2 + railThick * 2 + 0.04,
    railHeight,
    railThick,
    3,
    0.08
  );
  const vRailGeo = new RoundedBoxGeometry(
    railThick,
    railHeight,
    ARENA_HALF_D * 2 + 0.06,
    3,
    0.08
  );
  pool.geometries.push(hRailGeo, vRailGeo);

  const northRail = new THREE.Mesh(hRailGeo, woodMat);
  northRail.position.set(0, railY, -(ARENA_HALF_D + railThick * 0.5));
  northRail.castShadow = true;
  northRail.receiveShadow = true;
  group.add(northRail);

  const southRail = new THREE.Mesh(hRailGeo, woodMat);
  southRail.position.set(0, railY, ARENA_HALF_D + railThick * 0.5);
  southRail.castShadow = true;
  southRail.receiveShadow = true;
  group.add(southRail);

  const westRail = new THREE.Mesh(vRailGeo, woodMat);
  westRail.position.set(-(ARENA_HALF_W + railThick * 0.5), railY, 0);
  westRail.castShadow = true;
  westRail.receiveShadow = true;
  group.add(westRail);

  const eastRail = new THREE.Mesh(vRailGeo, woodMat);
  eastRail.position.set(ARENA_HALF_W + railThick * 0.5, railY, 0);
  eastRail.castShadow = true;
  eastRail.receiveShadow = true;
  group.add(eastRail);

  // 4. Forged brass inner trim strips + 4 corner brackets + rivets
  const cornerBracketGeo = new RoundedBoxGeometry(0.54, railHeight + 0.03, 0.54, 2, 0.06);
  const rivetGeo = new THREE.SphereGeometry(0.05, 12, 10);
  pool.geometries.push(cornerBracketGeo, rivetGeo);

  const cornerPositions: [number, number][] = [
    [-(ARENA_HALF_W + railThick * 0.5), -(ARENA_HALF_D + railThick * 0.5)],
    [ARENA_HALF_W + railThick * 0.5, -(ARENA_HALF_D + railThick * 0.5)],
    [-(ARENA_HALF_W + railThick * 0.5), ARENA_HALF_D + railThick * 0.5],
    [ARENA_HALF_W + railThick * 0.5, ARENA_HALF_D + railThick * 0.5],
  ];

  for (const [cx, cz] of cornerPositions) {
    const bracket = new THREE.Mesh(cornerBracketGeo, brassMat);
    bracket.position.set(cx, railY + 0.005, cz);
    bracket.castShadow = true;
    bracket.receiveShadow = true;
    group.add(bracket);

    const rivet = new THREE.Mesh(rivetGeo, brassMat);
    rivet.position.set(cx, railY + railHeight * 0.5 + 0.02, cz);
    group.add(rivet);
  }

  // 5. Gilded cup resting coasters on the side decks (Player near-right, Snezhok far-left)
  const coasterGeo = new THREE.RingGeometry(0.52, 0.64, 36);
  pool.geometries.push(coasterGeo);
  const coasterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b58024'),
    roughness: 0.34,
    metalness: 0.88,
    envMapIntensity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  pool.materials.push(coasterMat);

  const playerCoaster = new THREE.Mesh(coasterGeo, coasterMat);
  playerCoaster.rotation.x = -Math.PI / 2;
  playerCoaster.position.set(5.62, TABLE_FELT_Y - 0.015, 1.55);
  group.add(playerCoaster);

  const snezhokCoaster = new THREE.Mesh(coasterGeo, coasterMat);
  snezhokCoaster.rotation.x = -Math.PI / 2;
  snezhokCoaster.position.set(-5.56, TABLE_FELT_Y - 0.015, -1.65);
  group.add(snezhokCoaster);

  return group;
}

export interface DiceCupRig {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  glowRing: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  brassMat: THREE.MeshStandardMaterial;
}

/**
 * Builds a composite 6-part 3D medieval stitched-leather & brass dice cup (bottom-center pivot).
 */
export function createDiceCupRig(
  pool: DisposablePool,
  maxAniso: number,
  owner: 'player' | 'snezhok'
): DiceCupRig {
  const group = new THREE.Group();
  group.name = owner === 'player' ? 'PlayerDiceCup' : 'SnezhokDiceCup';

  const leatherTex = createLeatherTexture(pool, maxAniso, owner);
  const leatherMat = new THREE.MeshStandardMaterial({
    map: leatherTex,
    color: owner === 'player' ? new THREE.Color('#c99c7c') : new THREE.Color('#bfa8cc'),
    roughness: 0.76,
    metalness: 0.04,
    envMapIntensity: 0.42,
  });
  const innerVelvetMat = new THREE.MeshStandardMaterial({
    color: owner === 'player' ? new THREE.Color('#18070a') : new THREE.Color('#0f0510'),
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: owner === 'player' ? new THREE.Color('#c9922c') : new THREE.Color('#b58028'),
    roughness: 0.26,
    metalness: 0.92,
    envMapIntensity: 0.82,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 0,
  });
  pool.materials.push(leatherMat, innerVelvetMat, brassMat);

  // 1. Tapered hollow leather outer wall via LatheGeometry (y = 0 at base, y = CUP_HEIGHT at mouth)
  const outerProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(CUP_BASE_RADIUS, 0.0),
    new THREE.Vector2(CUP_BASE_RADIUS + 0.03, 0.14),
    new THREE.Vector2(CUP_TOP_RADIUS - 0.01, CUP_HEIGHT - 0.12),
    new THREE.Vector2(CUP_TOP_RADIUS, CUP_HEIGHT),
    new THREE.Vector2(CUP_TOP_RADIUS - 0.07, CUP_HEIGHT),
  ];
  const outerGeo = new THREE.LatheGeometry(outerProfile, 32);
  pool.geometries.push(outerGeo);
  const outerMesh = new THREE.Mesh(outerGeo, leatherMat);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  group.add(outerMesh);

  // 2. Dark velvet inner cavity so looking into the tipped cup shows rich interior depth
  const innerProfile = [
    new THREE.Vector2(0.0, 0.12),
    new THREE.Vector2(CUP_BASE_RADIUS - 0.08, 0.12),
    new THREE.Vector2(CUP_TOP_RADIUS - 0.075, CUP_HEIGHT - 0.01),
  ];
  const innerGeo = new THREE.LatheGeometry(innerProfile, 28);
  pool.geometries.push(innerGeo);
  const innerMesh = new THREE.Mesh(innerGeo, innerVelvetMat);
  group.add(innerMesh);

  // 3. Rolled stitched leather lip collar around the mouth
  const lipGeo = new THREE.TorusGeometry(CUP_TOP_RADIUS - 0.03, 0.055, 14, 32);
  pool.geometries.push(lipGeo);
  const lipMesh = new THREE.Mesh(lipGeo, leatherMat);
  lipMesh.rotation.x = Math.PI / 2;
  lipMesh.position.y = CUP_HEIGHT - 0.01;
  lipMesh.castShadow = true;
  group.add(lipMesh);

  // 4. Hammered antique brass bands near top and bottom
  const topBandGeo = new THREE.CylinderGeometry(
    CUP_TOP_RADIUS - 0.005,
    CUP_TOP_RADIUS - 0.022,
    0.13,
    32,
    1,
    true
  );
  const botBandGeo = new THREE.CylinderGeometry(
    CUP_BASE_RADIUS + 0.034,
    CUP_BASE_RADIUS + 0.018,
    0.14,
    32,
    1,
    true
  );
  pool.geometries.push(topBandGeo, botBandGeo);

  const topBand = new THREE.Mesh(topBandGeo, brassMat);
  topBand.position.y = CUP_HEIGHT - 0.16;
  group.add(topBand);

  const botBand = new THREE.Mesh(botBandGeo, brassMat);
  botBand.position.y = 0.14;
  group.add(botBand);

  // 5. Raised brass crest medallion on the side wall
  const medGeo = new THREE.CylinderGeometry(0.18, 0.19, 0.06, 20);
  pool.geometries.push(medGeo);
  const med = new THREE.Mesh(medGeo, brassMat);
  med.rotation.x = Math.PI / 2;
  med.position.set(0, CUP_HEIGHT * 0.52, (CUP_BASE_RADIUS + CUP_TOP_RADIUS) * 0.49);
  group.add(med);

  // 6. Subtle pulsing golden highlight ring on the tabletop around interactive player cup
  const glowRingGeo = new THREE.RingGeometry(CUP_BASE_RADIUS + 0.14, CUP_BASE_RADIUS + 0.25, 36);
  const glowRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#fbbf24'),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  pool.geometries.push(glowRingGeo);
  pool.materials.push(glowRingMat);
  const glowRing = new THREE.Mesh(glowRingGeo, glowRingMat);
  glowRing.rotation.x = -Math.PI / 2;
  glowRing.position.y = 0.025;
  group.add(glowRing);

  // 7. Grounded soft contact shadow disc for the cup (tracks cup x/z without shadow-map pass overhead)
  const cupShadowGeo = new THREE.PlaneGeometry(CUP_TOP_RADIUS * 2.9, CUP_TOP_RADIUS * 2.9);
  const cupShadowTex = createSoftShadowTexture(pool);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: cupShadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  pool.geometries.push(cupShadowGeo);
  pool.materials.push(shadowMat);
  const shadowDisc = new THREE.Mesh(cupShadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = TABLE_FELT_Y + 0.009;

  // Simplified invisible generous collider for effortless grabbing on desktop & touch
  const hitGeo = new THREE.CylinderGeometry(CUP_TOP_RADIUS + 0.34, CUP_BASE_RADIUS + 0.34, CUP_HEIGHT + 0.4, 14);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  pool.geometries.push(hitGeo);
  pool.materials.push(hitMat);
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.y = CUP_HEIGHT * 0.5;
  hitMesh.userData = { kind: 'cup', owner };
  group.add(hitMesh);

  return { group, hitMesh, glowRing, shadowDisc, shadowMat, brassMat };
}

export interface DieMeshBundle {
  mesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  statusRing: THREE.Mesh;
  statusRingMat: THREE.MeshBasicMaterial;
}

export interface SharedDieAssets {
  geometry: RoundedBoxGeometry;
  hitGeometry: THREE.BoxGeometry;
  shadowGeometry: THREE.PlaneGeometry;
  shadowMaterial: THREE.MeshBasicMaterial;
  ringGeometry: THREE.RingGeometry;
  playerNormalMaterials: THREE.MeshStandardMaterial[];
  playerHoverMaterials: THREE.MeshStandardMaterial[];
  playerSelectedMaterials: THREE.MeshStandardMaterial[];
  snezhokMaterials: THREE.MeshStandardMaterial[];
}

export function createSharedDieAssets(pool: DisposablePool, maxAniso: number): SharedDieAssets {
  // 2 bevel segments keeps crisp tactile rounded corners while cutting triangle count in half
  const geometry = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 2, DIE_SIZE * 0.14);
  const vertsPerFace = geometry.attributes.position.count / 6;
  geometry.clearGroups();
  for (let f = 0; f < 6; f += 1) {
    geometry.addGroup(f * vertsPerFace, vertsPerFace, f);
  }

  const hitGeometry = new THREE.BoxGeometry(DIE_SIZE * 1.24, DIE_SIZE * 1.24, DIE_SIZE * 1.24);
  const shadowGeometry = new THREE.PlaneGeometry(DIE_SIZE * 1.56, DIE_SIZE * 1.56);
  const shadowTex = createSoftShadowTexture(pool);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const ringGeometry = new THREE.RingGeometry(DIE_SIZE * 0.58, DIE_SIZE * 0.72, 28);

  pool.geometries.push(geometry, hitGeometry, shadowGeometry, ringGeometry);
  pool.materials.push(shadowMaterial);

  const playerFaceTextures = DIE_FACE_ORDER.map((val) =>
    createDieFaceTextures(pool, maxAniso, 'player', val)
  );
  const snezhokFaceTextures = DIE_FACE_ORDER.map((val) =>
    createDieFaceTextures(pool, maxAniso, 'snezhok', val)
  );

  const buildMaterialSet = (
    texList: Array<{ map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>,
    owner: 'player' | 'snezhok',
    emissiveHex: string,
    emissiveIntensity: number
  ) =>
    texList.map((tex) => {
      const mat = new THREE.MeshStandardMaterial({
        map: tex.map,
        bumpMap: tex.bumpMap,
        bumpScale: 0.032,
        roughness: owner === 'player' ? 0.28 : 0.22,
        metalness: owner === 'player' ? 0.06 : 0.24,
        envMapIntensity: owner === 'player' ? 0.45 : 0.65,
        emissive: new THREE.Color(emissiveHex),
        emissiveIntensity,
      });
      pool.materials.push(mat);
      return mat;
    });

  const playerNormalMaterials = buildMaterialSet(playerFaceTextures, 'player', '#000000', 0);
  const playerHoverMaterials = buildMaterialSet(playerFaceTextures, 'player', '#2c2110', 0.35);
  const playerSelectedMaterials = buildMaterialSet(playerFaceTextures, 'player', '#3d2909', 0.55);
  const snezhokMaterials = buildMaterialSet(snezhokFaceTextures, 'snezhok', '#000000', 0);

  return {
    geometry,
    hitGeometry,
    shadowGeometry,
    shadowMaterial,
    ringGeometry,
    playerNormalMaterials,
    playerHoverMaterials,
    playerSelectedMaterials,
    snezhokMaterials,
  };
}

/**
 * Instantiates a single tactile rounded 3D die using shared pre-compiled materials (zero runtime shader hitches).
 */
export function createDieBundle(
  pool: DisposablePool,
  shared: SharedDieAssets,
  owner: 'player' | 'snezhok',
  index: number
): DieMeshBundle {
  const initialMaterials =
    owner === 'player' ? shared.playerNormalMaterials : shared.snezhokMaterials;
  const mesh = new THREE.Mesh(shared.geometry, initialMaterials);

  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  pool.materials.push(hitMat);
  const hitMesh = new THREE.Mesh(shared.hitGeometry, hitMat);
  hitMesh.userData = { kind: 'die', owner, index };
  mesh.add(hitMesh);

  const shadowDisc = new THREE.Mesh(shared.shadowGeometry, shared.shadowMaterial);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = TABLE_FELT_Y + 0.008;

  const statusRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#fbbf24'),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  pool.materials.push(statusRingMat);
  const statusRing = new THREE.Mesh(shared.ringGeometry, statusRingMat);
  statusRing.rotation.x = -Math.PI / 2;
  statusRing.position.y = TABLE_FELT_Y + 0.014;

  return {
    mesh,
    hitMesh,
    shadowDisc,
    statusRing,
    statusRingMat,
  };
}
