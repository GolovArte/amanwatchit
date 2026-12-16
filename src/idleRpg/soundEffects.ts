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
  osc.start(now);
  osc.stop(now + opts.duration + 0.03);
}

function scheduleNoiseBurst(
  ctx: AudioContext,
  startOffset: number,
  duration: number,
  filterFreq: number,
  volume: number
): void {
  const sampleRate = ctx.sampleRate;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, ctx.currentTime + startOffset);
  filter.Q.setValueAtTime(1.4, ctx.currentTime + startOffset);

  const gain = ctx.createGain();
  const now = ctx.currentTime + startOffset;
  gain.gain.setValueAtTime(Math.max(0.0001, volume), now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
  src.stop(now + duration + 0.02);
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
  if (npcId.includes('commander') || npcId.includes('mayor')) {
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
    });
  });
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

