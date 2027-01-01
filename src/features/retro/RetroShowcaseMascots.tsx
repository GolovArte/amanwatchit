import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MASCOT_FRAME_MS,
  quantizeMsTo24Fps,
  type MascotSpritePose,
} from '../mascot/mascotTypes';
import type { MascotAnimFrame } from '../mascot/mascotAnimator';
import {
  SnezhokMascotCanvas,
  preloadMascotSprites,
  preloadMascotSpritesFor,
} from '../mascot/SnezhokMascotCanvas';
import { useMascotEnabled } from '../mascot/useMascotEnabled';
import { useUgolyokUnlocked } from '../mascot/ugolyokUnlock';
import { UGOLYOK_V2_MASCOT_SPRITE_URLS } from '../dev/ugolyokAssets';
import { UgolyokCryingOverlay } from '../mascot/UgolyokCryingOverlay';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  pickRetroClickLine,
  pickRetroPlatformLine,
  type RetroMascotFilter,
} from './retroMascotLogic';

export interface RetroShowcaseMascotsProps {
  activePlatform: RetroMascotFilter;
  gamepadCount: number;
  paused?: boolean;
}

const DEFAULT_SNEZHOK: MascotAnimFrame = {
  pose: 'sit_a',
  frameIndex: 0,
  sitLegSwingDeg: 0,
  sitUpperTiltDeg: 0,
  seatAnchorRatio: 0.64,
  bodyOffsetX: 0,
  bodyOffsetY: 0,
  bodyRotateDeg: 0,
  bodyScaleX: 1,
  bodyScaleY: 1,
};

const DEFAULT_UGOLYOK: MascotAnimFrame = {
  pose: 'lean_a',
  frameIndex: 0,
  sitLegSwingDeg: 0,
  sitUpperTiltDeg: 0,
  seatAnchorRatio: 0.96,
  bodyOffsetX: 0,
  bodyOffsetY: 0,
  bodyRotateDeg: 0,
  bodyScaleX: 1,
  bodyScaleY: 1,
};

/**
 * Interactive Snezhok & Ugolyok duo perched on the Retro Emulator showcase header.
 * Reacts to platform filter switches, gamepad connections, and playful taps.
 */
export const RetroShowcaseMascots: React.FC<RetroShowcaseMascotsProps> = ({
  activePlatform,
  gamepadCount,
  paused = false,
}) => {
  const {
    enabled: anyMascotEnabled,
    snezhokEnabled,
    ugolyokEnabled,
    prefersReducedMotion,
    isDesktop,
  } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying, collectedCount, requiredClues } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok =
    (ugolyokUnlocked || ugolyokCrying) &&
    (ugolyokCrying ? anyMascotEnabled : ugolyokEnabled);

  const sizePx = isDesktop ? 82 : 68;
  const sFrameRef = useRef<MascotAnimFrame>({ ...DEFAULT_SNEZHOK });
  const uFrameRef = useRef<MascotAnimFrame>({ ...DEFAULT_UGOLYOK });
  const bounceRef = useRef<{ who: 'snezhok' | 'ugolyok' | null; startMs: number }>({
    who: null,
    startMs: 0,
  });

  const [bubble, setBubble] = useState<{ who: 'snezhok' | 'ugolyok'; text: string } | null>(null);
  const [staticKey, setStaticKey] = useState(0);
  const timerRef = useRef<number | null>(null);
  const prevPlatformRef = useRef<RetroMascotFilter>(activePlatform);
  const prevGamepadCountRef = useRef<number>(gamepadCount);

  const showQuip = useCallback(
    (who: 'snezhok' | 'ugolyok', text: string, durationMs = 4200) => {
      if (who === 'snezhok' && !showSnezhok) return;
      if (who === 'ugolyok' && (!showUgolyok || ugolyokCrying)) return;
      setBubble({ who, text });
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setBubble(null), durationMs);
    },
    [showSnezhok, showUgolyok, ugolyokCrying]
  );

  useEffect(() => {
    if (showSnezhok) preloadMascotSprites();
    if (showUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [showSnezhok, showUgolyok]);

  // React to platform filter change
  useEffect(() => {
    if (activePlatform === prevPlatformRef.current) return;
    prevPlatformRef.current = activePlatform;
    const speaker: 'snezhok' | 'ugolyok' =
      activePlatform === 'PS1' && showUgolyok && !ugolyokCrying
        ? 'ugolyok'
        : showSnezhok
          ? 'snezhok'
          : 'ugolyok';
    bounceRef.current = { who: speaker, startMs: performance.now() };
    showQuip(speaker, pickRetroPlatformLine(speaker, activePlatform));
    setStaticKey((k) => k + 1);
  }, [activePlatform, showQuip, showSnezhok, showUgolyok, ugolyokCrying]);

  // Celebrate newly connected gamepad
  useEffect(() => {
    const prev = prevGamepadCountRef.current;
    prevGamepadCountRef.current = gamepadCount;
    if (gamepadCount > prev) {
      const speaker: 'snezhok' | 'ugolyok' = showSnezhok ? 'snezhok' : 'ugolyok';
      bounceRef.current = { who: speaker, startMs: performance.now() };
      showQuip(speaker, pickRetroClickLine(speaker, activePlatform, gamepadCount));
      setStaticKey((k) => k + 1);
    }
  }, [activePlatform, gamepadCount, showQuip, showSnezhok]);

  // Quantized 24 FPS canvas animation loop (pauses completely during gameplay or hidden tab)
  useEffect(() => {
    if ((!showSnezhok && !showUgolyok) || paused) return;

    if (prefersReducedMotion) {
      sFrameRef.current = { ...DEFAULT_SNEZHOK, pose: 'sit_b' };
      uFrameRef.current = { ...DEFAULT_UGOLYOK, pose: ugolyokCrying ? 'crouch' : 'lean_b' };
      setStaticKey((k) => k + 1);
      return;
    }

    let rafId = 0;
    let lastDrawMs = 0;
    let disposed = false;

    const tick = (nowMs: number) => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(tick);
      if (nowMs - lastDrawMs < MASCOT_FRAME_MS * 0.92) return;
      lastDrawMs = nowMs;

      const qMs = quantizeMsTo24Fps(nowMs);
      const frameIndex = Math.floor(qMs / MASCOT_FRAME_MS);
      const t = qMs / 1000;
      const b = bounceRef.current;
      const bElapsed = (nowMs - b.startMs) / 1000;
      const bActive = b.who !== null && bElapsed < 0.72;

      if (showSnezhok) {
        let pose: MascotSpritePose = Math.floor(t * 1.5) % 2 === 0 ? 'sit_a' : 'sit_b';
        let seatAnchorRatio = 0.64;
        let sitLegSwingDeg = Math.sin(t * 2.8) * 8;
        let bodyOffsetY = 0;

        if (bActive && b.who === 'snezhok') {
          pose = bElapsed < 0.36 ? 'jump_air' : 'sign_b';
          seatAnchorRatio = 0.96;
          sitLegSwingDeg = 0;
          bodyOffsetY = -Math.sin((bElapsed / 0.72) * Math.PI) * 10;
        }

        sFrameRef.current = {
          pose,
          frameIndex,
          sitLegSwingDeg,
          sitUpperTiltDeg: seatAnchorRatio === 0.64 ? Math.sin(t * 1.6) * 2.1 : 0,
          seatAnchorRatio,
          bodyOffsetX: 0,
          bodyOffsetY,
          bodyRotateDeg: 0,
          bodyScaleX: 1,
          bodyScaleY: 1,
        };
      }

      if (showUgolyok) {
        let pose: MascotSpritePose = Math.floor(t * 0.9) % 2 === 0 ? 'lean_a' : 'lean_b';
        let bodyOffsetY = Math.sin(t * 1.5) * 1.2;
        let bodyRotateDeg = Math.sin(t * 1.0) * 1.4;

        if (ugolyokCrying) {
          pose = Math.floor(t * 2) % 2 === 0 ? 'crouch' : 'stumble';
          bodyOffsetY = Math.abs(Math.sin(t * 4.2)) * 2.2;
          bodyRotateDeg = Math.sin(t * 3.1) * 2.8;
        } else if (bActive && b.who === 'ugolyok') {
          pose = bElapsed < 0.36 ? 'press_fist_bonk' : 'lean_b';
          bodyOffsetY = -Math.sin((bElapsed / 0.72) * Math.PI) * 7;
        }

        uFrameRef.current = {
          pose,
          frameIndex,
          sitLegSwingDeg: 0,
          sitUpperTiltDeg: 0,
          seatAnchorRatio: 0.96,
          bodyOffsetX: 0,
          bodyOffsetY,
          bodyRotateDeg,
          bodyScaleX: 1,
          bodyScaleY: 1,
        };
      }
    };

    const startLoop = () => {
      if (disposed || rafId !== 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        stopLoop();
      } else {
        lastDrawMs = 0;
        startLoop();
      }
    };

    startLoop();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      disposed = true;
      stopLoop();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [prefersReducedMotion, showSnezhok, showUgolyok, ugolyokCrying, paused]);

  if (!showSnezhok && !showUgolyok) return null;

  return (
    <div
      className="relative flex items-end justify-end gap-2.5 overflow-visible select-none min-h-[72px] sm:min-h-[84px]"
      aria-label="Снежок и Уголёк в ретро-игротеке"
    >
      {bubble && !ugolyokCrying && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute -top-11 right-0 z-30 w-max max-w-[250px] sm:max-w-[280px] rounded-xl px-3 py-1.5 text-[11px] leading-snug shadow-[0_10px_28px_rgba(0,0,0,0.7)] backdrop-blur-md ${
            bubble.who === 'ugolyok'
              ? 'border border-[#FB7185]/45 bg-[#191016]/94 text-[#FFE4E6]'
              : 'border border-[#D4A853]/50 bg-[#141419]/94 text-[#F5F3EE]'
          }`}
        >
          <span className="font-semibold text-[10px] opacity-80 mr-1.5">
            {bubble.who === 'ugolyok' ? 'Уголёк:' : 'Снежок:'}
          </span>
          <span>{bubble.text}</span>
        </div>
      )}

      {showSnezhok && (
        <button
          type="button"
          onClick={() => {
            bounceRef.current = { who: 'snezhok', startMs: performance.now() };
            showQuip('snezhok', pickRetroClickLine('snezhok', activePlatform, gamepadCount));
            setStaticKey((k) => k + 1);
          }}
          aria-label="Поздороваться со Снежком"
          className="relative flex items-end justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-lg transition-transform duration-150 hover:-translate-y-0.5"
          style={{ width: sizePx, height: sizePx }}
        >
          <SnezhokMascotCanvas
            frameRef={sFrameRef}
            facingLeft={false}
            sizePx={sizePx}
            staticPoseKey={staticKey}
            paused={paused}
          />
        </button>
      )}

      {showUgolyok && (
        <button
          type="button"
          onClick={() => {
            if (ugolyokCrying) return;
            bounceRef.current = { who: 'ugolyok', startMs: performance.now() };
            showQuip('ugolyok', pickRetroClickLine('ugolyok', activePlatform, gamepadCount));
            setStaticKey((k) => k + 1);
          }}
          aria-label="Поговорить с Угольком"
          className="relative flex items-end justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185]/70 rounded-lg transition-transform duration-150 hover:-translate-y-0.5"
          style={{ width: sizePx, height: sizePx }}
        >
          <SnezhokMascotCanvas
            frameRef={uFrameRef}
            facingLeft={true}
            sizePx={sizePx}
            staticPoseKey={staticKey}
            cacheKey="ugolyok_v2"
            spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
            paused={paused}
          />
          {ugolyokCrying && (
            <UgolyokCryingOverlay
              variant="retro"
              collectedCount={collectedCount}
              requiredClues={requiredClues}
              bubbleAlign="right"
            />
          )}
        </button>
      )}
    </div>
  );
};
