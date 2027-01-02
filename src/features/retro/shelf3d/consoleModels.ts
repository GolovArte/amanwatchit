import * as THREE from 'three';
import type { EmulatorCore } from '../emulatorConfig';
import type { MediaVisualKey } from './textures';
import {
  GB_CONSOLE_GLB_URL,
  GBA_CONSOLE_GLB_URL,
  loadGbGlbModel,
  loadGbaGlbModel,
  loadN64GlbModel,
  loadNesGlbModel,
  loadPlayStationGlbModel,
  loadSegaMdGlbModel,
  loadSegaSaturnGlbModel,
  loadSnesGlbModel,
  N64_CONSOLE_GLB_URL,
  NES_CONSOLE_GLB_URL,
  PLAYSTATION_ONE_GLB_URL,
  prefetchDracoGlb,
  SEGA_MD_CONSOLE_GLB_URL,
  SEGA_SATURN_CONSOLE_GLB_URL,
  SNES_CONSOLE_GLB_URL,
  type LoadedNesGlb,
  type LoadedPlayStationGlb,
  type LoadedSegaSaturnGlb,
  type LoadedSnesGlb,
  type LoadedTopSlotConsoleGlb,
} from './dracoGltfLoader';

export type ConsoleMediaType = 'cartridge' | 'disc';

export interface ConsoleRig {
  readonly core: EmulatorCore;
  readonly mediaType: ConsoleMediaType;
  readonly group: THREE.Group;
  /** Target console showcase scale & orientation */
  readonly showcaseScale: number;
  readonly showcaseRotX: number;
  readonly showcaseRotY: number;
  /** Local coordinates inside `group` for cartridge slot entry & fully seated depth */
  readonly slotEntryLocal: THREE.Vector3;
  readonly slotSeatedLocal: THREE.Vector3;
  /** Local quaternion orienting a CartridgeRig (pivot y=0, front +X, width Z) into the console slot */
  readonly slotCartridgeQuat: THREE.Quaternion;
  /** Uniform scale applied to the CartridgeRig so it matches this console's slot cleanly */
  readonly slotCartridgeScale: number;
  /** Primary recoil axis in local console space when media locks in */
  readonly recoilAxis: 'y' | 'z';
  /** Local coordinates of the circular disc spindle (for disc consoles) */
  readonly spindleEntryLocal?: THREE.Vector3;
  readonly spindleSeatedLocal?: THREE.Vector3;
  /** Animated procedural CD disc mesh group (only present for disc consoles) */
  readonly discGroup?: THREE.Group;
  /** Hinged flap / CD drive lid openness in [0, 1] */
  setLidOpen: (amount01: number) => void;
  /** Emissive power LED intensity in [0, 1] */
  setLedIntensity: (intensity01: number) => void;
  /** Traveling luminous video signal pulse along rear AV cable */
  setCablePulse: (progress01: number, active: boolean) => void;
  /** Spins the optical disc inside the drive while closing (disc consoles only) */
  advanceDiscSpin: (dt: number) => void;
  /** Disposes every geometry, material, and procedural texture created for this console */
  dispose: () => void;
}

interface BuilderTracker {
  trackGeo: <T extends THREE.BufferGeometry>(geo: T) => T;
  trackMat: <T extends THREE.Material>(mat: T) => T;
  trackTex: <T extends THREE.Texture>(tex: T) => T;
  addMesh: (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx?: number,
    ry?: number,
    rz?: number
  ) => THREE.Mesh;
  disposeAll: () => void;
}

function createTracker(isSoftwareGl: boolean): BuilderTracker {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geos.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    mats.push(mat);
    return mat;
  };
  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    textures.push(tex);
    return tex;
  };

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rx !== 0 || ry !== 0 || rz !== 0) {
      mesh.rotation.set(rx, ry, rz);
    }
    if (!isSoftwareGl && !mat.transparent) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    parent.add(mesh);
    return mesh;
  };

  const disposeAll = () => {
    for (let i = 0; i < geos.length; i += 1) geos[i].dispose();
    for (let i = 0; i < mats.length; i += 1) mats[i].dispose();
    for (let i = 0; i < textures.length; i += 1) textures[i].dispose();
    geos.length = 0;
    mats.length = 0;
    textures.length = 0;
  };

  return { trackGeo, trackMat, trackTex, addMesh, disposeAll };
}

/**
 * Computes exact right-handed quaternion for top-loading cartridge insertion:
 * Cartridge local +X (front cover) -> console +Z (toward camera),
 * Cartridge local +Y (bottom-to-top) -> console +Y (pins down),
 * Cartridge local +Z (wide dimension) -> console -X (parallel to horizontal slot).
 */
function makeTopSlotQuat(tiltBackRad = 0): THREE.Quaternion {
  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
  if (tiltBackRad === 0) return qYaw;
  const qTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tiltBackRad);
  return qTilt.multiply(qYaw);
}

/**
 * Computes exact right-handed quaternion for NES horizontal front-loader insertion:
 * Cartridge local +X (front cover) -> console +Y (facing up),
 * Cartridge local +Y (bottom pins -> top grip) -> console +Z (pins go inward along -Z),
 * Cartridge local +Z (wide dimension) -> console +X (horizontal across the front bay).
 */
function makeNesFrontSlotQuat(): THREE.Quaternion {
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(1, 0, 0)
  );
  return new THREE.Quaternion().setFromRotationMatrix(basis);
}

function createDiscLabelTexture(core: 'psx' | 'segaSaturn'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = 128;
    const cy = 128;

    // Iridescent metallic base gradient
    const baseGrad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 126);
    if (core === 'psx') {
      baseGrad.addColorStop(0, '#1e2230');
      baseGrad.addColorStop(0.24, '#2a2f40');
      baseGrad.addColorStop(0.28, '#d4d8e4');
      baseGrad.addColorStop(0.65, '#aeb8d0');
      baseGrad.addColorStop(0.88, '#eef2ff');
      baseGrad.addColorStop(1, '#7c8599');
    } else {
      baseGrad.addColorStop(0, '#141722');
      baseGrad.addColorStop(0.24, '#1e2438');
      baseGrad.addColorStop(0.28, '#cbd7f0');
      baseGrad.addColorStop(0.62, '#99b0de');
      baseGrad.addColorStop(0.88, '#e3ecff');
      baseGrad.addColorStop(1, '#58698c');
    }
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle rainbow diffraction sheen wedges
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 6; i += 1) {
      ctx.rotate(Math.PI / 3);
      const wedge = ctx.createLinearGradient(0, 0, 120, 40);
      wedge.addColorStop(0, 'rgba(255,255,255,0)');
      wedge.addColorStop(0.5, i % 2 === 0 ? 'rgba(96,165,250,0.22)' : 'rgba(244,114,182,0.18)');
      wedge.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = wedge;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 124, -0.25, 0.25);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Decorative top label print ring
    ctx.strokeStyle = core === 'psx' ? '#1e293b' : '#ef4444';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = core === 'psx' ? '#60a5fa' : '#3b82f6';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.stroke();

    // Center hub ring
    ctx.fillStyle = '#0d0f16';
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface CableRig {
  setPulse: (progress01: number, active: boolean) => void;
}

function attachAvCable(
  parent: THREE.Group,
  tracker: BuilderTracker,
  startPoint: THREE.Vector3,
  accentHex: number,
  isSoftwareGl: boolean
): CableRig {
  const curve = new THREE.CatmullRomCurve3([
    startPoint.clone(),
    new THREE.Vector3(startPoint.x + 0.18, startPoint.y - 0.04, startPoint.z - 0.52),
    new THREE.Vector3(startPoint.x + 0.92, startPoint.y + 0.18, startPoint.z - 0.85),
    new THREE.Vector3(startPoint.x + 1.55, startPoint.y + 0.95, startPoint.z - 0.25),
    new THREE.Vector3(startPoint.x + 1.35, startPoint.y + 1.85, startPoint.z + 1.25),
    new THREE.Vector3(0.15, startPoint.y + 2.35, startPoint.z + 2.75),
  ]);

  const cableGeo = tracker.trackGeo(new THREE.TubeGeometry(curve, 36, 0.036, 8, false));
  const cableMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161820,
      roughness: 0.62,
      metalness: 0.15,
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: 0,
    })
  );
  const cableMesh = new THREE.Mesh(cableGeo, cableMat);
  parent.add(cableMesh);

  // Rear AV plug boot + yellow/white/red RCA collar hint
  const plugGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.055, 0.062, 0.16, 10));
  plugGeo.rotateX(Math.PI / 2);
  const plugMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x262934, roughness: 0.48, metalness: 0.25 })
  );
  tracker.addMesh(parent, plugGeo, plugMat, startPoint.x, startPoint.y, startPoint.z - 0.04);

  const rcaGoldMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd4a853, roughness: 0.28, metalness: 0.82 })
  );
  const collarGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.035, 10));
  collarGeo.rotateX(Math.PI / 2);
  tracker.addMesh(parent, collarGeo, rcaGoldMat, startPoint.x, startPoint.y, startPoint.z + 0.03);

  // Glowing video signal pulse traveling along the cable during Phase 3
  const pulseGroup = new THREE.Group();
  pulseGroup.visible = false;
  parent.add(pulseGroup);

  const coreGeo = tracker.trackGeo(new THREE.CapsuleGeometry(0.055, 0.22, 6, 10));
  const coreMat = tracker.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
    })
  );
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  pulseGroup.add(coreMesh);

  const haloGeo = tracker.trackGeo(new THREE.CapsuleGeometry(0.11, 0.34, 6, 10));
  const haloMat = tracker.trackMat(
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  pulseGroup.add(haloMesh);

  // Two trailing energy sparks for unmistakable motion streak
  const trailGeo = tracker.trackGeo(new THREE.SphereGeometry(0.055, 8, 8));
  const trailMat1 = tracker.trackMat(
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const trailMat2 = tracker.trackMat(
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const trail1 = new THREE.Mesh(trailGeo, trailMat1);
  const trail2 = new THREE.Mesh(trailGeo, trailMat2);
  trail1.visible = false;
  trail2.visible = false;
  parent.add(trail1, trail2);

  let pulseLight: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    pulseLight = new THREE.PointLight(accentHex, 0, 3.6, 2.0);
    pulseGroup.add(pulseLight);
  }

  const posTmp = new THREE.Vector3();
  const tanTmp = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  return {
    setPulse(progress01: number, active: boolean) {
      if (!active || progress01 <= 0 || progress01 >= 1.02) {
        pulseGroup.visible = false;
        trail1.visible = false;
        trail2.visible = false;
        cableMat.emissiveIntensity = 0;
        if (pulseLight) pulseLight.intensity = 0;
        return;
      }

      const u = THREE.MathUtils.clamp(progress01, 0.001, 0.999);
      curve.getPointAt(u, posTmp);
      curve.getTangentAt(u, tanTmp).normalize();

      pulseGroup.visible = true;
      pulseGroup.position.copy(posTmp);
      pulseGroup.quaternion.setFromUnitVectors(upAxis, tanTmp);

      const envelope = Math.sin(Math.min(1, u) * Math.PI);
      cableMat.emissiveIntensity = 0.22 + envelope * 0.42;
      if (pulseLight) {
        pulseLight.intensity = 2.4 + envelope * 3.2;
      }

      if (u > 0.06) {
        trail1.visible = true;
        curve.getPointAt(Math.max(0.001, u - 0.055), trail1.position);
      } else {
        trail1.visible = false;
      }

      if (u > 0.13) {
        trail2.visible = true;
        curve.getPointAt(Math.max(0.001, u - 0.115), trail2.position);
      } else {
        trail2.visible = false;
      }
    },
  };
}

function buildDiscDriveAssembly(
  parent: THREE.Group,
  tracker: BuilderTracker,
  core: 'psx' | 'segaSaturn',
  opts: {
    centerX: number;
    topY: number;
    centerZ: number;
    radius: number;
    lidColor: number;
    rimColor: number;
    accentColor: number;
  }
): {
  lidPivot: THREE.Group;
  discGroup: THREE.Group;
  spindleEntryLocal: THREE.Vector3;
  spindleSeatedLocal: THREE.Vector3;
} {
  const { centerX, topY, centerZ, radius, lidColor, rimColor, accentColor } = opts;

  const darkWellMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0b0c12, roughness: 0.78, metalness: 0.12 })
  );
  const spindleMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x20232d, roughness: 0.38, metalness: 0.45 })
  );
  const metalMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.88 })
  );
  const lensMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.4,
      roughness: 0.15,
      metalness: 0.6,
    })
  );

  // Recessed dark optical well
  const wellGeo = tracker.trackGeo(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 0.05, 32));
  tracker.addMesh(parent, wellGeo, darkWellMat, centerX, topY - 0.015, centerZ);

  // Laser pickup rail + miniature sled inside well
  const railGeo = tracker.trackGeo(new THREE.BoxGeometry(0.08, 0.02, radius * 0.56));
  tracker.addMesh(parent, railGeo, metalMat, centerX + radius * 0.24, topY + 0.008, centerZ + 0.08);
  const lensGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.022, 12));
  tracker.addMesh(parent, lensGeo, lensMat, centerX + radius * 0.24, topY + 0.02, centerZ + 0.16);

  // Central spindle hub
  const hubGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 20));
  tracker.addMesh(parent, hubGeo, spindleMat, centerX, topY + 0.025, centerZ);
  const pinGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.06, 0.065, 0.09, 16));
  tracker.addMesh(parent, pinGeo, metalMat, centerX, topY + 0.055, centerZ);

  // Hinged circular CD lid pivoting from the rear edge of the drive well
  const lidPivot = new THREE.Group();
  lidPivot.position.set(centerX, topY + 0.035, centerZ - radius);
  parent.add(lidPivot);

  const lidMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: lidColor, roughness: 0.44, metalness: 0.08 })
  );
  const rimMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.36, metalness: 0.22 })
  );
  const emblemMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.35, metalness: 0.32 })
  );

  const lidDiscGeo = tracker.trackGeo(new THREE.CylinderGeometry(radius, radius * 1.01, 0.048, 32));
  tracker.addMesh(lidPivot, lidDiscGeo, lidMat, 0, 0.012, radius);

  const lidRingGeo = tracker.trackGeo(new THREE.TorusGeometry(radius * 0.72, 0.018, 8, 32));
  lidRingGeo.rotateX(Math.PI / 2);
  tracker.addMesh(lidPivot, lidRingGeo, rimMat, 0, 0.038, radius);

  const emblemGeo = tracker.trackGeo(new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, 0.014, 20));
  tracker.addMesh(lidPivot, emblemGeo, emblemMat, 0, 0.042, radius);

  // Procedural metallic CD disc that emerges from the jewel case and drops onto the spindle
  const discGroup = new THREE.Group();
  discGroup.visible = false;
  parent.add(discGroup);

  const discTex = tracker.trackTex(createDiscLabelTexture(core));
  const discTopMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      map: discTex,
      roughness: 0.18,
      metalness: 0.82,
      envMapIntensity: 1.0,
    })
  );
  const discEdgeMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.2,
      metalness: 0.85,
    })
  );
  const cdGeo = tracker.trackGeo(new THREE.CylinderGeometry(radius * 0.84, radius * 0.84, 0.018, 32));
  const cdMesh = new THREE.Mesh(cdGeo, [discEdgeMat, discTopMat, discEdgeMat]);
  discGroup.add(cdMesh);

  const spindleEntryLocal = new THREE.Vector3(centerX, topY + 0.82, centerZ);
  const spindleSeatedLocal = new THREE.Vector3(centerX, topY + 0.055, centerZ);

  return {
    lidPivot,
    discGroup,
    spindleEntryLocal,
    spindleSeatedLocal,
  };
}

/**
 * Создаёт процедурную 3D-модель ретро-консоли по требованию (только для выбранной платформы).
 * Вся геометрия, материалы и процедурные текстуры освобождаются через `rig.dispose()`.
 */
export function createConsoleModel(
  visualKey: MediaVisualKey,
  isSoftwareGl: boolean
): ConsoleRig {
  const core: EmulatorCore = visualKey === 'cps' ? 'fbneo' : visualKey;
  const tracker = createTracker(isSoftwareGl);
  const group = new THREE.Group();
  group.name = `console-${visualKey}`;

  let ledMat: THREE.MeshStandardMaterial | null = null;
  let ledBaseColor = new THREE.Color(0xff2b2b);
  let ledPointLight: THREE.PointLight | null = null;
  let neonAccentMat: THREE.MeshStandardMaterial | null = null;
  let screenMat: THREE.MeshStandardMaterial | null = null;
  let screenGlowColor = new THREE.Color(0x9cb858);

  let lidSetter: (amount01: number) => void = () => {};
  let cableRig: CableRig;
  let discGroup: THREE.Group | undefined;
  let spindleEntryLocal: THREE.Vector3 | undefined;
  let spindleSeatedLocal: THREE.Vector3 | undefined;

  let mediaType: ConsoleMediaType = 'cartridge';
  let showcaseScale = 1.0;
  let showcaseRotX = 0.24;
  let showcaseRotY = -0.22;
  let slotEntryLocal = new THREE.Vector3(0, 1.45, 0);
  let slotSeatedLocal = new THREE.Vector3(0, 0.56, 0);
  let slotCartridgeQuat = makeTopSlotQuat();
  let slotCartridgeScale = 0.62;
  let recoilAxis: 'y' | 'z' = 'y';

  const makeLed = (
    parent: THREE.Object3D,
    colorHex: number,
    x: number,
    y: number,
    z: number,
    w = 0.09,
    h = 0.045,
    d = 0.04
  ) => {
    ledBaseColor = new THREE.Color(colorHex);
    ledMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x261a1a,
        emissive: ledBaseColor,
        emissiveIntensity: 0,
        roughness: 0.22,
        metalness: 0.1,
      })
    );
    const geo = tracker.trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, ledMat);
    mesh.position.set(x, y, z);
    parent.add(mesh);

    if (!isSoftwareGl) {
      ledPointLight = new THREE.PointLight(colorHex, 0, 2.2, 2.0);
      ledPointLight.position.set(x, y + 0.05, z + 0.12);
      parent.add(ledPointLight);
    }
  };

  switch (visualKey) {
    case 'nes': {
      // Classic two-tone boxy NES Front-Loader with hinged cartridge bay door
      showcaseScale = 0.96;
      showcaseRotX = 0.18;
      showcaseRotY = -0.24;
      recoilAxis = 'z';
      slotCartridgeQuat = makeNesFrontSlotQuat();
      slotCartridgeScale = 0.66;
      slotEntryLocal = new THREE.Vector3(-0.24, 0.56, 1.56);
      slotSeatedLocal = new THREE.Vector3(-0.24, 0.56, -0.32);

      const upperMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xcbc8c0, roughness: 0.48, metalness: 0.06 })
      );
      const lowerMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4c4e56, roughness: 0.56, metalness: 0.08 })
      );
      const blackStripeMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x16171d, roughness: 0.34, metalness: 0.12 })
      );
      const recessMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x090a0e, roughness: 0.85, metalness: 0.05 })
      );
      const redAccentMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd9383a, roughness: 0.38, metalness: 0.1 })
      );
      const btnMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.4, metalness: 0.1 })
      );

      // Stepped dark lower base
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.58, 0.34, 1.98)), lowerMat, 0, 0.17, -0.02);
      // Iconic upper light-gray deck (left & back shell framing the front cartridge bay)
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.74, 0.52, 1.52)), upperMat, 0, 0.58, -0.26);
      // Right upper wing beside bay
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.92, 0.52, 0.62)), upperMat, 0.91, 0.58, 0.81);
      // Thin top & left frame around bay
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.86, 0.09, 0.62)), upperMat, -0.44, 0.795, 0.81);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.16, 0.44, 0.62)), upperMat, -1.29, 0.56, 0.81);
      // Dark interior cartridge bay cavity
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.56, 0.4, 0.55)), recessMat, -0.32, 0.55, 0.68);

      // Signature glossy black vent stripe running top-to-front on the right side
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.56, 0.04, 2.15)), blackStripeMat, 0.72, 0.85, 0.04);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.56, 0.54, 0.05)), blackStripeMat, 0.72, 0.58, 1.11);
      // Molded louver slats on the black stripe
      const slatGeo = tracker.trackGeo(new THREE.BoxGeometry(0.46, 0.018, 0.06));
      for (let i = 0; i < 6; i += 1) {
        tracker.addMesh(group, slatGeo, lowerMat, 0.72, 0.875, -0.78 + i * 0.14);
      }

      // Hinged front cartridge door
      const doorPivot = new THREE.Group();
      doorPivot.position.set(-0.32, 0.78, 1.11);
      group.add(doorPivot);
      tracker.addMesh(doorPivot, tracker.trackGeo(new THREE.BoxGeometry(1.74, 0.46, 0.055)), upperMat, 0, -0.23, 0.01);
      tracker.addMesh(doorPivot, tracker.trackGeo(new THREE.BoxGeometry(1.54, 0.03, 0.062)), redAccentMat, 0, -0.14, 0.014);
      tracker.addMesh(doorPivot, tracker.trackGeo(new THREE.BoxGeometry(0.44, 0.055, 0.065)), lowerMat, 0, -0.41, 0.014);

      lidSetter = (amount01: number) => {
        doorPivot.rotation.x = -THREE.MathUtils.clamp(amount01, 0, 1) * 1.48;
      };

      // Front-left POWER / RESET panel & LED
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.92, 0.24, 0.06)), lowerMat, -0.72, 0.18, 0.99);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.24, 0.11, 0.06)), btnMat, -0.88, 0.17, 1.03);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.24, 0.11, 0.06)), btnMat, -0.56, 0.17, 1.03);
      makeLed(group, 0xff2b2b, -1.09, 0.17, 1.03, 0.07, 0.055, 0.04);

      // Front-right 2x NES controller ports
      const portGeo = tracker.trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.06));
      tracker.addMesh(group, portGeo, recessMat, 0.56, 0.18, 0.99);
      tracker.addMesh(group, portGeo, recessMat, 0.9, 0.18, 0.99);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0.42, 0.28, -1.04), 0xef4444, isSoftwareGl);
      break;
    }

    case 'snes': {
      // Classic Super Nintendo sculpted light-gray body with purple power/reset sliders
      showcaseScale = 1.0;
      showcaseRotX = 0.26;
      showcaseRotY = -0.2;
      slotCartridgeQuat = makeTopSlotQuat();
      slotCartridgeScale = 0.68;
      slotEntryLocal = new THREE.Vector3(0, 1.48, -0.18);
      slotSeatedLocal = new THREE.Vector3(0, 0.44, -0.18);

      const shellMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xcbc9d2, roughness: 0.44, metalness: 0.06 })
      );
      const deckMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xb4b1be, roughness: 0.52, metalness: 0.06 })
      );
      const purpleMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6f57b0, roughness: 0.36, metalness: 0.1 })
      );
      const lavenderMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x9482c9, roughness: 0.38, metalness: 0.08 })
      );
      const darkMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1a1b24, roughness: 0.72, metalness: 0.1 })
      );

      // Lower chassis
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.44, 0.36, 2.28)), shellMat, 0, 0.18, 0);
      // Raised outer left/right wings + rear deck
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.46, 0.26, 2.22)), shellMat, -0.98, 0.46, -0.02);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.46, 0.26, 2.22)), shellMat, 0.98, 0.46, -0.02);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.56, 0.18, 2.16)), deckMat, 0, 0.42, -0.02);
      // Sculpted purple accent trim framing center deck
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.52, 0.04, 0.12)), lavenderMat, 0, 0.52, -0.92);

      // Recessed top cartridge slot + parting dust flap
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.48, 0.08, 0.34)), darkMat, 0, 0.5, -0.18);
      const flapPivot = new THREE.Group();
      flapPivot.position.set(0, 0.54, -0.34);
      group.add(flapPivot);
      tracker.addMesh(flapPivot, tracker.trackGeo(new THREE.BoxGeometry(1.42, 0.03, 0.28)), shellMat, 0, 0, 0.14);
      lidSetter = (amount01: number) => {
        flapPivot.rotation.x = -THREE.MathUtils.clamp(amount01, 0, 1) * 1.15;
      };

      // Signature purple POWER & RESET switches + gray EJECT bar
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.24, 0.09, 0.32)), purpleMat, -0.58, 0.54, 0.48);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.24, 0.09, 0.32)), purpleMat, 0.58, 0.54, 0.48);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.56, 0.08, 0.18)), shellMat, 0, 0.54, 0.38);

      // Front controller panel & 2x D-shaped ports
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.96, 0.24, 0.08)), darkMat, 0, 0.2, 1.13);
      const portMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x323544, roughness: 0.5, metalness: 0.12 })
      );
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.36, 0.13, 0.05)), portMat, -0.48, 0.2, 1.17);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.36, 0.13, 0.05)), portMat, 0.48, 0.2, 1.17);

      makeLed(group, 0xff2b3a, -0.84, 0.44, 1.09, 0.075, 0.045, 0.04);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0.32, 0.24, -1.14), 0xa855f7, isSoftwareGl);
      break;
    }

    case 'segaMD': {
      // Iconic matte black Sega Mega Drive / Genesis Model 1 with raised circular top deck
      showcaseScale = 0.98;
      showcaseRotX = 0.26;
      showcaseRotY = -0.22;
      slotCartridgeQuat = makeTopSlotQuat();
      slotCartridgeScale = 0.66;
      slotEntryLocal = new THREE.Vector3(-0.08, 1.54, -0.14);
      slotSeatedLocal = new THREE.Vector3(-0.08, 0.46, -0.14);

      const blackMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x181a21, roughness: 0.44, metalness: 0.12 })
      );
      const satinMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x242731, roughness: 0.36, metalness: 0.18 })
      );
      const silverMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd0d7e4, roughness: 0.28, metalness: 0.72 })
      );
      const goldMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd4a853, roughness: 0.3, metalness: 0.78 })
      );
      const crimsonMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xc22b3e, roughness: 0.4, metalness: 0.16 })
      );
      const darkSlotMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x07080c, roughness: 0.82, metalness: 0.05 })
      );

      // Wide rectangular low-profile body
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.74, 0.42, 2.08)), blackMat, 0, 0.21, 0);
      // Angled front bezel skirt
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.7, 0.16, 0.34)), satinMat, 0, 0.12, 1.06, 0.35);

      // Iconic circular raised top relief deck on the center-right!
      tracker.addMesh(group, tracker.trackGeo(new THREE.CylinderGeometry(0.92, 0.96, 0.14, 32)), satinMat, 0.12, 0.46, -0.02);
      const ringGeo = tracker.trackGeo(new THREE.TorusGeometry(0.84, 0.024, 8, 32));
      ringGeo.rotateX(Math.PI / 2);
      tracker.addMesh(group, ringGeo, silverMat, 0.12, 0.54, -0.02);

      // Signature gold "16-BIT" front emblem plate
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.58, 0.03, 0.16)), goldMat, 0.12, 0.545, 0.56);

      // Recessed top cartridge slot + dust cover
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.16, 0.08, 0.3)), darkSlotMat, -0.08, 0.52, -0.14);

      // Left volume slider + POWER switch + RESET button
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.12, 0.06, 0.48)), darkSlotMat, -1.02, 0.44, 0.22);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.16, 0.09, 0.14)), crimsonMat, -1.02, 0.47, 0.16);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.26, 0.09, 0.22)), satinMat, -0.68, 0.45, 0.56);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.18, 0.09, 0.18)), silverMat, -0.32, 0.45, 0.58);

      // Front 2x 9-pin controller ports
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.28, 0.12, 0.08)), darkSlotMat, -0.58, 0.18, 1.07);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.28, 0.12, 0.08)), darkSlotMat, 0.58, 0.18, 1.07);

      makeLed(group, 0xff2b3a, -0.68, 0.45, 0.84, 0.12, 0.036, 0.04);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0.45, 0.22, -1.06), 0x3b82f6, isSoftwareGl);
      break;
    }

    case 'n64': {
      // Sculpted dark charcoal Nintendo 64 with iconic front dual feet & 4 controller ports
      showcaseScale = 1.0;
      showcaseRotX = 0.25;
      showcaseRotY = -0.2;
      slotCartridgeQuat = makeTopSlotQuat();
      slotCartridgeScale = 0.64;
      slotEntryLocal = new THREE.Vector3(0, 1.56, -0.24);
      slotSeatedLocal = new THREE.Vector3(0, 0.54, -0.24);

      const charcoalMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x262932, roughness: 0.42, metalness: 0.14 })
      );
      const darkTrimMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x161820, roughness: 0.52, metalness: 0.12 })
      );
      const portBezelMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b404e, roughness: 0.45, metalness: 0.18 })
      );
      const btnMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4b5163, roughness: 0.36, metalness: 0.18 })
      );
      const emblemRedMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.32, metalness: 0.22 })
      );
      const emblemBlueMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.32, metalness: 0.22 })
      );

      // Sculpted rounded main deck (extruded silhouette with arched front feet)
      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(-1.26, -0.92);
      bodyShape.lineTo(1.26, -0.92);
      bodyShape.quadraticCurveTo(1.34, 0.18, 1.18, 0.88);
      bodyShape.quadraticCurveTo(0.86, 1.05, 0.58, 0.78);
      bodyShape.quadraticCurveTo(0, 0.68, -0.58, 0.78);
      bodyShape.quadraticCurveTo(-0.86, 1.05, -1.18, 0.88);
      bodyShape.quadraticCurveTo(-1.34, 0.18, -1.26, -0.92);
      bodyShape.closePath();

      const bodyGeo = tracker.trackGeo(
        new THREE.ExtrudeGeometry(bodyShape, {
          depth: 0.34,
          bevelEnabled: true,
          bevelSize: 0.08,
          bevelThickness: 0.08,
          bevelSegments: 3,
          curveSegments: 16,
        })
      );
      bodyGeo.rotateX(Math.PI / 2);
      tracker.addMesh(group, bodyGeo, charcoalMat, 0, 0.42, 0);

      // Iconic raised curved central cartridge hump
      const humpGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.95, 1.06, 0.24, 24, 1, false, 0, Math.PI * 2));
      humpGeo.scale(1.06, 1, 0.68);
      tracker.addMesh(group, humpGeo, charcoalMat, 0, 0.56, -0.24);

      // Recessed top cartridge bay
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.44, 0.09, 0.28)), darkTrimMat, 0, 0.66, -0.24);

      // Expansion Pak hatch cover in front of cartridge slot
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.58, 0.04, 0.32)), darkTrimMat, 0, 0.52, 0.36);

      // Left POWER switch & right RESET button sitting atop the curved shoulders
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.24, 0.1, 0.24)), btnMat, -0.84, 0.52, 0.32);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.22, 0.09, 0.22)), btnMat, 0.84, 0.52, 0.32);

      // Iconic tiny colored N64 jewel accents on front center brow
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.08, 0.06, 0.04)), emblemRedMat, -0.05, 0.42, 0.78);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.08, 0.06, 0.04)), emblemBlueMat, 0.05, 0.42, 0.78);

      // 4x iconic front controller ports evenly arrayed across the front arch
      const portXs = [-0.62, -0.22, 0.22, 0.62];
      const portGeo = tracker.trackGeo(new THREE.BoxGeometry(0.24, 0.14, 0.08));
      const portHoleGeo = tracker.trackGeo(new THREE.BoxGeometry(0.16, 0.08, 0.09));
      for (let i = 0; i < portXs.length; i += 1) {
        const px = portXs[i];
        tracker.addMesh(group, portGeo, portBezelMat, px, 0.22, 0.78);
        tracker.addMesh(group, portHoleGeo, darkTrimMat, px, 0.22, 0.795);
      }

      // Glowing red center jewel LED right above ports
      makeLed(group, 0xff2b3a, 0, 0.34, 0.81, 0.11, 0.04, 0.04);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0, 0.26, -1.02), 0xef4444, isSoftwareGl);
      break;
    }

    case 'gb': {
      // Classic vertical Game Boy DMG-01 handheld (cartridge slides down into rear-top slot)
      showcaseScale = 1.02;
      showcaseRotX = -0.06;
      showcaseRotY = -0.28;
      slotCartridgeQuat = makeTopSlotQuat();
      slotCartridgeScale = 0.72;
      slotEntryLocal = new THREE.Vector3(0, 2.55, -0.18);
      slotSeatedLocal = new THREE.Vector3(0, 1.38, -0.18);

      const shellMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xc9c6b8, roughness: 0.46, metalness: 0.05 })
      );
      const lensMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4b4d57, roughness: 0.35, metalness: 0.12 })
      );
      screenGlowColor = new THREE.Color(0x98b34e);
      screenMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x6c803b,
          emissive: screenGlowColor,
          emissiveIntensity: 0,
          roughness: 0.24,
          metalness: 0.06,
        })
      );
      const dpadMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x181a20, roughness: 0.4, metalness: 0.1 })
      );
      const abMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xa4285b, roughness: 0.32, metalness: 0.12 })
      );
      const stripeMagentaMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x9b2c63, roughness: 0.4, metalness: 0.08 })
      );
      const stripeBlueMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x2a3b8f, roughness: 0.4, metalness: 0.08 })
      );
      const slotMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x121318, roughness: 0.8, metalness: 0.05 })
      );

      // Vertical handheld body with iconic chamfered bottom-right corner
      const gbShape = new THREE.Shape();
      gbShape.moveTo(-0.68, 0.04);
      gbShape.lineTo(0.42, 0.04);
      gbShape.quadraticCurveTo(0.68, 0.08, 0.68, 0.34);
      gbShape.lineTo(0.68, 2.18);
      gbShape.quadraticCurveTo(0.68, 2.24, 0.62, 2.24);
      gbShape.lineTo(-0.62, 2.24);
      gbShape.quadraticCurveTo(-0.68, 2.24, -0.68, 2.18);
      gbShape.closePath();

      const gbGeo = tracker.trackGeo(
        new THREE.ExtrudeGeometry(gbShape, {
          depth: 0.34,
          bevelEnabled: true,
          bevelSize: 0.04,
          bevelThickness: 0.04,
          bevelSegments: 2,
          curveSegments: 10,
        })
      );
      gbGeo.translate(0, 0, -0.17);
      tracker.addMesh(group, gbGeo, shellMat, 0, 0, 0);

      // Rear-top cartridge recess
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.92, 0.12, 0.18)), slotMat, 0, 2.24, -0.16);

      // Dark slate screen bezel + olive dot-matrix LCD
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.16, 0.88, 0.04)), lensMat, 0, 1.62, 0.21);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.76, 0.64, 0.02)), screenMat, 0.03, 1.6, 0.232);
      // Iconic dual magenta & blue stripes above LCD
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.04, 0.022, 0.015)), stripeMagentaMat, 0, 1.99, 0.234);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.04, 0.022, 0.015)), stripeBlueMat, 0, 1.955, 0.234);

      // Classic black cross D-pad
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.32, 0.1, 0.07)), dpadMat, -0.36, 0.78, 0.22);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.1, 0.32, 0.07)), dpadMat, -0.36, 0.78, 0.22);

      // Angled magenta A & B buttons
      const abGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.088, 0.092, 0.07, 16));
      abGeo.rotateX(Math.PI / 2);
      tracker.addMesh(group, abGeo, abMat, 0.22, 0.72, 0.22);
      tracker.addMesh(group, abGeo, abMat, 0.44, 0.84, 0.22);

      // Angled SELECT / START rubber pills
      const pillGeo = tracker.trackGeo(new THREE.BoxGeometry(0.16, 0.045, 0.04));
      tracker.addMesh(group, pillGeo, lensMat, -0.1, 0.38, 0.22, 0, 0, 0.45);
      tracker.addMesh(group, pillGeo, lensMat, 0.12, 0.38, 0.22, 0, 0, 0.45);

      // Red BATTERY LED beside the LCD
      makeLed(group, 0xff2b3a, -0.46, 1.66, 0.234, 0.055, 0.055, 0.025);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0.45, 0.28, -0.22), 0x84cc16, isSoftwareGl);
      break;
    }

    case 'gba': {
      // Iconic indigo horizontal Game Boy Advance AGB-001
      showcaseScale = 1.04;
      showcaseRotX = -0.05;
      showcaseRotY = -0.22;
      slotCartridgeQuat = makeTopSlotQuat();
      slotCartridgeScale = 0.7;
      slotEntryLocal = new THREE.Vector3(0, 2.02, -0.16);
      slotSeatedLocal = new THREE.Vector3(0, 0.88, -0.16);

      const indigoMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4b4a9c, roughness: 0.42, metalness: 0.12 })
      );
      const trimMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xb8becb, roughness: 0.38, metalness: 0.14 })
      );
      const lensMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x161822, roughness: 0.28, metalness: 0.14 })
      );
      screenGlowColor = new THREE.Color(0x38bdf8);
      screenMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1d2b44,
          emissive: screenGlowColor,
          emissiveIntensity: 0,
          roughness: 0.2,
          metalness: 0.08,
        })
      );
      const slotMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x0d0e14, roughness: 0.82, metalness: 0.05 })
      );

      // Horizontal curved ergonomic GBA silhouette
      const gbaShape = new THREE.Shape();
      gbaShape.moveTo(-1.12, 0.14);
      gbaShape.quadraticCurveTo(0, 0.04, 1.12, 0.14);
      gbaShape.quadraticCurveTo(1.36, 0.42, 1.32, 0.96);
      gbaShape.quadraticCurveTo(1.22, 1.32, 0.82, 1.36);
      gbaShape.quadraticCurveTo(0, 1.44, -0.82, 1.36);
      gbaShape.quadraticCurveTo(-1.22, 1.32, -1.32, 0.96);
      gbaShape.quadraticCurveTo(-1.36, 0.42, -1.12, 0.14);
      gbaShape.closePath();

      const gbaGeo = tracker.trackGeo(
        new THREE.ExtrudeGeometry(gbaShape, {
          depth: 0.28,
          bevelEnabled: true,
          bevelSize: 0.045,
          bevelThickness: 0.045,
          bevelSegments: 2,
          curveSegments: 14,
        })
      );
      gbaGeo.translate(0, 0, -0.14);
      tracker.addMesh(group, gbaGeo, indigoMat, 0, 0, 0);

      // Light-gray L / R shoulder bumpers
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.46, 0.12, 0.24)), trimMat, -0.92, 1.36, -0.02, 0, 0, 0.16);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.46, 0.12, 0.24)), trimMat, 0.92, 1.36, -0.02, 0, 0, -0.16);

      // Top-rear cartridge slot
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.06, 0.12, 0.16)), slotMat, 0, 1.38, -0.14);

      // Wide dark screen bezel & 3:2 TFT LCD
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.28, 0.92, 0.04)), lensMat, 0, 0.78, 0.18);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.02, 0.68, 0.02)), screenMat, 0, 0.8, 0.202);

      // Light-gray cross D-pad & A/B buttons
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.28, 0.09, 0.06)), trimMat, -0.94, 0.86, 0.19);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.09, 0.28, 0.06)), trimMat, -0.94, 0.86, 0.19);

      const abGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.075, 0.08, 0.06, 16));
      abGeo.rotateX(Math.PI / 2);
      tracker.addMesh(group, abGeo, trimMat, 0.84, 0.8, 0.19);
      tracker.addMesh(group, abGeo, trimMat, 1.04, 0.9, 0.19);

      // Emerald green power LED at upper-right of screen bezel
      makeLed(group, 0x22ff66, 0.72, 1.12, 0.195, 0.055, 0.055, 0.025);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0, 0.42, -0.22), 0x38bdf8, isSoftwareGl);
      break;
    }

    case 'fbneo': {
      // Massive matte-black SNK Neo Geo AES home arcade console with gold trim
      showcaseScale = 0.94;
      showcaseRotX = 0.26;
      showcaseRotY = -0.2;
      slotCartridgeQuat = makeTopSlotQuat();
      slotCartridgeScale = 0.62;
      slotEntryLocal = new THREE.Vector3(0, 1.62, -0.14);
      slotSeatedLocal = new THREE.Vector3(0, 0.44, -0.14);

      const matteBlackMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.42, metalness: 0.14 })
      );
      const ridgeMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x20222b, roughness: 0.36, metalness: 0.18 })
      );
      const goldMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd4a853, roughness: 0.26, metalness: 0.82 })
      );
      const slotMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.85, metalness: 0.05 })
      );

      // Wide heavy arcade home base
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.96, 0.34, 2.16)), matteBlackMat, 0, 0.17, 0);
      // Swept upper hood with sculptural arcade ridges
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.68, 0.22, 1.88)), ridgeMat, 0, 0.43, -0.06);
      // Left/right stepped shoulder bars
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.46, 0.08, 1.84)), matteBlackMat, -1.06, 0.56, -0.06);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.46, 0.08, 1.84)), matteBlackMat, 1.06, 0.56, -0.06);

      // Brushed gold SNK branding bar across front deck
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.38, 0.032, 0.09)), goldMat, 0, 0.55, 0.74);

      // Massive top cartridge bay + hinged dust doors
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.38, 0.09, 0.36)), slotMat, 0, 0.53, -0.14);
      const dustFlap = new THREE.Group();
      dustFlap.position.set(0, 0.57, -0.3);
      group.add(dustFlap);
      tracker.addMesh(dustFlap, tracker.trackGeo(new THREE.BoxGeometry(1.32, 0.03, 0.3)), ridgeMat, 0, 0, 0.15);
      lidSetter = (amount01: number) => {
        dustFlap.rotation.x = -THREE.MathUtils.clamp(amount01, 0, 1) * 1.15;
      };

      // Right-side power switch + reset button
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.24, 0.09, 0.26)), matteBlackMat, 1.06, 0.62, 0.38);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.18, 0.08, 0.18)), goldMat, 1.06, 0.62, 0.04);

      // Front 2x DB15 joystick ports + Memory Card slot
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.42, 0.12, 0.08)), slotMat, -0.78, 0.16, 1.08);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.42, 0.12, 0.08)), slotMat, 0.78, 0.16, 1.08);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.68, 0.07, 0.08)), slotMat, 0, 0.16, 1.08);

      makeLed(group, 0xf59e0b, 1.06, 0.57, 0.74, 0.11, 0.04, 0.04);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0.48, 0.2, -1.1), 0xf59e0b, isSoftwareGl);
      break;
    }

    case 'cps': {
      // Procedural Capcom Arcade Mini-Cabinet / CPS-2 A-Board Dock with glowing neon stripe,
      // top arcade board bay, coin slot, and miniature 6-button fighting control skirt
      showcaseScale = 0.96;
      showcaseRotX = 0.27;
      showcaseRotY = -0.2;
      slotCartridgeQuat = makeTopSlotQuat();
      slotCartridgeScale = 0.58;
      slotEntryLocal = new THREE.Vector3(0, 1.66, -0.18);
      slotSeatedLocal = new THREE.Vector3(0, 0.52, -0.18);

      const cabBodyMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x131826, roughness: 0.42, metalness: 0.16 })
      );
      const capcomBlueMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.34, metalness: 0.22 })
      );
      const darkDeckMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1c2338, roughness: 0.38, metalness: 0.2 })
      );
      const slotMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x06080f, roughness: 0.86, metalness: 0.05 })
      );
      const chromeMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.88 })
      );
      neonAccentMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: new THREE.Color(0xfacc15),
          emissiveIntensity: 0.55,
          roughness: 0.2,
          metalness: 0.15,
        })
      );
      const coinGlowMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: new THREE.Color(0xef4444),
          emissiveIntensity: 0.75,
          roughness: 0.25,
          metalness: 0.1,
        })
      );

      // Sturdy dark-navy arcade mini-cabinet base + signature Capcom blue side bolsters
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.74, 0.52, 2.12)), cabBodyMat, 0, 0.26, 0);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.22, 0.64, 2.2)), capcomBlueMat, -1.36, 0.32, 0);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.22, 0.64, 2.2)), capcomBlueMat, 1.36, 0.32, 0);

      // Upper CPS-2 A-Board docking cradle + side cooling louvers
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.42, 0.16, 1.78)), darkDeckMat, 0, 0.56, -0.08);
      const ventGeo = tracker.trackGeo(new THREE.BoxGeometry(0.32, 0.024, 0.07));
      for (let i = 0; i < 4; i += 1) {
        tracker.addMesh(group, ventGeo, slotMat, -0.98, 0.645, -0.68 + i * 0.15);
        tracker.addMesh(group, ventGeo, slotMat, 0.98, 0.645, -0.68 + i * 0.15);
      }

      // Signature glowing Capcom yellow neon stripe across the front upper fascia + side neon trims
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.46, 0.055, 0.06)), neonAccentMat, 0, 0.54, 1.06);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.045, 0.56, 0.05)), neonAccentMat, -1.25, 0.32, 1.09);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.045, 0.56, 0.05)), neonAccentMat, 1.25, 0.32, 1.09);

      // Wide CPS-2 board docking slot + hinged protective arcade shutter
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(1.48, 0.11, 0.42)), slotMat, 0, 0.61, -0.18);
      const shutterPivot = new THREE.Group();
      shutterPivot.position.set(0, 0.65, -0.37);
      group.add(shutterPivot);
      tracker.addMesh(shutterPivot, tracker.trackGeo(new THREE.BoxGeometry(1.42, 0.032, 0.36)), capcomBlueMat, 0, 0, 0.18);
      lidSetter = (amount01: number) => {
        shutterPivot.rotation.x = -THREE.MathUtils.clamp(amount01, 0, 1) * 1.18;
      };

      // Front miniature arcade control deck apron (angled toward viewer):
      // joystick on left + 6 colorful Capcom fighting buttons on right
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.34, 0.16, 0.44)), capcomBlueMat, 0, 0.42, 0.88, 0.24, 0, 0);

      // Mini arcade joystick (dust washer + chrome shaft + yellow ball-top)
      const washerGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 0.024, 16));
      tracker.addMesh(group, washerGeo, slotMat, -0.68, 0.52, 0.86, 0.24, 0, 0);
      const shaftGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 12));
      tracker.addMesh(group, shaftGeo, chromeMat, -0.68, 0.59, 0.88, 0.24, 0, 0);
      const ballGeo = tracker.trackGeo(new THREE.SphereGeometry(0.072, 16, 12));
      tracker.addMesh(group, ballGeo, neonAccentMat, -0.68, 0.67, 0.9);

      // 6 colorful mini fighting buttons (2 rows x 3 cols)
      const miniBtnGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.056, 0.062, 0.038, 14));
      const miniBtnSpecs: ReadonlyArray<{ x: number; z: number; hex: number }> = [
        { x: 0.2, z: 0.78, hex: 0x38bdf8 },
        { x: 0.38, z: 0.76, hex: 0xfacc15 },
        { x: 0.56, z: 0.78, hex: 0xef4444 },
        { x: 0.18, z: 0.94, hex: 0x22c55e },
        { x: 0.36, z: 0.92, hex: 0xf97316 },
        { x: 0.54, z: 0.94, hex: 0xa855f7 },
      ];
      for (const spec of miniBtnSpecs) {
        const bMat = tracker.trackMat(
          new THREE.MeshStandardMaterial({ color: spec.hex, roughness: 0.28, metalness: 0.12 })
        );
        tracker.addMesh(group, miniBtnGeo, bMat, spec.x, 0.5 + (0.86 - spec.z) * 0.24, spec.z, 0.24, 0, 0);
      }

      // Lower front illuminated coin return & coin-insert slot
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.56, 0.24, 0.06)), darkDeckMat, 0, 0.17, 1.06);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.14, 0.11, 0.04)), coinGlowMat, -0.12, 0.19, 1.09);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.14, 0.11, 0.04)), slotMat, 0.12, 0.17, 1.09);

      // Warm golden Capcom neon LED + dynamic PointLight
      makeLed(group, 0xfacc15, 0, 0.54, 1.08, 0.26, 0.052, 0.04);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0.46, 0.22, -1.08), 0xfacc15, isSoftwareGl);
      break;
    }

    case 'segaSaturn': {
      // Sleek matte charcoal Sega Saturn with hinged circular CD lid
      mediaType = 'disc';
      showcaseScale = 0.98;
      showcaseRotX = 0.32;
      showcaseRotY = -0.22;

      const bodyMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1a1c24, roughness: 0.44, metalness: 0.14 })
      );
      const trimMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x282c38, roughness: 0.38, metalness: 0.18 })
      );
      const darkPortMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x0a0b10, roughness: 0.78, metalness: 0.08 })
      );
      const blueTrimMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.34, metalness: 0.22 })
      );

      // Wide sculpted charcoal chassis with angled upper flanks
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.74, 0.44, 2.18)), bodyMat, 0, 0.22, 0);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.56, 0.08, 2.02)), trimMat, -1.04, 0.46, -0.02);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.56, 0.08, 2.02)), trimMat, 1.04, 0.46, -0.02);

      // Signature ribbed cooling louvers on left/right rear flanks
      const louverGeo = tracker.trackGeo(new THREE.BoxGeometry(0.42, 0.02, 0.06));
      for (let i = 0; i < 4; i += 1) {
        tracker.addMesh(group, louverGeo, darkPortMat, -1.04, 0.505, -0.78 + i * 0.13);
        tracker.addMesh(group, louverGeo, darkPortMat, 1.04, 0.505, -0.78 + i * 0.13);
      }

      // Hinged circular CD drive lid + spindle + procedural disc
      const drive = buildDiscDriveAssembly(group, tracker, 'segaSaturn', {
        centerX: 0,
        topY: 0.44,
        centerZ: -0.06,
        radius: 0.78,
        lidColor: 0x222530,
        rimColor: 0x3b82f6,
        accentColor: 0xef4444,
      });
      discGroup = drive.discGroup;
      spindleEntryLocal = drive.spindleEntryLocal;
      spindleSeatedLocal = drive.spindleSeatedLocal;
      lidSetter = (amount01: number) => {
        drive.lidPivot.rotation.x = -THREE.MathUtils.clamp(amount01, 0, 1) * 1.18;
      };

      // Sculpted oval POWER / RESET buttons (left) & OPEN button (right)
      const ovalBtnGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.14, 0.15, 0.07, 18));
      ovalBtnGeo.scale(1.15, 1, 0.78);
      tracker.addMesh(group, ovalBtnGeo, trimMat, -1.04, 0.5, 0.62);
      tracker.addMesh(group, ovalBtnGeo, trimMat, -1.04, 0.5, 0.24);
      tracker.addMesh(group, ovalBtnGeo, trimMat, 1.04, 0.5, 0.56);

      // Subtle blue Saturn stripe on front center
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.84, 0.032, 0.04)), blueTrimMat, 0, 0.34, 1.095);

      // 2x recessed front controller ports
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.34, 0.14, 0.08)), darkPortMat, -0.64, 0.18, 1.09);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.34, 0.14, 0.08)), darkPortMat, 0.64, 0.18, 1.09);

      // Bright green power LED on front-left corner
      makeLed(group, 0x22ff66, -1.04, 0.45, 0.96, 0.09, 0.038, 0.04);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0.45, 0.22, -1.11), 0x3b82f6, isSoftwareGl);
      break;
    }

    case 'psx':
    default: {
      // Classic cool light-gray Sony PlayStation 1 (SCPH-100x) with hinged circular CD lid
      mediaType = 'disc';
      showcaseScale = 0.98;
      showcaseRotX = 0.32;
      showcaseRotY = -0.22;

      const psGrayMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xc9cbd1, roughness: 0.44, metalness: 0.06 })
      );
      const psMidMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xadb0b8, roughness: 0.5, metalness: 0.08 })
      );
      const darkPortMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1a1c24, roughness: 0.72, metalness: 0.1 })
      );

      // Crisp rectangular PS1 chassis with subtle recessed side wings
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(2.68, 0.42, 2.04)), psGrayMat, 0, 0.21, 0);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.44, 0.05, 1.98)), psMidMat, -1.1, 0.43, 0);
      tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.44, 0.05, 1.98)), psMidMat, 1.1, 0.43, 0);

      // Hinged circular CD lid + dark optical well + spindle + procedural disc
      const drive = buildDiscDriveAssembly(group, tracker, 'psx', {
        centerX: 0,
        topY: 0.42,
        centerZ: -0.04,
        radius: 0.78,
        lidColor: 0xd0d2d8,
        rimColor: 0x9ca1ad,
        accentColor: 0x525766,
      });
      discGroup = drive.discGroup;
      spindleEntryLocal = drive.spindleEntryLocal;
      spindleSeatedLocal = drive.spindleSeatedLocal;
      lidSetter = (amount01: number) => {
        drive.lidPivot.rotation.x = -THREE.MathUtils.clamp(amount01, 0, 1) * 1.18;
      };

      // Signature round POWER button (left), smaller RESET button, and large round OPEN button (right)
      const roundBtnGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.145, 0.155, 0.06, 20));
      const smallBtnGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.085, 0.092, 0.06, 16));
      tracker.addMesh(group, roundBtnGeo, psGrayMat, -1.04, 0.46, 0.56);
      tracker.addMesh(group, smallBtnGeo, psGrayMat, -1.04, 0.46, 0.16);
      tracker.addMesh(group, roundBtnGeo, psGrayMat, 1.04, 0.46, 0.56);

      // 2x PlayStation Controller ports + 2x Memory Card slots stacked cleanly on front face
      for (const px of [-0.66, 0.66]) {
        tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.56, 0.065, 0.06)), psMidMat, px, 0.31, 1.02);
        tracker.addMesh(group, tracker.trackGeo(new THREE.BoxGeometry(0.56, 0.13, 0.07)), darkPortMat, px, 0.16, 1.02);
      }

      // Iconic glowing green Power LED directly behind/above the Power button
      makeLed(group, 0x22ff66, -1.04, 0.46, 0.82, 0.095, 0.036, 0.04);

      cableRig = attachAvCable(group, tracker, new THREE.Vector3(0.42, 0.21, -1.04), 0x60a5fa, isSoftwareGl);
      break;
    }
  }

  return {
    core,
    mediaType,
    group,
    showcaseScale,
    showcaseRotX,
    showcaseRotY,
    slotEntryLocal,
    slotSeatedLocal,
    slotCartridgeQuat,
    slotCartridgeScale,
    recoilAxis,
    spindleEntryLocal,
    spindleSeatedLocal,
    discGroup,
    setLidOpen(amount01: number) {
      lidSetter(amount01);
    },
    setLedIntensity(intensity01: number) {
      const clamped = THREE.MathUtils.clamp(intensity01, 0, 1);
      if (ledMat) {
        ledMat.emissiveIntensity = clamped * 3.4;
        ledMat.color.copy(ledBaseColor).multiplyScalar(0.15 + clamped * 0.85);
      }
      if (neonAccentMat) {
        neonAccentMat.emissiveIntensity = 0.45 + clamped * 2.4;
      }
      if (ledPointLight) {
        ledPointLight.intensity = clamped * 1.9;
      }
      if (screenMat) {
        screenMat.emissiveIntensity = clamped * 0.65;
      }
    },
    setCablePulse(progress01: number, active: boolean) {
      cableRig.setPulse(progress01, active);
    },
    advanceDiscSpin(dt: number) {
      if (discGroup && discGroup.visible) {
        discGroup.rotation.y += dt * 11.5;
      }
    },
    dispose() {
      tracker.disposeAll();
    },
  };
}

function createPlayStationGlbConsoleRig(
  glb: LoadedPlayStationGlb,
  isSoftwareGl: boolean
): ConsoleRig {
  const tracker = createTracker(isSoftwareGl);
  const group = new THREE.Group();
  group.name = 'console-psx-glb';
  group.add(glb.root);

  const { centerX, topY, centerZ, radius } = glb.discWell;

  // Interior dark optical bay + laser pickup + central metallic spindle revealed cleanly when the GLB CD lid opens
  const wellGroup = new THREE.Group();
  wellGroup.visible = false;
  group.add(wellGroup);

  const darkWellMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b0c12,
      roughness: 0.8,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const spindleMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x20232d, roughness: 0.38, metalness: 0.45 })
  );
  const metalMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.88 })
  );
  const lensMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.6,
    })
  );

  const wellRadius = Math.max(0.58, radius * 0.96);
  const wellGeo = tracker.trackGeo(new THREE.CylinderGeometry(wellRadius, wellRadius, 0.022, 32));
  tracker.addMesh(wellGroup, wellGeo, darkWellMat, centerX, topY, centerZ);

  const railGeo = tracker.trackGeo(new THREE.BoxGeometry(0.075, 0.018, wellRadius * 0.56));
  tracker.addMesh(wellGroup, railGeo, metalMat, centerX + wellRadius * 0.24, topY + 0.016, centerZ + 0.06);
  const lensGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 12));
  tracker.addMesh(wellGroup, lensGeo, lensMat, centerX + wellRadius * 0.24, topY + 0.026, centerZ + 0.14);

  const hubGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 0.065, 20));
  tracker.addMesh(wellGroup, hubGeo, spindleMat, centerX, topY + 0.032, centerZ);
  const pinGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.075, 16));
  tracker.addMesh(wellGroup, pinGeo, metalMat, centerX, topY + 0.056, centerZ);

  // Animated metallic CD disc emerging from the jewel case and dropping onto the PS1 spindle
  const discGroup = new THREE.Group();
  discGroup.visible = false;
  group.add(discGroup);

  const discTex = tracker.trackTex(createDiscLabelTexture('psx'));
  const discTopMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      map: discTex,
      roughness: 0.18,
      metalness: 0.82,
      envMapIntensity: 1.0,
    })
  );
  const discEdgeMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.2,
      metalness: 0.85,
    })
  );
  const cdRadius = wellRadius * 0.9;
  const cdGeo = tracker.trackGeo(new THREE.CylinderGeometry(cdRadius, cdRadius, 0.016, 32));
  const cdMesh = new THREE.Mesh(cdGeo, [discEdgeMat, discTopMat, discEdgeMat]);
  discGroup.add(cdMesh);

  // Glowing emerald green Power LED placed at the exact LED strip position extracted from the GLB model
  const ledBaseColor = new THREE.Color(0x22ff66);
  const ledMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x162b1c,
      emissive: ledBaseColor,
      emissiveIntensity: 0,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  const ledGeo = tracker.trackGeo(new THREE.BoxGeometry(0.055, 0.022, 0.068));
  const ledMesh = new THREE.Mesh(ledGeo, ledMat);
  ledMesh.position.set(glb.ledPosition.x, glb.ledPosition.y + 0.012, glb.ledPosition.z);
  group.add(ledMesh);

  let ledPointLight: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    ledPointLight = new THREE.PointLight(0x22ff66, 0, 2.2, 2.0);
    ledPointLight.position.set(glb.ledPosition.x, glb.ledPosition.y + 0.08, glb.ledPosition.z + 0.1);
    group.add(ledPointLight);
  }

  // Rear AV-Out cable + traveling signal pulse connected to the PS1 back panel
  const cableRig = attachAvCable(group, tracker, glb.rearAvPort, 0x60a5fa, isSoftwareGl);

  const spindleEntryLocal = new THREE.Vector3(centerX, topY + 0.84, centerZ);
  const spindleSeatedLocal = new THREE.Vector3(centerX, topY + 0.048, centerZ);

  return {
    core: 'psx',
    mediaType: 'disc',
    group,
    showcaseScale: 1.0,
    showcaseRotX: 0.34,
    showcaseRotY: -0.22,
    slotEntryLocal: spindleEntryLocal,
    slotSeatedLocal: spindleSeatedLocal,
    slotCartridgeQuat: makeTopSlotQuat(),
    slotCartridgeScale: 0.62,
    recoilAxis: 'y',
    spindleEntryLocal,
    spindleSeatedLocal,
    discGroup,
    setLidOpen(amount01: number) {
      const clamped = THREE.MathUtils.clamp(amount01, 0, 1);
      if (glb.lidPivot) {
        glb.lidPivot.rotation.x = -clamped * 1.18;
      }
      wellGroup.visible = clamped > 0.02;
    },
    setLedIntensity(intensity01: number) {
      const clamped = THREE.MathUtils.clamp(intensity01, 0, 1);
      ledMat.emissiveIntensity = clamped * 3.6;
      ledMat.color.copy(ledBaseColor).multiplyScalar(0.15 + clamped * 0.85);
      if (ledPointLight) {
        ledPointLight.intensity = clamped * 2.0;
      }
    },
    setCablePulse(progress01: number, active: boolean) {
      cableRig.setPulse(progress01, active);
    },
    advanceDiscSpin(dt: number) {
      if (discGroup.visible) {
        discGroup.rotation.y += dt * 11.5;
      }
    },
    dispose() {
      glb.dispose();
      tracker.disposeAll();
    },
  };
}

function createNesGlbConsoleRig(
  glb: LoadedNesGlb,
  isSoftwareGl: boolean
): ConsoleRig {
  const tracker = createTracker(isSoftwareGl);
  const group = new THREE.Group();
  group.name = 'console-nes-glb';
  group.add(glb.root);

  const ledBaseColor = new THREE.Color(0xff2b2b);
  let fallbackLedMat: THREE.MeshStandardMaterial | null = null;
  if (!glb.ledMaterial) {
    fallbackLedMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3a1010,
        emissive: ledBaseColor,
        emissiveIntensity: 0,
        roughness: 0.2,
        metalness: 0.1,
      })
    );
    const ledGeo = tracker.trackGeo(new THREE.BoxGeometry(0.055, 0.045, 0.025));
    const ledMesh = new THREE.Mesh(ledGeo, fallbackLedMat);
    ledMesh.position.copy(glb.ledPosition);
    ledMesh.position.z += 0.012;
    group.add(ledMesh);
  }

  let ledPointLight: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    ledPointLight = new THREE.PointLight(0xff2b2b, 0, 2.2, 2.0);
    ledPointLight.position.set(glb.ledPosition.x, glb.ledPosition.y + 0.03, glb.ledPosition.z + 0.12);
    group.add(ledPointLight);
  }

  const cableRig = attachAvCable(group, tracker, glb.rearAvPort, 0xef4444, isSoftwareGl);

  // Normalized NES GLB cartridge width (local Z depth) is 1.746; fit cleanly inside NES_Cart_Bed
  const slotCartridgeScale = THREE.MathUtils.clamp((glb.slotBay.width * 0.94) / 1.746, 0.62, 0.8);
  const slotEntryLocal = new THREE.Vector3(
    glb.slotBay.centerX,
    glb.slotBay.centerY,
    glb.slotBay.frontZ + 0.72
  );
  const slotSeatedLocal = new THREE.Vector3(
    glb.slotBay.centerX,
    glb.slotBay.centerY,
    glb.slotBay.minZ + 0.08
  );

  return {
    core: 'nes',
    mediaType: 'cartridge',
    group,
    showcaseScale: 0.98,
    showcaseRotX: 0.18,
    showcaseRotY: -0.24,
    slotEntryLocal,
    slotSeatedLocal,
    slotCartridgeQuat: makeNesFrontSlotQuat(),
    slotCartridgeScale,
    recoilAxis: 'z',
    setLidOpen(amount01: number) {
      const clamped = THREE.MathUtils.clamp(amount01, 0, 1);
      if (glb.lidPivot) {
        // +PI/2 sits flush closed against the front face; -0.06 flips fully upward to expose the bay
        glb.lidPivot.rotation.x = THREE.MathUtils.lerp(Math.PI * 0.5, -0.06, clamped);
      }
    },
    setLedIntensity(intensity01: number) {
      const clamped = THREE.MathUtils.clamp(intensity01, 0, 1);
      const activeLedMat = glb.ledMaterial ?? fallbackLedMat;
      if (activeLedMat) {
        activeLedMat.emissiveIntensity = clamped * 4.2;
        activeLedMat.color.copy(ledBaseColor).multiplyScalar(0.18 + clamped * 0.82);
      }
      if (ledPointLight) {
        ledPointLight.intensity = clamped * 2.1;
      }
    },
    setCablePulse(progress01: number, active: boolean) {
      cableRig.setPulse(progress01, active);
    },
    advanceDiscSpin() {},
    dispose() {
      glb.dispose();
      tracker.disposeAll();
    },
  };
}

function createSnesGlbConsoleRig(
  glb: LoadedSnesGlb,
  isSoftwareGl: boolean
): ConsoleRig {
  const tracker = createTracker(isSoftwareGl);
  const group = new THREE.Group();
  group.name = 'console-snes-glb';
  group.add(glb.root);

  const ledBaseColor = new THREE.Color(0xff2b3a);
  let fallbackLedMat: THREE.MeshStandardMaterial | null = null;
  if (!glb.ledMaterial) {
    fallbackLedMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3a1014,
        emissive: ledBaseColor,
        emissiveIntensity: 0,
        roughness: 0.2,
        metalness: 0.1,
      })
    );
    const ledGeo = tracker.trackGeo(new THREE.BoxGeometry(0.055, 0.04, 0.03));
    const ledMesh = new THREE.Mesh(ledGeo, fallbackLedMat);
    ledMesh.position.copy(glb.ledPosition);
    ledMesh.position.z += 0.014;
    group.add(ledMesh);
  }

  let ledPointLight: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    ledPointLight = new THREE.PointLight(0xff2b3a, 0, 2.2, 2.0);
    ledPointLight.position.set(glb.ledPosition.x, glb.ledPosition.y + 0.04, glb.ledPosition.z + 0.12);
    group.add(ledPointLight);
  }

  const cableRig = attachAvCable(group, tracker, glb.rearAvPort, 0xa855f7, isSoftwareGl);

  // Normalized SNES GLB cartridge width (local Z depth) is 2.02; match exact slot opening width
  const slotCartridgeScale = THREE.MathUtils.clamp((glb.slot.width * 0.97) / 2.02, 0.64, 0.8);
  const slotEntryLocal = new THREE.Vector3(
    glb.slot.centerX,
    glb.slot.topY + 1.06,
    glb.slot.centerZ
  );
  const slotSeatedLocal = new THREE.Vector3(
    glb.slot.centerX,
    glb.slot.topY - 0.34,
    glb.slot.centerZ
  );

  return {
    core: 'snes',
    mediaType: 'cartridge',
    group,
    showcaseScale: 1.0,
    showcaseRotX: 0.28,
    showcaseRotY: -0.22,
    slotEntryLocal,
    slotSeatedLocal,
    slotCartridgeQuat: makeTopSlotQuat(),
    slotCartridgeScale,
    recoilAxis: 'y',
    setLidOpen() {},
    setLedIntensity(intensity01: number) {
      const clamped = THREE.MathUtils.clamp(intensity01, 0, 1);
      const activeLedMat = glb.ledMaterial ?? fallbackLedMat;
      if (activeLedMat) {
        activeLedMat.emissiveIntensity = clamped * 4.2;
        activeLedMat.color.copy(ledBaseColor).multiplyScalar(0.18 + clamped * 0.82);
      }
      if (ledPointLight) {
        ledPointLight.intensity = clamped * 2.1;
      }
    },
    setCablePulse(progress01: number, active: boolean) {
      cableRig.setPulse(progress01, active);
    },
    advanceDiscSpin() {},
    dispose() {
      glb.dispose();
      tracker.disposeAll();
    },
  };
}

interface TopSlotGlbRigOptions {
  core: 'segaMD' | 'n64' | 'gb' | 'gba';
  showcaseScale: number;
  showcaseRotX: number;
  showcaseRotY: number;
  ledColorHex: number;
  ledOffHex: number;
  ledSize: [number, number, number];
  cableColorHex: number;
  cartridgeWidth: number;
  minCartScale: number;
  maxCartScale: number;
  slotFitFactor: number;
  entryLift: number;
  seatDrop: number;
}

function createTopSlotGlbConsoleRig(
  glb: LoadedTopSlotConsoleGlb,
  isSoftwareGl: boolean,
  opts: TopSlotGlbRigOptions
): ConsoleRig {
  const tracker = createTracker(isSoftwareGl);
  const group = new THREE.Group();
  group.name = `console-${opts.core}-glb`;
  group.add(glb.root);

  const ledBaseColor = new THREE.Color(opts.ledColorHex);
  let fallbackLedMat: THREE.MeshStandardMaterial | null = null;
  if (!glb.ledMaterial) {
    fallbackLedMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: opts.ledOffHex,
        emissive: ledBaseColor,
        emissiveIntensity: 0,
        roughness: 0.2,
        metalness: 0.1,
      })
    );
    const ledGeo = tracker.trackGeo(
      new THREE.BoxGeometry(opts.ledSize[0], opts.ledSize[1], opts.ledSize[2])
    );
    const ledMesh = new THREE.Mesh(ledGeo, fallbackLedMat);
    ledMesh.position.copy(glb.ledPosition);
    ledMesh.position.z += 0.012;
    group.add(ledMesh);
  }

  let ledPointLight: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    ledPointLight = new THREE.PointLight(opts.ledColorHex, 0, 2.2, 2.0);
    ledPointLight.position.set(
      glb.ledPosition.x,
      glb.ledPosition.y + 0.04,
      glb.ledPosition.z + 0.14
    );
    group.add(ledPointLight);
  }

  const cableRig = attachAvCable(group, tracker, glb.rearAvPort, opts.cableColorHex, isSoftwareGl);

  const slotCartridgeScale = THREE.MathUtils.clamp(
    (glb.slot.width * opts.slotFitFactor) / opts.cartridgeWidth,
    opts.minCartScale,
    opts.maxCartScale
  );
  const slotEntryLocal = new THREE.Vector3(
    glb.slot.centerX,
    glb.slot.topY + opts.entryLift,
    glb.slot.centerZ
  );
  const slotSeatedLocal = new THREE.Vector3(
    glb.slot.centerX,
    glb.slot.topY - opts.seatDrop,
    glb.slot.centerZ
  );

  return {
    core: opts.core,
    mediaType: 'cartridge',
    group,
    showcaseScale: opts.showcaseScale,
    showcaseRotX: opts.showcaseRotX,
    showcaseRotY: opts.showcaseRotY,
    slotEntryLocal,
    slotSeatedLocal,
    slotCartridgeQuat: makeTopSlotQuat(),
    slotCartridgeScale,
    recoilAxis: 'y',
    setLidOpen(amount01: number) {
      const flaps = glb.slotFlapPivots;
      if (!flaps || flaps.length === 0) return;
      const clamped = THREE.MathUtils.clamp(amount01, 0, 1);
      for (let i = 0; i < flaps.length; i += 1) {
        flaps[i].pivot.rotation.x = clamped * flaps[i].openAngleX;
      }
    },
    setLedIntensity(intensity01: number) {
      const clamped = THREE.MathUtils.clamp(intensity01, 0, 1);
      const activeLedMat = glb.ledMaterial ?? fallbackLedMat;
      if (activeLedMat) {
        activeLedMat.emissiveIntensity = clamped * 4.0;
        if (!activeLedMat.emissiveMap) {
          activeLedMat.color.copy(ledBaseColor).multiplyScalar(0.18 + clamped * 0.82);
        }
      }
      if (glb.screenMaterial) {
        glb.screenMaterial.emissiveIntensity = clamped * 0.65;
      }
      if (ledPointLight) {
        ledPointLight.intensity = clamped * 2.0;
      }
    },
    setCablePulse(progress01: number, active: boolean) {
      cableRig.setPulse(progress01, active);
    },
    advanceDiscSpin() {},
    dispose() {
      glb.dispose();
      tracker.disposeAll();
    },
  };
}

function createSegaSaturnGlbConsoleRig(
  glb: LoadedSegaSaturnGlb,
  isSoftwareGl: boolean
): ConsoleRig {
  const tracker = createTracker(isSoftwareGl);
  const group = new THREE.Group();
  group.name = 'console-segaSaturn-glb';
  group.add(glb.root);

  const { centerX, topY, centerZ, radius } = glb.discWell;

  const wellGroup = new THREE.Group();
  wellGroup.visible = false;
  group.add(wellGroup);

  const darkWellMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x090b10,
      roughness: 0.82,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const spindleMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e222c, roughness: 0.38, metalness: 0.45 })
  );
  const metalMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.88 })
  );
  const lensMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.48,
      roughness: 0.15,
      metalness: 0.6,
    })
  );

  const wellRadius = Math.max(0.56, radius * 0.94);
  const wellGeo = tracker.trackGeo(new THREE.CylinderGeometry(wellRadius, wellRadius, 0.022, 32));
  tracker.addMesh(wellGroup, wellGeo, darkWellMat, centerX, topY, centerZ);

  const railGeo = tracker.trackGeo(new THREE.BoxGeometry(0.072, 0.018, wellRadius * 0.56));
  tracker.addMesh(wellGroup, railGeo, metalMat, centerX + wellRadius * 0.24, topY + 0.016, centerZ + 0.06);
  const lensGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 12));
  tracker.addMesh(wellGroup, lensGeo, lensMat, centerX + wellRadius * 0.24, topY + 0.026, centerZ + 0.14);

  const hubGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.115, 0.135, 0.062, 20));
  tracker.addMesh(wellGroup, hubGeo, spindleMat, centerX, topY + 0.032, centerZ);
  const pinGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.052, 0.058, 0.072, 16));
  tracker.addMesh(wellGroup, pinGeo, metalMat, centerX, topY + 0.054, centerZ);

  const discGroup = new THREE.Group();
  discGroup.visible = false;
  group.add(discGroup);

  const discTex = tracker.trackTex(createDiscLabelTexture('segaSaturn'));
  const discTopMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      map: discTex,
      roughness: 0.18,
      metalness: 0.82,
      envMapIntensity: 1.0,
    })
  );
  const discEdgeMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.2,
      metalness: 0.85,
    })
  );
  const cdRadius = wellRadius * 0.9;
  const cdGeo = tracker.trackGeo(new THREE.CylinderGeometry(cdRadius, cdRadius, 0.016, 32));
  const cdMesh = new THREE.Mesh(cdGeo, [discEdgeMat, discTopMat, discEdgeMat]);
  discGroup.add(cdMesh);

  const ledBaseColor = new THREE.Color(0x22ff66);
  const ledMat = tracker.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x162b1c,
      emissive: ledBaseColor,
      emissiveIntensity: 0,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  const ledGeo = tracker.trackGeo(new THREE.BoxGeometry(0.055, 0.024, 0.055));
  const ledMesh = new THREE.Mesh(ledGeo, ledMat);
  ledMesh.position.set(glb.ledPosition.x, glb.ledPosition.y + 0.012, glb.ledPosition.z);
  group.add(ledMesh);

  let ledPointLight: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    ledPointLight = new THREE.PointLight(0x22ff66, 0, 2.2, 2.0);
    ledPointLight.position.set(glb.ledPosition.x, glb.ledPosition.y + 0.08, glb.ledPosition.z + 0.1);
    group.add(ledPointLight);
  }

  const cableRig = attachAvCable(group, tracker, glb.rearAvPort, 0x3b82f6, isSoftwareGl);

  const spindleEntryLocal = new THREE.Vector3(centerX, topY + 0.84, centerZ);
  const spindleSeatedLocal = new THREE.Vector3(centerX, topY + 0.048, centerZ);

  return {
    core: 'segaSaturn',
    mediaType: 'disc',
    group,
    showcaseScale: 0.98,
    showcaseRotX: 0.32,
    showcaseRotY: -0.22,
    slotEntryLocal: spindleEntryLocal,
    slotSeatedLocal: spindleSeatedLocal,
    slotCartridgeQuat: makeTopSlotQuat(),
    slotCartridgeScale: 0.62,
    recoilAxis: 'y',
    spindleEntryLocal,
    spindleSeatedLocal,
    discGroup,
    setLidOpen(amount01: number) {
      const clamped = THREE.MathUtils.clamp(amount01, 0, 1);
      if (glb.lidPivot) {
        glb.lidPivot.rotation.x = -clamped * 1.16;
      }
      wellGroup.visible = clamped > 0.02;
    },
    setLedIntensity(intensity01: number) {
      const clamped = THREE.MathUtils.clamp(intensity01, 0, 1);
      ledMat.emissiveIntensity = clamped * 3.6;
      ledMat.color.copy(ledBaseColor).multiplyScalar(0.15 + clamped * 0.85);
      if (ledPointLight) {
        ledPointLight.intensity = clamped * 2.0;
      }
    },
    setCablePulse(progress01: number, active: boolean) {
      cableRig.setPulse(progress01, active);
    },
    advanceDiscSpin(dt: number) {
      if (discGroup.visible) {
        discGroup.rotation.y += dt * 11.5;
      }
    },
    dispose() {
      glb.dispose();
      tracker.disposeAll();
    },
  };
}

const CONSOLE_GLB_URL_BY_CORE: Partial<Record<MediaVisualKey, string>> = {
  psx: PLAYSTATION_ONE_GLB_URL,
  nes: NES_CONSOLE_GLB_URL,
  snes: SNES_CONSOLE_GLB_URL,
  segaMD: SEGA_MD_CONSOLE_GLB_URL,
  n64: N64_CONSOLE_GLB_URL,
  segaSaturn: SEGA_SATURN_CONSOLE_GLB_URL,
  gb: GB_CONSOLE_GLB_URL,
  gba: GBA_CONSOLE_GLB_URL,
};

/**
 * Предзагружает внешние GLB-ассеты и Draco-декодер для платформ, использующих GLTF-модели.
 */
export function prefetchConsoleModel(visualKey: MediaVisualKey): void {
  const url = CONSOLE_GLB_URL_BY_CORE[visualKey];
  if (url) {
    void prefetchDracoGlb(url).catch(() => {});
  }
}

/**
 * Асинхронная фабрика 3D-модели консоли: загружает Draco-сжатые GLB-модели
 * (с откатом на процедурную модель в случае ошибки), а для остальных платформ возвращает процедурную модель.
 */
export async function createConsoleModelAsync(
  visualKey: MediaVisualKey,
  isSoftwareGl: boolean
): Promise<ConsoleRig> {
  try {
    switch (visualKey) {
      case 'psx': {
        const glb = await loadPlayStationGlbModel(isSoftwareGl);
        return createPlayStationGlbConsoleRig(glb, isSoftwareGl);
      }
      case 'nes': {
        const glb = await loadNesGlbModel(isSoftwareGl);
        return createNesGlbConsoleRig(glb, isSoftwareGl);
      }
      case 'snes': {
        const glb = await loadSnesGlbModel(isSoftwareGl);
        return createSnesGlbConsoleRig(glb, isSoftwareGl);
      }
      case 'segaMD': {
        const glb = await loadSegaMdGlbModel(isSoftwareGl);
        return createTopSlotGlbConsoleRig(glb, isSoftwareGl, {
          core: 'segaMD',
          showcaseScale: 0.98,
          showcaseRotX: 0.26,
          showcaseRotY: -0.22,
          ledColorHex: 0xff2b3a,
          ledOffHex: 0x3a1014,
          ledSize: [0.065, 0.03, 0.04],
          cableColorHex: 0x3b82f6,
          cartridgeWidth: 1.72,
          minCartScale: 0.4,
          maxCartScale: 0.65,
          slotFitFactor: 0.9,
          entryLift: 0.98,
          seatDrop: 0.16,
        });
      }
      case 'n64': {
        const glb = await loadN64GlbModel(isSoftwareGl);
        return createTopSlotGlbConsoleRig(glb, isSoftwareGl, {
          core: 'n64',
          showcaseScale: 1.0,
          showcaseRotX: 0.25,
          showcaseRotY: -0.2,
          ledColorHex: 0xff2b3a,
          ledOffHex: 0x3a1014,
          ledSize: [0.075, 0.038, 0.04],
          cableColorHex: 0xef4444,
          cartridgeWidth: 1.96,
          minCartScale: 0.4,
          maxCartScale: 0.78,
          slotFitFactor: 0.94,
          entryLift: 1.06,
          seatDrop: 0.24,
        });
      }
      case 'segaSaturn': {
        const glb = await loadSegaSaturnGlbModel(isSoftwareGl);
        return createSegaSaturnGlbConsoleRig(glb, isSoftwareGl);
      }
      case 'gb': {
        const glb = await loadGbGlbModel(isSoftwareGl);
        return createTopSlotGlbConsoleRig(glb, isSoftwareGl, {
          core: 'gb',
          showcaseScale: 1.02,
          showcaseRotX: -0.06,
          showcaseRotY: -0.28,
          ledColorHex: 0xff2b3a,
          ledOffHex: 0x3a1014,
          ledSize: [0.048, 0.048, 0.024],
          cableColorHex: 0x84cc16,
          cartridgeWidth: 1.2,
          minCartScale: 0.62,
          maxCartScale: 0.84,
          slotFitFactor: 0.92,
          entryLift: 0.52,
          seatDrop: 0.84,
        });
      }
      case 'gba': {
        const glb = await loadGbaGlbModel(isSoftwareGl);
        return createTopSlotGlbConsoleRig(glb, isSoftwareGl, {
          core: 'gba',
          showcaseScale: 1.04,
          showcaseRotX: -0.05,
          showcaseRotY: -0.22,
          ledColorHex: 0x22ff66,
          ledOffHex: 0x162b1c,
          ledSize: [0.048, 0.048, 0.024],
          cableColorHex: 0x38bdf8,
          cartridgeWidth: 1.48,
          minCartScale: 0.62,
          maxCartScale: 0.82,
          slotFitFactor: 0.96,
          entryLift: 0.64,
          seatDrop: 0.54,
        });
      }
      default:
        break;
    }
  } catch (err) {
    console.warn(`[RetroShelf3D] Не удалось загрузить GLB консоли ${visualKey}, используется резервная модель:`, err);
  }
  return createConsoleModel(visualKey, isSoftwareGl);
}
