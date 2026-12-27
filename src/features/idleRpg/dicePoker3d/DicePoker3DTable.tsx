import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DicePokerDieValue } from '../../../types';
import {
  playDiceCupShakeSfx,
  playDiceImpactSfx,
  playDicePickupSfx,
} from '../../../idleRpg/soundEffects';
import {
  ARENA_HALF_D,
  ARENA_HALF_W,
  CUP_HEIGHT,
  createDiceCupRig,
  createDiceTableGroup,
  createDieBundle,
  createDisposablePool,
  createSharedDieAssets,
  DIE_HALF,
  DIE_SIZE,
  TABLE_FELT_Y,
  writeDieTargetQuaternion,
  type DiceCupRig,
  type DieMeshBundle,
} from './assets';

export interface ManualThrowHint {
  dirX: number;
  dirZ: number;
  power: number;
  originX?: number;
  originZ?: number;
  shaken?: boolean;
}

export interface RollTriggerPayload {
  playerDice: readonly DicePokerDieValue[];
  snezhokDice: readonly DicePokerDieValue[];
  playerRollIndices: readonly number[];
  snezhokRollIndices: readonly number[];
  playerThrowHint?: ManualThrowHint;
  fromManualCup?: boolean;
}

export interface DicePoker3DTableHandle {
  triggerRoll: (payload: RollTriggerPayload) => void;
  syncBoardInstant: (
    playerDice: readonly DicePokerDieValue[],
    snezhokDice: readonly DicePokerDieValue[]
  ) => void;
  cancelPendingPour: () => void;
}

export interface DicePoker3DTableProps {
  phase: 'idle' | 'player_reroll' | 'resolved';
  canThrowPlayerCup: boolean;
  isBusy: boolean;
  selectedRerollIndices: readonly number[];
  playerScoringIndices: readonly number[];
  snezhokScoringIndices: readonly number[];
  onToggleDie: (index: number) => void;
  onManualCupThrow: (hint: ManualThrowHint) => void;
  onPlayerCupGrabChange: (grabbed: boolean) => void;
  onPlayerCupShakeCharge?: (charge: number) => void;
  onSnezhokCupPhaseChange: (cupPhase: 'idle' | 'shaking' | 'throwing') => void;
  onRollSettled: () => void;
}

type DieSimState = 'rest' | 'in_cup' | 'flying' | 'settling';

interface DieBody {
  owner: 'player' | 'snezhok';
  index: number;
  bundle: DieMeshBundle;
  state: DieSimState;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  omega: THREE.Vector3;
  targetValue: DicePokerDieValue;
  targetQuat: THREE.Quaternion;
  settleYaw: number;
  bounces: number;
  flightElapsed: number;
  liftOffset: number;
  visible: boolean;
  lastHighlightMode: 0 | 1 | 2;
}

type CupMode = 'rest' | 'following' | 'grabbed' | 'auto_shake' | 'pouring' | 'returning';

interface CupAnimState {
  owner: 'player' | 'snezhok';
  rig: DiceCupRig;
  mode: CupMode;
  restPos: THREE.Vector3;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  targetRot: THREE.Euler;
  modeElapsed: number;
  shakeDuration: number;
  pourDuration: number;
  pourOriginX: number;
  pourOriginZ: number;
  pourDirX: number;
  pourDirZ: number;
  pourPower: number;
  diceReleased: boolean;
  pendingIndices: number[];
  pendingValues: DicePokerDieValue[];
  lastShakeSfxAt: number;
}

// Module-scoped scratch math objects (zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _quatDelta = new THREE.Quaternion();
const _axisTmp = new THREE.Vector3();
const _eulerTmp = new THREE.Euler();
const _pointerNdc = new THREE.Vector2();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.85);
const _planeHit = new THREE.Vector3();
const _colGold = new THREE.Color('#fbbf24');
const _colGreen = new THREE.Color('#4ade80');
const _colSnezhokGold = new THREE.Color('#f59e0b');
const _colBlack = new THREE.Color('#000000');

const GRAVITY = -30.5;
const FLOOR_Y = TABLE_FELT_Y + DIE_HALF;
const MIN_X = -ARENA_HALF_W + DIE_HALF + 0.14;
const MAX_X = ARENA_HALF_W - DIE_HALF - 0.14;
const MIN_Z = -ARENA_HALF_D + DIE_HALF + 0.14;
const MAX_Z = ARENA_HALF_D - DIE_HALF - 0.14;

const PLAYER_REST_SLOTS: readonly [number, number][] = [
  [-2.8, 1.32],
  [-1.4, 1.54],
  [0.0, 1.28],
  [1.4, 1.52],
  [2.8, 1.34],
];

const SNEZHOK_REST_SLOTS: readonly [number, number][] = [
  [-2.8, -1.44],
  [-1.4, -1.64],
  [0.0, -1.38],
  [1.4, -1.62],
  [2.8, -1.42],
];

const PLAYER_CUP_REST = new THREE.Vector3(5.62, TABLE_FELT_Y + 0.01, 1.55);
const SNEZHOK_CUP_REST = new THREE.Vector3(-5.56, TABLE_FELT_Y + 0.01, -1.65);
const TABLE_VIEW_ANGLE_RAD = THREE.MathUtils.degToRad(35);
const CAMERA_TABLE_DISTANCE = 11.4;
const CAMERA_LOOK_AT = new THREE.Vector3(0, 0.85, 0.55);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const DicePoker3DTable = forwardRef<DicePoker3DTableHandle, DicePoker3DTableProps>(
  function DicePoker3DTable(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglLost, setWebglLost] = useState(false);
    const webglLostRef = useRef(false);
    const fallbackSettleTimerRef = useRef<number | null>(null);

    const clearFallbackSettleTimer = () => {
      if (fallbackSettleTimerRef.current !== null) {
        window.clearTimeout(fallbackSettleTimerRef.current);
        fallbackSettleTimerRef.current = null;
      }
    };

    // Keep latest props accessible inside Three.js animation & event closures without remounting
    const propsRef = useRef(props);
    useEffect(() => {
      propsRef.current = props;
    }, [props]);

    // Exposed imperative triggers populated when WebGL scene initializes
    const controllerRef = useRef<{
      triggerRoll: (payload: RollTriggerPayload) => void;
      syncBoardInstant: (
        playerDice: readonly DicePokerDieValue[],
        snezhokDice: readonly DicePokerDieValue[]
      ) => void;
      cancelPendingPour: () => void;
    } | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        triggerRoll: (payload) => {
          clearFallbackSettleTimer();
          if (controllerRef.current && !webglLostRef.current) {
            controllerRef.current.triggerRoll(payload);
            return;
          }
          // Fallback settle when WebGL failed to initialize or context is lost
          fallbackSettleTimerRef.current = window.setTimeout(() => {
            fallbackSettleTimerRef.current = null;
            propsRef.current.onRollSettled();
          }, 400);
        },
        syncBoardInstant: (pDice, sDice) => {
          controllerRef.current?.syncBoardInstant(pDice, sDice);
        },
        cancelPendingPour: () => {
          clearFallbackSettleTimer();
          controllerRef.current?.cancelPendingPour();
        },
      }),
      []
    );

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      const pool = createDisposablePool();

      const scene = new THREE.Scene();

      const initWidth = Math.max(320, container.clientWidth || 960);
      const initHeight = Math.max(320, container.clientHeight || 560);

      // Perspective camera seated across from Snezhok at the classic 35° tabletop angle,
      // framed tightly around the expanded velvet arena & leather cups flush down to the compact footer!
      const camera = new THREE.PerspectiveCamera(39, initWidth / initHeight, 0.2, 75);
      const applyCameraFraming = (aspect: number) => {
        const aspectScale = aspect < 1.72 ? 1.72 / Math.max(1.08, aspect) : 1;
        const dist = CAMERA_TABLE_DISTANCE * aspectScale;
        camera.aspect = aspect;
        camera.position.set(
          0,
          dist * Math.sin(TABLE_VIEW_ANGLE_RAD),
          dist * Math.cos(TABLE_VIEW_ANGLE_RAD)
        );
        camera.lookAt(CAMERA_LOOK_AT);
        camera.updateProjectionMatrix();
      };
      applyCameraFraming(initWidth / initHeight);

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          alpha: true,
          powerPreference: 'high-performance',
        });
      } catch {
        webglLostRef.current = true;
        setWebglLost(true);
        pool.dispose();
        return () => {
          clearFallbackSettleTimer();
        };
      }
      webglLostRef.current = false;

      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.94;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(initWidth, initHeight, false);
      // Soft grounded contact shadow discs on every die & cup avoid per-frame shadow-map stalls
      renderer.shadowMap.enabled = false;

      const canvas = renderer.domElement;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      canvas.style.touchAction = 'none';
      container.innerHTML = '';
      container.appendChild(canvas);

      // Subtle procedural studio environment map (kept low so velvet, oak & brass keep deep tavern contrast)
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      roomEnv.dispose();
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.28;
      pmremGenerator.dispose();

      // Dramatic warm candlelit tavern lighting rig
      const hemiLight = new THREE.HemisphereLight(0x8fa8d4, 0x24130a, 0.22);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xffd996, 2.6);
      keyLight.position.set(2.4, 11.2, 5.2);
      scene.add(keyLight);

      const hearthRimLight = new THREE.PointLight(0xff8c2e, 3.4, 22, 1.45);
      hearthRimLight.position.set(-6.4, 4.4, -3.2);
      scene.add(hearthRimLight);

      const coolFillLight = new THREE.DirectionalLight(0x7fa0d6, 0.35);
      coolFillLight.position.set(5.4, 5.2, -4.6);
      scene.add(coolFillLight);

      const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

      // Build 3D carved table
      const tableGroup = createDiceTableGroup(pool, maxAniso);
      scene.add(tableGroup);

      // Build both 3D leather dice cups + their soft contact shadow discs
      const playerCupRig = createDiceCupRig(pool, maxAniso, 'player');
      const snezhokCupRig = createDiceCupRig(pool, maxAniso, 'snezhok');
      scene.add(
        playerCupRig.group,
        playerCupRig.shadowDisc,
        snezhokCupRig.group,
        snezhokCupRig.shadowDisc
      );

      const createCupState = (
        owner: 'player' | 'snezhok',
        rig: DiceCupRig,
        restPos: THREE.Vector3
      ): CupAnimState => {
        rig.group.position.copy(restPos);
        if (owner === 'snezhok') {
          rig.group.rotation.y = Math.PI * 0.12;
        } else {
          rig.group.rotation.y = -Math.PI * 0.14;
        }
        return {
          owner,
          rig,
          mode: 'rest',
          restPos: restPos.clone(),
          pos: restPos.clone(),
          targetPos: restPos.clone(),
          vel: new THREE.Vector3(),
          rot: rig.group.rotation.clone(),
          targetRot: rig.group.rotation.clone(),
          modeElapsed: 0,
          shakeDuration: 0.3,
          pourDuration: 0.42,
          pourOriginX: restPos.x,
          pourOriginZ: restPos.z,
          pourDirX: owner === 'player' ? -0.55 : 0.55,
          pourDirZ: owner === 'player' ? -0.65 : 0.65,
          pourPower: 1,
          diceReleased: true,
          pendingIndices: [],
          pendingValues: [],
          lastShakeSfxAt: 0,
        };
      };

      const playerCup = createCupState('player', playerCupRig, PLAYER_CUP_REST);
      const snezhokCup = createCupState('snezhok', snezhokCupRig, SNEZHOK_CUP_REST);

      // Build all 10 3D rounded dice
      const sharedDieAssets = createSharedDieAssets(pool, maxAniso);
      const allDice: DieBody[] = [];
      const playerDiceBodies: DieBody[] = [];
      const snezhokDiceBodies: DieBody[] = [];

      const makeDiceSet = (
        owner: 'player' | 'snezhok',
        slots: readonly [number, number][],
        defaults: readonly DicePokerDieValue[]
      ) => {
        const list: DieBody[] = [];
        for (let i = 0; i < 5; i += 1) {
          const bundle = createDieBundle(pool, sharedDieAssets, owner, i);
          scene.add(bundle.mesh, bundle.shadowDisc, bundle.statusRing);

          const [sx, sz] = slots[i];
          const val = defaults[i];
          const yaw = (i - 2) * 0.14 + (owner === 'player' ? 0.08 : -0.1);
          const q = writeDieTargetQuaternion(val, yaw, new THREE.Quaternion());

          const startVisible = propsRef.current.phase !== 'idle';
          const body: DieBody = {
            owner,
            index: i,
            bundle,
            state: 'rest',
            pos: new THREE.Vector3(sx, FLOOR_Y, sz),
            vel: new THREE.Vector3(),
            quat: q.clone(),
            omega: new THREE.Vector3(),
            targetValue: val,
            targetQuat: q.clone(),
            settleYaw: yaw,
            bounces: 2,
            flightElapsed: 2,
            liftOffset: 0,
            visible: startVisible,
            lastHighlightMode: 0,
          };
          bundle.mesh.position.copy(body.pos);
          bundle.mesh.quaternion.copy(body.quat);
          bundle.mesh.visible = startVisible;
          bundle.shadowDisc.position.set(sx, TABLE_FELT_Y + 0.008, sz);
          bundle.shadowDisc.visible = startVisible;
          bundle.statusRing.position.set(sx, TABLE_FELT_Y + 0.014, sz);
          list.push(body);
          allDice.push(body);
        }
        return list;
      };

      playerDiceBodies.push(...makeDiceSet('player', PLAYER_REST_SLOTS, [6, 5, 4, 3, 2]));
      snezhokDiceBodies.push(...makeDiceSet('snezhok', SNEZHOK_REST_SLOTS, [5, 5, 3, 2, 1]));

      // Interactive raycasting & zero-reflow cached pointer tracking
      const raycaster = new THREE.Raycaster();
      const playerDieHitMeshes = playerDiceBodies.map((b) => b.bundle.hitMesh);
      const interactiveMeshes: THREE.Object3D[] = [playerCupRig.hitMesh, ...playerDieHitMeshes];

      let hoveredDieIdx: number | null = null;
      let hoveredCup = false;
      let activePointerId: number | null = null;
      let prevDragWorld = new THREE.Vector3();
      let lastHeldArenaPos = new THREE.Vector3(0.4, 1.72, 0.7);
      let lastHeldAt = 0;
      let pointerInsideCanvas = false;
      let cursorFollowHoldUntil = 0;
      let smoothVelX = 0;
      let smoothVelZ = 0;
      let shakeCharge = 0;
      let shakeAccumDist = 0;
      let lastImpactSfxAt = 0;
      let rollSequenceActive = false;
      let snezhokCupDelayRemaining = 0;
      let pendingSnezhokRoll: { indices: number[]; values: DicePokerDieValue[] } | null = null;
      let cupGrabNotified = false;
      let lastSnezhokCupPhase: 'idle' | 'shaking' | 'throwing' = 'idle';
      let lastCursor = '';

      // Cached canvas rect so pointermove NEVER forces synchronous browser layout!
      let cachedRect = canvas.getBoundingClientRect();
      const refreshCanvasRect = () => {
        cachedRect = canvas.getBoundingClientRect();
      };

      const setCanvasCursor = (next: string) => {
        if (lastCursor !== next) {
          lastCursor = next;
          canvas.style.cursor = next;
        }
      };

      const notifyCupGrabbed = (grabbed: boolean) => {
        if (cupGrabNotified !== grabbed) {
          cupGrabNotified = grabbed;
          propsRef.current.onPlayerCupGrabChange(grabbed);
        }
      };

      const notifySnezhokCupPhase = (nextPhase: 'idle' | 'shaking' | 'throwing') => {
        if (lastSnezhokCupPhase !== nextPhase) {
          lastSnezhokCupPhase = nextPhase;
          propsRef.current.onSnezhokCupPhaseChange(nextPhase);
        }
      };

      const notifyShakeCharge = (charge: number) => {
        propsRef.current.onPlayerCupShakeCharge?.(charge);
      };

      const setDieVisibility = (d: DieBody, visible: boolean) => {
        if (d.visible === visible && d.bundle.mesh.visible === visible) return;
        d.visible = visible;
        d.bundle.mesh.visible = visible;
        d.bundle.shadowDisc.visible = visible;
        if (!visible) {
          d.bundle.statusRingMat.opacity = 0;
        }
      };

      // Scoop dice off the velvet felt when the player starts controlling the cup:
      // - At the start of a new round (idle / resolved): clear ALL 10 dice from the table!
      // - During reroll: tuck ONLY the selected reroll dice into the cup while keeping the rest on the felt.
      const scoopDiceIntoCupForHold = () => {
        const p = propsRef.current;
        if (p.phase !== 'player_reroll') {
          for (const d of allDice) {
            if (d.state === 'rest') {
              setDieVisibility(d, false);
            }
          }
        } else {
          for (const d of playerDiceBodies) {
            if (d.state === 'rest') {
              setDieVisibility(d, !p.selectedRerollIndices.includes(d.index));
            }
          }
          for (const d of snezhokDiceBodies) {
            if (d.state === 'rest') {
              setDieVisibility(d, true);
            }
          }
        }
      };

      const restoreRerollDiceIfCancelled = () => {
        if (propsRef.current.phase !== 'player_reroll' || rollSequenceActive) return;
        for (const d of playerDiceBodies) {
          if (d.state === 'rest') {
            setDieVisibility(d, true);
          }
        }
      };

      const updateNdcFromCachedRect = (clientX: number, clientY: number) => {
        const w = Math.max(1, cachedRect.width);
        const h = Math.max(1, cachedRect.height);
        _pointerNdc.x = ((clientX - cachedRect.left) / w) * 2 - 1;
        _pointerNdc.y = -((clientY - cachedRect.top) / h) * 2 + 1;
      };

      const projectNdcToTablePlane = (out: THREE.Vector3) => {
        raycaster.setFromCamera(_pointerNdc, camera);
        const hit = raycaster.ray.intersectPlane(_dragPlane, out);
        if (!hit) {
          out.set(0.3, 1.72, 0.75);
        }
        out.x = THREE.MathUtils.clamp(out.x, -ARENA_HALF_W + 0.5, ARENA_HALF_W - 0.5);
        out.z = THREE.MathUtils.clamp(out.z, -ARENA_HALF_D + 0.6, ARENA_HALF_D - 0.25);
        out.y = 1.72;
        return out;
      };

      const launchDiceFromCup = (cup: CupAnimState) => {
        const bodies = cup.owner === 'player' ? playerDiceBodies : snezhokDiceBodies;
        const count = cup.pendingIndices.length;
        if (count === 0) return;

        // Compute cup mouth world position right where the cup is held
        _vecA.set(0, CUP_HEIGHT * 0.88, 0).applyEuler(cup.rot).add(cup.pos);
        const isPlayer = cup.owner === 'player';

        cup.pendingIndices.forEach((dieIdx, slotOrder) => {
          const body = bodies[dieIdx];
          if (!body) return;
          const targetVal = cup.pendingValues[dieIdx] ?? body.targetValue;
          body.targetValue = targetVal;
          body.visible = true;
          body.bundle.mesh.visible = true;
          body.bundle.shadowDisc.visible = true;
          body.state = 'flying';
          body.bounces = 0;
          body.flightElapsed = 0;

          if (isPlayer) {
            // Spill dice directly onto the felt right around where the player held & shook the cup!
            const fanAngle = (slotOrder / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.45;
            const ringR = count === 1 ? 0.08 : 0.28 + (slotOrder % 2) * 0.14;
            const spawnX = THREE.MathUtils.clamp(
              cup.pourOriginX + Math.cos(fanAngle) * ringR,
              MIN_X + 0.1,
              MAX_X - 0.1
            );
            const spawnZ = THREE.MathUtils.clamp(
              cup.pourOriginZ + Math.sin(fanAngle) * ringR * 0.8,
              MIN_Z + 0.1,
              MAX_Z - 0.1
            );

            body.pos.set(spawnX, Math.max(1.15, _vecA.y + (slotOrder % 2) * 0.14), spawnZ);

            const spillPower = THREE.MathUtils.clamp(cup.pourPower, 0.78, 1.22);
            const radialSpill = (1.1 + Math.random() * 1.05) * spillPower;
            const driftSpeed = (0.95 + Math.random() * 0.8) * spillPower;
            body.vel.set(
              Math.cos(fanAngle) * radialSpill + cup.pourDirX * driftSpeed,
              0.85 + Math.random() * 1.15,
              Math.sin(fanAngle) * radialSpill + cup.pourDirZ * driftSpeed
            );
          } else {
            // Snezhok throws energetically across her far side of the felt
            const spreadAngle = (slotOrder - (count - 1) * 0.5) * 0.24;
            const baseDirX = cup.pourDirX;
            const baseDirZ = cup.pourDirZ;
            const cosA = Math.cos(spreadAngle);
            const sinA = Math.sin(spreadAngle);
            const dirX = baseDirX * cosA - baseDirZ * sinA;
            const dirZ = baseDirX * sinA + baseDirZ * cosA;
            const speed = (4.5 + Math.random() * 1.9) * THREE.MathUtils.clamp(cup.pourPower, 0.78, 1.3);

            body.pos.set(
              _vecA.x + (slotOrder - (count - 1) * 0.5) * 0.28,
              Math.max(1.3, _vecA.y + (slotOrder % 2) * 0.16),
              _vecA.z + 0.18
            );
            body.vel.set(
              dirX * speed + (Math.random() - 0.5) * 1.1,
              1.9 + Math.random() * 1.4,
              dirZ * speed + (Math.random() - 0.5) * 0.85
            );
          }

          // Random initial tumbling orientation & lively angular velocity
          _eulerTmp.set(
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2
          );
          body.quat.setFromEuler(_eulerTmp);
          body.omega.set(
            (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 9),
            (Math.random() - 0.5) * 8,
            (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 9)
          );

          body.settleYaw = (Math.random() - 0.5) * 1.15;
          writeDieTargetQuaternion(targetVal, body.settleYaw, body.targetQuat);
        });

        // Clear queued indices immediately after release so stale Roll 1 indices can never be re-launched
        cup.pendingIndices = [];
        cup.pendingValues = [];

        playDiceImpactSfx(0.42, 'wood');
      };

      const startCupPour = (
        cup: CupAnimState,
        indices: readonly number[],
        values: readonly DicePokerDieValue[],
        hint?: ManualThrowHint,
        skipShake = false
      ) => {
        cup.pendingIndices = [...indices];
        cup.pendingValues = [...values];
        cup.diceReleased = false;
        cup.modeElapsed = 0;

        const isPlayer = cup.owner === 'player';
        if (isPlayer) {
          const hasRecentCursorHold =
            lastHeldAt > 0 && performance.now() - lastHeldAt < 8500;
          const originX =
            hint?.originX !== undefined
              ? hint.originX
              : hasRecentCursorHold
                ? lastHeldArenaPos.x
                : 0.45;
          const originZ =
            hint?.originZ !== undefined
              ? hint.originZ
              : hasRecentCursorHold
                ? lastHeldArenaPos.z
                : 0.82;
          cup.pourOriginX = THREE.MathUtils.clamp(originX, MIN_X + 0.35, MAX_X - 0.35);
          cup.pourOriginZ = THREE.MathUtils.clamp(originZ, MIN_Z + 0.35, MAX_Z - 0.25);

          if (hint) {
            cup.pourDirX = hint.dirX;
            cup.pourDirZ = hint.dirZ;
            cup.pourPower = hint.power;
          } else {
            cup.pourDirX = -cup.pourOriginX * 0.12 + (Math.random() - 0.5) * 0.22;
            cup.pourDirZ = -0.18 + (Math.random() - 0.5) * 0.22;
            cup.pourPower = 0.96;
          }
        } else {
          cup.pourOriginX = -3.15;
          cup.pourOriginZ = -1.78;
          cup.pourDirX = 0.66 + (Math.random() - 0.5) * 0.18;
          cup.pourDirZ = 0.36 + (Math.random() - 0.5) * 0.16;
          cup.pourPower = 1.06;
        }

        // Tuck ONLY the rolling dice inside the cup until pour release;
        // guarantee any unselected (kept) dice remain visible right where they sit on the felt.
        const bodies = isPlayer ? playerDiceBodies : snezhokDiceBodies;
        const rollingSet = new Set(indices);
        for (const b of bodies) {
          if (rollingSet.has(b.index)) {
            b.state = 'in_cup';
            setDieVisibility(b, false);
          } else if (b.state === 'rest' || b.state === 'in_cup') {
            b.state = 'rest';
            setDieVisibility(b, true);
          }
        }

        const alreadyShaken = skipShake && (hint?.shaken ?? true);
        if (alreadyShaken) {
          cup.mode = 'pouring';
          cup.pourDuration = 0.38;
          if (!isPlayer) notifySnezhokCupPhase('throwing');
        } else {
          cup.mode = 'auto_shake';
          cup.shakeDuration = isPlayer ? (skipShake ? 0.22 : 0.28) : 0.38;
          cup.pourDuration = 0.42;
          cup.targetPos.set(
            isPlayer ? cup.pourOriginX : -3.2,
            isPlayer ? 1.82 : 2.05,
            isPlayer ? cup.pourOriginZ : -1.8
          );
          playDiceCupShakeSfx(0.82);
          if (!isPlayer) notifySnezhokCupPhase('shaking');
        }
      };

      const syncBoardInstant = (
        pDice: readonly DicePokerDieValue[],
        sDice: readonly DicePokerDieValue[]
      ) => {
        rollSequenceActive = false;
        snezhokCupDelayRemaining = 0;
        pendingSnezhokRoll = null;

        const syncSet = (
          bodies: DieBody[],
          vals: readonly DicePokerDieValue[],
          slots: readonly [number, number][]
        ) => {
          for (let i = 0; i < 5; i += 1) {
            const b = bodies[i];
            const v = vals[i] ?? b.targetValue;
            const [sx, sz] = slots[i];
            b.targetValue = v;
            b.state = 'rest';
            b.visible = true;
            b.bundle.mesh.visible = true;
            b.bundle.shadowDisc.visible = true;
            b.pos.set(sx, FLOOR_Y, sz);
            b.vel.set(0, 0, 0);
            b.omega.set(0, 0, 0);
            b.settleYaw = (i - 2) * 0.14 + (b.owner === 'player' ? 0.08 : -0.1);
            writeDieTargetQuaternion(v, b.settleYaw, b.targetQuat);
            b.quat.copy(b.targetQuat);
            b.bounces = 2;
            b.flightElapsed = 2;
          }
        };

        syncSet(playerDiceBodies, pDice, PLAYER_REST_SLOTS);
        syncSet(snezhokDiceBodies, sDice, SNEZHOK_REST_SLOTS);
      };

      let reducedMotionTimerId: number | null = null;
      const triggerRoll = (payload: RollTriggerPayload) => {
        if (prefersReducedMotion) {
          const isFullInitialRoll =
            payload.playerRollIndices.length === 5 && payload.snezhokRollIndices.length === 5;
          if (isFullInitialRoll) {
            syncBoardInstant(payload.playerDice, payload.snezhokDice);
          } else {
            const updatePartial = (
              bodies: DieBody[],
              indices: readonly number[],
              vals: readonly DicePokerDieValue[]
            ) => {
              const rolledSet = new Set(indices);
              for (const b of bodies) {
                const v = vals[b.index] ?? b.targetValue;
                b.targetValue = v;
                b.state = 'rest';
                setDieVisibility(b, true);
                if (rolledSet.has(b.index)) {
                  writeDieTargetQuaternion(v, b.settleYaw, b.targetQuat);
                  b.quat.copy(b.targetQuat);
                }
              }
            };
            updatePartial(playerDiceBodies, payload.playerRollIndices, payload.playerDice);
            updatePartial(snezhokDiceBodies, payload.snezhokRollIndices, payload.snezhokDice);
          }
          notifySnezhokCupPhase('idle');
          if (reducedMotionTimerId !== null) {
            window.clearTimeout(reducedMotionTimerId);
          }
          reducedMotionTimerId = window.setTimeout(() => {
            reducedMotionTimerId = null;
            if (!disposed) {
              propsRef.current.onRollSettled();
            }
          }, 90);
          return;
        }

        rollSequenceActive = true;

        // Player side
        if (payload.playerRollIndices.length > 0) {
          startCupPour(
            playerCup,
            payload.playerRollIndices,
            payload.playerDice,
            payload.playerThrowHint,
            Boolean(payload.fromManualCup)
          );
        } else {
          // Player kept all 5 dice; leave every die untouched on the felt and return cup cleanly
          payload.playerDice.forEach((v, i) => {
            const b = playerDiceBodies[i];
            if (b) {
              b.targetValue = v;
              if (b.state === 'in_cup') b.state = 'rest';
              setDieVisibility(b, true);
            }
          });
          playerCup.pendingIndices = [];
          playerCup.pendingValues = [];
          playerCup.diceReleased = true;
          if (
            playerCup.mode === 'grabbed' ||
            playerCup.mode === 'following' ||
            playerCup.mode === 'auto_shake'
          ) {
            playerCup.mode = 'returning';
            playerCup.modeElapsed = 0;
          }
        }

        // Snezhok side (slightly staggered so both throws read clearly on the table!)
        if (payload.snezhokRollIndices.length > 0) {
          pendingSnezhokRoll = {
            indices: [...payload.snezhokRollIndices],
            values: [...payload.snezhokDice],
          };
          snezhokCupDelayRemaining = payload.playerRollIndices.length > 0 ? 0.18 : 0.02;
        } else {
          pendingSnezhokRoll = null;
          snezhokCupDelayRemaining = 0;
          payload.snezhokDice.forEach((v, i) => {
            const b = snezhokDiceBodies[i];
            if (b) {
              b.targetValue = v;
              if (b.state === 'in_cup') b.state = 'rest';
              setDieVisibility(b, true);
            }
          });
        }

        // If neither side rerolled any dice (rare: player kept all & Snezhok kept all), settle promptly
        if (
          payload.playerRollIndices.length === 0 &&
          payload.snezhokRollIndices.length === 0
        ) {
          rollSequenceActive = false;
          if (reducedMotionTimerId !== null) {
            window.clearTimeout(reducedMotionTimerId);
          }
          reducedMotionTimerId = window.setTimeout(() => {
            reducedMotionTimerId = null;
            if (!disposed) {
              propsRef.current.onRollSettled();
            }
          }, 260);
        }
      };

      const cancelPendingPour = () => {
        rollSequenceActive = false;
        pendingSnezhokRoll = null;
        snezhokCupDelayRemaining = 0;
        if (playerCup.mode !== 'rest') {
          playerCup.mode = 'returning';
          playerCup.modeElapsed = 0;
          playerCup.pendingIndices = [];
          playerCup.diceReleased = true;
        }
        playerDiceBodies.forEach((b) => {
          if (b.state === 'in_cup' || (propsRef.current.phase === 'player_reroll' && b.state === 'rest')) {
            b.state = 'rest';
            setDieVisibility(b, true);
          }
        });
      };

      controllerRef.current = { triggerRoll, syncBoardInstant, cancelPendingPour };

      // Pointer handlers:
      // - Desktop mouse: 3D leather cup follows player's cursor over the table, shakes with mouse movement,
      //   and pours dice directly at the cup's held location when the player clicks (or presses Throw/Space)!
      // - Touch: drag to shake the cup anywhere over the table, release to pour right at that spot!
      const triggerPlayerPourAtCurrentSpot = () => {
        const p = propsRef.current;
        if (!p.canThrowPlayerCup || p.isBusy) return;

        const originX = THREE.MathUtils.clamp(playerCup.pos.x, MIN_X + 0.35, MAX_X - 0.35);
        const originZ = THREE.MathUtils.clamp(playerCup.pos.z, MIN_Z + 0.35, MAX_Z - 0.25);

        let dirX = THREE.MathUtils.clamp(smoothVelX * 0.12, -1.2, 1.2);
        let dirZ = THREE.MathUtils.clamp(smoothVelZ * 0.12, -1.2, 1.2);
        const dLen = Math.hypot(dirX, dirZ);
        if (dLen > 0.08) {
          dirX /= dLen;
          dirZ /= dLen;
        } else {
          dirX = -originX * 0.15;
          dirZ = -0.25;
        }

        const releaseSpeed = Math.hypot(smoothVelX, smoothVelZ);
        const power = THREE.MathUtils.clamp(0.86 + shakeCharge * 0.24 + releaseSpeed * 0.018, 0.84, 1.22);
        const wasShaken = shakeCharge >= 0.22;

        lastHeldArenaPos.set(originX, 1.72, originZ);
        lastHeldAt = performance.now();
        shakeCharge = 0;
        shakeAccumDist = 0;
        notifyShakeCharge(0);
        notifyCupGrabbed(false);

        // Clear any stale Roll-1 indices and hold cup in auto_shake until server returns
        // the authoritative reroll indices (prevents prematurely pouring all 5 dice during network latency!)
        playerCup.pendingIndices = [];
        playerCup.pendingValues = [];
        playerCup.pourOriginX = originX;
        playerCup.pourOriginZ = originZ;
        playerCup.pourDirX = dirX;
        playerCup.pourDirZ = dirZ;
        playerCup.pourPower = power;
        playerCup.diceReleased = false;
        playerCup.targetPos.set(originX, 1.82, originZ);
        playerCup.shakeDuration = wasShaken ? 0.01 : 0.24;
        playerCup.mode = 'auto_shake';
        playerCup.modeElapsed = 0;

        p.onManualCupThrow({
          dirX,
          dirZ,
          power,
          originX,
          originZ,
          shaken: wasShaken,
        });
      };

      const onPointerEnter = () => {
        refreshCanvasRect();
        pointerInsideCanvas = true;
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const p = propsRef.current;
        if (p.isBusy) return;

        refreshCanvasRect();
        updateNdcFromCachedRect(e.clientX, e.clientY);

        // 1. In reroll phase, clicking one of the player's visible dice ALWAYS toggles keep/reroll
        if (p.phase === 'player_reroll') {
          raycaster.setFromCamera(_pointerNdc, camera);
          const dieHits = raycaster.intersectObjects(playerDieHitMeshes, false);
          const visibleHit = dieHits.find((h) => {
            const idx = h.object.userData?.index as number;
            return Boolean(playerDiceBodies[idx]?.visible);
          });
          if (visibleHit) {
            const idx = visibleHit.object.userData.index as number;
            p.onToggleDie(idx);
            return;
          }
        }

        // 2. Desktop mouse: if cup is following cursor (or clicking on table while ready), pour right here!
        if (e.pointerType !== 'touch' && p.canThrowPlayerCup) {
          if (playerCup.mode === 'following' || _pointerNdc.y < 0.28) {
            if (playerCup.mode !== 'following') {
              const spot = projectNdcToTablePlane(_planeHit);
              playerCup.pos.copy(spot);
              playerCup.targetPos.copy(spot);
              scoopDiceIntoCupForHold();
            }
            triggerPlayerPourAtCurrentSpot();
            return;
          }
        }

        // 3. Touch devices: grab & shake under finger, release to pour right at finger spot
        const canTouchGrab =
          e.pointerType === 'touch' &&
          p.canThrowPlayerCup &&
          (playerCup.mode === 'rest' || playerCup.mode === 'following') &&
          _pointerNdc.y < 0.28;

        if (canTouchGrab) {
          activePointerId = e.pointerId;
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            // Non-fatal
          }
          smoothVelX = 0;
          smoothVelZ = 0;
          shakeCharge = 0.14;
          shakeAccumDist = 0;

          projectNdcToTablePlane(prevDragWorld);
          lastHeldArenaPos.copy(prevDragWorld);
          lastHeldAt = performance.now();
          playerCup.mode = 'grabbed';
          playerCup.modeElapsed = 0;
          playerCup.targetPos.copy(prevDragWorld);
          playerCup.lastShakeSfxAt = performance.now();

          scoopDiceIntoCupForHold();
          playDicePickupSfx(p.phase === 'player_reroll' ? p.selectedRerollIndices.length : 5);
          notifyCupGrabbed(true);
          notifyShakeCharge(shakeCharge);
          setCanvasCursor('grabbing');
        }
      };

      let lastHoverCheck = 0;
      const onPointerMove = (e: PointerEvent) => {
        const p = propsRef.current;

        // Touch drag mode (zero DOM layout reads!)
        if (activePointerId !== null && e.pointerId === activePointerId && playerCup.mode === 'grabbed') {
          updateNdcFromCachedRect(e.clientX, e.clientY);
          const hitPos = projectNdcToTablePlane(_planeHit);
          const dx = hitPos.x - prevDragWorld.x;
          const dz = hitPos.z - prevDragWorld.z;
          const stepDist = Math.hypot(dx, dz);

          smoothVelX = THREE.MathUtils.lerp(smoothVelX, dx * 26, 0.35);
          smoothVelZ = THREE.MathUtils.lerp(smoothVelZ, dz * 26, 0.35);
          prevDragWorld.copy(hitPos);
          lastHeldArenaPos.copy(hitPos);
          const now = performance.now();
          lastHeldAt = now;
          playerCup.targetPos.copy(hitPos);

          playerCup.targetRot.z = THREE.MathUtils.clamp(-dx * 2.2, -0.68, 0.68);
          playerCup.targetRot.x = THREE.MathUtils.clamp(dz * 2.2 - 0.12, -0.65, 0.55);

          shakeAccumDist += stepDist;
          if (stepDist > 0.02) {
            shakeCharge = Math.min(1, shakeCharge + stepDist * 0.15);
            notifyShakeCharge(shakeCharge);
          }

          if (shakeAccumDist > 0.42 && now - playerCup.lastShakeSfxAt > 125) {
            playerCup.lastShakeSfxAt = now;
            shakeAccumDist = 0;
            playDiceCupShakeSfx(Math.min(1, 0.38 + stepDist * 0.9));
          }
          return;
        }

        if (p.isBusy) {
          hoveredDieIdx = null;
          hoveredCup = false;
          setCanvasCursor('default');
          return;
        }

        // Fast bounds check against cachedRect (ZERO getBoundingClientRect()!)
        const inside =
          e.clientX >= cachedRect.left &&
          e.clientX <= cachedRect.right &&
          e.clientY >= cachedRect.top &&
          e.clientY <= cachedRect.bottom;
        pointerInsideCanvas = inside;

        if (!inside) {
          hoveredDieIdx = null;
          hoveredCup = false;
          return;
        }

        updateNdcFromCachedRect(e.clientX, e.clientY);
        const now = performance.now();

        // Only raycast when needed (reroll die picking, or cup hover while resting)
        if (p.phase === 'player_reroll' || playerCup.mode === 'rest') {
          if (now - lastHoverCheck >= 55) {
            lastHoverCheck = now;
            raycaster.setFromCamera(_pointerNdc, camera);
            hoveredDieIdx = null;
            hoveredCup = false;
            if (p.phase === 'player_reroll') {
              const dieHits = raycaster.intersectObjects(playerDieHitMeshes, false);
              const visibleHit = dieHits.find((h) => {
                const idx = h.object.userData?.index as number;
                return Boolean(playerDiceBodies[idx]?.visible);
              });
              if (visibleHit) {
                hoveredDieIdx = visibleHit.object.userData.index as number;
              }
            }
            if (hoveredDieIdx === null && playerCup.mode === 'rest') {
              const cupHits = raycaster.intersectObjects(interactiveMeshes, false);
              hoveredCup = cupHits.some(
                (h) => h.object.userData?.kind === 'cup' && h.object.userData?.owner === 'player'
              );
            }
          }
        } else {
          hoveredDieIdx = null;
          hoveredCup = false;
        }

        if (hoveredDieIdx !== null) {
          setCanvasCursor('pointer');
          return;
        }

        // Desktop cursor-following cup: follows cursor over the table, shakes smoothly with zero lag!
        if (
          e.pointerType !== 'touch' &&
          p.canThrowPlayerCup &&
          _pointerNdc.y < 0.28 &&
          (playerCup.mode === 'rest' ||
            playerCup.mode === 'returning' ||
            playerCup.mode === 'following')
        ) {
          const hitPos = projectNdcToTablePlane(_planeHit);
          if (playerCup.mode !== 'following') {
            playerCup.mode = 'following';
            playerCup.modeElapsed = 0;
            prevDragWorld.copy(hitPos);
            smoothVelX = 0;
            smoothVelZ = 0;
            shakeAccumDist = 0;
            shakeCharge = Math.max(shakeCharge, 0.08);
            scoopDiceIntoCupForHold();
            playDicePickupSfx(p.phase === 'player_reroll' ? p.selectedRerollIndices.length : 5);
            notifyCupGrabbed(true);
            notifyShakeCharge(shakeCharge);
          }

          const dx = hitPos.x - prevDragWorld.x;
          const dz = hitPos.z - prevDragWorld.z;
          const stepDist = Math.hypot(dx, dz);

          smoothVelX = THREE.MathUtils.lerp(smoothVelX, dx * 26, 0.35);
          smoothVelZ = THREE.MathUtils.lerp(smoothVelZ, dz * 26, 0.35);
          prevDragWorld.copy(hitPos);
          lastHeldArenaPos.copy(hitPos);
          lastHeldAt = now;
          playerCup.targetPos.copy(hitPos);

          // Tilt cup dynamically according to hand shake movement
          playerCup.targetRot.z = THREE.MathUtils.clamp(-dx * 2.35, -0.72, 0.72);
          playerCup.targetRot.x = THREE.MathUtils.clamp(dz * 2.35 - 0.14, -0.68, 0.56);

          shakeAccumDist += stepDist;
          if (stepDist > 0.02) {
            shakeCharge = Math.min(1, shakeCharge + stepDist * 0.15);
            notifyShakeCharge(shakeCharge);
          }

          if (shakeAccumDist > 0.42 && now - playerCup.lastShakeSfxAt > 125) {
            playerCup.lastShakeSfxAt = now;
            shakeAccumDist = 0;
            playDiceCupShakeSfx(Math.min(1, 0.36 + stepDist * 0.9));
          }

          setCanvasCursor('grabbing');
          return;
        }

        if (playerCup.mode === 'following' && _pointerNdc.y >= 0.28) {
          cursorFollowHoldUntil = now + 2200;
        }
        setCanvasCursor(p.canThrowPlayerCup ? 'grab' : 'default');
      };

      const onPointerLeave = (e: PointerEvent) => {
        pointerInsideCanvas = false;
        if (playerCup.mode === 'following') {
          // If cursor exits downward onto the compact Throw footer, hold the cup poised at that exact table spot!
          const exitedDownward = e.clientY >= cachedRect.bottom - 80;
          cursorFollowHoldUntil = performance.now() + (exitedDownward ? 4500 : 900);
        }
      };

      const finishTouchGrab = (cancelled: boolean) => {
        if (activePointerId === null) return;
        try {
          canvas.releasePointerCapture(activePointerId);
        } catch {
          // Ignore
        }
        activePointerId = null;
        setCanvasCursor('default');

        const p = propsRef.current;
        if (cancelled || !p.canThrowPlayerCup) {
          notifyShakeCharge(0);
          notifyCupGrabbed(false);
          restoreRerollDiceIfCancelled();
          playerCup.mode = 'returning';
          playerCup.modeElapsed = 0;
          return;
        }
        triggerPlayerPourAtCurrentSpot();
      };

      const onPointerUp = (e: PointerEvent) => {
        if (activePointerId === e.pointerId) {
          finishTouchGrab(false);
        }
      };

      const onPointerCancel = (e: PointerEvent) => {
        if (activePointerId === e.pointerId) {
          finishTouchGrab(true);
        }
      };

      const onContextLost = (e: Event) => {
        e.preventDefault();
        webglLostRef.current = true;
        setWebglLost(true);
        if (rollSequenceActive) {
          rollSequenceActive = false;
          pendingSnezhokRoll = null;
          snezhokCupDelayRemaining = 0;
          notifySnezhokCupPhase('idle');
          propsRef.current.onRollSettled();
        }
      };
      const onContextRestored = () => {
        webglLostRef.current = false;
        setWebglLost(false);
      };

      canvas.addEventListener('pointerenter', onPointerEnter);
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointerleave', onPointerLeave);
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
      window.addEventListener('scroll', refreshCanvasRect, { passive: true, capture: true });
      window.addEventListener('resize', refreshCanvasRect, { passive: true });
      canvas.addEventListener('webglcontextlost', onContextLost);
      canvas.addEventListener('webglcontextrestored', onContextRestored);

      // ResizeObserver for crisp container-fit rendering & cached rect sync (deferred to rAF to avoid RO loop errors)
      let resizeRafId = 0;
      const resizeObserver = new ResizeObserver(() => {
        if (resizeRafId) return;
        resizeRafId = requestAnimationFrame(() => {
          resizeRafId = 0;
          if (disposed || !container) return;
          const w = Math.max(240, container.clientWidth);
          const h = Math.max(240, container.clientHeight);
          applyCameraFraming(w / h);
          renderer.setSize(w, h, false);
          refreshCanvasRect();
        });
      });
      resizeObserver.observe(container);

      // Pre-upload ALL procedural textures & pre-compile ALL die/cup material variants while visible
      // so the first dice throw or hover onto the table has ZERO synchronous GPU compilation freeze!
      if (!isSoftwareGl) {
        for (const tex of pool.textures) {
          renderer.initTexture(tex);
        }
        const savedVisibility = allDice.map((d) => d.visible);
        for (const d of allDice) {
          d.bundle.mesh.visible = true;
          d.bundle.shadowDisc.visible = true;
        }
        if (playerDiceBodies[1]) {
          playerDiceBodies[1].bundle.mesh.material = sharedDieAssets.playerHoverMaterials;
        }
        if (playerDiceBodies[2]) {
          playerDiceBodies[2].bundle.mesh.material = sharedDieAssets.playerSelectedMaterials;
        }
        renderer.compile(scene, camera);
        if (playerDiceBodies[1]) {
          playerDiceBodies[1].bundle.mesh.material = sharedDieAssets.playerNormalMaterials;
        }
        if (playerDiceBodies[2]) {
          playerDiceBodies[2].bundle.mesh.material = sharedDieAssets.playerNormalMaterials;
        }
        allDice.forEach((d, idx) => {
          const vis = savedVisibility[idx];
          d.bundle.mesh.visible = vis;
          d.bundle.shadowDisc.visible = vis;
        });
      }

      // Physics & Animation Loop
      let frameId = 0;
      let disposed = false;
      let lastTime = performance.now();

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      };

      const stepCupAnimation = (cup: CupAnimState, dt: number, nowSec: number) => {
        cup.modeElapsed += dt;
        const isPlayer = cup.owner === 'player';

        if (cup.mode === 'rest') {
          const restY =
            isPlayer && hoveredCup && propsRef.current.canThrowPlayerCup
              ? cup.restPos.y + 0.16
              : cup.restPos.y;
          cup.pos.x = THREE.MathUtils.damp(cup.pos.x, cup.restPos.x, 10, dt);
          cup.pos.y = THREE.MathUtils.damp(cup.pos.y, restY, 10, dt);
          cup.pos.z = THREE.MathUtils.damp(cup.pos.z, cup.restPos.z, 10, dt);
          cup.rot.x = THREE.MathUtils.damp(cup.rot.x, 0, 10, dt);
          cup.rot.y = THREE.MathUtils.damp(cup.rot.y, isPlayer ? -0.14 : 0.12, 10, dt);
          cup.rot.z = THREE.MathUtils.damp(cup.rot.z, 0, 10, dt);
        } else if (cup.mode === 'following' || cup.mode === 'grabbed') {
          if (
            cup.mode === 'following' &&
            !propsRef.current.isBusy &&
            (!propsRef.current.canThrowPlayerCup ||
              (!pointerInsideCanvas &&
                cursorFollowHoldUntil > 0 &&
                performance.now() > cursorFollowHoldUntil))
          ) {
            cup.mode = 'returning';
            cup.modeElapsed = 0;
            shakeCharge = 0;
            notifyShakeCharge(0);
            notifyCupGrabbed(false);
            restoreRerollDiceIfCancelled();
          } else {
            cup.pos.x = THREE.MathUtils.damp(cup.pos.x, cup.targetPos.x, 18, dt);
            cup.pos.y = THREE.MathUtils.damp(
              cup.pos.y,
              cup.targetPos.y + Math.sin(nowSec * 12) * 0.035,
              18,
              dt
            );
            cup.pos.z = THREE.MathUtils.damp(cup.pos.z, cup.targetPos.z, 18, dt);
            cup.rot.x = THREE.MathUtils.damp(cup.rot.x, cup.targetRot.x, 14, dt);
            cup.rot.z = THREE.MathUtils.damp(cup.rot.z, cup.targetRot.z, 14, dt);
            cup.targetRot.x = THREE.MathUtils.damp(cup.targetRot.x, -0.1, 8, dt);
            cup.targetRot.z = THREE.MathUtils.damp(cup.targetRot.z, 0, 8, dt);
          }
        } else if (cup.mode === 'auto_shake') {
          const t = cup.modeElapsed;
          const wobble = Math.sin(t * 36);
          cup.pos.x = THREE.MathUtils.damp(cup.pos.x, cup.targetPos.x + wobble * 0.24, 18, dt);
          cup.pos.y = THREE.MathUtils.damp(cup.pos.y, cup.targetPos.y + Math.abs(wobble) * 0.16, 18, dt);
          cup.pos.z = THREE.MathUtils.damp(cup.pos.z, cup.targetPos.z, 16, dt);
          cup.rot.z = wobble * 0.42;
          cup.rot.x = (isPlayer ? -0.22 : 0.22) + Math.cos(t * 32) * 0.16;

          const nowMs = performance.now();
          if (nowMs - cup.lastShakeSfxAt > 135) {
            cup.lastShakeSfxAt = nowMs;
            playDiceCupShakeSfx(0.75);
          }

          // Only transition into pouring once server-authoritative dice indices are queued!
          if (cup.pendingIndices.length > 0 && cup.modeElapsed >= cup.shakeDuration) {
            cup.mode = 'pouring';
            cup.modeElapsed = 0;
            if (!isPlayer) notifySnezhokCupPhase('throwing');
          }
        } else if (cup.mode === 'pouring') {
          const tipSign = isPlayer ? -1 : 1;
          const pourTargetX = isPlayer
            ? cup.pourOriginX
            : THREE.MathUtils.clamp(cup.pos.x + 0.55, -2.5, 1.6);
          const pourTargetZ = isPlayer
            ? cup.pourOriginZ
            : THREE.MathUtils.clamp(cup.pos.z + 0.45, -1.9, -0.35);

          cup.pos.x = THREE.MathUtils.damp(cup.pos.x, pourTargetX, 14, dt);
          cup.pos.y = THREE.MathUtils.damp(cup.pos.y, isPlayer ? 1.65 : 1.95, 14, dt);
          cup.pos.z = THREE.MathUtils.damp(cup.pos.z, pourTargetZ, 14, dt);

          // Tip the cup mouth dramatically right over the held spot!
          cup.rot.x = THREE.MathUtils.damp(cup.rot.x, tipSign * 1.56, 16, dt);
          cup.rot.z = THREE.MathUtils.damp(cup.rot.z, -tipSign * 0.46, 14, dt);

          if (!cup.diceReleased && cup.pendingIndices.length > 0 && cup.modeElapsed >= 0.08) {
            cup.diceReleased = true;
            launchDiceFromCup(cup);
          }

          if (
            (cup.diceReleased && cup.modeElapsed >= cup.pourDuration) ||
            (!cup.diceReleased && cup.pendingIndices.length === 0 && cup.modeElapsed > 1.4)
          ) {
            cup.mode = 'returning';
            cup.modeElapsed = 0;
          }
        } else if (cup.mode === 'returning') {
          cup.pos.x = THREE.MathUtils.damp(cup.pos.x, cup.restPos.x, 7.5, dt);
          cup.pos.y = THREE.MathUtils.damp(cup.pos.y, cup.restPos.y, 7.5, dt);
          cup.pos.z = THREE.MathUtils.damp(cup.pos.z, cup.restPos.z, 7.5, dt);
          cup.rot.x = THREE.MathUtils.damp(cup.rot.x, 0, 8, dt);
          cup.rot.z = THREE.MathUtils.damp(cup.rot.z, 0, 8, dt);
          if (cup.pos.distanceTo(cup.restPos) < 0.04) {
            cup.pos.copy(cup.restPos);
            cup.mode = 'rest';
            if (!isPlayer) notifySnezhokCupPhase('idle');
          }
        }

        cup.rig.group.position.copy(cup.pos);
        cup.rig.group.rotation.copy(cup.rot);

        // Track cup's grounded contact shadow on the tabletop/velvet without a shadow-map pass
        const cupLift = Math.max(0, cup.pos.y - TABLE_FELT_Y);
        const cupShadowScale = 1 + cupLift * 0.22;
        cup.rig.shadowDisc.position.set(cup.pos.x, TABLE_FELT_Y + 0.009, cup.pos.z);
        cup.rig.shadowDisc.scale.set(cupShadowScale, cupShadowScale, 1);
        cup.rig.shadowMat.opacity = THREE.MathUtils.clamp(0.52 - cupLift * 0.14, 0.16, 0.52);

        // Subtle interactive pulse glow on player's cup when ready to grab
        if (isPlayer) {
          const glowMat = cup.rig.glowRing.material as THREE.MeshBasicMaterial;
          const activePrompt = propsRef.current.canThrowPlayerCup && cup.mode === 'rest';
          const targetOpacity = activePrompt
            ? 0.28 + Math.sin(nowSec * 3.4) * 0.14 + (hoveredCup ? 0.25 : 0)
            : 0;
          glowMat.opacity = THREE.MathUtils.damp(glowMat.opacity, targetOpacity, 10, dt);
          cup.rig.brassMat.emissive.copy(activePrompt && hoveredCup ? _colGold : _colBlack);
          cup.rig.brassMat.emissiveIntensity = activePrompt && hoveredCup ? 0.24 : 0;
        }
      };

      const stepDicePhysics = (dt: number) => {
        let anyMoving = false;
        for (const d of allDice) {
          if (d.state === 'flying' || d.state === 'settling') {
            anyMoving = true;
            break;
          }
        }
        if (!anyMoving) return;

        // 1 crisp substep at 60Hz+, 2 only on slower frames to prevent tunneling without doubling CPU load
        const substeps = dt > 0.022 ? 2 : 1;
        const h = dt / substeps;
        const nowMs = performance.now();

        for (let s = 0; s < substeps; s += 1) {
          for (const d of allDice) {
            if (d.state !== 'flying' && d.state !== 'settling') continue;

            d.flightElapsed += h;
            d.vel.y += GRAVITY * h;
            d.pos.addScaledVector(d.vel, h);

            // Velvet floor collision
            if (d.pos.y <= FLOOR_Y) {
              d.pos.y = FLOOR_Y;
              const impactSpeed = -d.vel.y;
              if (impactSpeed > 1.25) {
                d.vel.y = impactSpeed * 0.36;
                d.vel.x *= 0.78;
                d.vel.z *= 0.78;
                d.omega.multiplyScalar(0.68);
                d.bounces += 1;
                if (nowMs - lastImpactSfxAt > 75) {
                  lastImpactSfxAt = nowMs;
                  playDiceImpactSfx(Math.min(1, impactSpeed / 12), 'velvet');
                }
              } else {
                d.vel.y = 0;
                d.vel.x *= Math.exp(-6.5 * h);
                d.vel.z *= Math.exp(-6.5 * h);
                d.omega.multiplyScalar(Math.exp(-8.5 * h));
              }
            }

            // Oak bumper rail wall collisions
            if (d.pos.x < MIN_X) {
              d.pos.x = MIN_X;
              const spd = Math.abs(d.vel.x);
              d.vel.x = spd * 0.54;
              if (spd > 1.5 && nowMs - lastImpactSfxAt > 75) {
                lastImpactSfxAt = nowMs;
                playDiceImpactSfx(Math.min(1, spd / 10), 'wood');
              }
            } else if (d.pos.x > MAX_X) {
              d.pos.x = MAX_X;
              const spd = Math.abs(d.vel.x);
              d.vel.x = -spd * 0.54;
              if (spd > 1.5 && nowMs - lastImpactSfxAt > 75) {
                lastImpactSfxAt = nowMs;
                playDiceImpactSfx(Math.min(1, spd / 10), 'wood');
              }
            }

            // Player dice can land freely anywhere on the velvet arena where the player held the cup;
            // Snezhok's dice stay neatly across the far half of the table.
            const zMinOwner = d.owner === 'player' ? MIN_Z : MIN_Z;
            const zMaxOwner = d.owner === 'player' ? MAX_Z : -0.25;

            if (d.pos.z < zMinOwner) {
              d.pos.z = zMinOwner;
              const spd = Math.abs(d.vel.z);
              d.vel.z = spd * 0.54;
              if (spd > 1.6 && nowMs - lastImpactSfxAt > 75) {
                lastImpactSfxAt = nowMs;
                playDiceImpactSfx(Math.min(1, spd / 10), 'wood');
              }
            } else if (d.pos.z > zMaxOwner) {
              d.pos.z = zMaxOwner;
              const spd = Math.abs(d.vel.z);
              d.vel.z = -spd * (d.owner === 'snezhok' ? 0.35 : 0.54);
              if (spd > 1.6 && d.owner === 'player' && nowMs - lastImpactSfxAt > 75) {
                lastImpactSfxAt = nowMs;
                playDiceImpactSfx(Math.min(1, spd / 10), 'wood');
              }
            }

            // Integrate tumbling quaternion vs deterministic face-up settle
            const speed = d.vel.length();
            if (d.state === 'flying') {
              const wLen = d.omega.length();
              if (wLen > 0.001) {
                _axisTmp.copy(d.omega).divideScalar(wLen);
                _quatDelta.setFromAxisAngle(_axisTmp, wLen * h);
                d.quat.premultiply(_quatDelta).normalize();
              }
              if ((d.bounces >= 1 && d.flightElapsed > 0.34) || d.flightElapsed > 0.52) {
                d.state = 'settling';
              }
            } else {
              // Smoothly land on the exact server-authoritative top face!
              const slerpRate = 1 - Math.exp(-12.5 * h);
              d.quat.slerp(d.targetQuat, slerpRate).normalize();

              const angleErr = d.quat.angleTo(d.targetQuat);
              if (
                (speed < 0.09 && d.pos.y <= FLOOR_Y + 0.01 && angleErr < 0.035) ||
                d.flightElapsed > 1.45
              ) {
                d.pos.y = FLOOR_Y;
                d.vel.set(0, 0, 0);
                d.omega.set(0, 0, 0);
                d.quat.copy(d.targetQuat);
                d.state = 'rest';
              }
            }
          }

          // Pairwise elastic die-to-die collisions so dice clack and never overlap
          const minDist = DIE_SIZE * 1.18;
          const minDistSq = minDist * minDist;
          for (let i = 0; i < allDice.length; i += 1) {
            const a = allDice[i];
            if (!a.visible) continue;
            for (let j = i + 1; j < allDice.length; j += 1) {
              const b = allDice[j];
              if (!b.visible) continue;
              _vecB.subVectors(b.pos, a.pos);
              _vecB.y *= 0.65;
              const distSq = _vecB.lengthSq();
              if (distSq > 0.00001 && distSq < minDistSq) {
                const dist = Math.sqrt(distSq);
                const overlap = (minDist - dist) * 0.54;
                _vecB.divideScalar(dist);

                const aMoving = a.state === 'flying' || a.state === 'settling';
                const bMoving = b.state === 'flying' || b.state === 'settling';

                if (aMoving && bMoving) {
                  a.pos.x -= _vecB.x * overlap;
                  a.pos.z -= _vecB.z * overlap;
                  b.pos.x += _vecB.x * overlap;
                  b.pos.z += _vecB.z * overlap;
                } else if (aMoving) {
                  a.pos.x -= _vecB.x * overlap * 1.9;
                  a.pos.z -= _vecB.z * overlap * 1.9;
                } else if (bMoving) {
                  b.pos.x += _vecB.x * overlap * 1.9;
                  b.pos.z += _vecB.z * overlap * 1.9;
                }

                // Impulse exchange for tactile die clink
                _vecC.subVectors(b.vel, a.vel);
                const relVel = _vecC.x * _vecB.x + _vecC.z * _vecB.z;
                if (relVel < 0) {
                  const jImp = -0.68 * relVel;
                  if (aMoving) {
                    a.vel.x -= jImp * _vecB.x;
                    a.vel.z -= jImp * _vecB.z;
                  }
                  if (bMoving) {
                    b.vel.x += jImp * _vecB.x;
                    b.vel.z += jImp * _vecB.z;
                  }
                  if (-relVel > 1.2 && nowMs - lastImpactSfxAt > 75) {
                    lastImpactSfxAt = nowMs;
                    playDiceImpactSfx(Math.min(1, -relVel / 9), 'die');
                  }
                }
              }
            }
          }
        }
      };

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        const nowSec = now * 0.001;

        // Subtle candlelit flicker on hearth rim light (bright warm castle glow)
        hearthRimLight.intensity = 4.15 + Math.sin(nowSec * 5.2) * 0.28 + Math.cos(nowSec * 8.7) * 0.16;

        // Staggered Snezhok cup throw trigger
        if (pendingSnezhokRoll && snezhokCupDelayRemaining > 0) {
          snezhokCupDelayRemaining -= dt;
          if (snezhokCupDelayRemaining <= 0) {
            const job = pendingSnezhokRoll;
            pendingSnezhokRoll = null;
            startCupPour(snezhokCup, job.indices, job.values, undefined, false);
          }
        }

        stepCupAnimation(playerCup, dt, nowSec);
        stepCupAnimation(snezhokCup, dt, nowSec);
        stepDicePhysics(dt);

        // Sync visual meshes, selection hover lift, contact shadows & scoring rings
        const p = propsRef.current;
        const isReroll = p.phase === 'player_reroll' && !p.isBusy;

        // Keep reroll die visibility strictly in sync with selectedRerollIndices:
        // when holding/shaking the cup during reroll, ONLY selected dice are tucked in the cup;
        // unselected dice ALWAYS stay visible on the felt (including when toggled via bottom dock!).
        if (p.phase === 'player_reroll' && !rollSequenceActive) {
          const cupHoldingSelected =
            playerCup.mode === 'following' ||
            playerCup.mode === 'grabbed' ||
            playerCup.mode === 'auto_shake';
          for (const d of playerDiceBodies) {
            if (d.state === 'rest') {
              const tucked = cupHoldingSelected && p.selectedRerollIndices.includes(d.index);
              setDieVisibility(d, !tucked);
            }
          }
        }

        for (const d of allDice) {
          const isSelected =
            d.owner === 'player' && isReroll && p.selectedRerollIndices.includes(d.index);
          const isHovered = d.owner === 'player' && isReroll && hoveredDieIdx === d.index;
          const isScoring =
            !rollSequenceActive &&
            (d.owner === 'player'
              ? p.playerScoringIndices.includes(d.index) && !isSelected
              : p.snezhokScoringIndices.includes(d.index));

          const targetLift =
            d.state === 'rest'
              ? isSelected
                ? 0.28 + Math.sin(nowSec * 4.5 + d.index) * 0.03
                : isHovered
                  ? 0.1
                  : 0
              : 0;
          d.liftOffset = THREE.MathUtils.damp(d.liftOffset, targetLift, 14, dt);

          d.bundle.mesh.position.set(d.pos.x, d.pos.y + d.liftOffset, d.pos.z);
          d.bundle.mesh.quaternion.copy(d.quat);

          // Grounded contact shadow scales & softens dynamically with die height
          const heightAboveFelt = Math.max(0, d.pos.y + d.liftOffset - FLOOR_Y);
          const shadowScale = 1 + heightAboveFelt * 0.28;
          d.bundle.shadowDisc.position.set(d.pos.x, TABLE_FELT_Y + 0.008, d.pos.z);
          d.bundle.shadowDisc.scale.set(shadowScale, shadowScale, 1);

          // Selection / scoring / hover ring on the velvet right beneath the die
          d.bundle.statusRing.position.set(d.pos.x, TABLE_FELT_Y + 0.015, d.pos.z);
          let ringOpacity = 0;
          if (d.state === 'rest' && d.visible) {
            if (isSelected) {
              d.bundle.statusRingMat.color.copy(_colGold);
              ringOpacity = 0.88;
            } else if (isHovered) {
              d.bundle.statusRingMat.color.copy(_colGold);
              ringOpacity = 0.45;
            } else if (isScoring) {
              d.bundle.statusRingMat.color.copy(
                d.owner === 'player' ? _colGreen : _colSnezhokGold
              );
              ringOpacity = 0.56;
            }
          }
          d.bundle.statusRingMat.opacity = THREE.MathUtils.damp(
            d.bundle.statusRingMat.opacity,
            ringOpacity,
            14,
            dt
          );

          // Swap shared pre-compiled material sets on selected / hovered player dice (zero per-frame material edits!)
          const nextHighlightMode: 0 | 1 | 2 =
            d.owner === 'player' ? (isSelected ? 2 : isHovered ? 1 : 0) : 0;
          if (d.lastHighlightMode !== nextHighlightMode) {
            d.lastHighlightMode = nextHighlightMode;
            d.bundle.mesh.material =
              nextHighlightMode === 2
                ? sharedDieAssets.playerSelectedMaterials
                : nextHighlightMode === 1
                  ? sharedDieAssets.playerHoverMaterials
                  : sharedDieAssets.playerNormalMaterials;
          }
        }

        // Check if active roll sequence has completely settled
        if (rollSequenceActive) {
          const cupsBusy =
            playerCup.mode === 'auto_shake' ||
            playerCup.mode === 'pouring' ||
            snezhokCup.mode === 'auto_shake' ||
            snezhokCup.mode === 'pouring' ||
            pendingSnezhokRoll !== null;
          const anyDieActive = allDice.some((d) => d.state !== 'rest');

          if (!cupsBusy && !anyDieActive) {
            rollSequenceActive = false;
            notifySnezhokCupPhase('idle');
            propsRef.current.onRollSettled();
          }
        }

        if (!webglLostRef.current) {
          renderer.render(scene, camera);
        }

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      if (isSoftwareGl) {
        frameId = window.setTimeout(tick, 16);
      } else {
        frameId = requestAnimationFrame(tick);
      }

      return () => {
        disposed = true;
        controllerRef.current = null;
        clearFallbackSettleTimer();
        if (reducedMotionTimerId !== null) {
          window.clearTimeout(reducedMotionTimerId);
          reducedMotionTimerId = null;
        }
        cancelAnimationFrame(frameId);
        if (resizeRafId) cancelAnimationFrame(resizeRafId);
        window.clearTimeout(frameId);
        resizeObserver.disconnect();
        canvas.removeEventListener('pointerenter', onPointerEnter);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('scroll', refreshCanvasRect, true);
        window.removeEventListener('resize', refreshCanvasRect);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        scene.environment = null;
        envRT.dispose();
        pool.dispose();
        renderer.dispose();
        if (canvas.parentNode === container) {
          container.removeChild(canvas);
        }
      };
    }, []);

    return (
      <div className="relative w-full h-full">
        <div
          ref={mountRef}
          aria-label="3D стол для покера на костях"
          className="w-full h-full"
        />
        {webglLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#140B0E]/90 text-center px-6">
            <p className="text-sm text-[#F5E0A8]">
              3D-стол временно недоступен — используйте кнопки управления внизу для броска костей.
            </p>
          </div>
        )}
      </div>
    );
  }
);
