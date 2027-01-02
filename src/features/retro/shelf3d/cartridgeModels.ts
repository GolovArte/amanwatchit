import * as THREE from 'three';
import type { EmulatorCore, RetroGameEntry } from '../emulatorConfig';
import {
  getCachedCartridgeGlbTemplate,
  GLB_CARTRIDGE_CORES,
  isGlbCartridgeCore,
  type GlbCartridgeTemplate,
} from './dracoGltfLoader';
import {
  CONSOLE_THEMES,
  createCpsEndLabelTexture,
  createFallbackLabelTexture,
  createFallbackSpineTexture,
  createSaturnSpineCardTexture,
  getMediaVisualKey,
  hasSpineCover,
  type MediaVisualKey,
} from './textures';

export interface CartridgeRig {
  gameId: string;
  core: EmulatorCore;
  visualKey: MediaVisualKey;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  spineWidth: number;
  height: number;
  depth: number;
  setFrontCoverTexture: (texture: THREE.Texture) => void;
  setSpineTexture: (texture: THREE.Texture) => void;
  applyGlbTemplate: (template: GlbCartridgeTemplate) => void;
  setHighlighted: (highlighted: boolean) => void;
  setCastShadow: (enabled: boolean) => void;
  setDimmed: (dimFactor: number) => void;
  dispose: () => void;
}

interface CoreDimensions {
  spineWidth: number;
  height: number;
  depth: number;
}

interface CoreMaterialPair {
  shell: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  stripe?: THREE.MeshStandardMaterial;
  disc?: THREE.MeshStandardMaterial;
  glass?: THREE.Material;
  rail?: THREE.MeshStandardMaterial;
}

interface CorePoolEntry {
  dims: CoreDimensions;
  geometries: Record<string, THREE.BufferGeometry>;
  shelfMats: CoreMaterialPair;
  activeMats: CoreMaterialPair;
  fallbackSpineTex: THREE.CanvasTexture | null;
}

interface SwappableMeshBinding {
  mesh: THREE.Mesh;
  shelfMat: THREE.Material;
  activeMat: THREE.Material;
}

interface DimmableEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
}

export interface CartridgeResourcePool {
  readonly isSoftwareGl: boolean;
  readonly maxAnisotropy: number;
  readonly clippingPlanes: THREE.Plane[] | null;
  readonly hitMat: THREE.MeshBasicMaterial;
  readonly shelfDarkMat: THREE.MeshStandardMaterial;
  readonly activeDarkMat: THREE.MeshStandardMaterial;
  getCorePool: (key: MediaVisualKey) => CorePoolEntry;
  setShelfDim: (dimFactor: number) => void;
  dispose: () => void;
}

function createExtrudedSideProfile(
  shape: THREE.Shape,
  thicknessX: number,
  bevelSize: number,
  bevelThickness: number
): THREE.ExtrudeGeometry {
  const innerDepth = Math.max(0.02, thicknessX - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
    curveSegments: 14,
  });
  // Center extrusion along local Z, then rotate +90deg around Y so:
  // extrusion thickness runs along X, shape X runs along -Z, shape Y runs along +Y.
  geo.translate(0, 0, -innerDepth / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

function buildCoreGeometryKit(core: MediaVisualKey): {
  dims: CoreDimensions;
  geometries: Record<string, THREE.BufferGeometry>;
} {
  switch (core) {
    case 'nes': {
      const spineWidth = 0.26;
      const height = 1.92;
      const depth = 1.75;
      const lowerH = 0.26;
      const upperH = height - lowerH;
      const columnW = 0.42;
      const labelW = 1.06;
      const labelH = 1.38;

      const arrow = new THREE.ConeGeometry(0.075, 0.09, 3);
      arrow.rotateZ(Math.PI);
      arrow.rotateY(Math.PI / 2);

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          main: new THREE.BoxGeometry(spineWidth, upperH, depth),
          base: new THREE.BoxGeometry(spineWidth * 0.9, lowerH, depth * 0.84),
          pcb: new THREE.BoxGeometry(spineWidth * 0.42, 0.04, depth * 0.68),
          columnBack: new THREE.BoxGeometry(0.03, height - 0.36, columnW),
          rib: new THREE.BoxGeometry(0.026, 0.055, columnW - 0.05),
          bezel: new THREE.BoxGeometry(0.014, labelH + 0.024, labelW + 0.024),
          frontPlane: new THREE.PlaneGeometry(labelW, labelH),
          wrapTop: new THREE.BoxGeometry(spineWidth * 0.72, 0.012, labelW),
          arrow,
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.82, upperH - 0.14),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'snes': {
      const spineWidth = 0.34;
      const height = 1.32;
      const depth = 2.02;
      const halfZ = depth / 2;
      const r = 0.14;
      const shape = new THREE.Shape();
      shape.moveTo(-halfZ + 0.06, 0.04);
      shape.lineTo(halfZ - 0.06, 0.04);
      shape.lineTo(halfZ - 0.04, height - r - 0.08);
      shape.quadraticCurveTo(halfZ - 0.04, height - 0.06, halfZ - r - 0.12, height - 0.04);
      shape.quadraticCurveTo(0, height + 0.04, -halfZ + r + 0.12, height - 0.04);
      shape.quadraticCurveTo(-halfZ + 0.04, height - 0.06, -halfZ + 0.04, height - r - 0.08);
      shape.closePath();

      const labelW = 1.46;
      const labelH = 0.76;

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          body: createExtrudedSideProfile(shape, spineWidth, 0.035, 0.035),
          connector: new THREE.BoxGeometry(spineWidth * 0.72, 0.06, depth * 0.78),
          shoulder: new THREE.BoxGeometry(0.035, height - 0.24, 0.18),
          frame: new THREE.BoxGeometry(0.014, labelH + 0.028, labelW + 0.028),
          frontPlane: new THREE.PlaneGeometry(labelW, labelH),
          groove: new THREE.BoxGeometry(0.025, 0.12, 0.36),
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.76, height - 0.22),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'segaMD': {
      const spineWidth = 0.34;
      const height = 1.74;
      const depth = 1.56;
      const halfZ = depth / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-halfZ + 0.08, 0.03);
      shape.lineTo(halfZ - 0.08, 0.03);
      shape.lineTo(halfZ - 0.05, 0.38);
      shape.lineTo(halfZ - 0.03, height - 0.24);
      shape.quadraticCurveTo(halfZ - 0.03, height - 0.05, halfZ - 0.26, height - 0.02);
      shape.quadraticCurveTo(0, height + 0.05, -halfZ + 0.26, height - 0.02);
      shape.quadraticCurveTo(-halfZ + 0.03, height - 0.05, -halfZ + 0.03, height - 0.24);
      shape.lineTo(-halfZ + 0.05, 0.38);
      shape.closePath();

      const labelW = 1.06;
      const labelH = 1.42;

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          body: createExtrudedSideProfile(shape, spineWidth, 0.03, 0.032),
          grip: new THREE.BoxGeometry(spineWidth * 0.7, 0.035, 0.03),
          bezel: new THREE.BoxGeometry(0.014, labelH + 0.026, labelW + 0.026),
          frontPlane: new THREE.PlaneGeometry(labelW, labelH),
          stripe: new THREE.BoxGeometry(spineWidth * 0.56, 0.018, labelW * 0.92),
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.76, height - 0.34),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'gb': {
      const spineWidth = 0.24;
      const height = 1.26;
      const depth = 1.12;
      const halfZ = depth / 2;
      const notch = 0.18;
      const shape = new THREE.Shape();
      shape.moveTo(-halfZ + 0.03, 0.02);
      shape.lineTo(halfZ - 0.03, 0.02);
      shape.lineTo(halfZ - 0.03, height - notch);
      shape.lineTo(halfZ - notch, height - 0.02);
      shape.lineTo(-halfZ + 0.03, height - 0.02);
      shape.closePath();

      const labelW = 0.84;
      const labelH = 0.78;
      const arrow = new THREE.ConeGeometry(0.055, 0.065, 3);
      arrow.rotateZ(Math.PI);
      arrow.rotateY(Math.PI / 2);

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          body: createExtrudedSideProfile(shape, spineWidth, 0.022, 0.024),
          grip: new THREE.BoxGeometry(0.016, 0.022, depth - 0.22),
          header: new THREE.BoxGeometry(0.016, 0.095, depth * 0.64),
          frame: new THREE.BoxGeometry(0.012, labelH + 0.022, labelW + 0.022),
          frontPlane: new THREE.PlaneGeometry(labelW, labelH),
          arrow,
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.78, height - 0.16),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'gba': {
      const bodySpineW = 0.22;
      const spineWidth = bodySpineW + 0.04;
      const height = 1.0;
      const depth = 1.38;
      const halfZ = depth / 2;
      const baseHalfW = halfZ - 0.08;
      const shape = new THREE.Shape();
      shape.moveTo(-baseHalfW, 0.02);
      shape.lineTo(baseHalfW, 0.02);
      shape.lineTo(baseHalfW, height - 0.2);
      shape.lineTo(halfZ - 0.02, height - 0.16);
      shape.lineTo(halfZ - 0.02, height - 0.04);
      shape.quadraticCurveTo(0, height + 0.02, -halfZ + 0.02, height - 0.04);
      shape.lineTo(-halfZ + 0.02, height - 0.16);
      shape.lineTo(-baseHalfW, height - 0.2);
      shape.closePath();

      const labelW = 1.1;
      const labelH = 0.7;

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          body: createExtrudedSideProfile(shape, bodySpineW, 0.02, 0.022),
          gripLip: new THREE.BoxGeometry(bodySpineW + 0.045, 0.14, depth - 0.02),
          frame: new THREE.BoxGeometry(0.012, labelH + 0.024, labelW + 0.024),
          frontPlane: new THREE.PlaneGeometry(labelW, labelH),
          spinePlane: new THREE.PlaneGeometry(bodySpineW * 0.78, height - 0.18),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'n64': {
      // Classic Nintendo 64 cartridge: wide cool-gray body, subtle top beveled slope & arched crest,
      // recessed bottom connector notch, vertical front sticker, and narrow titled spine.
      const spineWidth = 0.3;
      const height = 1.6;
      const depth = 2.04;
      const halfZ = depth / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-halfZ + 0.14, 0.03);
      shape.lineTo(halfZ - 0.14, 0.03);
      shape.lineTo(halfZ - 0.11, 0.14);
      shape.lineTo(halfZ - 0.04, 0.16);
      shape.lineTo(halfZ - 0.04, height - 0.24);
      // Characteristic N64 beveled upper shoulders sloping gently into a softly curved crown
      shape.quadraticCurveTo(halfZ - 0.04, height - 0.07, halfZ - 0.26, height - 0.02);
      shape.quadraticCurveTo(0, height + 0.035, -halfZ + 0.26, height - 0.02);
      shape.quadraticCurveTo(-halfZ + 0.04, height - 0.07, -halfZ + 0.04, height - 0.24);
      shape.lineTo(-halfZ + 0.04, 0.16);
      shape.lineTo(-halfZ + 0.11, 0.14);
      shape.closePath();

      const labelW = 1.08;
      const labelH = 1.24;

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          body: createExtrudedSideProfile(shape, spineWidth, 0.032, 0.032),
          connector: new THREE.BoxGeometry(spineWidth * 0.62, 0.055, depth * 0.72),
          sideFlank: new THREE.BoxGeometry(0.022, height - 0.42, 0.34),
          topGroove: new THREE.BoxGeometry(spineWidth * 0.52, 0.016, depth * 0.56),
          bezel: new THREE.BoxGeometry(0.014, labelH + 0.028, labelW + 0.028),
          frontPlane: new THREE.PlaneGeometry(labelW, labelH),
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.78, 1.14),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'fbneo': {
      // Iconic SNK Neo Geo AES home cartridge: chunky black rectangular body, ribbed upper grip, wide front sticker
      const spineWidth = 0.42;
      const height = 2.2;
      const depth = 1.92;
      const halfZ = depth / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-halfZ + 0.04, 0.03);
      shape.lineTo(halfZ - 0.04, 0.03);
      shape.lineTo(halfZ - 0.03, height - 0.08);
      shape.quadraticCurveTo(halfZ - 0.03, height - 0.02, halfZ - 0.1, height - 0.02);
      shape.lineTo(-halfZ + 0.1, height - 0.02);
      shape.quadraticCurveTo(-halfZ + 0.03, height - 0.02, -halfZ + 0.03, height - 0.08);
      shape.closePath();

      const labelW = 1.56;
      const labelH = 1.22;

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          body: createExtrudedSideProfile(shape, spineWidth, 0.028, 0.03),
          baseConnector: new THREE.BoxGeometry(spineWidth * 0.78, 0.08, depth * 0.84),
          pcb: new THREE.BoxGeometry(spineWidth * 0.4, 0.035, depth * 0.72),
          topRibPanel: new THREE.BoxGeometry(0.018, 0.56, depth - 0.18),
          topRib: new THREE.BoxGeometry(0.026, 0.034, depth - 0.24),
          bezel: new THREE.BoxGeometry(0.014, labelH + 0.032, labelW + 0.032),
          frontPlane: new THREE.PlaneGeometry(labelW, labelH),
          stripe: new THREE.BoxGeometry(spineWidth * 0.66, 0.018, labelW * 0.88),
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.82, height - 0.18),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'cps': {
      // Distinct Capcom CPS-2 Arcade Board Case (B-Board):
      // Chunkier, wider cobalt-blue plastic shell with decorative ventilation ribs along edges,
      // yellow Capcom top accent rail, JAMMA/CPS bottom connector guard, wide artwork bezel, and End Label spine.
      const spineWidth = 0.48;
      const height = 2.08;
      const depth = 2.14;
      const halfZ = depth / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-halfZ + 0.06, 0.04);
      shape.lineTo(halfZ - 0.06, 0.04);
      shape.lineTo(halfZ - 0.03, 0.14);
      shape.lineTo(halfZ - 0.03, height - 0.12);
      shape.quadraticCurveTo(halfZ - 0.03, height - 0.02, halfZ - 0.13, height - 0.02);
      shape.lineTo(-halfZ + 0.13, height - 0.02);
      shape.quadraticCurveTo(-halfZ + 0.03, height - 0.02, -halfZ + 0.03, height - 0.12);
      shape.lineTo(-halfZ + 0.03, 0.14);
      shape.closePath();

      const labelW = 1.64;
      const labelH = 1.28;

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          body: createExtrudedSideProfile(shape, spineWidth, 0.032, 0.034),
          connectorGuard: new THREE.BoxGeometry(spineWidth * 0.84, 0.1, depth * 0.86),
          pcb: new THREE.BoxGeometry(spineWidth * 0.44, 0.04, depth * 0.74),
          ventPanel: new THREE.BoxGeometry(0.02, 0.42, depth - 0.24),
          ventRib: new THREE.BoxGeometry(0.028, 0.028, depth - 0.34),
          edgeVent: new THREE.BoxGeometry(spineWidth * 0.74, 0.032, 0.03),
          bezel: new THREE.BoxGeometry(0.016, labelH + 0.036, labelW + 0.036),
          frontPlane: new THREE.PlaneGeometry(labelW, labelH),
          stripe: new THREE.BoxGeometry(spineWidth * 0.7, 0.022, labelW * 0.92),
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.82, height - 0.2),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'segaSaturn': {
      // Japanese-style Sega Saturn CD Jewel Case: slim crystal acrylic case, dark tray, red Saturn accent bar, obi spine card
      const spineWidth = 0.23;
      const height = 1.88;
      const depth = 1.98;
      const disc = new THREE.CylinderGeometry(0.76, 0.76, 0.016, 28);
      disc.rotateZ(Math.PI / 2);

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          tray: new THREE.BoxGeometry(spineWidth * 0.6, height - 0.06, depth - 0.06),
          disc,
          frontPlane: new THREE.PlaneGeometry(depth - 0.14, height - 0.1),
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.84, height - 0.08),
          shell: new THREE.BoxGeometry(spineWidth, height, depth),
          rail: new THREE.BoxGeometry(spineWidth + 0.004, 0.026, depth + 0.004),
          rib: new THREE.BoxGeometry(0.012, height - 0.12, 0.018),
          saturnStripe: new THREE.BoxGeometry(0.018, height - 0.06, 0.03),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }

    case 'psx':
    default: {
      const spineWidth = 0.25;
      const height = 1.88;
      const depth = 1.98;
      const disc = new THREE.CylinderGeometry(0.76, 0.76, 0.016, 28);
      disc.rotateZ(Math.PI / 2);

      return {
        dims: { spineWidth, height, depth },
        geometries: {
          tray: new THREE.BoxGeometry(spineWidth * 0.62, height - 0.06, depth - 0.06),
          disc,
          frontPlane: new THREE.PlaneGeometry(depth - 0.14, height - 0.1),
          spinePlane: new THREE.PlaneGeometry(spineWidth * 0.82, height - 0.1),
          shell: new THREE.BoxGeometry(spineWidth, height, depth),
          rail: new THREE.BoxGeometry(spineWidth + 0.004, 0.028, depth + 0.004),
          rib: new THREE.BoxGeometry(0.012, height - 0.12, 0.02),
          hit: new THREE.BoxGeometry(spineWidth + 0.08, height + 0.08, depth + 0.08),
        },
      };
    }
  }
}

function applyMaterialClipping(mat: THREE.Material | undefined, planes: THREE.Plane[] | null): void {
  if (!mat || !planes || planes.length === 0) return;
  mat.clippingPlanes = planes;
  mat.clipShadows = true;
}

function createCoreMaterialSet(
  core: MediaVisualKey,
  isSoftwareGl: boolean,
  clippingPlanes: THREE.Plane[] | null
): CoreMaterialPair {
  const theme = CONSOLE_THEMES[core];
  const isJewelCase = core === 'psx' || core === 'segaSaturn';
  const shellRoughness = isJewelCase
    ? theme.shellRoughness
    : Math.min(0.65, Math.max(0.52, theme.shellRoughness));

  const shell = new THREE.MeshStandardMaterial({
    color: theme.shellHex,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: shellRoughness,
    metalness: core === 'cps' ? 0.1 : 0.06,
    envMapIntensity: core === 'cps' ? 0.36 : 0.3,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: theme.shellAccentHex,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: isJewelCase ? Math.min(0.6, shellRoughness + 0.08) : Math.min(0.65, shellRoughness + 0.04),
    metalness: 0.05,
    envMapIntensity: 0.28,
  });

  const pair: CoreMaterialPair = { shell, accent };

  if (core === 'nes' || core === 'segaMD' || core === 'fbneo' || core === 'cps' || core === 'segaSaturn') {
    pair.stripe = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.stripeHex),
      roughness: core === 'fbneo' || core === 'cps' ? 0.32 : core === 'nes' ? 0.42 : 0.35,
      metalness: core === 'fbneo' ? 0.45 : core === 'cps' ? 0.24 : core === 'nes' ? 0.05 : 0.1,
    });
  }

  if (core === 'psx' || core === 'segaSaturn') {
    pair.disc = new THREE.MeshStandardMaterial({
      color: core === 'segaSaturn' ? 0xdbe4f4 : 0xd8dce8,
      metalness: 0.88,
      roughness: 0.2,
    });
    pair.glass = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.15,
          metalness: 0.05,
          envMapIntensity: 0.25,
          transparent: true,
          opacity: 0.1,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.15,
          metalness: 0.02,
          envMapIntensity: 0.25,
          clearcoat: 0.35,
          clearcoatRoughness: 0.15,
          reflectivity: 0.35,
          transparent: true,
          opacity: 0.1,
          depthWrite: false,
        });
    pair.rail = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.2,
      metalness: 0.2,
      envMapIntensity: 0.25,
      transparent: true,
      opacity: 0.28,
    });
  }

  applyMaterialClipping(pair.shell, clippingPlanes);
  applyMaterialClipping(pair.accent, clippingPlanes);
  applyMaterialClipping(pair.stripe, clippingPlanes);
  applyMaterialClipping(pair.disc, clippingPlanes);
  applyMaterialClipping(pair.glass, clippingPlanes);
  applyMaterialClipping(pair.rail, clippingPlanes);

  return pair;
}

/**
 * Создаёт общий пул геометрий, материалов корпусов и fallback-текстур корешков
 * на время жизни 3D-сцены: все картриджи одной платформы переиспользуют общие буферы и материалы.
 */
export function createCartridgeResourcePool(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  clippingPlanes: THREE.Plane[] | null = null
): CartridgeResourcePool {
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const shelfDarkMat = new THREE.MeshStandardMaterial({
    color: 0x101116,
    roughness: 0.62,
    metalness: 0.08,
    envMapIntensity: 0.4,
  });
  applyMaterialClipping(shelfDarkMat, clippingPlanes);
  const activeDarkMat = shelfDarkMat.clone();
  applyMaterialClipping(activeDarkMat, clippingPlanes);

  const coreCache = new Map<MediaVisualKey, CorePoolEntry>();
  const shelfDimmables: DimmableEntry[] = [
    { mat: shelfDarkMat, baseColor: shelfDarkMat.color.clone() },
  ];
  let lastShelfDim = -1;

  const registerDimmable = (mat: THREE.MeshStandardMaterial | undefined) => {
    if (!mat) return;
    shelfDimmables.push({ mat, baseColor: mat.color.clone() });
    if (lastShelfDim > 0) {
      const brightness = 1 - lastShelfDim * 0.62;
      mat.color.copy(shelfDimmables[shelfDimmables.length - 1].baseColor).multiplyScalar(brightness);
    }
  };

  const getCorePool = (core: MediaVisualKey): CorePoolEntry => {
    const existing = coreCache.get(core);
    if (existing) return existing;

    const { dims, geometries } = buildCoreGeometryKit(core);
    const shelfMats = createCoreMaterialSet(core, isSoftwareGl, clippingPlanes);
    const activeMats = createCoreMaterialSet(core, isSoftwareGl, clippingPlanes);
    const fallbackSpineTex = hasSpineCover(core)
      ? createFallbackSpineTexture(core, maxAnisotropy)
      : null;

    registerDimmable(shelfMats.shell);
    registerDimmable(shelfMats.accent);
    registerDimmable(shelfMats.stripe);
    registerDimmable(shelfMats.disc);
    registerDimmable(shelfMats.rail);

    const entry: CorePoolEntry = {
      dims,
      geometries,
      shelfMats,
      activeMats,
      fallbackSpineTex,
    };
    coreCache.set(core, entry);
    return entry;
  };

  const setShelfDim = (dimFactor: number) => {
    const clamped = Math.max(0, Math.min(1, dimFactor));
    if (Math.abs(clamped - lastShelfDim) < 0.004) return;
    lastShelfDim = clamped;
    const brightness = 1 - clamped * 0.62;
    for (let i = 0; i < shelfDimmables.length; i += 1) {
      const entry = shelfDimmables[i];
      entry.mat.color.copy(entry.baseColor).multiplyScalar(brightness);
    }
    for (let i = 0; i < GLB_CARTRIDGE_CORES.length; i += 1) {
      getCachedCartridgeGlbTemplate(GLB_CARTRIDGE_CORES[i])?.setShelfDim(clamped);
    }
  };

  const disposePair = (pair: CoreMaterialPair) => {
    pair.shell.dispose();
    pair.accent.dispose();
    pair.stripe?.dispose();
    pair.disc?.dispose();
    pair.glass?.dispose();
    pair.rail?.dispose();
  };

  const dispose = () => {
    for (const entry of coreCache.values()) {
      for (const geo of Object.values(entry.geometries)) {
        geo.dispose();
      }
      disposePair(entry.shelfMats);
      disposePair(entry.activeMats);
      entry.fallbackSpineTex?.dispose();
    }
    coreCache.clear();
    shelfDimmables.length = 0;
    hitMat.dispose();
    shelfDarkMat.dispose();
    activeDarkMat.dispose();
  };

  return {
    isSoftwareGl,
    maxAnisotropy,
    clippingPlanes,
    hitMat,
    shelfDarkMat,
    activeDarkMat,
    getCorePool,
    setShelfDim,
    dispose,
  };
}

/**
 * Создаёт процедурную 3D-модель картриджа (или CD Jewel Case для PS1)
 * с опорной точкой внизу по центру (`y = 0`), корешком к `+Z` и лицевой обложкой к `+X`.
 * Переиспользует все геометрии и материалы корпуса из общего пула `pool`.
 */
export function createCartridgeModel(
  game: RetroGameEntry,
  pool: CartridgeResourcePool,
  options?: { deferGlb?: boolean }
): CartridgeRig {
  const visualKey = getMediaVisualKey(game);
  const corePool = pool.getCorePool(visualKey);
  const { dims, geometries: g, shelfMats: sm, activeMats: am } = corePool;

  const group = new THREE.Group();
  group.name = `cartridge-${game.id}`;

  const visualGroup = new THREE.Group();
  visualGroup.name = `cartridge-visual-${game.id}`;
  group.add(visualGroup);

  const swappables: SwappableMeshBinding[] = [];
  const addSwappable = (
    geo: THREE.BufferGeometry,
    shelfMat: THREE.Material,
    activeMat: THREE.Material,
    x: number,
    y: number,
    z: number
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, shelfMat);
    mesh.position.set(x, y, z);
    visualGroup.add(mesh);
    swappables.push({ mesh, shelfMat, activeMat });
    return mesh;
  };

  const showSpineCover = hasSpineCover(visualKey);
  const fallbackFrontTex = createFallbackLabelTexture(game, pool.maxAnisotropy);
  const initialCustomSpineTex =
    visualKey === 'segaSaturn'
      ? createSaturnSpineCardTexture(game, pool.maxAnisotropy)
      : visualKey === 'cps'
        ? createCpsEndLabelTexture(game, pool.maxAnisotropy)
        : null;
  const initialSpineTex = showSpineCover
    ? initialCustomSpineTex ?? corePool.fallbackSpineTex
    : null;

  fallbackFrontTex.colorSpace = THREE.SRGBColorSpace;
  if (initialSpineTex) {
    initialSpineTex.colorSpace = THREE.SRGBColorSpace;
  }

  const frontMat = new THREE.MeshStandardMaterial({
    map: fallbackFrontTex,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.75,
    metalness: 0.0,
    envMapIntensity: 0.12,
    color: 0xffffff,
  });
  applyMaterialClipping(frontMat, pool.clippingPlanes);

  const spineMat = showSpineCover
    ? new THREE.MeshStandardMaterial({
        map: initialSpineTex,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.75,
        metalness: 0.0,
        envMapIntensity: 0.12,
        color: 0xffffff,
      })
    : null;
  if (spineMat) {
    applyMaterialClipping(spineMat, pool.clippingPlanes);
  }

  const addFrontPlane = (x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g.frontPlane, frontMat);
    mesh.rotation.y = Math.PI / 2;
    mesh.position.set(x, y, z);
    visualGroup.add(mesh);
  };

  const addSpinePlane = (y: number, z: number) => {
    if (!showSpineCover || !spineMat) return;
    const mesh = new THREE.Mesh(g.spinePlane, spineMat);
    mesh.position.set(0, y, z);
    visualGroup.add(mesh);
  };

  const { spineWidth, height, depth } = dims;
  const halfZ = depth / 2;
  const baseHitW = spineWidth + 0.08;
  const baseHitH = height + 0.08;
  const baseHitD = depth + 0.08;

  let currentSpineWidth = spineWidth;
  let currentHeight = height;
  let currentDepth = depth;
  let isHighlighted = false;
  let castShadowEnabled = false;
  let glbApplied = false;

  // Simplified invisible bounding-box hit mesh on layer 1 for fast raycasting (shared geo & mat)
  const hitMesh = new THREE.Mesh(g.hit, pool.hitMat);
  hitMesh.position.set(0, height / 2, 0);
  hitMesh.layers.set(1);
  hitMesh.userData.gameId = game.id;
  group.add(hitMesh);

  const syncHitMeshBounds = (nextSpineWidth: number, nextHeight: number, nextDepth: number) => {
    currentSpineWidth = nextSpineWidth;
    currentHeight = nextHeight;
    currentDepth = nextDepth;
    hitMesh.scale.set(
      (nextSpineWidth + 0.08) / baseHitW,
      (nextHeight + 0.08) / baseHitH,
      (nextDepth + 0.08) / baseHitD
    );
    hitMesh.position.set(0, nextHeight / 2, 0);
    hitMesh.updateMatrixWorld();
  };

  const syncShadowFlags = () => {
    if (pool.isSoftwareGl) return;
    visualGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        const isTransparent = !Array.isArray(mat) && mat.transparent;
        if (!isTransparent) {
          obj.castShadow = castShadowEnabled;
          obj.receiveShadow = true;
        }
      }
    });
  };

  const mountGlbVisuals = (template: GlbCartridgeTemplate) => {
    if (glbApplied) return;
    glbApplied = true;
    template.setClippingPlanes(pool.clippingPlanes);
    visualGroup.clear();
    swappables.length = 0;

    for (let i = 0; i < template.shellParts.length; i += 1) {
      const part = template.shellParts[i];
      const mesh = new THREE.Mesh(part.geometry, isHighlighted ? part.activeMat : part.shelfMat);
      if (!pool.isSoftwareGl) {
        mesh.castShadow = castShadowEnabled;
        mesh.receiveShadow = true;
      }
      visualGroup.add(mesh);
      swappables.push({ mesh, shelfMat: part.shelfMat, activeMat: part.activeMat });
    }

    const frontMesh = new THREE.Mesh(template.frontLabelGeometry, frontMat);
    if (!pool.isSoftwareGl) {
      frontMesh.castShadow = castShadowEnabled;
      frontMesh.receiveShadow = true;
    }
    visualGroup.add(frontMesh);

    if (showSpineCover && spineMat) {
      const spineMesh = new THREE.Mesh(template.spinePlaneGeometry, spineMat);
      spineMesh.position.copy(template.spinePlanePosition);
      if (!pool.isSoftwareGl) {
        spineMesh.castShadow = castShadowEnabled;
        spineMesh.receiveShadow = true;
      }
      visualGroup.add(spineMesh);
    }

    syncHitMeshBounds(template.spineWidth, template.height, template.depth);
  };

  const cachedGlbTemplate =
    !options?.deferGlb && visualKey !== 'cps' && isGlbCartridgeCore(game.core)
      ? getCachedCartridgeGlbTemplate(game.core)
      : null;

  if (cachedGlbTemplate) {
    mountGlbVisuals(cachedGlbTemplate);
  } else {
    switch (visualKey) {
      case 'nes': {
        const halfX = spineWidth / 2;
        const lowerH = 0.26;
        const upperH = height - lowerH;
        const columnW = 0.42;
        const columnCenterZ = halfZ - 0.08 - columnW / 2;
        const labelW = 1.06;
        const labelH = 1.38;
        const labelZ = -halfZ + 0.06 + labelW / 2;
        const labelY = lowerH + 0.22 + labelH / 2;

      addSwappable(g.main, sm.shell, am.shell, 0, lowerH + upperH / 2, 0);
      addSwappable(g.base, sm.accent, am.accent, 0, lowerH / 2, 0);
      addSwappable(g.pcb, pool.shelfDarkMat, pool.activeDarkMat, 0, 0.02, 0);
      addSwappable(
        g.columnBack,
        sm.accent,
        am.accent,
        halfX - 0.005,
        lowerH + (height - 0.36) / 2,
        columnCenterZ
      );
      for (let i = 0; i < 6; i += 1) {
        addSwappable(
          g.rib,
          pool.shelfDarkMat,
          pool.activeDarkMat,
          halfX + 0.006,
          height - 0.16 - i * 0.115,
          columnCenterZ
        );
      }
      addSwappable(g.bezel, pool.shelfDarkMat, pool.activeDarkMat, halfX + 0.002, labelY, labelZ);
      addFrontPlane(halfX + 0.012, labelY, labelZ);
      if (sm.stripe && am.stripe) {
        addSwappable(g.wrapTop, sm.stripe, am.stripe, 0.01, height + 0.005, labelZ);
      }
      addSwappable(g.arrow, sm.accent, am.accent, halfX + 0.004, lowerH + 0.09, labelZ);
      addSpinePlane(lowerH + upperH / 2, halfZ + 0.004);
      break;
    }

    case 'snes': {
      const halfX = spineWidth / 2;
      const labelY = height * 0.54;

      addSwappable(g.body, sm.shell, am.shell, 0, 0, 0);
      addSwappable(g.connector, pool.shelfDarkMat, pool.activeDarkMat, 0, 0.03, 0);
      for (const sign of [-1, 1]) {
        addSwappable(g.shoulder, sm.accent, am.accent, halfX - 0.004, height * 0.48, sign * (halfZ - 0.16));
      }
      addSwappable(g.frame, sm.accent, am.accent, halfX + 0.002, labelY, 0);
      addFrontPlane(halfX + 0.012, labelY, 0);
      addSwappable(g.groove, pool.shelfDarkMat, pool.activeDarkMat, halfX + 0.002, 0.15, 0);
      addSpinePlane(height * 0.49, halfZ + 0.003);
      break;
    }

    case 'segaMD': {
      const halfX = spineWidth / 2;
      const labelY = 0.96;

      addSwappable(g.body, sm.shell, am.shell, 0, 0, 0);
      for (let i = 0; i < 4; i += 1) {
        addSwappable(g.grip, sm.accent, am.accent, 0, 0.56 + i * 0.09, -halfZ + 0.005);
      }
      addSwappable(g.bezel, sm.accent, am.accent, halfX + 0.002, labelY, 0);
      addFrontPlane(halfX + 0.012, labelY, 0);
      if (sm.stripe && am.stripe) {
        addSwappable(g.stripe, sm.stripe, am.stripe, 0.01, height + 0.016, 0);
      }
      addSpinePlane(height * 0.48, halfZ + 0.003);
      break;
    }

    case 'gb': {
      const halfX = spineWidth / 2;
      const labelY = 0.56;

      addSwappable(g.body, sm.shell, am.shell, 0, 0, 0);
      for (let i = 0; i < 3; i += 1) {
        addSwappable(g.grip, sm.accent, am.accent, halfX + 0.004, height - 0.08 - i * 0.045, -0.02);
      }
      addSwappable(g.header, sm.accent, am.accent, halfX + 0.002, height - 0.24, 0.02);
      addSwappable(g.frame, pool.shelfDarkMat, pool.activeDarkMat, halfX + 0.002, labelY, 0);
      addFrontPlane(halfX + 0.011, labelY, 0);
      addSwappable(g.arrow, sm.accent, am.accent, halfX + 0.004, 0.11, 0);
      addSpinePlane(height * 0.49, halfZ + 0.002);
      break;
    }

    case 'gba': {
      const bodySpineW = 0.22;
      const halfX = bodySpineW / 2;
      const labelY = 0.43;

      addSwappable(g.body, sm.shell, am.shell, 0, 0, 0);
      addSwappable(g.gripLip, sm.accent, am.accent, 0, height - 0.09, 0);
      addSwappable(g.frame, pool.shelfDarkMat, pool.activeDarkMat, halfX + 0.002, labelY, 0);
      addFrontPlane(halfX + 0.011, labelY, 0);
      addSpinePlane(height * 0.46, halfZ - 0.056);
      break;
    }

    case 'n64': {
      const halfX = spineWidth / 2;
      const labelY = 0.84;

      addSwappable(g.body, sm.shell, am.shell, 0, 0, 0);
      addSwappable(g.connector, pool.shelfDarkMat, pool.activeDarkMat, 0, 0.03, 0);
      // Molded flanking side grip panels characteristic of the wide N64 cartridge shell
      for (const sign of [-1, 1]) {
        addSwappable(g.sideFlank, sm.accent, am.accent, halfX - 0.002, 0.78, sign * (halfZ - 0.25));
      }
      addSwappable(g.topGroove, sm.accent, am.accent, 0, height + 0.012, 0);
      addSwappable(g.bezel, sm.accent, am.accent, halfX + 0.002, labelY, 0);
      addFrontPlane(halfX + 0.012, labelY, 0);
      addSpinePlane(0.76, halfZ - 0.004);
      break;
    }

    case 'fbneo': {
      const halfX = spineWidth / 2;
      const labelY = 0.84;

      addSwappable(g.body, sm.shell, am.shell, 0, 0, 0);
      addSwappable(g.baseConnector, sm.accent, am.accent, 0, 0.05, 0);
      addSwappable(g.pcb, pool.shelfDarkMat, pool.activeDarkMat, 0, 0.02, 0);
      // Molded horizontal ribbed grip upper section characteristic of Neo Geo AES cartridges
      addSwappable(g.topRibPanel, sm.accent, am.accent, halfX - 0.002, height - 0.36, 0);
      for (let i = 0; i < 6; i += 1) {
        addSwappable(
          g.topRib,
          pool.shelfDarkMat,
          pool.activeDarkMat,
          halfX + 0.008,
          height - 0.14 - i * 0.088,
          0
        );
      }
      addSwappable(g.bezel, pool.shelfDarkMat, pool.activeDarkMat, halfX + 0.002, labelY, 0);
      addFrontPlane(halfX + 0.012, labelY, 0);
      if (sm.stripe && am.stripe) {
        addSwappable(g.stripe, sm.stripe, am.stripe, 0, height - 0.002, 0);
      }
      addSpinePlane(height * 0.5, halfZ + 0.003);
      break;
    }

    case 'cps': {
      // Chunky Capcom CPS-2 Board Case: cobalt-blue plastic shell, decorative ventilation louvers,
      // yellow Capcom top accent rail, recessed wide artwork bezel, and End Label spine.
      const halfX = spineWidth / 2;
      const labelY = 0.84;

      addSwappable(g.body, sm.shell, am.shell, 0, 0, 0);
      addSwappable(g.connectorGuard, sm.accent, am.accent, 0, 0.06, 0);
      addSwappable(g.pcb, pool.shelfDarkMat, pool.activeDarkMat, 0, 0.02, 0);

      // Decorative upper front ventilation louver bank (signature CPS-2 airflow slots)
      addSwappable(g.ventPanel, sm.accent, am.accent, halfX - 0.002, height - 0.28, 0);
      for (let i = 0; i < 5; i += 1) {
        addSwappable(
          g.ventRib,
          pool.shelfDarkMat,
          pool.activeDarkMat,
          halfX + 0.009,
          height - 0.13 - i * 0.072,
          0
        );
      }
      // Subtle edge ventilation slats along the back edge (-Z)
      for (let i = 0; i < 7; i += 1) {
        addSwappable(
          g.edgeVent,
          pool.shelfDarkMat,
          pool.activeDarkMat,
          0,
          0.34 + i * 0.22,
          -halfZ + 0.008
        );
      }

      addSwappable(g.bezel, pool.shelfDarkMat, pool.activeDarkMat, halfX + 0.003, labelY, 0);
      addFrontPlane(halfX + 0.014, labelY, 0);
      if (sm.stripe && am.stripe) {
        addSwappable(g.stripe, sm.stripe, am.stripe, 0, height - 0.001, 0);
      }
      addSpinePlane(height * 0.5, halfZ + 0.004);
      break;
    }

    case 'segaSaturn': {
      const halfX = spineWidth / 2;

      addSwappable(g.tray, pool.shelfDarkMat, pool.activeDarkMat, -spineWidth * 0.16, height / 2, 0);
      if (sm.disc && am.disc) {
        addSwappable(g.disc, sm.disc, am.disc, 0.01, height / 2, -0.05);
      }
      addFrontPlane(halfX - 0.022, height / 2, 0);
      addSpinePlane(height / 2, halfZ - 0.012);
      if (sm.stripe && am.stripe) {
        // Signature red Sega Saturn stripe on the front-right edge of the Japanese jewel case
        addSwappable(g.saturnStripe, sm.stripe, am.stripe, halfX - 0.01, height / 2, halfZ - 0.022);
      }
      if (sm.glass && am.glass) {
        const shell = addSwappable(g.shell, sm.glass, am.glass, 0, height / 2, 0);
        shell.renderOrder = 2;
      }
      if (sm.rail && am.rail) {
        addSwappable(g.rail, sm.rail, am.rail, 0, height - 0.013, 0);
        addSwappable(g.rail, sm.rail, am.rail, 0, 0.013, 0);
        for (let i = 0; i < 3; i += 1) {
          addSwappable(g.rib, sm.rail, am.rail, halfX - 0.004, height / 2, halfZ - 0.045 - i * 0.036);
        }
      }
      break;
    }

    case 'psx':
    default: {
      const halfX = spineWidth / 2;

      addSwappable(g.tray, pool.shelfDarkMat, pool.activeDarkMat, -spineWidth * 0.16, height / 2, 0);
      if (sm.disc && am.disc) {
        addSwappable(g.disc, sm.disc, am.disc, 0.01, height / 2, -0.05);
      }
      addFrontPlane(halfX - 0.022, height / 2, 0);
      addSpinePlane(height / 2, halfZ - 0.012);
      if (sm.glass && am.glass) {
        const shell = addSwappable(g.shell, sm.glass, am.glass, 0, height / 2, 0);
        shell.renderOrder = 2;
      }
      if (sm.rail && am.rail) {
        addSwappable(g.rail, sm.rail, am.rail, 0, height - 0.014, 0);
        addSwappable(g.rail, sm.rail, am.rail, 0, 0.014, 0);
        for (let i = 0; i < 3; i += 1) {
          addSwappable(g.rib, sm.rail, am.rail, halfX - 0.004, height / 2, halfZ - 0.045 - i * 0.036);
        }
      }
      break;
    }
  }
  }

  // Standing shelf cartridges receive shadows only; castShadow is enabled strictly on selected/animated cartridge
  syncShadowFlags();

  let lastDim = -1;
  let ownedFrontTex: THREE.Texture | null = fallbackFrontTex;
  let ownedSpineTex: THREE.Texture | null = initialCustomSpineTex;

  return {
    gameId: game.id,
    core: game.core,
    visualKey,
    group,
    hitMesh,
    get spineWidth() {
      return currentSpineWidth;
    },
    get height() {
      return currentHeight;
    },
    get depth() {
      return currentDepth;
    },
    setFrontCoverTexture(texture: THREE.Texture) {
      if (ownedFrontTex && ownedFrontTex !== texture) {
        ownedFrontTex.dispose();
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      ownedFrontTex = texture;
      frontMat.map = texture;
      frontMat.needsUpdate = true;
    },
    setSpineTexture(texture: THREE.Texture) {
      if (!spineMat) {
        texture.dispose();
        return;
      }
      if (ownedSpineTex && ownedSpineTex !== texture) {
        ownedSpineTex.dispose();
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      ownedSpineTex = texture;
      spineMat.map = texture;
      spineMat.needsUpdate = true;
    },
    applyGlbTemplate(template: GlbCartridgeTemplate) {
      mountGlbVisuals(template);
    },
    setHighlighted(next: boolean) {
      if (next === isHighlighted) return;
      isHighlighted = next;
      for (let i = 0; i < swappables.length; i += 1) {
        const binding = swappables[i];
        binding.mesh.material = next ? binding.activeMat : binding.shelfMat;
      }
    },
    setCastShadow(enabled: boolean) {
      if (enabled === castShadowEnabled) return;
      castShadowEnabled = enabled;
      syncShadowFlags();
    },
    setDimmed(dimFactor: number) {
      const clamped = Math.max(0, Math.min(1, dimFactor));
      if (Math.abs(clamped - lastDim) < 0.004) return;
      lastDim = clamped;
      const brightness = 1 - clamped * 0.62;
      frontMat.color.setScalar(brightness);
      if (spineMat) {
        spineMat.color.setScalar(brightness);
      }
    },
    dispose() {
      frontMat.dispose();
      spineMat?.dispose();
      if (ownedFrontTex) {
        ownedFrontTex.dispose();
        ownedFrontTex = null;
      }
      if (ownedSpineTex) {
        ownedSpineTex.dispose();
        ownedSpineTex = null;
      }
    },
  };
}
