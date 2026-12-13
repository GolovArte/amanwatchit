import { useEffect, useRef, useState } from 'react';

interface EarnWaterIntroProps {
  imageUrl: string;
  /** Fired right as the artwork starts receding into the background so the UI can manifest in front. */
  onRevealUi: () => void;
  /** Fired when the water waves have fully settled into the static page backdrop. */
  onComplete: () => void;
}

const VERTEX_SHADER_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER_SRC = `
  precision highp float;

  uniform sampler2D u_tex;
  uniform vec2 u_res;
  uniform vec2 u_imgSize;
  uniform float u_time;
  uniform float u_recede;
  uniform float u_zoom;

  varying vec2 v_uv;

  // Exact CSS object-contain + object-center UV mapping
  vec2 containUv(vec2 screenUv, vec2 res, vec2 imgSize) {
    float viewAspect = res.x / max(res.y, 1.0);
    float imgAspect = imgSize.x / max(imgSize.y, 1.0);
    // Flip Y so sy=0 is top of screen, sy=1 is bottom
    float sx = screenUv.x;
    float sy = 1.0 - screenUv.y;

    if (viewAspect > imgAspect) {
      float drawW = imgAspect / viewAspect;
      float leftOffset = (1.0 - drawW) * 0.5;
      return vec2((sx - leftOffset) / drawW, sy);
    } else {
      float drawH = viewAspect / imgAspect;
      float topOffset = (1.0 - drawH) * 0.5;
      return vec2(sx, (sy - topOffset) / drawH);
    }
  }

  // Evaluates a concentric damped liquid wave ring (returns vec2(slope, crest))
  vec2 waveRing(float dist, float t, float startT, float speed, float freq, float width, float amp) {
    float localT = t - startT;
    if (localT <= 0.0) return vec2(0.0);
    float radius = localT * speed;
    float delta = dist - radius;
    float env = exp(-(delta * delta) / (width * width));
    float timeDecay = exp(-localT * 1.15);
    float fadeIn = smoothstep(0.0, 0.12, localT);
    float strength = env * timeDecay * fadeIn * amp;
    float phase = delta * freq;
    float slope = cos(phase) * strength;
    float crest = max(0.0, sin(phase)) * strength;
    return vec2(slope, crest);
  }

  void main() {
    float aspect = u_res.x / max(u_res.y, 1.0);

    // Subtle zoom-out as the foreground artwork recedes back into the page background
    vec2 zoomedScreenUv = (v_uv - 0.5) / u_zoom + 0.5;

    // Aspect-corrected vector from ripple origin near the artwork focal point
    vec2 origin = vec2(0.5, 0.56);
    vec2 diff = zoomedScreenUv - origin;
    vec2 aspectDiff = vec2(diff.x * aspect, diff.y);
    float dist = length(aspectDiff);
    vec2 dir = dist > 0.0001 ? normalize(aspectDiff) : vec2(0.0);

    // Three staggered concentric water wave trains radiating outward
    vec2 w1 = waveRing(dist, u_time, 0.28, 0.78, 34.0, 0.145, 1.0);
    vec2 w2 = waveRing(dist, u_time, 0.54, 0.70, 28.0, 0.175, 0.78);
    vec2 w3 = waveRing(dist, u_time, 0.84, 0.62, 24.0, 0.21, 0.52);

    // Soft organic liquid cross-swell across the water surface during waves
    float waveEnvelope = smoothstep(0.24, 0.55, u_time) * (1.0 - smoothstep(1.55, 2.25, u_time));
    float swellX = sin(zoomedScreenUv.y * 14.0 - u_time * 5.2 + dist * 9.0) * 0.0042 * waveEnvelope;
    float swellY = cos(zoomedScreenUv.x * 12.0 - u_time * 4.6 + dist * 8.0) * 0.0042 * waveEnvelope;

    float totalSlope = w1.x + w2.x + w3.x;
    float totalCrest = w1.y + w2.y + w3.y;

    // Physical refraction offset in screen space (aspect-compensated)
    vec2 refractOffset = vec2(dir.x / aspect, dir.y) * totalSlope * 0.024 + vec2(swellX, swellY);

    // Subtle chromatic aquatic dispersion along strong wave crests
    vec3 cinemaBg = vec3(11.0 / 255.0, 11.0 / 255.0, 14.0 / 255.0);
    vec2 caOffset = refractOffset * 0.14;
    vec2 rawUvR = containUv(zoomedScreenUv + refractOffset + caOffset, u_res, u_imgSize);
    vec2 rawUvG = containUv(zoomedScreenUv + refractOffset, u_res, u_imgSize);
    vec2 rawUvB = containUv(zoomedScreenUv + refractOffset - caOffset, u_res, u_imgSize);

    vec3 col = vec3(1.0);
    if (rawUvG.x >= 0.0 && rawUvG.x <= 1.0 && rawUvG.y >= 0.0 && rawUvG.y <= 1.0) {
      vec2 uvR = clamp(rawUvR, 0.001, 0.999);
      vec2 uvG = clamp(rawUvG, 0.001, 0.999);
      vec2 uvB = clamp(rawUvB, 0.001, 0.999);

      col = vec3(
        texture2D(u_tex, uvR).r,
        texture2D(u_tex, uvG).g,
        texture2D(u_tex, uvB).b
      );

      // Shimmering glossy specular highlights & cool-gold water caustics on wave crests
      float spec = pow(clamp(totalCrest * 1.15, 0.0, 1.0), 1.65);
      vec3 waterGlint = mix(vec3(0.76, 0.92, 1.0), vec3(0.98, 0.88, 0.66), 0.35);
      col += waterGlint * spec * 0.34;

      // Gentle liquid shadow in wave troughs for depth
      float trough = max(0.0, -totalSlope) * 0.16;
      col *= (1.0 - trough);
    }

    // Smoothly transition from vivid foreground artwork into the exact resting page backdrop

    // 1. Resting image opacity-50 over #0B0B0E
    vec3 dimmedImg = mix(cinemaBg, col, mix(1.0, 0.5, u_recede));

    // 2. Vertical atmospheric gradient scrim (from #0B0B0E/70 -> /48 -> /85)
    float sy = 1.0 - v_uv.y;
    float gradAlpha = sy < 0.5
      ? mix(0.70, 0.48, sy * 2.0)
      : mix(0.48, 0.85, (sy - 0.5) * 2.0);
    dimmedImg = mix(dimmedImg, cinemaBg, gradAlpha * u_recede);

    // 3. Radial cinema vignette (transparent 22% -> rgba(11,11,14,0.68) 100%)
    float vigDist = length((v_uv - 0.5) * 2.0);
    float vigAlpha = smoothstep(0.22, 1.0, vigDist) * 0.68;
    dimmedImg = mix(dimmedImg, cinemaBg, vigAlpha * u_recede);

    gl_FragColor = vec4(dimmedImg, 1.0);
  }
`;

const REVEAL_UI_MS = 1120;
const RECEDE_START_MS = 960;
const RECEDE_END_MS = 2060;
const TOTAL_DURATION_MS = 2320;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function easeOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - (1 - u) * (1 - u) * (1 - u);
}

function easeInOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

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

/**
 * Full-viewport liquid water-wave entrance for the «Заработать» page:
 * starts with the page artwork vividly on the foreground, sends luminous water
 * ripples across the image, then smoothly recedes into the background layer while
 * the page interface manifests cleanly on top.
 */
export function EarnWaterIntro({ imageUrl, onRevealUi, onComplete }: EarnWaterIntroProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onRevealRef = useRef(onRevealUi);
  const onCompleteRef = useRef(onComplete);

  const [inBackgroundLayer, setInBackgroundLayer] = useState(false);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    onRevealRef.current = onRevealUi;
    onCompleteRef.current = onComplete;
  }, [onRevealUi, onComplete]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onRevealRef.current();
      onCompleteRef.current();
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let safetyTimer = 0;
    let glCleanup: (() => void) | null = null;

    const start2DFallback = (img: HTMLImageElement | null) => {
      setFallbackActive(true);
      const canvas = canvasRef.current;
      if (!canvas) {
        onRevealRef.current();
        onCompleteRef.current();
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        onRevealRef.current();
        onCompleteRef.current();
        return;
      }

      const startTime = performance.now();
      let revealed = false;

      const stepFallback = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startTime;
        const t = elapsed / 1000;

        if (!revealed && elapsed >= REVEAL_UI_MS) {
          revealed = true;
          setInBackgroundLayer(true);
          onRevealRef.current();
        }

        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }

        const recede = easeInOutCubic((elapsed - RECEDE_START_MS) / (RECEDE_END_MS - RECEDE_START_MS));
        const zoom = 1.07 - 0.07 * easeOutCubic(recede);

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);

        if (img && img.naturalWidth > 0) {
          const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight) * zoom;
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          const dx = (w - dw) * 0.5;
          const dy = (h - dh) * 0.5;

          ctx.drawImage(img, dx, dy, dw, dh);
        }

        if (recede > 0) {
          ctx.fillStyle = `rgba(11, 11, 14, ${(0.5 * recede).toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        }

        // Expanding luminous water ripple rings
        const cx = w * 0.5;
        const cy = h * 0.44;
        const maxR = Math.hypot(w, h) * 0.72;
        [0.28, 0.56, 0.86].forEach((startSec, idx) => {
          const lt = t - startSec;
          if (lt <= 0) return;
          const progress = clamp(lt / 1.35, 0, 1);
          const radius = progress * maxR;
          const alpha = (1 - progress) * Math.sin(clamp(progress * 3, 0, 1) * Math.PI * 0.5) * (0.48 - idx * 0.1);
          if (alpha <= 0.01) return;

          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(198, 232, 255, ${alpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(1.5, (1 - progress) * 16);
          ctx.stroke();
        });

        // Dimming scrim matching resting backdrop
        if (recede > 0) {
          const grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, `rgba(11, 11, 14, ${(0.7 * recede).toFixed(3)})`);
          grad.addColorStop(0.5, `rgba(11, 11, 14, ${(0.48 * recede).toFixed(3)})`);
          grad.addColorStop(1, `rgba(11, 11, 14, ${(0.85 * recede).toFixed(3)})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        }

        ctx.restore();

        if (wrapperRef.current) {
          const fadeOut = clamp((elapsed - 2000) / (TOTAL_DURATION_MS - 2000), 0, 1);
          wrapperRef.current.style.opacity = String(1 - fadeOut);
        }

        if (elapsed < TOTAL_DURATION_MS) {
          rafId = requestAnimationFrame(stepFallback);
        } else {
          onCompleteRef.current();
        }
      };

      rafId = requestAnimationFrame(stepFallback);
    };

    const startWebGL = (img: HTMLImageElement) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        onRevealRef.current();
        onCompleteRef.current();
        return;
      }

      const gl = canvas.getContext('webgl', {
        alpha: false,
        antialias: true,
        premultipliedAlpha: false,
      });
      if (!gl) {
        start2DFallback(img);
        return;
      }

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        start2DFallback(img);
        return;
      }

      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        start2DFallback(img);
        return;
      }

      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        start2DFallback(img);
        return;
      }

      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

      const posLoc = gl.getAttribLocation(program, 'a_pos');
      const uRes = gl.getUniformLocation(program, 'u_res');
      const uImgSize = gl.getUniformLocation(program, 'u_imgSize');
      const uTime = gl.getUniformLocation(program, 'u_time');
      const uRecede = gl.getUniformLocation(program, 'u_recede');
      const uZoom = gl.getUniformLocation(program, 'u_zoom');

      gl.useProgram(program);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      glCleanup = () => {
        gl.deleteTexture(texture);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      };

      const startTime = performance.now();
      let revealed = false;

      const render = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startTime;
        const timeSec = elapsed / 1000;

        if (!revealed && elapsed >= REVEAL_UI_MS) {
          revealed = true;
          setInBackgroundLayer(true);
          onRevealRef.current();
        }

        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pw = Math.max(1, Math.round(w * dpr));
        const ph = Math.max(1, Math.round(h * dpr));
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }

        const recede = easeInOutCubic((elapsed - RECEDE_START_MS) / (RECEDE_END_MS - RECEDE_START_MS));
        const zoom = 1.07 - 0.07 * easeOutCubic(recede);

        gl.viewport(0, 0, pw, ph);
        gl.uniform2f(uRes, w, h);
        gl.uniform2f(uImgSize, img.naturalWidth || 1, img.naturalHeight || 1);
        gl.uniform1f(uTime, timeSec);
        gl.uniform1f(uRecede, recede);
        gl.uniform1f(uZoom, zoom);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        if (wrapperRef.current) {
          const fadeOut = clamp((elapsed - 2000) / (TOTAL_DURATION_MS - 2000), 0, 1);
          wrapperRef.current.style.opacity = String(1 - fadeOut);
        }

        if (elapsed < TOTAL_DURATION_MS) {
          rafId = requestAnimationFrame(render);
        } else {
          onCompleteRef.current();
        }
      };

      rafId = requestAnimationFrame(render);
    };

    const img = new Image();
    img.decoding = 'async';
    let started = false;

    const launchOnce = (loadedImg: HTMLImageElement | null) => {
      if (started || cancelled) return;
      started = true;
      window.clearTimeout(safetyTimer);
      if (loadedImg && loadedImg.naturalWidth > 0) {
        startWebGL(loadedImg);
      } else {
        start2DFallback(null);
      }
    };

    img.onload = () => launchOnce(img);
    img.onerror = () => launchOnce(null);
    img.src = imageUrl;

    if (img.complete && img.naturalWidth > 0) {
      launchOnce(img);
    } else {
      // Safety fallback if the image takes unusually long to decode
      safetyTimer = window.setTimeout(() => launchOnce(null), 900);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      cancelAnimationFrame(rafId);
      glCleanup?.();
    };
  }, [imageUrl]);

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      data-fallback={fallbackActive ? '2d' : 'webgl'}
      className={`page-backdrop-fixed select-none overflow-hidden bg-[#0B0B0E] ${
        inBackgroundLayer ? 'z-[5] pointer-events-none' : 'z-[45] pointer-events-auto'
      }`}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
