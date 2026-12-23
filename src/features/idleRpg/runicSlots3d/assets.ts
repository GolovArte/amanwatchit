import * as THREE from 'three';
import { RUNIC_SLOT_SYMBOL_MAP } from '../../../idleRpg/castleSlots';
import type { RunicSlotSymbolId } from '../../../types';

/**
 * 10-slot repeating strip wrapped around each 3D cylindrical reel drum.
 * Each of the 5 runic symbols appears twice on opposite halves of the drum.
 */
export const REEL_DRUM_SLOTS: readonly RunicSlotSymbolId[] = [
  'sword',
  'potion',
  'chest',
  'skull',
  'rune',
  'sword',
  'potion',
  'chest',
  'skull',
  'rune',
];

export const REEL_SLOT_COUNT = REEL_DRUM_SLOTS.length;
export const REEL_SLOT_ANGLE = (Math.PI * 2) / REEL_SLOT_COUNT;
export const REEL_RADIUS = 0.78;
export const REEL_WIDTH = 0.78;
export const REEL_X_POSITIONS: readonly [number, number, number] = [-0.88, 0, 0.88];
export const REEL_CENTER_Y = 3.06;
export const REEL_CENTER_Z = 0.24;

export const MAX_PAYOUT_COINS = 42;

export interface DisposablePool {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  disposeAll: () => void;
}

export function createDisposablePool(): DisposablePool {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  return {
    geometries,
    materials,
    textures,
    trackGeo<T extends THREE.BufferGeometry>(g: T): T {
      geometries.push(g);
      return g;
    },
    trackMat<T extends THREE.Material>(m: T): T {
      materials.push(m);
      return m;
    },
    trackTex<T extends THREE.Texture>(t: T): T {
      textures.push(t);
      return t;
    },
    disposeAll() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
    },
  };
}

/**
 * Returns the canonical X-rotation angle (in radians) that places `slotIndex` dead-center on +Z front.
 */
export function getReelAngleForSlot(slotIndex: number): number {
  return -((slotIndex + 0.5) / REEL_SLOT_COUNT) * Math.PI * 2;
}

/**
 * Finds the two drum slot indices corresponding to a given RunicSlotSymbolId.
 */
export function getSlotsForSymbol(sym: RunicSlotSymbolId): number[] {
  const out: number[] = [];
  for (let i = 0; i < REEL_DRUM_SLOTS.length; i += 1) {
    if (REEL_DRUM_SLOTS[i] === sym) out.push(i);
  }
  return out;
}

function getSymbolGlyph(sym: RunicSlotSymbolId): string {
  switch (sym) {
    case 'rune':
      return 'ᚱ';
    case 'chest':
      return '◈';
    case 'potion':
      return '⚗';
    case 'sword':
      return '⚔';
    case 'skull':
      return '☠';
  }
}

/**
 * Procedural dark dwarven oak texture (albedo + subtle grain roughness/bump).
 */
function createOakWoodTexture(pool: DisposablePool, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#2a1b12');
  grad.addColorStop(0.5, '#3b2619');
  grad.addColorStop(1, '#24160e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Organic wood grain planks & knots
  for (let i = 0; i < 140; i += 1) {
    const x = (i / 140) * 512 + ((i * 37) % 13) - 6;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(18, 10, 6, 0.36)' : 'rgba(92, 58, 34, 0.16)';
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= 512; y += 32) {
      const wave = Math.sin(y * 0.025 + i * 0.7) * 5;
      ctx.lineTo(x + wave, y);
    }
    ctx.stroke();
  }

  // Plank seams
  ctx.strokeStyle = 'rgba(10, 6, 4, 0.52)';
  ctx.lineWidth = 2;
  for (let x = 128; x < 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const tex = pool.trackTex(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Procedural hammered dark dwarven iron belly plate with engraved golden runic border.
 */
function createBellyPlaqueTexture(pool: DisposablePool, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#201918');
  bg.addColorStop(0.5, '#171316');
  bg.addColorStop(1, '#110e10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle hammered dimples
  for (let i = 0; i < 280; i += 1) {
    const px = ((i * 73) % 500) + 6;
    const py = ((i * 41) % 244) + 6;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,160,0.03)' : 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(px, py, 3 + (i % 5), 0, Math.PI * 2);
    ctx.fill();
  }

  // Dwarven double brass border
  ctx.strokeStyle = '#c8973f';
  ctx.lineWidth = 5;
  ctx.strokeRect(16, 16, 480, 224);
  ctx.strokeStyle = 'rgba(245, 208, 118, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(26, 26, 460, 204);

  // Engraved paytable summary on the lower cast-iron cabinet plate
  ctx.fillStyle = '#f3d485';
  ctx.font = '700 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('КУЗНЯ УДАЧИ · ГНОМЬЯ КАЗНА', 256, 66);

  ctx.strokeStyle = 'rgba(212, 168, 83, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(64, 82);
  ctx.lineTo(448, 82);
  ctx.stroke();

  const rows = [
    ['ᚱ ᚱ ᚱ  РУНА КУЗНИ', '×35'],
    ['◈ ◈ ◈  СУНДУК', '×15'],
    ['⚗ ⚗ ⚗  ЗЕЛЬЕ', '×8'],
    ['⚔ ⚔ ⚔  МЕЧ', '×6'],
  ];
  ctx.font = '600 18px system-ui, sans-serif';
  rows.forEach(([label, mult], idx) => {
    const y = 118 + idx * 29;
    ctx.textAlign = 'left';
    ctx.fillStyle = idx === 0 ? '#fde047' : '#e4d7be';
    ctx.fillText(label, 78, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = idx === 0 ? '#fbbf24' : '#6ee7b7';
    ctx.fillText(mult, 434, y);
  });

  const tex = pool.trackTex(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Procedural backlit arched marquee header ("РУНИЧЕСКИЙ АВТОМАТ · ДО ×35").
 */
function createMarqueeTexture(pool: DisposablePool, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createRadialGradient(512, 170, 30, 512, 170, 520);
  bg.addColorStop(0, '#5a2b0d');
  bg.addColorStop(0.55, '#2b130a');
  bg.addColorStop(1, '#120908');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 320);

  // Subtle forge rays
  ctx.save();
  ctx.translate(512, 175);
  for (let i = 0; i < 16; i += 1) {
    ctx.rotate(Math.PI / 8);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.06)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-26, -340);
    ctx.lineTo(26, -340);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Ornate border
  ctx.strokeStyle = '#e5b856';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 988, 284);
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(30, 30, 964, 260);

  // Glowing side runes
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 72px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(251, 191, 36, 0.85)';
  ctx.shadowBlur = 18;
  ctx.fillText('ᚱ', 108, 165);
  ctx.fillText('ᚱ', 916, 165);

  // Main gilded title
  const textGrad = ctx.createLinearGradient(0, 72, 0, 192);
  textGrad.addColorStop(0, '#fff7cc');
  textGrad.addColorStop(0.5, '#f6c34d');
  textGrad.addColorStop(1, '#b97714');
  ctx.fillStyle = textGrad;
  ctx.font = '900 62px Georgia, serif';
  ctx.shadowColor = 'rgba(245, 158, 11, 0.65)';
  ctx.shadowBlur = 16;
  ctx.fillText('РУНИЧЕСКИЙ АВТОМАТ', 512, 132);

  // Subtitle
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 32px system-ui, sans-serif';
  ctx.fillText('ГНОМЬИ СЛОТЫ  ·  ДЖЕКПОТ ×35', 512, 224);

  const tex = pool.trackTex(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Builds a high-res vertical strip CanvasTexture for the 10-slot cylindrical reel drum.
 * Immediately renders rich procedural metallic medallions + upgrades asynchronously
 * with the real artwork PNG/JPGs as soon as they finish loading!
 */
function createReelStripTexture(
  pool: DisposablePool,
  maxAniso: number,
  onTextureUpdated: () => void
): THREE.CanvasTexture {
  const tileW = 384;
  const tileH = 384;
  const canvas = document.createElement('canvas');
  canvas.width = tileW;
  canvas.height = tileH * REEL_SLOT_COUNT;
  const ctx = canvas.getContext('2d')!;

  const loadedImages: Partial<Record<RunicSlotSymbolId, HTMLImageElement>> = {};

  const redraw = () => {
    // Rich warm cream/obsidian parchment drum base with beveled metallic bands
    for (let i = 0; i < REEL_SLOT_COUNT; i += 1) {
      const symId = REEL_DRUM_SLOTS[i];
      const meta = RUNIC_SLOT_SYMBOL_MAP[symId];
      const y0 = i * tileH;

      // Tile backdrop with subtle horizontal drum shading
      const tileBg = ctx.createLinearGradient(0, y0, tileW, y0);
      tileBg.addColorStop(0, '#120f17');
      tileBg.addColorStop(0.14, '#1e1924');
      tileBg.addColorStop(0.5, '#25202c');
      tileBg.addColorStop(0.86, '#1e1924');
      tileBg.addColorStop(1, '#120f17');
      ctx.fillStyle = tileBg;
      ctx.fillRect(0, y0, tileW, tileH);

      // Brass tile divider line top & bottom
      ctx.fillStyle = 'rgba(212, 168, 83, 0.35)';
      ctx.fillRect(0, y0, tileW, 4);
      ctx.fillRect(0, y0 + tileH - 4, tileW, 4);

      // Subtle inner radial glow tinted to symbol accent
      const glow = ctx.createRadialGradient(
        tileW / 2,
        y0 + tileH * 0.45,
        16,
        tileW / 2,
        y0 + tileH * 0.45,
        152
      );
      glow.addColorStop(0, `${meta.accentHex}38`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, y0, tileW, tileH);

      // Circular golden medallion frame
      const cx = tileW / 2;
      const cy = y0 + tileH * 0.44;
      const r = 128;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const img = loadedImages[symId];
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      } else {
        // Immediate rich fallback medallion while images decode
        const medBg = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
        medBg.addColorStop(0, '#2e2438');
        medBg.addColorStop(1, '#100d15');
        ctx.fillStyle = medBg;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        ctx.fillStyle = meta.accentHex;
        ctx.font = '700 120px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(getSymbolGlyph(symId), cx, cy + 6);
      }
      ctx.restore();

      // Double metallic brass ring around medallion
      ctx.strokeStyle = meta.accentHex;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 240, 195, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
      ctx.stroke();

      // Engraved label strip beneath medallion
      ctx.fillStyle = '#f3e5c3';
      ctx.font = '700 32px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 6;
      ctx.fillText(meta.shortLabel.toUpperCase(), cx, y0 + tileH - 34);
      ctx.shadowBlur = 0;
    }
  };

  redraw();

  const tex = pool.trackTex(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;

  // Load real symbol art once per unique symbol ID
  const uniqueIds: RunicSlotSymbolId[] = ['rune', 'chest', 'potion', 'sword', 'skull'];
  uniqueIds.forEach((id) => {
    const meta = RUNIC_SLOT_SYMBOL_MAP[id];
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      loadedImages[id] = img;
      redraw();
      tex.needsUpdate = true;
      onTextureUpdated();
    };
    img.src = meta.imageUrl;
  });

  return tex;
}

/**
 * Custom mathematically-aligned horizontal reel drum geometry around the X axis.
 * Front-center at angle a=0 sits at (0, 0, +R) with upright, non-mirrored UVs.
 */
function createReelDrumGeometry(
  radius: number,
  width: number,
  segments = 60
): THREE.BufferGeometry {
  const halfW = width / 2;
  const vertCount = (segments + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let s = 0; s <= segments; s += 1) {
    const frac = s / segments;
    const angle = frac * Math.PI * 2;
    const ny = -Math.sin(angle);
    const nz = Math.cos(angle);
    const py = radius * ny;
    const pz = radius * nz;
    const v = 1 - frac;

    const iL = s * 2;
    const iR = iL + 1;

    // Left edge (x = -halfW, u = 0)
    positions[iL * 3] = -halfW;
    positions[iL * 3 + 1] = py;
    positions[iL * 3 + 2] = pz;
    normals[iL * 3] = 0;
    normals[iL * 3 + 1] = ny;
    normals[iL * 3 + 2] = nz;
    uvs[iL * 2] = 0;
    uvs[iL * 2 + 1] = v;

    // Right edge (x = +halfW, u = 1)
    positions[iR * 3] = halfW;
    positions[iR * 3 + 1] = py;
    positions[iR * 3 + 2] = pz;
    normals[iR * 3] = 0;
    normals[iR * 3 + 1] = ny;
    normals[iR * 3 + 2] = nz;
    uvs[iR * 2] = 1;
    uvs[iR * 2 + 1] = v;

    if (s < segments) {
      const nL = (s + 1) * 2;
      const nR = nL + 1;
      // Outward counter-clockwise winding
      indices.push(iL, nL, iR);
      indices.push(iR, nL, nR);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Radial soft contact shadow texture grounded under the cabinet.
 */
function createContactShadowTexture(pool: DisposablePool): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 122);
  grad.addColorStop(0, 'rgba(0,0,0,0.88)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.48)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = pool.trackTex(new THREE.CanvasTexture(canvas));
  return tex;
}

export interface SlotMachineRig {
  root: THREE.Group;
  cabinetGroup: THREE.Group;
  reelMeshes: [THREE.Mesh, THREE.Mesh, THREE.Mesh];
  reelGlowLights: [THREE.PointLight, THREE.PointLight, THREE.PointLight];
  reelBorderMats: [
    THREE.MeshStandardMaterial,
    THREE.MeshStandardMaterial,
    THREE.MeshStandardMaterial,
  ];
  paylineMat: THREE.MeshStandardMaterial;
  marqueeMat: THREE.MeshStandardMaterial;
  marqueeBulbs: THREE.MeshStandardMaterial[];
  leverPivot: THREE.Group;
  leverHitMesh: THREE.Mesh;
  leverKnobMat: THREE.MeshPhysicalMaterial;
  spinButtonMesh: THREE.Mesh;
  spinButtonMat: THREE.MeshStandardMaterial;
  insertedCoinMesh: THREE.Mesh;
  payoutCoinsMesh: THREE.InstancedMesh;
}

/**
 * Assembles the complete multi-part composite 3D Dwarven Runic Slot Machine.
 */
export function createDwarvenSlotMachineRig(
  pool: DisposablePool,
  maxAniso: number,
  isSoftwareGl: boolean,
  onTextureUpdated: () => void
): SlotMachineRig {
  const root = new THREE.Group();
  const cabinetGroup = new THREE.Group();
  root.add(cabinetGroup);

  // Shared PBR Materials (distinct roughness & metalness contrast between adjacent surfaces)
  const oakTex = createOakWoodTexture(pool, maxAniso);
  const oakMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: oakTex,
      roughness: 0.72,
      metalness: 0.08,
    })
  );

  const darkIronMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x201d24,
      roughness: 0.56,
      metalness: 0.62,
    })
  );

  const brassMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a44a,
      roughness: 0.24,
      metalness: 0.92,
    })
  );

  const antiqueBronzeMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8b6226,
      roughness: 0.38,
      metalness: 0.85,
    })
  );

  const chromeMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6decb,
      roughness: 0.16,
      metalness: 0.96,
    })
  );

  const trayVelvetMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x261217,
      roughness: 0.9,
      metalness: 0.04,
    })
  );

  // 0. Tavern Floor Plinth + Contact Shadow (grounded at y = 0)
  const shadowGeo = pool.trackGeo(new THREE.PlaneGeometry(5.8, 4.4));
  const shadowMat = pool.trackMat(
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(pool),
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0.15, 0.01, 0.15);
  root.add(contactShadow);

  const floorGeo = pool.trackGeo(new THREE.CylinderGeometry(4.4, 4.6, 0.18, 40));
  const floorMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: oakTex,
      color: 0x5c402c,
      roughness: 0.84,
      metalness: 0.05,
    })
  );
  const floorPlinth = new THREE.Mesh(floorGeo, floorMat);
  floorPlinth.position.set(0, -0.09, 0.15);
  floorPlinth.receiveShadow = !isSoftwareGl;
  root.add(floorPlinth);

  // 1. Heavy Dwarven Pedestal Base & 4 Sculpted Bronze Feet (y: 0 -> 0.38)
  const footGeo = pool.trackGeo(new THREE.BoxGeometry(0.46, 0.2, 0.46));
  const footOffsets: readonly [number, number][] = [
    [-1.44, 0.88],
    [1.44, 0.88],
    [-1.44, -0.78],
    [1.44, -0.78],
  ];
  footOffsets.forEach(([fx, fz]) => {
    const foot = new THREE.Mesh(footGeo, antiqueBronzeMat);
    foot.position.set(fx, 0.1, fz);
    foot.castShadow = !isSoftwareGl;
    foot.receiveShadow = !isSoftwareGl;
    cabinetGroup.add(foot);
  });

  const plinthGeo = pool.trackGeo(new THREE.BoxGeometry(3.46, 0.24, 2.26));
  const plinth = new THREE.Mesh(plinthGeo, darkIronMat);
  plinth.position.set(0, 0.28, 0.05);
  plinth.castShadow = !isSoftwareGl;
  plinth.receiveShadow = !isSoftwareGl;
  cabinetGroup.add(plinth);

  const plinthTrimGeo = pool.trackGeo(new THREE.BoxGeometry(3.52, 0.08, 2.32));
  const plinthTrim = new THREE.Mesh(plinthTrimGeo, brassMat);
  plinthTrim.position.set(0, 0.41, 0.05);
  cabinetGroup.add(plinthTrim);

  // 2. Lower Cabinet Belly + Engraved Cast-Iron Paytable Plaque (y: 0.44 -> 1.72)
  const lowerBodyGeo = pool.trackGeo(new THREE.BoxGeometry(3.26, 1.32, 1.98));
  const lowerBody = new THREE.Mesh(lowerBodyGeo, oakMat);
  lowerBody.position.set(0, 1.1, 0.0);
  lowerBody.castShadow = !isSoftwareGl;
  lowerBody.receiveShadow = !isSoftwareGl;
  cabinetGroup.add(lowerBody);

  // Engraved paytable front panel (sits between coin tray and control shelf)
  const bellyPlaqueGeo = pool.trackGeo(new THREE.BoxGeometry(2.58, 0.66, 0.06));
  const bellyPlaqueMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: createBellyPlaqueTexture(pool, maxAniso),
      roughness: 0.48,
      metalness: 0.4,
    })
  );
  const bellyPlaque = new THREE.Mesh(bellyPlaqueGeo, bellyPlaqueMat);
  bellyPlaque.position.set(0, 1.38, 0.99);
  cabinetGroup.add(bellyPlaque);

  // 3. Protruding Brass Coin Catch Tray & Chute (y: 0.46 -> 1.06, front z: +1.36)
  const trayFloorGeo = pool.trackGeo(new THREE.BoxGeometry(2.44, 0.08, 0.64));
  const trayFloor = new THREE.Mesh(trayFloorGeo, trayVelvetMat);
  trayFloor.position.set(0, 0.56, 1.18);
  trayFloor.receiveShadow = !isSoftwareGl;
  cabinetGroup.add(trayFloor);

  const trayLipFrontGeo = pool.trackGeo(new THREE.BoxGeometry(2.56, 0.24, 0.1));
  const trayLipFront = new THREE.Mesh(trayLipFrontGeo, brassMat);
  trayLipFront.position.set(0, 0.64, 1.48);
  trayLipFront.rotation.x = 0.22;
  cabinetGroup.add(trayLipFront);

  const traySideGeo = pool.trackGeo(new THREE.BoxGeometry(0.1, 0.28, 0.62));
  [-1.24, 1.24].forEach((sx) => {
    const side = new THREE.Mesh(traySideGeo, brassMat);
    side.position.set(sx, 0.66, 1.2);
    cabinetGroup.add(side);
  });

  // Coin chute dark mouth opening
  const chuteHoleGeo = pool.trackGeo(new THREE.BoxGeometry(0.92, 0.22, 0.12));
  const chuteHoleMat = pool.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x070609, roughness: 0.95, metalness: 0.1 })
  );
  const chuteHole = new THREE.Mesh(chuteHoleGeo, chuteHoleMat);
  chuteHole.position.set(0, 0.88, 0.96);
  cabinetGroup.add(chuteHole);

  const chuteHoodGeo = pool.trackGeo(new THREE.BoxGeometry(1.06, 0.12, 0.22));
  const chuteHood = new THREE.Mesh(chuteHoodGeo, antiqueBronzeMat);
  chuteHood.position.set(0, 0.99, 1.02);
  chuteHood.rotation.x = 0.25;
  cabinetGroup.add(chuteHood);

  // 4. Sloped Control Deck Shelf + Interactive 3D Push Button & Coin Slot (y: 1.72 -> 2.08)
  const deckGeo = pool.trackGeo(new THREE.BoxGeometry(3.38, 0.26, 0.92));
  const deckMesh = new THREE.Mesh(deckGeo, oakMat);
  deckMesh.position.set(0, 1.84, 1.06);
  deckMesh.rotation.x = 0.22;
  deckMesh.castShadow = !isSoftwareGl;
  deckMesh.receiveShadow = !isSoftwareGl;
  cabinetGroup.add(deckMesh);

  const deckBrassLipGeo = pool.trackGeo(new THREE.BoxGeometry(3.44, 0.08, 0.1));
  const deckBrassLip = new THREE.Mesh(deckBrassLipGeo, brassMat);
  deckBrassLip.position.set(0, 1.78, 1.52);
  cabinetGroup.add(deckBrassLip);

  // Center glowing 3D physical SPIN button on the control shelf
  const btnBezelGeo = pool.trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.08, 24));
  const btnBezel = new THREE.Mesh(btnBezelGeo, brassMat);
  btnBezel.position.set(0, 1.96, 1.18);
  btnBezel.rotation.x = 0.22;
  cabinetGroup.add(btnBezel);

  const spinButtonGeo = pool.trackGeo(new THREE.CylinderGeometry(0.19, 0.21, 0.11, 24));
  const spinButtonMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd93829,
      emissive: 0x991b1b,
      emissiveIntensity: 0.7,
      roughness: 0.24,
      metalness: 0.18,
    })
  );
  const spinButtonMesh = new THREE.Mesh(spinButtonGeo, spinButtonMat);
  spinButtonMesh.position.set(0, 2.01, 1.19);
  spinButtonMesh.rotation.x = 0.22;
  cabinetGroup.add(spinButtonMesh);

  // Flanking decorative brass deck buttons (bet toggles aesthetic)
  const miniBtnGeo = pool.trackGeo(new THREE.BoxGeometry(0.26, 0.07, 0.18));
  const miniBtnMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2d1c,
      emissive: 0xd4a853,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.7,
    })
  );
  [-0.92, -0.56, 0.56].forEach((bx) => {
    const mb = new THREE.Mesh(miniBtnGeo, miniBtnMat);
    mb.position.set(bx, 1.97, 1.18);
    mb.rotation.x = 0.22;
    cabinetGroup.add(mb);
  });

  // Brass Coin Slot plate on right side of deck + animated inserted gold coin
  const coinSlotPlateGeo = pool.trackGeo(new THREE.BoxGeometry(0.32, 0.09, 0.32));
  const coinSlotPlate = new THREE.Mesh(coinSlotPlateGeo, brassMat);
  coinSlotPlate.position.set(1.12, 1.98, 1.14);
  coinSlotPlate.rotation.x = 0.22;
  cabinetGroup.add(coinSlotPlate);

  const coinSlitGeo = pool.trackGeo(new THREE.BoxGeometry(0.05, 0.06, 0.18));
  const coinSlit = new THREE.Mesh(coinSlitGeo, chuteHoleMat);
  coinSlit.position.set(1.12, 2.02, 1.15);
  coinSlit.rotation.x = 0.22;
  cabinetGroup.add(coinSlit);

  const goldCoinGeo = pool.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.028, 18));
  const goldCoinMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf7c948,
      emissive: 0x6b4506,
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.96,
    })
  );
  const insertedCoinMesh = new THREE.Mesh(goldCoinGeo, goldCoinMat);
  insertedCoinMesh.rotation.z = Math.PI / 2;
  insertedCoinMesh.position.set(1.12, 2.26, 1.15);
  insertedCoinMesh.visible = false;
  cabinetGroup.add(insertedCoinMesh);

  // 5. Main Upper Reel Housing Chassis (y: 1.98 -> 4.24)
  // Left & right thick oak side cheeks (leaving center hollow for the 3 recessed 3D drums!)
  const cheekGeo = pool.trackGeo(new THREE.BoxGeometry(0.32, 2.26, 2.0));
  [-1.5, 1.5].forEach((cx) => {
    const cheek = new THREE.Mesh(cheekGeo, oakMat);
    cheek.position.set(cx, 3.1, 0.0);
    cheek.castShadow = !isSoftwareGl;
    cheek.receiveShadow = !isSoftwareGl;
    cabinetGroup.add(cheek);
  });

  // Back wall behind the 3 drums
  const backWallGeo = pool.trackGeo(new THREE.BoxGeometry(2.8, 2.26, 0.34));
  const backWall = new THREE.Mesh(backWallGeo, darkIronMat);
  backWall.position.set(0, 3.1, -0.82);
  cabinetGroup.add(backWall);

  // Upper & lower horizontal cross-beams framing the reel bay
  const beamGeo = pool.trackGeo(new THREE.BoxGeometry(3.26, 0.26, 1.96));
  const topBeam = new THREE.Mesh(beamGeo, oakMat);
  topBeam.position.set(0, 4.12, 0.02);
  cabinetGroup.add(topBeam);

  const botBeam = new THREE.Mesh(beamGeo, oakMat);
  botBeam.position.set(0, 2.08, 0.02);
  cabinetGroup.add(botBeam);

  // Vertical brushed-brass corner pillars (front left & front right)
  const pillarGeo = pool.trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 3.84, 16));
  [-1.62, 1.62].forEach((px) => {
    const pillar = new THREE.Mesh(pillarGeo, brassMat);
    pillar.position.set(px, 2.34, 0.98);
    pillar.castShadow = !isSoftwareGl;
    cabinetGroup.add(pillar);
  });

  // Ornate brass bezel frame surrounding the 3-reel window
  const bezelTopBotGeo = pool.trackGeo(new THREE.BoxGeometry(3.04, 0.15, 0.2));
  const bezelTop = new THREE.Mesh(bezelTopBotGeo, brassMat);
  bezelTop.position.set(0, 3.98, 1.02);
  cabinetGroup.add(bezelTop);

  const bezelBot = new THREE.Mesh(bezelTopBotGeo, brassMat);
  bezelBot.position.set(0, 2.18, 1.02);
  cabinetGroup.add(bezelBot);

  const bezelSideGeo = pool.trackGeo(new THREE.BoxGeometry(0.14, 1.94, 0.2));
  [-1.45, 1.45].forEach((bx) => {
    const side = new THREE.Mesh(bezelSideGeo, brassMat);
    side.position.set(bx, 3.08, 1.02);
    cabinetGroup.add(side);
  });

  // Vertical brass separator bars between reels 0|1 and 1|2
  const dividerGeo = pool.trackGeo(new THREE.BoxGeometry(0.08, 1.72, 0.24));
  [-0.44, 0.44].forEach((dx) => {
    const div = new THREE.Mesh(dividerGeo, antiqueBronzeMat);
    div.position.set(dx, 3.08, 0.95);
    cabinetGroup.add(div);
  });

  // 6. Three 3D Rotating Cylindrical Reel Drums + Individual Accent Frames & Bay Lights
  const reelStripTex = createReelStripTexture(pool, maxAniso, onTextureUpdated);
  const drumGeo = pool.trackGeo(createReelDrumGeometry(REEL_RADIUS, REEL_WIDTH, 60));
  const capGeo = pool.trackGeo(new THREE.CylinderGeometry(REEL_RADIUS - 0.01, REEL_RADIUS - 0.01, REEL_WIDTH - 0.02, 24));
  capGeo.rotateZ(Math.PI / 2);

  // Steel central drive shaft running through all 3 drums
  const axleGeo = pool.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.9, 16));
  axleGeo.rotateZ(Math.PI / 2);
  const axleMesh = new THREE.Mesh(axleGeo, chromeMat);
  axleMesh.position.set(0, REEL_CENTER_Y, REEL_CENTER_Z);
  cabinetGroup.add(axleMesh);

  const reelMeshes: THREE.Mesh[] = [];
  const reelGlowLights: THREE.PointLight[] = [];
  const reelBorderMats: THREE.MeshStandardMaterial[] = [];

  REEL_X_POSITIONS.forEach((rx) => {
    const reelMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: reelStripTex,
        roughness: 0.34,
        metalness: 0.14,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
      })
    );
    const drumMesh = new THREE.Mesh(drumGeo, reelMat);
    drumMesh.position.set(rx, REEL_CENTER_Y, REEL_CENTER_Z);
    drumMesh.castShadow = !isSoftwareGl;
    drumMesh.receiveShadow = !isSoftwareGl;

    // Solid metallic inner core cap so reel sides look machined from bronze
    const coreCap = new THREE.Mesh(capGeo, antiqueBronzeMat);
    drumMesh.add(coreCap);

    cabinetGroup.add(drumMesh);
    reelMeshes.push(drumMesh);

    // Subtle emissive highlight strip above & below each individual reel bay
    const borderMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6e5428,
        emissive: 0xfbbf24,
        emissiveIntensity: 0.12,
        roughness: 0.3,
        metalness: 0.75,
      })
    );
    reelBorderMats.push(borderMat);

    const barGeo = pool.trackGeo(new THREE.BoxGeometry(0.76, 0.045, 0.06));
    const topStrip = new THREE.Mesh(barGeo, borderMat);
    topStrip.position.set(rx, 3.88, 1.06);
    cabinetGroup.add(topStrip);

    const botStrip = new THREE.Mesh(barGeo, borderMat);
    botStrip.position.set(rx, 2.28, 1.06);
    cabinetGroup.add(botStrip);

    // Individual point light illuminating each drum face (brightens on win / anticipation!)
    const light = new THREE.PointLight(0xffdf9a, 1.15, 2.6, 2);
    light.position.set(rx, REEL_CENTER_Y + 0.12, 1.38);
    cabinetGroup.add(light);
    reelGlowLights.push(light);
  });

  // Left & Right Golden Center Payline Pointer Wedges
  const pointerGeo = pool.trackGeo(new THREE.ConeGeometry(0.13, 0.24, 4));
  const leftPtr = new THREE.Mesh(pointerGeo, brassMat);
  leftPtr.rotation.z = -Math.PI / 2;
  leftPtr.position.set(-1.35, REEL_CENTER_Y, 1.13);
  cabinetGroup.add(leftPtr);

  const rightPtr = new THREE.Mesh(pointerGeo, brassMat);
  rightPtr.rotation.z = Math.PI / 2;
  rightPtr.position.set(1.35, REEL_CENTER_Y, 1.13);
  cabinetGroup.add(rightPtr);

  // Subtle glowing center payline beam across window
  const paylineGeo = pool.trackGeo(new THREE.BoxGeometry(2.68, 0.022, 0.015));
  const paylineMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  const paylineMesh = new THREE.Mesh(paylineGeo, paylineMat);
  paylineMesh.position.set(0, REEL_CENTER_Y, 1.09);
  paylineMesh.renderOrder = 3;
  cabinetGroup.add(paylineMesh);

  // Protective Front Curved/Flat Glass Pane over the reel bay (depthWrite: false so drums stay sharp!)
  const glassGeo = pool.trackGeo(new THREE.PlaneGeometry(2.78, 1.68));
  const glassMat = pool.trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xfff8e6,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.13,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      depthWrite: false,
    })
  );
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.set(0, 3.08, 1.11);
  glassMesh.renderOrder = 4;
  cabinetGroup.add(glassMesh);

  // 7. Arched Dwarven Crown / Backlit Marquee Header + 13 Chasing Bulbs (y: 4.22 -> 5.32)
  const archShape = new THREE.Shape();
  archShape.moveTo(-1.62, 0);
  archShape.lineTo(1.62, 0);
  archShape.lineTo(1.62, 0.56);
  archShape.quadraticCurveTo(1.62, 1.08, 0, 1.12);
  archShape.quadraticCurveTo(-1.62, 1.08, -1.62, 0.56);
  archShape.closePath();

  const archGeo = pool.trackGeo(
    new THREE.ExtrudeGeometry(archShape, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 3,
    })
  );
  archGeo.translate(0, 0, -0.78);
  const crownMesh = new THREE.Mesh(archGeo, darkIronMat);
  crownMesh.position.set(0, 4.22, 0.02);
  crownMesh.castShadow = !isSoftwareGl;
  cabinetGroup.add(crownMesh);

  // Glowing backlit marquee sign plate on the front of the crown
  const marqueeGeo = pool.trackGeo(new THREE.PlaneGeometry(2.74, 0.78));
  const marqueeTex = createMarqueeTexture(pool, maxAniso);
  const marqueeMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: marqueeTex,
      emissiveMap: marqueeTex,
      emissive: new THREE.Color(0xffdfa0),
      emissiveIntensity: 0.58,
      roughness: 0.28,
      metalness: 0.12,
    })
  );
  const marqueeMesh = new THREE.Mesh(marqueeGeo, marqueeMat);
  marqueeMesh.position.set(0, 4.66, 0.87);
  cabinetGroup.add(marqueeMesh);

  // 13 Chasing Marquee Bulbs arcing across the crown rim
  const bulbGeo = pool.trackGeo(new THREE.SphereGeometry(0.068, 12, 10));
  const bulbSocketGeo = pool.trackGeo(new THREE.CylinderGeometry(0.075, 0.085, 0.05, 10));
  bulbSocketGeo.rotateX(Math.PI / 2);
  const marqueeBulbs: THREE.MeshStandardMaterial[] = [];
  const bulbCount = 13;
  for (let i = 0; i < bulbCount; i += 1) {
    const t = i / (bulbCount - 1); // 0 -> 1
    const bx = -1.48 + t * 2.96;
    const archCurve = 1 - Math.pow((t - 0.5) * 2, 2);
    const by = 4.34 + 0.36 + archCurve * 0.56;
    const socket = new THREE.Mesh(bulbSocketGeo, brassMat);
    socket.position.set(bx, by, 0.87);
    cabinetGroup.add(socket);

    const bMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff3c4,
        emissive: new THREE.Color(0xfbbf24),
        emissiveIntensity: 0.9,
        roughness: 0.15,
        metalness: 0.1,
      })
    );
    marqueeBulbs.push(bMat);
    const bulb = new THREE.Mesh(bulbGeo, bMat);
    bulb.position.set(bx, by, 0.91);
    cabinetGroup.add(bulb);
  }

  // Top sculpted brass finial medallion on apex of crown
  const finialRingGeo = pool.trackGeo(new THREE.TorusGeometry(0.18, 0.045, 12, 24));
  const finialRing = new THREE.Mesh(finialRingGeo, brassMat);
  finialRing.position.set(0, 5.44, 0.65);
  cabinetGroup.add(finialRing);

  const finialGemGeo = pool.trackGeo(new THREE.OctahedronGeometry(0.13, 0));
  const finialGemMat = pool.trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xb45309,
      emissiveIntensity: 0.8,
      roughness: 0.12,
      metalness: 0.1,
      clearcoat: 1.0,
    })
  );
  const finialGem = new THREE.Mesh(finialGemGeo, finialGemMat);
  finialGem.position.set(0, 5.44, 0.65);
  cabinetGroup.add(finialGem);

  // 8. Instanced Brass Rivets along cabinet pillars & borders (40 rivets in 1 draw call!)
  const rivetPositions: [number, number, number][] = [];
  for (let i = 0; i < 8; i += 1) {
    const ry = 0.65 + i * 0.48;
    rivetPositions.push([-1.52, ry, 1.02], [1.52, ry, 1.02]);
  }
  for (let i = 0; i < 6; i += 1) {
    const rx = -1.25 + i * 0.5;
    rivetPositions.push([rx, 4.08, 1.08], [rx, 2.08, 1.08], [rx, 0.42, 1.18]);
  }
  const rivetGeo = pool.trackGeo(new THREE.SphereGeometry(0.036, 8, 8));
  const rivetInst = new THREE.InstancedMesh(rivetGeo, brassMat, rivetPositions.length);
  const dummy = new THREE.Object3D();
  rivetPositions.forEach(([x, y, z], idx) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(1, 1, 0.55);
    dummy.updateMatrix();
    rivetInst.setMatrixAt(idx, dummy.matrix);
  });
  rivetInst.instanceMatrix.needsUpdate = true;
  rivetInst.computeBoundingSphere();
  cabinetGroup.add(rivetInst);

  // 9. Right-Side Tactile Mechanical 3D Pull-Lever Assembly
  const leverHousingGeo = pool.trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 0.28, 22));
  leverHousingGeo.rotateZ(Math.PI / 2);
  const leverHousing = new THREE.Mesh(leverHousingGeo, antiqueBronzeMat);
  leverHousing.position.set(1.74, 2.48, 0.12);
  leverHousing.castShadow = !isSoftwareGl;
  cabinetGroup.add(leverHousing);

  const leverCapGeo = pool.trackGeo(new THREE.CylinderGeometry(0.2, 0.24, 0.16, 18));
  leverCapGeo.rotateZ(Math.PI / 2);
  const leverCap = new THREE.Mesh(leverCapGeo, brassMat);
  leverCap.position.set(1.9, 2.48, 0.12);
  cabinetGroup.add(leverCap);

  // Pivot group rotates around X (0 = upright, +1.35 rad = fully pulled forward/down)
  const leverPivot = new THREE.Group();
  leverPivot.position.set(1.96, 2.48, 0.12);
  cabinetGroup.add(leverPivot);

  // Swept curved chrome shaft using TubeGeometry
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.24, 0.08, 0.06),
    new THREE.Vector3(0.32, 0.56, 0.12),
    new THREE.Vector3(0.34, 1.38, 0.14),
    new THREE.Vector3(0.34, 1.76, 0.14),
  ]);
  const armGeo = pool.trackGeo(new THREE.TubeGeometry(armCurve, 24, 0.062, 12, false));
  const armMesh = new THREE.Mesh(armGeo, chromeMat);
  armMesh.castShadow = !isSoftwareGl;
  leverPivot.add(armMesh);

  // Brass collar beneath the ruby handle knob
  const collarGeo = pool.trackGeo(new THREE.CylinderGeometry(0.11, 0.08, 0.14, 16));
  const collar = new THREE.Mesh(collarGeo, brassMat);
  collar.position.set(0.34, 1.66, 0.14);
  leverPivot.add(collar);

  // Large glossy Crimson Ruby Knob
  const knobGeo = pool.trackGeo(new THREE.SphereGeometry(0.24, 24, 20));
  const leverKnobMat = pool.trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );
  const knobMesh = new THREE.Mesh(knobGeo, leverKnobMat);
  knobMesh.position.set(0.34, 1.88, 0.14);
  knobMesh.castShadow = !isSoftwareGl;
  leverPivot.add(knobMesh);

  // Invisible generous raycast proxy collider wrapping the lever arm & knob for effortless drag/click
  const leverHitGeo = pool.trackGeo(new THREE.CylinderGeometry(0.46, 0.42, 2.3, 10));
  const leverHitMat = pool.trackMat(
    new THREE.MeshBasicMaterial({ visible: false })
  );
  const leverHitMesh = new THREE.Mesh(leverHitGeo, leverHitMat);
  leverHitMesh.position.set(0.3, 1.05, 0.14);
  leverPivot.add(leverHitMesh);

  // 10. Instanced 3D Payout Coins Shower (starts hidden off-screen, pours into tray on win!)
  const payoutCoinsMesh = new THREE.InstancedMesh(goldCoinGeo, goldCoinMat, MAX_PAYOUT_COINS);
  payoutCoinsMesh.frustumCulled = false;
  dummy.position.set(0, -10, 0);
  dummy.scale.set(0, 0, 0);
  dummy.updateMatrix();
  for (let i = 0; i < MAX_PAYOUT_COINS; i += 1) {
    payoutCoinsMesh.setMatrixAt(i, dummy.matrix);
  }
  payoutCoinsMesh.instanceMatrix.needsUpdate = true;
  cabinetGroup.add(payoutCoinsMesh);

  return {
    root,
    cabinetGroup,
    reelMeshes: reelMeshes as [THREE.Mesh, THREE.Mesh, THREE.Mesh],
    reelGlowLights: reelGlowLights as [THREE.PointLight, THREE.PointLight, THREE.PointLight],
    reelBorderMats: reelBorderMats as [
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
    ],
    paylineMat,
    marqueeMat,
    marqueeBulbs,
    leverPivot,
    leverHitMesh,
    leverKnobMat,
    spinButtonMesh,
    spinButtonMat,
    insertedCoinMesh,
    payoutCoinsMesh,
  };
}
