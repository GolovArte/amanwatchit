import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { playGodzillaSpinSound, readWheelSoundMuted } from '../utils/wheelAudio';

export type GodzillaPhase = 'idle' | 'emerge' | 'windup' | 'swipe' | 'retreat';

interface GodzillaWheelSpinnerProps {
  /** Increment this counter every time a wheel launch/spin begins. */
  triggerCount: number;
  /** Fired at the exact moment Godzilla's claw swipes the wheel rim clockwise. */
  onSpinImpulse?: () => void;
  /** Fired once Godzilla finishes stepping back off the wheel stage. */
  onSequenceEnd?: () => void;
}

const WINDUP_AT_MS = 400;
const SWIPE_AT_MS = 740;
const RETREAT_AT_MS = 1320;
const END_AT_MS = 1980;

/**
 * Animated Kaiju Godzilla overlay staged directly over the auction wheel:
 * emerges from the left flank with charging atomic dorsal fins, grabs the
 * upper-left brass rim, swipes it clockwise with a golden-blue shockwave to
 * launch the wheel, roars, and steps back cleanly out of the way.
 */
export function GodzillaWheelSpinner({
  triggerCount,
  onSpinImpulse,
  onSequenceEnd,
}: GodzillaWheelSpinnerProps) {
  const [phase, setPhase] = useState<GodzillaPhase>('idle');
  const lastTriggerRef = useRef<number>(0);
  const impulseCallbackRef = useRef(onSpinImpulse);
  const endCallbackRef = useRef(onSequenceEnd);

  useEffect(() => {
    impulseCallbackRef.current = onSpinImpulse;
    endCallbackRef.current = onSequenceEnd;
  }, [onSpinImpulse, onSequenceEnd]);

  useEffect(() => {
    if (triggerCount <= 0 || triggerCount === lastTriggerRef.current) {
      if (triggerCount === 0) {
        lastTriggerRef.current = 0;
        setPhase('idle');
      }
      return;
    }

    lastTriggerRef.current = triggerCount;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    playGodzillaSpinSound(readWheelSoundMuted());

    if (prefersReduced) {
      setPhase('swipe');
      const tImpulse = window.setTimeout(() => {
        impulseCallbackRef.current?.();
      }, 160);
      const tEnd = window.setTimeout(() => {
        setPhase('idle');
        endCallbackRef.current?.();
      }, 720);
      return () => {
        window.clearTimeout(tImpulse);
        window.clearTimeout(tEnd);
      };
    }

    setPhase('emerge');

    const tWindup = window.setTimeout(() => {
      setPhase('windup');
    }, WINDUP_AT_MS);

    const tSwipe = window.setTimeout(() => {
      setPhase('swipe');
      impulseCallbackRef.current?.();
    }, SWIPE_AT_MS);

    const tRetreat = window.setTimeout(() => {
      setPhase('retreat');
    }, RETREAT_AT_MS);

    const tEnd = window.setTimeout(() => {
      setPhase('idle');
      endCallbackRef.current?.();
    }, END_AT_MS);

    return () => {
      window.clearTimeout(tWindup);
      window.clearTimeout(tSwipe);
      window.clearTimeout(tRetreat);
      window.clearTimeout(tEnd);
    };
  }, [triggerCount]);

  if (phase === 'idle') return null;

  const isCharging = phase === 'windup' || phase === 'swipe';
  const isSwiping = phase === 'swipe';
  const isRetreating = phase === 'retreat';

  // Body horizontal & vertical entrance/retreat choreography (compositor-only transforms)
  const bodyAnimate =
    phase === 'emerge'
      ? { x: 0, y: 0, rotate: -2, opacity: 1, scale: 1 }
      : phase === 'windup'
      ? { x: 10, y: -6, rotate: -6, opacity: 1, scale: 1.03 }
      : phase === 'swipe'
      ? { x: 24, y: 4, rotate: 5, opacity: 1, scale: 1.05 }
      : { x: -240, y: 36, rotate: -10, opacity: 0, scale: 0.94 };

  // Massive right forearm grabs the upper-left rim (windup) and whips clockwise (swipe)
  const armAnimate =
    phase === 'emerge'
      ? { rotate: -18, x: -6, y: 8 }
      : phase === 'windup'
      ? { rotate: -48, x: 14, y: -36 }
      : phase === 'swipe'
      ? { rotate: 46, x: 48, y: -22 }
      : { rotate: -10, x: -12, y: 18 };

  // Roaring lower jaw animation
  const jawAnimate =
    phase === 'emerge'
      ? { rotate: 8 }
      : phase === 'windup'
      ? { rotate: 18 }
      : phase === 'swipe'
      ? { rotate: 34 }
      : { rotate: 6 };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-xl select-none"
    >
      {/* Subtle atomic blue-gold ambient aura on left flank during charge & swipe */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: isSwiping ? 0.85 : isCharging ? 0.55 : isRetreating ? 0 : 0.25 }}
        transition={{ duration: 0.28 }}
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 22% 58%, rgba(56, 189, 248, 0.24) 0%, rgba(212, 168, 83, 0.1) 34%, transparent 66%)',
        }}
      />

      <svg
        viewBox="0 0 520 520"
        className="w-full h-full overflow-visible"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="gz-skin-main" x1="30" y1="150" x2="210" y2="490" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#354252" />
            <stop offset="48%" stopColor="#212A36" />
            <stop offset="100%" stopColor="#10151D" />
          </linearGradient>
          <linearGradient id="gz-skin-dark" x1="20" y1="220" x2="170" y2="480" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#202935" />
            <stop offset="100%" stopColor="#0C1017" />
          </linearGradient>
          <linearGradient id="gz-belly" x1="120" y1="270" x2="195" y2="490" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4A5564" />
            <stop offset="55%" stopColor="#333C49" />
            <stop offset="100%" stopColor="#1B212A" />
          </linearGradient>
          <linearGradient id="gz-plate-charge" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E0F2FE" />
            <stop offset="45%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
          <linearGradient id="gz-plate-rest" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4B5A6E" />
            <stop offset="100%" stopColor="#1B2330" />
          </linearGradient>
          <linearGradient id="gz-swipe-arc" x1="160" y1="120" x2="365" y2="150" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
            <stop offset="45%" stopColor="#7DD3FC" stopOpacity="0.95" />
            <stop offset="82%" stopColor="#F6DF9C" stopOpacity="1" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <filter id="gz-atomic-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="gz-drop-shadow" x="-20%" y="-20%" width="150%" height="150%">
            <feDropShadow dx="4" dy="8" stdDeviation="8" floodColor="#000000" floodOpacity="0.65" />
          </filter>
        </defs>

        {/* Clockwise Rim Impact & Claw Swipe Motion Arc (fires on wheel rim at SWIPE) */}
        {isSwiping && (
          <motion.g
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: [0, 1, 0.9, 0], scale: [0.88, 1.04, 1.1] }}
            transition={{ duration: 0.56, ease: 'easeOut' }}
            style={{ transformOrigin: '260px 260px' }}
          >
            {/* Three parallel Godzilla claw slash arcs sweeping clockwise along top rim */}
            <path
              d="M 118 148 A 192 192 0 0 1 368 106"
              stroke="url(#gz-swipe-arc)"
              strokeWidth="9"
              strokeLinecap="round"
              filter="url(#gz-atomic-glow)"
            />
            <path
              d="M 134 166 A 174 174 0 0 1 352 126"
              stroke="url(#gz-swipe-arc)"
              strokeWidth="5"
              strokeLinecap="round"
              opacity="0.88"
            />
            <path
              d="M 152 184 A 156 156 0 0 1 334 146"
              stroke="#F6DF9C"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.7"
            />

            {/* Rim impact spark burst where claws push the brass wheel edge */}
            <g transform="translate(215, 86)" filter="url(#gz-atomic-glow)">
              <circle cx="0" cy="0" r="10" fill="#E0F2FE" />
              <path
                d="M-28 -4 L-6 -3 L0 -24 L6 -3 L28 -4 L10 5 L18 24 L0 12 L-18 24 L-10 5 Z"
                fill="#F6DF9C"
                opacity="0.92"
              />
            </g>
          </motion.g>
        )}

        {/* Articulated Godzilla Kaiju Body Group */}
        <motion.g
          initial={{ x: -250, y: 58, rotate: -10, opacity: 0, scale: 0.92 }}
          animate={bodyAnimate}
          transition={{
            duration: phase === 'swipe' ? 0.24 : phase === 'retreat' ? 0.58 : 0.36,
            ease: phase === 'swipe' ? [0.22, 1, 0.36, 1] : [0.16, 1, 0.3, 1],
          }}
          style={{ transformOrigin: '90px 440px' }}
          filter="url(#gz-drop-shadow)"
        >
          {/* 1. Thick sweeping Kaiju Tail emerging at bottom-left */}
          <path
            d="M -28 456 Q 28 430 68 446 Q 112 465 138 515 L -34 525 Z"
            fill="url(#gz-skin-dark)"
            stroke="#090D12"
            strokeWidth="3"
          />

          {/* 2. Iconic Jagged Maple-Leaf Dorsal Plates (ignite sequentially in atomic blue!) */}
          {[
            {
              d: 'M 42 448 L 4 426 L 26 408 L 10 392 L 54 404 Z',
              delay: 0.0,
            },
            {
              d: 'M 54 398 L 4 366 L 30 348 L 12 326 L 68 344 Z',
              delay: 0.06,
            },
            {
              d: 'M 66 340 L 14 298 L 42 280 L 28 256 L 86 284 Z',
              delay: 0.12,
            },
            {
              d: 'M 86 278 L 44 236 L 70 222 L 62 200 L 110 232 Z',
              delay: 0.18,
            },
            {
              d: 'M 106 226 L 76 192 L 96 184 L 94 168 L 126 196 Z',
              delay: 0.24,
            },
          ].map((plate, idx) => (
            <motion.path
              key={idx}
              d={plate.d}
              fill={isCharging ? 'url(#gz-plate-charge)' : 'url(#gz-plate-rest)'}
              stroke={isCharging ? '#BAE6FD' : '#0B0F15'}
              strokeWidth={isCharging ? 2.2 : 2.5}
              strokeLinejoin="round"
              filter={isCharging ? 'url(#gz-atomic-glow)' : undefined}
              initial={{ opacity: 0.85 }}
              animate={{
                opacity: isSwiping ? [0.95, 1, 0.9] : isCharging ? 1 : 0.88,
                scale: isSwiping ? [1, 1.07, 1.02] : 1,
              }}
              transition={{ duration: 0.25, delay: isCharging ? plate.delay : 0 }}
              style={{ transformOrigin: '65px 310px' }}
            />
          ))}

          {/* 3. Far Left Shoulder & Forearm (bracing near lower rim) */}
          <path
            d="M 150 296 Q 192 312 206 344 L 190 356 Q 168 334 138 326 Z"
            fill="url(#gz-skin-dark)"
            stroke="#090D12"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />

          {/* 4. Colossal Muscular Kaiju Torso, Thick Neck & Ribbed Belly */}
          <path
            d="M 48 525
               Q 36 410 66 320
               Q 86 254 114 206
               L 168 214
               Q 186 266 202 332
               Q 214 416 196 525 Z"
            fill="url(#gz-skin-main)"
            stroke="#090D12"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />

          {/* Sculpted armored belly plates & chest scales */}
          <path
            d="M 146 232 Q 178 286 188 352 Q 196 426 178 522 L 136 522 Q 148 424 142 344 Q 134 278 124 236 Z"
            fill="url(#gz-belly)"
            opacity="0.9"
          />
          {[278, 308, 340, 374, 410, 446, 480].map((yPos) => (
            <path
              key={yPos}
              d={`M 134 ${yPos} Q 162 ${yPos - 6} 184 ${yPos + 4}`}
              stroke="#0D1219"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.72"
            />
          ))}
          {/* Rugged dorsal shoulder scale folds */}
          <path d="M 78 322 Q 108 310 128 324" stroke="#455569" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
          <path d="M 70 364 Q 102 350 124 366" stroke="#455569" strokeWidth="2.4" strokeLinecap="round" opacity="0.5" />
          <path d="M 64 408 Q 98 396 122 412" stroke="#455569" strokeWidth="2.4" strokeLinecap="round" opacity="0.45" />

          {/* 5. Sculpted Godzilla Head + Articulated Roaring Lower Jaw + Atomic Breath Glow */}
          <g transform="translate(118, 152)">
            {/* Subtle glowing atomic breath plume when roaring & swiping */}
            {isSwiping && (
              <motion.path
                d="M 78 62 Q 124 52 162 30 Q 134 64 154 78 Q 116 74 74 74 Z"
                fill="#38BDF8"
                opacity="0.58"
                filter="url(#gz-atomic-glow)"
                initial={{ scaleX: 0.2, opacity: 0 }}
                animate={{ scaleX: [0.3, 1.1, 0.8], opacity: [0, 0.72, 0] }}
                transition={{ duration: 0.52, ease: 'easeOut' }}
                style={{ transformOrigin: '76px 68px' }}
              />
            )}

            {/* Articulated Lower Jaw */}
            <motion.g
              animate={jawAnimate}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformOrigin: '32px 66px' }}
            >
              {/* Inner glowing throat / crimson mouth cavity */}
              <path
                d="M 28 56 L 94 56 L 86 72 L 32 72 Z"
                fill={isSwiping ? '#0EA5E9' : '#4A161C'}
              />
              {/* Lower jaw bone */}
              <path
                d="M 18 62 L 98 58 Q 104 68 92 78 L 46 84 Q 18 82 14 68 Z"
                fill="#1D2633"
                stroke="#090D12"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              {/* Sharp lower fangs */}
              <path
                d="M 46 60 L 50 51 L 54 60 M 60 60 L 65 50 L 70 60 M 76 59 L 82 49 L 87 59"
                fill="#F5F3EE"
                stroke="#090D12"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </motion.g>

            {/* Upper Kaiju Skull, Heavy Brow Crest & Boxy Snout */}
            <path
              d="M -6 66
                 L -8 30
                 Q 0 6 28 4
                 L 50 10
                 Q 66 16 96 20
                 Q 112 24 110 42
                 Q 108 56 90 58
                 L 34 62 Z"
              fill="url(#gz-skin-main)"
              stroke="#090D12"
              strokeWidth="3.2"
              strokeLinejoin="round"
            />

            {/* Cranium brow ridges & snout highlights */}
            <path
              d="M 12 16 Q 32 10 52 18 L 94 26"
              stroke="#52647A"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Cheek horn / ear crest */}
            <path
              d="M 2 38 L -14 26 L 6 24 Z"
              fill={isCharging ? '#38BDF8' : '#354252'}
              stroke="#090D12"
              strokeWidth="2"
              strokeLinejoin="round"
            />

            {/* Sharp Upper Fangs */}
            <path
              d="M 44 60 L 49 71 L 55 59 M 60 59 L 66 72 L 72 58 M 77 58 L 84 71 L 90 57 M 93 56 L 99 66 L 103 54"
              fill="#F5F3EE"
              stroke="#090D12"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />

            {/* Snout Nostril */}
            <ellipse cx="96" cy="34" rx="4.5" ry="2.6" transform="rotate(-15 96 34)" fill="#090D12" />

            {/* Fierce Glowing Reptilian Eye under Heavy Brow */}
            <path d="M 26 26 Q 42 18 58 28" stroke="#090D12" strokeWidth="4" strokeLinecap="round" />
            <ellipse cx="42" cy="34" rx="10" ry="7.5" fill="#090D12" />
            <ellipse
              cx="43"
              cy="34"
              rx="7.2"
              ry="5.2"
              fill={isCharging ? '#7DD3FC' : '#F6DF9C'}
              filter={isCharging ? 'url(#gz-atomic-glow)' : undefined}
            />
            <ellipse cx="45" cy="34" rx="2.2" ry="4.5" fill="#090D12" />
            <circle cx="40.5" cy="32" r="1.8" fill="#FFFFFF" />
          </g>

          {/* 6. Articulated Massive Right Clawed Arm (reaches onto the wheel rim and SPINS IT!) */}
          <motion.g
            animate={armAnimate}
            transition={{
              duration: phase === 'swipe' ? 0.22 : 0.34,
              ease: phase === 'swipe' ? [0.12, 0.9, 0.28, 1] : [0.16, 1, 0.3, 1],
            }}
            style={{ transformOrigin: '126px 298px' }}
          >
            {/* Muscular upper arm & forearm */}
            <path
              d="M 108 286
                 Q 142 268 178 248
                 L 228 214
                 Q 244 218 242 238
                 L 196 282
                 Q 154 316 114 318 Z"
              fill="url(#gz-skin-main)"
              stroke="#090D12"
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            {/* Arm muscle highlight & elbow spike */}
            <path
              d="M 134 282 Q 166 264 206 238"
              stroke="#52647A"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              d="M 186 286 L 198 302 L 172 296 Z"
              fill={isCharging ? '#38BDF8' : '#354252'}
              stroke="#090D12"
              strokeWidth="2"
              strokeLinejoin="round"
            />

            {/* Massive 4-Clawed Kaiju Hand grabbing / swiping the brass wheel rim */}
            <g transform="translate(228, 212)">
              <path
                d="M -6 8 Q 10 -6 26 2 Q 34 16 20 30 Q 4 36 -8 24 Z"
                fill="#293444"
                stroke="#090D12"
                strokeWidth="2.8"
              />
              {/* Four curved razor ivory claws */}
              <path
                d="M 14 -1 Q 32 -12 44 -4 Q 30 6 20 8 Z"
                fill="#F5F3EE"
                stroke="#090D12"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="M 22 7 Q 42 0 52 10 Q 38 18 24 16 Z"
                fill="#F5F3EE"
                stroke="#090D12"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="M 22 17 Q 40 16 48 27 Q 33 30 20 24 Z"
                fill="#F5F3EE"
                stroke="#090D12"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="M 12 24 Q 24 32 30 42 Q 16 40 8 30 Z"
                fill="#F5F3EE"
                stroke="#090D12"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </g>
          </motion.g>
        </motion.g>
      </svg>
    </div>
  );
}
