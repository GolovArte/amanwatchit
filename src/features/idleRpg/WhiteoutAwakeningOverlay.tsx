import React, { useEffect, useRef, useState } from 'react';

const SHAKE_FILL_MS = 2200; // 0.0s -> 2.2s: screen shakes violently and floods with white light
const WHITE_HOLD_MS = 10000; // 2.2s -> 12.2s: solid white screen holds for 10 full seconds
const FADE_OUT_MS = 2800; // 12.2s -> 15.0s: white screen slowly dissipates revealing Aman's tavern
const TOTAL_MS = SHAKE_FILL_MS + WHITE_HOLD_MS + FADE_OUT_MS;

function playWhiteoutAudio(): () => void {
  if (typeof window === 'undefined') return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;

    // 1. Rising seismic tremor + blinding harmonic flash (0..2.6s)
    const rumbleOsc = ctx.createOscillator();
    const rumbleGain = ctx.createGain();
    rumbleOsc.type = 'sawtooth';
    rumbleOsc.frequency.setValueAtTime(52, now);
    rumbleOsc.frequency.exponentialRampToValueAtTime(140, now + 2.2);
    rumbleGain.gain.setValueAtTime(0.01, now);
    rumbleGain.gain.linearRampToValueAtTime(0.14, now + 1.8);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 3.0);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(180, now);
    lowpass.frequency.exponentialRampToValueAtTime(1400, now + 2.2);

    rumbleOsc.connect(lowpass);
    lowpass.connect(rumbleGain);
    rumbleGain.connect(ctx.destination);
    rumbleOsc.start(now);
    rumbleOsc.stop(now + 3.1);

    // 2. High crystalline flash ring fading out softly into white silence
    const ringOsc = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ringOsc.type = 'sine';
    ringOsc.frequency.setValueAtTime(880, now + 1.1);
    ringOsc.frequency.exponentialRampToValueAtTime(1760, now + 2.3);
    ringGain.gain.setValueAtTime(0.0001, now + 1.1);
    ringGain.gain.linearRampToValueAtTime(0.08, now + 2.2);
    ringGain.gain.exponentialRampToValueAtTime(0.0008, now + 7.5);
    ringOsc.connect(ringGain);
    ringGain.connect(ctx.destination);
    ringOsc.start(now + 1.1);
    ringOsc.stop(now + 7.6);

    // 3. Gentle warm awakening chime right before white screen clears (~11.8s)
    const chimeNotes = [523.25, 659.25, 783.99];
    chimeNotes.forEach((freq, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      const t = now + 11.7 + i * 0.22;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      osc.connect(gain);
      gain.connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + 1.9);
    });

    return () => {
      try {
        void ctx?.close();
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

export interface WhiteoutAwakeningOverlayProps {
  /** Called the moment the screen hits 100% solid white (~2.2s) so the scene underneath can swap to Aman's Tavern silently */
  onWhitePeak: () => void;
  /** Called once the white screen finishes dissipating (~15.0s) */
  onComplete: () => void;
}

/**
 * Dramatic sequence after the Second Personality's warning:
 * 1) Game viewport shakes violently while blinding white light fills the screen (2.2s)
 * 2) Pure white screen holds for 10 full seconds while reality resets to Aman's Tavern
 * 3) White haze smoothly dissipates (2.8s), waking the Hero up at Aman's bar
 */
export const WhiteoutAwakeningOverlay: React.FC<WhiteoutAwakeningOverlayProps> = ({
  onWhitePeak,
  onComplete,
}) => {
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const peakFiredRef = useRef<boolean>(false);
  const completedRef = useRef<boolean>(false);
  const onWhitePeakRef = useRef(onWhitePeak);
  const onCompleteRef = useRef(onComplete);
  onWhitePeakRef.current = onWhitePeak;
  onCompleteRef.current = onComplete;

  // Apply real viewport tremor on document.body during the initial shake phase
  useEffect(() => {
    const stopAudio = playWhiteoutAudio();
    let rafId = 0;
    const startMs = performance.now();

    const step = (now: number) => {
      const elapsed = now - startMs;

      if (elapsed < SHAKE_FILL_MS) {
        const intensity = Math.min(1, elapsed / SHAKE_FILL_MS);
        const amp = 4 + intensity * 16;
        const dx = (Math.random() - 0.5) * 2 * amp;
        const dy = (Math.random() - 0.5) * 2 * amp;
        const rot = (Math.random() - 0.5) * intensity * 1.4;
        document.body.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;
      } else {
        if (document.body.style.transform) {
          document.body.style.transform = '';
        }
        if (!peakFiredRef.current) {
          peakFiredRef.current = true;
          onWhitePeakRef.current();
        }
      }

      if (elapsed >= TOTAL_MS) {
        setElapsedMs(TOTAL_MS);
        document.body.style.transform = '';
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current();
        }
        return;
      }

      setElapsedMs(elapsed);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.transform = '';
      stopAudio();
    };
  }, []);

  let whiteOpacity = 1;
  if (elapsedMs < SHAKE_FILL_MS) {
    const p = Math.min(1, elapsedMs / SHAKE_FILL_MS);
    whiteOpacity = p * p;
  } else if (elapsedMs < SHAKE_FILL_MS + WHITE_HOLD_MS) {
    whiteOpacity = 1;
  } else {
    const fadeP = Math.min(1, (elapsedMs - SHAKE_FILL_MS - WHITE_HOLD_MS) / FADE_OUT_MS);
    whiteOpacity = 1 - fadeP * fadeP * (3 - 2 * fadeP);
  }

  return (
    <div
      aria-live="assertive"
      aria-label="Экран заполняется ослепительным белым светом"
      style={{ opacity: whiteOpacity }}
      className="fixed inset-0 z-[130] bg-white pointer-events-auto"
    >
      {/* Faint pearlescent radiance during the 10-second pure white hold */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(255,255,255,1) 55%, rgba(244,248,255,0.96) 100%)',
        }}
      />
    </div>
  );
};
