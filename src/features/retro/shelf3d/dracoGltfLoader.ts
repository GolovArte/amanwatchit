import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

export const DRACO_DECODER_PATH = '/assets/draco/';
export const PLAYSTATION_ONE_GLB_URL = '/assets/models/playstation_one.glb';
export const NES_CONSOLE_GLB_URL = '/assets/models/nes_console.glb';
export const SNES_CONSOLE_GLB_URL = '/assets/models/snes_console.glb';
export const SEGA_MD_CONSOLE_GLB_URL = '/assets/models/sega_md_console.glb';
export const N64_CONSOLE_GLB_URL = '/assets/models/nintendo64_console.glb';
export const SEGA_SATURN_CONSOLE_GLB_URL = '/assets/models/sega_saturn_console.glb';
export const GB_CONSOLE_GLB_URL = '/assets/models/gb_console.glb';
export const GBA_CONSOLE_GLB_URL = '/assets/models/gba_console.glb';

export const NES_CARTRIDGE_GLB_URL = '/assets/models/nes_cartridge.glb';
export const SNES_CARTRIDGE_GLB_URL = '/assets/models/snes_cartridge.glb';
export const SEGA_MD_CARTRIDGE_GLB_URL = '/assets/models/sega_md_cartridge.glb';
export const N64_CARTRIDGE_GLB_URL = '/assets/models/nintendo64_cartridge.glb';
export const GB_CARTRIDGE_GLB_URL = '/assets/models/gb_cartridge.glb';
export const GBA_CARTRIDGE_GLB_URL = '/assets/models/gba_cartridge.glb';

export type GlbCartridgeCore = 'nes' | 'snes' | 'segaMD' | 'n64' | 'gb' | 'gba';

export const GLB_CARTRIDGE_CORES: readonly GlbCartridgeCore[] = [
  'nes',
  'snes',
  'segaMD',
  'n64',
  'gb',
  'gba',
];

export function isGlbCartridgeCore(core: string): core is GlbCartridgeCore {
  return (GLB_CARTRIDGE_CORES as readonly string[]).includes(core);
}

const CARTRIDGE_GLB_URL_BY_CORE: Record<GlbCartridgeCore, string> = {
  nes: NES_CARTRIDGE_GLB_URL,
  snes: SNES_CARTRIDGE_GLB_URL,
  segaMD: SEGA_MD_CARTRIDGE_GLB_URL,
  n64: N64_CARTRIDGE_GLB_URL,
  gb: GB_CARTRIDGE_GLB_URL,
  gba: GBA_CARTRIDGE_GLB_URL,
};

export interface LoadedPlayStationGlb {
  root: THREE.Group;
  lidPivot: THREE.Group | null;
  discWell: {
    centerX: number;
    topY: number;
    centerZ: number;
    radius: number;
  };
  ledPosition: THREE.Vector3;
  rearAvPort: THREE.Vector3;
  dispose: () => void;
}

export interface LoadedNesGlb {
  root: THREE.Group;
  lidPivot: THREE.Group | null;
  ledPosition: THREE.Vector3;
  ledMaterial: THREE.MeshStandardMaterial | null;
  slotBay: {
    centerX: number;
    centerY: number;
    minZ: number;
    maxZ: number;
    width: number;
    frontZ: number;
  };
  rearAvPort: THREE.Vector3;
  dispose: () => void;
}

export interface LoadedSnesGlb {
  root: THREE.Group;
  ledPosition: THREE.Vector3;
  ledMaterial: THREE.MeshStandardMaterial | null;
  slot: {
    centerX: number;
    topY: number;
    centerZ: number;
    width: number;
  };
  rearAvPort: THREE.Vector3;
  dispose: () => void;
}

export interface LoadedTopSlotConsoleGlb {
  root: THREE.Group;
  slotFlapPivots?: Array<{ pivot: THREE.Group; openAngleX: number }>;
  ledPosition: THREE.Vector3;
  ledMaterial: THREE.MeshStandardMaterial | null;
  screenMaterial?: THREE.MeshStandardMaterial | null;
  slot: {
    centerX: number;
    topY: number;
    centerZ: number;
    width: number;
  };
  rearAvPort: THREE.Vector3;
  dispose: () => void;
}

export interface LoadedSegaSaturnGlb {
  root: THREE.Group;
  lidPivot: THREE.Group | null;
  discWell: {
    centerX: number;
    topY: number;
    centerZ: number;
    radius: number;
  };
  ledPosition: THREE.Vector3;
  rearAvPort: THREE.Vector3;
  dispose: () => void;
}

export interface GlbCartridgeShellPart {
  geometry: THREE.BufferGeometry;
  shelfMat: THREE.MeshStandardMaterial;
  activeMat: THREE.MeshStandardMaterial;
}

export interface GlbCartridgeTemplate {
  core: GlbCartridgeCore;
  spineWidth: number;
  height: number;
  depth: number;
  shellParts: GlbCartridgeShellPart[];
  frontLabelGeometry: THREE.BufferGeometry;
  spinePlaneGeometry: THREE.PlaneGeometry;
  spinePlanePosition: THREE.Vector3;
  setShelfDim: (dimFactor: number) => void;
  setClippingPlanes: (planes: THREE.Plane[] | null) => void;
  dispose: () => void;
}

let sharedDracoLoader: DRACOLoader | null = null;
let sharedGltfLoader: GLTFLoader | null = null;
let templateEpoch = 0;
const prefetchedBuffers = new Map<string, Promise<ArrayBuffer>>();
const cachedCartridgeTemplates = new Map<GlbCartridgeCore, GlbCartridgeTemplate>();
const pendingCartridgeTemplates = new Map<GlbCartridgeCore, Promise<GlbCartridgeTemplate>>();

function getGltfLoader(): GLTFLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(DRACO_DECODER_PATH);
    sharedDracoLoader.preload();
  }
  if (!sharedGltfLoader) {
    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setDRACOLoader(sharedDracoLoader);
  }
  return sharedGltfLoader;
}

/**
 * Предзагружает бинарный GLB-файл в фоне, не создавая Draco Web Workers
 * до фактического запуска декодирования.
 */
export function prefetchDracoGlb(url: string = PLAYSTATION_ONE_GLB_URL): Promise<ArrayBuffer> {
  const existing = prefetchedBuffers.get(url);
  if (existing) return existing;

  const promise = fetch(url)
    .then((res) => {
      if (!res.ok) {
        throw new Error(`Failed to fetch GLB model (${res.status}): ${url}`);
      }
      return res.arrayBuffer();
    })
    .catch((err) => {
      prefetchedBuffers.delete(url);
      throw err;
    });

  prefetchedBuffers.set(url, promise);
  return promise;
}

async function parseDracoGlb(url: string): Promise<GLTF> {
  const startEpoch = templateEpoch;
  const rawBuffer = await prefetchDracoGlb(url);
  if (startEpoch !== templateEpoch) {
    throw new Error('GLB parse cancelled after Draco loader disposal');
  }

  // Acquire loader strictly AFTER fetch resolves and epoch check succeeds
  // so unmounting mid-fetch never spawns orphaned Draco Web Workers.
  const loader = getGltfLoader();
  // Clone slice before passing to GLTFLoader.parse so cached ArrayBuffer is never detached by Draco Web Workers
  const bufferCopy = rawBuffer.slice(0);
  return new Promise<GLTF>((resolve, reject) => {
    loader.parse(
      bufferCopy,
      '',
      (gltf) => {
        if (startEpoch !== templateEpoch) {
          disposeObjectTree(gltf.scene);
          reject(new Error('GLB parse completed after Draco loader disposal'));
          return;
        }
        resolve(gltf);
      },
      reject
    );
  });
}

/**
 * Освобождает закэшированные GLB-шаблоны картриджей и воркеры DRACOLoader при размонтировании 3D-сцены.
 */
export function disposeSharedDracoLoader(): void {
  templateEpoch += 1;
  for (const tpl of cachedCartridgeTemplates.values()) {
    tpl.dispose();
  }
  cachedCartridgeTemplates.clear();
  pendingCartridgeTemplates.clear();

  if (sharedDracoLoader) {
    sharedDracoLoader.dispose();
    sharedDracoLoader = null;
  }
  sharedGltfLoader = null;
}

function disposeMaterialTextures(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  std.map?.dispose();
  std.normalMap?.dispose();
  std.roughnessMap?.dispose();
  std.metalnessMap?.dispose();
  std.aoMap?.dispose();
  std.emissiveMap?.dispose();
  std.alphaMap?.dispose();
  std.bumpMap?.dispose();
  std.displacementMap?.dispose();
  std.lightMap?.dispose();
}

function disposeObjectTree(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry && !disposedGeos.has(obj.geometry)) {
      disposedGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (!mat || disposedMats.has(mat)) continue;
      disposedMats.add(mat);
      disposeMaterialTextures(mat);
      mat.dispose();
    }
  });
}

function disposeReplacedMaterialIfUnused(
  root: THREE.Object3D,
  prevMat: THREE.Material
): void {
  let stillReferenced = false;
  root.traverse((obj) => {
    if (stillReferenced || !(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      if (mats[i] === prevMat) {
        stillReferenced = true;
        return;
      }
    }
  });
  if (!stillReferenced) {
    // .clone() shares texture references with the replacement material;
    // dispose only the unreferenced material instance itself.
    prevMat.dispose();
  }
}

/**
 * Zero-string-allocation spatial hashing over quantized vertex positions
 * using flat Int32Arrays to weld duplicate seam vertices into union-find components.
 */
function unionVerticesByQuantizedPosition(
  posAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  quantScale: number,
  union: (a: number, b: number) => void
): void {
  const numPts = posAttr.count;
  if (numPts <= 1) return;

  const qx = new Int32Array(numPts);
  const qy = new Int32Array(numPts);
  const qz = new Int32Array(numPts);

  let tableSize = 64;
  const targetSize = numPts * 2;
  while (tableSize < targetSize) {
    tableSize <<= 1;
  }
  const mask = tableSize - 1;
  const buckets = new Int32Array(tableSize);
  buckets.fill(-1);
  const nextVert = new Int32Array(numPts);
  nextVert.fill(-1);

  for (let i = 0; i < numPts; i += 1) {
    const x = Math.round(posAttr.getX(i) * quantScale) | 0;
    const y = Math.round(posAttr.getY(i) * quantScale) | 0;
    const z = Math.round(posAttr.getZ(i) * quantScale) | 0;
    qx[i] = x;
    qy[i] = y;
    qz[i] = z;

    const h =
      (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;

    let match = -1;
    for (let cur = buckets[h]; cur !== -1; cur = nextVert[cur]) {
      if (qx[cur] === x && qy[cur] === y && qz[cur] === z) {
        match = cur;
        break;
      }
    }

    if (match !== -1) {
      union(i, match);
    } else {
      nextVert[i] = buckets[h];
      buckets[h] = i;
    }
  }
}

function buildSubGeometryFromFaces(
  source: THREE.BufferGeometry,
  faceIndices: ArrayLike<number>
): THREE.BufferGeometry {
  const indexAttr = source.getIndex();
  const srcVertexCount = source.getAttribute('position').count;
  const faceCount = faceIndices.length;
  const remap = new Int32Array(srcVertexCount);
  remap.fill(-1);
  const usedVerts = new Int32Array(Math.min(srcVertexCount, faceCount * 3));
  let usedCount = 0;
  const nextIndices = new Uint32Array(faceCount * 3);

  for (let i = 0; i < faceCount; i += 1) {
    const f = faceIndices[i];
    const baseDst = i * 3;
    for (let k = 0; k < 3; k += 1) {
      const oldIdx = indexAttr ? indexAttr.getX(f * 3 + k) : f * 3 + k;
      let newIdx = remap[oldIdx];
      if (newIdx === -1) {
        newIdx = usedCount;
        remap[oldIdx] = newIdx;
        usedVerts[usedCount] = oldIdx;
        usedCount += 1;
      }
      nextIndices[baseDst + k] = newIdx;
    }
  }

  const out = new THREE.BufferGeometry();
  const attrNames = Object.keys(source.attributes);
  for (let a = 0; a < attrNames.length; a += 1) {
    const name = attrNames[a];
    const srcAttr = source.getAttribute(name);
    if (!(srcAttr instanceof THREE.BufferAttribute)) continue;
    const itemSize = srcAttr.itemSize;
    const dstArr = new Float32Array(usedCount * itemSize);
    for (let v = 0; v < usedCount; v += 1) {
      const oldV = usedVerts[v];
      const base = v * itemSize;
      dstArr[base] = srcAttr.getX(oldV);
      if (itemSize >= 2) dstArr[base + 1] = srcAttr.getY(oldV);
      if (itemSize >= 3) dstArr[base + 2] = srcAttr.getZ(oldV);
      if (itemSize >= 4) dstArr[base + 3] = srcAttr.getW(oldV);
    }
    out.setAttribute(name, new THREE.BufferAttribute(dstArr, itemSize, false));
  }
  if (usedCount <= 65535) {
    const compactIndices = new Uint16Array(nextIndices.length);
    compactIndices.set(nextIndices);
    out.setIndex(new THREE.BufferAttribute(compactIndices, 1));
  } else {
    out.setIndex(new THREE.BufferAttribute(nextIndices, 1));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function tuneStandardMaterials(root: THREE.Object3D, isSoftwareGl: boolean, envIntensity = 0.72): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (!isSoftwareGl) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.envMapIntensity = envIntensity;
        if (isSoftwareGl && mat instanceof THREE.MeshPhysicalMaterial && mat.transmission > 0) {
          // Avoid extra transmission render pass on software WebGL
          mat.transmission = 0;
          mat.transparent = true;
          mat.opacity = Math.min(mat.opacity, 0.35);
        }
        mat.needsUpdate = true;
      }
    }
  });
}

// ============================================================================
// PlayStation 1 Console GLB
// ============================================================================

interface ExtractedLidResult {
  lidPivot: THREE.Group;
  discWell: {
    centerX: number;
    topY: number;
    centerZ: number;
    radius: number;
  };
  ledPosition: THREE.Vector3 | null;
}

/**
 * Разделяет меш `Disc_Tray_Lid` на связные компоненты (круглая крышка CD, кнопки POWER/RESET/OPEN и индикатор LED),
 * чтобы при открытии привода поворачивалась только круглая крышка на задней петле, а кнопки оставались на корпусе.
 */
function extractPlayStationLidAndLed(
  normalizedRoot: THREE.Group
): ExtractedLidResult | null {
  normalizedRoot.updateMatrixWorld(true);

  let lidMesh: THREE.Mesh | null = null;
  normalizedRoot.traverse((obj) => {
    if (lidMesh) return;
    if (obj instanceof THREE.Mesh) {
      const parentName = obj.parent?.name ?? '';
      if (/Disc_Tray_Lid/i.test(obj.name) || /Disc_Tray_Lid/i.test(parentName)) {
        lidMesh = obj;
      }
    }
  });

  if (!lidMesh) return null;
  const targetMesh = lidMesh as THREE.Mesh;
  const geo = targetMesh.geometry;
  const posAttr = geo.getAttribute('position');
  if (!posAttr) return null;

  const indexAttr = geo.getIndex();
  const numPts = posAttr.count;
  const numFaces = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(numPts / 3);
  if (numFaces < 12) return null;

  const parent = new Int32Array(numPts);
  for (let i = 0; i < numPts; i += 1) parent[i] = i;
  const find = (x: number): number => {
    let curr = x;
    while (parent[curr] !== curr) {
      parent[curr] = parent[parent[curr]];
      curr = parent[curr];
    }
    return curr;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  unionVerticesByQuantizedPosition(posAttr, 500, union);

  for (let f = 0; f < numFaces; f += 1) {
    const a = indexAttr ? indexAttr.getX(f * 3) : f * 3;
    const b = indexAttr ? indexAttr.getX(f * 3 + 1) : f * 3 + 1;
    const c = indexAttr ? indexAttr.getX(f * 3 + 2) : f * 3 + 2;
    union(a, b);
    union(b, c);
  }

  const rootInv = new THREE.Matrix4().copy(normalizedRoot.matrixWorld).invert();
  const meshToRoot = new THREE.Matrix4().multiplyMatrices(rootInv, targetMesh.matrixWorld);
  const tmpV = new THREE.Vector3();

  interface IslandStats {
    rootId: number;
    faces: number[];
    box: THREE.Box3;
  }

  const islands = new Map<number, IslandStats>();
  for (let f = 0; f < numFaces; f += 1) {
    const a = indexAttr ? indexAttr.getX(f * 3) : f * 3;
    const rootId = find(a);
    let isl = islands.get(rootId);
    if (!isl) {
      isl = { rootId, faces: [], box: new THREE.Box3() };
      islands.set(rootId, isl);
    }
    isl.faces.push(f);
    for (let k = 0; k < 3; k += 1) {
      const vi = indexAttr ? indexAttr.getX(f * 3 + k) : f * 3 + k;
      tmpV.fromBufferAttribute(posAttr, vi).applyMatrix4(meshToRoot);
      isl.box.expandByPoint(tmpV);
    }
  }

  if (islands.size < 2) return null;

  let lidIsland: IslandStats | null = null;
  let ledIsland: IslandStats | null = null;
  const centerTmp = new THREE.Vector3();
  const sizeTmp = new THREE.Vector3();

  for (const isl of islands.values()) {
    isl.box.getCenter(centerTmp);
    isl.box.getSize(sizeTmp);
    const spanX = sizeTmp.x;
    const spanZ = sizeTmp.z;

    if (
      Math.abs(centerTmp.x) < 0.25 &&
      spanX > 1.1 &&
      spanX < 2.1 &&
      spanZ > 1.1 &&
      (!lidIsland || isl.faces.length > lidIsland.faces.length)
    ) {
      lidIsland = isl;
    }

    if (centerTmp.x < -0.65 && centerTmp.z > 0.65 && spanX < 0.12 && spanZ < 0.18) {
      ledIsland = isl;
    }
  }

  if (!lidIsland) return null;

  const restFaces: number[] = [];
  for (const isl of islands.values()) {
    if (isl !== lidIsland) {
      for (let i = 0; i < isl.faces.length; i += 1) {
        restFaces.push(isl.faces[i]);
      }
    }
  }

  const lidGeo = buildSubGeometryFromFaces(geo, lidIsland.faces);
  const restGeo = buildSubGeometryFromFaces(geo, restFaces);

  lidGeo.applyMatrix4(meshToRoot);
  lidGeo.computeBoundingBox();

  const lidBox = lidGeo.boundingBox ?? lidIsland.box;
  const lidCenter = lidBox.getCenter(new THREE.Vector3());
  const lidSize = lidBox.getSize(new THREE.Vector3());
  const hingeY = lidBox.min.y + lidSize.y * 0.42;
  const hingeZ = lidBox.min.z;

  lidGeo.translate(-lidCenter.x, -hingeY, -hingeZ);
  lidGeo.computeBoundingBox();
  lidGeo.computeBoundingSphere();

  const lidPivot = new THREE.Group();
  lidPivot.name = 'psx-glb-lid-pivot';
  lidPivot.position.set(lidCenter.x, hingeY, hingeZ);

  const lidSubMesh = new THREE.Mesh(lidGeo, targetMesh.material);
  lidSubMesh.castShadow = targetMesh.castShadow;
  lidSubMesh.receiveShadow = targetMesh.receiveShadow;
  lidPivot.add(lidSubMesh);
  normalizedRoot.add(lidPivot);

  geo.dispose();
  targetMesh.geometry = restGeo;

  const ledPosition = ledIsland
    ? ledIsland.box.getCenter(new THREE.Vector3())
    : null;

  return {
    lidPivot,
    discWell: {
      centerX: lidCenter.x,
      topY: lidBox.min.y + 0.032,
      centerZ: lidCenter.z,
      radius: Math.min(lidSize.x, lidSize.z) * 0.46,
    },
    ledPosition,
  };
}

/**
 * Загружает и декодирует Draco-сжатую 3D-модель PlayStation 1 (`.glb`),
 * нормализует её масштаб/центр, выделяет откидную круглую крышку CD-привода и возвращает готовый ресурс с `.dispose()`.
 */
export async function loadPlayStationGlbModel(
  isSoftwareGl: boolean,
  url: string = PLAYSTATION_ONE_GLB_URL
): Promise<LoadedPlayStationGlb> {
  const gltf = await parseDracoGlb(url);
  const model = gltf.scene;
  model.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(model);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());

  const targetWidth = 2.68;
  const maxHoriz = Math.max(rawSize.x, 0.001);
  const scaleFactor = targetWidth / maxHoriz;

  const root = new THREE.Group();
  root.name = 'psx-glb-normalized';

  model.scale.multiplyScalar(scaleFactor);
  model.position.set(
    -rawCenter.x * scaleFactor,
    -rawBox.min.y * scaleFactor,
    -rawCenter.z * scaleFactor
  );
  root.add(model);

  tuneStandardMaterials(root, isSoftwareGl, 0.72);

  root.updateMatrixWorld(true);
  const normBox = new THREE.Box3().setFromObject(root);
  const extracted = extractPlayStationLidAndLed(root);

  const discWell = extracted?.discWell ?? {
    centerX: 0,
    topY: normBox.max.y - 0.04,
    centerZ: -0.02,
    radius: 0.76,
  };

  const ledPosition =
    extracted?.ledPosition ??
    new THREE.Vector3(-0.98, normBox.max.y - 0.06, normBox.max.z - 0.06);

  const rearAvPort = new THREE.Vector3(0.42, normBox.max.y * 0.44, normBox.min.z - 0.02);

  return {
    root,
    lidPivot: extracted?.lidPivot ?? null,
    discWell,
    ledPosition,
    rearAvPort,
    dispose() {
      disposeObjectTree(root);
    },
  };
}

// ============================================================================
// NES Console GLB
// ============================================================================

/**
 * Загружает Draco-сжатую 3D-модель консоли NES (`nes_console.glb`),
 * удаляет встроенные в исходник демонстрационные картриджи (TMNT/Zelda),
 * настраивает шарнир передней крышки `NES_Lid`, находит LED и отсек картриджа.
 */
export async function loadNesGlbModel(
  isSoftwareGl: boolean,
  url: string = NES_CONSOLE_GLB_URL
): Promise<LoadedNesGlb> {
  const gltf = await parseDracoGlb(url);
  const model = gltf.scene;

  // Strip embedded demo cartridges (TMNT & gold Zelda) bundled inside the NES console GLB
  const toRemove: THREE.Object3D[] = [];
  const nesRootNode = model.getObjectByName('NES') ?? model;
  for (const child of nesRootNode.children) {
    if (!/NES_/i.test(child.name)) {
      toRemove.push(child);
    }
  }
  for (const obj of toRemove) {
    obj.parent?.remove(obj);
    disposeObjectTree(obj);
  }

  model.updateMatrixWorld(true);

  // Compute console chassis bounding box excluding the open lid so scaling & centering stay exact
  const bodyBox = new THREE.Box3();
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (/NES_Lid/i.test(obj.name) || /NES_Lid/i.test(obj.parent?.name ?? '')) return;
    bodyBox.expandByObject(obj);
  });

  if (bodyBox.isEmpty()) {
    bodyBox.setFromObject(model);
  }

  const bodySize = bodyBox.getSize(new THREE.Vector3());
  const bodyCenter = bodyBox.getCenter(new THREE.Vector3());
  const targetWidth = 2.74;
  const scaleFactor = targetWidth / Math.max(bodySize.x, 0.001);

  const root = new THREE.Group();
  root.name = 'nes-glb-normalized';

  model.scale.multiplyScalar(scaleFactor);
  model.position.set(
    -bodyCenter.x * scaleFactor,
    -bodyBox.min.y * scaleFactor,
    -bodyCenter.z * scaleFactor
  );
  root.add(model);

  tuneStandardMaterials(root, isSoftwareGl, 0.72);
  root.updateMatrixWorld(true);

  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  // Extract NES front cartridge bay door (`NES_Lid`) into a mechanical hinge pivot
  let lidPivot: THREE.Group | null = null;
  let lidMesh: THREE.Mesh | null = null;
  let ledMesh: THREE.Mesh | null = null;
  let cartBedMesh: THREE.Mesh | null = null;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const fullName = `${obj.parent?.name ?? ''}/${obj.name}`;
    if (!lidMesh && /NES_Lid/i.test(fullName)) {
      lidMesh = obj;
    } else if (!ledMesh && /LED/i.test(fullName)) {
      ledMesh = obj;
    } else if (!cartBedMesh && /Cart_Bed_0/i.test(fullName)) {
      cartBedMesh = obj;
    }
  });

  if (lidMesh) {
    const targetLid = lidMesh as THREE.Mesh;
    const meshToRoot = new THREE.Matrix4().multiplyMatrices(rootInv, targetLid.matrixWorld);
    const lidGeo = targetLid.geometry.clone();
    lidGeo.applyMatrix4(meshToRoot);
    lidGeo.computeBoundingBox();

    const lidBox = lidGeo.boundingBox ?? new THREE.Box3();
    const lidCenter = lidBox.getCenter(new THREE.Vector3());
    // Hinge sits along the lower-rear edge of the open lid (raw Y≈8.70, Z≈6.65)
    const hingeX = lidCenter.x;
    const hingeY = lidBox.min.y + 0.31 * scaleFactor;
    const hingeZ = lidBox.min.z + 0.08 * scaleFactor;

    lidGeo.translate(-hingeX, -hingeY, -hingeZ);
    lidGeo.computeBoundingBox();
    lidGeo.computeBoundingSphere();

    lidPivot = new THREE.Group();
    lidPivot.name = 'nes-glb-lid-pivot';
    lidPivot.position.set(hingeX, hingeY, hingeZ);
    // Start closed flush against the front cartridge bay (+90 deg around X)
    lidPivot.rotation.x = Math.PI * 0.5;

    const pivotedMesh = new THREE.Mesh(lidGeo, targetLid.material);
    pivotedMesh.castShadow = targetLid.castShadow;
    pivotedMesh.receiveShadow = targetLid.receiveShadow;
    lidPivot.add(pivotedMesh);
    root.add(lidPivot);

    targetLid.parent?.remove(targetLid);
    targetLid.geometry.dispose();
  }

  // Locate & prepare real Power LED mesh on front-left panel
  let ledMaterial: THREE.MeshStandardMaterial | null = null;
  let ledPosition = new THREE.Vector3(-1.01, 0.28, 1.09);
  if (ledMesh) {
    const targetLed = ledMesh as THREE.Mesh;
    const ledBox = new THREE.Box3().setFromObject(targetLed);
    ledPosition = ledBox.getCenter(new THREE.Vector3());
    if (targetLed.material instanceof THREE.MeshStandardMaterial) {
      const prevMat = targetLed.material;
      const clonedLedMat = prevMat.clone();
      clonedLedMat.color.setHex(0x3a1010);
      clonedLedMat.emissive.setHex(0xff2b2b);
      clonedLedMat.emissiveIntensity = 0;
      clonedLedMat.roughness = 0.2;
      clonedLedMat.metalness = 0.08;
      targetLed.material = clonedLedMat;
      ledMaterial = clonedLedMat;
      disposeReplacedMaterialIfUnused(root, prevMat);
    }
  }

  // Compute normalized body extents (excluding lid) for slot & rear AV coordinates
  const normBodyBox = new THREE.Box3(
    new THREE.Vector3(
      (bodyBox.min.x - bodyCenter.x) * scaleFactor,
      0,
      (bodyBox.min.z - bodyCenter.z) * scaleFactor
    ),
    new THREE.Vector3(
      (bodyBox.max.x - bodyCenter.x) * scaleFactor,
      (bodyBox.max.y - bodyBox.min.y) * scaleFactor,
      (bodyBox.max.z - bodyCenter.z) * scaleFactor
    )
  );

  let slotBay = {
    centerX: -0.22,
    centerY: 0.78,
    minZ: -0.62,
    maxZ: 0.82,
    width: 1.35,
    frontZ: normBodyBox.max.z,
  };

  if (cartBedMesh) {
    const bedBox = new THREE.Box3().setFromObject(cartBedMesh);
    const bedCenter = bedBox.getCenter(new THREE.Vector3());
    const bedSize = bedBox.getSize(new THREE.Vector3());
    slotBay = {
      centerX: bedCenter.x,
      // Front bay opening of NES_Top spans y≈0.63..0.91 (bundled TMNT cart rests at centerY≈0.80);
      // using bedBox.max.y + 0.075 keeps the cartridge centered in the open slot above the sill.
      centerY: Math.max(bedBox.max.y + 0.075, normBodyBox.max.y * 0.82),
      minZ: bedBox.min.z,
      maxZ: bedBox.max.z,
      width: bedSize.x,
      frontZ: normBodyBox.max.z,
    };
  }

  const rearAvPort = new THREE.Vector3(0.46, normBodyBox.max.y * 0.36, normBodyBox.min.z - 0.02);

  return {
    root,
    lidPivot,
    ledPosition,
    ledMaterial,
    slotBay,
    rearAvPort,
    dispose() {
      disposeObjectTree(root);
    },
  };
}

// ============================================================================
// SNES Console GLB
// ============================================================================

/**
 * Загружает Draco-сжатую 3D-модель консоли SNES (`snes_console.glb`),
 * выравнивает её по осям (убирая встроенный поворот +12° по Y),
 * нормализует масштаб и определяет точные координаты слота и LED.
 */
export async function loadSnesGlbModel(
  isSoftwareGl: boolean,
  url: string = SNES_CONSOLE_GLB_URL
): Promise<LoadedSnesGlb> {
  const gltf = await parseDracoGlb(url);
  const model = gltf.scene;

  // Undo the +12 deg baked yaw inside snes_console.glb so front controller ports face +Z cleanly
  const alignGroup = new THREE.Group();
  alignGroup.name = 'snes-glb-align';
  alignGroup.rotation.y = -THREE.MathUtils.degToRad(12);
  alignGroup.add(model);
  alignGroup.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(alignGroup);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());

  const targetWidth = 2.24;
  const scaleFactor = targetWidth / Math.max(rawSize.x, 0.001);

  const root = new THREE.Group();
  root.name = 'snes-glb-normalized';

  alignGroup.scale.multiplyScalar(scaleFactor);
  alignGroup.position.set(
    -rawCenter.x * scaleFactor,
    -rawBox.min.y * scaleFactor,
    -rawCenter.z * scaleFactor
  );
  root.add(alignGroup);

  tuneStandardMaterials(root, isSoftwareGl, 0.72);
  root.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(root);

  let slotMesh: THREE.Mesh | null = null;
  let ledMesh: THREE.Mesh | null = null;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const fullName = `${obj.parent?.name ?? ''}/${obj.name}`;
    if (!slotMesh && /SNES_TOP.*Black/i.test(fullName)) {
      slotMesh = obj;
    } else if (!ledMesh && /LED/i.test(fullName)) {
      ledMesh = obj;
    }
  });

  let slot = {
    centerX: 0,
    topY: normBox.max.y - 0.02,
    centerZ: -0.23,
    width: 1.52,
  };
  if (slotMesh) {
    const slotBox = new THREE.Box3().setFromObject(slotMesh);
    const slotCenter = slotBox.getCenter(new THREE.Vector3());
    const slotSize = slotBox.getSize(new THREE.Vector3());
    slot = {
      centerX: slotCenter.x,
      topY: slotBox.max.y,
      centerZ: slotCenter.z,
      width: slotSize.x,
    };
  }

  let ledMaterial: THREE.MeshStandardMaterial | null = null;
  let ledPosition = new THREE.Vector3(-0.92, normBox.max.y * 0.45, normBox.max.z - 0.02);
  if (ledMesh) {
    const targetLed = ledMesh as THREE.Mesh;
    const ledBox = new THREE.Box3().setFromObject(targetLed);
    ledPosition = ledBox.getCenter(new THREE.Vector3());
    if (targetLed.material instanceof THREE.MeshStandardMaterial) {
      const prevMat = targetLed.material;
      const clonedLedMat = prevMat.clone();
      clonedLedMat.color.setHex(0x3a1014);
      clonedLedMat.emissive.setHex(0xff2b3a);
      clonedLedMat.emissiveIntensity = 0;
      clonedLedMat.roughness = 0.2;
      clonedLedMat.metalness = 0.08;
      targetLed.material = clonedLedMat;
      ledMaterial = clonedLedMat;
      disposeReplacedMaterialIfUnused(root, prevMat);
    }
  }

  const rearAvPort = new THREE.Vector3(0.32, normBox.max.y * 0.36, normBox.min.z - 0.02);

  return {
    root,
    ledPosition,
    ledMaterial,
    slot,
    rearAvPort,
    dispose() {
      disposeObjectTree(root);
    },
  };
}

// ============================================================================
// Sega Mega Drive Console GLB
// ============================================================================

export async function loadSegaMdGlbModel(
  isSoftwareGl: boolean,
  url: string = SEGA_MD_CONSOLE_GLB_URL
): Promise<LoadedTopSlotConsoleGlb> {
  const gltf = await parseDracoGlb(url);
  const model = gltf.scene;

  // Undo baked -74.11 deg yaw in sega_md_console.glb so front controller ports & sloped lip align straight along +Z
  const alignGroup = new THREE.Group();
  alignGroup.name = 'sega-md-glb-align';
  alignGroup.rotation.y = THREE.MathUtils.degToRad(74.11);
  alignGroup.add(model);
  alignGroup.updateMatrixWorld(true);

  // Use precise vertex bounds so the 74.11 deg yaw rotation does not inflate the AABB and shrink the console
  const rawBox = new THREE.Box3().setFromObject(alignGroup, true);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());

  const targetWidth = 2.74;
  const scaleFactor = targetWidth / Math.max(rawSize.x, 0.001);

  const root = new THREE.Group();
  root.name = 'sega-md-glb-normalized';

  alignGroup.scale.multiplyScalar(scaleFactor);
  alignGroup.position.set(
    -rawCenter.x * scaleFactor,
    -rawBox.min.y * scaleFactor,
    -rawCenter.z * scaleFactor
  );
  root.add(alignGroup);

  tuneStandardMaterials(root, isSoftwareGl, 0.78);
  root.updateMatrixWorld(true);

  // Locate built-in emissive-mapped Power LED material so it starts unlit and glows red on power-up
  let ledMaterial: THREE.MeshStandardMaterial | null = null;
  root.traverse((obj) => {
    if (ledMaterial || !(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      if (m instanceof THREE.MeshStandardMaterial && m.emissiveMap) {
        m.emissiveIntensity = 0;
        m.needsUpdate = true;
        ledMaterial = m;
        return;
      }
    }
  });

  const normBox = new THREE.Box3().setFromObject(root, true);
  const normSize = normBox.getSize(new THREE.Vector3());

  // Calibrated to the inner cartridge slot opening inside the circular dome (X in [-0.160, +0.755], Z in [-0.464, -0.268])
  const slot = {
    centerX: 0.298,
    topY: normBox.max.y - 0.06,
    centerZ: -0.365,
    width: Math.min(normSize.x * 0.334, 0.915),
  };

  // Exact 3D location of the circular red Power LED on the front rim of the dome
  const ledPosition = new THREE.Vector3(0.298, 0.51, 0.592);
  // Rear 8-pin A/V OUT jack on the back-left panel
  const rearAvPort = new THREE.Vector3(-0.52, normBox.max.y * 0.32, normBox.min.z - 0.02);

  return {
    root,
    ledPosition,
    ledMaterial,
    slot,
    rearAvPort,
    dispose() {
      disposeObjectTree(root);
    },
  };
}

// ============================================================================
// Nintendo 64 Console GLB
// ============================================================================

export async function loadN64GlbModel(
  isSoftwareGl: boolean,
  url: string = N64_CONSOLE_GLB_URL
): Promise<LoadedTopSlotConsoleGlb> {
  const gltf = await parseDracoGlb(url);
  const model = gltf.scene;

  // Undo baked +16.08 deg yaw in nintendo64_console.glb so all 4 front controller ports align straight along +Z
  const alignGroup = new THREE.Group();
  alignGroup.name = 'n64-glb-align';
  alignGroup.rotation.y = THREE.MathUtils.degToRad(16.08);
  alignGroup.add(model);
  alignGroup.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(alignGroup);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());

  const targetWidth = 2.64;
  const scaleFactor = targetWidth / Math.max(rawSize.x, 0.001);

  const root = new THREE.Group();
  root.name = 'n64-glb-normalized';

  alignGroup.scale.multiplyScalar(scaleFactor);
  alignGroup.position.set(
    -rawCenter.x * scaleFactor,
    -rawBox.min.y * scaleFactor,
    -rawCenter.z * scaleFactor
  );
  root.add(alignGroup);

  tuneStandardMaterials(root, isSoftwareGl, 0.66);
  root.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(root);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const slotCovers: THREE.Mesh[] = [];
  const portMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const fullName = `${obj.parent?.name ?? ''}/${obj.name}`;
    if (/slot_cover_/i.test(fullName)) {
      slotCovers.push(obj);
    } else if (/controller_port_outer/i.test(fullName)) {
      portMeshes.push(obj);
    }
  });

  const combinedSlotBox = new THREE.Box3();
  const slotFlapPivots: Array<{ pivot: THREE.Group; openAngleX: number }> = [];

  for (let i = 0; i < slotCovers.length; i += 1) {
    const coverMesh = slotCovers[i];
    const meshBox = new THREE.Box3().setFromObject(coverMesh);
    combinedSlotBox.union(meshBox);

    const meshToRoot = new THREE.Matrix4().multiplyMatrices(rootInv, coverMesh.matrixWorld);
    const flapGeo = coverMesh.geometry.clone();
    flapGeo.applyMatrix4(meshToRoot);
    flapGeo.computeBoundingBox();

    const fBox = flapGeo.boundingBox ?? meshBox;
    const fCenter = fBox.getCenter(new THREE.Vector3());
    // Rear flap hinges on min.z (tilts downward into bay), front flap hinges on max.z
    const isRearFlap = /slot_cover_1/i.test(`${coverMesh.parent?.name ?? ''}/${coverMesh.name}`);
    const hingeZ = isRearFlap ? fBox.min.z : fBox.max.z;
    const hingeY = fCenter.y;

    flapGeo.translate(-fCenter.x, -hingeY, -hingeZ);
    flapGeo.computeBoundingBox();
    flapGeo.computeBoundingSphere();

    const pivot = new THREE.Group();
    pivot.name = isRearFlap ? 'n64-slot-flap-rear' : 'n64-slot-flap-front';
    pivot.position.set(fCenter.x, hingeY, hingeZ);

    const pivotedMesh = new THREE.Mesh(flapGeo, coverMesh.material);
    pivotedMesh.castShadow = coverMesh.castShadow;
    pivotedMesh.receiveShadow = coverMesh.receiveShadow;
    pivot.add(pivotedMesh);
    root.add(pivot);

    coverMesh.parent?.remove(coverMesh);
    coverMesh.geometry.dispose();

    slotFlapPivots.push({
      pivot,
      openAngleX: isRearFlap ? 1.15 : -1.15,
    });
  }

  let slot = {
    centerX: 0,
    topY: normBox.max.y - 0.14,
    centerZ: -0.34,
    width: 1.44,
  };
  if (!combinedSlotBox.isEmpty()) {
    const slotCenter = combinedSlotBox.getCenter(new THREE.Vector3());
    const slotSize = combinedSlotBox.getSize(new THREE.Vector3());
    slot = {
      centerX: slotCenter.x,
      topY: combinedSlotBox.max.y + 0.04,
      centerZ: slotCenter.z,
      width: Math.max(0.85, slotSize.x),
    };
  }

  let ledPosition = new THREE.Vector3(0, normBox.max.y * 0.56, normBox.max.z - 0.12);
  if (portMeshes.length > 0) {
    const portsBox = new THREE.Box3();
    for (const pm of portMeshes) portsBox.expandByObject(pm);
    const portsCenter = portsBox.getCenter(new THREE.Vector3());
    ledPosition = new THREE.Vector3(
      portsCenter.x,
      portsBox.max.y + 0.08,
      portsBox.max.z + 0.01
    );
  }

  const rearAvPort = new THREE.Vector3(0, normBox.max.y * 0.36, normBox.min.z - 0.02);

  return {
    root,
    slotFlapPivots,
    ledPosition,
    ledMaterial: null,
    slot,
    rearAvPort,
    dispose() {
      disposeObjectTree(root);
    },
  };
}

// ============================================================================
// Sega Saturn Console GLB
// ============================================================================

interface CachedSaturnPartSplit {
  candidateIndex: number;
  vertexCount: number;
  faceCount: number;
  lidFaces: Int32Array;
  restFaces: Int32Array;
}

const saturnLidSplitCache = new Map<string, CachedSaturnPartSplit[]>();

/**
 * Извлекает круглую верхнюю крышку CD-привода Sega Saturn (купол + ободок из двух мешей `pCube12`)
 * в единый шарнир `lidPivot`, чтобы крышка открывалась при установке диска.
 * Использует типизированное пространственное хеширование без строковых ключей и кэширует разбиение граней по URL.
 */
function extractSegaSaturnLid(
  normalizedRoot: THREE.Group,
  normBox: THREE.Box3,
  cacheKey: string
): {
  lidPivot: THREE.Group;
  discWell: {
    centerX: number;
    topY: number;
    centerZ: number;
    radius: number;
  };
} | null {
  normalizedRoot.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(normalizedRoot.matrixWorld).invert();
  const maxY = normBox.max.y;

  const candidateMeshes: THREE.Mesh[] = [];
  normalizedRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (/pCube12/i.test(obj.parent?.name ?? '') || /Saturn_Outside/i.test((obj.material as THREE.Material)?.name ?? '')) {
      const meshBox = new THREE.Box3().setFromObject(obj);
      const size = meshBox.getSize(new THREE.Vector3());
      if (size.x > 2.0 && size.z > 1.8) {
        candidateMeshes.push(obj);
      }
    }
  });

  if (candidateMeshes.length === 0) return null;

  const extractedParts: Array<{
    targetMesh: THREE.Mesh;
    lidGeo: THREE.BufferGeometry;
    restGeo: THREE.BufferGeometry;
    box: THREE.Box3;
  }> = [];

  // Fast path: reuse cached face-index split from previous decode of the same GLB URL
  const cachedSplits = saturnLidSplitCache.get(cacheKey);
  if (cachedSplits && cachedSplits.length > 0) {
    let cacheValid = true;
    const tempParts: typeof extractedParts = [];
    for (let i = 0; i < cachedSplits.length; i += 1) {
      const entry = cachedSplits[i];
      const targetMesh = candidateMeshes[entry.candidateIndex];
      if (!targetMesh) {
        cacheValid = false;
        break;
      }
      const geo = targetMesh.geometry;
      const posAttr = geo.getAttribute('position');
      const indexAttr = geo.getIndex();
      const numPts = posAttr?.count ?? 0;
      const numFaces = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(numPts / 3);
      if (numPts !== entry.vertexCount || numFaces !== entry.faceCount) {
        cacheValid = false;
        break;
      }
      const meshToRoot = new THREE.Matrix4().multiplyMatrices(rootInv, targetMesh.matrixWorld);
      const lidGeo = buildSubGeometryFromFaces(geo, entry.lidFaces);
      const restGeo = buildSubGeometryFromFaces(geo, entry.restFaces);
      lidGeo.applyMatrix4(meshToRoot);
      lidGeo.computeBoundingBox();
      tempParts.push({
        targetMesh,
        lidGeo,
        restGeo,
        box: lidGeo.boundingBox ?? new THREE.Box3(),
      });
    }
    if (cacheValid && tempParts.length > 0) {
      extractedParts.push(...tempParts);
    } else {
      for (const p of tempParts) {
        p.lidGeo.dispose();
        p.restGeo.dispose();
      }
    }
  }

  if (extractedParts.length === 0) {
    const splitsToCache: CachedSaturnPartSplit[] = [];

    for (let ci = 0; ci < candidateMeshes.length; ci += 1) {
      const targetMesh = candidateMeshes[ci];
      const geo = targetMesh.geometry;
      const posAttr = geo.getAttribute('position');
      if (!posAttr) continue;
      const indexAttr = geo.getIndex();
      const numPts = posAttr.count;
      const numFaces = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(numPts / 3);
      if (numFaces < 24) continue;

      const parent = new Int32Array(numPts);
      for (let i = 0; i < numPts; i += 1) parent[i] = i;
      const find = (x: number): number => {
        let curr = x;
        while (parent[curr] !== curr) {
          parent[curr] = parent[parent[curr]];
          curr = parent[curr];
        }
        return curr;
      };
      const union = (a: number, b: number) => {
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent[ra] = rb;
      };

      unionVerticesByQuantizedPosition(posAttr, 20, union);

      for (let f = 0; f < numFaces; f += 1) {
        const a = indexAttr ? indexAttr.getX(f * 3) : f * 3;
        const b = indexAttr ? indexAttr.getX(f * 3 + 1) : f * 3 + 1;
        const c = indexAttr ? indexAttr.getX(f * 3 + 2) : f * 3 + 2;
        union(a, b);
        union(b, c);
      }

      // Map each face's connected-component root to a dense island index [0..islandCount-1]
      const rootToIsland = new Int32Array(numPts);
      rootToIsland.fill(-1);
      const faceIsland = new Int32Array(numFaces);
      let islandCount = 0;
      const faceCountsArr: number[] = [];

      for (let f = 0; f < numFaces; f += 1) {
        const a = indexAttr ? indexAttr.getX(f * 3) : f * 3;
        const rId = find(a);
        let islIdx = rootToIsland[rId];
        if (islIdx === -1) {
          islIdx = islandCount;
          rootToIsland[rId] = islIdx;
          islandCount += 1;
          faceCountsArr.push(0);
        }
        faceIsland[f] = islIdx;
        faceCountsArr[islIdx] += 1;
      }

      // Compute island AABBs in normalized root space in one flat vertex pass (no per-face Vector3 calls)
      const minX = new Float32Array(islandCount).fill(Infinity);
      const minY = new Float32Array(islandCount).fill(Infinity);
      const minZ = new Float32Array(islandCount).fill(Infinity);
      const maxX = new Float32Array(islandCount).fill(-Infinity);
      const maxYArr = new Float32Array(islandCount).fill(-Infinity);
      const maxZ = new Float32Array(islandCount).fill(-Infinity);

      const meshToRoot = new THREE.Matrix4().multiplyMatrices(rootInv, targetMesh.matrixWorld);
      const me = meshToRoot.elements;
      const m0 = me[0], m1 = me[1], m2 = me[2];
      const m4 = me[4], m5 = me[5], m6 = me[6];
      const m8 = me[8], m9 = me[9], m10 = me[10];
      const m12 = me[12], m13 = me[13], m14 = me[14];

      for (let v = 0; v < numPts; v += 1) {
        const islIdx = rootToIsland[find(v)];
        if (islIdx === -1) continue;
        const vx = posAttr.getX(v);
        const vy = posAttr.getY(v);
        const vz = posAttr.getZ(v);
        const wx = m0 * vx + m4 * vy + m8 * vz + m12;
        const wy = m1 * vx + m5 * vy + m9 * vz + m13;
        const wz = m2 * vx + m6 * vy + m10 * vz + m14;
        if (wx < minX[islIdx]) minX[islIdx] = wx;
        if (wy < minY[islIdx]) minY[islIdx] = wy;
        if (wz < minZ[islIdx]) minZ[islIdx] = wz;
        if (wx > maxX[islIdx]) maxX[islIdx] = wx;
        if (wy > maxYArr[islIdx]) maxYArr[islIdx] = wy;
        if (wz > maxZ[islIdx]) maxZ[islIdx] = wz;
      }

      let bestLidIdx = -1;
      let bestLidFaceCount = 0;
      for (let islIdx = 0; islIdx < islandCount; islIdx += 1) {
        const cx = (minX[islIdx] + maxX[islIdx]) * 0.5;
        const sx = maxX[islIdx] - minX[islIdx];
        const sz = maxZ[islIdx] - minZ[islIdx];
        const fCount = faceCountsArr[islIdx];
        // Match centered circular CD drive lid & its beveled rim on the top surface
        if (
          Math.abs(cx) < 0.22 &&
          sx > 1.25 &&
          sx < 1.95 &&
          sz > 1.15 &&
          sz < 1.95 &&
          minY[islIdx] > maxY * 0.62 &&
          fCount > bestLidFaceCount
        ) {
          bestLidIdx = islIdx;
          bestLidFaceCount = fCount;
        }
      }

      if (bestLidIdx === -1) continue;

      const lidFaces = new Int32Array(bestLidFaceCount);
      const restFaces = new Int32Array(numFaces - bestLidFaceCount);
      let lidCursor = 0;
      let restCursor = 0;
      for (let f = 0; f < numFaces; f += 1) {
        if (faceIsland[f] === bestLidIdx) {
          lidFaces[lidCursor] = f;
          lidCursor += 1;
        } else {
          restFaces[restCursor] = f;
          restCursor += 1;
        }
      }

      splitsToCache.push({
        candidateIndex: ci,
        vertexCount: numPts,
        faceCount: numFaces,
        lidFaces,
        restFaces,
      });

      const lidGeo = buildSubGeometryFromFaces(geo, lidFaces);
      const restGeo = buildSubGeometryFromFaces(geo, restFaces);
      lidGeo.applyMatrix4(meshToRoot);
      lidGeo.computeBoundingBox();

      const fallbackBox = new THREE.Box3(
        new THREE.Vector3(minX[bestLidIdx], minY[bestLidIdx], minZ[bestLidIdx]),
        new THREE.Vector3(maxX[bestLidIdx], maxYArr[bestLidIdx], maxZ[bestLidIdx])
      );

      extractedParts.push({
        targetMesh,
        lidGeo,
        restGeo,
        box: lidGeo.boundingBox ?? fallbackBox,
      });
    }

    if (splitsToCache.length > 0) {
      saturnLidSplitCache.set(cacheKey, splitsToCache);
    }
  }

  if (extractedParts.length === 0) return null;

  const combinedLidBox = new THREE.Box3();
  for (const part of extractedParts) {
    combinedLidBox.union(part.box);
  }
  const lidCenter = combinedLidBox.getCenter(new THREE.Vector3());
  const lidSize = combinedLidBox.getSize(new THREE.Vector3());
  const hingeY = combinedLidBox.min.y + lidSize.y * 0.36;
  const hingeZ = combinedLidBox.min.z;

  const lidPivot = new THREE.Group();
  lidPivot.name = 'saturn-glb-lid-pivot';
  lidPivot.position.set(lidCenter.x, hingeY, hingeZ);

  for (const part of extractedParts) {
    part.lidGeo.translate(-lidCenter.x, -hingeY, -hingeZ);
    part.lidGeo.computeBoundingBox();
    part.lidGeo.computeBoundingSphere();

    const lidMesh = new THREE.Mesh(part.lidGeo, part.targetMesh.material);
    lidMesh.castShadow = part.targetMesh.castShadow;
    lidMesh.receiveShadow = part.targetMesh.receiveShadow;
    lidPivot.add(lidMesh);

    part.targetMesh.geometry.dispose();
    part.targetMesh.geometry = part.restGeo;
  }

  normalizedRoot.add(lidPivot);

  return {
    lidPivot,
    discWell: {
      centerX: lidCenter.x,
      topY: combinedLidBox.min.y + 0.025,
      centerZ: lidCenter.z,
      radius: Math.min(lidSize.x, lidSize.z) * 0.45,
    },
  };
}

export async function loadSegaSaturnGlbModel(
  isSoftwareGl: boolean,
  url: string = SEGA_SATURN_CONSOLE_GLB_URL
): Promise<LoadedSegaSaturnGlb> {
  const gltf = await parseDracoGlb(url);
  const model = gltf.scene;
  model.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(model);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());

  const targetWidth = 2.74;
  const scaleFactor = targetWidth / Math.max(rawSize.x, 0.001);

  const root = new THREE.Group();
  root.name = 'sega-saturn-glb-normalized';

  model.scale.multiplyScalar(scaleFactor);
  model.position.set(
    -rawCenter.x * scaleFactor,
    -rawBox.min.y * scaleFactor,
    -rawCenter.z * scaleFactor
  );
  root.add(model);

  tuneStandardMaterials(root, isSoftwareGl, 0.68);
  root.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(root);
  const extracted = extractSegaSaturnLid(root, normBox, url);

  const discWell = extracted?.discWell ?? {
    centerX: 0,
    topY: normBox.max.y - 0.06,
    centerZ: 0.12,
    radius: 0.74,
  };

  // Position LED beside the front-left power button (`pCylinder9`)
  let ledPosition = new THREE.Vector3(-0.96, normBox.max.y * 0.74, normBox.max.z - 0.08);
  const leftBtn = root.getObjectByName('pCylinder9');
  if (leftBtn) {
    const btnBox = new THREE.Box3().setFromObject(leftBtn);
    const btnCenter = btnBox.getCenter(new THREE.Vector3());
    ledPosition = new THREE.Vector3(btnCenter.x - 0.18, btnBox.max.y - 0.02, btnBox.max.z + 0.04);
  }

  const rearAvPort = new THREE.Vector3(0.45, normBox.max.y * 0.36, normBox.min.z - 0.02);

  return {
    root,
    lidPivot: extracted?.lidPivot ?? null,
    discWell,
    ledPosition,
    rearAvPort,
    dispose() {
      disposeObjectTree(root);
    },
  };
}

// ============================================================================
// Game Boy Color Console GLB
// ============================================================================

export async function loadGbGlbModel(
  isSoftwareGl: boolean,
  url: string = GB_CONSOLE_GLB_URL
): Promise<LoadedTopSlotConsoleGlb> {
  const gltf = await parseDracoGlb(url);
  const model = gltf.scene;
  model.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(model);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());

  const targetHeight = 2.26;
  const scaleFactor = targetHeight / Math.max(rawSize.y, 0.001);

  const root = new THREE.Group();
  root.name = 'gb-glb-normalized';

  model.scale.multiplyScalar(scaleFactor);
  model.position.set(
    -rawCenter.x * scaleFactor,
    -rawBox.min.y * scaleFactor,
    -rawCenter.z * scaleFactor
  );
  root.add(model);

  tuneStandardMaterials(root, isSoftwareGl, 0.65);
  root.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(root);
  const normSize = normBox.getSize(new THREE.Vector3());

  let screenMaterial: THREE.MeshStandardMaterial | null = null;
  let ledPosition = new THREE.Vector3(-0.46, normBox.max.y * 0.72, normBox.max.z + 0.008);

  const replacedScreenMats: THREE.Material[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (/Plane001/i.test(obj.name) || /Plane001/i.test(obj.parent?.name ?? '')) {
      const scrBox = new THREE.Box3().setFromObject(obj);
      const scrCenter = scrBox.getCenter(new THREE.Vector3());
      ledPosition = new THREE.Vector3(
        scrBox.min.x + 0.12,
        scrCenter.y + 0.06,
        scrBox.max.z + 0.015
      );
      if (obj.material instanceof THREE.MeshStandardMaterial) {
        const prevMat = obj.material;
        const cloned = prevMat.clone();
        cloned.emissive.setHex(0x88b04b);
        cloned.emissiveIntensity = 0;
        obj.material = cloned;
        screenMaterial = cloned;
        replacedScreenMats.push(prevMat);
      }
    }
  });
  for (let i = 0; i < replacedScreenMats.length; i += 1) {
    disposeReplacedMaterialIfUnused(root, replacedScreenMats[i]);
  }

  // Rear-top cartridge slot recess on -Z back of the Game Boy Color
  const slot = {
    centerX: 0,
    topY: normBox.max.y,
    centerZ: normBox.min.z + normSize.z * 0.24,
    width: normSize.x * 0.76,
  };

  const rearAvPort = new THREE.Vector3(0.42, normBox.max.y * 0.16, normBox.min.z - 0.02);

  return {
    root,
    ledPosition,
    ledMaterial: null,
    screenMaterial,
    slot,
    rearAvPort,
    dispose() {
      disposeObjectTree(root);
    },
  };
}

// ============================================================================
// Game Boy Advance Console GLB
// ============================================================================

export async function loadGbaGlbModel(
  isSoftwareGl: boolean,
  url: string = GBA_CONSOLE_GLB_URL
): Promise<LoadedTopSlotConsoleGlb> {
  const gltf = await parseDracoGlb(url);
  const model = gltf.scene;

  // Rotate -90 deg around Y so front screen/controls (+X in source) face +Z toward viewer and body spans X
  const alignGroup = new THREE.Group();
  alignGroup.name = 'gba-glb-align';
  alignGroup.rotation.y = -Math.PI / 2;
  alignGroup.add(model);
  alignGroup.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(alignGroup);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());

  const targetWidth = 2.62;
  const scaleFactor = targetWidth / Math.max(rawSize.x, 0.001);

  const root = new THREE.Group();
  root.name = 'gba-glb-normalized';

  alignGroup.scale.multiplyScalar(scaleFactor);
  alignGroup.position.set(
    -rawCenter.x * scaleFactor,
    -rawBox.min.y * scaleFactor,
    -rawCenter.z * scaleFactor
  );
  root.add(alignGroup);

  tuneStandardMaterials(root, isSoftwareGl, 0.68);
  root.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(root);
  const normSize = normBox.getSize(new THREE.Vector3());

  const slot = {
    centerX: 0,
    topY: normBox.max.y,
    centerZ: normBox.min.z + normSize.z * 0.34,
    width: normSize.x * 0.42,
  };

  const ledPosition = new THREE.Vector3(
    normSize.x * 0.25,
    normBox.max.y * 0.74,
    normBox.max.z + 0.008
  );
  const rearAvPort = new THREE.Vector3(0, normBox.max.y * 0.34, normBox.min.z - 0.02);

  return {
    root,
    ledPosition,
    ledMaterial: null,
    slot,
    rearAvPort,
    dispose() {
      disposeObjectTree(root);
    },
  };
}

// ============================================================================
// Cartridge GLB Shared Templates (NES, SNES, Sega MD, N64, GB, GBA)
// ============================================================================

/**
 * Разделяет меш этикетки GLB-картриджа на лицевую часть (нормали к `+X`) и верхний загиб,
 * проецируя на лицевую геометрию чистые планарные UV `[0..1, 0..1]` под индивидуальную обложку игры.
 */
function splitAndProjectFrontLabel(
  bakedLabelGeo: THREE.BufferGeometry
): {
  frontGeo: THREE.BufferGeometry;
  wrapGeo: THREE.BufferGeometry | null;
} {
  const posAttr = bakedLabelGeo.getAttribute('position');
  const indexAttr = bakedLabelGeo.getIndex();
  const numFaces = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const frontFaces: number[] = [];
  const flippedFrontFaces: number[] = [];
  const wrapFaces: number[] = [];

  for (let f = 0; f < numFaces; f += 1) {
    const i0 = indexAttr ? indexAttr.getX(f * 3) : f * 3;
    const i1 = indexAttr ? indexAttr.getX(f * 3 + 1) : f * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(f * 3 + 2) : f * 3 + 2;
    a.fromBufferAttribute(posAttr, i0);
    b.fromBufferAttribute(posAttr, i1);
    c.fromBufferAttribute(posAttr, i2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac);
    const len = normal.length();
    if (len > 1e-8) {
      normal.divideScalar(len);
    }
    if (normal.x > 0.62) {
      frontFaces.push(f);
    } else if (normal.x < -0.62) {
      flippedFrontFaces.push(f);
    } else {
      wrapFaces.push(f);
    }
  }

  const shouldFlipWinding = frontFaces.length === 0 && flippedFrontFaces.length > 0;
  const chosenFrontFaces =
    frontFaces.length > 0
      ? frontFaces
      : flippedFrontFaces.length > 0
        ? flippedFrontFaces
        : Array.from({ length: numFaces }, (_, i) => i);

  const frontGeo = buildSubGeometryFromFaces(bakedLabelGeo, chosenFrontFaces);
  if (shouldFlipWinding) {
    const idx = frontGeo.getIndex();
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        const bIdx = idx.getX(i + 1);
        const cIdx = idx.getX(i + 2);
        idx.setX(i + 1, cIdx);
        idx.setX(i + 2, bIdx);
      }
      idx.needsUpdate = true;
    }
  }
  frontGeo.computeBoundingBox();

  const box = frontGeo.boundingBox ?? new THREE.Box3();
  const spanZ = Math.max(box.max.z - box.min.z, 1e-4);
  const spanY = Math.max(box.max.y - box.min.y, 1e-4);

  const fPos = frontGeo.getAttribute('position');
  const uvArr = new Float32Array(fPos.count * 2);
  for (let i = 0; i < fPos.count; i += 1) {
    // Nudge front label +0.0016 along +X to avoid any z-fighting against the cartridge recess
    fPos.setX(i, fPos.getX(i) + 0.0016);
    const z = fPos.getZ(i);
    const y = fPos.getY(i);
    // Viewing +X front with +Y up: +Z is viewer left (u=0), -Z is viewer right (u=1)
    uvArr[i * 2] = THREE.MathUtils.clamp((box.max.z - z) / spanZ, 0, 1);
    uvArr[i * 2 + 1] = THREE.MathUtils.clamp((y - box.min.y) / spanY, 0, 1);
  }
  fPos.needsUpdate = true;
  frontGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  frontGeo.computeVertexNormals();
  frontGeo.computeBoundingBox();
  frontGeo.computeBoundingSphere();

  const wrapGeo = wrapFaces.length > 0 ? buildSubGeometryFromFaces(bakedLabelGeo, wrapFaces) : null;
  return { frontGeo, wrapGeo };
}

export function getCachedCartridgeGlbTemplate(
  core: GlbCartridgeCore
): GlbCartridgeTemplate | null {
  return cachedCartridgeTemplates.get(core) ?? null;
}

export function prefetchCartridgeGlb(core: GlbCartridgeCore): Promise<ArrayBuffer> {
  return prefetchDracoGlb(CARTRIDGE_GLB_URL_BY_CORE[core]);
}

/**
 * Загружает, выравнивает и кэширует общий шаблон 3D-картриджа из `.glb`.
 * Все картриджи одной платформы переиспользуют геометрию и общие затемняемые материалы корпуса.
 */
export function loadCartridgeGlbTemplate(
  core: GlbCartridgeCore,
  isSoftwareGl: boolean
): Promise<GlbCartridgeTemplate> {
  const cached = cachedCartridgeTemplates.get(core);
  if (cached) return Promise.resolve(cached);

  const pending = pendingCartridgeTemplates.get(core);
  if (pending) return pending;

  const url = CARTRIDGE_GLB_URL_BY_CORE[core];
  const loadEpoch = templateEpoch;

  const promise = parseDracoGlb(url)
    .then((gltf) => {
      const model = gltf.scene;

      // Strip extraneous display table bundled inside sega_md_cartridge.glb before computing bounds
      if (core === 'segaMD') {
        const toStrip: THREE.Object3D[] = [];
        model.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          const matName = rawMat?.name ?? '';
          const fullName = `${obj.parent?.name ?? ''}/${obj.name}`;
          if (/Table/i.test(matName) || /Object_37|Object_39/i.test(fullName)) {
            toStrip.push(obj);
          }
        });
        for (const obj of toStrip) {
          obj.parent?.remove(obj);
          disposeObjectTree(obj);
        }
      }

      // Orient model into exact CartridgeRig space:
      // +X = front artwork face, +Y = bottom pins (y=0) to top grip, +Z = spine facing shelf viewer
      const alignGroup = new THREE.Group();
      if (core === 'nes') {
        // Undo -9 deg baked XZ yaw, then stand upright (+Y front -> +X, -X top -> +Y, +Z left -> +Z)
        const yawFix = new THREE.Group();
        yawFix.rotation.y = THREE.MathUtils.degToRad(9);
        yawFix.add(model);
        alignGroup.rotation.z = -Math.PI / 2;
        alignGroup.add(yawFix);
      } else if (core === 'snes') {
        // Compute exact un-rotation from the SNES_Cart node so localX -> -Z, localY -> +Y, localZ(front) -> +X
        model.updateMatrixWorld(true);
        let refQuat = new THREE.Quaternion();
        model.traverse((obj) => {
          if (/SNES_Cart\|Dupli/i.test(obj.name)) {
            obj.getWorldQuaternion(refQuat);
          }
        });
        const targetBasis = new THREE.Matrix4().makeBasis(
          new THREE.Vector3(0, 0, -1),
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(1, 0, 0)
        );
        const qTarget = new THREE.Quaternion().setFromRotationMatrix(targetBasis);
        const qFix = qTarget.multiply(refQuat.clone().invert());
        alignGroup.quaternion.copy(qFix);
        alignGroup.add(model);
      } else if (core === 'segaMD') {
        // Dbt_Lablel faces [-0.9754, 0, +0.2204] (-X tilted +12.74 deg); rotate PI - 12.74 deg around Y -> dead +X
        alignGroup.rotation.y = Math.PI - THREE.MathUtils.degToRad(12.74);
        alignGroup.add(model);
      } else if (core === 'n64') {
        // Source model stands upright (+Y) with front label facing +Z and width along X -> rotate +90 deg Y
        alignGroup.rotation.y = Math.PI / 2;
        alignGroup.add(model);
      } else if (core === 'gb') {
        // gb_cartridge.glb has a baked -30 deg Z roll inside vertex data; straighten upright first, then +90 deg Y
        const rollFix = new THREE.Group();
        rollFix.rotation.z = Math.PI / 6;
        rollFix.add(model);
        alignGroup.rotation.y = Math.PI / 2;
        alignGroup.add(rollFix);
      } else {
        // GBA cartridge lies flat: +Y = front label, -Z = raised top grip lip, +Z = bottom pins, X = width
        // Right-handed basis: localX -> (0,0,-1), localY -> (1,0,0), localZ -> (0,-1,0)
        const gbaBasis = new THREE.Matrix4().makeBasis(
          new THREE.Vector3(0, 0, -1),
          new THREE.Vector3(1, 0, 0),
          new THREE.Vector3(0, -1, 0)
        );
        alignGroup.quaternion.setFromRotationMatrix(gbaBasis);
        alignGroup.add(model);
      }

      alignGroup.updateMatrixWorld(true);
      const usePreciseBounds = core === 'segaMD';
      const rawBox = new THREE.Box3().setFromObject(alignGroup, usePreciseBounds);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const rawCenter = rawBox.getCenter(new THREE.Vector3());

      // Uniformly scale to match authentic shelf proportions without distortion
      let scaleFactor: number;
      if (core === 'nes') {
        scaleFactor = 1.92 / Math.max(rawSize.y, 0.001);
      } else if (core === 'snes') {
        scaleFactor = 2.02 / Math.max(rawSize.z, 0.001);
      } else if (core === 'segaMD') {
        scaleFactor = 1.72 / Math.max(rawSize.z, 0.001);
      } else if (core === 'n64') {
        scaleFactor = 1.96 / Math.max(rawSize.z, 0.001);
      } else if (core === 'gb') {
        scaleFactor = 1.26 / Math.max(rawSize.y, 0.001);
      } else {
        scaleFactor = 1.48 / Math.max(rawSize.z, 0.001);
      }

      const normRoot = new THREE.Group();
      alignGroup.scale.multiplyScalar(scaleFactor);
      alignGroup.position.set(
        -rawCenter.x * scaleFactor,
        -rawBox.min.y * scaleFactor,
        -rawCenter.z * scaleFactor
      );
      normRoot.add(alignGroup);
      normRoot.updateMatrixWorld(true);

      const normBox = new THREE.Box3().setFromObject(normRoot, usePreciseBounds);
      const normSize = normBox.getSize(new THREE.Vector3());
      const spineWidth = normSize.x;
      const height = normSize.y;
      const depth = normSize.z;

      const rootInv = new THREE.Matrix4().copy(normRoot.matrixWorld).invert();
      const shellParts: GlbCartridgeShellPart[] = [];
      const dimmables: Array<{ mat: THREE.MeshStandardMaterial; baseColor: THREE.Color }> = [];
      const ownedMaterials = new Set<THREE.MeshStandardMaterial>();
      const sourceToClonedMat = new Map<
        THREE.Material,
        { shelfMat: THREE.MeshStandardMaterial; activeMat: THREE.MeshStandardMaterial }
      >();

      const getMatPair = (
        srcMat: THREE.Material
      ): { shelfMat: THREE.MeshStandardMaterial; activeMat: THREE.MeshStandardMaterial } => {
        const existing = sourceToClonedMat.get(srcMat);
        if (existing) return existing;

        const baseStd =
          srcMat instanceof THREE.MeshStandardMaterial
            ? srcMat
            : new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.55, metalness: 0.08 });

        const shelfMat = baseStd.clone();
        shelfMat.emissive.setHex(0x000000);
        shelfMat.emissiveIntensity = 0;
        shelfMat.roughness = Math.min(0.65, Math.max(0.55, shelfMat.roughness));
        shelfMat.envMapIntensity = 0.3;

        // Prevent pitch-black or ultra-dark plastic shells from vanishing into dark walnut shelves
        if (!shelfMat.map) {
          const lum =
            shelfMat.color.r * 0.2126 +
            shelfMat.color.g * 0.7152 +
            shelfMat.color.b * 0.0722;
          if (lum < 0.03) {
            if (core === 'gba') {
              shelfMat.color.setHex(0x283464);
            } else {
              shelfMat.color.setHex(0x23262f);
            }
          }
        }
        if (isSoftwareGl && shelfMat instanceof THREE.MeshPhysicalMaterial && shelfMat.transmission > 0) {
          shelfMat.transmission = 0;
        }
        shelfMat.needsUpdate = true;

        const activeMat = shelfMat.clone();
        activeMat.needsUpdate = true;

        dimmables.push({ mat: shelfMat, baseColor: shelfMat.color.clone() });
        ownedMaterials.add(shelfMat);
        ownedMaterials.add(activeMat);

        const pair = { shelfMat, activeMat };
        sourceToClonedMat.set(srcMat, pair);
        return pair;
      };

      let frontLabelGeometry: THREE.BufferGeometry | null = null;
      const labelRegexByCore: Record<GlbCartridgeCore, RegExp> = {
        nes: /Label_Godzilla/i,
        snes: /Label_FFVI/i,
        segaMD: /Dbt_Lablel|Object_12|Object_14/i,
        n64: /LogoMaterial/i,
        gb: /silver_label/i,
        gba: /CardridgeLogo|Object_1|Object_5/i,
      };
      const labelNameRegex = labelRegexByCore[core];

      const wrapColorByCore: Record<GlbCartridgeCore, number> = {
        nes: 0x1e2028,
        snes: 0x262238,
        segaMD: 0x1b1e28,
        n64: 0x2c303a,
        gb: 0x2a2f3a,
        gba: 0x232c52,
      };

      // Dedicated neutral dark wrap material for the curved top strip of the original sticker
      const wrapShelfMat = new THREE.MeshStandardMaterial({
        color: wrapColorByCore[core],
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.56,
        metalness: 0.05,
        envMapIntensity: 0.3,
      });
      const wrapActiveMat = wrapShelfMat.clone();
      dimmables.push({ mat: wrapShelfMat, baseColor: wrapShelfMat.color.clone() });
      ownedMaterials.add(wrapShelfMat);
      ownedMaterials.add(wrapActiveMat);

      normRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const fullName = `${obj.parent?.name ?? ''}/${obj.name}/${rawMat?.name ?? ''}`;
        const bakedGeo = obj.geometry.clone();
        const meshToRoot = new THREE.Matrix4().multiplyMatrices(rootInv, obj.matrixWorld);
        bakedGeo.applyMatrix4(meshToRoot);
        bakedGeo.computeBoundingBox();
        bakedGeo.computeBoundingSphere();

        if (!frontLabelGeometry && labelNameRegex.test(fullName)) {
          const { frontGeo, wrapGeo } = splitAndProjectFrontLabel(bakedGeo);
          bakedGeo.dispose();
          frontLabelGeometry = frontGeo;
          if (wrapGeo) {
            shellParts.push({
              geometry: wrapGeo,
              shelfMat: wrapShelfMat,
              activeMat: wrapActiveMat,
            });
          }
          return;
        }

        const { shelfMat, activeMat } = getMatPair(rawMat);
        shellParts.push({
          geometry: bakedGeo,
          shelfMat,
          activeMat,
        });
      });

      // Dispose original parsed GLTF scene (all cloned materials keep their own textures or share safely)
      // Note: .clone() shares texture references, so dispose ONLY geometries and unreferenced materials on `model`.
      const clonedTextures = new Set<THREE.Texture>();
      for (const m of ownedMaterials) {
        if (m.map) clonedTextures.add(m.map);
        if (m.normalMap) clonedTextures.add(m.normalMap);
        if (m.roughnessMap) clonedTextures.add(m.roughnessMap);
        if (m.metalnessMap) clonedTextures.add(m.metalnessMap);
        if (m.aoMap) clonedTextures.add(m.aoMap);
      }
      const disposedSrcGeos = new Set<THREE.BufferGeometry>();
      const disposedSrcMats = new Set<THREE.Material>();
      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.geometry && !disposedSrcGeos.has(obj.geometry)) {
          disposedSrcGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m || disposedSrcMats.has(m)) continue;
          disposedSrcMats.add(m);
          const std = m as THREE.MeshStandardMaterial;
          const texList = [
            std.map,
            std.normalMap,
            std.roughnessMap,
            std.metalnessMap,
            std.aoMap,
            std.emissiveMap,
            std.alphaMap,
            std.bumpMap,
          ];
          for (const t of texList) {
            if (t && !clonedTextures.has(t)) {
              t.dispose();
            }
          }
          m.dispose();
        }
      });

      if (!frontLabelGeometry) {
        // Fallback flat plane if label mesh was not found
        const fallbackW = core === 'nes' ? depth * 0.54 : depth * 0.68;
        const fallbackH = core === 'nes' ? height * 0.68 : height * 0.56;
        const fallbackGeo = new THREE.PlaneGeometry(fallbackW, fallbackH);
        fallbackGeo.rotateY(Math.PI / 2);
        fallbackGeo.translate(spineWidth * 0.5 + 0.004, height * 0.54, core === 'nes' ? -0.2 : 0);
        frontLabelGeometry = fallbackGeo;
      }

      const spineHeightRatio =
        core === 'nes' ? 0.78 : core === 'gba' ? 0.64 : core === 'gb' ? 0.72 : 0.74;
      const spinePlaneGeometry = new THREE.PlaneGeometry(
        Math.max(0.11, spineWidth * 0.72),
        height * spineHeightRatio
      );
      const spinePlanePosition = new THREE.Vector3(
        0,
        height * (core === 'nes' ? 0.54 : 0.5),
        normBox.max.z + 0.004
      );

      let lastDim = -1;
      let currentClipPlanes: THREE.Plane[] | null = null;
      const template: GlbCartridgeTemplate = {
        core,
        spineWidth,
        height,
        depth,
        shellParts,
        frontLabelGeometry,
        spinePlaneGeometry,
        spinePlanePosition,
        setShelfDim(dimFactor: number) {
          const clamped = Math.max(0, Math.min(1, dimFactor));
          if (Math.abs(clamped - lastDim) < 0.004) return;
          lastDim = clamped;
          const brightness = 1 - clamped * 0.62;
          for (let i = 0; i < dimmables.length; i += 1) {
            const entry = dimmables[i];
            entry.mat.color.copy(entry.baseColor).multiplyScalar(brightness);
          }
        },
        setClippingPlanes(planes: THREE.Plane[] | null) {
          if (currentClipPlanes === planes) return;
          currentClipPlanes = planes;
          const hasClip = Boolean(planes && planes.length > 0);
          for (let i = 0; i < shellParts.length; i += 1) {
            const part = shellParts[i];
            part.shelfMat.clippingPlanes = planes;
            part.shelfMat.clipShadows = hasClip;
            part.shelfMat.needsUpdate = true;
            part.activeMat.clippingPlanes = planes;
            part.activeMat.clipShadows = hasClip;
            part.activeMat.needsUpdate = true;
          }
        },
        dispose() {
          for (let i = 0; i < shellParts.length; i += 1) {
            shellParts[i].geometry.dispose();
          }
          frontLabelGeometry?.dispose();
          spinePlaneGeometry.dispose();
          for (const t of clonedTextures) {
            t.dispose();
          }
          for (const m of ownedMaterials) {
            m.dispose();
          }
        },
      };

      if (loadEpoch !== templateEpoch) {
        template.dispose();
        throw new Error('Cartridge template load cancelled after scene unmount');
      }

      cachedCartridgeTemplates.set(core, template);
      pendingCartridgeTemplates.delete(core);
      return template;
    })
    .catch((err) => {
      pendingCartridgeTemplates.delete(core);
      throw err;
    });

  pendingCartridgeTemplates.set(core, promise);
  return promise;
}
