import React from 'react';
import { motion } from 'motion/react';

export type DinoMood =
  | 'idle'
  | 'watching'
  | 'suspense'
  | 'sweating'
  | 'impressed'
  | 'exploded'
  | 'victory';

interface DinoSpectatorProps {
  mood: DinoMood;
  message: string;
  /** Normalized cursor offset in [-1, 1] so the dinosaur's eyes track the mouse over the minefield */
  lookX: number;
  lookY: number;
  onResetClick: () => void;
}

const MOOD_META: Record<
  DinoMood,
  {
    ringClass: string;
    glowClass: string;
    tagLabel: string;
    tagClass: string;
  }
> = {
  idle: {
    ringClass: 'border-white/15 hover:border-[#D4A853]/65',
    glowClass: 'from-emerald-950/50 via-[#151821] to-[#101116]',
    tagLabel: 'Готов смотреть',
    tagClass: 'text-[#9A968E]',
  },
  watching: {
    ringClass: 'border-white/15 hover:border-[#D4A853]/65',
    glowClass: 'from-emerald-950/45 via-[#151821] to-[#101116]',
    tagLabel: 'Следит за полем',
    tagClass: 'text-emerald-300/90',
  },
  suspense: {
    ringClass: 'border-amber-400/50 hover:border-amber-300',
    glowClass: 'from-amber-950/55 via-[#19171B] to-[#101116]',
    tagLabel: 'Затаил дыхание',
    tagClass: 'text-amber-300',
  },
  sweating: {
    ringClass: 'border-orange-400/65 hover:border-orange-300',
    glowClass: 'from-orange-950/65 via-[#1E1514] to-[#101116]',
    tagLabel: 'Опасная зона!',
    tagClass: 'text-orange-300',
  },
  impressed: {
    ringClass: 'border-sky-400/55 hover:border-sky-300',
    glowClass: 'from-sky-950/55 via-[#141A24] to-[#101116]',
    tagLabel: 'Впечатлён!',
    tagClass: 'text-sky-300',
  },
  exploded: {
    ringClass: 'border-red-500/70 hover:border-red-400',
    glowClass: 'from-red-950/75 via-[#211215] to-[#101116]',
    tagLabel: 'БАБАХ!',
    tagClass: 'text-red-400',
  },
  victory: {
    ringClass: 'border-[#D4A853] hover:border-[#FCE199]',
    glowClass: 'from-[#473411]/80 via-[#1E1A12] to-[#101116]',
    tagLabel: 'Победа!',
    tagClass: 'text-[#FCE199]',
  },
};

export function DinoSpectator({
  mood,
  message,
  lookX,
  lookY,
  onResetClick,
}: DinoSpectatorProps) {
  const meta = MOOD_META[mood];
  const pupilX = Math.max(-2.6, Math.min(2.6, lookX * 2.6));
  const pupilY = Math.max(-2.0, Math.min(2.2, lookY * 2.0));

  const bodyAnimate =
    mood === 'exploded'
      ? { x: [0, -4, 4, -2.5, 2, 0], y: [0, 3, 1, 2], rotate: [0, -3, 2, -1] }
      : mood === 'victory'
        ? { y: [0, -6, 0, -4, 0], rotate: [0, -2, 2, 0] }
        : mood === 'impressed'
          ? { y: [0, -4, 0], scale: [1, 1.03, 1] }
          : mood === 'sweating'
            ? { x: [-0.8, 0.8, -0.8, 0.8, 0], y: [0, 1, 0] }
            : mood === 'suspense'
              ? { y: [0, 1.5], scale: [1, 0.99] }
              : { y: [0, -1.6, 0] };

  const bodyTransition =
    mood === 'exploded'
      ? { duration: 0.45, ease: 'easeOut' as const }
      : mood === 'victory'
        ? { duration: 0.95, repeat: Infinity, repeatDelay: 0.2, ease: 'easeInOut' as const }
        : mood === 'sweating'
          ? { duration: 0.32, repeat: Infinity, ease: 'linear' as const }
          : mood === 'impressed'
            ? { duration: 0.48, ease: 'easeOut' as const }
            : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' as const };

  return (
    <div className="flex items-center gap-3.5 min-w-0">
      {/* Interactive spectator portrait button — clicking starts a fresh round like classic Minesweeper */}
      <button
        type="button"
        onClick={onResetClick}
        title="Нажмите на динозаврика, чтобы начать новую партию (R)"
        aria-label="Динозаврик-зритель: начать новую партию"
        className={`relative w-[84px] h-[84px] rounded-xl border bg-gradient-to-b overflow-hidden shrink-0 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${meta.ringClass} ${meta.glowClass}`}
      >
        <svg
          viewBox="0 0 120 120"
          className="w-full h-full select-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="ms-dino-skin" x1="25" y1="22" x2="90" y2="108" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={mood === 'exploded' ? '#495852' : '#4EBF7F'} />
              <stop offset="58%" stopColor={mood === 'exploded' ? '#36433E' : '#2D925D'} />
              <stop offset="100%" stopColor={mood === 'exploded' ? '#252E2B' : '#1E6943'} />
            </linearGradient>
            <linearGradient id="ms-dino-belly" x1="48" y1="58" x2="72" y2="108" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={mood === 'exploded' ? '#7D8278' : '#BCE8A6'} />
              <stop offset="100%" stopColor={mood === 'exploded' ? '#5A6057' : '#85C47B'} />
            </linearGradient>
            <linearGradient id="ms-dino-helmet" x1="36" y1="14" x2="88" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F5D27B" />
              <stop offset="55%" stopColor="#D4A853" />
              <stop offset="100%" stopColor="#946D24" />
            </linearGradient>
          </defs>

          {/* Subtle arena spotlight arch behind spectator */}
          <ellipse cx="60" cy="70" rx="46" ry="38" fill="rgba(255,255,255,0.03)" />

          {/* Victory sparkles */}
          {mood === 'victory' && (
            <motion.g
              initial={{ opacity: 0 }}
              animate={{ opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 1.4, repeat: Infinity }}
            >
              <path d="M18 26 L20 20 L22 26 L28 28 L22 30 L20 36 L18 30 L12 28 Z" fill="#FCE199" />
              <path d="M98 22 L99.5 17.5 L101 22 L105.5 23.5 L101 25 L99.5 29.5 L98 25 L93.5 23.5 Z" fill="#F5D27B" />
              <circle cx="104" cy="48" r="2.2" fill="#4ADE80" />
              <circle cx="15" cy="52" r="2" fill="#60A5FA" />
            </motion.g>
          )}

          {/* Sweating danger alert marks */}
          {mood === 'sweating' && (
            <motion.g
              initial={{ opacity: 0.6 }}
              animate={{ opacity: [0.4, 1, 0.4], y: [0, -2, 0] }}
              transition={{ duration: 0.55, repeat: Infinity }}
            >
              <text x="12" y="34" fill="#FB923C" fontSize="18" fontWeight="900" fontFamily="monospace">
                !
              </text>
              <text x="98" y="34" fill="#F87171" fontSize="18" fontWeight="900" fontFamily="monospace">
                !
              </text>
            </motion.g>
          )}

          {/* Cartoon smoke puffs after explosion */}
          {mood === 'exploded' && (
            <g>
              <motion.circle
                cx="42"
                cy="18"
                r="7"
                fill="rgba(210,214,224,0.34)"
                animate={{ y: [4, -14], x: [0, -5], opacity: [0.65, 0], scale: [0.7, 1.35] }}
                transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }}
              />
              <motion.circle
                cx="76"
                cy="16"
                r="8"
                fill="rgba(190,196,210,0.32)"
                animate={{ y: [6, -15], x: [0, 6], opacity: [0.6, 0], scale: [0.75, 1.4] }}
                transition={{ duration: 1.7, repeat: Infinity, delay: 0.4, ease: 'easeOut' }}
              />
              <motion.circle
                cx="60"
                cy="12"
                r="6"
                fill="rgba(235,235,240,0.28)"
                animate={{ y: [6, -14], opacity: [0.55, 0], scale: [0.8, 1.3] }}
                transition={{ duration: 1.4, repeat: Infinity, delay: 0.8, ease: 'easeOut' }}
              />
            </g>
          )}

          {/* Unified anatomical dinosaur group */}
          <motion.g
            animate={bodyAnimate}
            transition={bodyTransition}
            style={{ transformOrigin: '60px 98px' }}
          >
            {/* Tail smoothly curving behind lower-left torso */}
            <motion.path
              d="M36 96 C20 96 14 86 18 76 C21 82 28 84 40 84 Z"
              fill="url(#ms-dino-skin)"
              stroke="#143D29"
              strokeWidth="2.2"
              strokeLinejoin="round"
              animate={
                mood === 'victory' || mood === 'watching'
                  ? { rotate: [0, 6, -4, 0] }
                  : { rotate: 0 }
              }
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
              style={{ transformOrigin: '38px 90px' }}
            />

            {/* Dorsal crest plates attached flush to upper back & neck */}
            <path
              d="M33 66 L25 60 L34 55 Z M35 53 L28 45 L38 43 Z M41 41 L36 33 L46 34 Z"
              fill="#D4A853"
              stroke="#143D29"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />

            {/* Connected Torso + Neck + Rounded Head silhouette */}
            <path
              d="M36 106
                 C33 88 34 68 38 56
                 C37 42 44 28 60 28
                 C76 28 86 36 88 48
                 C93 52 94 60 88 65
                 C84 68 79 69 76 70
                 C82 80 84 93 82 106 Z"
              fill="url(#ms-dino-skin)"
              stroke="#143D29"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />

            {/* Soft belly stripes */}
            <path
              d="M48 72 C56 70 68 72 72 80 C74 88 74 98 72 106 L46 106 C45 94 45 80 48 72 Z"
              fill="url(#ms-dino-belly)"
            />
            <path
              d="M49 82 Q60 85 71 82 M48 91 Q60 94 72 91 M48 100 Q60 103 71 100"
              stroke="#1E6943"
              strokeOpacity="0.35"
              strokeWidth="1.6"
              fill="none"
              strokeLinecap="round"
            />

            {/* Explosion soot patch across snout */}
            {mood === 'exploded' && (
              <ellipse cx="70" cy="57" rx="14" ry="8" fill="rgba(18,18,22,0.52)" />
            )}

            {/* Eyes */}
            {mood === 'exploded' ? (
              <g stroke="#F8FAFC" strokeWidth="2.4" strokeLinecap="round">
                {/* Left X eye */}
                <circle cx="54" cy="46" r="6.5" fill="#18181F" stroke="#143D29" strokeWidth="1.8" />
                <path d="M51 43 L57 49 M57 43 L51 49" />
                {/* Right X eye */}
                <circle cx="71" cy="46" r="6.5" fill="#18181F" stroke="#143D29" strokeWidth="1.8" />
                <path d="M68 43 L74 49 M74 43 L68 49" />
              </g>
            ) : mood === 'impressed' ? (
              <g>
                <circle cx="54" cy="46" r="6.6" fill="#FFFFFF" stroke="#143D29" strokeWidth="1.8" />
                <circle cx="71" cy="46" r="6.6" fill="#FFFFFF" stroke="#143D29" strokeWidth="1.8" />
                {/* Sparkling star pupils */}
                <path
                  d="M54 41.5 L55.4 44.6 L58.5 46 L55.4 47.4 L54 50.5 L52.6 47.4 L49.5 46 L52.6 44.6 Z"
                  fill="#0B0B0E"
                />
                <path
                  d="M71 41.5 L72.4 44.6 L75.5 46 L72.4 47.4 L71 50.5 L69.6 47.4 L66.5 46 L69.6 44.6 Z"
                  fill="#0B0B0E"
                />
                <circle cx="52" cy="44" r="1.3" fill="#FCE199" />
                <circle cx="69" cy="44" r="1.3" fill="#FCE199" />
              </g>
            ) : (
              <g>
                {/* Sclera */}
                <circle cx="54" cy="46" r="6.4" fill="#FFFFFF" stroke="#143D29" strokeWidth="1.8" />
                <circle cx="71" cy="46" r="6.4" fill="#FFFFFF" stroke="#143D29" strokeWidth="1.8" />
                {/* Cursor-tracking pupils */}
                <circle
                  cx={54 + pupilX}
                  cy={46 + pupilY}
                  r={mood === 'sweating' || mood === 'suspense' ? 2.1 : 3.1}
                  fill="#0B0B0E"
                />
                <circle
                  cx={71 + pupilX}
                  cy={46 + pupilY}
                  r={mood === 'sweating' || mood === 'suspense' ? 2.1 : 3.1}
                  fill="#0B0B0E"
                />
                {/* Crisp catchlights */}
                <circle cx={53 + pupilX * 0.6} cy={44.5 + pupilY * 0.6} r="1.15" fill="#FFFFFF" />
                <circle cx={70 + pupilX * 0.6} cy={44.5 + pupilY * 0.6} r="1.15" fill="#FFFFFF" />

                {/* Expressive worried eyebrows when sweating or in suspense */}
                {(mood === 'sweating' || mood === 'suspense') && (
                  <g stroke="#143D29" strokeWidth="2.2" strokeLinecap="round">
                    <path d="M47 39 L58 36.5" />
                    <path d="M67 36.5 L78 39" />
                  </g>
                )}
              </g>
            )}

            {/* Cool gold-rimmed sunglasses on Victory (classic Minesweeper tribute!) */}
            {mood === 'victory' && (
              <motion.g
                initial={{ y: -18, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              >
                <rect x="45.5" y="40.5" width="16" height="10.5" rx="3" fill="#0B0B0E" stroke="#F5D27B" strokeWidth="1.8" />
                <rect x="63.5" y="40.5" width="16" height="10.5" rx="3" fill="#0B0B0E" stroke="#F5D27B" strokeWidth="1.8" />
                <path d="M61.5 44.5 L63.5 44.5" stroke="#F5D27B" strokeWidth="2" />
                <path d="M48 43 L52 43 M66 43 L70 43" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" strokeLinecap="round" />
              </motion.g>
            )}

            {/* Nostril */}
            <circle cx="83" cy="52.5" r="1.35" fill="#143D29" />

            {/* Mouth expressions */}
            {mood === 'exploded' ? (
              <path
                d="M57 62 Q67 57 78 63 Q70 70 57 62 Z"
                fill="#5A1622"
                stroke="#143D29"
                strokeWidth="1.8"
              />
            ) : mood === 'sweating' ? (
              <path
                d="M56 62 Q60 59 64 62 T72 62 T79 62"
                fill="none"
                stroke="#143D29"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            ) : mood === 'suspense' ? (
              <ellipse cx="68" cy="62" rx="4.5" ry="3.2" fill="#1E3A2A" stroke="#143D29" strokeWidth="1.6" />
            ) : mood === 'victory' || mood === 'impressed' ? (
              <g>
                <path
                  d="M55 59 Q68 69 81 59 Z"
                  fill="#991B1B"
                  stroke="#143D29"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path d="M60 60 L62 63 L64 60 M72 60 L74 63 L76 60" fill="#FFFFFF" />
              </g>
            ) : (
              <path
                d="M57 60 Q68 66 79 59"
                fill="none"
                stroke="#143D29"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            )}

            {/* Animated sweat drops when high mine cluster detected */}
            {mood === 'sweating' && (
              <motion.g
                animate={{ y: [0, 8, 0], opacity: [0.95, 0.3, 0.95] }}
                transition={{ duration: 0.85, repeat: Infinity, ease: 'easeIn' }}
              >
                <path
                  d="M42 42 C42 42 38 48 42 50 C46 48 42 42 42 42 Z"
                  fill="#60A5FA"
                  stroke="#1E3A8A"
                  strokeWidth="0.9"
                />
                <path
                  d="M84 37 C84 37 81 42 84 44 C87 42 84 37 84 37 Z"
                  fill="#93C5FD"
                  stroke="#1E3A8A"
                  strokeWidth="0.8"
                />
              </motion.g>
            )}

            {/* Sapper Hard-Hat Helmet (tilts askew on explosion!) */}
            <motion.g
              animate={
                mood === 'exploded'
                  ? { rotate: -19, x: -5, y: -2 }
                  : mood === 'victory'
                    ? { rotate: [0, -3, 3, 0], y: [0, -2, 0] }
                    : { rotate: 0, x: 0, y: 0 }
              }
              transition={{ duration: 0.35 }}
              style={{ transformOrigin: '60px 30px' }}
            >
              <path
                d="M39 32 C41 18 52 13 62 13 C73 13 82 19 84 32 Z"
                fill="url(#ms-dino-helmet)"
                stroke="#5C4212"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <rect
                x="35"
                y="29"
                width="54"
                height="5.5"
                rx="2.75"
                fill="#E5BC6B"
                stroke="#5C4212"
                strokeWidth="1.8"
              />
              {/* Little headlamp on helmet */}
              <circle
                cx="64"
                cy="23"
                r="4.2"
                fill={mood === 'exploded' ? '#52525B' : '#FEF08A'}
                stroke="#5C4212"
                strokeWidth="1.5"
              />
            </motion.g>

            {/* Left arm (holds tiny red flag in idle/watching, waves in victory) */}
            <motion.g
              animate={
                mood === 'victory'
                  ? { rotate: [-14, 18, -14] }
                  : mood === 'suspense' || mood === 'sweating'
                    ? { rotate: 24, y: -4 }
                    : { rotate: [0, 3, 0] }
              }
              transition={{ duration: mood === 'victory' ? 0.45 : 2.0, repeat: Infinity }}
              style={{ transformOrigin: '46px 76px' }}
            >
              <path
                d="M46 76 C38 77 33 74 31 69"
                fill="none"
                stroke="#2D925D"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
              <path
                d="M46 76 C38 77 33 74 31 69"
                fill="none"
                stroke="#143D29"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              {/* Tiny Minesweeper flag held in paw */}
              {(mood === 'idle' || mood === 'watching' || mood === 'victory') && (
                <g>
                  <line x1="29" y1="74" x2="29" y2="52" stroke="#D4A853" strokeWidth="2" strokeLinecap="round" />
                  <path d="M29 52 L17 56.5 L29 61 Z" fill="#EF4444" stroke="#7F1D1D" strokeWidth="1" />
                </g>
              )}
            </motion.g>

            {/* Right arm */}
            <motion.g
              animate={
                mood === 'victory'
                  ? { rotate: [16, -20, 16] }
                  : mood === 'suspense' || mood === 'sweating'
                    ? { rotate: -26, y: -4 }
                    : { rotate: 0 }
              }
              transition={{ duration: 0.45, repeat: mood === 'victory' ? Infinity : 0 }}
              style={{ transformOrigin: '75px 76px' }}
            >
              <path
                d="M75 76 C83 77 88 73 91 67"
                fill="none"
                stroke="#2D925D"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
              <path
                d="M75 76 C83 77 88 73 91 67"
                fill="none"
                stroke="#143D29"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </motion.g>
          </motion.g>

          {/* Spectator wooden-brass railing at bottom of booth */}
          <rect x="0" y="104" width="120" height="16" fill="#181922" />
          <line x1="0" y1="104" x2="120" y2="104" stroke="#D4A853" strokeOpacity="0.45" strokeWidth="2" />
        </svg>
      </button>

      {/* Live Dinosaur Reaction Copy */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[11px] font-medium">
          <span className="text-[#F5F3EE] font-semibold">Дино-наблюдатель</span>
          <span aria-hidden="true" className="text-[#68655F]">
            ·
          </span>
          <span className={meta.tagClass}>{meta.tagLabel}</span>
        </div>
        <p className="mt-1 text-xs sm:text-sm text-[#E5E2DC] leading-snug line-clamp-2">
          {message}
        </p>
        <p className="mt-1 text-[11px] text-[#68655F]">
          Клик по динозаврику или клавиша <span className="font-mono text-[#9A968E]">R</span> — новая партия
        </p>
      </div>
    </div>
  );
}
