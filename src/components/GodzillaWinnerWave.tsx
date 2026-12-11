import { AnimatePresence, motion } from 'motion/react';

interface GodzillaWinnerWaveProps {
  visible: boolean;
  className?: string;
}

/**
 * Celebratory 3/4-profile Godzilla that rises at the bottom-left when the auction
 * winner is revealed and waves warmly to the user.
 *
 * All articulated `<motion.g>` groups use world-space coordinates (never mixing SVG
 * `transform="translate(...)"` with Motion `animate`) so the head, dorsal ridge,
 * muscular arms, and tapering tail remain seamlessly joined at every animation frame.
 */
export function GodzillaWinnerWave({ visible, className = '' }: GodzillaWinnerWaveProps) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          aria-hidden="true"
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 210, scale: 0.88, rotate: -4 }
          }
          animate={
            prefersReducedMotion
              ? { opacity: 1 }
              : { opacity: 1, y: 0, scale: 1, rotate: 0 }
          }
          exit={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 180, scale: 0.9, rotate: -3 }
          }
          transition={{
            duration: prefersReducedMotion ? 0.2 : 0.62,
            delay: prefersReducedMotion ? 0 : 0.14,
            ease: [0.16, 1, 0.3, 1],
          }}
          className={`pointer-events-none select-none will-change-transform ${className}`}
        >
          <svg
            viewBox="0 0 380 380"
            className="w-full h-full overflow-visible"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient id="gzw-skin-main" x1="120" y1="70" x2="265" y2="372" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#3B4B5E" />
                <stop offset="48%" stopColor="#232E3B" />
                <stop offset="100%" stopColor="#111720" />
              </linearGradient>
              <linearGradient id="gzw-skin-dark" x1="30" y1="210" x2="210" y2="375" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#253140" />
                <stop offset="55%" stopColor="#18202B" />
                <stop offset="100%" stopColor="#0D1219" />
              </linearGradient>
              <linearGradient id="gzw-belly" x1="186" y1="154" x2="245" y2="374" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#586678" />
                <stop offset="55%" stopColor="#3A4554" />
                <stop offset="100%" stopColor="#1E2530" />
              </linearGradient>
              <linearGradient id="gzw-plate-outer" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#3D4F66" />
                <stop offset="100%" stopColor="#141C27" />
              </linearGradient>
              <linearGradient id="gzw-plate-core" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="52%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#0284C7" />
              </linearGradient>
              <radialGradient id="gzw-aura" cx="48%" cy="62%" r="48%">
                <stop offset="0%" stopColor="#D4A853" stopOpacity="0.22" />
                <stop offset="55%" stopColor="#38BDF8" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#0B0B0E" stopOpacity="0" />
              </radialGradient>
              <filter id="gzw-glow" x="-35%" y="-35%" width="170%" height="170%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="gzw-shadow" x="-20%" y="-20%" width="150%" height="150%">
                <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#000000" floodOpacity="0.6" />
              </filter>
            </defs>

            {/* Warm celebratory ambient glow behind Godzilla */}
            <circle cx="185" cy="240" r="154" fill="url(#gzw-aura)" />

            {/* Subtle rising celebration sparkles */}
            {!prefersReducedMotion &&
              [
                { cx: 88, cy: 84, r: 2.8, delay: 0.1 },
                { cx: 318, cy: 76, r: 3.4, delay: 0.45 },
                { cx: 266, cy: 48, r: 2.6, delay: 0.85 },
                { cx: 64, cy: 162, r: 2.4, delay: 1.2 },
              ].map((spark, i) => (
                <motion.circle
                  key={i}
                  cx={spark.cx}
                  cy={spark.cy}
                  r={spark.r}
                  fill={i % 2 === 0 ? '#F6DF9C' : '#7DD3FC'}
                  filter="url(#gzw-glow)"
                  animate={{
                    y: [0, -14, 0],
                    opacity: [0.22, 0.92, 0.22],
                  }}
                  transition={{
                    duration: 2.5 + i * 0.25,
                    delay: spark.delay,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                />
              ))}

            {/* Whole-body gentle happy breathing & sway anchored at the bottom */}
            <motion.g
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [0, -4, 0], rotate: [-1.1, 1.1, -1.1] }
              }
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              style={{ transformOrigin: '190px 376px' }}
              filter="url(#gzw-shadow)"
            >
              {/* 1. MASSIVE TAPERING KAIJU TAIL sweeping smoothly behind left hip */}
              <motion.g
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { rotate: [-2.5, 2.5, -2.5] }
                }
                transition={{ duration: 3.1, repeat: Infinity, ease: 'easeInOut' }}
                style={{ transformOrigin: '142px 326px' }}
              >
                {/* Small dorsal tail spines along the upper tail curve */}
                <path
                  d="M 104 316 L 86 292 L 106 298 L 118 312 Z"
                  fill="url(#gzw-plate-outer)"
                  stroke="#090D12"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <path
                  d="M 74 300 L 58 278 L 76 284 L 88 296 Z"
                  fill="url(#gzw-plate-outer)"
                  stroke="#090D12"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path
                  d="M 48 276 L 38 258 L 52 264 L 62 274 Z"
                  fill="url(#gzw-plate-outer)"
                  stroke="#090D12"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />

                {/* Thick armored tail body tapering naturally to a curved point */}
                <path
                  d="M 156 286
                     Q 106 300 72 280
                     Q 44 262 28 228
                     Q 23 218 19 224
                     Q 14 252 34 292
                     Q 58 338 104 358
                     Q 132 368 164 364 Z"
                  fill="url(#gzw-skin-dark)"
                  stroke="#090D12"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                {/* Tail ventral segment ridges */}
                <path d="M 122 356 Q 116 334 128 318" stroke="#0B1017" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
                <path d="M 94 344 Q 90 324 102 308" stroke="#0B1017" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
                <path d="M 68 326 Q 68 308 78 294" stroke="#0B1017" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
                <path d="M 46 302 Q 48 288 58 278" stroke="#0B1017" strokeWidth="1.8" strokeLinecap="round" opacity="0.6" />
                {/* Subtle upper tail muscle highlight */}
                <path
                  d="M 134 296 Q 92 302 64 282 Q 44 268 32 246"
                  stroke="#465970"
                  strokeWidth="2"
                  strokeLinecap="round"
                  opacity="0.55"
                />
              </motion.g>

              {/* 2. ANATOMICAL DORSAL SPINE PLATES (single organic row along Godzilla's back!) */}
              {[
                // 0: Nape spine behind head
                {
                  outer: 'M 148 118 L 122 108 L 136 96 L 132 84 L 158 98 Z',
                  inner: 'M 146 113 L 130 106 L 139 98 L 137 91 L 153 101 Z',
                  delay: 0.0,
                },
                // 1: Upper neck maple-leaf fin
                {
                  outer: 'M 142 156 L 106 144 L 124 128 L 112 114 L 152 126 Z',
                  inner: 'M 140 150 L 116 142 L 128 131 L 120 121 L 147 130 Z',
                  delay: 0.12,
                },
                // 2: Large iconic upper-back maple-leaf fin
                {
                  outer: 'M 134 206 L 84 188 L 108 168 L 94 148 L 144 164 Z',
                  inner: 'M 131 199 L 97 186 L 114 171 L 104 157 L 139 169 Z',
                  delay: 0.24,
                },
                // 3: Largest mid-back centerpiece dorsal fin
                {
                  outer: 'M 128 260 L 74 242 L 100 220 L 84 198 L 136 214 Z',
                  inner: 'M 125 253 L 88 240 L 106 223 L 95 208 L 131 219 Z',
                  delay: 0.36,
                },
                // 4: Lower-back dorsal fin tapering toward tail
                {
                  outer: 'M 126 306 L 84 294 L 104 276 L 94 260 L 132 270 Z',
                  inner: 'M 123 300 L 95 292 L 109 279 L 102 268 L 128 275 Z',
                  delay: 0.48,
                },
              ].map((plate, idx) => (
                <g key={idx}>
                  <path
                    d={plate.outer}
                    fill="url(#gzw-plate-outer)"
                    stroke="#090D12"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                  />
                  <motion.path
                    d={plate.inner}
                    fill="url(#gzw-plate-core)"
                    filter="url(#gzw-glow)"
                    animate={
                      prefersReducedMotion
                        ? { opacity: 0.85 }
                        : { opacity: [0.68, 1, 0.68] }
                    }
                    transition={{
                      duration: 2.2,
                      delay: plate.delay,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                  />
                </g>
              ))}

              {/* 3. FAR RIGHT ARM (Raised Waving Arm — muscular upper arm + elbow-pivoting forearm & paw) */}
              <g>
                {/* Muscular right shoulder & upper arm anchored firmly behind right chest */}
                <path
                  d="M 222 184
                     Q 256 176 286 178
                     Q 296 184 292 200
                     Q 264 214 224 216 Z"
                  fill="url(#gzw-skin-dark)"
                  stroke="#090D12"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                {/* Elbow scale highlight */}
                <path
                  d="M 244 188 Q 266 184 282 188"
                  stroke="#4B5F77"
                  strokeWidth="2"
                  strokeLinecap="round"
                  opacity="0.65"
                />

                {/* Articulated Forearm + Chunky 4-Clawed Hand pivoting cleanly at the elbow */}
                <motion.g
                  animate={
                    prefersReducedMotion
                      ? { rotate: 4 }
                      : { rotate: [-15, 19, -14, 18, -15] }
                  }
                  transition={{
                    duration: 1.4,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  style={{ transformOrigin: '286px 190px' }}
                >
                  {/* Thick muscular forearm extending up from elbow to wrist */}
                  <path
                    d="M 272 194
                       Q 282 164 294 134
                       L 318 140
                       Q 312 174 296 200
                       Q 282 206 272 194 Z"
                    fill="url(#gzw-skin-main)"
                    stroke="#090D12"
                    strokeWidth="3"
                    strokeLinejoin="round"
                  />
                  {/* Forearm muscle ridge */}
                  <path
                    d="M 284 184 Q 294 162 302 144"
                    stroke="#5A6E85"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    opacity="0.65"
                  />

                  {/* Sturdy reptilian palm & 4 curved waving ivory claws (world coordinates!) */}
                  <path
                    d="M 290 132
                       Q 286 112 304 106
                       Q 324 104 328 122
                       Q 330 140 312 144
                       Q 294 146 290 132 Z"
                    fill="#2A3646"
                    stroke="#090D12"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                  />
                  {/* Palm pad */}
                  <ellipse cx="309" cy="127" rx="10" ry="8.5" fill="#415166" opacity="0.65" />

                  {/* Four expressive spread ivory claws waving at the user */}
                  <path
                    d="M 292 117 Q 278 104 282 94 Q 292 98 298 111 Z"
                    fill="#F5F3EE"
                    stroke="#090D12"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M 299 108 Q 296 90 304 84 Q 311 92 308 106 Z"
                    fill="#F5F3EE"
                    stroke="#090D12"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M 311 107 Q 316 88 325 88 Q 327 98 319 110 Z"
                    fill="#F5F3EE"
                    stroke="#090D12"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M 322 115 Q 334 104 342 108 Q 338 118 326 123 Z"
                    fill="#F5F3EE"
                    stroke="#090D12"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />

                  {/* Crisp golden wave motion arcs flanking the paw */}
                  {!prefersReducedMotion && (
                    <>
                      <motion.path
                        d="M 272 112 Q 264 98 272 84"
                        stroke="#F6DF9C"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        animate={{ opacity: [0.18, 0.92, 0.18] }}
                        transition={{ duration: 0.7, repeat: Infinity, ease: 'easeInOut' }}
                      />
                      <motion.path
                        d="M 338 92 Q 348 104 344 120"
                        stroke="#F6DF9C"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        animate={{ opacity: [0.92, 0.18, 0.92] }}
                        transition={{ duration: 0.7, repeat: Infinity, ease: 'easeInOut' }}
                      />
                    </>
                  )}
                </motion.g>
              </g>

              {/* 4. CONTINUOUS MUSCULAR KAIJU TORSO, NECK & ARMORED CHEST */}
              <path
                d="M 118 378
                   Q 114 316 124 252
                   Q 132 194 146 146
                   Q 154 116 164 98
                   L 216 106
                   Q 226 138 238 176
                   Q 256 230 262 296
                   Q 266 340 260 378 Z"
                fill="url(#gzw-skin-main)"
                stroke="#090D12"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />

              {/* Sculpted armored belly plates running cleanly from throat down chest */}
              <path
                d="M 186 140
                   Q 214 142 224 166
                   Q 246 226 250 296
                   Q 252 340 246 376
                   L 172 376
                   Q 166 312 172 244
                   Q 176 184 186 140 Z"
                fill="url(#gzw-belly)"
                opacity="0.92"
              />
              {[168, 194, 222, 252, 282, 312, 342, 368].map((yPos) => (
                <path
                  key={yPos}
                  d={`M 174 ${yPos} Q 212 ${yPos + 7} 244 ${yPos - 2}`}
                  stroke="#0E141C"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  opacity="0.7"
                />
              ))}
              {/* Subtle muscular flank & neck scale folds */}
              <path d="M 142 186 Q 158 180 172 188" stroke="#4D6178" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
              <path d="M 134 232 Q 152 226 168 234" stroke="#4D6178" strokeWidth="2.2" strokeLinecap="round" opacity="0.5" />
              <path d="M 130 282 Q 148 276 164 286" stroke="#4D6178" strokeWidth="2.2" strokeLinecap="round" opacity="0.45" />

              {/* 5. NEAR LEFT ARM (muscular shoulder blended into flank, resting proudly at chest) */}
              <g>
                {/* Muscular upper arm & bent forearm */}
                <path
                  d="M 146 202
                     Q 126 228 134 260
                     Q 142 282 170 282
                     L 198 274
                     Q 206 264 198 252
                     L 172 254
                     Q 164 244 168 220"
                  fill="url(#gzw-skin-main)"
                  stroke="#090D12"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Soft shoulder blend highlight so upper arm integrates organically into torso */}
                <path
                  d="M 144 214 Q 138 236 144 256"
                  stroke="#4D6178"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  opacity="0.65"
                />
                {/* Sturdy clawed paw resting on chest */}
                <path
                  d="M 195 253 L 210 248 L 201 261 M 199 261 L 214 260 L 201 270 M 196 270 L 208 275 L 192 277"
                  fill="#F5F3EE"
                  stroke="#090D12"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </g>

              {/* 6. SCULPTED 3/4 GODZILLA HEAD (world coordinates directly on the neck — NEVER detaches!) */}
              <motion.g
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { rotate: [-2.8, 3.2, -2.8] }
                }
                transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                style={{ transformOrigin: '184px 124px' }}
              >
                {/* Cheek horn crest on back of skull */}
                <path
                  d="M 152 94 L 134 84 L 154 78 Z"
                  fill="#38BDF8"
                  stroke="#090D12"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />

                {/* Lower jaw & chin connected solidly into the throat */}
                <path
                  d="M 164 114
                     L 246 108
                     Q 252 124 236 134
                     Q 212 142 184 140
                     Q 164 138 158 122 Z"
                  fill="#1D2734"
                  stroke="#090D12"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />

                {/* Warm happy open mouth interior & tongue */}
                <path
                  d="M 184 106 L 245 104 Q 242 122 216 126 Q 190 126 184 106 Z"
                  fill="#5A1C25"
                />
                <path
                  d="M 196 122 Q 214 114 232 120 Q 214 128 196 122 Z"
                  fill="#A63A48"
                />

                {/* Lower ivory fangs */}
                <path
                  d="M 196 117 L 200 109 L 205 117 M 212 117 L 217 109 L 222 117 M 228 115 L 233 107 L 238 114"
                  fill="#F5F3EE"
                  stroke="#090D12"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                />

                {/* Iconic Boxy Godzilla Upper Skull, Heavy Brow Crest & Forward Snout */}
                <path
                  d="M 148 122
                     Q 142 94 152 72
                     Q 164 52 192 52
                     Q 212 52 224 66
                     Q 244 70 256 78
                     Q 264 88 258 100
                     Q 252 108 238 109
                     L 182 112
                     Q 164 122 148 122 Z"
                  fill="url(#gzw-skin-main)"
                  stroke="#090D12"
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />

                {/* Upper cranium brow highlight & snout ridge */}
                <path
                  d="M 164 66 Q 186 58 212 68 L 246 78"
                  stroke="#5B7089"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />

                {/* Crisp Upper Fangs along friendly grin */}
                <path
                  d="M 188 109 L 193 119 L 198 109 M 204 108 L 209 119 L 214 108 M 220 108 L 225 118 L 230 107 M 235 107 L 240 116 L 245 106"
                  fill="#F5F3EE"
                  stroke="#090D12"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                />

                {/* Sculpted Snout Nostrils */}
                <ellipse cx="243" cy="87" rx="3.8" ry="2.2" transform="rotate(-14 243 87)" fill="#090D12" />
                <ellipse cx="253" cy="88" rx="2.5" ry="1.8" transform="rotate(10 253 88)" fill="#090D12" />

                {/* Proud Friendly Reptilian Eyes under Heavy Brow (gentle periodic blink) */}
                <path d="M 176 74 Q 192 66 206 76" stroke="#090D12" strokeWidth="3.4" strokeLinecap="round" />
                <motion.g
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : { scaleY: [1, 1, 1, 0.12, 1, 1] }
                  }
                  transition={{
                    duration: 3.6,
                    times: [0, 0.46, 0.49, 0.52, 0.55, 1],
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  style={{ transformOrigin: '202px 83px' }}
                >
                  {/* Main near eye */}
                  <ellipse cx="192" cy="83" rx="9.5" ry="7.8" fill="#090D12" />
                  <ellipse cx="193" cy="83" rx="6.8" ry="5.5" fill="#F6DF9C" />
                  <ellipse cx="195" cy="83" rx="2.3" ry="4.4" fill="#090D12" />
                  <circle cx="190.5" cy="80.5" r="2" fill="#FFFFFF" />

                  {/* Far 3/4 eye peeking past the brow bridge */}
                  <ellipse cx="222" cy="81" rx="6.2" ry="6.2" fill="#090D12" />
                  <ellipse cx="222.5" cy="81" rx="4.2" ry="4.4" fill="#F6DF9C" />
                  <ellipse cx="223.8" cy="81" rx="1.6" ry="3.4" fill="#090D12" />
                  <circle cx="221" cy="79" r="1.4" fill="#FFFFFF" />
                </motion.g>

                {/* Celebratory Golden Crown resting neatly on top of Godzilla's head */}
                <g transform="translate(170, 26) rotate(-8 20 15)">
                  <path
                    d="M 4 26 L 0 7 L 13 15 L 20 0 L 27 15 L 40 7 L 36 26 Z"
                    fill="#D4A853"
                    stroke="#090D12"
                    strokeWidth="2.3"
                    strokeLinejoin="round"
                  />
                  <path d="M 6 22 L 34 22" stroke="#FFF4C2" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="20" cy="15" r="2.6" fill="#38BDF8" />
                </g>
              </motion.g>
            </motion.g>
          </svg>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
