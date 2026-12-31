import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, KeyRound, Lock, LockOpen, Sparkles } from 'lucide-react';
import { PixelNpcSprite } from './PixelSprites';

const SEWER_DOOR_BACKDROP_URL =
  '/src/assets/images/sewer_locked_door_stairs_1797936390310.webp';

const TOTAL_PINS = 3;

interface CompanionQuip {
  speaker: 'Айрис' | 'Маня';
  spriteKey: 'rogue_detective' | 'hidden_cat_npc';
  text: string;
}

const INTRO_QUIPS: readonly CompanionQuip[] = [
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Хм… замочная скважина буквально убегает от ключа! Похоже, гномики зачаровали замок на пьяный глаз.',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Мяу. Может, я просто выбью эту дверь тесаком? Ладно-ладно, тыкай своим золотым ключиком, я посмотрю.',
  },
];

const MISS_QUIPS: readonly CompanionQuip[] = [
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Мимо! Ты сейчас пытался открыть кирпичную стену или гвоздь в доске?',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Дзынь! Дверь в шоке, замок смеётся, а мой тесак уже просится на замену.',
  },
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Уверена, Вальмонт дома так же ключом в дверь тыкает после третьего бокала.',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Мрр… У нас лапки, но даже я бы уже попал. Соберись, командир!',
  },
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Спокойно! Скважина виляет, как белка на эспрессо — бей на упреждение!',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Если будешь так громко стучать, гномики сверху сами откроют… и подарят нам по кастрюле на голову.',
  },
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Ой-ой, ключ аж зазвенел от обиды! Прицелься в золотой контур!',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Тц-тц. Кажется, эта замочная скважина в прошлой жизни была мышью.',
  },
];

const NEAR_MISS_QUIPS: readonly CompanionQuip[] = [
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Ух, прямо по краю чиркнул! Скважина чуть инфаркт не схватила!',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'О! Почти-почти! Миллиметр левее — и она была бы твоей!',
  },
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Искры полетели! Ещё чуть-чуть точнее — она уже устаёт уворачиваться!',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Мяу! Горячо! Скважина аж дёрнулась от страха!',
  },
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Прямо в миллиметре! Я бы засчитала, но замок слишком вредный.',
  },
];

const STREAK_MISS_QUIPS: readonly CompanionQuip[] = [
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Так, я засекаю время. Если через пять минут не попадёшь — несу таран.',
  },
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Дыши глубже, герой! Я придержала факел ровнее — смотри, замок чуть замедлился!',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'По-моему, мы сейчас просто играем с дверью в догонялки, и дверь выигрывает.',
  },
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Подсказка детектива: не гонись за ней, подлови скважину на повороте!',
  },
];

const HIT_1_QUIPS: readonly CompanionQuip[] = [
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Щёлк! Первый засов сдался! Слышали этот сладкий хруст? Осторожно — сейчас замок разозлится!',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Есть первый! Ха, не зря я не стал выносить дверь с ноги! Давай второй!',
  },
];

const HIT_2_QUIPS: readonly CompanionQuip[] = [
  {
    speaker: 'Айрис',
    spriteKey: 'rogue_detective',
    text: 'Два из трёх! Остался последний засов — скважина в панике мечется, добивай!',
  },
  {
    speaker: 'Маня',
    spriteKey: 'hidden_cat_npc',
    text: 'Мяу, красиво пошло! Ещё один точный тычок — и мы наверху!',
  },
];

const VICTORY_QUIP: CompanionQuip = {
  speaker: 'Айрис',
  spriteKey: 'rogue_detective',
  text: 'Блестяще! Все три засова отщёлкнулись! Слышите, как скрипит тяжелая дверь? Лестница наверх свободна!',
};

// --- Procedural Web Audio SFX (crisp medieval lock & key feedback) ---

let sharedLockAudioCtx: AudioContext | null = null;

function getLockAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedLockAudioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedLockAudioCtx = new AudioCtx();
  }
  if (sharedLockAudioCtx.state === 'suspended') {
    void sharedLockAudioCtx.resume();
  }
  return sharedLockAudioCtx;
}

function playKeyClangSfx(): void {
  const ctx = getLockAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(210, now);
  osc.frequency.exponentialRampToValueAtTime(92, now + 0.12);
  gain.gain.setValueAtTime(0.16, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.15);
}

function playKeyScrapeSfx(): void {
  const ctx = getLockAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(640, now);
  osc.frequency.exponentialRampToValueAtTime(340, now + 0.09);
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.11);
}

function playTumblerClickSfx(pinIndex: number): void {
  const ctx = getLockAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const baseFreq = 520 + pinIndex * 140;

  // Crisp mechanical click
  const click = ctx.createOscillator();
  const clickGain = ctx.createGain();
  click.type = 'square';
  click.frequency.setValueAtTime(1180, now);
  click.frequency.exponentialRampToValueAtTime(260, now + 0.05);
  clickGain.gain.setValueAtTime(0.14, now);
  clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  click.connect(clickGain);
  clickGain.connect(ctx.destination);
  click.start(now);
  click.stop(now + 0.065);

  // Brass harmonic chime
  const chime = ctx.createOscillator();
  const chimeGain = ctx.createGain();
  chime.type = 'sine';
  chime.frequency.setValueAtTime(baseFreq, now + 0.03);
  chime.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.22);
  chimeGain.gain.setValueAtTime(0.15, now + 0.03);
  chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
  chime.connect(chimeGain);
  chimeGain.connect(ctx.destination);
  chime.start(now + 0.03);
  chime.stop(now + 0.29);
}

function playDoorUnlockSfx(): void {
  const ctx = getLockAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = [440, 554.37, 659.25, 880];
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = now + idx * 0.075;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  });
}

interface FloatingFeedback {
  id: number;
  xPct: number;
  yPct: number;
  label: string;
  tone: 'hit' | 'near' | 'miss';
}

export interface SewerKeyholeMinigameOverlayProps {
  onUnlocked: () => void;
  onCancel: () => void;
}

export const SewerKeyholeMinigameOverlay: React.FC<SewerKeyholeMinigameOverlayProps> = ({
  onUnlocked,
  onCancel,
}) => {
  const arenaRef = useRef<HTMLDivElement | null>(null);

  const [pinsUnlocked, setPinsUnlocked] = useState<number>(0);
  const [attempts, setAttempts] = useState<number>(0);
  const [missStreak, setMissStreak] = useState<number>(0);
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [isJabbing, setIsJabbing] = useState<boolean>(false);
  const [boardShake, setBoardShake] = useState<boolean>(false);
  const [hitFlash, setHitFlash] = useState<boolean>(false);
  const [feedbacks, setFeedbacks] = useState<FloatingFeedback[]>([]);
  const [quip, setQuip] = useState<CompanionQuip>(INTRO_QUIPS[0]);
  const [quipSeq, setQuipSeq] = useState<number>(0);

  // Smooth real-time positions (percentages 0..100 inside the lockplate arena)
  const [keyholePos, setKeyholePos] = useState<{ x: number; y: number; tilt: number }>({
    x: 50,
    y: 50,
    tilt: 0,
  });
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: 50,
    y: 72,
    visible: true,
  });

  // Refs for 60fps requestAnimationFrame physics without stale closures
  const keyholeStateRef = useRef({
    x: 50,
    y: 50,
    vx: 22,
    vy: 16,
    phase: 0,
    feintCooldown: 1.6,
    slowAssistTimer: 0,
  });
  const pinsRef = useRef(0);
  const unlockedRef = useRef(false);
  const cursorRef = useRef({ x: 50, y: 72 });
  const feedbackSeqRef = useRef(0);
  const lastQuipTextRef = useRef<string>(INTRO_QUIPS[0].text);

  const pickNonRepeatingQuip = useCallback((pool: readonly CompanionQuip[]): CompanionQuip => {
    const filtered = pool.filter((item) => item.text !== lastQuipTextRef.current);
    const src = filtered.length > 0 ? filtered : pool;
    const picked = src[Math.floor(Math.random() * src.length)] ?? pool[0];
    lastQuipTextRef.current = picked.text;
    return picked;
  }, []);

  const showQuip = useCallback((next: CompanionQuip) => {
    lastQuipTextRef.current = next.text;
    setQuip(next);
    setQuipSeq((s) => s + 1);
  }, []);

  // Rotate intro remark once if player hesitates for 4.5s on start
  useEffect(() => {
    if (attempts > 0 || isUnlocked) return;
    const timer = window.setTimeout(() => {
      showQuip(INTRO_QUIPS[1]);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [attempts, isUnlocked, showQuip]);

  // Continuous 60fps moving keyhole loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!unlockedRef.current) {
        const st = keyholeStateRef.current;
        const pinStage = pinsRef.current; // 0, 1, or 2
        const baseSpeed = pinStage === 0 ? 1.0 : pinStage === 1 ? 1.32 : 1.62;
        const assistFactor = st.slowAssistTimer > 0 ? 0.62 : 1.0;
        if (st.slowAssistTimer > 0) {
          st.slowAssistTimer = Math.max(0, st.slowAssistTimer - dt);
        }

        st.phase += dt * (1.85 * baseSpeed * assistFactor);
        st.feintCooldown -= dt;

        // Playful dodge/feint impulse so the keyhole feels alive and mischievous
        if (st.feintCooldown <= 0) {
          st.feintCooldown = pinStage === 0 ? 1.8 : pinStage === 1 ? 1.3 : 0.95;
          const angle = Math.random() * Math.PI * 2;
          const speedMag = (24 + pinStage * 8) * assistFactor;
          st.vx = Math.cos(angle) * speedMag;
          st.vy = Math.sin(angle) * speedMag * 0.85;
        }

        // Subtle evasive nudge away from the key when the key gets very close on stages 2 & 3
        const dxKey = st.x - cursorRef.current.x;
        const dyKey = st.y - cursorRef.current.y;
        const distKey = Math.hypot(dxKey, dyKey);
        if (distKey > 1 && distKey < 18 && st.slowAssistTimer <= 0) {
          const evadeStrength = (pinStage === 0 ? 10 : pinStage === 1 ? 22 : 34) * dt;
          st.vx += (dxKey / distKey) * evadeStrength;
          st.vy += (dyKey / distKey) * evadeStrength;
        }

        // Smooth curved Lissajous drift blended with velocity
        const swirlVx = Math.cos(st.phase * 1.15) * (14 * baseSpeed * assistFactor);
        const swirlVy = Math.sin(st.phase * 1.55) * (12 * baseSpeed * assistFactor);

        // Clamp max speed so it stays fun & fair
        const maxV = (34 + pinStage * 10) * assistFactor;
        const vLen = Math.hypot(st.vx, st.vy);
        if (vLen > maxV) {
          st.vx = (st.vx / vLen) * maxV;
          st.vy = (st.vy / vLen) * maxV;
        }

        st.x += (st.vx + swirlVx) * dt;
        st.y += (st.vy + swirlVy) * dt;

        // Soft arena walls (12%..88% X, 17%..83% Y)
        if (st.x < 12) {
          st.x = 12;
          st.vx = Math.abs(st.vx) * 0.95 + 6;
        } else if (st.x > 88) {
          st.x = 88;
          st.vx = -Math.abs(st.vx) * 0.95 - 6;
        }
        if (st.y < 17) {
          st.y = 17;
          st.vy = Math.abs(st.vy) * 0.95 + 5;
        } else if (st.y > 83) {
          st.y = 83;
          st.vy = -Math.abs(st.vy) * 0.95 - 5;
        }

        const tilt = Math.max(-14, Math.min(14, st.vx * 0.32));
        setKeyholePos({ x: st.x, y: st.y, tilt });
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const pushFeedback = useCallback(
    (xPct: number, yPct: number, label: string, tone: 'hit' | 'near' | 'miss') => {
      const id = ++feedbackSeqRef.current;
      setFeedbacks((prev) => [...prev.slice(-4), { id, xPct, yPct, label, tone }]);
      window.setTimeout(() => {
        setFeedbacks((prev) => prev.filter((item) => item.id !== id));
      }, 750);
    },
    []
  );

  const attemptInsertKey = useCallback(
    (xPct: number, yPct: number) => {
      if (unlockedRef.current) return;

      setAttempts((a) => a + 1);
      setIsJabbing(true);
      window.setTimeout(() => setIsJabbing(false), 165);

      const arena = arenaRef.current;
      const rect = arena?.getBoundingClientRect();
      const kh = keyholeStateRef.current;

      // Measure real pixel distance so hit detection feels fair on every screen size
      let distPx = 999;
      if (rect && rect.width > 0 && rect.height > 0) {
        const dxPx = ((xPct - kh.x) / 100) * rect.width;
        const dyPx = ((yPct - kh.y) / 100) * rect.height;
        distPx = Math.hypot(dxPx, dyPx);
      } else {
        distPx = Math.hypot(xPct - kh.x, yPct - kh.y) * 5;
      }

      const pinStage = pinsRef.current;
      const hitRadiusPx = pinStage === 0 ? 44 : pinStage === 1 ? 39 : 35;
      const nearRadiusPx = hitRadiusPx * 1.85;

      if (distPx <= hitRadiusPx) {
        const nextPins = pinStage + 1;
        pinsRef.current = nextPins;
        setPinsUnlocked(nextPins);
        setMissStreak(0);
        setHitFlash(true);
        window.setTimeout(() => setHitFlash(false), 320);

        if (nextPins >= TOTAL_PINS) {
          unlockedRef.current = true;
          setIsUnlocked(true);
          playDoorUnlockSfx();
          pushFeedback(kh.x, kh.y, 'ОТКРЫТО!', 'hit');
          showQuip(VICTORY_QUIP);
        } else {
          playTumblerClickSfx(nextPins);
          pushFeedback(kh.x, kh.y, `ЩЁЛК! (${nextPins}/${TOTAL_PINS})`, 'hit');
          // Jump keyhole to a fresh spot after unlocking a pin
          kh.x = kh.x > 50 ? 22 + Math.random() * 20 : 58 + Math.random() * 20;
          kh.y = 26 + Math.random() * 48;
          kh.vx = (Math.random() > 0.5 ? 1 : -1) * (26 + nextPins * 8);
          kh.vy = (Math.random() > 0.5 ? 1 : -1) * (20 + nextPins * 6);
          showQuip(pickNonRepeatingQuip(nextPins === 1 ? HIT_1_QUIPS : HIT_2_QUIPS));
        }
        return;
      }

      // Missed the keyhole
      setBoardShake(true);
      window.setTimeout(() => setBoardShake(false), 220);

      setMissStreak((prevStreak) => {
        const nextStreak = prevStreak + 1;
        if (nextStreak >= 4) {
          // Gentle pity assist: slow the keyhole slightly for 2.4s so everyone succeeds comfortably
          keyholeStateRef.current.slowAssistTimer = 2.4;
          showQuip(pickNonRepeatingQuip(STREAK_MISS_QUIPS));
        } else if (distPx <= nearRadiusPx) {
          showQuip(pickNonRepeatingQuip(NEAR_MISS_QUIPS));
        } else {
          showQuip(pickNonRepeatingQuip(MISS_QUIPS));
        }
        return nextStreak;
      });

      if (distPx <= nearRadiusPx) {
        playKeyScrapeSfx();
        pushFeedback(xPct, yPct, 'Почти!', 'near');
      } else {
        playKeyClangSfx();
        pushFeedback(xPct, yPct, 'Дзынь!', 'miss');
      }
    },
    [pickNonRepeatingQuip, pushFeedback, showQuip]
  );

  const updatePointerCoords = useCallback((clientX: number, clientY: number) => {
    const arena = arenaRef.current;
    if (!arena) return null;
    const rect = arena.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(6, Math.min(94, ((clientY - rect.top) / rect.height) * 100));
    cursorRef.current = { x, y };
    setCursorPos({ x, y, visible: true });
    return { x, y };
  }, []);

  const handleArenaPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      updatePointerCoords(e.clientX, e.clientY);
    },
    [updatePointerCoords]
  );

  const handleArenaPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const coords = updatePointerCoords(e.clientX, e.clientY);
      if (coords) {
        attemptInsertKey(coords.x, coords.y);
      }
    },
    [attemptInsertKey, updatePointerCoords]
  );

  // Keyboard accessibility: Space/Enter stabs key at current position; Escape cancels
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !unlockedRef.current) {
        onCancel();
      } else if ((e.key === ' ' || e.key === 'Enter') && !unlockedRef.current) {
        e.preventDefault();
        attemptInsertKey(cursorRef.current.x, cursorRef.current.y);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attemptInsertKey, onCancel]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Мини-игра: Попади ключом в замочную скважину"
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-5 bg-[#07090C]/92 backdrop-blur-md"
    >
      <div className="relative w-full max-w-3xl rounded-2xl border border-[#D4A853]/45 bg-[#12100E] shadow-[0_28px_80px_rgba(0,0,0,0.88)] overflow-hidden flex flex-col">
        {/* Background sewer texture tint */}
        <img
          src={SEWER_DOOR_BACKDROP_URL}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-20 [image-rendering:pixelated]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0E0D0B]/88 via-[#12100D]/80 to-[#0B0A09]/95"
        />

        {/* Header bar */}
        <div className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#D4A853]/25 bg-[#0D0B09]/75">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/45 flex items-center justify-center shrink-0">
              {isUnlocked ? (
                <LockOpen className="w-4 h-4 text-[#4ADE80]" />
              ) : (
                <KeyRound className="w-4 h-4 text-[#F5D07A]" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold text-[#F7E3B0] leading-tight truncate">
                Зачарованный замок Вальмонта
              </h2>
              <p className="text-[11px] sm:text-xs text-[#A9A295] truncate">
                Попадите ключом в бегущую замочную скважину ({pinsUnlocked}/{TOTAL_PINS} засовов)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Tumbler Pin Progress */}
            <div className="flex items-center gap-1.5" aria-label={`Открыто засовов: ${pinsUnlocked} из ${TOTAL_PINS}`}>
              {Array.from({ length: TOTAL_PINS }).map((_, idx) => {
                const open = idx < pinsUnlocked;
                return (
                  <div
                    key={idx}
                    className={`w-7 h-7 rounded-md border flex items-center justify-center transition-all duration-300 ${
                      open
                        ? 'border-[#4ADE80]/80 bg-[#14532D]/70 text-[#86EFAC] scale-105 shadow-[0_0_12px_rgba(74,222,128,0.45)]'
                        : 'border-[#D4A853]/30 bg-[#1B1611]/90 text-[#8A7D65]'
                    }`}
                  >
                    {open ? <LockOpen className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  </div>
                );
              })}
            </div>

            {!isUnlocked && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-xs text-[#C7C0B3] hover:text-[#F5F3EE] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Назад</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Iron Lockplate Arena */}
        <div className="relative z-10 px-4 sm:px-5 pt-4 pb-3">
          <div
            ref={arenaRef}
            onPointerMove={handleArenaPointerMove}
            onPointerDown={handleArenaPointerDown}
            className={`relative w-full h-[270px] sm:h-[310px] rounded-xl border-2 overflow-hidden select-none touch-none transition-transform duration-150 ${
              isUnlocked
                ? 'border-[#4ADE80]/75 cursor-default'
                : 'border-[#9E7B3A]/70 cursor-none'
            } ${boardShake ? 'translate-x-1 -translate-y-0.5' : ''}`}
            style={{
              background:
                'radial-gradient(ellipse at 50% 42%, #2B241E 0%, #1C1714 58%, #100D0B 100%)',
              boxShadow: hitFlash
                ? 'inset 0 0 42px rgba(74, 222, 128, 0.35), 0 12px 30px rgba(0,0,0,0.7)'
                : 'inset 0 0 40px rgba(0,0,0,0.8), 0 12px 30px rgba(0,0,0,0.7)',
            }}
          >
            {/* Wood plank grain & forged iron plate bands */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(90deg, rgba(255,220,160,0.08) 0px, rgba(255,220,160,0.08) 2px, transparent 2px, transparent 54px)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-[20%] h-5 bg-gradient-to-b from-[#3A3532]/55 via-[#221F1D]/70 to-[#141210]/60 border-y border-white/[0.06]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-[20%] h-5 bg-gradient-to-b from-[#3A3532]/55 via-[#221F1D]/70 to-[#141210]/60 border-y border-white/[0.06]"
            />

            {/* Corner iron rivets */}
            {[
              'top-3 left-3',
              'top-3 right-3',
              'bottom-3 left-3',
              'bottom-3 right-3',
            ].map((pos) => (
              <span
                key={pos}
                aria-hidden="true"
                className={`pointer-events-none absolute ${pos} w-3 h-3 rounded-full bg-gradient-to-br from-[#6B6258] to-[#231F1B] border border-black/70 shadow-inner`}
              />
            ))}

            {/* Moving Ornate Brass Keyhole Target */}
            <div
              aria-hidden="true"
              style={{
                left: `${keyholePos.x}%`,
                top: `${keyholePos.y}%`,
                transform: `translate(-50%, -50%) rotate(${isUnlocked ? 0 : keyholePos.tilt}deg) scale(${isUnlocked ? 1.18 : 1})`,
              }}
              className="pointer-events-none absolute z-10 transition-[scale] duration-300"
            >
              {/* Soft golden pulse halo */}
              <div
                className={`absolute -inset-4 rounded-full blur-md transition-colors duration-300 ${
                  isUnlocked
                    ? 'bg-[#4ADE80]/45'
                    : hitFlash
                      ? 'bg-[#FDE047]/55'
                      : 'bg-[#D4A853]/28'
                }`}
              />
              {/* Ornate brass escutcheon plate */}
              <div
                className={`relative w-16 h-20 rounded-[44%] border-2 flex flex-col items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.85)] ${
                  isUnlocked
                    ? 'border-[#86EFAC] bg-gradient-to-b from-[#3F6212] via-[#166534] to-[#052E16]'
                    : 'border-[#F7DC94] bg-gradient-to-b from-[#E5BC6B] via-[#A97E35] to-[#5B3E13]'
                }`}
              >
                {/* Inner engraved ring */}
                <div className="w-12 h-16 rounded-[44%] border border-black/35 bg-black/15 flex flex-col items-center justify-center">
                  {/* Classic keyhole silhouette */}
                  <div className="w-5 h-5 rounded-full bg-[#090807] border border-[#FDE68A]/55 shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)]" />
                  <div className="-mt-1 w-3.5 h-6 bg-[#090807] border-x border-b border-[#FDE68A]/45 rounded-b-sm" />
                </div>
              </div>
            </div>

            {/* Floating hit / near-miss / clang indicators */}
            {feedbacks.map((fb) => (
              <div
                key={fb.id}
                style={{
                  left: `${fb.xPct}%`,
                  top: `${fb.yPct}%`,
                  transform: 'translate(-50%, -120%)',
                }}
                className={`pointer-events-none absolute z-30 px-2.5 py-0.5 rounded-md text-xs font-bold tracking-wide shadow-lg animate-bounce ${
                  fb.tone === 'hit'
                    ? 'bg-[#14532D]/95 text-[#86EFAC] border border-[#4ADE80]/70'
                    : fb.tone === 'near'
                      ? 'bg-[#422006]/95 text-[#FDE047] border border-[#FACC15]/70'
                      : 'bg-[#291515]/90 text-[#FCA5A5] border border-[#F87171]/50'
                }`}
              >
                {fb.label}
              </div>
            ))}

            {/* Player's Valmont Key Cursor */}
            {cursorPos.visible && !isUnlocked && (
              <div
                aria-hidden="true"
                style={{
                  left: `${cursorPos.x}%`,
                  top: `${cursorPos.y}%`,
                  transform: `translate(-18%, -18%) rotate(${isJabbing ? '-36deg' : '-22deg'}) scale(${isJabbing ? 0.84 : 1})`,
                }}
                className="pointer-events-none absolute z-20 transition-transform duration-100"
              >
                {/* Aim point dot at tip of key */}
                <div className="w-2.5 h-2.5 rounded-full bg-[#FEF08A] shadow-[0_0_10px_#FACC15] border border-[#78350F]" />
                {/* Ornate key icon extending diagonally from tip */}
                <div className="ml-1 -mt-1 flex items-center drop-shadow-[0_6px_12px_rgba(0,0,0,0.9)]">
                  <div className="w-11 h-2.5 rounded-l-sm bg-gradient-to-r from-[#FDE68A] via-[#D4A853] to-[#926825] border border-[#FEF9C3]/60 relative">
                    <span className="absolute left-1 top-full w-1.5 h-2 bg-[#D4A853] border-x border-b border-[#FEF9C3]/50 rounded-b-[1px]" />
                    <span className="absolute left-3.5 top-full w-1.5 h-2.5 bg-[#E5BC6B] border-x border-b border-[#FEF9C3]/50 rounded-b-[1px]" />
                  </div>
                  <div className="-ml-1 w-8 h-8 rounded-full border-[3px] border-[#F7DC94] bg-[#2D1F0D]/85 shadow-inner flex items-center justify-center">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#FBBF24]/75" />
                  </div>
                </div>
              </div>
            )}

            {/* Victory Overlay Curtain inside the lockplate */}
            {isUnlocked && (
              <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#09140E]/78 backdrop-blur-[2px] px-4 text-center">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg border border-[#4ADE80]/60 bg-[#14532D]/85 text-[#BBF7D0] text-sm font-semibold shadow-lg mb-2.5">
                  <Sparkles className="w-4 h-4 text-[#4ADE80]" />
                  <span>Засов открыт! Тяжёлая дверь поддалась!</span>
                </div>
                <p className="text-xs sm:text-sm text-[#D6D1C6] max-w-md mb-4">
                  За распахнувшейся дверью видна каменная лестница, уходящая вверх в неизвестный замок.
                </p>
                <button
                  type="button"
                  onClick={onUnlocked}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4A853] via-[#E8C46D] to-[#C8963E] hover:brightness-110 text-[#110E09] text-sm font-bold shadow-[0_8px_24px_rgba(212,168,83,0.45)] transition-all cursor-pointer"
                >
                  <LockOpen className="w-4 h-4" />
                  <span>Подняться по лестнице наверх</span>
                </button>
              </div>
            )}

            {/* Subtle bottom instruction hint while locked */}
            {!isUnlocked && (
              <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-md bg-black/70 border border-[#D4A853]/25 text-[11px] text-[#D7CEBF] whitespace-nowrap">
                Наведите ключ на скважину и кликните (или нажмите Пробел) · Попыток: {attempts}
                {missStreak >= 4 ? ' · Айрис подсвечивает замок!' : ''}
              </div>
            )}
          </div>
        </div>

        {/* Live Funny Companion Commentary Strip (Айрис & Маня) */}
        <div className="relative z-10 px-4 sm:px-5 pb-4">
          <div
            key={quipSeq}
            className="flex items-center gap-3 sm:gap-4 rounded-xl border border-[#D4A853]/30 bg-[#191511]/92 px-3.5 py-2.5 shadow-inner"
          >
            <div className="flex items-center -space-x-2 shrink-0">
              <div
                className={`w-12 h-12 rounded-xl border flex items-center justify-center overflow-hidden transition-all ${
                  quip.speaker === 'Айрис'
                    ? 'border-[#38BDF8] bg-[#0C1D2E] scale-105 z-10 shadow-[0_0_14px_rgba(56,189,248,0.35)]'
                    : 'border-white/10 bg-[#141210] opacity-55 scale-95'
                }`}
              >
                <PixelNpcSprite spriteKey="rogue_detective" className="w-10 h-10" />
              </div>
              <div
                className={`w-12 h-12 rounded-xl border flex items-center justify-center overflow-hidden transition-all ${
                  quip.speaker === 'Маня'
                    ? 'border-[#F59E0B] bg-[#281A0B] scale-105 z-10 shadow-[0_0_14px_rgba(245,158,11,0.35)]'
                    : 'border-white/10 bg-[#141210] opacity-55 scale-95'
                }`}
              >
                <PixelNpcSprite spriteKey="hidden_cat_npc" className="w-10 h-10" />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-0.5">
                <span
                  className={`text-xs font-bold tracking-wide ${
                    quip.speaker === 'Айрис' ? 'text-[#7DD3FC]' : 'text-[#FCD34D]'
                  }`}
                >
                  {quip.speaker}
                </span>
                <span className="text-[10px] text-[#8E8679]">комментирует взлом</span>
              </div>
              <p className="text-xs sm:text-sm text-[#F3EEE4] leading-snug">{quip.text}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
