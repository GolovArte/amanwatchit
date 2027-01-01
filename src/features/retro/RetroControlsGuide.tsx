import React, { useEffect, useId, useState } from 'react';
import { Gamepad2, Keyboard } from 'lucide-react';
import { PLATFORM_META_BY_NAME, type RetroPlatform } from './emulatorConfig';
import type { ConnectedGamepadInfo } from './useConnectedGamepads';

export interface RetroControlsGuideProps {
  platform?: RetroPlatform;
  gamepads: readonly ConnectedGamepadInfo[];
}

type LayoutMode = 'classic' | 'n64';
type ClassicZone = 'dpad' | 'actions' | 'shoulders' | 'system';
type N64Zone = 'stick' | 'ab' | 'cbuttons' | 'shoulders' | 'ztrigger' | 'start';
type ActiveZone = ClassicZone | N64Zone | null;

interface KeycapProps {
  label: string;
  sub?: string;
  active?: boolean;
  accentHex?: string;
  wide?: boolean;
}

const Keycap: React.FC<KeycapProps> = ({ label, sub, active, accentHex, wide }) => (
  <span
    className={`inline-flex flex-col items-center justify-center rounded-md border font-mono leading-none select-none transition-all duration-150 ${
      wide ? 'min-w-[44px] px-2 h-8' : 'min-w-[30px] px-1.5 h-8'
    } ${
      active
        ? 'bg-[#D4A853]/18 border-[#D4A853] text-[#F5F3EE] shadow-[0_2px_0_rgba(212,168,83,0.4)] -translate-y-[1px]'
        : 'bg-[#1A1A23] border-white/14 text-[#F5F3EE] shadow-[0_2px_0_#07070A]'
    }`}
    style={
      active && accentHex
        ? {
            borderColor: accentHex,
            backgroundColor: `${accentHex}24`,
            boxShadow: `0 2px 0 ${accentHex}55`,
          }
        : undefined
    }
  >
    <span className="text-[11px] font-semibold tracking-tight">{label}</span>
    {sub && (
      <span
        className="mt-0.5 text-[9px] font-sans font-medium leading-none"
        style={{ color: accentHex ?? (active ? '#E9CA86' : '#8D8980') }}
      >
        {sub}
      </span>
    )}
  </span>
);

const ClassicControllerDiagram: React.FC<{
  activeZone: ActiveZone;
  onSelectZone: (zone: ActiveZone) => void;
}> = ({ activeZone, onSelectZone }) => {
  const uid = useId();
  const bodyGradId = `${uid}-body-classic`;
  const wellGradId = `${uid}-well-classic`;
  const isDpad = activeZone === 'dpad';
  const isActions = activeZone === 'actions';
  const isShoulders = activeZone === 'shoulders';
  const isSystem = activeZone === 'system';

  return (
    <svg
      viewBox="0 0 560 226"
      role="img"
      aria-label="Схема классического геймпада и соответствующих клавиш клавиатуры"
      className="w-full h-auto block select-none"
    >
      <defs>
        <linearGradient id={bodyGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#262632" />
          <stop offset="100%" stopColor="#171720" />
        </linearGradient>
        <linearGradient id={wellGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#111118" />
          <stop offset="100%" stopColor="#1C1C26" />
        </linearGradient>
      </defs>

      {/* Subtle blueprint grid lines */}
      <g stroke="rgba(255,255,255,0.035)" strokeWidth="1">
        <line x1="0" y1="56" x2="560" y2="56" />
        <line x1="0" y1="118" x2="560" y2="118" />
        <line x1="0" y1="180" x2="560" y2="180" />
        <line x1="280" y1="10" x2="280" y2="216" strokeDasharray="3 4" />
      </g>

      {/* Shoulders L / R */}
      <g
        onMouseEnter={() => onSelectZone('shoulders')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isShoulders ? null : 'shoulders')}
        className="cursor-pointer"
      >
        {/* L Bumper */}
        <path
          d="M 148 53 C 154 41, 184 37, 212 41 L 214 53 Z"
          fill={isShoulders ? 'rgba(212,168,83,0.32)' : '#2B2B38'}
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.2)'}
          strokeWidth={isShoulders ? '1.8' : '1.2'}
        />
        {/* R Bumper */}
        <path
          d="M 412 53 C 406 41, 376 37, 348 41 L 346 53 Z"
          fill={isShoulders ? 'rgba(212,168,83,0.32)' : '#2B2B38'}
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.2)'}
          strokeWidth={isShoulders ? '1.8' : '1.2'}
        />

        {/* Callout L -> Q */}
        <polyline
          points="174,40 156,22 106,22"
          fill="none"
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="174" cy="40" r="2.5" fill={isShoulders ? '#D4A853' : '#9A968E'} />
        <rect
          x="16"
          y="10"
          width="90"
          height="24"
          rx="6"
          fill={isShoulders ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text x="34" y="26" fill="#D4A853" fontSize="11" fontWeight="700" fontFamily="monospace">
          Q
        </text>
        <text x="52" y="26" fill="#D4D0C8" fontSize="10.5" fontFamily="sans-serif">
          Шифт L
        </text>

        {/* Callout R -> E */}
        <polyline
          points="386,40 404,22 454,22"
          fill="none"
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="386" cy="40" r="2.5" fill={isShoulders ? '#D4A853' : '#9A968E'} />
        <rect
          x="454"
          y="10"
          width="90"
          height="24"
          rx="6"
          fill={isShoulders ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text x="470" y="26" fill="#D4A853" fontSize="11" fontWeight="700" fontFamily="monospace">
          E
        </text>
        <text x="488" y="26" fill="#D4D0C8" fontSize="10.5" fontFamily="sans-serif">
          Шифт R
        </text>
      </g>

      {/* Main Dogbone Controller Shell */}
      <path
        d="M 186 52
           L 374 52
           C 414 52, 444 82, 444 120
           C 444 158, 414 186, 376 186
           C 350 186, 330 172, 317 156
           L 243 156
           C 230 172, 210 186, 184 186
           C 146 186, 116 158, 116 120
           C 116 82, 146 52, 186 52 Z"
        fill={`url(#${bodyGradId})`}
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.5"
      />
      {/* Inner faceplate trim */}
      <path
        d="M 188 60
           L 372 60
           C 407 60, 434 86, 434 120
           C 434 153, 407 177, 374 177
           C 352 177, 335 166, 323 149
           L 237 149
           C 225 166, 208 177, 186 177
           C 153 177, 126 153, 126 120
           C 126 86, 153 60, 188 60 Z"
        fill="none"
        stroke="rgba(255,255,255,0.055)"
        strokeWidth="1"
      />

      {/* D-Pad Zone */}
      <g
        onMouseEnter={() => onSelectZone('dpad')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isDpad ? null : 'dpad')}
        className="cursor-pointer"
      >
        <circle
          cx="180"
          cy="118"
          r="38"
          fill={`url(#${wellGradId})`}
          stroke={isDpad ? '#D4A853' : 'rgba(255,255,255,0.08)'}
          strokeWidth={isDpad ? '1.6' : '1'}
        />
        {/* Cross shape */}
        <path
          d="M 171 92 H 189 V 109 H 206 V 127 H 189 V 144 H 171 V 127 H 154 V 109 H 171 Z"
          fill={isDpad ? 'rgba(212,168,83,0.26)' : '#282834'}
          stroke={isDpad ? '#D4A853' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {/* Subtle arrows on D-pad arms */}
        <polygon points="180,96 176,102 184,102" fill={isDpad ? '#F5F3EE' : '#8D8980'} />
        <polygon points="180,140 176,134 184,134" fill={isDpad ? '#F5F3EE' : '#8D8980'} />
        <polygon points="158,118 164,114 164,122" fill={isDpad ? '#F5F3EE' : '#8D8980'} />
        <polygon points="202,118 196,114 196,122" fill={isDpad ? '#F5F3EE' : '#8D8980'} />
        <circle cx="180" cy="118" r="4.5" fill="#14141C" />

        {/* Callout D-Pad -> Arrows */}
        <line
          x1="142"
          y1="118"
          x2="106"
          y2="118"
          stroke={isDpad ? '#D4A853' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="142" cy="118" r="2.5" fill={isDpad ? '#D4A853' : '#9A968E'} />
        <rect
          x="10"
          y="99"
          width="96"
          height="38"
          rx="7"
          fill={isDpad ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isDpad ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text
          x="58"
          y="116"
          textAnchor="middle"
          fill="#D4A853"
          fontSize="11"
          fontWeight="700"
          fontFamily="monospace"
        >
          ↑ ↓ ← →
        </text>
        <text
          x="58"
          y="130"
          textAnchor="middle"
          fill="#A7A39A"
          fontSize="10"
          fontFamily="sans-serif"
        >
          Крестовина
        </text>
      </g>

      {/* Center System Buttons: Select / Start */}
      <g
        onMouseEnter={() => onSelectZone('system')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isSystem ? null : 'system')}
        className="cursor-pointer"
      >
        {/* Select pill */}
        <g transform="translate(256 122) rotate(-22)">
          <rect
            x="-13"
            y="-4.5"
            width="26"
            height="9"
            rx="4.5"
            fill={isSystem ? '#D4A853' : '#323242'}
            stroke={isSystem ? '#F5F3EE' : 'rgba(255,255,255,0.22)'}
            strokeWidth="1"
          />
        </g>
        <text
          x="253"
          y="139"
          textAnchor="middle"
          fill="#8D8980"
          fontSize="8.5"
          fontFamily="monospace"
        >
          SEL
        </text>

        {/* Start pill */}
        <g transform="translate(304 122) rotate(-22)">
          <rect
            x="-13"
            y="-4.5"
            width="26"
            height="9"
            rx="4.5"
            fill={isSystem ? '#D4A853' : '#323242'}
            stroke={isSystem ? '#F5F3EE' : 'rgba(255,255,255,0.22)'}
            strokeWidth="1"
          />
        </g>
        <text
          x="304"
          y="139"
          textAnchor="middle"
          fill="#8D8980"
          fontSize="8.5"
          fontFamily="monospace"
        >
          START
        </text>

        {/* Callouts down to Shift & Enter */}
        <polyline
          points="256,144 256,184 226,198"
          fill="none"
          stroke={isSystem ? '#D4A853' : 'rgba(255,255,255,0.2)'}
          strokeWidth="1.2"
        />
        <polyline
          points="304,144 304,184 334,198"
          fill="none"
          stroke={isSystem ? '#D4A853' : 'rgba(255,255,255,0.2)'}
          strokeWidth="1.2"
        />

        <rect
          x="130"
          y="192"
          width="116"
          height="24"
          rx="6"
          fill={isSystem ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isSystem ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text x="143" y="208" fill="#D4A853" fontSize="10.5" fontWeight="700" fontFamily="monospace">
          Shift
        </text>
        <text x="184" y="208" fill="#D4D0C8" fontSize="10.5" fontFamily="sans-serif">
          Select
        </text>

        <rect
          x="314"
          y="192"
          width="116"
          height="24"
          rx="6"
          fill={isSystem ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isSystem ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text x="328" y="208" fill="#D4A853" fontSize="10.5" fontWeight="700" fontFamily="monospace">
          Enter
        </text>
        <text x="372" y="208" fill="#D4D0C8" fontSize="10.5" fontFamily="sans-serif">
          Start
        </text>
      </g>

      {/* Action Buttons Diamond: X(A) Y(S) A(Z) B(X) */}
      <g
        onMouseEnter={() => onSelectZone('actions')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isActions ? null : 'actions')}
        className="cursor-pointer"
      >
        <circle
          cx="380"
          cy="118"
          r="38"
          fill={`url(#${wellGradId})`}
          stroke={isActions ? '#D4A853' : 'rgba(255,255,255,0.08)'}
          strokeWidth={isActions ? '1.6' : '1'}
        />

        {/* Top: X (key A) */}
        <circle
          cx="380"
          cy="94"
          r="11.5"
          fill={isActions ? 'rgba(96,165,250,0.28)' : '#212533'}
          stroke="#60A5FA"
          strokeWidth={isActions ? '2' : '1.4'}
        />
        <text x="380" y="98" textAnchor="middle" fill="#F5F3EE" fontSize="10" fontWeight="700" fontFamily="monospace">
          X
        </text>

        {/* Left: Y (key S) */}
        <circle
          cx="356"
          cy="118"
          r="11.5"
          fill={isActions ? 'rgba(52,211,153,0.28)' : '#1D2926'}
          stroke="#34D399"
          strokeWidth={isActions ? '2' : '1.4'}
        />
        <text x="356" y="122" textAnchor="middle" fill="#F5F3EE" fontSize="10" fontWeight="700" fontFamily="monospace">
          Y
        </text>

        {/* Right: A (key Z) */}
        <circle
          cx="404"
          cy="118"
          r="11.5"
          fill={isActions ? 'rgba(248,113,113,0.3)' : '#2E1E22'}
          stroke="#F87171"
          strokeWidth={isActions ? '2' : '1.4'}
        />
        <text x="404" y="122" textAnchor="middle" fill="#F5F3EE" fontSize="10" fontWeight="700" fontFamily="monospace">
          A
        </text>

        {/* Bottom: B (key X) */}
        <circle
          cx="380"
          cy="142"
          r="11.5"
          fill={isActions ? 'rgba(212,168,83,0.32)' : '#2C261B'}
          stroke="#D4A853"
          strokeWidth={isActions ? '2' : '1.4'}
        />
        <text x="380" y="146" textAnchor="middle" fill="#F5F3EE" fontSize="10" fontWeight="700" fontFamily="monospace">
          B
        </text>

        {/* Callout Actions -> Z X A S */}
        <line
          x1="418"
          y1="118"
          x2="454"
          y2="118"
          stroke={isActions ? '#D4A853' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="418" cy="118" r="2.5" fill={isActions ? '#D4A853' : '#9A968E'} />
        <rect
          x="454"
          y="99"
          width="96"
          height="38"
          rx="7"
          fill={isActions ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isActions ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text
          x="502"
          y="116"
          textAnchor="middle"
          fill="#D4A853"
          fontSize="11"
          fontWeight="700"
          fontFamily="monospace"
        >
          Z · X · A · S
        </text>
        <text
          x="502"
          y="130"
          textAnchor="middle"
          fill="#A7A39A"
          fontSize="10"
          fontFamily="sans-serif"
        >
          A / B / X / Y
        </text>
      </g>
    </svg>
  );
};

const N64ControllerDiagram: React.FC<{
  activeZone: ActiveZone;
  onSelectZone: (zone: ActiveZone) => void;
}> = ({ activeZone, onSelectZone }) => {
  const uid = useId();
  const bodyGradId = `${uid}-body-n64`;
  const isStick = activeZone === 'stick';
  const isAB = activeZone === 'ab';
  const isC = activeZone === 'cbuttons';
  const isShoulders = activeZone === 'shoulders';
  const isZ = activeZone === 'ztrigger';
  const isStart = activeZone === 'start';

  return (
    <svg
      viewBox="0 0 560 226"
      role="img"
      aria-label="Схема контроллера Nintendo 64 и соответствующих клавиш клавиатуры"
      className="w-full h-auto block select-none"
    >
      <defs>
        <linearGradient id={bodyGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#262834" />
          <stop offset="100%" stopColor="#161720" />
        </linearGradient>
      </defs>

      {/* Subtle blueprint grid lines */}
      <g stroke="rgba(255,255,255,0.035)" strokeWidth="1">
        <line x1="0" y1="56" x2="560" y2="56" />
        <line x1="0" y1="118" x2="560" y2="118" />
        <line x1="0" y1="180" x2="560" y2="180" />
        <line x1="280" y1="10" x2="280" y2="216" strokeDasharray="3 4" />
      </g>

      {/* Shoulders L / R */}
      <g
        onMouseEnter={() => onSelectZone('shoulders')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isShoulders ? null : 'shoulders')}
        className="cursor-pointer"
      >
        <path
          d="M 164 56 C 170 43, 198 40, 224 44 L 226 56 Z"
          fill={isShoulders ? 'rgba(212,168,83,0.32)' : '#2B2B38'}
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.2)'}
          strokeWidth={isShoulders ? '1.8' : '1.2'}
        />
        <path
          d="M 396 56 C 390 43, 362 40, 336 44 L 334 56 Z"
          fill={isShoulders ? 'rgba(212,168,83,0.32)' : '#2B2B38'}
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.2)'}
          strokeWidth={isShoulders ? '1.8' : '1.2'}
        />

        {/* L -> Q */}
        <polyline
          points="190,43 172,22 106,22"
          fill="none"
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="190" cy="43" r="2.5" fill={isShoulders ? '#D4A853' : '#9A968E'} />
        <rect
          x="16"
          y="10"
          width="90"
          height="24"
          rx="6"
          fill={isShoulders ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text x="34" y="26" fill="#D4A853" fontSize="11" fontWeight="700" fontFamily="monospace">
          Q
        </text>
        <text x="52" y="26" fill="#D4D0C8" fontSize="10.5" fontFamily="sans-serif">
          Шифт L
        </text>

        {/* R -> E */}
        <polyline
          points="370,43 388,22 454,22"
          fill="none"
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="370" cy="43" r="2.5" fill={isShoulders ? '#D4A853' : '#9A968E'} />
        <rect
          x="454"
          y="10"
          width="90"
          height="24"
          rx="6"
          fill={isShoulders ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isShoulders ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text x="470" y="26" fill="#D4A853" fontSize="11" fontWeight="700" fontFamily="monospace">
          E
        </text>
        <text x="488" y="26" fill="#D4D0C8" fontSize="10.5" fontFamily="sans-serif">
          Шифт R
        </text>
      </g>

      {/* N64 3-Prong Trident Body */}
      <path
        d="M 192 54
           L 368 54
           C 402 54, 422 76, 420 112
           L 411 168
           C 409 182, 396 188, 384 185
           C 372 182, 366 170, 364 156
           L 357 128
           C 344 128, 326 130, 314 134
           L 304 180
           C 300 194, 292 200, 280 200
           C 268 200, 260 194, 256 180
           L 246 134
           C 234 130, 216 128, 203 128
           L 196 156
           C 194 170, 188 182, 176 185
           C 164 188, 151 182, 149 168
           L 140 112
           C 138 76, 158 54, 192 54 Z"
        fill={`url(#${bodyGradId})`}
        stroke="rgba(255,255,255,0.15)"
        strokeWidth="1.5"
      />

      {/* Left prong decorative D-pad (secondary on N64) */}
      <path
        d="M 183 78 H 195 V 90 H 207 V 102 H 195 V 114 H 183 V 102 H 171 V 90 H 183 Z"
        fill="#1E1E28"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1"
      />

      {/* Start Button (Red circle at top center) */}
      <g
        onMouseEnter={() => onSelectZone('start')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isStart ? null : 'start')}
        className="cursor-pointer"
      >
        <circle
          cx="280"
          cy="88"
          r="10.5"
          fill={isStart ? 'rgba(248,113,113,0.45)' : '#441E22'}
          stroke="#F87171"
          strokeWidth={isStart ? '2' : '1.4'}
        />
        <text x="280" y="91.5" textAnchor="middle" fill="#F5F3EE" fontSize="7.5" fontWeight="700" fontFamily="monospace">
          ST
        </text>

        <line
          x1="280"
          y1="77"
          x2="280"
          y2="34"
          stroke={isStart ? '#F87171' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <rect
          x="224"
          y="10"
          width="112"
          height="24"
          rx="6"
          fill={isStart ? 'rgba(248,113,113,0.16)' : '#16161F'}
          stroke={isStart ? '#F87171' : 'rgba(255,255,255,0.12)'}
        />
        <text x="240" y="26" fill="#F87171" fontSize="10.5" fontWeight="700" fontFamily="monospace">
          Enter
        </text>
        <text x="284" y="26" fill="#D4D0C8" fontSize="10.5" fontFamily="sans-serif">
          Start
        </text>
      </g>

      {/* Center Prong: Analog Stick */}
      <g
        onMouseEnter={() => onSelectZone('stick')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isStick ? null : 'stick')}
        className="cursor-pointer"
      >
        {/* Octagonal gate */}
        <polygon
          points="280,113 294,119 300,133 294,147 280,153 266,147 260,133 266,119"
          fill="#121219"
          stroke={isStick ? '#22C55E' : 'rgba(255,255,255,0.16)'}
          strokeWidth={isStick ? '1.8' : '1.1'}
        />
        <circle
          cx="280"
          cy="133"
          r="11"
          fill={isStick ? 'rgba(34,197,94,0.3)' : '#323444'}
          stroke={isStick ? '#22C55E' : 'rgba(255,255,255,0.28)'}
          strokeWidth="1.4"
        />
        <circle cx="280" cy="133" r="5" fill="#1C1D26" />

        {/* Callout left to Analog Stick */}
        <polyline
          points="260,133 218,133 196,118 112,118"
          fill="none"
          stroke={isStick ? '#22C55E' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="260" cy="133" r="2.5" fill={isStick ? '#22C55E' : '#9A968E'} />
        <rect
          x="10"
          y="99"
          width="102"
          height="38"
          rx="7"
          fill={isStick ? 'rgba(34,197,94,0.16)' : '#16161F'}
          stroke={isStick ? '#22C55E' : 'rgba(255,255,255,0.12)'}
        />
        <text
          x="61"
          y="116"
          textAnchor="middle"
          fill="#22C55E"
          fontSize="11"
          fontWeight="700"
          fontFamily="monospace"
        >
          ↑ ↓ ← →
        </text>
        <text
          x="61"
          y="130"
          textAnchor="middle"
          fill="#A7A39A"
          fontSize="10"
          fontFamily="sans-serif"
        >
          Аналог. стик
        </text>
      </g>

      {/* Z-Trigger (rear underside of center prong) */}
      <g
        onMouseEnter={() => onSelectZone('ztrigger')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isZ ? null : 'ztrigger')}
        className="cursor-pointer"
      >
        <rect
          x="269"
          y="167"
          width="22"
          height="18"
          rx="5"
          fill={isZ ? 'rgba(212,168,83,0.34)' : '#232330'}
          stroke={isZ ? '#D4A853' : 'rgba(255,255,255,0.24)'}
          strokeDasharray="3 2"
          strokeWidth="1.2"
        />
        <text x="280" y="179" textAnchor="middle" fill="#F5F3EE" fontSize="9.5" fontWeight="700" fontFamily="monospace">
          Z
        </text>

        <polyline
          points="269,176 238,204 128,204"
          fill="none"
          stroke={isZ ? '#D4A853' : 'rgba(255,255,255,0.2)'}
          strokeWidth="1.2"
        />
        <rect
          x="10"
          y="192"
          width="118"
          height="24"
          rx="6"
          fill={isZ ? 'rgba(212,168,83,0.16)' : '#16161F'}
          stroke={isZ ? '#D4A853' : 'rgba(255,255,255,0.12)'}
        />
        <text x="24" y="208" fill="#D4A853" fontSize="11" fontWeight="700" fontFamily="monospace">
          A
        </text>
        <text x="42" y="208" fill="#D4D0C8" fontSize="10.5" fontFamily="sans-serif">
          Z-триггер
        </text>
      </g>

      {/* C-Buttons Cluster (4 Yellow directional buttons) */}
      <g
        onMouseEnter={() => onSelectZone('cbuttons')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isC ? null : 'cbuttons')}
        className="cursor-pointer"
      >
        <circle
          cx="385"
          cy="72"
          r="7.5"
          fill={isC ? 'rgba(250,204,21,0.38)' : '#352F1A'}
          stroke="#FACC15"
          strokeWidth={isC ? '1.8' : '1.2'}
        />
        <circle
          cx="385"
          cy="100"
          r="7.5"
          fill={isC ? 'rgba(250,204,21,0.38)' : '#352F1A'}
          stroke="#FACC15"
          strokeWidth={isC ? '1.8' : '1.2'}
        />
        <circle
          cx="370"
          cy="86"
          r="7.5"
          fill={isC ? 'rgba(250,204,21,0.38)' : '#352F1A'}
          stroke="#FACC15"
          strokeWidth={isC ? '1.8' : '1.2'}
        />
        <circle
          cx="400"
          cy="86"
          r="7.5"
          fill={isC ? 'rgba(250,204,21,0.38)' : '#352F1A'}
          stroke="#FACC15"
          strokeWidth={isC ? '1.8' : '1.2'}
        />
        <text x="385" y="74.5" textAnchor="middle" fill="#FEF08A" fontSize="7" fontWeight="700">▲</text>
        <text x="385" y="102.5" textAnchor="middle" fill="#FEF08A" fontSize="7" fontWeight="700">▼</text>
        <text x="370" y="88.5" textAnchor="middle" fill="#FEF08A" fontSize="7" fontWeight="700">◀</text>
        <text x="400" y="88.5" textAnchor="middle" fill="#FEF08A" fontSize="7" fontWeight="700">▶</text>

        <line
          x1="408"
          y1="86"
          x2="446"
          y2="86"
          stroke={isC ? '#FACC15' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="408" cy="86" r="2.5" fill={isC ? '#FACC15' : '#9A968E'} />
        <rect
          x="446"
          y="67"
          width="104"
          height="38"
          rx="7"
          fill={isC ? 'rgba(250,204,21,0.16)' : '#16161F'}
          stroke={isC ? '#FACC15' : 'rgba(255,255,255,0.12)'}
        />
        <text
          x="498"
          y="84"
          textAnchor="middle"
          fill="#FACC15"
          fontSize="11"
          fontWeight="700"
          fontFamily="monospace"
        >
          I · K · J · L
        </text>
        <text
          x="498"
          y="98"
          textAnchor="middle"
          fill="#A7A39A"
          fontSize="10"
          fontFamily="sans-serif"
        >
          Кнопки C
        </text>
      </g>

      {/* A & B Buttons */}
      <g
        onMouseEnter={() => onSelectZone('ab')}
        onMouseLeave={() => onSelectZone(null)}
        onClick={() => onSelectZone(isAB ? null : 'ab')}
        className="cursor-pointer"
      >
        {/* B (Green -> X) */}
        <circle
          cx="345"
          cy="104"
          r="10"
          fill={isAB ? 'rgba(52,211,153,0.34)' : '#1A2D27'}
          stroke="#34D399"
          strokeWidth={isAB ? '2' : '1.4'}
        />
        <text x="345" y="107.5" textAnchor="middle" fill="#F5F3EE" fontSize="9.5" fontWeight="700" fontFamily="monospace">
          B
        </text>

        {/* A (Blue -> Z) */}
        <circle
          cx="363"
          cy="122"
          r="10"
          fill={isAB ? 'rgba(96,165,250,0.34)' : '#1B253A'}
          stroke="#60A5FA"
          strokeWidth={isAB ? '2' : '1.4'}
        />
        <text x="363" y="125.5" textAnchor="middle" fill="#F5F3EE" fontSize="9.5" fontWeight="700" fontFamily="monospace">
          A
        </text>

        <polyline
          points="373,126 420,148 446,148"
          fill="none"
          stroke={isAB ? '#60A5FA' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />
        <circle cx="373" cy="126" r="2.5" fill={isAB ? '#60A5FA' : '#9A968E'} />
        <rect
          x="446"
          y="129"
          width="104"
          height="38"
          rx="7"
          fill={isAB ? 'rgba(96,165,250,0.16)' : '#16161F'}
          stroke={isAB ? '#60A5FA' : 'rgba(255,255,255,0.12)'}
        />
        <text
          x="498"
          y="146"
          textAnchor="middle"
          fill="#60A5FA"
          fontSize="11"
          fontWeight="700"
          fontFamily="monospace"
        >
          Z (A) · X (B)
        </text>
        <text
          x="498"
          y="160"
          textAnchor="middle"
          fill="#A7A39A"
          fontSize="10"
          fontFamily="sans-serif"
        >
          Действия A / B
        </text>
      </g>
    </svg>
  );
};

export const RetroControlsGuide: React.FC<RetroControlsGuideProps> = ({
  platform,
  gamepads,
}) => {
  const platformMeta = platform ? PLATFORM_META_BY_NAME[platform] : null;
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() =>
    platform === 'Nintendo 64' ? 'n64' : 'classic'
  );
  const [activeZone, setActiveZone] = useState<ActiveZone>(null);

  useEffect(() => {
    if (platform === 'Nintendo 64') {
      setLayoutMode('n64');
      setActiveZone(null);
    } else if (platform) {
      setLayoutMode('classic');
      setActiveZone(null);
    }
  }, [platform]);

  const isN64 = layoutMode === 'n64';
  const hasGamepads = gamepads.length > 0;

  return (
    <section
      aria-label="Подсказка по управлению"
      className="rounded-xl border border-white/[0.08] bg-[#141419]/85 p-4 sm:p-5"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Interactive Visual Controls Schematic (selected element) */}
        <div className="lg:col-span-7 space-y-3.5">
          {/* Header & Layout Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 text-sm font-semibold text-[#F5F3EE]">
              <Keyboard className="w-4 h-4 text-[#D4A853] shrink-0" aria-hidden="true" />
              <h2 className="whitespace-nowrap">
                {isN64 ? 'Схема управления Nintendo 64' : 'Схема управления'}
              </h2>
              {platformMeta && (
                <span className="hidden sm:inline text-xs font-normal text-[#9A968E] truncate">
                  · {platformMeta.shortLabel}
                </span>
              )}
            </div>

            {!platform && (
              <div
                role="tablist"
                aria-label="Выбор схемы контроллера"
                className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#0D0D12] border border-white/[0.08]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isN64}
                  onClick={() => {
                    setLayoutMode('classic');
                    setActiveZone(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    !isN64
                      ? 'bg-[#D4A853] text-[#0B0B0E]'
                      : 'text-[#9A968E] hover:text-[#F5F3EE]'
                  }`}
                >
                  Классика
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isN64}
                  onClick={() => {
                    setLayoutMode('n64');
                    setActiveZone(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isN64
                      ? 'bg-[#D4A853] text-[#0B0B0E]'
                      : 'text-[#9A968E] hover:text-[#F5F3EE]'
                  }`}
                >
                  Nintendo 64
                </button>
              </div>
            )}
          </div>

          {/* Recessed Blueprint Controller Stage */}
          <div className="rounded-xl border border-white/[0.07] bg-[#0D0D12] px-2 py-2.5 sm:px-3 sm:py-3">
            {isN64 ? (
              <N64ControllerDiagram activeZone={activeZone} onSelectZone={setActiveZone} />
            ) : (
              <ClassicControllerDiagram activeZone={activeZone} onSelectZone={setActiveZone} />
            )}
          </div>

          {/* Tactile Keycap Cluster Mapping (hover/focus syncs with controller above) */}
          {isN64 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 pt-0.5 text-xs">
              <div
                onMouseEnter={() => setActiveZone('stick')}
                onMouseLeave={() => setActiveZone(null)}
                className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] cursor-default"
              >
                <span className={activeZone === 'stick' ? 'text-[#F5F3EE]' : 'text-[#9A968E]'}>
                  Аналоговый стик
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Keycap label="↑" active={activeZone === 'stick'} accentHex="#22C55E" />
                  <Keycap label="↓" active={activeZone === 'stick'} accentHex="#22C55E" />
                  <Keycap label="←" active={activeZone === 'stick'} accentHex="#22C55E" />
                  <Keycap label="→" active={activeZone === 'stick'} accentHex="#22C55E" />
                </div>
              </div>

              <div
                onMouseEnter={() => setActiveZone('cbuttons')}
                onMouseLeave={() => setActiveZone(null)}
                className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] cursor-default"
              >
                <span className={activeZone === 'cbuttons' ? 'text-[#F5F3EE]' : 'text-[#9A968E]'}>
                  Кнопки C (камера)
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Keycap label="I" sub="C↑" active={activeZone === 'cbuttons'} accentHex="#FACC15" />
                  <Keycap label="K" sub="C↓" active={activeZone === 'cbuttons'} accentHex="#FACC15" />
                  <Keycap label="J" sub="C←" active={activeZone === 'cbuttons'} accentHex="#FACC15" />
                  <Keycap label="L" sub="C→" active={activeZone === 'cbuttons'} accentHex="#FACC15" />
                </div>
              </div>

              <div
                onMouseEnter={() => setActiveZone('ab')}
                onMouseLeave={() => setActiveZone(null)}
                className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] cursor-default"
              >
                <span className={activeZone === 'ab' ? 'text-[#F5F3EE]' : 'text-[#9A968E]'}>
                  Действия A / B
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Keycap label="Z" sub="A" active={activeZone === 'ab'} accentHex="#60A5FA" />
                  <Keycap label="X" sub="B" active={activeZone === 'ab'} accentHex="#34D399" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] cursor-default">
                <span
                  className={
                    activeZone === 'ztrigger' || activeZone === 'start'
                      ? 'text-[#F5F3EE]'
                      : 'text-[#9A968E]'
                  }
                >
                  Z-триггер / Start
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    onMouseEnter={() => setActiveZone('ztrigger')}
                    onMouseLeave={() => setActiveZone(null)}
                  >
                    <Keycap label="A" sub="Z" active={activeZone === 'ztrigger'} accentHex="#D4A853" />
                  </span>
                  <span
                    onMouseEnter={() => setActiveZone('start')}
                    onMouseLeave={() => setActiveZone(null)}
                  >
                    <Keycap
                      label="Enter"
                      sub="Start"
                      wide
                      active={activeZone === 'start'}
                      accentHex="#F87171"
                    />
                  </span>
                </div>
              </div>

              <div
                onMouseEnter={() => setActiveZone('shoulders')}
                onMouseLeave={() => setActiveZone(null)}
                className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] sm:col-span-2 cursor-default"
              >
                <span className={activeZone === 'shoulders' ? 'text-[#F5F3EE]' : 'text-[#9A968E]'}>
                  Шифты L / R · Быстрые сохранения в нижней панели EmulatorJS
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Keycap label="Q" sub="L" active={activeZone === 'shoulders'} />
                  <Keycap label="E" sub="R" active={activeZone === 'shoulders'} />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 pt-0.5 text-xs">
              <div
                onMouseEnter={() => setActiveZone('dpad')}
                onMouseLeave={() => setActiveZone(null)}
                className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] cursor-default"
              >
                <span className={activeZone === 'dpad' ? 'text-[#F5F3EE]' : 'text-[#9A968E]'}>
                  Крестовина
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Keycap label="↑" active={activeZone === 'dpad'} />
                  <Keycap label="↓" active={activeZone === 'dpad'} />
                  <Keycap label="←" active={activeZone === 'dpad'} />
                  <Keycap label="→" active={activeZone === 'dpad'} />
                </div>
              </div>

              <div
                onMouseEnter={() => setActiveZone('actions')}
                onMouseLeave={() => setActiveZone(null)}
                className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] cursor-default"
              >
                <span className={activeZone === 'actions' ? 'text-[#F5F3EE]' : 'text-[#9A968E]'}>
                  Действия
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Keycap label="Z" sub="A" active={activeZone === 'actions'} accentHex="#F87171" />
                  <Keycap label="X" sub="B" active={activeZone === 'actions'} accentHex="#D4A853" />
                  <Keycap label="A" sub="X" active={activeZone === 'actions'} accentHex="#60A5FA" />
                  <Keycap label="S" sub="Y" active={activeZone === 'actions'} accentHex="#34D399" />
                </div>
              </div>

              <div
                onMouseEnter={() => setActiveZone('shoulders')}
                onMouseLeave={() => setActiveZone(null)}
                className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] cursor-default"
              >
                <span className={activeZone === 'shoulders' ? 'text-[#F5F3EE]' : 'text-[#9A968E]'}>
                  Шифты L / R
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Keycap label="Q" sub="L" active={activeZone === 'shoulders'} />
                  <Keycap label="E" sub="R" active={activeZone === 'shoulders'} />
                </div>
              </div>

              <div
                onMouseEnter={() => setActiveZone('system')}
                onMouseLeave={() => setActiveZone(null)}
                className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] cursor-default"
              >
                <span className={activeZone === 'system' ? 'text-[#F5F3EE]' : 'text-[#9A968E]'}>
                  Start / Select
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Keycap label="Enter" sub="Start" wide active={activeZone === 'system'} />
                  <Keycap label="Shift" sub="Sel" wide active={activeZone === 'system'} />
                </div>
              </div>
            </div>
          )}

          <p className="text-xs text-[#9A968E] leading-relaxed">
            {isN64
              ? 'Наведите на элемент схемы для подсветки клавиш. На геймпаде левый стик маппится на аналоговый стик N64, правый — на кнопки C; на телефонах включается сенсорный геймпад.'
              : 'Наведите на кнопку схемы для подсветки клавиш. Кликните по экрану игры для захвата ввода; быстрые сохранения и переназначение клавиш доступны в нижней панели EmulatorJS.'}
          </p>
        </div>

        {/* Gamepad API live status */}
        <div className="lg:col-span-5 lg:border-l lg:border-white/[0.08] lg:pl-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F3EE]">
              <Gamepad2 className="w-4 h-4 text-[#D4A853] shrink-0" aria-hidden="true" />
              <h2>Геймпады (Gamepad API)</h2>
            </div>
            <span
              className={`text-xs font-mono tabular-nums ${
                hasGamepads ? 'text-[#34D399]' : 'text-[#9A968E]'
              }`}
            >
              {hasGamepads ? `Подключено: ${gamepads.length}` : 'Не обнаружен'}
            </span>
          </div>

          {hasGamepads ? (
            <ul className="space-y-1.5 text-xs text-[#E8E6E0]">
              {gamepads.map((pad) => (
                <li
                  key={pad.index}
                  className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-white/[0.03] border border-[#34D399]/25"
                >
                  <span className="truncate">{pad.id}</span>
                  <span className="font-mono text-[11px] text-[#34D399] shrink-0">
                    Порт {pad.index + 1}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#9A968E] leading-relaxed">
              {isN64
                ? 'Для N64 особенно удобен современный геймпад (Xbox, DualShock/DualSense, Switch Pro): левый стик маппится напрямую на аналоговый стик N64 через Gamepad API.'
                : 'Подключите контроллер Xbox, DualShock/DualSense, Switch Pro или USB-геймпад и нажмите любую кнопку — браузер подхватит его автоматически через стандартный Gamepad API.'}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
