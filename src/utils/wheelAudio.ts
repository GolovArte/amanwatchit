export const WHEEL_SOUND_MUTED_STORAGE_KEY = 'ww_wheel_sound_muted';

const MASTER_VOLUME = 0.75;
const MIN_TICK_INTERVAL_MS = 26;

type AudioContextConstructor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;
let masterGainNode: GainNode | null = null;
let compressorNode: DynamicsCompressorNode | null = null;
let noiseBufferCache: AudioBuffer | null = null;
let lastTickTimestampMs = 0;
let globalUnlockInstalled = false;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext ||
    null
  );
}

export function readWheelSoundMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(WHEEL_SOUND_MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveWheelSoundMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WHEEL_SOUND_MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

function ensureAudioGraph(): { ctx: AudioContext; master: GainNode } | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;

  try {
    if (!sharedCtx || sharedCtx.state === 'closed') {
      sharedCtx = new Ctor();
      masterGainNode = null;
      compressorNode = null;
      noiseBufferCache = null;
    }

    if (!compressorNode || !masterGainNode) {
      compressorNode = sharedCtx.createDynamicsCompressor();
      compressorNode.threshold.value = -14;
      compressorNode.knee.value = 18;
      compressorNode.ratio.value = 4;
      compressorNode.attack.value = 0.003;
      compressorNode.release.value = 0.16;

      masterGainNode = sharedCtx.createGain();
      masterGainNode.gain.value = readWheelSoundMuted() ? 0 : MASTER_VOLUME;

      compressorNode.connect(masterGainNode);
      masterGainNode.connect(sharedCtx.destination);
    }

    return { ctx: sharedCtx, master: compressorNode as unknown as GainNode };
  } catch {
    return null;
  }
}

function getInputBus(): { ctx: AudioContext; bus: AudioNode } | null {
  const graph = ensureAudioGraph();
  if (!graph || !compressorNode) return null;
  return { ctx: graph.ctx, bus: compressorNode };
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) {
    return noiseBufferCache;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache = buffer;
  return buffer;
}

export function syncWheelMasterMute(muted: boolean): void {
  if (!sharedCtx || !masterGainNode || sharedCtx.state === 'closed') return;
  try {
    const now = sharedCtx.currentTime;
    masterGainNode.gain.cancelScheduledValues(now);
    masterGainNode.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, now, 0.015);
  } catch {
    // ignore Web Audio timing errors
  }
}

/**
 * Unlocks / resumes the shared AudioContext inside a user gesture handler so
 * async spin animations (like server-backed wheel launches) can play audio reliably.
 */
export function unlockWheelAudio(): void {
  const graph = ensureAudioGraph();
  if (!graph) return;
  if (graph.ctx.state === 'suspended') {
    void graph.ctx.resume().catch(() => {
      // Autoplay blocked; will unlock on next gesture
    });
  }
}

/**
 * Installs passive one-time gesture listeners so clicking page-level launch buttons
 * (e.g. outside WheelCanvas) unlocks audio before the server spin response arrives.
 */
export function installWheelAudioGestureUnlock(): () => void {
  if (typeof window === 'undefined' || globalUnlockInstalled) {
    return () => {};
  }
  globalUnlockInstalled = true;

  const handleGesture = () => {
    unlockWheelAudio();
  };

  window.addEventListener('pointerdown', handleGesture, { passive: true });
  window.addEventListener('keydown', handleGesture, { passive: true });

  return () => {
    window.removeEventListener('pointerdown', handleGesture);
    window.removeEventListener('keydown', handleGesture);
    globalUnlockInstalled = false;
  };
}

/**
 * Subtle mechanical latch release + warm air whoosh when the wheel begins spinning.
 */
export function playWheelSpinStartSound(muted: boolean): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    // Brass latch click
    const latchOsc = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latchOsc.type = 'triangle';
    latchOsc.frequency.setValueAtTime(190, now);
    latchOsc.frequency.exponentialRampToValueAtTime(85, now + 0.08);

    latchGain.gain.setValueAtTime(0.0001, now);
    latchGain.gain.linearRampToValueAtTime(0.22, now + 0.008);
    latchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    latchOsc.connect(latchGain);
    latchGain.connect(bus);
    latchOsc.start(now);
    latchOsc.stop(now + 0.12);

    // Soft filtered air whoosh
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.24);
    filter.Q.value = 1.6;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(0.11, now + 0.05);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    noiseSrc.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(bus);
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.25);
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Physical peg-ratchet tick triggered when a sector boundary crosses the top pointer.
 * `speedRatio` (0..1) subtly shapes pitch and level: lighter/higher during fast cruise,
 * fuller/deeper during dramatic slow deceleration.
 */
export function playWheelTickSound(muted: boolean, speedRatio = 0.5): void {
  if (muted) return;
  const perfNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (perfNow - lastTickTimestampMs < MIN_TICK_INTERVAL_MS) {
    return;
  }
  lastTickTimestampMs = perfNow;

  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;
  if (ctx.state === 'suspended') return;

  try {
    const now = ctx.currentTime;
    const clampedSpeed = Math.min(1, Math.max(0, speedRatio));

    // Wooden-brass peg body resonance
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    const startFreq = 430 + clampedSpeed * 190;
    const endFreq = 145 + clampedSpeed * 55;
    bodyOsc.frequency.setValueAtTime(startFreq, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.022);

    const bodyLevel = 0.2 - clampedSpeed * 0.06;
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(bodyLevel, now + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(bus);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.032);

    // Crisp leather/brass flapper transient
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = getNoiseBuffer(ctx);
    const clickFilter = ctx.createBiquadFilter();
    clickFilter.type = 'bandpass';
    clickFilter.frequency.setValueAtTime(2100 + clampedSpeed * 550, now);
    clickFilter.Q.value = 3.2;

    const clickGain = ctx.createGain();
    const clickLevel = 0.11 - clampedSpeed * 0.03;
    clickGain.gain.setValueAtTime(0.0001, now);
    clickGain.gain.linearRampToValueAtTime(clickLevel, now + 0.0015);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);

    clickSrc.connect(clickFilter);
    clickFilter.connect(clickGain);
    clickGain.connect(bus);
    clickSrc.start(now);
    clickSrc.stop(now + 0.016);
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Dramatic slow mechanical creak & heavy final peg snap for the fake-out wheel finale.
 * - `phase: 'creak'`: stick-slip wooden/brass tension groan as the wheel drags onto the peg.
 * - `phase: 'snap'`: weighty delayed wooden-brass flapper clack when the boundary gives way.
 */
export function playWheelCreakyTickSound(
  muted: boolean,
  phase: 'creak' | 'snap' = 'snap'
): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    if (phase === 'creak') {
      // Subtle stick-slip wooden/brass tension groan (380ms)
      const groanOsc = ctx.createOscillator();
      const groanFilter = ctx.createBiquadFilter();
      const groanGain = ctx.createGain();
      groanOsc.type = 'sawtooth';
      groanOsc.frequency.setValueAtTime(92, now);
      groanOsc.frequency.linearRampToValueAtTime(118, now + 0.14);
      groanOsc.frequency.linearRampToValueAtTime(104, now + 0.24);
      groanOsc.frequency.linearRampToValueAtTime(146, now + 0.36);

      groanFilter.type = 'bandpass';
      groanFilter.frequency.setValueAtTime(520, now);
      groanFilter.frequency.exponentialRampToValueAtTime(860, now + 0.36);
      groanFilter.Q.value = 5.5;

      // Micro stick-slip stutter envelope
      groanGain.gain.setValueAtTime(0.0001, now);
      groanGain.gain.linearRampToValueAtTime(0.065, now + 0.04);
      groanGain.gain.linearRampToValueAtTime(0.022, now + 0.11);
      groanGain.gain.linearRampToValueAtTime(0.075, now + 0.19);
      groanGain.gain.linearRampToValueAtTime(0.03, now + 0.27);
      groanGain.gain.linearRampToValueAtTime(0.095, now + 0.34);
      groanGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

      groanOsc.connect(groanFilter);
      groanFilter.connect(groanGain);
      groanGain.connect(bus);
      groanOsc.start(now);
      groanOsc.stop(now + 0.44);

      // Dry friction scrape over brass rim
      const scrapeSrc = ctx.createBufferSource();
      scrapeSrc.buffer = getNoiseBuffer(ctx);
      const scrapeFilter = ctx.createBiquadFilter();
      scrapeFilter.type = 'bandpass';
      scrapeFilter.frequency.setValueAtTime(1450, now);
      scrapeFilter.frequency.exponentialRampToValueAtTime(2050, now + 0.22);
      scrapeFilter.Q.value = 6.2;

      const scrapeGain = ctx.createGain();
      scrapeGain.gain.setValueAtTime(0.0001, now);
      scrapeGain.gain.linearRampToValueAtTime(0.038, now + 0.08);
      scrapeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      scrapeSrc.connect(scrapeFilter);
      scrapeFilter.connect(scrapeGain);
      scrapeGain.connect(bus);
      scrapeSrc.start(now);
      scrapeSrc.stop(now + 0.25);
      return;
    }

    // phase === 'snap': heavy, deliberate wooden-brass final peg clack
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(340, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(102, now + 0.055);

    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.32, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(bus);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.085);

    // Low resonant thud confirming the final notch lock-in
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(132, now);
    thudOsc.frequency.exponentialRampToValueAtTime(58, now + 0.11);

    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(0.19, now + 0.004);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    thudOsc.connect(thudGain);
    thudGain.connect(bus);
    thudOsc.start(now);
    thudOsc.stop(now + 0.14);

    // Crisp leather/brass flapper snap transient
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = getNoiseBuffer(ctx);
    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'bandpass';
    snapFilter.frequency.setValueAtTime(1850, now);
    snapFilter.Q.value = 2.6;

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.0001, now);
    snapGain.gain.linearRampToValueAtTime(0.22, now + 0.002);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);

    snapSrc.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(bus);
    snapSrc.start(now);
    snapSrc.stop(now + 0.042);
  } catch {
    // ignore Web Audio failure
  }
}


/**
 * Dramatic low-cinema double-tone when a non-final elimination round knocks out a lot.
 */
export function playWheelEliminationSound(muted: boolean): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    // Warm low impact thud
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(118, now);
    subOsc.frequency.exponentialRampToValueAtTime(52, now + 0.34);

    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.28, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    subOsc.connect(subGain);
    subGain.connect(bus);
    subOsc.start(now);
    subOsc.stop(now + 0.4);

    // Descending minor-sixth / tritone cinema chime (D4 -> F#3/Ab3 feel: D4 -> Ab3)
    const notes = [
      { freq: 293.66, delay: 0.01, duration: 0.38, peak: 0.14 },
      { freq: 207.65, delay: 0.16, duration: 0.56, peak: 0.16 },
    ];

    for (const note of notes) {
      const start = now + note.delay;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, start);
      filter.frequency.exponentialRampToValueAtTime(380, start + note.duration);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(note.peak, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + note.duration + 0.02);
    }
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Celebratory cinema-club gold brass & bell fanfare when the auction winner is revealed.
 */
export function playWheelVictorySound(muted: boolean): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    // Warm bass foundation (C3 + G3)
    const bassNotes = [
      { freq: 130.81, delay: 0.0, dur: 1.35, peak: 0.18 },
      { freq: 196.0, delay: 0.08, dur: 1.25, peak: 0.11 },
    ];
    for (const bass of bassNotes) {
      const start = now + bass.delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bass.freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(bass.peak, start + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + bass.dur);

      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + bass.dur + 0.03);
    }

    // Rising celebratory major-9th arpeggio (C5 -> E5 -> G5 -> B5 -> C6)
    const fanfareNotes = [
      { freq: 523.25, delay: 0.0, dur: 0.55, peak: 0.14 },
      { freq: 659.25, delay: 0.095, dur: 0.58, peak: 0.14 },
      { freq: 783.99, delay: 0.19, dur: 0.65, peak: 0.15 },
      { freq: 987.77, delay: 0.285, dur: 0.72, peak: 0.13 },
      { freq: 1046.5, delay: 0.4, dur: 1.35, peak: 0.19 },
    ];

    for (const note of fanfareNotes) {
      const start = now + note.delay;

      // Warm brass-like fundamental
      const mainOsc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const mainGain = ctx.createGain();

      mainOsc.type = 'triangle';
      mainOsc.frequency.setValueAtTime(note.freq, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2800, start);
      filter.frequency.exponentialRampToValueAtTime(950, start + note.dur);

      mainGain.gain.setValueAtTime(0.0001, start);
      mainGain.gain.linearRampToValueAtTime(note.peak, start + 0.022);
      mainGain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

      mainOsc.connect(filter);
      filter.connect(mainGain);
      mainGain.connect(bus);
      mainOsc.start(start);
      mainOsc.stop(start + note.dur + 0.02);

      // Soft octave chime partial for golden sparkle
      const shimmerOsc = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmerOsc.type = 'sine';
      shimmerOsc.frequency.setValueAtTime(note.freq * 2, start);

      shimmerGain.gain.setValueAtTime(0.0001, start);
      shimmerGain.gain.linearRampToValueAtTime(note.peak * 0.28, start + 0.015);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur * 0.75);

      shimmerOsc.connect(shimmerGain);
      shimmerGain.connect(bus);
      shimmerOsc.start(start);
      shimmerOsc.stop(start + note.dur * 0.78);
    }
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Deep kaiju footstep thud, low atomic dorsal charge, iconic resonant roar, and
 * claw-swipe impulse synchronized with Godzilla spinning the auction wheel.
 */
export function playGodzillaSpinSound(muted: boolean): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    // 1. Heavy kaiju footstep stomp at emergence (t = 0.04s)
    const stompOsc = ctx.createOscillator();
    const stompGain = ctx.createGain();
    stompOsc.type = 'sine';
    stompOsc.frequency.setValueAtTime(92, now + 0.04);
    stompOsc.frequency.exponentialRampToValueAtTime(34, now + 0.32);

    stompGain.gain.setValueAtTime(0.0001, now + 0.04);
    stompGain.gain.linearRampToValueAtTime(0.32, now + 0.06);
    stompGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    stompOsc.connect(stompGain);
    stompGain.connect(bus);
    stompOsc.start(now + 0.04);
    stompOsc.stop(now + 0.38);

    // 2. Atomic dorsal-plate energy hum rising into the claw swipe (t = 0.22s -> 0.78s)
    const chargeOsc = ctx.createOscillator();
    const chargeFilter = ctx.createBiquadFilter();
    const chargeGain = ctx.createGain();
    chargeOsc.type = 'sawtooth';
    chargeOsc.frequency.setValueAtTime(75, now + 0.22);
    chargeOsc.frequency.exponentialRampToValueAtTime(210, now + 0.74);

    chargeFilter.type = 'bandpass';
    chargeFilter.frequency.setValueAtTime(340, now + 0.22);
    chargeFilter.frequency.exponentialRampToValueAtTime(1150, now + 0.74);
    chargeFilter.Q.value = 3.4;

    chargeGain.gain.setValueAtTime(0.0001, now + 0.22);
    chargeGain.gain.linearRampToValueAtTime(0.11, now + 0.62);
    chargeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.82);

    chargeOsc.connect(chargeFilter);
    chargeFilter.connect(chargeGain);
    chargeGain.connect(bus);
    chargeOsc.start(now + 0.22);
    chargeOsc.stop(now + 0.84);

    // 3. Claw-swipe power launch + metallic roar resonance at impact (t = 0.72s)
    const roarStart = now + 0.7;
    const roarOsc = ctx.createOscillator();
    const roarSub = ctx.createOscillator();
    const roarFilter = ctx.createBiquadFilter();
    const roarGain = ctx.createGain();

    roarOsc.type = 'sawtooth';
    roarOsc.frequency.setValueAtTime(420, roarStart);
    roarOsc.frequency.exponentialRampToValueAtTime(240, roarStart + 0.18);
    roarOsc.frequency.exponentialRampToValueAtTime(98, roarStart + 0.62);

    roarSub.type = 'triangle';
    roarSub.frequency.setValueAtTime(140, roarStart);
    roarSub.frequency.exponentialRampToValueAtTime(54, roarStart + 0.62);

    roarFilter.type = 'bandpass';
    roarFilter.frequency.setValueAtTime(920, roarStart);
    roarFilter.frequency.exponentialRampToValueAtTime(310, roarStart + 0.62);
    roarFilter.Q.value = 2.1;

    roarGain.gain.setValueAtTime(0.0001, roarStart);
    roarGain.gain.linearRampToValueAtTime(0.24, roarStart + 0.045);
    roarGain.gain.exponentialRampToValueAtTime(0.0001, roarStart + 0.68);

    roarOsc.connect(roarFilter);
    roarSub.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(bus);
    roarOsc.start(roarStart);
    roarSub.start(roarStart);
    roarOsc.stop(roarStart + 0.7);
    roarSub.stop(roarStart + 0.7);

    // Crisp claw-swipe whoosh on wheel rim
    const swipeSrc = ctx.createBufferSource();
    swipeSrc.buffer = getNoiseBuffer(ctx);
    const swipeFilter = ctx.createBiquadFilter();
    swipeFilter.type = 'bandpass';
    swipeFilter.frequency.setValueAtTime(520, roarStart);
    swipeFilter.frequency.exponentialRampToValueAtTime(1650, roarStart + 0.14);
    swipeFilter.Q.value = 1.8;

    const swipeGain = ctx.createGain();
    swipeGain.gain.setValueAtTime(0.0001, roarStart);
    swipeGain.gain.linearRampToValueAtTime(0.16, roarStart + 0.03);
    swipeGain.gain.exponentialRampToValueAtTime(0.0001, roarStart + 0.22);

    swipeSrc.connect(swipeFilter);
    swipeFilter.connect(swipeGain);
    swipeGain.connect(bus);
    swipeSrc.start(roarStart);
    swipeSrc.stop(roarStart + 0.24);
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Multi-stage glass fracture, luminescent energy surge, and inward crystal shatter
 * soundscape synchronized with AuctionShatterTransition.
 */
export function playGlassShatterTransitionSound(muted: boolean): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    // 1. Sharp glass crack impulses radiating across the viewport (0.00s -> 0.52s)
    const crackTimes = [0.0, 0.08, 0.17, 0.25, 0.35, 0.46];
    crackTimes.forEach((offset, idx) => {
      const start = now + offset;
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = getNoiseBuffer(ctx);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3400 + idx * 320, start);
      bp.Q.value = 4.2;

      const gain = ctx.createGain();
      const peak = idx === 0 ? 0.24 : 0.13 + (idx % 2) * 0.04;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

      noiseSrc.connect(bp);
      bp.connect(gain);
      gain.connect(bus);
      noiseSrc.start(start);
      noiseSrc.stop(start + 0.055);

      // High crystalline fracture ping
      const pingOsc = ctx.createOscillator();
      const pingGain = ctx.createGain();
      pingOsc.type = 'sine';
      pingOsc.frequency.setValueAtTime(2200 + idx * 410, start);
      pingOsc.frequency.exponentialRampToValueAtTime(1400 + idx * 180, start + 0.07);

      pingGain.gain.setValueAtTime(0.0001, start);
      pingGain.gain.linearRampToValueAtTime(0.065, start + 0.004);
      pingGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.08);

      pingOsc.connect(pingGain);
      pingGain.connect(bus);
      pingOsc.start(start);
      pingOsc.stop(start + 0.09);
    });

    // 2. Luminous crack glow harmonic build-up (0.52s -> 1.15s)
    const glowStart = now + 0.52;
    const glowOscA = ctx.createOscillator();
    const glowOscB = ctx.createOscillator();
    const glowFilter = ctx.createBiquadFilter();
    const glowGain = ctx.createGain();

    glowOscA.type = 'triangle';
    glowOscA.frequency.setValueAtTime(220, glowStart);
    glowOscA.frequency.exponentialRampToValueAtTime(523.25, glowStart + 0.62);

    glowOscB.type = 'sine';
    glowOscB.frequency.setValueAtTime(330, glowStart);
    glowOscB.frequency.exponentialRampToValueAtTime(783.99, glowStart + 0.62);

    glowFilter.type = 'lowpass';
    glowFilter.frequency.setValueAtTime(700, glowStart);
    glowFilter.frequency.exponentialRampToValueAtTime(2800, glowStart + 0.62);

    glowGain.gain.setValueAtTime(0.0001, glowStart);
    glowGain.gain.linearRampToValueAtTime(0.14, glowStart + 0.54);
    glowGain.gain.exponentialRampToValueAtTime(0.0001, glowStart + 0.66);

    glowOscA.connect(glowFilter);
    glowOscB.connect(glowFilter);
    glowFilter.connect(glowGain);
    glowGain.connect(bus);
    glowOscA.start(glowStart);
    glowOscB.start(glowStart);
    glowOscA.stop(glowStart + 0.68);
    glowOscB.stop(glowStart + 0.68);

    // 3. Glass shatter explosion + inward crystal cascade (1.14s -> 1.95s)
    const shatterAt = now + 1.14;

    // Deep portal sub-impact
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(110, shatterAt);
    subOsc.frequency.exponentialRampToValueAtTime(36, shatterAt + 0.42);

    subGain.gain.setValueAtTime(0.0001, shatterAt);
    subGain.gain.linearRampToValueAtTime(0.32, shatterAt + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, shatterAt + 0.46);

    subOsc.connect(subGain);
    subGain.connect(bus);
    subOsc.start(shatterAt);
    subOsc.stop(shatterAt + 0.48);

    // Crisp wide-spectrum glass crash burst
    const crashSrc = ctx.createBufferSource();
    crashSrc.buffer = getNoiseBuffer(ctx);
    const crashFilter = ctx.createBiquadFilter();
    crashFilter.type = 'highpass';
    crashFilter.frequency.setValueAtTime(1850, shatterAt);

    const crashGain = ctx.createGain();
    crashGain.gain.setValueAtTime(0.0001, shatterAt);
    crashGain.gain.linearRampToValueAtTime(0.24, shatterAt + 0.008);
    crashGain.gain.exponentialRampToValueAtTime(0.0001, shatterAt + 0.24);

    crashSrc.connect(crashFilter);
    crashFilter.connect(crashGain);
    crashGain.connect(bus);
    crashSrc.start(shatterAt);
    crashSrc.stop(shatterAt + 0.25);

    // Cascading crystalline glass shards plunging inward
    const shardChimes = [
      { delay: 0.02, freq: 3820, dur: 0.16, peak: 0.075 },
      { delay: 0.06, freq: 2940, dur: 0.19, peak: 0.07 },
      { delay: 0.11, freq: 4480, dur: 0.14, peak: 0.06 },
      { delay: 0.17, freq: 2380, dur: 0.22, peak: 0.065 },
      { delay: 0.24, freq: 3320, dur: 0.18, peak: 0.05 },
      { delay: 0.33, freq: 1960, dur: 0.24, peak: 0.045 },
      { delay: 0.44, freq: 2740, dur: 0.22, peak: 0.035 },
      { delay: 0.56, freq: 1620, dur: 0.25, peak: 0.028 },
    ];

    for (const chime of shardChimes) {
      const t0 = shatterAt + chime.delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(chime.freq, t0);
      osc.frequency.exponentialRampToValueAtTime(chime.freq * 0.78, t0 + chime.dur);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(chime.peak, t0 + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + chime.dur);

      osc.connect(gain);
      gain.connect(bus);
      osc.start(t0);
      osc.stop(t0 + chime.dur + 0.02);
    }
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Multi-stage gravity drop, deep gravitational singularity rumble, swirling vortex
 * suction, and golden emergence bloom synchronized with AuctionBlackHoleTransition.
 */
export function playBlackHoleTransitionSound(muted: boolean): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    // 1. Gravity drop whoosh + soft low floor thuds (0.00s -> 0.85s)
    const dropNoise = ctx.createBufferSource();
    dropNoise.buffer = getNoiseBuffer(ctx);
    const dropFilter = ctx.createBiquadFilter();
    dropFilter.type = 'bandpass';
    dropFilter.frequency.setValueAtTime(1100, now);
    dropFilter.frequency.exponentialRampToValueAtTime(140, now + 0.58);
    dropFilter.Q.value = 1.4;
    const dropGain = ctx.createGain();
    dropGain.gain.setValueAtTime(0.0001, now);
    dropGain.gain.linearRampToValueAtTime(0.16, now + 0.06);
    dropGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
    dropNoise.connect(dropFilter);
    dropFilter.connect(dropGain);
    dropGain.connect(bus);
    dropNoise.start(now);
    dropNoise.stop(now + 0.65);

    [0.44, 0.52, 0.60, 0.68].forEach((delay, idx) => {
      const t0 = now + delay;
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(98 - idx * 8, t0);
      thud.frequency.exponentialRampToValueAtTime(36, t0 + 0.14);
      thudGain.gain.setValueAtTime(0.0001, t0);
      thudGain.gain.linearRampToValueAtTime(0.11 - idx * 0.015, t0 + 0.008);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      thud.connect(thudGain);
      thudGain.connect(bus);
      thud.start(t0);
      thud.stop(t0 + 0.18);
    });

    // 2. Deep singularity opening rumble & vortex suction build (0.68s -> 2.25s)
    const bhStart = now + 0.68;
    const subA = ctx.createOscillator();
    const subB = ctx.createOscillator();
    const subFilter = ctx.createBiquadFilter();
    const subGain = ctx.createGain();

    subA.type = 'sawtooth';
    subA.frequency.setValueAtTime(42, bhStart);
    subA.frequency.exponentialRampToValueAtTime(76, bhStart + 1.48);

    subB.type = 'triangle';
    subB.frequency.setValueAtTime(63, bhStart);
    subB.frequency.exponentialRampToValueAtTime(114, bhStart + 1.48);

    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(120, bhStart);
    subFilter.frequency.exponentialRampToValueAtTime(960, bhStart + 1.48);
    subFilter.Q.value = 3.2;

    subGain.gain.setValueAtTime(0.0001, bhStart);
    subGain.gain.linearRampToValueAtTime(0.18, bhStart + 0.55);
    subGain.gain.linearRampToValueAtTime(0.24, bhStart + 1.45);
    subGain.gain.exponentialRampToValueAtTime(0.0001, bhStart + 1.58);

    subA.connect(subFilter);
    subB.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(bus);
    subA.start(bhStart);
    subB.start(bhStart);
    subA.stop(bhStart + 1.6);
    subB.stop(bhStart + 1.6);

    // Swirling suction wind curving up toward the event horizon
    const suctionSrc = ctx.createBufferSource();
    suctionSrc.buffer = getNoiseBuffer(ctx);
    const suctionFilter = ctx.createBiquadFilter();
    suctionFilter.type = 'bandpass';
    suctionFilter.frequency.setValueAtTime(180, now + 0.95);
    suctionFilter.frequency.exponentialRampToValueAtTime(2200, now + 2.22);
    suctionFilter.Q.value = 2.6;
    const suctionGain = ctx.createGain();
    suctionGain.gain.setValueAtTime(0.0001, now + 0.95);
    suctionGain.gain.linearRampToValueAtTime(0.17, now + 2.15);
    suctionGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.28);
    suctionSrc.connect(suctionFilter);
    suctionFilter.connect(suctionGain);
    suctionGain.connect(bus);
    suctionSrc.start(now + 0.95);
    suctionSrc.stop(now + 2.3);

    // 3. Emergence bloom burst when the auction window spawns out of the black hole (2.24s)
    const burstAt = now + 2.24;
    const boomOsc = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(130, burstAt);
    boomOsc.frequency.exponentialRampToValueAtTime(42, burstAt + 0.55);
    boomGain.gain.setValueAtTime(0.0001, burstAt);
    boomGain.gain.linearRampToValueAtTime(0.28, burstAt + 0.015);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, burstAt + 0.58);
    boomOsc.connect(boomGain);
    boomGain.connect(bus);
    boomOsc.start(burstAt);
    boomOsc.stop(burstAt + 0.62);

    // Harmonic golden chord as the modal expands
    [261.63, 392.0, 523.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, burstAt + idx * 0.025);
      g.gain.setValueAtTime(0.0001, burstAt + idx * 0.025);
      g.gain.linearRampToValueAtTime(0.055, burstAt + idx * 0.025 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, burstAt + 0.72);
      osc.connect(g);
      g.connect(bus);
      osc.start(burstAt + idx * 0.025);
      osc.stop(burstAt + 0.76);
    });
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Synchronized director's clapperboard sweep, sharp wooden CLAP impact,
 * scattering air burst, and cinema reveal chord for AuctionClapperboardTransition.
 */
export function playClapperboardTransitionSound(muted: boolean): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    // 1. Swoop-in slide as the giant slate enters (0.00s -> 0.50s)
    const swoopSrc = ctx.createBufferSource();
    swoopSrc.buffer = getNoiseBuffer(ctx);
    const swoopFilter = ctx.createBiquadFilter();
    swoopFilter.type = 'bandpass';
    swoopFilter.frequency.setValueAtTime(260, now);
    swoopFilter.frequency.exponentialRampToValueAtTime(980, now + 0.42);
    swoopFilter.Q.value = 1.6;
    const swoopGain = ctx.createGain();
    swoopGain.gain.setValueAtTime(0.0001, now);
    swoopGain.gain.linearRampToValueAtTime(0.13, now + 0.08);
    swoopGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
    swoopSrc.connect(swoopFilter);
    swoopFilter.connect(swoopGain);
    swoopGain.connect(bus);
    swoopSrc.start(now);
    swoopSrc.stop(now + 0.52);

    // Subtle hinge click at anticipation lift (0.56s)
    const tickAt = now + 0.56;
    const tickOsc = ctx.createOscillator();
    const tickGain = ctx.createGain();
    tickOsc.type = 'square';
    tickOsc.frequency.setValueAtTime(1240, tickAt);
    tickOsc.frequency.exponentialRampToValueAtTime(420, tickAt + 0.03);
    tickGain.gain.setValueAtTime(0.0001, tickAt);
    tickGain.gain.linearRampToValueAtTime(0.055, tickAt + 0.003);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, tickAt + 0.04);
    tickOsc.connect(tickGain);
    tickGain.connect(bus);
    tickOsc.start(tickAt);
    tickOsc.stop(tickAt + 0.05);

    // 2. Sharp wooden CLAP impact + sub punch (0.88s)
    const clapAt = now + 0.88;
    const clapNoise = ctx.createBufferSource();
    clapNoise.buffer = getNoiseBuffer(ctx);
    const clapFilter = ctx.createBiquadFilter();
    clapFilter.type = 'bandpass';
    clapFilter.frequency.setValueAtTime(1650, clapAt);
    clapFilter.Q.value = 1.2;
    const clapGain = ctx.createGain();
    clapGain.gain.setValueAtTime(0.0001, clapAt);
    clapGain.gain.linearRampToValueAtTime(0.42, clapAt + 0.003);
    clapGain.gain.exponentialRampToValueAtTime(0.0001, clapAt + 0.14);
    clapNoise.connect(clapFilter);
    clapFilter.connect(clapGain);
    clapGain.connect(bus);
    clapNoise.start(clapAt);
    clapNoise.stop(clapAt + 0.18);

    // Woody slap transient body
    const woodOsc = ctx.createOscillator();
    const woodGain = ctx.createGain();
    woodOsc.type = 'triangle';
    woodOsc.frequency.setValueAtTime(480, clapAt);
    woodOsc.frequency.exponentialRampToValueAtTime(135, clapAt + 0.085);
    woodGain.gain.setValueAtTime(0.0001, clapAt);
    woodGain.gain.linearRampToValueAtTime(0.28, clapAt + 0.004);
    woodGain.gain.exponentialRampToValueAtTime(0.0001, clapAt + 0.11);
    woodOsc.connect(woodGain);
    woodGain.connect(bus);
    woodOsc.start(clapAt);
    woodOsc.stop(clapAt + 0.12);

    // Screen-shake sub-bass thump
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(115, clapAt);
    subOsc.frequency.exponentialRampToValueAtTime(34, clapAt + 0.36);
    subGain.gain.setValueAtTime(0.0001, clapAt);
    subGain.gain.linearRampToValueAtTime(0.32, clapAt + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.0001, clapAt + 0.38);
    subOsc.connect(subGain);
    subGain.connect(bus);
    subOsc.start(clapAt);
    subOsc.stop(clapAt + 0.42);

    // 3. Scatter air burst as the old UI blows away (0.90s -> 1.48s)
    const burstSrc = ctx.createBufferSource();
    burstSrc.buffer = getNoiseBuffer(ctx);
    const burstFilter = ctx.createBiquadFilter();
    burstFilter.type = 'highpass';
    burstFilter.frequency.setValueAtTime(620, clapAt + 0.02);
    burstFilter.frequency.exponentialRampToValueAtTime(2200, clapAt + 0.56);
    const burstGain = ctx.createGain();
    burstGain.gain.setValueAtTime(0.0001, clapAt + 0.02);
    burstGain.gain.linearRampToValueAtTime(0.14, clapAt + 0.06);
    burstGain.gain.exponentialRampToValueAtTime(0.0001, clapAt + 0.58);
    burstSrc.connect(burstFilter);
    burstFilter.connect(burstGain);
    burstGain.connect(bus);
    burstSrc.start(clapAt + 0.02);
    burstSrc.stop(clapAt + 0.62);

    // 4. Warm golden cinema chord when the wheel appears (1.46s)
    const revealAt = now + 1.46;
    [220.0, 329.63, 440.0].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, revealAt + idx * 0.03);
      g.gain.setValueAtTime(0.0001, revealAt + idx * 0.03);
      g.gain.linearRampToValueAtTime(0.052, revealAt + idx * 0.03 + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0001, revealAt + 0.72);
      osc.connect(g);
      g.connect(bus);
      osc.start(revealAt + idx * 0.03);
      osc.stop(revealAt + 0.76);
    });
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Synchronized Snezhok rope-drag soundscape:
 * - 5 rhythmic heavy stick-slip wooden creaks + floor scrape + boot steps (0.0s -> 2.70s)
 * - Final heroic creaking pull + heavy settling thud as the auction window locks in (2.75s -> 3.55s)
 * - Cushioned horizontal flop thump when Snezhok collapses (3.86s)
 * - Soft rhythmic panting inhales/exhales while she catches her breath (4.15s -> 6.05s)
 * Returns a cleanup callback that smoothly silences any remaining scheduled audio if aborted early.
 */
export function playSnezhokDragTransitionSound(muted: boolean): () => void {
  if (muted) return () => {};
  const audio = getInputBus();
  if (!audio) return () => {};
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  let master: GainNode | null = null;

  try {
    const now = ctx.currentTime;
    master = ctx.createGain();
    master.gain.setValueAtTime(1, now);
    master.connect(bus);

    const scheduleCreak = (
      startOffsetSec: number,
      durationSec: number,
      baseFreq: number,
      peakFreq: number,
      volume: number
    ) => {
      if (!master) return;
      const t0 = now + startOffsetSec;
      const tEnd = t0 + durationSec;

      // Stick-slip wooden groan: sawtooth modulated by chatter LFO through tight formant bandpass
      const carrier = ctx.createOscillator();
      carrier.type = 'sawtooth';
      carrier.frequency.setValueAtTime(baseFreq, t0);
      carrier.frequency.exponentialRampToValueAtTime(peakFreq, t0 + durationSec * 0.58);
      carrier.frequency.exponentialRampToValueAtTime(baseFreq * 0.84, tEnd);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(19, t0);
      lfo.frequency.linearRampToValueAtTime(31, t0 + durationSec * 0.65);
      lfo.frequency.linearRampToValueAtTime(14, tEnd);

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(baseFreq * 0.28, t0);
      lfo.connect(lfoDepth);
      lfoDepth.connect(carrier.frequency);

      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(560, t0);
      formant.frequency.exponentialRampToValueAtTime(920, t0 + durationSec * 0.55);
      formant.frequency.exponentialRampToValueAtTime(480, tEnd);
      formant.Q.value = 4.2;

      const creakGain = ctx.createGain();
      creakGain.gain.setValueAtTime(0.0001, t0);
      creakGain.gain.linearRampToValueAtTime(volume, t0 + Math.min(0.06, durationSec * 0.2));
      creakGain.gain.setValueAtTime(volume * 0.86, t0 + durationSec * 0.72);
      creakGain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      carrier.connect(formant);
      formant.connect(creakGain);
      creakGain.connect(master);

      carrier.start(t0);
      lfo.start(t0);
      carrier.stop(tEnd + 0.03);
      lfo.stop(tEnd + 0.03);

      // Heavy floor friction scrape noise underneath the creak
      const scrapeSrc = ctx.createBufferSource();
      scrapeSrc.buffer = getNoiseBuffer(ctx);
      const scrapeFilter = ctx.createBiquadFilter();
      scrapeFilter.type = 'bandpass';
      scrapeFilter.frequency.setValueAtTime(300, t0);
      scrapeFilter.frequency.linearRampToValueAtTime(440, t0 + durationSec * 0.5);
      scrapeFilter.Q.value = 1.4;
      const scrapeGain = ctx.createGain();
      scrapeGain.gain.setValueAtTime(0.0001, t0);
      scrapeGain.gain.linearRampToValueAtTime(volume * 0.55, t0 + 0.05);
      scrapeGain.gain.exponentialRampToValueAtTime(0.0001, tEnd);
      scrapeSrc.connect(scrapeFilter);
      scrapeFilter.connect(scrapeGain);
      scrapeGain.connect(master);
      scrapeSrc.start(t0);
      scrapeSrc.stop(tEnd + 0.04);
    };

    const scheduleStep = (startOffsetSec: number, gainLevel = 0.075) => {
      if (!master) return;
      const t0 = now + startOffsetSec;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(145, t0);
      osc.frequency.exponentialRampToValueAtTime(52, t0 + 0.075);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainLevel, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.085);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.095);
    };

    // 1. Five rhythmic stick-slip dragging heaves (0.00s -> 2.70s, 540ms per heave)
    const heavePitchVariants: ReadonlyArray<[number, number]> = [
      [158, 224],
      [172, 248],
      [150, 214],
      [182, 266],
      [164, 244],
    ];
    heavePitchVariants.forEach(([lo, hi], idx) => {
      const cycleStart = idx * 0.54;
      scheduleStep(cycleStart + 0.04, 0.065);
      scheduleStep(cycleStart + 0.31, 0.06);
      scheduleCreak(cycleStart + 0.09, 0.34, lo, hi, 0.145);
    });

    // 2. Smooth elastic whoosh + soft settling click as the auction frame stretches itself across the remaining gap (2.74s -> 3.24s)
    const stretchAt = now + 2.74;
    const stretchSrc = ctx.createBufferSource();
    stretchSrc.buffer = getNoiseBuffer(ctx);
    const stretchFilter = ctx.createBiquadFilter();
    stretchFilter.type = 'bandpass';
    stretchFilter.frequency.setValueAtTime(280, stretchAt);
    stretchFilter.frequency.exponentialRampToValueAtTime(760, stretchAt + 0.36);
    stretchFilter.Q.value = 1.6;
    const stretchGain = ctx.createGain();
    stretchGain.gain.setValueAtTime(0.0001, stretchAt);
    stretchGain.gain.linearRampToValueAtTime(0.085, stretchAt + 0.08);
    stretchGain.gain.exponentialRampToValueAtTime(0.0001, stretchAt + 0.46);
    stretchSrc.connect(stretchFilter);
    stretchFilter.connect(stretchGain);
    stretchGain.connect(master);
    stretchSrc.start(stretchAt);
    stretchSrc.stop(stretchAt + 0.5);

    const lockAt = now + 3.22;
    const lockOsc = ctx.createOscillator();
    const lockGain = ctx.createGain();
    lockOsc.type = 'sine';
    lockOsc.frequency.setValueAtTime(118, lockAt);
    lockOsc.frequency.exponentialRampToValueAtTime(42, lockAt + 0.18);
    lockGain.gain.setValueAtTime(0.0001, lockAt);
    lockGain.gain.linearRampToValueAtTime(0.16, lockAt + 0.008);
    lockGain.gain.exponentialRampToValueAtTime(0.0001, lockAt + 0.21);
    lockOsc.connect(lockGain);
    lockGain.connect(master);
    lockOsc.start(lockAt);
    lockOsc.stop(lockAt + 0.24);

    // 3. Cushioned horizontal flop thud when Snezhok collapses onto the floor (2.98s)
    const flopAt = now + 2.98;
    const flopOsc = ctx.createOscillator();
    const flopGain = ctx.createGain();
    flopOsc.type = 'sine';
    flopOsc.frequency.setValueAtTime(138, flopAt);
    flopOsc.frequency.exponentialRampToValueAtTime(46, flopAt + 0.18);
    flopGain.gain.setValueAtTime(0.0001, flopAt);
    flopGain.gain.linearRampToValueAtTime(0.19, flopAt + 0.008);
    flopGain.gain.exponentialRampToValueAtTime(0.0001, flopAt + 0.21);
    flopOsc.connect(flopGain);
    flopGain.connect(master);
    flopOsc.start(flopAt);
    flopOsc.stop(flopAt + 0.24);

    const flopPuff = ctx.createBufferSource();
    flopPuff.buffer = getNoiseBuffer(ctx);
    const flopFilter = ctx.createBiquadFilter();
    flopFilter.type = 'bandpass';
    flopFilter.frequency.setValueAtTime(460, flopAt);
    flopFilter.Q.value = 1.1;
    const flopPuffGain = ctx.createGain();
    flopPuffGain.gain.setValueAtTime(0.0001, flopAt);
    flopPuffGain.gain.linearRampToValueAtTime(0.085, flopAt + 0.014);
    flopPuffGain.gain.exponentialRampToValueAtTime(0.0001, flopAt + 0.16);
    flopPuff.connect(flopFilter);
    flopFilter.connect(flopPuffGain);
    flopPuffGain.connect(master);
    flopPuff.start(flopAt);
    flopPuff.stop(flopAt + 0.2);

    // 4. Rhythmic tired panting (4 soft inhales & exhales from 3.24s -> 5.35s)
    const breathStarts = [3.24, 3.8, 4.36, 4.92];
    breathStarts.forEach((offset, idx) => {
      if (!master) return;
      const decay = 1 - idx * 0.14;
      const tIn = now + offset;
      const tOut = tIn + 0.22;

      // Quick light inhale
      const inSrc = ctx.createBufferSource();
      inSrc.buffer = getNoiseBuffer(ctx);
      const inFilter = ctx.createBiquadFilter();
      inFilter.type = 'bandpass';
      inFilter.frequency.setValueAtTime(880, tIn);
      inFilter.frequency.linearRampToValueAtTime(1180, tIn + 0.16);
      inFilter.Q.value = 2.6;
      const inGain = ctx.createGain();
      inGain.gain.setValueAtTime(0.0001, tIn);
      inGain.gain.linearRampToValueAtTime(0.036 * decay, tIn + 0.07);
      inGain.gain.exponentialRampToValueAtTime(0.0001, tIn + 0.19);
      inSrc.connect(inFilter);
      inFilter.connect(inGain);
      inGain.connect(master);
      inSrc.start(tIn);
      inSrc.stop(tIn + 0.21);

      // Warm tired exhale ("хааах...")
      const outSrc = ctx.createBufferSource();
      outSrc.buffer = getNoiseBuffer(ctx);
      const outFilter = ctx.createBiquadFilter();
      outFilter.type = 'bandpass';
      outFilter.frequency.setValueAtTime(720, tOut);
      outFilter.frequency.exponentialRampToValueAtTime(410, tOut + 0.26);
      outFilter.Q.value = 2.2;
      const outGain = ctx.createGain();
      outGain.gain.setValueAtTime(0.0001, tOut);
      outGain.gain.linearRampToValueAtTime(0.056 * decay, tOut + 0.05);
      outGain.gain.exponentialRampToValueAtTime(0.0001, tOut + 0.28);
      outSrc.connect(outFilter);
      outFilter.connect(outGain);
      outGain.connect(master);
      outSrc.start(tOut);
      outSrc.stop(tOut + 0.31);
    });
  } catch {
    // ignore Web Audio failure
  }

  return () => {
    if (!master) return;
    try {
      const stopAt = ctx.currentTime;
      master.gain.cancelScheduledValues(stopAt);
      master.gain.setValueAtTime(master.gain.value, stopAt);
      master.gain.linearRampToValueAtTime(0.0001, stopAt + 0.06);
    } catch {
      // ignore
    }
  };
}

/**
 * Light springy hop-in sound + soft boot landing tap when Snezhok jumps into the wheel to spin it.
 */
export function playSnezhokWheelHopInSound(muted: boolean): void {
  if (muted) return;
  const audio = getInputBus();
  if (!audio) return;
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const now = ctx.currentTime;

    // 1. Cute cartoon upward hop boing (0.00s -> 0.22s)
    const hopOsc = ctx.createOscillator();
    const hopGain = ctx.createGain();
    hopOsc.type = 'triangle';
    hopOsc.frequency.setValueAtTime(240, now);
    hopOsc.frequency.exponentialRampToValueAtTime(520, now + 0.16);
    hopOsc.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    hopGain.gain.setValueAtTime(0.0001, now);
    hopGain.gain.linearRampToValueAtTime(0.11, now + 0.025);
    hopGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
    hopOsc.connect(hopGain);
    hopGain.connect(bus);
    hopOsc.start(now);
    hopOsc.stop(now + 0.25);

    // 2. Soft boot landing tap on the inner rim (0.34s)
    const landAt = now + 0.34;
    const landOsc = ctx.createOscillator();
    const landGain = ctx.createGain();
    landOsc.type = 'sine';
    landOsc.frequency.setValueAtTime(165, landAt);
    landOsc.frequency.exponentialRampToValueAtTime(62, landAt + 0.085);
    landGain.gain.setValueAtTime(0.0001, landAt);
    landGain.gain.linearRampToValueAtTime(0.12, landAt + 0.008);
    landGain.gain.exponentialRampToValueAtTime(0.0001, landAt + 0.095);
    landOsc.connect(landGain);
    landGain.connect(bus);
    landOsc.start(landAt);
    landOsc.stop(landAt + 0.11);
  } catch {
    // ignore Web Audio failure
  }
}

/**
 * Comic stumble squeak + cartoon slide-whistle fly-off + distant soft thud
 * when Snezhok trips on the slowing wheel and gets flung off.
 */
export function playSnezhokWheelTripAndFlingSound(muted: boolean): () => void {
  if (muted) return () => {};
  const audio = getInputBus();
  if (!audio) return () => {};
  const { ctx, bus } = audio;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  let master: GainNode | null = null;

  try {
    const now = ctx.currentTime;
    master = ctx.createGain();
    master.gain.setValueAtTime(1, now);
    master.connect(bus);

    // 1. Comic slip / trip squeak (0.00s -> 0.22s)
    const slipOsc = ctx.createOscillator();
    const slipGain = ctx.createGain();
    slipOsc.type = 'sawtooth';
    slipOsc.frequency.setValueAtTime(580, now);
    slipOsc.frequency.exponentialRampToValueAtTime(290, now + 0.08);
    slipOsc.frequency.exponentialRampToValueAtTime(840, now + 0.19);
    const slipFilter = ctx.createBiquadFilter();
    slipFilter.type = 'bandpass';
    slipFilter.frequency.setValueAtTime(780, now);
    slipFilter.Q.value = 2.6;
    slipGain.gain.setValueAtTime(0.0001, now);
    slipGain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    slipGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    slipOsc.connect(slipFilter);
    slipFilter.connect(slipGain);
    slipGain.connect(master);
    slipOsc.start(now);
    slipOsc.stop(now + 0.24);

    // 2. Whoosh + classic cartoon arc whistle as Snezhok gets catapulted off the wheel (0.44s -> 1.38s)
    const flingAt = now + 0.44;
    const whistleOsc = ctx.createOscillator();
    const whistleGain = ctx.createGain();
    whistleOsc.type = 'sine';
    whistleOsc.frequency.setValueAtTime(520, flingAt);
    whistleOsc.frequency.exponentialRampToValueAtTime(980, flingAt + 0.24);
    whistleOsc.frequency.exponentialRampToValueAtTime(250, flingAt + 0.92);
    whistleGain.gain.setValueAtTime(0.0001, flingAt);
    whistleGain.gain.linearRampToValueAtTime(0.075, flingAt + 0.06);
    whistleGain.gain.setValueAtTime(0.065, flingAt + 0.45);
    whistleGain.gain.exponentialRampToValueAtTime(0.0001, flingAt + 0.94);
    whistleOsc.connect(whistleGain);
    whistleGain.connect(master);
    whistleOsc.start(flingAt);
    whistleOsc.stop(flingAt + 0.96);

    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = getNoiseBuffer(ctx);
    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.frequency.setValueAtTime(420, flingAt);
    whooshFilter.frequency.exponentialRampToValueAtTime(1400, flingAt + 0.22);
    whooshFilter.frequency.exponentialRampToValueAtTime(340, flingAt + 0.65);
    whooshFilter.Q.value = 1.6;
    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.0001, flingAt);
    whooshGain.gain.linearRampToValueAtTime(0.09, flingAt + 0.05);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, flingAt + 0.68);
    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(master);
    whooshSrc.start(flingAt);
    whooshSrc.stop(flingAt + 0.72);

    // 3. Soft distant comedic thud off-screen (1.40s)
    const thudAt = now + 1.4;
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(128, thudAt);
    thudOsc.frequency.exponentialRampToValueAtTime(42, thudAt + 0.16);
    thudGain.gain.setValueAtTime(0.0001, thudAt);
    thudGain.gain.linearRampToValueAtTime(0.11, thudAt + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, thudAt + 0.18);
    thudOsc.connect(thudGain);
    thudGain.connect(master);
    thudOsc.start(thudAt);
    thudOsc.stop(thudAt + 0.2);
  } catch {
    // ignore Web Audio failure
  }

  return () => {
    if (!master) return;
    try {
      const stopAt = ctx.currentTime;
      master.gain.cancelScheduledValues(stopAt);
      master.gain.setValueAtTime(master.gain.value, stopAt);
      master.gain.linearRampToValueAtTime(0.0001, stopAt + 0.05);
    } catch {
      // ignore
    }
  };
}

export function resetWheelAudioForTests(): void {
  lastTickTimestampMs = 0;
}
