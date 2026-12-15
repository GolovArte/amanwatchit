const SOUND_STORAGE_KEY = 'ww_dino_memory_muted';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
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
    void audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

export function loadMemoryMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMemoryMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType,
  peakGain: number,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playFlipSound(muted: boolean): void {
  if (muted) return;
  playTone(320, 0.07, 'triangle', 0.06, 0);
  playTone(460, 0.055, 'sine', 0.04, 0.02);
}

export function playMatchSound(muted: boolean, streak: number): void {
  if (muted) return;
  const pitchLift = Math.min(streak - 1, 6) * 35;
  playTone(523.25 + pitchLift, 0.14, 'triangle', 0.09, 0);
  playTone(659.25 + pitchLift, 0.16, 'triangle', 0.09, 0.075);
  playTone(783.99 + pitchLift, 0.22, 'sine', 0.08, 0.14);
}

export function playMismatchSound(muted: boolean): void {
  if (muted) return;
  playTone(230, 0.12, 'sine', 0.06, 0);
  playTone(185, 0.16, 'sine', 0.05, 0.07);
}

export function playHintSound(muted: boolean): void {
  if (muted) return;
  playTone(698.46, 0.12, 'sine', 0.06, 0);
  playTone(880, 0.18, 'sine', 0.06, 0.08);
}

export function playVictorySound(muted: boolean): void {
  if (muted) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    playTone(freq, 0.28, 'triangle', 0.1, i * 0.095);
  });
}
