import React, {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

export type SnezhokLiveEnergyMode = 'calm' | 'lively' | 'shake' | 'burst';

export interface SnezhokLiveSpriteCanvasProps {
  /** Active PNG frame URL currently displayed by the portrait rig. */
  activeFrameUrl: string;
  /** All pre-aligned frame URLs so GPU textures are uploaded once for 0ms swaps. */
  allFrameUrls: readonly string[];
  /** Controls secondary spring-damper physics energy for hair locks and bust breathing/bounce. */
  energyMode: SnezhokLiveEnergyMode;
  /** Increment on state transitions, throws, giggles, or shocks to inject a spring impulse. */
  impulseTrigger: number;
  /** Optional horizontal flip (e.g. mirrored dealer pose). */
  mirrored?: boolean;
  /** Respects user reduced-motion preference (disables live mesh deformation). */
  reducedMotion?: boolean;
  /** Sprite UV framing: 'bust' (waist-up dealer/dice) or 'full_body' (head-to-boots standing). */
  framing?: 'bust' | 'full_body';
  /** Optional smooth WebGL crossfade duration in ms when switching sprite frames (default 0 = instant). */
  crossFadeMs?: number;
  alt: string;
  className?: string;
}

export interface SnezhokLiveSpriteCanvasHandle {
  /** Swap the displayed sprite frame URL directly in WebGL (or fallback img) with zero React re-render. */
  setFrameUrl: (url: string) => void;
  /** Update spring-damper physics energy mode directly with zero React re-render. */
  setEnergyMode: (mode: SnezhokLiveEnergyMode) => void;
  /** Update horizontal flip directly with zero React re-render. */
  setMirrored: (mirrored: boolean) => void;
  /** Update crossfade duration directly with zero React re-render. */
  setCrossFadeMs: (ms: number) => void;
  /** Inject a secondary spring-damper physics impulse into hair & bust motion with zero React re-render. */
  injectImpulse: (strength: number) => void;
}

const decodedSpriteCache = new Map<string, HTMLImageElement>();
const spriteLoadPromises = new Map<string, Promise<HTMLImageElement | null>>();

function preloadAndDecodeSprite(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined' || !url) return Promise.resolve(null);
  const cached = decodedSpriteCache.get(url);
  if (cached) return Promise.resolve(cached);
  const existing = spriteLoadPromises.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (ok && img.naturalWidth > 0 && img.naturalHeight > 0) {
        decodedSpriteCache.set(url, img);
        resolve(img);
      } else {
        spriteLoadPromises.delete(url);
        resolve(null);
      }
    };

    const runDecode = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => finish(true))
          .catch(() => finish(img.complete && img.naturalWidth > 0));
      } else {
        finish(true);
      }
    };

    img.onload = runDecode;
    img.onerror = () => finish(false);
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      runDecode();
    }
  });

  spriteLoadPromises.set(url, promise);
  return promise;
}

/** Preloads and decodes all sprite URLs into the shared GPU-ready image cache. */
export function preloadSnezhokSprites(urls: readonly string[]): void {
  const unique = new Set(urls);
  unique.forEach((url) => {
    void preloadAndDecodeSprite(url);
  });
}

const GRID_COLS = 28;
const GRID_ROWS = 36;

const VERT_SHADER_SRC = `
attribute vec2 a_uv;
varying vec2 v_uv;

uniform vec2 u_fitScale;
uniform float u_mirrored;
uniform float u_hairLeft;
uniform float u_hairRight;
uniform float u_hairLift;
uniform float u_bustY;
uniform float u_bustX;
uniform float u_bustBreath;

void main() {
  // uv in unmirrored sprite space: (0,0) top-left -> (1,1) bottom-right
  vec2 uv = a_uv;
  v_uv = uv;

  // Keep Snezhok's face, eyes, and smile rock-steady while hair & bust animate cleanly
  vec2 faceDelta = (uv - vec2(0.54, 0.335)) / vec2(0.135, 0.105);
  float faceProtect = smoothstep(0.62, 1.18, length(faceDelta));

  // Left hair locks & red hair ribbon
  vec2 lhDelta = (uv - vec2(0.275, 0.315)) / vec2(0.145, 0.14);
  float wLeftHair = exp(-dot(lhDelta, lhDelta)) * faceProtect;
  float leftTipWeight = smoothstep(0.15, 0.42, uv.y);

  // Right hair locks
  vec2 rhDelta = (uv - vec2(0.73, 0.32)) / vec2(0.12, 0.13);
  float wRightHair = exp(-dot(rhDelta, rhDelta)) * faceProtect;
  float rightTipWeight = smoothstep(0.16, 0.42, uv.y);

  // Front bangs & upper headdress lace
  vec2 bangDelta = (uv - vec2(0.52, 0.16)) / vec2(0.21, 0.082);
  float wBangs = exp(-dot(bangDelta, bangDelta)) * smoothstep(0.265, 0.16, uv.y);

  // Maid ruffled bust & crimson bodice bow region (soft Gaussian, zero hard seams)
  vec2 bustRel = uv - vec2(0.46, 0.602);
  vec2 bustNorm = bustRel / vec2(0.15, 0.074);
  float wBust = exp(-dot(bustNorm, bustNorm));

  vec2 disp = vec2(0.0);

  // Flowing hair sway & gentle flutter
  disp.x += wLeftHair * (u_hairLeft * (0.55 + 0.45 * leftTipWeight));
  disp.y += wLeftHair * (u_hairLift * 0.6 + abs(u_hairLeft) * 0.22);

  disp.x += wRightHair * (u_hairRight * (0.55 + 0.45 * rightTipWeight));
  disp.y += wRightHair * (u_hairLift * 0.55 + abs(u_hairRight) * 0.2);

  disp.x += wBangs * (u_hairLeft * 0.42);
  disp.y += wBangs * (u_hairLift * 0.45);

  // Soft elastic bust breathing & spring-damper bounce
  disp.y += wBust * u_bustY;
  disp.x += wBust * u_bustX;
  disp.x += bustRel.x * wBust * u_bustBreath * 0.28;
  disp.y += bustRel.y * wBust * u_bustBreath * 0.36;

  vec2 warpedUv = uv + disp;
  float xCoord = mix(warpedUv.x, 1.0 - warpedUv.x, u_mirrored);

  // Map sprite [0..1]x[0..1] into aspect-correct bottom-anchored NDC [-1..1]
  float ndcX = (xCoord * 2.0 - 1.0) * u_fitScale.x;
  float ndcY = -1.0 + (1.0 - warpedUv.y) * 2.0 * u_fitScale.y;

  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
}
`;

const VERT_SHADER_FULL_BODY_SRC = `
attribute vec2 a_uv;
varying vec2 v_uv;

uniform vec2 u_fitScale;
uniform float u_mirrored;
uniform float u_hairLeft;
uniform float u_hairRight;
uniform float u_hairLift;
uniform float u_bustY;
uniform float u_bustX;
uniform float u_bustBreath;

void main() {
  vec2 uv = a_uv;
  v_uv = uv;

  // Keep face & eyes steady in full-body framing (head sits in y ~ [0.02..0.25])
  vec2 faceDelta = (uv - vec2(0.55, 0.175)) / vec2(0.145, 0.055);
  float faceProtect = smoothstep(0.62, 1.18, length(faceDelta));

  // Left & right fluffy white bob hair locks
  vec2 lhDelta = (uv - vec2(0.32, 0.165)) / vec2(0.15, 0.072);
  float wLeftHair = exp(-dot(lhDelta, lhDelta)) * faceProtect;

  vec2 rhDelta = (uv - vec2(0.70, 0.17)) / vec2(0.12, 0.068);
  float wRightHair = exp(-dot(rhDelta, rhDelta)) * faceProtect;

  vec2 bangDelta = (uv - vec2(0.51, 0.085)) / vec2(0.21, 0.042);
  float wBangs = exp(-dot(bangDelta, bangDelta)) * smoothstep(0.14, 0.08, uv.y);

  // Maid ruffled bodice / bust (around x ~ 0.54, y ~ 0.355)
  vec2 bustRel = uv - vec2(0.54, 0.355);
  vec2 bustNorm = bustRel / vec2(0.15, 0.045);
  float wBust = exp(-dot(bustNorm, bustNorm));

  // Flared maid skirt hem gentle sway (around y ~ 0.59, keeping boots anchored at bottom)
  vec2 skirtDelta = (uv - vec2(0.49, 0.59)) / vec2(0.38, 0.09);
  float wSkirt = exp(-dot(skirtDelta, skirtDelta)) * smoothstep(0.73, 0.62, uv.y);

  vec2 disp = vec2(0.0);

  disp.x += wLeftHair * (u_hairLeft * 0.85);
  disp.y += wLeftHair * (u_hairLift * 0.32 + abs(u_hairLeft) * 0.12);

  disp.x += wRightHair * (u_hairRight * 0.85);
  disp.y += wRightHair * (u_hairLift * 0.30 + abs(u_hairRight) * 0.12);

  disp.x += wBangs * (u_hairLeft * 0.4);
  disp.y += wBangs * (u_hairLift * 0.22);

  disp.y += wBust * (u_bustY * 0.55);
  disp.x += wBust * (u_bustX * 0.7);
  disp.x += bustRel.x * wBust * u_bustBreath * 0.25;
  disp.y += bustRel.y * wBust * u_bustBreath * 0.25;

  // Subtle ribbon/skirt rustle coupled to hair breeze
  disp.x += wSkirt * (u_hairLeft * 0.45);
  disp.y += wSkirt * (u_hairLift * 0.14);

  vec2 warpedUv = uv + disp;
  float xCoord = mix(warpedUv.x, 1.0 - warpedUv.x, u_mirrored);

  float ndcX = (xCoord * 2.0 - 1.0) * u_fitScale.x;
  float ndcY = -1.0 + (1.0 - warpedUv.y) * 2.0 * u_fitScale.y;

  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
}
`;

const FRAG_SHADER_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform sampler2D u_texPrev;
uniform float u_mix;

void main() {
  vec4 curTex = texture2D(u_tex, v_uv);
  vec4 prevTex = texture2D(u_texPrev, v_uv);

  vec4 curPremul = vec4(curTex.rgb * curTex.a, curTex.a);
  vec4 prevPremul = vec4(prevTex.rgb * prevTex.a, prevTex.a);
  vec4 blended = mix(prevPremul, curPremul, clamp(u_mix, 0.0, 1.0));

  if (blended.a < 0.01) discard;

  vec3 rgb = (blended.rgb / max(blended.a, 0.0001)) * 0.97;
  vec3 warm = vec3(
    dot(rgb, vec3(0.393, 0.769, 0.189)),
    dot(rgb, vec3(0.349, 0.686, 0.168)),
    dot(rgb, vec3(0.272, 0.534, 0.131))
  );
  rgb = mix(rgb, warm, 0.08);
  rgb = clamp((rgb - 0.5) * 1.03 + 0.5, 0.0, 1.0);

  gl_FragColor = vec4(rgb * blended.a, blended.a);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function buildGridGeometry(): { uvs: Float32Array; indices: Uint16Array } {
  const vertCount = (GRID_COLS + 1) * (GRID_ROWS + 1);
  const uvs = new Float32Array(vertCount * 2);
  let vi = 0;
  for (let r = 0; r <= GRID_ROWS; r += 1) {
    const v = r / GRID_ROWS;
    for (let c = 0; c <= GRID_COLS; c += 1) {
      const u = c / GRID_COLS;
      uvs[vi++] = u;
      uvs[vi++] = v;
    }
  }

  const indices = new Uint16Array(GRID_COLS * GRID_ROWS * 6);
  let ii = 0;
  const stride = GRID_COLS + 1;
  for (let r = 0; r < GRID_ROWS; r += 1) {
    for (let c = 0; c < GRID_COLS; c += 1) {
      const i0 = r * stride + c;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;
      indices[ii++] = i0;
      indices[ii++] = i2;
      indices[ii++] = i1;
      indices[ii++] = i1;
      indices[ii++] = i2;
      indices[ii++] = i3;
    }
  }
  return { uvs, indices };
}

/**
 * Live2D-style lightweight WebGL mesh-warped sprite renderer for Snezhok.
 * Smoothly animates her side hair locks, bangs, and maid bodice/bust with
 * spring-damper secondary motion and zero double-outline ghosting.
 */
export const SnezhokLiveSpriteCanvas = memo(
  forwardRef<SnezhokLiveSpriteCanvasHandle, SnezhokLiveSpriteCanvasProps>(
    function SnezhokLiveSpriteCanvas(
      {
        activeFrameUrl,
        allFrameUrls,
        energyMode,
        impulseTrigger,
        mirrored = false,
        reducedMotion = false,
        framing = 'bust',
        crossFadeMs = 0,
        alt,
        className = '',
      },
      ref
    ) {
      const containerRef = useRef<HTMLDivElement | null>(null);
      const canvasRef = useRef<HTMLCanvasElement | null>(null);
      const fallbackImgRef = useRef<HTMLImageElement | null>(null);
      const webglReadyRef = useRef<boolean>(false);
      const [webglFailed, setWebglFailed] = useState<boolean>(false);

      const liveStateRef = useRef({
        activeFrameUrl,
        energyMode,
        mirrored,
        crossFadeMs,
      });
      const prevActiveFrameUrlPropRef = useRef(activeFrameUrl);

      useEffect(() => {
        if (prevActiveFrameUrlPropRef.current !== activeFrameUrl) {
          prevActiveFrameUrlPropRef.current = activeFrameUrl;
          liveStateRef.current.activeFrameUrl = activeFrameUrl;
          if (
            fallbackImgRef.current &&
            fallbackImgRef.current.getAttribute('src') !== activeFrameUrl
          ) {
            fallbackImgRef.current.src = activeFrameUrl;
          }
        }
        liveStateRef.current.energyMode = energyMode;
        liveStateRef.current.mirrored = mirrored;
        liveStateRef.current.crossFadeMs = crossFadeMs;
      }, [activeFrameUrl, energyMode, mirrored, crossFadeMs]);

      // Physics impulse hook called whenever impulseTrigger or energyMode spikes
      const injectImpulseRef = useRef<((strength: number) => void) | null>(null);

      useImperativeHandle(
        ref,
        () => ({
          setFrameUrl: (url: string) => {
            if (!url) return;
            liveStateRef.current.activeFrameUrl = url;
            if (
              fallbackImgRef.current &&
              fallbackImgRef.current.getAttribute('src') !== url
            ) {
              fallbackImgRef.current.src = url;
            }
          },
          setEnergyMode: (mode: SnezhokLiveEnergyMode) => {
            liveStateRef.current.energyMode = mode;
          },
          setMirrored: (nextMirrored: boolean) => {
            liveStateRef.current.mirrored = nextMirrored;
            if (fallbackImgRef.current) {
              fallbackImgRef.current.style.transform = nextMirrored ? 'scaleX(-1)' : '';
            }
          },
          setCrossFadeMs: (ms: number) => {
            liveStateRef.current.crossFadeMs = ms;
          },
          injectImpulse: (strength: number) => {
            injectImpulseRef.current?.(strength);
          },
        }),
        []
      );
  const prevImpulseRef = useRef<number>(impulseTrigger);
  const prevEnergyRef = useRef<SnezhokLiveEnergyMode>(energyMode);

  useEffect(() => {
    const impulseChanged = prevImpulseRef.current !== impulseTrigger;
    const energyChanged = prevEnergyRef.current !== energyMode;
    prevImpulseRef.current = impulseTrigger;
    prevEnergyRef.current = energyMode;

    if (!impulseChanged && !energyChanged) return;
    if (energyMode === 'burst') {
      injectImpulseRef.current?.(1.35);
    } else if (energyMode === 'shake') {
      injectImpulseRef.current?.(0.9);
    } else if (impulseChanged) {
      injectImpulseRef.current?.(0.55);
    }
  }, [energyMode, impulseTrigger]);

  // Stable key for frame URL set so we only re-init WebGL if the sprite sheet changes
  const frameUrlsKey = allFrameUrls.join('|');

  useEffect(() => {
    const syncCanvasDisplay = (showCanvas: boolean) => {
      webglReadyRef.current = showCanvas;
      if (canvasRef.current) {
        canvasRef.current.style.opacity = showCanvas ? '1' : '0';
      }
      if (fallbackImgRef.current) {
        fallbackImgRef.current.style.opacity = showCanvas ? '0' : '1';
      }
    };

    if (reducedMotion) {
      syncCanvasDisplay(false);
      return;
    }

    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'default',
    });
    if (!gl) {
      setWebglFailed(true);
      return;
    }

    const vertSrc = framing === 'full_body' ? VERT_SHADER_FULL_BODY_SRC : VERT_SHADER_SRC;
    const vertShader = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const fragShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER_SRC);
    if (!vertShader || !fragShader) {
      if (vertShader) gl.deleteShader(vertShader);
      if (fragShader) gl.deleteShader(fragShader);
      setWebglFailed(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vertShader);
      gl.deleteShader(fragShader);
      setWebglFailed(true);
      return;
    }

    gl.attachShader(program, vertShader);
    gl.attachShader(program, fragShader);
    gl.linkProgram(program);
    gl.deleteShader(vertShader);
    gl.deleteShader(fragShader);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      setWebglFailed(true);
      return;
    }

    gl.useProgram(program);

    const { uvs, indices } = buildGridGeometry();
    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    const aUvLoc = gl.getAttribLocation(program, 'a_uv');
    gl.enableVertexAttribArray(aUvLoc);
    gl.vertexAttribPointer(aUvLoc, 2, gl.FLOAT, false, 0, 0);

    const uTexLoc = gl.getUniformLocation(program, 'u_tex');
    const uTexPrevLoc = gl.getUniformLocation(program, 'u_texPrev');
    const uMixLoc = gl.getUniformLocation(program, 'u_mix');
    const uFitScaleLoc = gl.getUniformLocation(program, 'u_fitScale');
    const uMirroredLoc = gl.getUniformLocation(program, 'u_mirrored');
    const uHairLeftLoc = gl.getUniformLocation(program, 'u_hairLeft');
    const uHairRightLoc = gl.getUniformLocation(program, 'u_hairRight');
    const uHairLiftLoc = gl.getUniformLocation(program, 'u_hairLift');
    const uBustYLoc = gl.getUniformLocation(program, 'u_bustY');
    const uBustXLoc = gl.getUniformLocation(program, 'u_bustX');
    const uBustBreathLoc = gl.getUniformLocation(program, 'u_bustBreath');

    gl.uniform1i(uTexLoc, 0);
    gl.uniform1i(uTexPrevLoc, 1);
    gl.uniform1f(uMixLoc, 1.0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    let disposed = false;
    let spriteAspect = 896 / 1200;
    const textures = new Map<string, WebGLTexture>();
    let firstTextureLoaded = false;

    const uploadDecodedImage = (url: string, img: HTMLImageElement) => {
      if (disposed || gl.isContextLost() || textures.has(url)) return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        spriteAspect = img.naturalWidth / img.naturalHeight;
      }
      const tex = gl.createTexture();
      if (!tex) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      textures.set(url, tex);
      if (!firstTextureLoaded) {
        firstTextureLoaded = true;
        // Toggle visibility directly on DOM refs — zero setState inside img.onload / decode!
        syncCanvasDisplay(true);
      }
    };

    const uniqueUrls = Array.from(new Set(allFrameUrls));
    uniqueUrls.forEach((url) => {
      const cached = decodedSpriteCache.get(url);
      if (cached) {
        uploadDecodedImage(url, cached);
      } else {
        void preloadAndDecodeSprite(url).then((img) => {
          if (img) uploadDecodedImage(url, img);
        });
      }
    });

    let canvasW = 240;
    let canvasH = 320;
    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(64, Math.round(rect.width * dpr));
      const h = Math.max(64, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      canvasW = w;
      canvasH = h;
      gl.viewport(0, 0, w, h);
    };
    syncSize();

    let resizeRafId = 0;
    const scheduleSyncSize = () => {
      if (resizeRafId) return;
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        if (!disposed) syncSize();
      });
    };
    const resizeObserver = new ResizeObserver(scheduleSyncSize);
    resizeObserver.observe(container);

    // 2nd-order spring-damper physics state for bust & hair secondary motion
    let bustY = 0;
    let bustVelY = 0;
    let bustX = 0;
    let bustVelX = 0;
    let hairSway = 0;
    let hairVel = 0;

    injectImpulseRef.current = (strength: number) => {
      bustVelY += 0.28 * strength;
      bustVelX += (Math.random() > 0.5 ? 1 : -1) * 0.08 * strength;
      hairVel += (Math.random() > 0.5 ? 1 : -1) * 0.24 * strength;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      syncCanvasDisplay(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    let rafId = 0;
    let lastTime = performance.now();
    let displayedUrl: string | null = null;
    let prevUrl: string | null = null;
    let prevMirrored: boolean | null = null;
    let fadeStartMs = 0;

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.045, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;
      const t = now * 0.001;

      const {
        activeFrameUrl: frameUrl,
        energyMode: mode,
        mirrored: isMirrored,
        crossFadeMs: fadeMs,
      } = liveStateRef.current;

      // Target rhythmic drivers depending on Snezhok's current animation state
      const breathFreq = mode === 'shake' ? 5.8 : mode === 'lively' ? 3.2 : 2.25;
      const breathWave = Math.sin(t * breathFreq);
      const breathSecondary = Math.sin(t * breathFreq - 0.55);

      let targetBustY = breathSecondary * 0.011;
      let targetBustX = Math.sin(t * 1.4) * 0.003;
      let bustBreathAmp = 0.042 + breathWave * 0.036;
      let targetHair = Math.sin(t * 1.85) * 0.014 + Math.sin(t * 3.1) * 0.005;

      if (mode === 'lively') {
        targetBustY = breathSecondary * 0.015;
        bustBreathAmp = 0.052 + breathWave * 0.046;
        targetHair = Math.sin(t * 2.6) * 0.019 + Math.cos(t * 4.4) * 0.007;
      } else if (mode === 'shake') {
        // Energetic dice-cup shake bounce & lively hair whip
        targetBustY = Math.sin(t * 18.5) * 0.028;
        targetBustX = Math.cos(t * 18.5) * 0.011;
        bustBreathAmp = 0.065 + Math.sin(t * 18.5 - 0.5) * 0.055;
        targetHair = Math.sin(t * 18.5 - 0.85) * 0.034;
      } else if (mode === 'burst') {
        targetBustY = breathSecondary * 0.017;
        bustBreathAmp = 0.06 + breathWave * 0.052;
        targetHair = Math.sin(t * 2.9) * 0.022;
      }

      // Integrate 2nd-order damped springs (stiffness & soft elastic follow-through)
      const kBust = 135;
      const cBust = 7.6;
      const accBustY = (targetBustY - bustY) * kBust - bustVelY * cBust;
      bustVelY += accBustY * dt;
      bustY = Math.max(-0.042, Math.min(0.042, bustY + bustVelY * dt));

      const accBustX = (targetBustX - bustX) * 110 - bustVelX * 8.4;
      bustVelX += accBustX * dt;
      bustX = Math.max(-0.022, Math.min(0.022, bustX + bustVelX * dt));

      const kHair = 56;
      const cHair = 5.2;
      const accHair = (targetHair - hairSway) * kHair - hairVel * cHair;
      hairVel += accHair * dt;
      hairSway = Math.max(-0.048, Math.min(0.048, hairSway + hairVel * dt));

      const hairLeft = hairSway + Math.sin(t * 2.5 + 0.4) * 0.004;
      const hairRight = hairSway * 0.92 + Math.sin(t * 2.35 - 0.7) * 0.005;
      const hairLift = -Math.sin(t * breathFreq - 0.35) * 0.007 - bustY * 0.25;

      const tex = textures.get(frameUrl) ?? textures.values().next().value;
      if (tex) {
        if (displayedUrl !== frameUrl) {
          const mirrorChanged = prevMirrored !== null && prevMirrored !== isMirrored;
          if (
            fadeMs > 0 &&
            displayedUrl &&
            textures.has(displayedUrl) &&
            !mirrorChanged
          ) {
            prevUrl = displayedUrl;
            fadeStartMs = now;
          } else {
            prevUrl = null;
          }
          displayedUrl = frameUrl;
        }
        prevMirrored = isMirrored;

        let mixFactor = 1.0;
        let prevTex = tex;
        if (fadeMs > 0 && prevUrl && prevUrl !== displayedUrl) {
          const loadedPrev = textures.get(prevUrl);
          if (loadedPrev) {
            const rawProgress = Math.min(1, Math.max(0, (now - fadeStartMs) / fadeMs));
            mixFactor = rawProgress * rawProgress * (3 - 2 * rawProgress);
            prevTex = loadedPrev;
            if (rawProgress >= 1) {
              prevUrl = null;
            }
          } else {
            prevUrl = null;
          }
        }

        const viewAspect = canvasW / Math.max(1, canvasH);
        let fitX = 1;
        let fitY = 1;
        if (viewAspect > spriteAspect) {
          fitX = spriteAspect / viewAspect;
        } else {
          fitY = viewAspect / spriteAspect;
        }

        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, prevTex);
        gl.uniform1f(uMixLoc, mixFactor);
        gl.uniform2f(uFitScaleLoc, fitX, fitY);
        gl.uniform1f(uMirroredLoc, isMirrored ? 1.0 : 0.0);
        gl.uniform1f(uHairLeftLoc, hairLeft);
        gl.uniform1f(uHairRightLoc, hairRight);
        gl.uniform1f(uHairLiftLoc, hairLift);
        gl.uniform1f(uBustYLoc, bustY);
        gl.uniform1f(uBustXLoc, bustX);
        gl.uniform1f(uBustBreathLoc, bustBreathAmp);

        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      injectImpulseRef.current = null;
      cancelAnimationFrame(rafId);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      resizeObserver.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (!gl.isContextLost()) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        textures.forEach((tex) => gl.deleteTexture(tex));
        if (uvBuf) gl.deleteBuffer(uvBuf);
        if (idxBuf) gl.deleteBuffer(idxBuf);
        gl.deleteProgram(program);
      }
      textures.clear();
    };
  }, [frameUrlsKey, framing, reducedMotion]);

  const showFallbackImmediately = reducedMotion || webglFailed;

  return (
    <div ref={containerRef} className={`relative w-full h-full ${className}`}>
      {/* Live2D-style WebGL mesh canvas (opacity toggled directly on DOM ref — zero setState on load!) */}
      {!showFallbackImmediately && (
        <canvas
          ref={canvasRef}
          aria-label={alt}
          role="img"
          style={{ opacity: webglReadyRef.current ? 1 : 0 }}
          className="absolute inset-0 w-full h-full pointer-events-none drop-shadow-[0_14px_26px_rgba(0,0,0,0.85)]"
        />
      )}

      {/* Fallback crisp pixel-art image shown while WebGL warms up or under reduced motion */}
      <img
        ref={fallbackImgRef}
        src={liveStateRef.current.activeFrameUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        draggable={false}
        style={{
          imageRendering: 'pixelated',
          transform: mirrored ? 'scaleX(-1)' : undefined,
          opacity: !showFallbackImmediately && webglReadyRef.current ? 0 : 1,
        }}
        className="absolute inset-0 w-full h-full object-contain object-bottom pointer-events-none drop-shadow-[0_14px_26px_rgba(0,0,0,0.85)] brightness-[0.96] contrast-[1.03] saturate-[0.96] sepia-[0.08]"
      />
    </div>
  );
    }
  )
);
