// Lightweight procedural Web Audio sound synthesizer for Sector 13 Match-3.
// Safe in headless/SSR environments and respects user mute preference.

let audioCtx: AudioContext | null = null;
let muted = false;

const STORAGE_KEY = 'ww_sector13_match3_muted';

export function readSector13Muted(): boolean {
  try {
    muted = window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    muted = false;
  }
  return muted;
}

export function setSector13Muted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  } catch {
    // ignore storage restrictions
  }
}

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  endFreq?: number,
  delaySec = 0
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playSwapSound(): void {
  playTone(320, 0.075, 'triangle', 0.06, 440);
}

export function playInvalidSwapSound(): void {
  playTone(210, 0.09, 'sawtooth', 0.05, 140);
  playTone(150, 0.1, 'sawtooth', 0.04, 115, 0.07);
}

export function playMatchSound(comboIndex: number): void {
  // Pentatonic Eastern chime scale rising with cascades
  const scale = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
  const base = scale[Math.min(scale.length - 1, Math.max(0, comboIndex - 1))];
  playTone(base, 0.16, 'triangle', 0.085, base * 1.03);
  playTone(base * 1.5, 0.14, 'sine', 0.045, base * 1.52, 0.035);
}

export function playCrystalSound(): void {
  playTone(1046.5, 0.14, 'sine', 0.07, 1567.98);
  playTone(1318.5, 0.18, 'triangle', 0.05, 1975.5, 0.05);
}

export function playBombSound(): void {
  const ctx = getCtx();
  if (!ctx) return;
  // Deep punchy bass drop + short filtered noise burst
  playTone(135, 0.34, 'sine', 0.16, 36);
  playTone(88, 0.28, 'triangle', 0.1, 28, 0.02);

  try {
    const bufferSize = Math.floor(ctx.sampleRate * 0.24);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.24);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  } catch {
    // fallback already played tones
  }
}

export function playLightningSound(): void {
  playTone(1420, 0.09, 'sawtooth', 0.07, 480);
  playTone(980, 0.12, 'square', 0.055, 290, 0.05);
  playTone(1760, 0.16, 'triangle', 0.06, 620, 0.09);
}

export function playCrossRaySound(): void {
  playTone(460, 0.22, 'sawtooth', 0.07, 920);
  playTone(690, 0.24, 'triangle', 0.06, 1380, 0.04);
}

export function playHourglassSound(): void {
  playTone(659.25, 0.11, 'sine', 0.07, 880);
  playTone(880, 0.16, 'sine', 0.07, 1174.66, 0.08);
}

export function playTotemGongSound(): void {
  playTone(196, 0.52, 'sine', 0.13, 188);
  playTone(293.66, 0.45, 'triangle', 0.08, 286, 0.02);
  playTone(587.33, 0.36, 'sine', 0.05, 578, 0.05);
}

export function playVictoryFanfare(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    playTone(n, 0.24, 'triangle', 0.085, n * 1.01, idx * 0.1);
  });
}

export function playDefeatSound(): void {
  playTone(392, 0.22, 'triangle', 0.08, 349.23, 0);
  playTone(329.63, 0.25, 'triangle', 0.08, 293.66, 0.18);
  playTone(261.63, 0.36, 'sine', 0.09, 220, 0.36);
}
