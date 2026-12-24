/**
 * Procedural Web Audio API sound effects synthesizer for "Хроники Элдории".
 * Warm pixel-fantasy instrumentation (soft triangle/sine/filtered square voices,
 * pentatonic ancient-seal chimes, parchment flourishes, and stone-vault resonance).
 * Zero external assets, lazy AudioContext activation on user gesture, localStorage mute persistence.
 */

const SFX_MUTE_STORAGE_KEY = 'eldoria_rpg_sfx_muted';

export type NpcVoiceTone = 'warm' | 'noble' | 'mystic' | 'mischief';

let sharedAudioCtx: AudioContext | null = null;
let cachedMuted: boolean | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function isRpgSfxMuted(): boolean {
  if (cachedMuted !== null) return cachedMuted;
  if (typeof window === 'undefined') return false;
  try {
    cachedMuted = window.localStorage.getItem(SFX_MUTE_STORAGE_KEY) === '1';
  } catch {
    cachedMuted = false;
  }
  return cachedMuted;
}

export function setRpgSfxMuted(muted: boolean): void {
  cachedMuted = muted;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SFX_MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface ToneOptions {
  freq: number;
  endFreq?: number;
  startOffset?: number;
  duration: number;
  volume?: number;
  type?: OscillatorType;
  attack?: number;
  filterFreq?: number;
  isDialogue?: boolean;
}

const activeDialogueNodes = new Set<{ osc: OscillatorNode; gain: GainNode }>();

function stopDialogueWebAudio(): void {
  for (const entry of activeDialogueNodes) {
    try {
      entry.osc.onended = null;
      entry.osc.stop();
    } catch {
      // Oscillator may already be stopped
    }
    try {
      entry.gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }
  activeDialogueNodes.clear();
}

function scheduleTone(ctx: AudioContext, opts: ToneOptions): void {
  const now = ctx.currentTime + (opts.startOffset ?? 0);
  const attack = opts.attack ?? 0.012;
  const peakVol = Math.max(0.001, Math.min(0.28, opts.volume ?? 0.1));

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + opts.duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakVol, now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, now);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(ctx.destination);
  if (opts.isDialogue) {
    const entry = { osc, gain };
    activeDialogueNodes.add(entry);
    osc.onended = () => {
      activeDialogueNodes.delete(entry);
    };
  }
  osc.start(now);
  osc.stop(now + opts.duration + 0.03);
}

const cachedNoiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

function getSharedNoiseBuffer(ctx: AudioContext): AudioBuffer {
  let buf = cachedNoiseBuffers.get(ctx);
  if (!buf) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
    buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    cachedNoiseBuffers.set(ctx, buf);
  }
  return buf;
}

function scheduleNoiseBurst(
  ctx: AudioContext,
  startOffset: number,
  duration: number,
  filterFreq: number,
  volume: number
): void {
  const now = ctx.currentTime + startOffset;
  const src = ctx.createBufferSource();
  src.buffer = getSharedNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, now);
  filter.Q.setValueAtTime(1.4, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.0001, volume), now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.01, duration));

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  const maxOffset = Math.max(0, src.buffer.duration - duration - 0.005);
  const randOffset = maxOffset > 0 ? Math.random() * maxOffset : 0;
  src.start(now, randOffset, duration);
}

/**
 * Resolves a character-appropriate voice tone for an NPC sprite/ID.
 */
export function getNpcVoiceTone(npcId: string): NpcVoiceTone {
  if (
    npcId.includes('archmage') ||
    npcId.includes('chronicler') ||
    npcId.includes('priestess') ||
    npcId.includes('jeweler') ||
    npcId.includes('herbalist')
  ) {
    return 'mystic';
  }
  if (
    npcId.includes('informant') ||
    npcId.includes('peddler') ||
    npcId.includes('bard')
  ) {
    return 'mischief';
  }
  if (npcId.includes('commander') || npcId.includes('mayor') || npcId.includes('aman')) {
    return 'noble';
  }
  return 'warm';
}

/**
 * Atmospheric pixel-RPG greeting voice cadence when opening a conversation with an NPC.
 */
export function playNpcDialogueOpenSfx(tone: NpcVoiceTone = 'warm'): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const patterns: Record<NpcVoiceTone, { notes: number[]; type: OscillatorType; filter: number }> = {
    warm: { notes: [293.66, 329.63, 392.0], type: 'triangle', filter: 1400 },
    noble: { notes: [261.63, 329.63, 392.0], type: 'triangle', filter: 1650 },
    mystic: { notes: [392.0, 493.88, 587.33], type: 'sine', filter: 2200 },
    mischief: { notes: [349.23, 440.0, 392.0, 523.25], type: 'square', filter: 1100 },
  };

  stopDialogueWebAudio();
  const preset = patterns[tone];
  preset.notes.forEach((freq, idx) => {
    scheduleTone(ctx, {
      freq,
      endFreq: freq * 1.03,
      startOffset: idx * 0.055,
      duration: 0.11,
      volume: preset.type === 'square' ? 0.045 : 0.09,
      type: preset.type,
      attack: 0.008,
      filterFreq: preset.filter,
      isDialogue: true,
    });
  });
}

const AMAN_GREETING_AUDIO_URL =
  '/assets/aistudio/Generated_Audio_December_17__2026_-_8_19PM_e5552006.ogg';

let activeCustomAudioEl: HTMLAudioElement | null = null;
let activeCustomAudioUrl = '';
let activePlayingCustomAudioUrl: string | null = null;
let activeCustomAudioToken = 0;
let activeCustomAudioSequenceId = 0;
const customAudioStateListeners = new Set<(url: string | null) => void>();

function notifyCustomAudioState(url: string | null): void {
  activePlayingCustomAudioUrl = url;
  customAudioStateListeners.forEach((listener) => {
    try {
      listener(url);
    } catch {
      // Ignore listener errors
    }
  });
}

export function isCustomAudioTrackPlaying(url?: string | null): boolean {
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  if (!cleanUrl || !activePlayingCustomAudioUrl) return false;
  if (activeCustomAudioEl && activeCustomAudioEl.ended) return false;
  return activePlayingCustomAudioUrl === cleanUrl;
}

export function subscribeCustomAudioState(
  listener: (activeUrl: string | null) => void
): () => void {
  customAudioStateListeners.add(listener);
  listener(activePlayingCustomAudioUrl);
  return () => {
    customAudioStateListeners.delete(listener);
  };
}

export function stopCustomAudioTrack(): void {
  activeCustomAudioToken += 1;
  activeCustomAudioSequenceId += 1;
  if (activeCustomAudioEl) {
    activeCustomAudioEl.onended = null;
    activeCustomAudioEl.onerror = null;
    activeCustomAudioEl.pause();
    try {
      activeCustomAudioEl.currentTime = 0;
    } catch {
      // Ignore if audio metadata is not yet loaded
    }
    activeCustomAudioEl = null;
    activeCustomAudioUrl = '';
  }
  notifyCustomAudioState(null);
}

export function stopDialogueAudio(): void {
  stopCustomAudioTrack();
  stopDialogueWebAudio();
}

function playSingleCustomAudioInternal(
  url: string,
  token: number,
  options?: {
    forceUnmuted?: boolean;
    volume?: number;
    onEnded?: () => void;
    onFailed?: () => void;
  }
): boolean {
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  if (!cleanUrl) return false;
  if (!options?.forceUnmuted && isRpgSfxMuted()) return false;
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;

  let settled = false;
  const finishOnce = (el: HTMLAudioElement | null, failed: boolean) => {
    if (settled) return;
    settled = true;
    if (token !== activeCustomAudioToken) return;
    if (el && activeCustomAudioEl !== el) return;
    notifyCustomAudioState(null);
    if (failed) {
      if (options?.onFailed) {
        options.onFailed();
      } else {
        options?.onEnded?.();
      }
      return;
    }
    options?.onEnded?.();
  };

  try {
    if (activeCustomAudioEl) {
      activeCustomAudioEl.onended = null;
      activeCustomAudioEl.onerror = null;
      activeCustomAudioEl.pause();
    }
    const el = new Audio(cleanUrl);
    activeCustomAudioEl = el;
    activeCustomAudioUrl = cleanUrl;
    el.preload = 'auto';
    el.volume = options?.volume ?? 0.85;
    el.onended = () => finishOnce(el, false);
    el.onerror = () => finishOnce(el, true);
    notifyCustomAudioState(cleanUrl);
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => finishOnce(el, true));
    }
    return true;
  } catch {
    finishOnce(null, true);
    return false;
  }
}

/**
 * Plays any custom NPC/dialogue audio track URL (respecting mute setting unless forced).
 * Stops any previously playing custom dialogue track or sequence to prevent overlap.
 */
export function playCustomAudioTrack(
  url: string,
  options?: { forceUnmuted?: boolean; volume?: number; onEnded?: () => void }
): boolean {
  stopDialogueWebAudio();
  activeCustomAudioSequenceId += 1;
  activeCustomAudioToken += 1;
  const token = activeCustomAudioToken;
  return playSingleCustomAudioInternal(url, token, options);
}

/**
 * Plays an ordered list of dialogue audio URLs sequentially without overlapping.
 * Advances to the next track only on natural completion so autoplay blocks or load errors
 * never fast-forward past unread dialogue lines.
 */
export function playCustomAudioSequence(
  urls: readonly string[],
  options?: {
    forceUnmuted?: boolean;
    volume?: number;
    onTrackChange?: (url: string | null, index: number) => void;
  }
): boolean {
  const cleanUrls = urls.map((u) => u.trim()).filter(Boolean);
  if (cleanUrls.length === 0) return false;
  if (!options?.forceUnmuted && isRpgSfxMuted()) return false;

  stopDialogueWebAudio();
  activeCustomAudioSequenceId += 1;
  const sequenceId = activeCustomAudioSequenceId;

  const playAt = (index: number): boolean => {
    if (sequenceId !== activeCustomAudioSequenceId) return false;
    if (index >= cleanUrls.length) {
      options?.onTrackChange?.(null, -1);
      return false;
    }
    const url = cleanUrls[index];
    activeCustomAudioToken += 1;
    const trackToken = activeCustomAudioToken;
    options?.onTrackChange?.(url, index);
    return playSingleCustomAudioInternal(url, trackToken, {
      forceUnmuted: options?.forceUnmuted,
      volume: options?.volume,
      onEnded: () => {
        if (sequenceId !== activeCustomAudioSequenceId) return;
        playAt(index + 1);
      },
      onFailed: () => {
        if (sequenceId !== activeCustomAudioSequenceId) return;
        options?.onTrackChange?.(null, -1);
      },
    });
  };

  return playAt(0);
}

/**
 * Plays Aman's attached greeting voice line (or custom override URL).
 */
export function playAmanGreetingVoiceSfx(
  forceUnmuted = false,
  customUrl?: string
): boolean {
  return playCustomAudioTrack(customUrl || AMAN_GREETING_AUDIO_URL, { forceUnmuted });
}

/**
 * Soft parchment rustle + subtle wooden pip when entering a dialogue scene or building.
 */
export function playDialogueSceneSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  scheduleNoiseBurst(ctx, 0, 0.075, 1900, 0.045);
  scheduleTone(ctx, {
    freq: 440,
    endFreq: 523.25,
    startOffset: 0.02,
    duration: 0.13,
    volume: 0.075,
    type: 'triangle',
    filterFreq: 1800,
  });
}

/**
 * Heroic medieval parchment + rising harp/horn flourish when accepting a quest.
 */
export function playQuestAcceptSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  // Soft parchment unfurl
  scheduleNoiseBurst(ctx, 0, 0.09, 2200, 0.05);

  // Rising D-major medieval arpeggio (D4 -> F#4 -> A4 -> D5)
  const notes = [293.66, 369.99, 440.0, 587.33];
  notes.forEach((freq, i) => {
    scheduleTone(ctx, {
      freq,
      startOffset: 0.03 + i * 0.075,
      duration: i === notes.length - 1 ? 0.42 : 0.2,
      volume: i === notes.length - 1 ? 0.12 : 0.095,
      type: 'triangle',
      filterFreq: 2100,
    });
  });

  // Warm harmonic fifth undertone on final note
  scheduleTone(ctx, {
    freq: 440.0,
    startOffset: 0.255,
    duration: 0.38,
    volume: 0.055,
    type: 'sine',
  });
}

/**
 * Skill-check dice roll + uplifting success chime or comedic failure slide.
 */
export function playQuestChoiceOutcomeSfx(passed: boolean): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  // Quick wooden dice clicks
  scheduleNoiseBurst(ctx, 0, 0.03, 1600, 0.06);
  scheduleNoiseBurst(ctx, 0.055, 0.03, 2100, 0.05);

  if (passed) {
    scheduleTone(ctx, {
      freq: 523.25,
      startOffset: 0.1,
      duration: 0.18,
      volume: 0.095,
      type: 'triangle',
      filterFreq: 2400,
    });
    scheduleTone(ctx, {
      freq: 659.25,
      startOffset: 0.18,
      duration: 0.26,
      volume: 0.105,
      type: 'triangle',
      filterFreq: 2600,
    });
  } else {
    // Playful comedic descending two-note plunk
    scheduleTone(ctx, {
      freq: 311.13,
      endFreq: 293.66,
      startOffset: 0.1,
      duration: 0.18,
      volume: 0.09,
      type: 'triangle',
      filterFreq: 1100,
    });
    scheduleTone(ctx, {
      freq: 261.63,
      endFreq: 220.0,
      startOffset: 0.24,
      duration: 0.28,
      volume: 0.085,
      type: 'sawtooth',
      filterFreq: 750,
    });
  }
}

/**
 * Warm victorious tavern-harp chord when completing a standard quest.
 */
export function playQuestCompleteSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const chord = [392.0, 493.88, 587.33, 783.99];
  chord.forEach((freq, idx) => {
    scheduleTone(ctx, {
      freq,
      startOffset: idx * 0.07,
      duration: 0.45,
      volume: 0.09,
      type: 'triangle',
      filterFreq: 2400,
    });
  });
}

/**
 * Mystical ancient-seal resonance (warm gong + ascending pentatonic sparkle)
 * when the hero obtains one of the 12 Zodiac Seals!
 */
export function playTalismanObtainSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  // Deep resonant bronze gong foundation
  scheduleTone(ctx, {
    freq: 146.83, // D3
    endFreq: 144.0,
    startOffset: 0,
    duration: 1.15,
    volume: 0.15,
    type: 'sine',
    attack: 0.02,
  });
  scheduleTone(ctx, {
    freq: 220.0, // A3 overtone
    startOffset: 0.01,
    duration: 0.9,
    volume: 0.075,
    type: 'triangle',
    filterFreq: 900,
  });

  // Shimmering D-pentatonic ascending chime cascade (D5 -> E5 -> F#5 -> A5 -> B5 -> D6)
  const pentatonic = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];
  pentatonic.forEach((freq, idx) => {
    const offset = 0.06 + idx * 0.075;
    scheduleTone(ctx, {
      freq,
      startOffset: offset,
      duration: idx === pentatonic.length - 1 ? 0.85 : 0.36,
      volume: idx === pentatonic.length - 1 ? 0.12 : 0.085,
      type: 'sine',
      attack: 0.008,
    });
    // Subtle crystalline octave sparkle
    scheduleTone(ctx, {
      freq: freq * 2,
      startOffset: offset + 0.02,
      duration: 0.22,
      volume: 0.025,
      type: 'sine',
      attack: 0.005,
    });
  });
}

/**
 * Heavy stone vault lock + serene sealing bell chord when depositing a Seal into the Vault.
 */
export function playTalismanVaultSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  // Stone vault thud + latch click
  scheduleTone(ctx, {
    freq: 120,
    endFreq: 52,
    startOffset: 0,
    duration: 0.22,
    volume: 0.16,
    type: 'sine',
    attack: 0.006,
  });
  scheduleNoiseBurst(ctx, 0.08, 0.06, 900, 0.075);

  // Serene sealing harmonic fifth (A4 + E5)
  scheduleTone(ctx, {
    freq: 440.0,
    startOffset: 0.16,
    duration: 0.55,
    volume: 0.09,
    type: 'triangle',
    filterFreq: 1900,
  });
  scheduleTone(ctx, {
    freq: 659.25,
    startOffset: 0.24,
    duration: 0.65,
    volume: 0.095,
    type: 'sine',
  });
}

/**
 * Grand 12-Seal Resonance Fanfare when withdrawing ALL 12 Seals for the Dragon Finale!
 */
export function playAllTwelveTalismansSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  // Imperial gong swell
  scheduleTone(ctx, {
    freq: 110.0, // A2
    endFreq: 108.5,
    startOffset: 0,
    duration: 1.5,
    volume: 0.17,
    type: 'sine',
    attack: 0.03,
  });
  scheduleTone(ctx, {
    freq: 164.81, // E3
    startOffset: 0.02,
    duration: 1.35,
    volume: 0.09,
    type: 'triangle',
    filterFreq: 950,
  });

  // 12-note radiant pentatonic cascade across 2 octaves
  const twelveChimes = [
    293.66, 329.63, 369.99, 440.0, 493.88, 587.33,
    659.25, 739.99, 880.0, 987.77, 1174.66, 1479.98,
  ];
  twelveChimes.forEach((freq, idx) => {
    const offset = 0.05 + idx * 0.055;
    scheduleTone(ctx, {
      freq,
      startOffset: offset,
      duration: idx >= 10 ? 0.9 : 0.35,
      volume: idx >= 10 ? 0.11 : 0.07,
      type: idx % 2 === 0 ? 'triangle' : 'sine',
      filterFreq: 3200,
    });
  });
}

function createFireNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
  color: 'brown' | 'pink'
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const frameCount = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);

  if (color === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < frameCount; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.4));
    }
  } else {
    // Paul Kellet pink-noise approximation for warm turbulent flames
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < frameCount; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, sample));
    }
  }

  return buffer;
}

/**
 * Rich, layered procedural fire soundscape synced to the Eldoria fireplace portal transition:
 * - Hearth ignition thump & deep flame rumble (brown noise)
 * - Swirling turbulent fire vortex whoosh with organic LFO flutter (pink noise)
 * - Crisp wood-fire ember pops & flying spark crackles
 */
export function playEldoriaFirePortalSfx(reducedMotion = false): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const totalDuration = reducedMotion ? 0.85 : 3.45;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(0.85, now + 0.09);
  master.gain.setValueAtTime(0.85, now + totalDuration * 0.68);
  master.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-16, now);
  compressor.knee.setValueAtTime(18, now);
  compressor.ratio.setValueAtTime(4, now);
  compressor.attack.setValueAtTime(0.01, now);
  compressor.release.setValueAtTime(0.2, now);

  master.connect(compressor);
  compressor.connect(ctx.destination);

  // Layer 1: Deep hearth ignition & low flame roar (brown noise)
  const rumbleSource = ctx.createBufferSource();
  rumbleSource.buffer = createFireNoiseBuffer(ctx, totalDuration + 0.1, 'brown');

  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.Q.setValueAtTime(1.2, now);
  rumbleFilter.frequency.setValueAtTime(150, now);
  if (reducedMotion) {
    rumbleFilter.frequency.exponentialRampToValueAtTime(280, now + 0.28);
    rumbleFilter.frequency.exponentialRampToValueAtTime(120, now + totalDuration);
  } else {
    rumbleFilter.frequency.exponentialRampToValueAtTime(360, now + 0.88);
    rumbleFilter.frequency.exponentialRampToValueAtTime(240, now + 2.15);
    rumbleFilter.frequency.exponentialRampToValueAtTime(110, now + totalDuration);
  }

  const rumbleGain = ctx.createGain();
  rumbleGain.gain.setValueAtTime(0.0001, now);
  rumbleGain.gain.linearRampToValueAtTime(0.46, now + (reducedMotion ? 0.14 : 0.42));
  if (!reducedMotion) {
    rumbleGain.gain.linearRampToValueAtTime(0.56, now + 0.96);
    rumbleGain.gain.linearRampToValueAtTime(0.32, now + 2.25);
  }
  rumbleGain.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration);

  rumbleSource.connect(rumbleFilter);
  rumbleFilter.connect(rumbleGain);
  rumbleGain.connect(master);
  rumbleSource.start(now);
  rumbleSource.stop(now + totalDuration + 0.05);

  // Warm hearth ignition sub-whoosh
  const ignitionOsc = ctx.createOscillator();
  const ignitionGain = ctx.createGain();
  ignitionOsc.type = 'sine';
  ignitionOsc.frequency.setValueAtTime(86, now);
  ignitionOsc.frequency.exponentialRampToValueAtTime(42, now + (reducedMotion ? 0.35 : 0.72));
  ignitionGain.gain.setValueAtTime(0.0001, now);
  ignitionGain.gain.linearRampToValueAtTime(0.22, now + 0.06);
  ignitionGain.gain.exponentialRampToValueAtTime(0.0001, now + (reducedMotion ? 0.42 : 0.85));
  ignitionOsc.connect(ignitionGain);
  ignitionGain.connect(master);
  ignitionOsc.start(now);
  ignitionOsc.stop(now + (reducedMotion ? 0.48 : 0.9));

  // Layer 2: Swirling flame tongues (pink noise + swept bandpass + organic LFO flutter)
  const flameSource = ctx.createBufferSource();
  flameSource.buffer = createFireNoiseBuffer(ctx, totalDuration + 0.1, 'pink');

  const flameFilter = ctx.createBiquadFilter();
  flameFilter.type = 'bandpass';
  flameFilter.Q.setValueAtTime(1.15, now);
  flameFilter.frequency.setValueAtTime(320, now);
  if (reducedMotion) {
    flameFilter.frequency.exponentialRampToValueAtTime(920, now + 0.25);
    flameFilter.frequency.exponentialRampToValueAtTime(280, now + totalDuration);
  } else {
    // Swells sharply into the fire vortex flash, then breathes and fades outward
    flameFilter.frequency.exponentialRampToValueAtTime(1240, now + 0.92);
    flameFilter.frequency.exponentialRampToValueAtTime(720, now + 1.95);
    flameFilter.frequency.exponentialRampToValueAtTime(260, now + totalDuration);
  }

  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(reducedMotion ? 5.5 : 4.2, now);
  lfoDepth.gain.setValueAtTime(reducedMotion ? 85 : 135, now);
  lfo.connect(lfoDepth);
  lfoDepth.connect(flameFilter.frequency);

  const flameGain = ctx.createGain();
  flameGain.gain.setValueAtTime(0.0001, now);
  if (reducedMotion) {
    flameGain.gain.linearRampToValueAtTime(0.32, now + 0.18);
    flameGain.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration);
  } else {
    flameGain.gain.linearRampToValueAtTime(0.24, now + 0.35);
    flameGain.gain.linearRampToValueAtTime(0.46, now + 0.94);
    flameGain.gain.linearRampToValueAtTime(0.3, now + 2.05);
    flameGain.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration);
  }

  flameSource.connect(flameFilter);
  flameFilter.connect(flameGain);
  flameGain.connect(master);

  lfo.start(now);
  flameSource.start(now);
  lfo.stop(now + totalDuration + 0.05);
  flameSource.stop(now + totalDuration + 0.05);

  // Layer 3: Wood-fire crackling embers & bright sparks scattered across the transition
  const crackleCount = reducedMotion ? 8 : 30;
  const crackleWindow = totalDuration - 0.18;
  for (let i = 0; i < crackleCount; i++) {
    const progress = i / crackleCount;
    const jitter = (Math.random() - 0.5) * (crackleWindow / crackleCount) * 0.9;
    const offset = Math.max(0.03, Math.min(crackleWindow, progress * crackleWindow + jitter));
    const popDur = 0.009 + Math.random() * 0.016;
    const popFreq = 2100 + Math.random() * 3400;
    // Slightly fuller crackles near ignition & vortex peak, softer as flames fade
    const envScale = progress < 0.72 ? 1 : Math.max(0.25, 1 - (progress - 0.72) / 0.28);
    const popVol = (0.045 + Math.random() * 0.085) * envScale;
    scheduleNoiseBurst(ctx, offset, popDur, popFreq, popVol);
  }

  // Layer 4: Subtle warm golden resonance when "Eldoria" emerges out of the fire
  if (!reducedMotion) {
    scheduleTone(ctx, {
      freq: 293.66, // D4
      endFreq: 296.0,
      startOffset: 0.92,
      duration: 1.55,
      volume: 0.032,
      type: 'sine',
      attack: 0.22,
      filterFreq: 1000,
    });
    scheduleTone(ctx, {
      freq: 440.0, // A4
      endFreq: 443.0,
      startOffset: 1.0,
      duration: 1.4,
      volume: 0.024,
      type: 'triangle',
      attack: 0.25,
      filterFreq: 1200,
    });
  }
}

/**
 * Reverse hearth fire-vortex soundscape for returning from Eldoria back into the Den:
 * - Swirling flame vortex contracting inward
 * - Cozy warm hearth harmonic resolve for "Берлога"
 * - Soft receding fireplace crackle as camera pulls back out of the firebox
 */
export function playDenReturnPortalSfx(reducedMotion = false): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const totalDuration = reducedMotion ? 0.72 : 2.9;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(0.8, now + 0.12);
  master.gain.setValueAtTime(0.75, now + totalDuration * 0.62);
  master.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-16, now);
  compressor.knee.setValueAtTime(18, now);
  compressor.ratio.setValueAtTime(4, now);
  compressor.attack.setValueAtTime(0.01, now);
  compressor.release.setValueAtTime(0.2, now);

  master.connect(compressor);
  compressor.connect(ctx.destination);

  // Reverse vortex whoosh (high -> deep cozy hearth lowpass)
  const flameSource = ctx.createBufferSource();
  flameSource.buffer = createFireNoiseBuffer(ctx, totalDuration + 0.1, 'pink');

  const flameFilter = ctx.createBiquadFilter();
  flameFilter.type = 'bandpass';
  flameFilter.Q.setValueAtTime(1.2, now);
  flameFilter.frequency.setValueAtTime(reducedMotion ? 780 : 1180, now);
  if (reducedMotion) {
    flameFilter.frequency.exponentialRampToValueAtTime(260, now + totalDuration);
  } else {
    flameFilter.frequency.exponentialRampToValueAtTime(640, now + 0.98);
    flameFilter.frequency.exponentialRampToValueAtTime(220, now + totalDuration);
  }

  const flameGain = ctx.createGain();
  flameGain.gain.setValueAtTime(0.0001, now);
  flameGain.gain.linearRampToValueAtTime(0.42, now + 0.25);
  if (!reducedMotion) {
    flameGain.gain.linearRampToValueAtTime(0.5, now + 0.96);
    flameGain.gain.linearRampToValueAtTime(0.24, now + 1.9);
  }
  flameGain.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration);

  flameSource.connect(flameFilter);
  flameFilter.connect(flameGain);
  flameGain.connect(master);
  flameSource.start(now);
  flameSource.stop(now + totalDuration + 0.05);

  // Deep hearth warmth rumble settling into the fireplace
  const rumbleSource = ctx.createBufferSource();
  rumbleSource.buffer = createFireNoiseBuffer(ctx, totalDuration + 0.1, 'brown');
  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.frequency.setValueAtTime(340, now);
  rumbleFilter.frequency.exponentialRampToValueAtTime(115, now + totalDuration);
  const rumbleGain = ctx.createGain();
  rumbleGain.gain.setValueAtTime(0.0001, now);
  rumbleGain.gain.linearRampToValueAtTime(0.45, now + (reducedMotion ? 0.15 : 0.72));
  rumbleGain.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration);
  rumbleSource.connect(rumbleFilter);
  rumbleFilter.connect(rumbleGain);
  rumbleGain.connect(master);
  rumbleSource.start(now);
  rumbleSource.stop(now + totalDuration + 0.05);

  // Descending hearth ember crackles
  const crackleCount = reducedMotion ? 6 : 22;
  const crackleWindow = totalDuration - 0.15;
  for (let i = 0; i < crackleCount; i++) {
    const progress = i / crackleCount;
    const offset = Math.max(0.04, Math.min(crackleWindow, progress * crackleWindow));
    const popDur = 0.009 + Math.random() * 0.014;
    const popFreq = 1900 + Math.random() * 2800;
    const popVol = (0.04 + Math.random() * 0.07) * (1 - progress * 0.55);
    scheduleNoiseBurst(ctx, offset, popDur, popFreq, popVol);
  }

  // Warm cozy descending home chord when "Берлога" appears
  if (!reducedMotion) {
    scheduleTone(ctx, {
      freq: 392.0, // G4 -> warm hearth resolve
      endFreq: 390.0,
      startOffset: 0.92,
      duration: 1.25,
      volume: 0.026,
      type: 'triangle',
      attack: 0.18,
      filterFreq: 1050,
    });
    scheduleTone(ctx, {
      freq: 293.66, // D4
      endFreq: 292.0,
      startOffset: 1.04,
      duration: 1.35,
      volume: 0.03,
      type: 'sine',
      attack: 0.2,
      filterFreq: 900,
    });
  }
}


export type CombatSfxKind =
  | 'sword_slash'
  | 'cross_slash'
  | 'axe_cleave'
  | 'dagger_flurry'
  | 'claw_swipe'
  | 'bite_chomp'
  | 'thunder_strike'
  | 'fire_burst'
  | 'arrow_volley'
  | 'parry_shield'
  | 'victory_burst';

/**
 * Crisp procedural Web Audio combat sound effects synchronized with battle VFX.
 * Automatically respects the RPG mute toggle and keeps volume balanced.
 */
export function playCombatVfxSfx(kind: CombatSfxKind, isCrit = false): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const volBoost = isCrit ? 1.25 : 1.0;

  switch (kind) {
    case 'sword_slash':
    case 'cross_slash': {
      scheduleNoiseBurst(ctx, 0, 0.14, 2400, 0.085 * volBoost);
      scheduleTone(ctx, {
        freq: isCrit ? 980 : 760,
        endFreq: 210,
        startOffset: 0.01,
        duration: 0.13,
        volume: 0.065 * volBoost,
        type: 'sawtooth',
        attack: 0.006,
        filterFreq: 2200,
      });
      if (kind === 'cross_slash' || isCrit) {
        scheduleNoiseBurst(ctx, 0.09, 0.15, 2900, 0.09 * volBoost);
        scheduleTone(ctx, {
          freq: 1280,
          endFreq: 320,
          startOffset: 0.095,
          duration: 0.16,
          volume: 0.07 * volBoost,
          type: 'triangle',
          attack: 0.005,
          filterFreq: 3200,
        });
      }
      break;
    }

    case 'axe_cleave': {
      scheduleNoiseBurst(ctx, 0, 0.18, 950, 0.11 * volBoost);
      scheduleTone(ctx, {
        freq: 165,
        endFreq: 48,
        startOffset: 0.04,
        duration: 0.24,
        volume: 0.15 * volBoost,
        type: 'triangle',
        attack: 0.006,
        filterFreq: 480,
      });
      break;
    }

    case 'dagger_flurry': {
      [0, 0.075, 0.15].forEach((offset, idx) => {
        scheduleNoiseBurst(ctx, offset, 0.075, 3400 + idx * 450, 0.068 * volBoost);
        scheduleTone(ctx, {
          freq: 1120 + idx * 180,
          endFreq: 420,
          startOffset: offset,
          duration: 0.08,
          volume: 0.048 * volBoost,
          type: 'triangle',
          attack: 0.004,
          filterFreq: 3400,
        });
      });
      break;
    }

    case 'claw_swipe': {
      [0, 0.05, 0.105].forEach((offset, idx) => {
        scheduleNoiseBurst(ctx, offset, 0.11, 1850 + idx * 520, 0.085 * volBoost);
      });
      scheduleTone(ctx, {
        freq: 320,
        endFreq: 115,
        startOffset: 0.02,
        duration: 0.18,
        volume: 0.075 * volBoost,
        type: 'sawtooth',
        attack: 0.008,
        filterFreq: 950,
      });
      break;
    }

    case 'bite_chomp': {
      scheduleNoiseBurst(ctx, 0.14, 0.09, 1300, 0.11 * volBoost);
      scheduleNoiseBurst(ctx, 0.18, 0.07, 2600, 0.085 * volBoost);
      scheduleTone(ctx, {
        freq: 210,
        endFreq: 52,
        startOffset: 0.14,
        duration: 0.22,
        volume: 0.16 * volBoost,
        type: 'sine',
        attack: 0.005,
      });
      scheduleTone(ctx, {
        freq: 460,
        endFreq: 110,
        startOffset: 0.15,
        duration: 0.11,
        volume: 0.075 * volBoost,
        type: 'sawtooth',
        attack: 0.004,
        filterFreq: 1200,
      });
      break;
    }

    case 'thunder_strike': {
      scheduleNoiseBurst(ctx, 0, 0.09, 4200, 0.13 * volBoost);
      scheduleTone(ctx, {
        freq: 1480,
        endFreq: 180,
        startOffset: 0,
        duration: 0.13,
        volume: 0.07 * volBoost,
        type: 'sawtooth',
        attack: 0.003,
        filterFreq: 3800,
      });
      const now = ctx.currentTime;
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = createFireNoiseBuffer(ctx, 0.72, 'brown');
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now + 0.04);
      filter.frequency.exponentialRampToValueAtTime(78, now + 0.7);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + 0.03);
      gain.gain.linearRampToValueAtTime(0.22 * volBoost, now + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      rumbleSrc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      rumbleSrc.start(now + 0.03);
      rumbleSrc.stop(now + 0.75);
      break;
    }

    case 'fire_burst': {
      const now = ctx.currentTime;
      const fireSrc = ctx.createBufferSource();
      fireSrc.buffer = createFireNoiseBuffer(ctx, 0.56, 'pink');
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(1.1, now);
      filter.frequency.setValueAtTime(280, now);
      filter.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.54);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.2 * volBoost, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      fireSrc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      fireSrc.start(now);
      fireSrc.stop(now + 0.58);
      scheduleTone(ctx, {
        freq: 120,
        endFreq: 48,
        startOffset: 0.01,
        duration: 0.25,
        volume: 0.12 * volBoost,
        type: 'sine',
        attack: 0.008,
      });
      scheduleNoiseBurst(ctx, 0.12, 0.04, 3100, 0.06);
      scheduleNoiseBurst(ctx, 0.24, 0.035, 3700, 0.05);
      break;
    }

    case 'arrow_volley': {
      scheduleTone(ctx, {
        freq: 290,
        endFreq: 160,
        startOffset: 0,
        duration: 0.08,
        volume: 0.075,
        type: 'triangle',
        attack: 0.004,
      });
      scheduleNoiseBurst(ctx, 0.04, 0.12, 3200, 0.065 * volBoost);
      scheduleTone(ctx, {
        freq: 180,
        endFreq: 75,
        startOffset: 0.13,
        duration: 0.1,
        volume: 0.095 * volBoost,
        type: 'sine',
        attack: 0.004,
      });
      break;
    }

    case 'parry_shield': {
      scheduleTone(ctx, {
        freq: 920,
        endFreq: 860,
        startOffset: 0,
        duration: 0.22,
        volume: 0.09,
        type: 'triangle',
        attack: 0.004,
        filterFreq: 3400,
      });
      scheduleTone(ctx, {
        freq: 1380,
        endFreq: 1310,
        startOffset: 0.01,
        duration: 0.26,
        volume: 0.065,
        type: 'sine',
        attack: 0.004,
      });
      break;
    }

    case 'victory_burst': {
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        scheduleTone(ctx, {
          freq,
          startOffset: i * 0.055,
          duration: 0.26,
          volume: 0.075,
          type: 'triangle',
          filterFreq: 2600,
        });
      });
      break;
    }
  }
}

/**
 * Crisp subtle tick for each correct English letter typed in Skirmish combat.
 */
export function playSkirmishKeyTickSfx(stepIndex = 0): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const baseFreq = 560 + Math.min(12, stepIndex) * 26;
    scheduleTone(ctx, {
      freq: baseFreq,
      endFreq: baseFreq * 1.08,
      startOffset: 0,
      duration: 0.045,
      volume: 0.055,
      type: 'triangle',
      attack: 0.003,
      filterFreq: 2800,
    });
  } catch {
    // Ignore Web Audio scheduling errors
  }
}

/**
 * Bright confirmation chime when the full English word/phrase is typed cleanly (100% power).
 */
export function playSkirmishTypingSuccessSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    [659.25, 880.0, 1046.5].forEach((freq, idx) => {
      scheduleTone(ctx, {
        freq,
        startOffset: idx * 0.04,
        duration: 0.16,
        volume: 0.075,
        type: 'triangle',
        attack: 0.004,
        filterFreq: 3200,
      });
    });
  } catch {
    // Ignore Web Audio scheduling errors
  }
}

/**
 * Sharp descending fail clank on first typo (strict mode) or timer expiry (-70% effectiveness).
 */
export function playSkirmishTypingFailSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    scheduleNoiseBurst(ctx, 0, 0.08, 900, 0.07);
    scheduleTone(ctx, {
      freq: 250,
      endFreq: 135,
      startOffset: 0,
      duration: 0.22,
      volume: 0.11,
      type: 'sawtooth',
      attack: 0.004,
      filterFreq: 850,
    });
    scheduleTone(ctx, {
      freq: 195,
      endFreq: 110,
      startOffset: 0.09,
      duration: 0.24,
      volume: 0.09,
      type: 'triangle',
      attack: 0.005,
      filterFreq: 680,
    });
  } catch {
    // Ignore Web Audio scheduling errors
  }
}

/**
 * Quick tactical dice rattle + heraldic chord when rolling round initiative.
 */
export function playSkirmishInitiativeRollSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    [0, 0.055, 0.11, 0.165].forEach((offset, idx) => {
      scheduleNoiseBurst(ctx, offset, 0.028, 1750 + idx * 240, 0.055);
    });
    scheduleTone(ctx, {
      freq: 392.0,
      startOffset: 0.19,
      duration: 0.2,
      volume: 0.07,
      type: 'triangle',
      filterFreq: 2400,
    });
    scheduleTone(ctx, {
      freq: 587.33,
      startOffset: 0.25,
      duration: 0.28,
      volume: 0.075,
      type: 'triangle',
      filterFreq: 2600,
    });
  } catch {
    // Ignore Web Audio scheduling errors
  }
}

export type SkirmishCritSfxStyle =
  | 'slash'
  | 'meteor'
  | 'flurry'
  | 'lightning'
  | 'dragon'
  | 'beam'
  | 'shadow'
  | 'quake'
  | 'frost'
  | 'solar';

/**
 * Dramatic anime cut-in chime + wind-up tension sweep when a 2D Critical Hit Cutscene starts.
 */
export function playSkirmishCritIntroSfx(style: SkirmishCritSfxStyle = 'slash'): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    // Sharp metallic cut-in flash "SHING!"
    scheduleTone(ctx, {
      freq: 1180,
      endFreq: 2360,
      startOffset: 0,
      duration: 0.14,
      volume: 0.11,
      type: 'triangle',
      attack: 0.004,
      filterFreq: 4800,
    });
    scheduleTone(ctx, {
      freq: 1760,
      endFreq: 1320,
      startOffset: 0.03,
      duration: 0.22,
      volume: 0.075,
      type: 'sine',
      attack: 0.005,
    });
    // Sub-bass cinematic lock-in
    scheduleTone(ctx, {
      freq: 110,
      endFreq: 52,
      startOffset: 0,
      duration: 0.34,
      volume: 0.14,
      type: 'sine',
      attack: 0.006,
    });
    // Rising charge whoosh before impact
    const chargeFreq =
      style === 'lightning' || style === 'beam'
        ? 440
        : style === 'frost' || style === 'solar'
          ? 520
          : style === 'quake' || style === 'meteor'
            ? 190
            : 320;
    scheduleNoiseBurst(ctx, 0.28, 0.32, chargeFreq * 3.5, 0.075);
    scheduleTone(ctx, {
      freq: chargeFreq,
      endFreq: chargeFreq * 2.1,
      startOffset: 0.25,
      duration: 0.42,
      volume: 0.085,
      type: style === 'beam' || style === 'lightning' ? 'sawtooth' : 'triangle',
      attack: 0.05,
      filterFreq: 2600,
    });
  } catch {
    // Ignore Web Audio scheduling errors
  }
}

/**
 * Heavy critical impact burst synced to the exact hit-stop frame of the 2D cutscene.
 */
export function playSkirmishCritImpactSfx(
  style: SkirmishCritSfxStyle = 'slash',
  isFatal = false
): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const boost = isFatal ? 1.18 : 1.0;

    // Deep cinematic sub-bass drop
    scheduleTone(ctx, {
      freq: 155,
      endFreq: 34,
      startOffset: 0,
      duration: 0.42,
      volume: Math.min(0.24, 0.19 * boost),
      type: 'sine',
      attack: 0.004,
    });

    // Crisp transient impact crunch
    scheduleNoiseBurst(ctx, 0, 0.22, style === 'frost' ? 4200 : style === 'quake' ? 760 : 1850, 0.13 * boost);

    if (style === 'slash' || style === 'flurry' || style === 'shadow') {
      scheduleTone(ctx, {
        freq: 1480,
        endFreq: 420,
        startOffset: 0.01,
        duration: 0.24,
        volume: 0.12 * boost,
        type: 'sawtooth',
        attack: 0.003,
        filterFreq: 3800,
      });
      if (style === 'flurry') {
        [0.06, 0.12].forEach((offset, idx) => {
          scheduleNoiseBurst(ctx, offset, 0.08, 2800 + idx * 450, 0.09);
        });
      }
    } else if (style === 'lightning' || style === 'beam') {
      scheduleNoiseBurst(ctx, 0.02, 0.36, 3600, 0.12 * boost);
      scheduleTone(ctx, {
        freq: 880,
        endFreq: 220,
        startOffset: 0.01,
        duration: 0.35,
        volume: 0.12 * boost,
        type: 'sawtooth',
        attack: 0.004,
        filterFreq: 3200,
      });
    } else if (style === 'frost') {
      [1567.98, 2093.0, 2637.02].forEach((freq, idx) => {
        scheduleTone(ctx, {
          freq,
          endFreq: freq * 0.94,
          startOffset: idx * 0.03,
          duration: 0.28,
          volume: 0.085 * boost,
          type: 'triangle',
          attack: 0.003,
          filterFreq: 5200,
        });
      });
    } else if (style === 'meteor' || style === 'quake' || style === 'dragon') {
      scheduleTone(ctx, {
        freq: 210,
        endFreq: 46,
        startOffset: 0.02,
        duration: 0.45,
        volume: 0.16 * boost,
        type: 'sawtooth',
        attack: 0.005,
        filterFreq: 640,
      });
      scheduleNoiseBurst(ctx, 0.04, 0.34, 920, 0.14 * boost);
    } else {
      // Solar / sovereign golden chord impact
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        scheduleTone(ctx, {
          freq,
          startOffset: idx * 0.02,
          duration: 0.38,
          volume: 0.085 * boost,
          type: 'triangle',
          attack: 0.004,
          filterFreq: 3800,
        });
      });
    }

    // Fatal blow extra resonant bell toll
    if (isFatal) {
      scheduleTone(ctx, {
        freq: 587.33,
        endFreq: 580,
        startOffset: 0.14,
        duration: 0.55,
        volume: 0.09,
        type: 'sine',
        attack: 0.006,
      });
    }
  } catch {
    // Ignore Web Audio scheduling errors
  }
}

/** Crisp felt slide + snap when a playing card is dealt onto the blackjack table. */
export function playCardDealSfx(cardIndex = 0): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const pitchBoost = Math.min(240, cardIndex * 35);
    scheduleNoiseBurst(ctx, 0, 0.075, 2400 + pitchBoost, 0.08);
    scheduleTone(ctx, {
      freq: 290 + pitchBoost * 0.4,
      endFreq: 170,
      startOffset: 0.025,
      duration: 0.065,
      volume: 0.055,
      type: 'triangle',
      attack: 0.003,
      filterFreq: 1600,
    });
  } catch {
    // Ignore Web Audio errors
  }
}

/** Quick snap when Snezhok flips her face-down hole card. */
export function playCardFlipSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleNoiseBurst(ctx, 0, 0.055, 3200, 0.09);
    scheduleTone(ctx, {
      freq: 420,
      endFreq: 640,
      startOffset: 0.015,
      duration: 0.08,
      volume: 0.07,
      type: 'triangle',
      attack: 0.004,
      filterFreq: 2600,
    });
  } catch {
    // Ignore Web Audio errors
  }
}

/** Clinking gold coin stack sound when placing or adjusting a blackjack bet. */
export function playChipBetSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      freq: 1480,
      endFreq: 1620,
      startOffset: 0,
      duration: 0.07,
      volume: 0.065,
      type: 'sine',
      attack: 0.002,
    });
    scheduleTone(ctx, {
      freq: 2217,
      endFreq: 2093,
      startOffset: 0.032,
      duration: 0.085,
      volume: 0.05,
      type: 'triangle',
      attack: 0.002,
    });
  } catch {
    // Ignore Web Audio errors
  }
}

/** Celebratory golden coin fanfare on Blackjack win or natural 21. */
export function playBlackjackWinSfx(isNatural = false): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const notes = isNatural
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
      : [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      scheduleTone(ctx, {
        freq,
        startOffset: idx * 0.065,
        duration: idx === notes.length - 1 ? 0.36 : 0.16,
        volume: 0.09,
        type: 'triangle',
        attack: 0.005,
        filterFreq: 3600,
      });
    });
  } catch {
    // Ignore Web Audio errors
  }
}

/** Gentle playful descending chord when the dealer wins or player busts. */
export function playBlackjackLoseSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    [349.23, 311.13, 261.63].forEach((freq, idx) => {
      scheduleTone(ctx, {
        freq,
        endFreq: freq * 0.96,
        startOffset: idx * 0.09,
        duration: 0.2,
        volume: 0.075,
        type: 'triangle',
        attack: 0.006,
        filterFreq: 1400,
      });
    });
  } catch {
    // Ignore Web Audio errors
  }
}
/** Gentle cozy harp & music-box Fmaj9 chime for stepping into the player's castle (no fire). */
export function playCastleCozyEntrySfx(reducedMotion = false): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    // Soft low velvet swell chord (warm F3 + C4 pad)
    [174.61, 261.63].forEach((freq, idx) => {
      scheduleTone(ctx, {
        freq,
        startOffset: idx * 0.04,
        duration: reducedMotion ? 0.65 : 1.5,
        volume: 0.042,
        type: 'sine',
        attack: 0.18,
        filterFreq: 850,
      });
    });

    // Delicate music-box / harp arpeggio (Fmaj9)
    const notes = reducedMotion
      ? [349.23, 440.0, 523.25]
      : [349.23, 440.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      scheduleTone(ctx, {
        freq,
        startOffset: 0.16 + idx * 0.115,
        duration: idx === notes.length - 1 ? 1.1 : 0.72,
        volume: idx === notes.length - 1 ? 0.07 : 0.058,
        type: 'triangle',
        attack: 0.015,
        filterFreq: 2600,
      });
      // Soft crystal overtone sparkle
      if (!reducedMotion) {
        scheduleTone(ctx, {
          freq: freq * 2,
          startOffset: 0.16 + idx * 0.115,
          duration: 0.42,
          volume: 0.016,
          type: 'sine',
          attack: 0.01,
          filterFreq: 4200,
        });
      }
    });

    // Final welcoming bell settle as the archway opens
    if (!reducedMotion) {
      scheduleTone(ctx, {
        freq: 659.25,
        startOffset: 1.52,
        duration: 1.05,
        volume: 0.045,
        type: 'sine',
        attack: 0.03,
        filterFreq: 2200,
      });
      scheduleTone(ctx, {
        freq: 880.0,
        startOffset: 1.66,
        duration: 0.95,
        volume: 0.036,
        type: 'sine',
        attack: 0.03,
        filterFreq: 2400,
      });
    }
  } catch {
    // Ignore Web Audio errors
  }
}

// ============================================================================
// Dwarven Runic Slot Machine SFX (Mechanical Lever, Gears, Reels, Jackpot, Skull)
// ============================================================================

/** Heavy brass dwarven lever pull & spring latch. */
export function playSlotLeverPullSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      freq: 195,
      endFreq: 92,
      startOffset: 0,
      duration: 0.14,
      volume: 0.12,
      type: 'sawtooth',
      attack: 0.005,
      filterFreq: 820,
    });
    scheduleNoiseBurst(ctx, 0.03, 0.06, 1200, 0.05);
    scheduleTone(ctx, {
      freq: 520,
      endFreq: 380,
      startOffset: 0.12,
      duration: 0.09,
      volume: 0.08,
      type: 'triangle',
      attack: 0.004,
      filterFreq: 2200,
    });
  } catch {
    // Ignore Web Audio errors
  }
}

/** Crisp mechanical wooden/brass ratchet tick while reels spin. */
export function playSlotReelTickSfx(pitchBoost = 0): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      freq: 420 + pitchBoost * 45,
      endFreq: 240 + pitchBoost * 20,
      startOffset: 0,
      duration: 0.035,
      volume: 0.032,
      type: 'triangle',
      attack: 0.002,
      filterFreq: 1800,
    });
  } catch {
    // Ignore Web Audio errors
  }
}

/** Mechanical dwarven drum lock when a reel settles into place. */
export function playSlotReelStopSfx(reelIndex: 0 | 1 | 2, symbolKind: 'high' | 'skull' | 'normal' = 'normal'): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const baseThunk = 145 + reelIndex * 22;
    scheduleTone(ctx, {
      freq: baseThunk,
      endFreq: 68,
      startOffset: 0,
      duration: 0.11,
      volume: 0.13,
      type: 'triangle',
      attack: 0.003,
      filterFreq: 640,
    });
    scheduleNoiseBurst(ctx, 0.005, 0.04, 1500, 0.045);

    if (symbolKind === 'high') {
      const chimeFreq = reelIndex === 0 ? 587.33 : reelIndex === 1 ? 739.99 : 880.0;
      scheduleTone(ctx, {
        freq: chimeFreq,
        startOffset: 0.02,
        duration: 0.24,
        volume: 0.08,
        type: 'sine',
        attack: 0.005,
        filterFreq: 3200,
      });
    } else if (symbolKind === 'skull') {
      scheduleTone(ctx, {
        freq: 220,
        endFreq: 155,
        startOffset: 0.02,
        duration: 0.16,
        volume: 0.075,
        type: 'sawtooth',
        attack: 0.005,
        filterFreq: 760,
      });
    }
  } catch {
    // Ignore Web Audio errors
  }
}

/** Triumphant dwarven forge bell & golden coin cascade for Jackpot / Big Win. */
export function playSlotJackpotSfx(isGrandJackpot = false): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const chord = isGrandJackpot
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98]
      : [440.0, 554.37, 659.25, 880.0];
    chord.forEach((freq, idx) => {
      scheduleTone(ctx, {
        freq,
        startOffset: idx * 0.065,
        duration: idx === chord.length - 1 ? 0.85 : 0.34,
        volume: isGrandJackpot ? 0.1 : 0.085,
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        attack: 0.006,
        filterFreq: 3800,
      });
    });
    // Coin clink cascade
    const clinks = isGrandJackpot ? 8 : 4;
    for (let i = 0; i < clinks; i += 1) {
      scheduleTone(ctx, {
        freq: 2100 + (i % 3) * 320,
        endFreq: 2500 + (i % 3) * 280,
        startOffset: 0.18 + i * 0.055,
        duration: 0.09,
        volume: 0.04,
        type: 'sine',
        attack: 0.003,
        filterFreq: 5200,
      });
    }
  } catch {
    // Ignore Web Audio errors
  }
}

/** Comedic ominous dungeon rattle when 2 or 3 skulls curse the spin. */
export function playSlotSkullCurseSfx(): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    [311.13, 277.18, 233.08, 185.0].forEach((freq, idx) => {
      scheduleTone(ctx, {
        freq,
        endFreq: freq * 0.92,
        startOffset: idx * 0.085,
        duration: 0.22,
        volume: 0.08,
        type: 'sawtooth',
        attack: 0.008,
        filterFreq: 950,
      });
    });
    scheduleNoiseBurst(ctx, 0.04, 0.14, 1600, 0.05);
  } catch {
    // Ignore Web Audio errors
  }
}

// ============================================================================
// Castle Dice Poker SFX (Wooden Dice Clatter & Selection Click)
// ============================================================================

/** Tactile wooden dice rattle and clatter onto a velvet-lined oak tray. */
export function playDiceCupRollSfx(diceCount = 5): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const clacks = Math.max(2, Math.min(8, diceCount + 2));
    for (let i = 0; i < clacks; i += 1) {
      const offset = i * 0.055 + (i % 2) * 0.014;
      const baseFreq = 320 + ((i * 79) % 210);
      scheduleTone(ctx, {
        freq: baseFreq,
        endFreq: baseFreq * 0.62,
        startOffset: offset,
        duration: 0.045,
        volume: 0.085 - i * 0.006,
        type: 'triangle',
        attack: 0.002,
        filterFreq: 1900,
      });
      scheduleNoiseBurst(ctx, offset, 0.028, 2200 + i * 140, 0.04);
    }
  } catch {
    // Ignore Web Audio errors
  }
}

/** Crisp wooden tap when toggling a die for reroll or keep. */
export function playDiceSelectToggleSfx(selectedForReroll: boolean): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      freq: selectedForReroll ? 620 : 420,
      endFreq: selectedForReroll ? 740 : 340,
      startOffset: 0,
      duration: 0.055,
      volume: 0.065,
      type: 'triangle',
      attack: 0.003,
      filterFreq: 2400,
    });
  } catch {
    // Ignore Web Audio errors
  }
}

/** Leather-muffled hollow rattle as bone dice tumble inside a leather dice cup. */
export function playDiceCupShakeSfx(intensity = 0.7): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const clamped = Math.max(0.2, Math.min(1, intensity));
    const knocks = clamped > 0.65 ? 3 : 2;
    for (let i = 0; i < knocks; i += 1) {
      const offset = i * 0.036 + Math.random() * 0.012;
      const baseFreq = 260 + Math.random() * 210;
      scheduleTone(ctx, {
        freq: baseFreq,
        endFreq: baseFreq * 0.68,
        startOffset: offset,
        duration: 0.034,
        volume: (0.045 + clamped * 0.035) * (1 - i * 0.16),
        type: 'triangle',
        attack: 0.002,
        filterFreq: 1150,
      });
      scheduleNoiseBurst(ctx, offset, 0.022, 1300 + Math.random() * 400, 0.02 + clamped * 0.018);
    }
  } catch {
    // Ignore Web Audio errors
  }
}

/** Per-bounce physics impact sound for 3D dice hitting velvet felt, oak rail, or another die. */
export function playDiceImpactSfx(
  strength = 0.6,
  surface: 'velvet' | 'wood' | 'die' = 'velvet'
): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const s = Math.max(0.12, Math.min(1, strength));
    const jitter = 0.88 + Math.random() * 0.26;
    if (surface === 'die') {
      // Crisp sharp ivory-on-ivory clink
      scheduleTone(ctx, {
        freq: 1380 * jitter,
        endFreq: 960 * jitter,
        startOffset: 0,
        duration: 0.028,
        volume: 0.042 * s,
        type: 'triangle',
        attack: 0.001,
        filterFreq: 3600,
      });
      scheduleNoiseBurst(ctx, 0, 0.015, 3400, 0.022 * s);
    } else if (surface === 'wood') {
      // Resonant carved oak rim clack
      scheduleTone(ctx, {
        freq: 430 * jitter,
        endFreq: 265 * jitter,
        startOffset: 0,
        duration: 0.05,
        volume: 0.072 * s,
        type: 'triangle',
        attack: 0.0015,
        filterFreq: 1950,
      });
      scheduleNoiseBurst(ctx, 0, 0.022, 2200, 0.03 * s);
    } else {
      // Velvet-lined wooden tabletop thud + bone click
      scheduleTone(ctx, {
        freq: 310 * jitter,
        endFreq: 185 * jitter,
        startOffset: 0,
        duration: 0.044,
        volume: 0.068 * s,
        type: 'triangle',
        attack: 0.002,
        filterFreq: 1450,
      });
      scheduleNoiseBurst(ctx, 0, 0.024, 1700, 0.024 * s);
    }
  } catch {
    // Ignore Web Audio errors
  }
}

/** Tactile leather scoop sound when dice gather into the player's cup. */
export function playDicePickupSfx(diceCount = 3): void {
  if (isRpgSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const count = Math.max(1, Math.min(5, diceCount));
    for (let i = 0; i < count; i += 1) {
      const offset = i * 0.038;
      scheduleTone(ctx, {
        freq: 420 + i * 55,
        endFreq: 560 + i * 65,
        startOffset: offset,
        duration: 0.036,
        volume: 0.045,
        type: 'triangle',
        attack: 0.002,
        filterFreq: 1800,
      });
    }
  } catch {
    // Ignore Web Audio errors
  }
}



