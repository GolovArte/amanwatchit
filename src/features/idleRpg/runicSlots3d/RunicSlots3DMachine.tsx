import React, {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { RunicSlotOutcome, RunicSlotSymbolId } from '../../../types';
import { RUNIC_SLOT_SYMBOL_MAP } from '../../../idleRpg/castleSlots';
import {
  createDisposablePool,
  createDwarvenSlotMachineRig,
  getReelAngleForSlot,
  getSlotsForSymbol,
  MAX_PAYOUT_COINS,
  REEL_SLOT_ANGLE,
  type SlotMachineRig,
} from './assets';

export interface RunicSlots3DMachineHandle {
  syncReelsInstant: (reels: readonly [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId]) => void;
  startSpin: (fromLeverDrag?: boolean) => void;
  resolveSpin: (payload: {
    reels: readonly [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId];
    outcome: RunicSlotOutcome;
    reducedMotion: boolean;
    onReelStopped: (reelIndex: 0 | 1 | 2, symbol: RunicSlotSymbolId) => void;
    onAnticipationChange?: (anticipating: boolean) => void;
    onAllSettled: () => void;
  }) => void;
  abortSpin: () => void;
}

export interface RunicSlots3DMachineProps {
  canSpin: boolean;
  isSpinning: boolean;
  displayReels?: readonly [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId];
  highlightedReelIndices: ReadonlySet<number>;
  outcome: RunicSlotOutcome;
  showOutcome: boolean;
  onPullSpin: (fromLeverDrag: boolean) => void;
  onLeverHoverChange?: (hovered: boolean) => void;
}

type ReelPhase = 'idle' | 'windup' | 'spinning' | 'braking' | 'settling';

interface ReelSim {
  angle: number;
  velocity: number;
  phase: ReelPhase;
  phaseElapsed: number;
  spinSpeed: number;
  startAngle: number;
  targetAngle: number;
  brakeDuration: number;
  springVel: number;
  targetSymbol: RunicSlotSymbolId;
  stopCallbackFired: boolean;
}

interface PayoutCoinSim {
  active: boolean;
  delay: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinZ: number;
  settled: boolean;
}

// Module-scoped scratch helpers (zero GC inside animation loop)
const _pointerNdc = new THREE.Vector2();
const _dummy = new THREE.Object3D();
const _colGold = new THREE.Color('#fbbf24');
const _colWarmWhite = new THREE.Color('#fff3c4');
const _colEmerald = new THREE.Color('#34d399');
const _colCrimson = new THREE.Color('#ef4444');
const _colDim = new THREE.Color('#4a3518');
const _colBlack = new THREE.Color('#000000');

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

function easeOutCubic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

export const RunicSlots3DMachine = memo(
  forwardRef<RunicSlots3DMachineHandle, RunicSlots3DMachineProps>(
    function RunicSlots3DMachine(props, ref) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const webglLostRef = useRef(false);
  const fallbackTimersRef = useRef<number[]>([]);

  const clearFallbackTimers = () => {
    for (const id of fallbackTimersRef.current) {
      window.clearTimeout(id);
    }
    fallbackTimersRef.current = [];
  };

  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  }, [props]);

  // Shared imperative controller ref populated inside WebGL setup
  const apiRef = useRef<RunicSlots3DMachineHandle | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      syncReelsInstant(reels) {
        apiRef.current?.syncReelsInstant(reels);
      },
      startSpin(fromLeverDrag) {
        clearFallbackTimers();
        apiRef.current?.startSpin(fromLeverDrag);
      },
      resolveSpin(payload) {
        clearFallbackTimers();
        if (apiRef.current && !webglLostRef.current) {
          apiRef.current.resolveSpin(payload);
          return;
        }
        // Fallback settle when WebGL failed to initialize or context is lost
        const stepMs = payload.reducedMotion ? 50 : 130;
        payload.reels.forEach((sym, idx) => {
          const id = window.setTimeout(() => {
            payload.onReelStopped(idx as 0 | 1 | 2, sym);
            if (idx === 2) {
              const settleId = window.setTimeout(() => {
                payload.onAllSettled();
              }, 80);
              fallbackTimersRef.current.push(settleId);
            }
          }, stepMs * (idx + 1));
          fallbackTimersRef.current.push(id);
        });
      },
      abortSpin() {
        clearFallbackTimers();
        apiRef.current?.abortSpin();
      },
    }),
    []
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const isMobileOrCoarse =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        Boolean(window.matchMedia?.('(pointer: coarse)').matches));
    const useShadows = !isSoftwareGl && !isMobileOrCoarse;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !isMobileOrCoarse,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      webglLostRef.current = true;
      setWebglLost(true);
      return () => {
        clearFallbackTimers();
      };
    }

    webglLostRef.current = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
    );
    renderer.shadowMap.enabled = useShadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();

    // Subtle studio reflections (kept low so dark iron/oak stay rich in the candlelit tavern)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.3;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40);
    const baseCamPos = new THREE.Vector3(-0.34, 3.12, 8.25);
    const camLookAt = new THREE.Vector3(0.24, 2.74, 0.25);
    camera.position.copy(baseCamPos);
    camera.lookAt(camLookAt);

    // Dramatic warm candlelit tavern 3-point PBR lighting rig
    const hemiLight = new THREE.HemisphereLight(0x8fa8d4, 0x26150a, 0.22);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffd996, 2.65);
    keyLight.position.set(-3.2, 7.8, 5.2);
    keyLight.castShadow = useShadows;
    if (useShadows) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 18;
      keyLight.shadow.camera.left = -4.5;
      keyLight.shadow.camera.right = 4.5;
      keyLight.shadow.camera.top = 6.5;
      keyLight.shadow.camera.bottom = -2.0;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xff8c2e, 2.1);
    rimLight.position.set(5.0, 4.4, -3.2);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xffb35c, 0.55, 11, 2);
    fillLight.position.set(0.4, 2.3, 4.2);
    scene.add(fillLight);

    const pool = createDisposablePool();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    let needsRenderHint = true;

    const rig: SlotMachineRig = createDwarvenSlotMachineRig(
      pool,
      maxAniso,
      !useShadows,
      () => {
        needsRenderHint = true;
      }
    );
    // Slight dignified showcase yaw toward the right (toward Snezhok!)
    rig.root.rotation.y = -0.09;
    scene.add(rig.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Reel physics state
    const initialSymbols: [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId] = [
      'sword',
      'chest',
      'potion',
    ];
    const reels: [ReelSim, ReelSim, ReelSim] = [0, 1, 2].map((idx) => {
      const sym = initialSymbols[idx];
      const slot = getSlotsForSymbol(sym)[0] ?? 0;
      const startA = getReelAngleForSlot(slot);
      return {
        angle: startA,
        velocity: 0,
        phase: 'idle' as ReelPhase,
        phaseElapsed: 0,
        spinSpeed: 18 + idx * 1.4,
        startAngle: startA,
        targetAngle: startA,
        brakeDuration: 0.48,
        springVel: 0,
        targetSymbol: sym,
        stopCallbackFired: false,
      };
    }) as [ReelSim, ReelSim, ReelSim];

    rig.reelMeshes.forEach((m, idx) => {
      m.rotation.x = reels[idx].angle;
    });

    // Lever, button, coin-insert, and payout-coins state
    let leverAngle = 0;
    let leverVel = 0;
    let leverAutoPullTimer = 0;
    let leverHovered = false;
    let leverDragging = false;
    let leverDragStartY = 0;
    let leverDragTriggered = false;
    let buttonHovered = false;
    let buttonPressTimer = 0;

    // Coin-insert animation (0 = inactive, 0..1 = sliding into slot)
    let coinInsertProgress = -1;

    // Cabinet micro-shake trauma (0..1)
    let shakeTrauma = 0;
    let anticipatingReel3 = false;

    // Active scheduled resolve timers
    let scheduledTimers: number[] = [];
    const clearScheduledTimers = () => {
      scheduledTimers.forEach((id) => window.clearTimeout(id));
      scheduledTimers = [];
    };

    // Pending resolve callbacks
    let activeOnReelStopped: ((idx: 0 | 1 | 2, sym: RunicSlotSymbolId) => void) | null = null;
    let activeOnAllSettled: (() => void) | null = null;
    let activeOutcome: RunicSlotOutcome = null;
    let settledCount = 0;
    let waitingAllSettled = false;

    // 3D Physical Payout Coins Pool
    const coins: PayoutCoinSim[] = Array.from({ length: MAX_PAYOUT_COINS }, () => ({
      active: false,
      delay: 0,
      pos: new THREE.Vector3(0, -10, 0),
      vel: new THREE.Vector3(),
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      spinX: 0,
      spinZ: 0,
      settled: false,
    }));

    const clearPayoutCoins = () => {
      coins.forEach((c, i) => {
        c.active = false;
        c.settled = false;
        _dummy.position.set(0, -10, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        rig.payoutCoinsMesh.setMatrixAt(i, _dummy.matrix);
      });
      rig.payoutCoinsMesh.instanceMatrix.needsUpdate = true;
    };

    const spawnPayoutCoins = (count: number) => {
      const clamped = Math.min(MAX_PAYOUT_COINS, Math.max(0, count));
      coins.forEach((c, i) => {
        if (i < clamped) {
          c.active = true;
          c.settled = false;
          c.delay = i * 0.038 + Math.random() * 0.02;
          c.pos.set(
            (Math.random() - 0.5) * 0.56,
            0.92 + Math.random() * 0.08,
            0.95
          );
          c.vel.set(
            (Math.random() - 0.5) * 1.85,
            1.1 + Math.random() * 1.4,
            1.35 + Math.random() * 1.25
          );
          c.rotX = Math.random() * Math.PI * 2;
          c.rotY = Math.random() * Math.PI * 2;
          c.rotZ = Math.random() * Math.PI * 2;
          c.spinX = (Math.random() - 0.5) * 18;
          c.spinZ = (Math.random() - 0.5) * 18;
        } else {
          c.active = false;
          _dummy.position.set(0, -10, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          rig.payoutCoinsMesh.setMatrixAt(i, _dummy.matrix);
        }
      });
      rig.payoutCoinsMesh.instanceMatrix.needsUpdate = true;
    };

    // Expose imperative methods
    apiRef.current = {
      syncReelsInstant(targetReels) {
        clearScheduledTimers();
        waitingAllSettled = false;
        anticipatingReel3 = false;
        reels.forEach((r, idx) => {
          const sym = targetReels[idx];
          const slot = getSlotsForSymbol(sym)[0] ?? 0;
          r.angle = getReelAngleForSlot(slot);
          r.targetAngle = r.angle;
          r.targetSymbol = sym;
          r.velocity = 0;
          r.springVel = 0;
          r.phase = 'idle';
          r.stopCallbackFired = false;
          rig.reelMeshes[idx].rotation.x = r.angle;
        });
        needsRenderHint = true;
      },

      startSpin(fromLeverDrag = false) {
        clearScheduledTimers();
        clearPayoutCoins();
        waitingAllSettled = false;
        settledCount = 0;
        anticipatingReel3 = false;
        activeOutcome = null;

        // Coin drops into the brass slot + mechanical button/lever reaction
        coinInsertProgress = 0;
        if (!fromLeverDrag) {
          leverAutoPullTimer = 0.34;
          buttonPressTimer = 0.24;
        }

        reels.forEach((r, idx) => {
          r.phase = 'windup';
          r.phaseElapsed = 0;
          r.startAngle = r.angle;
          r.velocity = 0;
          r.springVel = 0;
          r.stopCallbackFired = false;
          r.spinSpeed = 17.5 + idx * 1.8;
        });
      },

      resolveSpin({
        reels: targetReels,
        outcome,
        reducedMotion,
        onReelStopped,
        onAnticipationChange,
        onAllSettled,
      }) {
        clearScheduledTimers();
        activeOnReelStopped = onReelStopped;
        activeOnAllSettled = onAllSettled;
        activeOutcome = outcome;
        settledCount = 0;
        waitingAllSettled = true;

        const isHighAnticipation =
          !reducedMotion &&
          targetReels[0] === targetReels[1] &&
          targetReels[0] !== 'skull';

        const stopDelays: [number, number, number] = reducedMotion
          ? [60, 120, 180]
          : [520, 1020, isHighAnticipation ? 2040 : 1560];

        const triggerBrake = (idx: 0 | 1 | 2) => {
          const r = reels[idx];
          const sym = targetReels[idx];
          r.targetSymbol = sym;
          r.stopCallbackFired = false;

          const candidateSlots = getSlotsForSymbol(sym);
          const chosenSlot =
            candidateSlots[Math.floor(Math.random() * candidateSlots.length)] ?? 0;
          const baseTarget = getReelAngleForSlot(chosenSlot);

          // Advance ahead of current angle by at least 1.15 full revolutions so braking looks weighty
          const twoPi = Math.PI * 2;
          const minForward = r.angle + (reducedMotion ? 0.5 : idx === 2 && isHighAnticipation ? twoPi * 2.1 : twoPi * 1.25);
          const k = Math.ceil((minForward - baseTarget) / twoPi);
          r.targetAngle = baseTarget + k * twoPi;
          r.startAngle = r.angle;
          r.phase = 'braking';
          r.phaseElapsed = 0;
          r.brakeDuration = reducedMotion
            ? 0.08
            : idx === 2 && isHighAnticipation
              ? 0.62
              : 0.38;
        };

        scheduledTimers.push(window.setTimeout(() => triggerBrake(0), stopDelays[0]));
        scheduledTimers.push(
          window.setTimeout(() => {
            triggerBrake(1);
            if (isHighAnticipation) {
              anticipatingReel3 = true;
              onAnticipationChange?.(true);
            }
          }, stopDelays[1])
        );
        scheduledTimers.push(
          window.setTimeout(() => {
            triggerBrake(2);
          }, stopDelays[2])
        );
      },

      abortSpin() {
        clearScheduledTimers();
        waitingAllSettled = false;
        anticipatingReel3 = false;
        reels.forEach((r) => {
          r.phase = 'idle';
          r.velocity = 0;
          r.springVel = 0;
        });
      },
    };

    // Pointer raycasting & tactile lever pull / push-button interaction
    const raycaster = new THREE.Raycaster();
    let pointerNormX = 0;
    let pointerNormY = 0;
    let lastHoverCheck = 0;

    const updateNdc = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerNormX = _pointerNdc.x;
      pointerNormY = _pointerNdc.y;
    };

    const setCursor = (c: string) => {
      if (canvas.style.cursor !== c) canvas.style.cursor = c;
    };

    const onPointerMove = (e: PointerEvent) => {
      updateNdc(e);

      if (leverDragging) {
        const deltaY = Math.max(0, e.clientY - leverDragStartY);
        const pullRad = Math.min(1.34, (deltaY / 135) * 1.34);
        leverAngle = Math.max(leverAngle, pullRad);
        if (!leverDragTriggered && pullRad >= 0.56) {
          leverDragTriggered = true;
          leverDragging = false;
          setCursor('default');
          propsRef.current.onPullSpin(true);
        }
        return;
      }

      const now = performance.now();
      if (now - lastHoverCheck < 35) return;
      lastHoverCheck = now;

      if (!propsRef.current.canSpin) {
        if (leverHovered) {
          leverHovered = false;
          propsRef.current.onLeverHoverChange?.(false);
        }
        buttonHovered = false;
        setCursor('default');
        return;
      }

      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(
        [rig.leverHitMesh, rig.spinButtonMesh],
        false
      );
      const hitObj = hits[0]?.object ?? null;
      const nextLeverHover = hitObj === rig.leverHitMesh;
      const nextBtnHover = hitObj === rig.spinButtonMesh;

      if (nextLeverHover !== leverHovered) {
        leverHovered = nextLeverHover;
        propsRef.current.onLeverHoverChange?.(nextLeverHover);
      }
      buttonHovered = nextBtnHover;

      if (nextLeverHover) setCursor('grab');
      else if (nextBtnHover) setCursor('pointer');
      else setCursor('default');
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!propsRef.current.canSpin) return;
      updateNdc(e);
      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(
        [rig.leverHitMesh, rig.spinButtonMesh],
        false
      );
      const hitObj = hits[0]?.object ?? null;

      if (hitObj === rig.leverHitMesh) {
        leverDragging = true;
        leverDragStartY = e.clientY;
        leverDragTriggered = false;
        canvas.setPointerCapture?.(e.pointerId);
        setCursor('grabbing');
      } else if (hitObj === rig.spinButtonMesh) {
        buttonPressTimer = 0.24;
        propsRef.current.onPullSpin(false);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!leverDragging) return;
      const deltaY = Math.abs(e.clientY - leverDragStartY);
      leverDragging = false;
      try {
        canvas.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
      setCursor(leverHovered ? 'grab' : 'default');

      // A quick click on the lever also pulls it smoothly!
      if (!leverDragTriggered && deltaY < 18 && propsRef.current.canSpin) {
        leverAutoPullTimer = 0.34;
        propsRef.current.onPullSpin(false);
      }
    };

    const onPointerLeave = () => {
      pointerNormX = 0;
      pointerNormY = 0;
      if (!leverDragging) {
        if (leverHovered) {
          leverHovered = false;
          propsRef.current.onLeverHoverChange?.(false);
        }
        buttonHovered = false;
        setCursor('default');
      }
    };

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      webglLostRef.current = true;
      setWebglLost(true);
      if (waitingAllSettled) {
        clearScheduledTimers();
        waitingAllSettled = false;
        anticipatingReel3 = false;
        for (let i = 0; i < 3; i += 1) {
          const r = reels[i];
          r.phase = 'idle';
          r.velocity = 0;
          r.springVel = 0;
          if (!r.stopCallbackFired) {
            r.stopCallbackFired = true;
            activeOnReelStopped?.(i as 0 | 1 | 2, r.targetSymbol);
          }
        }
        const settleCb = activeOnAllSettled;
        activeOnAllSettled = null;
        settleCb?.();
      }
    };
    const onContextRestored = () => {
      webglLostRef.current = false;
      setWebglLost(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    // Responsive sizing
    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(280, Math.floor(rect.height));
      camera.aspect = w / h;
      // Slightly pull camera back on very narrow screens so full cabinet & lever always fit cleanly
      const aspectBoost = camera.aspect < 0.85 ? (0.85 - camera.aspect) * 3.8 : 0;
      baseCamPos.z = 8.25 + aspectBoost;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      needsRenderHint = true;
    };
    syncSize();
    let resizeRafId = 0;
    const resizeObserver = new ResizeObserver(() => {
      if (resizeRafId) return;
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        if (!disposed) syncSize();
      });
    });
    resizeObserver.observe(container);

    // Software WebGL GPU-sync pacing helper
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    let lastTime = performance.now();
    let elapsed = 0;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const curProps = propsRef.current;

      // 1. Subtle interactive camera parallax + micro-shake trauma
      const targetCamX = baseCamPos.x + pointerNormX * 0.24;
      const targetCamY = baseCamPos.y + pointerNormY * 0.14;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 5.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 5.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, baseCamPos.z, 6, dt);

      if (shakeTrauma > 0.001) {
        shakeTrauma = Math.max(0, shakeTrauma - dt * 2.2);
        const s = shakeTrauma * shakeTrauma;
        rig.cabinetGroup.position.x = Math.sin(elapsed * 58) * 0.085 * s;
        rig.cabinetGroup.position.y = Math.cos(elapsed * 47) * 0.03 * s;
      } else {
        rig.cabinetGroup.position.x = 0;
        rig.cabinetGroup.position.y = 0;
      }
      camera.lookAt(camLookAt);

      // 2. Lever spring-damper & auto-pull kinematics
      if (!leverDragging) {
        let targetLever = 0;
        if (leverAutoPullTimer > 0) {
          leverAutoPullTimer = Math.max(0, leverAutoPullTimer - dt);
          targetLever = 1.24;
        } else if (leverHovered && curProps.canSpin) {
          targetLever = 0.08 + Math.sin(elapsed * 5) * 0.025;
        }
        const stiffness = leverAutoPullTimer > 0 ? 135 : 95;
        const damping = leverAutoPullTimer > 0 ? 15 : 11;
        const accel = (targetLever - leverAngle) * stiffness - leverVel * damping;
        leverVel += accel * dt;
        leverAngle += leverVel * dt;
        if (leverAngle < -0.08) {
          leverAngle = -0.08;
          leverVel *= -0.3;
        }
      }
      rig.leverPivot.rotation.x = leverAngle;

      // Highlight ruby knob on hover / pull
      const targetKnobEmissive =
        leverDragging ? 1.15 : leverHovered && curProps.canSpin ? 0.72 : 0.22;
      rig.leverKnobMat.emissiveIntensity = THREE.MathUtils.damp(
        rig.leverKnobMat.emissiveIntensity,
        targetKnobEmissive,
        10,
        dt
      );

      // 3. Physical red SPIN button depression & glow
      if (buttonPressTimer > 0) {
        buttonPressTimer = Math.max(0, buttonPressTimer - dt);
      }
      const btnY = buttonPressTimer > 0 ? 1.97 : 2.01;
      rig.spinButtonMesh.position.y = THREE.MathUtils.damp(
        rig.spinButtonMesh.position.y,
        btnY,
        22,
        dt
      );
      const targetBtnGlow = curProps.canSpin
        ? buttonHovered
          ? 1.15
          : 0.45 + Math.sin(elapsed * 3.2) * 0.14
        : 0.14;
      rig.spinButtonMat.emissiveIntensity = THREE.MathUtils.damp(
        rig.spinButtonMat.emissiveIntensity,
        targetBtnGlow,
        9,
        dt
      );

      // 4. Gold Coin Insert Drop Animation
      if (coinInsertProgress >= 0) {
        coinInsertProgress += dt * 3.4;
        if (coinInsertProgress >= 1) {
          coinInsertProgress = -1;
          rig.insertedCoinMesh.visible = false;
        } else {
          rig.insertedCoinMesh.visible = true;
          const p = easeOutCubic(coinInsertProgress);
          rig.insertedCoinMesh.position.set(1.12, 2.48 - p * 0.48, 1.15);
          rig.insertedCoinMesh.rotation.y = coinInsertProgress * Math.PI * 1.2;
        }
      }

      // 5. Three 3D Cylindrical Reel Drums Kinematics
      for (let i = 0; i < 3; i += 1) {
        const r = reels[i];
        r.phaseElapsed += dt;

        if (r.phase === 'windup') {
          const t = Math.min(1, r.phaseElapsed / 0.11);
          r.angle = r.startAngle - Math.sin(t * Math.PI * 0.5) * 0.24;
          if (t >= 1) {
            r.phase = 'spinning';
            r.phaseElapsed = 0;
          }
        } else if (r.phase === 'spinning') {
          const boost = i === 2 && anticipatingReel3 ? 1.22 : 1;
          r.angle += r.spinSpeed * boost * dt;
        } else if (r.phase === 'braking') {
          const t = Math.min(1, r.phaseElapsed / r.brakeDuration);
          // Slight intentional overshoot past target detent before snapping back in 'settling'
          const overshoot = 0.12;
          const eased = easeOutCubic(t);
          r.angle = THREE.MathUtils.lerp(r.startAngle, r.targetAngle + overshoot, eased);
          if (t >= 1) {
            r.phase = 'settling';
            r.phaseElapsed = 0;
            r.springVel = -2.2;
            shakeTrauma = Math.max(shakeTrauma, i === 2 ? 0.36 : 0.22);

            if (!r.stopCallbackFired) {
              r.stopCallbackFired = true;
              activeOnReelStopped?.(i as 0 | 1 | 2, r.targetSymbol);
              if (i === 2) {
                anticipatingReel3 = false;
              }
            }
          }
        } else if (r.phase === 'settling') {
          const stiffness = 240;
          const damping = 18;
          const acc = (r.targetAngle - r.angle) * stiffness - r.springVel * damping;
          r.springVel += acc * dt;
          r.angle += r.springVel * dt;

          if (
            Math.abs(r.targetAngle - r.angle) < 0.002 &&
            Math.abs(r.springVel) < 0.02
          ) {
            r.angle = r.targetAngle;
            r.springVel = 0;
            r.phase = 'idle';

            if (waitingAllSettled) {
              settledCount += 1;
              if (settledCount >= 3) {
                waitingAllSettled = false;
                // Trigger celebratory 3D coin shower or skull-curse shudder
                if (activeOutcome === 'jackpot') {
                  spawnPayoutCoins(42);
                  shakeTrauma = 0.72;
                } else if (activeOutcome === 'big_win') {
                  spawnPayoutCoins(32);
                  shakeTrauma = 0.52;
                } else if (activeOutcome === 'win') {
                  spawnPayoutCoins(20);
                  shakeTrauma = 0.3;
                } else if (activeOutcome === 'small_win') {
                  spawnPayoutCoins(10);
                } else if (activeOutcome === 'skull_curse') {
                  shakeTrauma = 0.78;
                }
                activeOnAllSettled?.();
              }
            }
          }
        }

        rig.reelMeshes[i].rotation.x = r.angle;

        // Per-reel lighting & border accent feedback
        const isHighlighted = curProps.showOutcome && curProps.highlightedReelIndices.has(i);
        const isSkull = curProps.showOutcome && curProps.outcome === 'skull_curse' && isHighlighted;
        const isJackpot = curProps.showOutcome && curProps.outcome === 'jackpot';
        const isAnticipatingThis = i === 2 && anticipatingReel3;

        const light = rig.reelGlowLights[i];
        const borderMat = rig.reelBorderMats[i];

        if (isAnticipatingThis) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 18);
          light.color.copy(_colGold);
          light.intensity = 2.2 + pulse * 1.8;
          borderMat.emissive.copy(_colGold);
          borderMat.emissiveIntensity = 1.1 + pulse * 0.9;
        } else if (isSkull) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 9);
          light.color.copy(_colEmerald);
          light.intensity = 1.9 + pulse * 1.1;
          borderMat.emissive.copy(_colEmerald);
          borderMat.emissiveIntensity = 0.9 + pulse * 0.7;
        } else if (isJackpot) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 14 + i);
          light.color.copy(_colGold);
          light.intensity = 2.6 + pulse * 1.8;
          borderMat.emissive.copy(_colGold);
          borderMat.emissiveIntensity = 1.4 + pulse * 0.9;
        } else if (isHighlighted) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 8 + i);
          light.color.copy(_colGold);
          light.intensity = 1.85 + pulse * 0.8;
          borderMat.emissive.copy(_colGold);
          borderMat.emissiveIntensity = 0.9 + pulse * 0.45;
        } else {
          light.color.copy(_colWarmWhite);
          light.intensity = THREE.MathUtils.damp(light.intensity, 0.42, 6, dt);
          borderMat.emissive.copy(_colDim);
          borderMat.emissiveIntensity = THREE.MathUtils.damp(
            borderMat.emissiveIntensity,
            0.1,
            6,
            dt
          );
        }
      }

      // 6. Payline & Crown Marquee Chasing Bulbs
      const isWinGlow =
        curProps.showOutcome &&
        (curProps.outcome === 'jackpot' ||
          curProps.outcome === 'big_win' ||
          curProps.outcome === 'win' ||
          curProps.outcome === 'small_win');
      const isCurseGlow = curProps.showOutcome && curProps.outcome === 'skull_curse';

      if (isWinGlow) {
        const p = 0.5 + 0.5 * Math.sin(elapsed * 12);
        rig.paylineMat.color.copy(_colGold);
        rig.paylineMat.emissive.copy(_colGold);
        rig.paylineMat.emissiveIntensity = 1.3 + p * 1.1;
        rig.paylineMat.opacity = 0.72 + p * 0.25;
        rig.marqueeMat.emissiveIntensity = 0.78 + p * 0.42;
      } else if (isCurseGlow) {
        const p = 0.5 + 0.5 * Math.sin(elapsed * 8);
        rig.paylineMat.color.copy(_colEmerald);
        rig.paylineMat.emissive.copy(_colEmerald);
        rig.paylineMat.emissiveIntensity = 1.0 + p * 0.8;
        rig.paylineMat.opacity = 0.65;
        rig.marqueeMat.emissiveIntensity = 0.42;
      } else {
        rig.paylineMat.color.copy(_colGold);
        rig.paylineMat.emissive.copy(_colGold);
        rig.paylineMat.emissiveIntensity = curProps.isSpinning ? 0.85 : 0.4;
        rig.paylineMat.opacity = curProps.isSpinning ? 0.5 : 0.28;
        rig.marqueeMat.emissiveIntensity = curProps.isSpinning ? 1.15 : 0.92;
      }

      // Chasing marquee bulbs along the dwarven crown arch
      const bulbCount = rig.marqueeBulbs.length;
      const chaseSpeed = curProps.outcome === 'jackpot' && curProps.showOutcome
        ? 18
        : curProps.isSpinning
          ? 12
          : 3.5;
      const chasePos = (elapsed * chaseSpeed) % bulbCount;

      for (let b = 0; b < bulbCount; b += 1) {
        const bm = rig.marqueeBulbs[b];
        if (isCurseGlow) {
          const lit = (Math.floor(elapsed * 7) + b) % 2 === 0;
          bm.emissive.copy(lit ? _colEmerald : _colBlack);
          bm.emissiveIntensity = lit ? 1.8 : 0.06;
        } else if (curProps.outcome === 'jackpot' && curProps.showOutcome) {
          const wave = 0.5 + 0.5 * Math.sin(elapsed * 18 - b * 0.8);
          bm.emissive.copy(b % 2 === 0 ? _colGold : _colCrimson);
          bm.emissiveIntensity = 0.45 + wave * 2.1;
        } else if (isWinGlow) {
          const lit = (Math.floor(elapsed * 10) + b) % 2 === 0;
          bm.emissive.copy(_colGold);
          bm.emissiveIntensity = lit ? 2.1 : 0.14;
        } else {
          // Smooth warm chasing wave across the crown
          let dist = Math.abs(b - chasePos);
          if (dist > bulbCount * 0.5) dist = bulbCount - dist;
          const lit = Math.max(0, 1 - dist / 2.4);
          bm.emissive.copy(_colGold);
          bm.emissiveIntensity = 0.08 + lit * 1.95;
        }
      }

      // 7. Physical 3D Payout Coins Shower inside the curved brass tray
      let coinsDirty = false;
      for (let i = 0; i < MAX_PAYOUT_COINS; i += 1) {
        const c = coins[i];
        if (!c.active) continue;
        if (c.delay > 0) {
          c.delay -= dt;
          continue;
        }
        if (!c.settled) {
          c.vel.y -= 14.5 * dt;
          c.pos.x += c.vel.x * dt;
          c.pos.y += c.vel.y * dt;
          c.pos.z += c.vel.z * dt;

          c.rotX += c.spinX * dt;
          c.rotZ += c.spinZ * dt;

          // Tray floor bounce (y ~ 0.62..0.68 stacked slightly by index)
          const floorY = 0.63 + (i % 4) * 0.012;
          if (c.pos.y < floorY) {
            c.pos.y = floorY;
            c.vel.y = -c.vel.y * 0.36;
            c.vel.x *= 0.72;
            c.vel.z *= 0.72;
            c.spinX *= 0.65;
            c.spinZ *= 0.65;
            if (Math.abs(c.vel.y) < 0.28) {
              c.vel.set(0, 0, 0);
              c.rotX = Math.PI * 0.5 * (Math.random() > 0.85 ? 0 : 1);
              c.rotZ = 0;
              c.settled = true;
            }
          }

          // Tray side walls & front lip containment
          if (c.pos.x < -1.05) {
            c.pos.x = -1.05;
            c.vel.x = Math.abs(c.vel.x) * 0.5;
          } else if (c.pos.x > 1.05) {
            c.pos.x = 1.05;
            c.vel.x = -Math.abs(c.vel.x) * 0.5;
          }
          if (c.pos.z > 1.36) {
            c.pos.z = 1.36;
            c.vel.z = -Math.abs(c.vel.z) * 0.45;
          } else if (c.pos.z < 0.96) {
            c.pos.z = 0.96;
            c.vel.z = Math.abs(c.vel.z) * 0.4;
          }

          _dummy.position.copy(c.pos);
          _dummy.rotation.set(c.rotX, c.rotY, c.rotZ);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          rig.payoutCoinsMesh.setMatrixAt(i, _dummy.matrix);
          coinsDirty = true;
        }
      }
      if (coinsDirty) {
        rig.payoutCoinsMesh.instanceMatrix.needsUpdate = true;
      }

      if (needsRenderHint) needsRenderHint = false;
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
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      apiRef.current = null;
      clearScheduledTimers();
      clearFallbackTimers();
      cancelAnimationFrame(frameId);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      scene.environment = null;
      envRT.dispose();
      pool.disposeAll();
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  // Keep REEL_SLOT_ANGLE imported/referenced cleanly if ever needed
  void REEL_SLOT_ANGLE;

  const fallbackReels = props.displayReels ?? (['sword', 'chest', 'potion'] as const);

  return (
    <div className="relative w-full h-full">
      <div ref={mountRef} className="w-full h-full" />
      {webglLost && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#110D14]/94 px-4 text-center">
          <div className="rounded-2xl border border-[#D4A853]/50 bg-[#1B1410] px-5 py-5 shadow-[0_18px_48px_rgba(0,0,0,0.85)]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#E5BC6B] mb-3">
              2D-режим Рунического автомата
            </div>
            <div className="flex items-center justify-center gap-3">
              {fallbackReels.map((symId, idx) => {
                const sym = RUNIC_SLOT_SYMBOL_MAP[symId];
                const highlighted =
                  props.showOutcome && props.highlightedReelIndices.has(idx);
                return (
                  <div
                    key={idx}
                    className={`w-20 h-24 sm:w-24 sm:h-28 rounded-xl border-2 bg-[#0D0A0F] flex flex-col items-center justify-center gap-1.5 px-2 transition-all ${
                      props.isSpinning
                        ? 'border-[#D4A853]/45 animate-pulse'
                        : highlighted
                          ? 'border-[#FBBF24] shadow-[0_0_22px_rgba(251,191,36,0.35)]'
                          : 'border-white/15'
                    }`}
                  >
                    <img
                      src={sym.imageUrl}
                      alt={sym.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover border border-[#D4A853]/45"
                    />
                    <span className="text-[10px] text-[#E8DFCE] truncate max-w-full">
                      {sym.name}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="text-xs text-[#C8BEAA] max-w-sm">
            3D-ускорение недоступно — автомат переключён в облегчённый 2D-режим. Вы можете крутить барабаны кнопкой внизу.
          </p>
        </div>
      )}
    </div>
  );
  })
);
