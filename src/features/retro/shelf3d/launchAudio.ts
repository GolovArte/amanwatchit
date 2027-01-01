import { isDiscCore, type EmulatorCore } from '../emulatorConfig';
import type { MediaVisualKey } from './textures';

type AudioContextCtor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx && sharedCtx.state !== 'closed') {
    return sharedCtx;
  }
  const ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!ctor) return null;
  try {
    sharedCtx = new ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.12);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

/**
 * Разблокирует Web Audio API синхронно внутри обработчика клика по кнопке «Играть».
 */
export function unlockRetroLaunchAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

function withReadyAudioContext(playFn: (ctx: AudioContext) => void): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state === 'closed') return;
  if (ctx.state === 'running') {
    playFn(ctx);
    return;
  }
  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          playFn(ctx);
        }
      })
      .catch(() => {});
  }
}

/**
 * Проигрывает короткий процедурный звук вставки картриджа / закрытия крышки CD / броска жетона CPS
 * и включения питания ретро-консоли (без внешних аудиофайлов).
 */
export function playConsoleInsertSound(
  core: EmulatorCore,
  visualKey?: MediaVisualKey
): void {
  withReadyAudioContext((ctx) => {
    try {
      const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.24, now);
    master.connect(ctx.destination);

    if (visualKey === 'cps') {
      // Iconic Capcom Arcade "Coin Insert" sound:
      // 1) Crisp metallic coin-mech drop clink
      const clinkSrc = ctx.createBufferSource();
      clinkSrc.buffer = getNoiseBuffer(ctx);
      const clinkBp = ctx.createBiquadFilter();
      clinkBp.type = 'bandpass';
      clinkBp.frequency.setValueAtTime(3800, now);
      clinkBp.Q.setValueAtTime(3.6, now);
      const clinkGain = ctx.createGain();
      clinkGain.gain.setValueAtTime(0.001, now);
      clinkGain.gain.exponentialRampToValueAtTime(0.55, now + 0.003);
      clinkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      clinkSrc.connect(clinkBp);
      clinkBp.connect(clinkGain);
      clinkGain.connect(master);
      clinkSrc.start(now);
      clinkSrc.stop(now + 0.045);

      // Brief metallic coin resonance overtones
      [2960, 4480].forEach((freq, idx) => {
        const ping = ctx.createOscillator();
        ping.type = 'sine';
        ping.frequency.setValueAtTime(freq, now + idx * 0.012);
        const pGain = ctx.createGain();
        pGain.gain.setValueAtTime(0.001, now + idx * 0.012);
        pGain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.012 + 0.003);
        pGain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.012 + 0.042);
        ping.connect(pGain);
        pGain.connect(master);
        ping.start(now + idx * 0.012);
        ping.stop(now + idx * 0.012 + 0.048);
      });

      // 2) Classic 2-note bright arcade credit chime (B5 -> E6)
      const coinNotes: ReadonlyArray<{ freq: number; offset: number; dur: number }> = [
        { freq: 987.77, offset: 0.055, dur: 0.075 },
        { freq: 1318.51, offset: 0.125, dur: 0.24 },
      ];
      coinNotes.forEach(({ freq, offset, dur }) => {
        const t0 = now + offset;
        const sq = ctx.createOscillator();
        sq.type = 'square';
        sq.frequency.setValueAtTime(freq, t0);

        const tri = ctx.createOscillator();
        tri.type = 'triangle';
        tri.frequency.setValueAtTime(freq * 2, t0);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(4200, t0);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, t0);
        nGain.gain.linearRampToValueAtTime(0.19, t0 + 0.007);
        nGain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

        const triGain = ctx.createGain();
        triGain.gain.setValueAtTime(0.07, t0);

        sq.connect(lp);
        tri.connect(triGain);
        triGain.connect(lp);
        lp.connect(nGain);
        nGain.connect(master);

        sq.start(t0);
        tri.start(t0);
        sq.stop(t0 + dur + 0.02);
        tri.stop(t0 + dur + 0.02);
      });
      return;
    }

    const discMode = isDiscCore(core);

    // 1. Tactile mechanical click/clack (band-pass noise burst)
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = getNoiseBuffer(ctx);
    const clickFilter = ctx.createBiquadFilter();
    clickFilter.type = 'bandpass';
    clickFilter.frequency.setValueAtTime(discMode ? 2400 : 1450, now);
    clickFilter.Q.setValueAtTime(discMode ? 2.4 : 1.6, now);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.exponentialRampToValueAtTime(discMode ? 0.52 : 0.72, now + 0.004);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + (discMode ? 0.028 : 0.042));

    clickSrc.connect(clickFilter);
    clickFilter.connect(clickGain);
    clickGain.connect(master);
    clickSrc.start(now);
    clickSrc.stop(now + 0.06);

    // 2. Low-end plastic chassis thump / latch settle
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(discMode ? 190 : 155, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(discMode ? 78 : 48, now + 0.075);

    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.exponentialRampToValueAtTime(discMode ? 0.42 : 0.65, now + 0.006);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(master);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.1);

    // 3. Subtle retro power-on chime (or warm disc spin-up + synth shimmer)
    const chimeStart = now + 0.085;
    if (discMode) {
      // Gentle optical spin-up hum
      const spinOsc = ctx.createOscillator();
      spinOsc.type = 'sine';
      spinOsc.frequency.setValueAtTime(170, chimeStart);
      spinOsc.frequency.exponentialRampToValueAtTime(480, chimeStart + 0.28);

      const spinGain = ctx.createGain();
      spinGain.gain.setValueAtTime(0.001, chimeStart);
      spinGain.gain.linearRampToValueAtTime(0.11, chimeStart + 0.07);
      spinGain.gain.exponentialRampToValueAtTime(0.001, chimeStart + 0.34);

      spinOsc.connect(spinGain);
      spinGain.connect(master);
      spinOsc.start(chimeStart);
      spinOsc.stop(chimeStart + 0.36);

      // Warm fifth shimmer chord
      const notes = core === 'psx' ? [392.0, 587.33, 783.99] : [329.63, 493.88, 659.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, chimeStart + idx * 0.025);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, chimeStart + idx * 0.025);
        gain.gain.linearRampToValueAtTime(0.12, chimeStart + idx * 0.025 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, chimeStart + 0.38);
        osc.connect(gain);
        gain.connect(master);
        osc.start(chimeStart + idx * 0.025);
        osc.stop(chimeStart + 0.42);
      });
    } else {
      // Crisp 2-note classic console boot chime
      const pair: [number, number] =
        core === 'gb' || core === 'gba'
          ? [1046.5, 2093.0] // Iconic handheld high-octave "ba-ding!"
          : core === 'segaMD' || core === 'fbneo'
            ? [440.0, 659.25]
            : [523.25, 783.99];

      pair.forEach((freq, idx) => {
        const t0 = chimeStart + idx * 0.075;
        const osc = ctx.createOscillator();
        osc.type = core === 'gb' || core === 'gba' ? 'square' : 'triangle';
        osc.frequency.setValueAtTime(freq, t0);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2800, t0);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(core === 'gb' || core === 'gba' ? 0.14 : 0.22, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + (idx === 1 ? 0.26 : 0.11));

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        osc.start(t0);
        osc.stop(t0 + 0.28);
      });
    }
    } catch {
      // Audio errors are non-critical and should never interrupt the launch animation
    }
  });
}

/**
 * Проигрывает мягкий процедурный звук включения ЭЛТ-телевизора (degauss pop + flyback rise).
 */
export function playCrtPowerOnSound(): void {
  withReadyAudioContext((ctx) => {
    try {
      const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.14, now);
    master.connect(ctx.destination);

    // Subtle static crackle pop
    const staticSrc = ctx.createBufferSource();
    staticSrc.buffer = getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3200, now);

    const staticGain = ctx.createGain();
    staticGain.gain.setValueAtTime(0.001, now);
    staticGain.gain.exponentialRampToValueAtTime(0.32, now + 0.005);
    staticGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    staticSrc.connect(hp);
    hp.connect(staticGain);
    staticGain.connect(master);
    staticSrc.start(now);
    staticSrc.stop(now + 0.055);

    // Soft CRT tube warm-up rise
    const humOsc = ctx.createOscillator();
    humOsc.type = 'sine';
    humOsc.frequency.setValueAtTime(260, now);
    humOsc.frequency.exponentialRampToValueAtTime(1420, now + 0.22);

    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.001, now);
    humGain.gain.linearRampToValueAtTime(0.18, now + 0.04);
    humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    humOsc.connect(humGain);
    humGain.connect(master);
    humOsc.start(now);
    humOsc.stop(now + 0.3);
    } catch {
      // Non-critical
    }
  });
}

/**
 * Проигрывает короткий процедурный звук выключения ЭЛТ-телевизора и питания консоли
 * (щелчок тумблера + нисходящий спад строчной развёртки).
 */
export function playCrtPowerOffSound(): void {
  withReadyAudioContext((ctx) => {
    try {
      const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.18, now);
    master.connect(ctx.destination);

    // 1. Tactile power switch click
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = getNoiseBuffer(ctx);
    const clickFilter = ctx.createBiquadFilter();
    clickFilter.type = 'bandpass';
    clickFilter.frequency.setValueAtTime(2200, now);
    clickFilter.Q.setValueAtTime(2.0, now);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.exponentialRampToValueAtTime(0.45, now + 0.004);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    clickSrc.connect(clickFilter);
    clickFilter.connect(clickGain);
    clickGain.connect(master);
    clickSrc.start(now);
    clickSrc.stop(now + 0.045);

    // 2. Classic CRT tube power-down sweep (high whine dropping rapidly to silence)
    const sweepOsc = ctx.createOscillator();
    sweepOsc.type = 'sine';
    sweepOsc.frequency.setValueAtTime(1480, now + 0.01);
    sweepOsc.frequency.exponentialRampToValueAtTime(110, now + 0.25);

    const sweepGain = ctx.createGain();
    sweepGain.gain.setValueAtTime(0.001, now + 0.01);
    sweepGain.gain.linearRampToValueAtTime(0.24, now + 0.03);
    sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

    sweepOsc.connect(sweepGain);
    sweepGain.connect(master);
    sweepOsc.start(now + 0.01);
    sweepOsc.stop(now + 0.29);

    // 3. Soft low power-supply discharge thump
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(125, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(42, now + 0.11);

    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.32, now + 0.008);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(master);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.14);
    } catch {
      // Non-critical
    }
  });
}

/**
 * Проигрывает процедурный звук извлечения картриджа (пружинный щелчок)
 * или открытия крышки CD-привода.
 */
export function playConsoleEjectSound(
  core: EmulatorCore,
  visualKey?: MediaVisualKey
): void {
  withReadyAudioContext((ctx) => {
    try {
      const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.22, now);
    master.connect(ctx.destination);

    const discMode = visualKey !== 'cps' && isDiscCore(core);

    // 1. Crisp plastic latch release noise burst
    const latchSrc = ctx.createBufferSource();
    latchSrc.buffer = getNoiseBuffer(ctx);
    const latchFilter = ctx.createBiquadFilter();
    latchFilter.type = 'bandpass';
    latchFilter.frequency.setValueAtTime(discMode ? 2700 : 1850, now);
    latchFilter.Q.setValueAtTime(discMode ? 2.8 : 1.9, now);

    const latchGain = ctx.createGain();
    latchGain.gain.setValueAtTime(0.001, now);
    latchGain.gain.exponentialRampToValueAtTime(discMode ? 0.45 : 0.68, now + 0.003);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + (discMode ? 0.026 : 0.038));

    latchSrc.connect(latchFilter);
    latchFilter.connect(latchGain);
    latchGain.connect(master);
    latchSrc.start(now);
    latchSrc.stop(now + 0.05);

    // 2. Upward spring pop (cartridge release) or gentle lid pop + disc spin-down (disc consoles)
    const popOsc = ctx.createOscillator();
    popOsc.type = 'triangle';
    if (discMode) {
      popOsc.frequency.setValueAtTime(260, now + 0.01);
      popOsc.frequency.exponentialRampToValueAtTime(115, now + 0.16);
    } else {
      popOsc.frequency.setValueAtTime(125, now + 0.005);
      popOsc.frequency.exponentialRampToValueAtTime(290, now + 0.065);
    }

    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.001, now + 0.005);
    popGain.gain.exponentialRampToValueAtTime(discMode ? 0.28 : 0.48, now + 0.014);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + (discMode ? 0.18 : 0.09));

    popOsc.connect(popGain);
    popGain.connect(master);
    popOsc.start(now + 0.005);
    popOsc.stop(now + (discMode ? 0.2 : 0.11));
    } catch {
      // Non-critical
    }
  });
}

