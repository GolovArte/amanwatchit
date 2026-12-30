import * as THREE from 'three';
import type { EmulatorCore, RetroGameEntry } from '../emulatorConfig';
import {
  CONSOLE_THEMES,
  createFallbackLabelTexture,
  createSpineTexture,
} from './textures';

export interface CartridgeRig {
  gameId: string;
  core: EmulatorCore;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  spineWidth: number;
  height: number;
  depth: number;
  setFrontCoverTexture: (texture: THREE.Texture) => void;
  setSpineTexture: (texture: THREE.Texture) => void;
  setDimmed: (dimFactor: number) => void;
  dispose: () => void;
}

interface ResourceBag {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

function trackGeo<T extends THREE.BufferGeometry>(bag: ResourceBag, g: T): T {
  bag.geometries.push(g);
  return g;
}

function trackMat<T extends THREE.Material>(bag: ResourceBag, m: T): T {
  bag.materials.push(m);
  return m;
}

function trackTex<T extends THREE.Texture>(bag: ResourceBag, t: T): T {
  bag.textures.push(t);
  return t;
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

function addFrontArtworkPlane(
  group: THREE.Group,
  bag: ResourceBag,
  widthZ: number,
  heightY: number,
  posX: number,
  posY: number,
  posZ: number,
  frontMat: THREE.MeshStandardMaterial
): THREE.Mesh {
  const planeGeo = trackGeo(bag, new THREE.PlaneGeometry(widthZ, heightY));
  const mesh = new THREE.Mesh(planeGeo, frontMat);
  mesh.rotation.y = Math.PI / 2;
  mesh.position.set(posX, posY, posZ);
  group.add(mesh);
  return mesh;
}

function addSpineArtworkPlane(
  group: THREE.Group,
  bag: ResourceBag,
  widthX: number,
  heightY: number,
  posY: number,
  posZ: number,
  spineMat: THREE.MeshStandardMaterial
): THREE.Mesh {
  const planeGeo = trackGeo(bag, new THREE.PlaneGeometry(widthX, heightY));
  const mesh = new THREE.Mesh(planeGeo, spineMat);
  mesh.position.set(0, posY, posZ);
  group.add(mesh);
  return mesh;
}

function buildNesCartridge(
  group: THREE.Group,
  bag: ResourceBag,
  shellMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  frontMat: THREE.MeshStandardMaterial,
  spineMat: THREE.MeshStandardMaterial,
  stripeColorHex: string
): { spineWidth: number; height: number; depth: number } {
  const spineWidth = 0.34;
  const height = 2.06;
  const depth = 1.62;
  const halfX = spineWidth / 2;
  const halfZ = depth / 2;

  // Main upper shell body (sits above narrower connector lip)
  const lowerH = 0.28;
  const upperH = height - lowerH;
  const mainGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth, upperH, depth));
  const mainMesh = new THREE.Mesh(mainGeo, shellMat);
  mainMesh.position.set(0, lowerH + upperH / 2, 0);
  group.add(mainMesh);

  // Narrower lower connector housing (iconic NES stepped base)
  const baseGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth * 0.9, lowerH, depth * 0.84));
  const baseMesh = new THREE.Mesh(baseGeo, accentMat);
  baseMesh.position.set(0, lowerH / 2, 0);
  group.add(baseMesh);

  // Dark PCB connector slot peeking at bottom
  const pcbGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth * 0.42, 0.04, depth * 0.68));
  const pcbMesh = new THREE.Mesh(pcbGeo, darkMat);
  pcbMesh.position.set(0, 0.02, 0);
  group.add(pcbMesh);

  // Signature vertical recessed column on the left side of front (+X, near +Z spine)
  const columnW = 0.42;
  const columnCenterZ = halfZ - 0.08 - columnW / 2;
  const columnBackGeo = trackGeo(bag, new THREE.BoxGeometry(0.03, height - 0.36, columnW));
  const columnBack = new THREE.Mesh(columnBackGeo, accentMat);
  columnBack.position.set(halfX - 0.005, lowerH + (height - 0.36) / 2, columnCenterZ);
  group.add(columnBack);

  // Iconic horizontal grip ribs along the left recessed column
  const ribGeo = trackGeo(bag, new THREE.BoxGeometry(0.026, 0.055, columnW - 0.05));
  for (let i = 0; i < 6; i += 1) {
    const rib = new THREE.Mesh(ribGeo, darkMat);
    rib.position.set(halfX + 0.006, height - 0.16 - i * 0.115, columnCenterZ);
    group.add(rib);
  }

  // Front label bezel border (right side of front face, toward -Z; ratio 0.716 matches NES boxart)
  const labelW = 1.06;
  const labelH = 1.48;
  const labelZ = -halfZ + 0.06 + labelW / 2;
  const labelY = lowerH + 0.24 + labelH / 2;

  const bezelGeo = trackGeo(bag, new THREE.BoxGeometry(0.014, labelH + 0.024, labelW + 0.024));
  const bezelMesh = new THREE.Mesh(bezelGeo, darkMat);
  bezelMesh.position.set(halfX + 0.002, labelY, labelZ);
  group.add(bezelMesh);

  addFrontArtworkPlane(group, bag, labelW, labelH, halfX + 0.012, labelY, labelZ, frontMat);

  // Signature wrap-over top-edge sticker strip (NES cartridges wrap onto the top edge)
  const wrapMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(stripeColorHex),
      roughness: 0.42,
      metalness: 0.05,
    })
  );
  const wrapTopGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth * 0.72, 0.012, labelW));
  const wrapTop = new THREE.Mesh(wrapTopGeo, wrapMat);
  wrapTop.position.set(0.01, height + 0.005, labelZ);
  group.add(wrapTop);

  // Embossed downward grip arrow near bottom of front face
  const arrowGeo = trackGeo(bag, new THREE.ConeGeometry(0.075, 0.09, 3));
  arrowGeo.rotateZ(Math.PI);
  arrowGeo.rotateY(Math.PI / 2);
  const arrow = new THREE.Mesh(arrowGeo, accentMat);
  arrow.position.set(halfX + 0.004, lowerH + 0.09, labelZ);
  group.add(arrow);

  // Crisp spine facing +Z
  addSpineArtworkPlane(
    group,
    bag,
    spineWidth * 0.84,
    upperH - 0.14,
    lowerH + upperH / 2,
    halfZ + 0.004,
    spineMat
  );

  return { spineWidth, height, depth };
}

function buildSnesCartridge(
  group: THREE.Group,
  bag: ResourceBag,
  shellMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  frontMat: THREE.MeshStandardMaterial,
  spineMat: THREE.MeshStandardMaterial
): { spineWidth: number; height: number; depth: number } {
  const spineWidth = 0.36;
  const height = 1.48;
  const depth = 2.02;
  const halfX = spineWidth / 2;
  const halfZ = depth / 2;

  // Wide SNES body with gentle rounded/arched upper edge (PAL/Super Famicom / curved top silhouette)
  const shape = new THREE.Shape();
  const r = 0.14;
  shape.moveTo(-halfZ + 0.06, 0.04);
  shape.lineTo(halfZ - 0.06, 0.04);
  shape.lineTo(halfZ - 0.04, height - r - 0.08);
  shape.quadraticCurveTo(halfZ - 0.04, height - 0.06, halfZ - r - 0.12, height - 0.04);
  shape.quadraticCurveTo(0, height + 0.04, -halfZ + r + 0.12, height - 0.04);
  shape.quadraticCurveTo(-halfZ + 0.04, height - 0.06, -halfZ + 0.04, height - r - 0.08);
  shape.closePath();

  const bodyGeo = trackGeo(bag, createExtrudedSideProfile(shape, spineWidth, 0.035, 0.035));
  const bodyMesh = new THREE.Mesh(bodyGeo, shellMat);
  group.add(bodyMesh);

  // Darker lower connector lip
  const connectorGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth * 0.72, 0.06, depth * 0.78));
  const connector = new THREE.Mesh(connectorGeo, darkMat);
  connector.position.set(0, 0.03, 0);
  group.add(connector);

  // Front recessed framing bay + twin vertical shoulder moldings
  const shoulderGeo = trackGeo(bag, new THREE.BoxGeometry(0.035, height - 0.24, 0.18));
  for (const sign of [-1, 1]) {
    const shoulder = new THREE.Mesh(shoulderGeo, accentMat);
    shoulder.position.set(halfX - 0.004, height * 0.48, sign * (halfZ - 0.16));
    group.add(shoulder);
  }

  // Front recessed label frame (ratio 1.442 matches SNES boxart edge-to-edge)
  const labelW = 1.5;
  const labelH = 1.04;
  const labelY = height * 0.54;
  const frameGeo = trackGeo(bag, new THREE.BoxGeometry(0.014, labelH + 0.028, labelW + 0.028));
  const frame = new THREE.Mesh(frameGeo, accentMat);
  frame.position.set(halfX + 0.002, labelY, 0);
  group.add(frame);

  addFrontArtworkPlane(group, bag, labelW, labelH, halfX + 0.012, labelY, 0, frontMat);

  // Bottom lock groove detail
  const grooveGeo = trackGeo(bag, new THREE.BoxGeometry(0.025, 0.12, 0.36));
  const groove = new THREE.Mesh(grooveGeo, darkMat);
  groove.position.set(halfX + 0.002, 0.15, 0);
  group.add(groove);

  // Spine facing +Z
  addSpineArtworkPlane(
    group,
    bag,
    spineWidth * 0.76,
    height - 0.22,
    height * 0.49,
    halfZ + 0.003,
    spineMat
  );

  return { spineWidth, height, depth };
}

function buildSegaMdCartridge(
  group: THREE.Group,
  bag: ResourceBag,
  shellMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  frontMat: THREE.MeshStandardMaterial,
  spineMat: THREE.MeshStandardMaterial,
  stripeColorHex: string
): { spineWidth: number; height: number; depth: number } {
  const spineWidth = 0.34;
  const height = 1.74;
  const depth = 1.56;
  const halfX = spineWidth / 2;
  const halfZ = depth / 2;

  // Iconic Sega Mega Drive / Genesis black shell with curved arched top dome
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

  const bodyGeo = trackGeo(bag, createExtrudedSideProfile(shape, spineWidth, 0.03, 0.032));
  const body = new THREE.Mesh(bodyGeo, shellMat);
  group.add(body);

  // Subtle side grip ridge moldings
  const gripGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth * 0.7, 0.035, 0.03));
  for (let i = 0; i < 4; i += 1) {
    const grip = new THREE.Mesh(gripGeo, accentMat);
    grip.position.set(0, 0.56 + i * 0.09, -halfZ + 0.005);
    group.add(grip);
  }

  // Front glossy sticker (portrait ratio 0.746 matches Genesis/Mega Drive boxart edge-to-edge)
  const labelW = 1.06;
  const labelH = 1.42;
  const labelY = 0.96;

  const bezelGeo = trackGeo(bag, new THREE.BoxGeometry(0.014, labelH + 0.026, labelW + 0.026));
  const bezel = new THREE.Mesh(bezelGeo, accentMat);
  bezel.position.set(halfX + 0.002, labelY, 0);
  group.add(bezel);

  addFrontArtworkPlane(group, bag, labelW, labelH, halfX + 0.012, labelY, 0, frontMat);

  // Colored Mega Drive accent stripe wrapping top edge
  const stripeMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(stripeColorHex),
      roughness: 0.35,
      metalness: 0.1,
    })
  );
  const stripeGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth * 0.56, 0.018, labelW * 0.92));
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(0.01, height + 0.016, 0);
  group.add(stripe);

  // Spine facing +Z
  addSpineArtworkPlane(
    group,
    bag,
    spineWidth * 0.76,
    height - 0.34,
    height * 0.48,
    halfZ + 0.003,
    spineMat
  );

  return { spineWidth, height, depth };
}

function buildGameBoyCartridge(
  group: THREE.Group,
  bag: ResourceBag,
  shellMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  frontMat: THREE.MeshStandardMaterial,
  spineMat: THREE.MeshStandardMaterial
): { spineWidth: number; height: number; depth: number } {
  const spineWidth = 0.24;
  const height = 1.26;
  const depth = 1.12;
  const halfX = spineWidth / 2;
  const halfZ = depth / 2;

  // Compact square Game Boy silhouette with iconic cut-off upper-right corner
  // (Shape +X maps to -Z, which becomes viewer RIGHT when cartridge faces camera)
  const notch = 0.18;
  const shape = new THREE.Shape();
  shape.moveTo(-halfZ + 0.03, 0.02);
  shape.lineTo(halfZ - 0.03, 0.02);
  shape.lineTo(halfZ - 0.03, height - notch);
  shape.lineTo(halfZ - notch, height - 0.02);
  shape.lineTo(-halfZ + 0.03, height - 0.02);
  shape.closePath();

  const bodyGeo = trackGeo(bag, createExtrudedSideProfile(shape, spineWidth, 0.022, 0.024));
  const body = new THREE.Mesh(bodyGeo, shellMat);
  group.add(body);

  // Iconic horizontal grip bars across top front band
  const gripGeo = trackGeo(bag, new THREE.BoxGeometry(0.016, 0.022, depth - 0.22));
  for (let i = 0; i < 3; i += 1) {
    const grip = new THREE.Mesh(gripGeo, accentMat);
    grip.position.set(halfX + 0.004, height - 0.08 - i * 0.045, -0.02);
    group.add(grip);
  }

  // Recessed oval "GAME BOY" header bar
  const headerGeo = trackGeo(bag, new THREE.BoxGeometry(0.016, 0.095, depth * 0.64));
  const header = new THREE.Mesh(headerGeo, accentMat);
  header.position.set(halfX + 0.002, height - 0.24, 0.02);
  group.add(header);

  // Square recessed front label (ratio 1.077 matches Game Boy boxart edge-to-edge)
  const labelW = 0.84;
  const labelH = 0.78;
  const labelY = 0.56;
  const frameGeo = trackGeo(bag, new THREE.BoxGeometry(0.012, labelH + 0.022, labelW + 0.022));
  const frame = new THREE.Mesh(frameGeo, darkMat);
  frame.position.set(halfX + 0.002, labelY, 0);
  group.add(frame);

  addFrontArtworkPlane(group, bag, labelW, labelH, halfX + 0.011, labelY, 0, frontMat);

  // Iconic bottom embossed arrow
  const arrowGeo = trackGeo(bag, new THREE.ConeGeometry(0.055, 0.065, 3));
  arrowGeo.rotateZ(Math.PI);
  arrowGeo.rotateY(Math.PI / 2);
  const arrow = new THREE.Mesh(arrowGeo, accentMat);
  arrow.position.set(halfX + 0.004, 0.11, 0);
  group.add(arrow);

  // Spine facing +Z
  addSpineArtworkPlane(
    group,
    bag,
    spineWidth * 0.78,
    height - 0.16,
    height * 0.49,
    halfZ + 0.002,
    spineMat
  );

  return { spineWidth, height, depth };
}

function buildGbaCartridge(
  group: THREE.Group,
  bag: ResourceBag,
  shellMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  frontMat: THREE.MeshStandardMaterial,
  spineMat: THREE.MeshStandardMaterial
): { spineWidth: number; height: number; depth: number } {
  const spineWidth = 0.22;
  const height = 1.0;
  const depth = 1.38;
  const halfX = spineWidth / 2;
  const halfZ = depth / 2;

  // Compact GBA cartridge silhouette with flared top thumb-grip ears
  const shape = new THREE.Shape();
  const baseHalfW = halfZ - 0.08;
  shape.moveTo(-baseHalfW, 0.02);
  shape.lineTo(baseHalfW, 0.02);
  shape.lineTo(baseHalfW, height - 0.2);
  shape.lineTo(halfZ - 0.02, height - 0.16);
  shape.lineTo(halfZ - 0.02, height - 0.04);
  shape.quadraticCurveTo(0, height + 0.02, -halfZ + 0.02, height - 0.04);
  shape.lineTo(-halfZ + 0.02, height - 0.16);
  shape.lineTo(-baseHalfW, height - 0.2);
  shape.closePath();

  const bodyGeo = trackGeo(bag, createExtrudedSideProfile(shape, spineWidth, 0.02, 0.022));
  const body = new THREE.Mesh(bodyGeo, shellMat);
  group.add(body);

  // Prominent protruding top thumb-grip lip (distinctive GBA ridge)
  const gripLipGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth + 0.045, 0.14, depth - 0.02));
  const gripLip = new THREE.Mesh(gripLipGeo, accentMat);
  gripLip.position.set(0, height - 0.09, 0);
  group.add(gripLip);

  // Recessed front wide label filling the GBA faceplate cleanly (ratio 1.571)
  const labelW = 1.1;
  const labelH = 0.7;
  const labelY = 0.43;
  const frameGeo = trackGeo(bag, new THREE.BoxGeometry(0.012, labelH + 0.024, labelW + 0.024));
  const frame = new THREE.Mesh(frameGeo, darkMat);
  frame.position.set(halfX + 0.002, labelY, 0);
  group.add(frame);

  addFrontArtworkPlane(group, bag, labelW, labelH, halfX + 0.011, labelY, 0, frontMat);

  // Spine facing +Z
  addSpineArtworkPlane(
    group,
    bag,
    spineWidth * 0.78,
    height - 0.18,
    height * 0.46,
    halfZ - 0.056,
    spineMat
  );

  return { spineWidth: spineWidth + 0.04, height, depth };
}

function buildPs1JewelCase(
  group: THREE.Group,
  bag: ResourceBag,
  darkMat: THREE.MeshStandardMaterial,
  frontMat: THREE.MeshStandardMaterial,
  spineMat: THREE.MeshStandardMaterial,
  isSoftwareGl: boolean
): { spineWidth: number; height: number; depth: number } {
  const spineWidth = 0.25;
  const height = 1.88;
  const depth = 1.98;
  const halfX = spineWidth / 2;
  const halfZ = depth / 2;

  // Inner matte-black CD jewel tray (back half of case + spine tray)
  const trayGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth * 0.62, height - 0.06, depth - 0.06));
  const tray = new THREE.Mesh(trayGeo, darkMat);
  tray.position.set(-spineWidth * 0.16, height / 2, 0);
  group.add(tray);

  // Metallic compact disc rim visible subtly through transparent edge
  const discMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xd8dce8,
      metalness: 0.88,
      roughness: 0.22,
    })
  );
  const discGeo = trackGeo(bag, new THREE.CylinderGeometry(0.76, 0.76, 0.016, 28));
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.set(0.01, height / 2, -0.05);
  group.add(disc);

  // Square PlayStation front booklet artwork sitting directly behind clear lid (ratio 1.034)
  const artW = depth - 0.14;
  const artH = height - 0.1;
  addFrontArtworkPlane(group, bag, artW, artH, halfX - 0.022, height / 2, 0, frontMat);

  // Crisp black PS1 spine inlay facing +Z
  addSpineArtworkPlane(
    group,
    bag,
    spineWidth * 0.82,
    height - 0.1,
    height / 2,
    halfZ - 0.012,
    spineMat
  );

  // Translucent crystal-acrylic Jewel Case outer shell & hinged lid
  const glassMat = trackMat(
    bag,
    isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xeaf2ff,
          roughness: 0.12,
          metalness: 0.15,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xf4f8ff,
          roughness: 0.08,
          metalness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          reflectivity: 0.9,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        })
  );

  const shellGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth, height, depth));
  const shell = new THREE.Mesh(shellGeo, glassMat);
  shell.position.set(0, height / 2, 0);
  shell.renderOrder = 2;
  group.add(shell);

  // Subtle crisp acrylic edge rim frames (top & bottom crystal rails)
  const railMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.2,
      metalness: 0.25,
      transparent: true,
      opacity: 0.45,
    })
  );
  const railGeo = trackGeo(bag, new THREE.BoxGeometry(spineWidth + 0.004, 0.028, depth + 0.004));
  const topRail = new THREE.Mesh(railGeo, railMat);
  topRail.position.set(0, height - 0.014, 0);
  group.add(topRail);

  const bottomRail = new THREE.Mesh(railGeo, railMat);
  bottomRail.position.set(0, 0.014, 0);
  group.add(bottomRail);

  // Spine vertical ribbed texture detail on front-left of jewel case
  const ribGeo = trackGeo(bag, new THREE.BoxGeometry(0.012, height - 0.12, 0.02));
  for (let i = 0; i < 3; i += 1) {
    const rib = new THREE.Mesh(ribGeo, railMat);
    rib.position.set(halfX - 0.004, height / 2, halfZ - 0.045 - i * 0.036);
    group.add(rib);
  }

  return { spineWidth, height, depth };
}

/**
 * Создаёт процедурную 3D-модель картриджа (или CD Jewel Case для PS1)
 * с опорной точкой внизу по центру (`y = 0`), корешком к `+Z` и лицевой обложкой к `+X`.
 */
export function createCartridgeModel(
  game: RetroGameEntry,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): CartridgeRig {
  const theme = CONSOLE_THEMES[game.core];
  const bag: ResourceBag = {
    geometries: [],
    materials: [],
    textures: [],
  };

  const group = new THREE.Group();
  group.name = `cartridge-${game.id}`;

  const shellMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: theme.shellHex,
      roughness: theme.shellRoughness,
      metalness: 0.08,
      envMapIntensity: 0.55,
    })
  );

  const accentMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: theme.shellAccentHex,
      roughness: Math.min(0.9, theme.shellRoughness + 0.08),
      metalness: 0.06,
      envMapIntensity: 0.45,
    })
  );

  const darkMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0x101116,
      roughness: 0.62,
      metalness: 0.08,
      envMapIntensity: 0.4,
    })
  );

  const fallbackFrontTex = trackTex(bag, createFallbackLabelTexture(game, maxAnisotropy));
  const spineTex = trackTex(bag, createSpineTexture(game, maxAnisotropy));

  const frontMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: fallbackFrontTex,
      roughness: 0.36,
      metalness: 0.04,
      envMapIntensity: 0.45,
      color: 0xffffff,
    })
  );

  const spineMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: spineTex,
      roughness: 0.42,
      metalness: 0.04,
      envMapIntensity: 0.45,
      color: 0xffffff,
    })
  );

  let dims: { spineWidth: number; height: number; depth: number };

  switch (game.core) {
    case 'nes':
      dims = buildNesCartridge(
        group,
        bag,
        shellMat,
        accentMat,
        darkMat,
        frontMat,
        spineMat,
        theme.stripeHex
      );
      break;
    case 'snes':
      dims = buildSnesCartridge(group, bag, shellMat, accentMat, darkMat, frontMat, spineMat);
      break;
    case 'segaMD':
      dims = buildSegaMdCartridge(
        group,
        bag,
        shellMat,
        accentMat,
        frontMat,
        spineMat,
        theme.stripeHex
      );
      break;
    case 'gb':
      dims = buildGameBoyCartridge(group, bag, shellMat, accentMat, darkMat, frontMat, spineMat);
      break;
    case 'gba':
      dims = buildGbaCartridge(group, bag, shellMat, accentMat, darkMat, frontMat, spineMat);
      break;
    case 'psx':
    default:
      dims = buildPs1JewelCase(group, bag, darkMat, frontMat, spineMat, isSoftwareGl);
      break;
  }

  // Enable lightweight shadows on opaque cartridge parts (hardware WebGL only)
  if (!isSoftwareGl) {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        const isTransparent = !Array.isArray(mat) && mat.transparent;
        if (!isTransparent) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      }
    });
  }

  // Simplified invisible bounding-box hit mesh on layer 1 for fast raycasting
  const hitGeo = trackGeo(
    bag,
    new THREE.BoxGeometry(dims.spineWidth + 0.08, dims.height + 0.08, dims.depth + 0.08)
  );
  const hitMat = trackMat(
    bag,
    new THREE.MeshBasicMaterial({
      visible: false,
    })
  );
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(0, dims.height / 2, 0);
  hitMesh.layers.set(1);
  hitMesh.userData.gameId = game.id;
  group.add(hitMesh);

  // Track base colors for subtle background dimming when another cartridge is inspected
  const dimmableMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseColor: THREE.Color }> = [];
  for (const m of bag.materials) {
    if (m instanceof THREE.MeshStandardMaterial) {
      dimmableMaterials.push({ mat: m, baseColor: m.color.clone() });
    }
  }
  let lastDim = -1;
  let activeFrontTex: THREE.Texture = fallbackFrontTex;
  let activeSpineTex: THREE.Texture = spineTex;

  return {
    gameId: game.id,
    core: game.core,
    group,
    hitMesh,
    spineWidth: dims.spineWidth,
    height: dims.height,
    depth: dims.depth,
    setFrontCoverTexture(texture: THREE.Texture) {
      if (activeFrontTex && activeFrontTex !== texture) {
        activeFrontTex.dispose();
        const idx = bag.textures.indexOf(activeFrontTex);
        if (idx >= 0) bag.textures.splice(idx, 1);
      }
      activeFrontTex = texture;
      bag.textures.push(texture);
      frontMat.map = texture;
      frontMat.needsUpdate = true;
    },
    setSpineTexture(texture: THREE.Texture) {
      if (activeSpineTex && activeSpineTex !== texture) {
        activeSpineTex.dispose();
        const idx = bag.textures.indexOf(activeSpineTex);
        if (idx >= 0) bag.textures.splice(idx, 1);
      }
      activeSpineTex = texture;
      bag.textures.push(texture);
      spineMat.map = texture;
      spineMat.needsUpdate = true;
    },
    setDimmed(dimFactor: number) {
      const clamped = Math.max(0, Math.min(1, dimFactor));
      if (Math.abs(clamped - lastDim) < 0.004) return;
      lastDim = clamped;
      const brightness = 1 - clamped * 0.62;
      for (const entry of dimmableMaterials) {
        entry.mat.color.copy(entry.baseColor).multiplyScalar(brightness);
      }
    },
    dispose() {
      for (const g of bag.geometries) g.dispose();
      for (const m of bag.materials) m.dispose();
      for (const t of bag.textures) t.dispose();
      bag.geometries.length = 0;
      bag.materials.length = 0;
      bag.textures.length = 0;
    },
  };
}
