import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  PLATFORM_META_BY_NAME,
  RETRO_PLATFORMS,
  type RetroGameEntry,
  type RetroPlatformMeta,
} from '../emulatorConfig';
import { createCartridgeModel, type CartridgeRig } from './cartridgeModels';
import {
  createPlatformPlaqueTexture,
  createWoodShelfTexture,
  loadCoverTexturesAsync,
  loadShelfBackdropTextureAsync,
} from './textures';

export interface RetroCartridgeShelf3DProps {
  games: readonly RetroGameEntry[];
  paused?: boolean;
  onLaunchGame: (game: RetroGameEntry) => void;
}

interface SlotMeta {
  rig: CartridgeRig;
  baseX: number;
  baseY: number;
  baseZ: number;
  inspectScale: number;
}

interface PlatformTierGroup {
  meta: RetroPlatformMeta;
  games: RetroGameEntry[];
}

const TIER_STEP = 2.68;
const TIER_PLANK_THICKNESS = 0.18;

// Pre-allocated math helpers at module scope to keep RAF GC-free
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2(99, 99);

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /SwiftShader|llvmpipe|Software|Mesa|Microsoft Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function groupGamesByPlatform(games: readonly RetroGameEntry[]): PlatformTierGroup[] {
  const byPlatform = new Map<string, RetroGameEntry[]>();
  for (const game of games) {
    const list = byPlatform.get(game.platform);
    if (list) {
      list.push(game);
    } else {
      byPlatform.set(game.platform, [game]);
    }
  }

  const tiers: PlatformTierGroup[] = [];
  for (const meta of RETRO_PLATFORMS) {
    const list = byPlatform.get(meta.platform);
    if (list && list.length > 0) {
      tiers.push({ meta, games: list });
    }
  }
  return tiers;
}

export function RetroCartridgeShelf3D({
  games,
  paused = false,
  onLaunchGame,
}: RetroCartridgeShelf3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [canScrollX, setCanScrollX] = useState(false);
  const [canScrollY, setCanScrollY] = useState(false);

  // Refs read exclusively inside RAF (never trigger React re-renders on frame/pointermove)
  const selectedIdRef = useRef<string | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const pausedRef = useRef<boolean>(paused);
  const pointerActiveRef = useRef<boolean>(false);
  const raycastDirtyRef = useRef<boolean>(false);

  const scrollXRef = useRef<number>(0);
  const targetScrollXRef = useRef<number>(0);
  const maxScrollXRef = useRef<number>(0);

  const scrollYRef = useRef<number>(0);
  const targetScrollYRef = useRef<number>(0);
  const minScrollYRef = useRef<number>(0);
  const maxScrollYRef = useRef<number>(0);

  const dimFactorRef = useRef<number>(0);
  const viewportWidthRef = useRef<number>(1024);
  const viewportHeightRef = useRef<number>(640);

  // Imperative DOM refs for the right-hand hover preview card (zero React setState on mousemove/RAF)
  const gamesByIdRef = useRef<Map<string, RetroGameEntry>>(new Map());
  const hoverCardRef = useRef<HTMLDivElement | null>(null);
  const hoverPlatformRef = useRef<HTMLSpanElement | null>(null);
  const hoverMetaRef = useRef<HTMLSpanElement | null>(null);
  const hoverTitleRef = useRef<HTMLHeadingElement | null>(null);
  const hoverDescRef = useRef<HTMLParagraphElement | null>(null);

  const syncHoverCardDom = useCallback((gameId: string | null) => {
    const card = hoverCardRef.current;
    if (!card) return;
    if (!gameId || selectedIdRef.current) {
      card.style.opacity = '0';
      card.style.transform = 'translateY(6px)';
      return;
    }
    const game = gamesByIdRef.current.get(gameId);
    if (!game) {
      card.style.opacity = '0';
      card.style.transform = 'translateY(6px)';
      return;
    }
    const meta = PLATFORM_META_BY_NAME[game.platform];
    if (hoverPlatformRef.current) {
      hoverPlatformRef.current.textContent = game.platform;
      hoverPlatformRef.current.style.color = meta.accentHex;
    }
    if (hoverMetaRef.current) {
      const parts: string[] = [];
      if (typeof game.year === 'number') parts.push(String(game.year));
      if (typeof game.sizeMB === 'number') parts.push(`${game.sizeMB} МБ`);
      hoverMetaRef.current.textContent = parts.length > 0 ? `· ${parts.join(' · ')}` : '';
    }
    if (hoverTitleRef.current) {
      hoverTitleRef.current.textContent = game.title;
    }
    if (hoverDescRef.current) {
      hoverDescRef.current.textContent = game.description ?? '';
      hoverDescRef.current.style.display = game.description ? 'block' : 'none';
    }
    card.style.opacity = '1';
    card.style.transform = 'translateY(0px)';
  }, []);

  const sceneApiRef = useRef<{
    rebuildBookcase: (list: readonly RetroGameEntry[]) => void;
    nudgeScrollX: (delta: number) => void;
    nudgeScrollY: (delta: number) => void;
    pauseLoop: () => void;
    resumeLoopIfNeeded: () => void;
  } | null>(null);

  const selectedGame = useMemo(
    () => (selectedGameId ? games.find((g) => g.id === selectedGameId) ?? null : null),
    [games, selectedGameId]
  );

  const tierCount = useMemo(() => groupGamesByPlatform(games).length, [games]);

  useEffect(() => {
    const map = new Map<string, RetroGameEntry>();
    for (const g of games) {
      map.set(g.id, g);
    }
    gamesByIdRef.current = map;
  }, [games]);

  useEffect(() => {
    if (selectedGameId && !games.some((g) => g.id === selectedGameId)) {
      setSelectedGameId(null);
    }
  }, [games, selectedGameId]);

  useEffect(() => {
    selectedIdRef.current = selectedGameId;
    if (selectedGameId) {
      syncHoverCardDom(null);
    }
  }, [selectedGameId, syncHoverCardDom]);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      sceneApiRef.current?.pauseLoop();
    } else {
      sceneApiRef.current?.resumeLoopIfNeeded();
    }
  }, [paused]);

  const handleReturnToShelf = useCallback(() => {
    setSelectedGameId(null);
  }, []);

  const handleScrollX = useCallback((direction: -1 | 1) => {
    sceneApiRef.current?.nudgeScrollX(direction * 2.2);
  }, []);

  const handleScrollY = useCallback((direction: -1 | 1) => {
    sceneApiRef.current?.nudgeScrollY(direction * TIER_STEP);
  }, []);

  // Keyboard navigation (Escape dismisses cartridge; arrows scroll shelves)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape' && selectedIdRef.current) {
        e.preventDefault();
        setSelectedGameId(null);
        return;
      }

      if (!selectedIdRef.current) {
        if (e.key === 'ArrowLeft') {
          sceneApiRef.current?.nudgeScrollX(-1.8);
        } else if (e.key === 'ArrowRight') {
          sceneApiRef.current?.nudgeScrollX(1.8);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          sceneApiRef.current?.nudgeScrollY(-TIER_STEP);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          sceneApiRef.current?.nudgeScrollY(TIER_STEP);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Main Three.js scene lifecycle (mounts once, rebuilds bookcase tiers cleanly when `games` changes)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError(
        'Не удалось инициализировать WebGL для 3D-полки. Переключитесь в режим «Сетка».'
      );
      return undefined;
    }

    const initW = Math.max(container.clientWidth, 320);
    const initH = Math.max(container.clientHeight, 400);
    viewportWidthRef.current = initW;
    viewportHeightRef.current = initH;

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    container.appendChild(canvas);

    const maxAnisotropy = isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09090e);
    scene.fog = new THREE.FogExp2(0x09090e, 0.032);

    const camera = new THREE.PerspectiveCamera(38, initW / initH, 0.1, 65);
    camera.position.set(0, 0, 7.6);
    camera.lookAt(0, 0, 0);

    // Subtle specular environment reflections (kept low so directional & shelf lights carve real depth!)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.2;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Rich 3-point + under-shelf cabinet lighting
    const hemiLight = new THREE.HemisphereLight(0x6c84b5, 0x160e09, 0.26);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe7c2, 2.35);
    keyLight.position.set(5.2, 3.4, 8.4);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 26;
      keyLight.shadow.camera.left = -8.5;
      keyLight.shadow.camera.right = 8.5;
      keyLight.shadow.camera.top = 7.5;
      keyLight.shadow.camera.bottom = -7.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
      keyLight.shadow.radius = 2.5;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5b82d6, 0.78);
    rimLight.position.set(-5.8, 3.0, -2.0);
    scene.add(rimLight);

    // Warm dedicated light illuminating the rotated front cover art during inspection
    const inspectLight = new THREE.DirectionalLight(0xfff5e4, 0);
    inspectLight.position.set(1.2, 2.4, 8.5);
    scene.add(inspectLight);

    // Shared static bookcase materials (disposed on unmount)
    const staticGeos: THREE.BufferGeometry[] = [];
    const staticMats: THREE.Material[] = [];
    const staticTextures: THREE.Texture[] = [];

    const woodTex = createWoodShelfTexture(maxAnisotropy);
    staticTextures.push(woodTex);

    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.62,
      metalness: 0.06,
      envMapIntensity: 0.35,
      color: 0x9b7454,
    });
    staticMats.push(woodMat);

    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.25,
      color: 0x5c4230,
    });
    staticMats.push(darkWoodMat);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a853,
      roughness: 0.32,
      metalness: 0.82,
      envMapIntensity: 0.85,
    });
    staticMats.push(brassMat);

    const backWallMat = new THREE.MeshStandardMaterial({
      color: 0x141520,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: 0.18,
    });
    staticMats.push(backWallMat);

    const ledStripMat = new THREE.MeshBasicMaterial({
      color: 0xffd78a,
    });
    staticMats.push(ledStripMat);

    const contactShadowMat = new THREE.MeshBasicMaterial({
      color: 0x040305,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    staticMats.push(contactShadowMat);

    // Bookcase root group (translated smoothly by scrollX & scrollY)
    const bookcaseGroup = new THREE.Group();
    scene.add(bookcaseGroup);

    // Pool of 3 warm under-shelf amber PointLights that follow visible shelf tiers
    const shelfPointLights: THREE.PointLight[] = [];
    for (let i = 0; i < 3; i += 1) {
      const pt = new THREE.PointLight(0xffc978, 0, 9.2, 2.0);
      pt.castShadow = false;
      bookcaseGroup.add(pt);
      shelfPointLights.push(pt);
    }

    // Subtle dark dimming veil placed between background bookcase and foreground inspected cartridge
    const veilGeo = new THREE.PlaneGeometry(40, 26);
    staticGeos.push(veilGeo);
    const veilMat = new THREE.MeshBasicMaterial({
      color: 0x050509,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    staticMats.push(veilMat);
    const veilMesh = new THREE.Mesh(veilGeo, veilMat);
    veilMesh.position.set(0, 0, 2.4);
    veilMesh.renderOrder = 1;
    scene.add(veilMesh);

    // Dynamic bookcase resources rebuilt whenever `games` filter changes
    let dynamicGeos: THREE.BufferGeometry[] = [];
    let dynamicMats: THREE.Material[] = [];
    let dynamicTextures: THREE.Texture[] = [];
    let dynamicObjects: THREE.Object3D[] = [];
    let slots: SlotMeta[] = [];
    let hitMeshes: THREE.Object3D[] = [];
    let tierYs: number[] = [];
    let maxRowWidth = 0;
    let bookcaseTopY = 2.6;
    let bookcaseBottomY = -0.3;
    let targetCameraZ = 7.6;
    let coverAbortController: AbortController | null = null;

    const recalcScrollBounds = () => {
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const visibleH = 2 * Math.tan(fovRad / 2) * targetCameraZ;
      const visibleW = visibleH * camera.aspect;

      // Horizontal bounds
      const overflowX = Math.max(0, (maxRowWidth - visibleW * 0.76) * 0.5);
      maxScrollXRef.current = overflowX;
      targetScrollXRef.current = THREE.MathUtils.clamp(
        targetScrollXRef.current,
        -overflowX,
        overflowX
      );
      scrollXRef.current = THREE.MathUtils.clamp(scrollXRef.current, -overflowX, overflowX);
      setCanScrollX(overflowX > 0.15);

      // Vertical bounds across stacked platform shelves
      const totalH = bookcaseTopY - bookcaseBottomY;
      const margin = 0.22;
      if (totalH <= visibleH - margin * 2) {
        const centerY = -(bookcaseTopY + bookcaseBottomY) * 0.5;
        minScrollYRef.current = centerY;
        maxScrollYRef.current = centerY;
        targetScrollYRef.current = centerY;
        scrollYRef.current = centerY;
        setCanScrollY(false);
      } else {
        const topAlignedY = visibleH * 0.5 - margin - bookcaseTopY;
        const bottomAlignedY = -visibleH * 0.5 + margin - bookcaseBottomY;
        minScrollYRef.current = Math.min(topAlignedY, bottomAlignedY);
        maxScrollYRef.current = Math.max(topAlignedY, bottomAlignedY);
        targetScrollYRef.current = THREE.MathUtils.clamp(
          targetScrollYRef.current,
          minScrollYRef.current,
          maxScrollYRef.current
        );
        scrollYRef.current = THREE.MathUtils.clamp(
          scrollYRef.current,
          minScrollYRef.current,
          maxScrollYRef.current
        );
        setCanScrollY(maxScrollYRef.current - minScrollYRef.current > 0.15);
      }
    };

    const disposeDynamicBookcase = () => {
      if (coverAbortController) {
        coverAbortController.abort();
        coverAbortController = null;
      }
      for (const slot of slots) {
        bookcaseGroup.remove(slot.rig.group);
        slot.rig.dispose();
      }
      for (const obj of dynamicObjects) {
        bookcaseGroup.remove(obj);
      }
      for (const g of dynamicGeos) g.dispose();
      for (const m of dynamicMats) m.dispose();
      for (const t of dynamicTextures) t.dispose();

      slots = [];
      hitMeshes = [];
      tierYs = [];
      dynamicObjects = [];
      dynamicGeos = [];
      dynamicMats = [];
      dynamicTextures = [];
      hoveredIdRef.current = null;
      syncHoverCardDom(null);
    };

    const rebuildBookcase = (list: readonly RetroGameEntry[]) => {
      disposeDynamicBookcase();

      const controller = new AbortController();
      coverAbortController = controller;

      const tiers = groupGamesByPlatform(list);
      const gap = 0.16;

      // Measure widest platform row to size the uniform bookcase cabinet
      const tierBuiltRigs: Array<{ tier: PlatformTierGroup; rigs: CartridgeRig[]; width: number }> =
        [];
      let widestRow = 0;

      for (const tier of tiers) {
        const rigs = tier.games.map((game) =>
          createCartridgeModel(game, maxAnisotropy, isSoftwareGl)
        );
        let rowW = 0;
        for (let i = 0; i < rigs.length; i += 1) {
          rowW += rigs[i].spineWidth;
          if (i < rigs.length - 1) rowW += gap;
        }
        if (rowW > widestRow) widestRow = rowW;
        tierBuiltRigs.push({ tier, rigs, width: rowW });
      }

      maxRowWidth = widestRow;
      const shelfWidth = Math.max(9.6, widestRow + 3.6);
      woodTex.repeat.set(Math.max(2, Math.round(shelfWidth / 3.2)), 1);

      const plankGeo = new THREE.BoxGeometry(shelfWidth, TIER_PLANK_THICKNESS, 2.52);
      const brassLipGeo = new THREE.BoxGeometry(shelfWidth, 0.04, 0.05);
      const ledGeo = new THREE.BoxGeometry(shelfWidth - 0.55, 0.024, 0.048);
      const bookendGeo = new THREE.BoxGeometry(0.11, 1.04, 1.24);
      const plaqueGeo = new THREE.PlaneGeometry(1.75, 0.24);
      const backdropH = TIER_STEP - TIER_PLANK_THICKNESS - 0.02;
      const backdropW = shelfWidth - 0.04;
      const backdropGeo = new THREE.PlaneGeometry(backdropW, backdropH);
      dynamicGeos.push(plankGeo, brassLipGeo, ledGeo, bookendGeo, plaqueGeo, backdropGeo);

      const addStatic = (obj: THREE.Object3D) => {
        bookcaseGroup.add(obj);
        dynamicObjects.push(obj);
      };

      // Top crown shelf closing the top of tier 0
      const crownY = TIER_STEP - TIER_PLANK_THICKNESS;
      const crownMesh = new THREE.Mesh(plankGeo, woodMat);
      crownMesh.position.set(0, crownY + TIER_PLANK_THICKNESS * 0.5, 0.04);
      crownMesh.receiveShadow = !isSoftwareGl;
      addStatic(crownMesh);

      const crownLip = new THREE.Mesh(brassLipGeo, brassMat);
      crownLip.position.set(0, crownY + TIER_PLANK_THICKNESS * 0.5, 1.31);
      addStatic(crownLip);

      // Build each platform shelf tier stacked vertically
      for (let t = 0; t < tierBuiltRigs.length; t += 1) {
        const { tier, rigs, width } = tierBuiltRigs[t];
        const tierY = -t * TIER_STEP;
        tierYs.push(tierY);

        // Wooden plank (top surface sits cleanly at `y = tierY`)
        const plank = new THREE.Mesh(plankGeo, woodMat);
        plank.position.set(0, tierY - TIER_PLANK_THICKNESS * 0.5, 0.04);
        plank.receiveShadow = !isSoftwareGl;
        addStatic(plank);

        // Brushed brass front rail
        const lip = new THREE.Mesh(brassLipGeo, brassMat);
        lip.position.set(0, tierY - 0.035, 1.31);
        addStatic(lip);

        // Engraved platform nameplate plaque centered on the front wood edge
        const plaqueTex = createPlatformPlaqueTexture(
          tier.meta.platform,
          tier.games.length,
          tier.meta.accentHex,
          maxAnisotropy
        );
        dynamicTextures.push(plaqueTex);
        const plaqueMat = new THREE.MeshStandardMaterial({
          map: plaqueTex,
          roughness: 0.42,
          metalness: 0.2,
          envMapIntensity: 0.45,
        });
        dynamicMats.push(plaqueMat);
        const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
        plaque.position.set(0, tierY - TIER_PLANK_THICKNESS * 0.5, 1.345);
        addStatic(plaque);

        // Warm amber LED light bar under the shelf directly above this tier
        const ledBar = new THREE.Mesh(ledGeo, ledStripMat);
        ledBar.position.set(0, tierY + TIER_STEP - TIER_PLANK_THICKNESS - 0.016, 0.92);
        addStatic(ledBar);

        // Per-platform themed artwork backdrop mounted cleanly on this tier's back wall
        const backdropMat = new THREE.MeshStandardMaterial({
          color: 0x0e0f17,
          roughness: 0.84,
          metalness: 0.04,
          envMapIntensity: 0.14,
        });
        dynamicMats.push(backdropMat);
        const backdropPlane = new THREE.Mesh(backdropGeo, backdropMat);
        backdropPlane.position.set(0, tierY + backdropH * 0.5 + 0.01, -1.16);
        backdropPlane.receiveShadow = !isSoftwareGl;
        addStatic(backdropPlane);

        void loadShelfBackdropTextureAsync(
          tier.meta.core,
          backdropW / backdropH,
          maxAnisotropy,
          controller.signal
        ).then((tex) => {
          if (!tex) return;
          if (controller.signal.aborted) {
            tex.dispose();
            return;
          }
          dynamicTextures.push(tex);
          backdropMat.color.setHex(0xd8d6d0);
          backdropMat.map = tex;
          backdropMat.emissive.setHex(0xffffff);
          backdropMat.emissiveMap = tex;
          backdropMat.emissiveIntensity = 0.34;
          backdropMat.needsUpdate = true;
        });

        // Soft contact shadow directly beneath this tier's cartridges
        const contactGeo = new THREE.PlaneGeometry(Math.max(1.0, width + 0.36), 1.85);
        dynamicGeos.push(contactGeo);
        const contactMesh = new THREE.Mesh(contactGeo, contactShadowMat);
        contactMesh.rotation.x = -Math.PI / 2;
        contactMesh.position.set(0, tierY + 0.004, 0.04);
        addStatic(contactMesh);

        // Flanking brass bookends
        const bookendX = width * 0.5 + 0.22;
        const leftBookend = new THREE.Mesh(bookendGeo, brassMat);
        leftBookend.position.set(-bookendX, tierY + 0.52, 0.14);
        leftBookend.castShadow = !isSoftwareGl;
        leftBookend.receiveShadow = !isSoftwareGl;
        addStatic(leftBookend);

        const rightBookend = new THREE.Mesh(bookendGeo, brassMat);
        rightBookend.position.set(bookendX, tierY + 0.52, 0.14);
        rightBookend.castShadow = !isSoftwareGl;
        rightBookend.receiveShadow = !isSoftwareGl;
        addStatic(rightBookend);

        // Place each cartridge on this platform's shelf
        let cursorX = -width * 0.5;
        for (let i = 0; i < rigs.length; i += 1) {
          const rig = rigs[i];
          const game = tier.games[i];
          const centerX = cursorX + rig.spineWidth * 0.5;
          cursorX += rig.spineWidth + gap;

          const baseZ = 0.9 - rig.depth * 0.5;
          const baseY = tierY;

          rig.group.position.set(centerX, baseY, baseZ);
          rig.group.rotation.set(0, 0, 0);
          bookcaseGroup.add(rig.group);

          const inspectScale =
            game.core === 'gba'
              ? 1.55
              : game.core === 'gb'
                ? 1.38
                : game.core === 'snes'
                  ? 1.2
                  : 1.12;

          slots.push({
            rig,
            baseX: centerX,
            baseY,
            baseZ,
            inspectScale,
          });
          hitMeshes.push(rig.hitMesh);

          void loadCoverTexturesAsync(game, maxAnisotropy, controller.signal).then((loaded) => {
            if (!loaded) return;
            if (controller.signal.aborted) {
              loaded.frontTexture.dispose();
              loaded.spineTexture.dispose();
              return;
            }
            rig.setFrontCoverTexture(loaded.frontTexture);
            rig.setSpineTexture(loaded.spineTexture);
          });
        }
      }

      // Full-height dark obsidian back wall and walnut side panels framing the bookcase
      const totalTiers = Math.max(1, tiers.length);
      bookcaseTopY = TIER_STEP + 0.08;
      bookcaseBottomY = -(totalTiers - 1) * TIER_STEP - TIER_PLANK_THICKNESS - 0.12;
      const wallHeight = bookcaseTopY - bookcaseBottomY + 0.4;
      const wallCenterY = (bookcaseTopY + bookcaseBottomY) * 0.5;

      const backWallGeo = new THREE.BoxGeometry(shelfWidth + 0.36, wallHeight, 0.14);
      dynamicGeos.push(backWallGeo);
      const backWall = new THREE.Mesh(backWallGeo, backWallMat);
      backWall.position.set(0, wallCenterY, -1.24);
      backWall.receiveShadow = !isSoftwareGl;
      addStatic(backWall);

      const sideWallGeo = new THREE.BoxGeometry(0.18, wallHeight, 2.58);
      dynamicGeos.push(sideWallGeo);
      const leftWall = new THREE.Mesh(sideWallGeo, darkWoodMat);
      leftWall.position.set(-shelfWidth * 0.5 - 0.09, wallCenterY, 0.04);
      leftWall.receiveShadow = !isSoftwareGl;
      addStatic(leftWall);

      const rightWall = new THREE.Mesh(sideWallGeo, darkWoodMat);
      rightWall.position.set(shelfWidth * 0.5 + 0.09, wallCenterY, 0.04);
      rightWall.receiveShadow = !isSoftwareGl;
      addStatic(rightWall);

      // Frame camera snugly for 1 platform tier or show ~2 full shelves for multi-platform bookcase
      targetCameraZ = totalTiers === 1 ? 6.2 : 7.8;
      camera.position.set(0, 0, targetCameraZ);
      camera.lookAt(0, 0, 0);
      veilMesh.position.z = 1.75;

      targetScrollXRef.current = 0;
      scrollXRef.current = 0;
      recalcScrollBounds();
      // Start aligned cleanly at the top shelf
      targetScrollYRef.current = minScrollYRef.current;
      scrollYRef.current = minScrollYRef.current;
    };

    const nudgeScrollX = (delta: number) => {
      if (maxScrollXRef.current <= 0.05) return;
      targetScrollXRef.current = THREE.MathUtils.clamp(
        targetScrollXRef.current + delta,
        -maxScrollXRef.current,
        maxScrollXRef.current
      );
    };

    const nudgeScrollY = (delta: number) => {
      if (maxScrollYRef.current - minScrollYRef.current <= 0.05) return;
      targetScrollYRef.current = THREE.MathUtils.clamp(
        targetScrollYRef.current + delta,
        minScrollYRef.current,
        maxScrollYRef.current
      );
    };

    // Pointer interaction: hover raycast, drag-to-scroll (X & Y), click-to-inspect, click-anywhere-to-dismiss
    let isPointerDown = false;
    let didDrag = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartScrollX = 0;
    let dragStartScrollY = 0;

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      pointerActiveRef.current = true;
      raycastDirtyRef.current = true;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      updatePointerNdc(e.clientX, e.clientY);
      isPointerDown = true;
      didDrag = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragStartScrollX = targetScrollXRef.current;
      dragStartScrollY = targetScrollYRef.current;
      canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointerNdc(e.clientX, e.clientY);
      if (isPointerDown && !selectedIdRef.current) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (Math.hypot(dx, dy) > 6) {
          didDrag = true;
          canvas.style.cursor = 'grabbing';
        }
        if (didDrag) {
          const rect = canvas.getBoundingClientRect();
          if (maxScrollXRef.current > 0.05) {
            const dragUnitsX = (dx / Math.max(rect.width, 1)) * 9.5;
            targetScrollXRef.current = THREE.MathUtils.clamp(
              dragStartScrollX - dragUnitsX,
              -maxScrollXRef.current,
              maxScrollXRef.current
            );
          }
          if (maxScrollYRef.current - minScrollYRef.current > 0.05) {
            const dragUnitsY = (dy / Math.max(rect.height, 1)) * 6.5;
            targetScrollYRef.current = THREE.MathUtils.clamp(
              dragStartScrollY - dragUnitsY,
              minScrollYRef.current,
              maxScrollYRef.current
            );
          }
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isPointerDown) return;
      isPointerDown = false;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      updatePointerNdc(e.clientX, e.clientY);

      if (!didDrag) {
        if (selectedIdRef.current) {
          // Clicking anywhere on the 3D shelf immediately returns the open cartridge back to its slot
          setSelectedGameId(null);
        } else {
          _raycaster.layers.set(1);
          _raycaster.setFromCamera(_pointerNdc, camera);
          const hits = _raycaster.intersectObjects(hitMeshes, false);
          const hitGameId =
            hits.length > 0 && typeof hits[0].object.userData.gameId === 'string'
              ? (hits[0].object.userData.gameId as string)
              : null;
          if (hitGameId) {
            setSelectedGameId(hitGameId);
          }
        }
      }
      didDrag = false;
      raycastDirtyRef.current = true;
    };

    const onPointerLeave = () => {
      pointerActiveRef.current = false;
      if (hoveredIdRef.current !== null) {
        hoveredIdRef.current = null;
        syncHoverCardDom(null);
      }
      _pointerNdc.set(99, 99);
      if (!isPointerDown) {
        canvas.style.cursor = selectedIdRef.current ? 'pointer' : 'grab';
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (selectedIdRef.current) return;
      const canY = maxScrollYRef.current - minScrollYRef.current > 0.05;
      const canX = maxScrollXRef.current > 0.05;
      if (!canY && !canX) return;

      // Shift+wheel or dominant horizontal wheel scrolls horizontally when available
      if (canX && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) {
        const delta = Math.abs(e.deltaX) > 0.5 ? e.deltaX : e.deltaY;
        if (Math.abs(delta) < 0.5) return;
        e.preventDefault();
        nudgeScrollX(delta * 0.0085);
        return;
      }

      if (canY && Math.abs(e.deltaY) >= 0.5) {
        // Allow page scroll to continue naturally once user reaches top/bottom boundary of bookcase
        const scrollingDown = e.deltaY > 0;
        const atBottom = targetScrollYRef.current >= maxScrollYRef.current - 0.02;
        const atTop = targetScrollYRef.current <= minScrollYRef.current + 0.02;
        if ((scrollingDown && !atBottom) || (!scrollingDown && !atTop)) {
          e.preventDefault();
          nudgeScrollY(e.deltaY * 0.0075);
        }
        return;
      }

      if (canX && Math.abs(e.deltaY) >= 0.5) {
        e.preventDefault();
        nudgeScrollX(e.deltaY * 0.0085);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(
        'Контекст WebGL временно потерян. Попробуйте обновить страницу или откройте режим «Сетка».'
      );
    };

    const onContextRestored = () => {
      setWebglError(null);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

      const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 280);
        const h = Math.max(Math.floor(entry.contentRect.height), 360);
        viewportWidthRef.current = w;
        viewportHeightRef.current = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        recalcScrollBounds();
      }
    });
    resizeObserver.observe(container);

    // Animation loop (strictly zero setState inside RAF; pauses completely when `paused` is true)
    let disposed = false;
    let frameHandle: number | null = null;
    let timerHandle: number | null = null;
    let prevTime = performance.now();

    const cancelScheduledTick = () => {
      if (frameHandle !== null) {
        cancelAnimationFrame(frameHandle);
        frameHandle = null;
      }
      if (timerHandle !== null) {
        window.clearTimeout(timerHandle);
        timerHandle = null;
      }
    };

    const scheduleNextTick = () => {
      if (disposed || pausedRef.current) return;
      if (isSoftwareGl) {
        timerHandle = window.setTimeout(() => {
          timerHandle = null;
          frameHandle = requestAnimationFrame(animate);
        }, 42);
      } else {
        frameHandle = requestAnimationFrame(animate);
      }
    };

    const animate = (now: number) => {
      frameHandle = null;
      if (disposed || pausedRef.current) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const selectedId = selectedIdRef.current;

      // 1. Hover raycast (only when pointer moved and no cartridge is open)
      if (!selectedId && !isPointerDown && pointerActiveRef.current && raycastDirtyRef.current) {
        raycastDirtyRef.current = false;
        _raycaster.layers.set(1);
        _raycaster.setFromCamera(_pointerNdc, camera);
        const hits = _raycaster.intersectObjects(hitMeshes, false);
        const nextHover =
          hits.length > 0 && typeof hits[0].object.userData.gameId === 'string'
            ? (hits[0].object.userData.gameId as string)
            : null;
        if (nextHover !== hoveredIdRef.current) {
          hoveredIdRef.current = nextHover;
          syncHoverCardDom(nextHover);
        }
        canvas.style.cursor = nextHover ? 'pointer' : 'grab';
      } else if (selectedId) {
        if (hoveredIdRef.current !== null) {
          hoveredIdRef.current = null;
          syncHoverCardDom(null);
        }
        if (!isPointerDown) {
          // Clearly signals clicking anywhere on the shelf returns the open cartridge
          canvas.style.cursor = 'pointer';
        }
      }

      // 2. Smooth horizontal & vertical bookcase scrolling
      scrollXRef.current = THREE.MathUtils.damp(
        scrollXRef.current,
        targetScrollXRef.current,
        9.5,
        dt
      );
      scrollYRef.current = THREE.MathUtils.damp(
        scrollYRef.current,
        targetScrollYRef.current,
        9.0,
        dt
      );
      bookcaseGroup.position.x = -scrollXRef.current;
      bookcaseGroup.position.y = scrollYRef.current;

      // 3. Dim background bookcase smoothly when a cartridge is opened
      const targetDim = selectedId ? 1 : 0;
      dimFactorRef.current = THREE.MathUtils.damp(dimFactorRef.current, targetDim, 7.5, dt);
      const dim = dimFactorRef.current;

      veilMat.opacity = dim * 0.62;
      veilMesh.visible = dim > 0.01;
      keyLight.intensity = 2.35 - dim * 1.15;
      hemiLight.intensity = 0.26 - dim * 0.1;
      inspectLight.intensity = dim * 1.95;

      // Position the 3 pooled warm under-shelf PointLights on the visible tiers nearest camera center
      const viewCenterLocalY = -bookcaseGroup.position.y;
      const tierLightIntensity = (1 - dim * 0.68) * 7.5;
      if (tierYs.length <= shelfPointLights.length) {
        for (let i = 0; i < shelfPointLights.length; i += 1) {
          const pt = shelfPointLights[i];
          if (i < tierYs.length) {
            pt.position.set(scrollXRef.current, tierYs[i] + TIER_STEP - 0.34, 1.05);
            pt.intensity = tierLightIntensity;
          } else {
            pt.intensity = 0;
          }
        }
      } else {
        // Pick the closest tier index to current vertical scroll view and light it + immediate neighbors
        let nearestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < tierYs.length; i += 1) {
          const dist = Math.abs(tierYs[i] + 1.1 - viewCenterLocalY);
          if (dist < bestDist) {
            bestDist = dist;
            nearestIdx = i;
          }
        }
        const startIdx = Math.max(0, Math.min(tierYs.length - 3, nearestIdx - 1));
        for (let i = 0; i < 3; i += 1) {
          const pt = shelfPointLights[i];
          const ty = tierYs[startIdx + i];
          pt.position.set(scrollXRef.current, ty + TIER_STEP - 0.34, 1.05);
          pt.intensity = tierLightIntensity;
        }
      }

      // 4. Per-cartridge kinematic interpolation (hover pull-out + frustum-centered 90deg inspect)
      const vpW = Math.max(viewportWidthRef.current, 280);
      const vpH = Math.max(viewportHeightRef.current, 360);
      const isWide = vpW >= 768;

      // Keep inspected cartridge safely in front of veilMesh with generous camera distance
      const inspectDist = targetCameraZ <= 6.5 ? 3.8 : 4.35;
      const inspectWorldZ = targetCameraZ - inspectDist;
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const visH = 2 * Math.tan(fovRad * 0.5) * inspectDist;
      const visW = visH * camera.aspect;

      let inspectWorldX = 0;
      let inspectCenterWorldY = 0;
      let maxAllowedW = visW * 0.72;
      let maxAllowedH = visH * 0.7;

      if (isWide) {
        // Reserve space for the right-hand HUD card and center cartridge cleanly in the remaining open area
        const hudReservePx = vpW >= 1024 ? 380 : 348;
        const freeFracX = Math.max(0.42, (vpW - hudReservePx) / vpW);
        const freeAreaW = visW * freeFracX;
        inspectWorldX = -((visW - freeAreaW) * 0.5);
        inspectCenterWorldY = 0;
        maxAllowedW = freeAreaW * 0.74;
        maxAllowedH = visH * 0.72;
      } else {
        // Mobile: HUD sits at bottom; center cartridge horizontally and in upper open area
        const hudReservePx = Math.min(240, vpH * 0.42);
        const freeFracY = Math.max(0.48, (vpH - hudReservePx) / vpH);
        const freeAreaH = visH * freeFracY;
        inspectWorldX = 0;
        inspectCenterWorldY = (visH - freeAreaH) * 0.5;
        maxAllowedW = visW * 0.76;
        maxAllowedH = freeAreaH * 0.76;
      }

      const hoverId = hoveredIdRef.current;
      const pointerTiltX = pointerActiveRef.current
        ? THREE.MathUtils.clamp(_pointerNdc.x, -1, 1)
        : 0;
      const pointerTiltY = pointerActiveRef.current
        ? THREE.MathUtils.clamp(_pointerNdc.y, -1, 1)
        : 0;
      const idleBreath = Math.sin(now * 0.0018) * 0.025;

      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        const g = slot.rig.group;
        const isSelected = slot.rig.gameId === selectedId;
        const isHovered = !selectedId && slot.rig.gameId === hoverId;

        let targetX = slot.baseX;
        let targetY = slot.baseY;
        let targetZ = slot.baseZ;
        let targetRotX = 0;
        let targetRotY = 0;
        let targetRotZ = 0;
        let targetScale = 1;

        if (isSelected) {
          // When rotated -90deg around Y, local `depth` (Z) becomes screen-horizontal width
          const fitScaleW = maxAllowedW / Math.max(0.5, slot.rig.depth);
          const fitScaleH = maxAllowedH / Math.max(0.5, slot.rig.height);
          targetScale = Math.min(fitScaleW, fitScaleH, slot.inspectScale);
          targetX = inspectWorldX - bookcaseGroup.position.x;
          targetY =
            inspectCenterWorldY -
            slot.rig.height * targetScale * 0.5 +
            idleBreath -
            bookcaseGroup.position.y;
          targetZ = inspectWorldZ;
          targetRotY = -Math.PI / 2 + pointerTiltX * 0.22;
          targetRotX = -pointerTiltY * 0.12;
          targetRotZ = -pointerTiltX * 0.025;
          slot.rig.setDimmed(0);
        } else if (isHovered) {
          targetZ = slot.baseZ + 0.44;
          targetY = slot.baseY + 0.14;
          targetRotX = -0.05;
          targetScale = 1.03;
          slot.rig.setDimmed(0);
        } else {
          slot.rig.setDimmed(dim);
        }

        const speed = isSelected ? 7.8 : 9.2;
        g.position.x = THREE.MathUtils.damp(g.position.x, targetX, speed, dt);
        g.position.y = THREE.MathUtils.damp(g.position.y, targetY, speed, dt);
        g.position.z = THREE.MathUtils.damp(g.position.z, targetZ, speed, dt);

        g.rotation.x = THREE.MathUtils.damp(g.rotation.x, targetRotX, speed, dt);
        g.rotation.y = THREE.MathUtils.damp(g.rotation.y, targetRotY, speed, dt);
        g.rotation.z = THREE.MathUtils.damp(g.rotation.z, targetRotZ, speed, dt);

        const nextScale = THREE.MathUtils.damp(g.scale.x, targetScale, speed, dt);
        g.scale.setScalar(nextScale);
      }

      renderer.render(scene, camera);
      scheduleNextTick();
    };

    const resumeLoopIfNeeded = () => {
      if (disposed || pausedRef.current) return;
      if (frameHandle === null && timerHandle === null) {
        prevTime = performance.now();
        frameHandle = requestAnimationFrame(animate);
      }
    };

    sceneApiRef.current = {
      rebuildBookcase,
      nudgeScrollX,
      nudgeScrollY,
      pauseLoop: cancelScheduledTick,
      resumeLoopIfNeeded,
    };

    rebuildBookcase(games);

    if (!pausedRef.current) {
      frameHandle = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      cancelScheduledTick();
      sceneApiRef.current = null;
      resizeObserver.disconnect();

      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      disposeDynamicBookcase();

      for (const g of staticGeos) g.dispose();
      for (const m of staticMats) m.dispose();
      for (const t of staticTextures) t.dispose();
      envTarget.dispose();
      scene.environment = null;
      renderer.dispose();

      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
    // Mount WebGL renderer once; game list updates sync via `sceneApiRef`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync filtered games onto stacked platform shelves without recreating WebGL context
  const initialGamesSyncedRef = useRef(false);
  useEffect(() => {
    if (!initialGamesSyncedRef.current) {
      initialGamesSyncedRef.current = true;
      return;
    }
    sceneApiRef.current?.rebuildBookcase(games);
  }, [games]);

  if (webglError) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#141419] p-8 text-center space-y-2">
        <p className="font-display text-lg text-[#F5F3EE]">3D-полка недоступна</p>
        <p className="text-sm text-[#9A968E]">{webglError}</p>
      </div>
    );
  }

  const selectedMeta = selectedGame ? PLATFORM_META_BY_NAME[selectedGame.platform] : null;

  return (
    <section
      aria-label="Интерактивная 3D-полка картриджей"
      className="relative rounded-2xl border border-white/[0.09] bg-[#09090E] overflow-hidden select-none"
    >
      {/* Dedicated Three.js mount container (+20% taller for multi-shelf bookcase view) */}
      <div
        ref={mountRef}
        className="w-full h-[552px] sm:h-[624px] lg:h-[672px]"
      />

      {/* Horizontal scroll arrows when a platform shelf overflows sideways */}
      {!selectedGame && canScrollX && (
        <>
          <button
            type="button"
            onClick={() => handleScrollX(-1)}
            aria-label="Прокрутить полку влево"
            className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl border border-white/15 bg-[#121218]/92 text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleScrollX(1)}
            aria-label="Прокрутить полку вправо"
            className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl border border-white/15 bg-[#121218]/92 text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Vertical shelf navigation buttons when multiple platform shelves stack */}
      {!selectedGame && canScrollY && (
        <div className="absolute right-3 top-3 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => handleScrollY(-1)}
            aria-label="Полка выше"
            className="w-9 h-9 rounded-xl border border-white/15 bg-[#121218]/92 text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleScrollY(1)}
            aria-label="Полка ниже"
            className="w-9 h-9 rounded-xl border border-white/15 bg-[#121218]/92 text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hover preview HUD card in the exact right-hand slot (imperative DOM update, zero setState in RAF) */}
      <div
        aria-live="polite"
        className="pointer-events-none absolute inset-x-3 bottom-3 md:inset-x-auto md:right-5 md:top-1/2 md:bottom-auto md:-translate-y-1/2 md:w-[320px] lg:w-[350px]"
      >
        <div
          ref={hoverCardRef}
          style={{ opacity: 0, transform: 'translateY(6px)' }}
          className="rounded-2xl border border-white/15 bg-[#121218]/94 p-5 shadow-2xl space-y-2.5 transition-[opacity,transform] duration-150 ease-out"
        >
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#9A968E]">
            <span ref={hoverPlatformRef} className="font-semibold" />
            <span ref={hoverMetaRef} className="font-mono tabular-nums" />
          </div>
          <h3
            ref={hoverTitleRef}
            className="font-display text-2xl font-semibold text-[#F5F3EE] leading-tight"
          />
          <p
            ref={hoverDescRef}
            className="text-xs sm:text-sm text-[#A7A39A] leading-relaxed line-clamp-3"
          />
          <div className="pt-2 border-t border-white/[0.08] text-[11px] font-mono text-[#D4A853]">
            Нажмите на картридж, чтобы достать
          </div>
        </div>
      </div>

      {/* Selected cartridge inspection HUD (solid dark surface — no backdrop-blur over WebGL) */}
      {selectedGame && selectedMeta && (
        <aside
          aria-label={`Выбранная игра: ${selectedGame.title}`}
          className="absolute inset-x-3 bottom-3 md:inset-x-auto md:right-5 md:top-1/2 md:bottom-auto md:-translate-y-1/2 md:w-[320px] lg:w-[350px] rounded-2xl border border-[#D4A853]/40 bg-[#121218]/96 p-5 shadow-2xl space-y-4"
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E]">
              <span className="font-semibold" style={{ color: selectedMeta.accentHex }}>
                {selectedGame.platform}
              </span>
              {typeof selectedGame.year === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{selectedGame.year}</span>
                </>
              )}
              {typeof selectedGame.sizeMB === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{selectedGame.sizeMB} МБ</span>
                </>
              )}
            </div>

            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE] leading-tight">
              {selectedGame.title}
            </h2>

            {selectedGame.description && (
              <p className="text-xs sm:text-sm text-[#A7A39A] leading-relaxed">
                {selectedGame.description}
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-white/[0.08] flex flex-col sm:flex-row md:flex-col gap-2.5">
            <button
              type="button"
              onClick={() => onLaunchGame(selectedGame)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span>Играть</span>
            </button>

            <button
              type="button"
              onClick={handleReturnToShelf}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-white/15 bg-[#191922] text-[#F5F3EE] text-sm font-medium hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Убрать на полку</span>
            </button>
          </div>
        </aside>
      )}

      {/* Compact bottom status & interaction hint bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-white/[0.07] bg-[#0F0F16] text-xs text-[#9A968E]">
        <span>
          Полок:{' '}
          <strong className="font-mono tabular-nums text-[#D4A853]">{tierCount}</strong>
          {' · '}
          Игр:{' '}
          <strong className="font-mono tabular-nums text-[#F5F3EE]">{games.length}</strong>
        </span>
        <span className="text-[#7E7A72]">
          {selectedGame
            ? 'Нажмите в любом месте на полке, чтобы убрать картридж обратно'
            : `Наведите на картридж · Кликните, чтобы достать${
                canScrollY || canScrollX ? ' · Листайте полки колёсиком или мышью' : ''
              }`}
        </span>
      </div>
    </section>
  );
}
