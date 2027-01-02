import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Gamepad2, Keyboard } from 'lucide-react';
import { PLATFORM_META_BY_NAME, type RetroPlatform } from './emulatorConfig';
import type { ConnectedGamepadInfo } from './useConnectedGamepads';
import type { ControllerElementId } from './gamepadDiagramMapping';
import { DualSenseSvg } from './controllers/DualSenseSvg';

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

const CLASSIC_ASSIGNED_ELEMENTS: ReadonlySet<ControllerElementId> = new Set<ControllerElementId>([
  'bumper_l',
  'bumper_r',
  'trigger_l',
  'trigger_r',
  'dpad',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'face_top',
  'face_right',
  'face_bottom',
  'face_left',
  'center_left',
  'center_right',
]);

const EMPTY_ELEMENT_SET: ReadonlySet<ControllerElementId> = new Set<ControllerElementId>();

const CLASSIC_ZONE_ELEMENTS: Record<ClassicZone, readonly ControllerElementId[]> = {
  shoulders: ['bumper_l', 'bumper_r', 'trigger_l', 'trigger_r'],
  dpad: ['dpad', 'dpad_up', 'dpad_down', 'dpad_left', 'dpad_right'],
  actions: ['face_top', 'face_right', 'face_bottom', 'face_left'],
  system: ['center_left', 'center_right'],
};

function mapElementToClassicZone(id: ControllerElementId | null): ClassicZone | null {
  if (!id) return null;
  if (id === 'bumper_l' || id === 'bumper_r' || id === 'trigger_l' || id === 'trigger_r') {
    return 'shoulders';
  }
  if (
    id === 'dpad' ||
    id === 'dpad_up' ||
    id === 'dpad_down' ||
    id === 'dpad_left' ||
    id === 'dpad_right'
  ) {
    return 'dpad';
  }
  if (id === 'face_top' || id === 'face_right' || id === 'face_bottom' || id === 'face_left') {
    return 'actions';
  }
  if (id === 'center_left' || id === 'center_right') {
    return 'system';
  }
  return null;
}

interface ClassicCalloutSpec {
  id: string;
  side: 'left' | 'right';
  zone: ClassicZone;
  targetElementId: ControllerElementId;
  keysLabel: string;
  descLabel: string;
  accentHex: string;
}

const CLASSIC_LEFT_CALLOUTS: readonly ClassicCalloutSpec[] = [
  {
    id: 'classic-l',
    side: 'left',
    zone: 'shoulders',
    targetElementId: 'bumper_l',
    keysLabel: 'Q',
    descLabel: 'Шифт L',
    accentHex: '#D4A853',
  },
  {
    id: 'classic-sel',
    side: 'left',
    zone: 'system',
    targetElementId: 'center_left',
    keysLabel: 'Shift',
    descLabel: 'Select',
    accentHex: '#D4A853',
  },
  {
    id: 'classic-dpad',
    side: 'left',
    zone: 'dpad',
    targetElementId: 'dpad',
    keysLabel: '↑ ↓ ← →',
    descLabel: 'Крестовина',
    accentHex: '#D4A853',
  },
];

const CLASSIC_RIGHT_CALLOUTS: readonly ClassicCalloutSpec[] = [
  {
    id: 'classic-r',
    side: 'right',
    zone: 'shoulders',
    targetElementId: 'bumper_r',
    keysLabel: 'E',
    descLabel: 'Шифт R',
    accentHex: '#D4A853',
  },
  {
    id: 'classic-start',
    side: 'right',
    zone: 'system',
    targetElementId: 'center_right',
    keysLabel: 'Enter',
    descLabel: 'Start',
    accentHex: '#D4A853',
  },
  {
    id: 'classic-actions',
    side: 'right',
    zone: 'actions',
    targetElementId: 'face_right',
    keysLabel: 'Z · X · A · S',
    descLabel: 'A / B / X / Y',
    accentHex: '#60A5FA',
  },
];

interface ClassicLeaderLine {
  key: string;
  zone: ClassicZone;
  points: string;
  endX: number;
  endY: number;
  accentHex: string;
}

const ClassicControllerDiagram: React.FC<{
  activeZone: ActiveZone;
  onSelectZone: (zone: ActiveZone) => void;
}> = ({ activeZone, onSelectZone }) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [leaderLines, setLeaderLines] = useState<ClassicLeaderLine[]>([]);

  const activeElementIds = useMemo<ReadonlySet<ControllerElementId>>(() => {
    if (!activeZone || !(activeZone in CLASSIC_ZONE_ELEMENTS)) {
      return EMPTY_ELEMENT_SET;
    }
    return new Set<ControllerElementId>(CLASSIC_ZONE_ELEMENTS[activeZone as ClassicZone]);
  }, [activeZone]);

  const handleElementHover = useCallback(
    (id: ControllerElementId | null) => {
      onSelectZone(mapElementToClassicZone(id));
    },
    [onSelectZone]
  );

  const handleElementSelect = useCallback(
    (id: ControllerElementId) => {
      const zone = mapElementToClassicZone(id);
      if (!zone) return;
      onSelectZone(activeZone === zone ? null : zone);
    },
    [activeZone, onSelectZone]
  );

  const recomputeLines = useCallback(() => {
    const root = stageRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();
    if (rootRect.width === 0 || rootRect.height === 0) {
      setLeaderLines([]);
      return;
    }

    const allSpecs = [...CLASSIC_LEFT_CALLOUTS, ...CLASSIC_RIGHT_CALLOUTS];
    const next: ClassicLeaderLine[] = [];

    for (const spec of allSpecs) {
      const cardEl = root.querySelector<HTMLElement>(`[data-classic-callout="${spec.id}"]`);
      const targetEl = root.querySelector<Element>(
        `[data-controller-element="${spec.targetElementId}"]`
      );
      if (!cardEl || !targetEl) continue;

      const cardRect = cardEl.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      if (targetRect.width === 0 && targetRect.height === 0) continue;

      const endX = targetRect.left - rootRect.left + targetRect.width / 2;
      const endY = targetRect.top - rootRect.top + targetRect.height / 2;
      const startY = cardRect.top - rootRect.top + cardRect.height / 2;

      if (spec.side === 'left') {
        const startX = cardRect.right - rootRect.left;
        const elbowX = startX + Math.min(20, Math.max(10, (endX - startX) * 0.25));
        next.push({
          key: spec.id,
          zone: spec.zone,
          points: `${startX.toFixed(1)},${startY.toFixed(1)} ${elbowX.toFixed(1)},${startY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`,
          endX,
          endY,
          accentHex: spec.accentHex,
        });
      } else {
        const startX = cardRect.left - rootRect.left;
        const elbowX = startX - Math.min(20, Math.max(10, (startX - endX) * 0.25));
        next.push({
          key: spec.id,
          zone: spec.zone,
          points: `${startX.toFixed(1)},${startY.toFixed(1)} ${elbowX.toFixed(1)},${startY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`,
          endX,
          endY,
          accentHex: spec.accentHex,
        });
      }
    }

    setLeaderLines(next);
  }, []);

  useLayoutEffect(() => {
    recomputeLines();
    const root = stageRef.current;
    if (!root) return undefined;

    let rafId = 0;
    const schedule = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(recomputeLines);
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(schedule);
      ro.observe(root);
    }
    window.addEventListener('resize', schedule);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [recomputeLines]);

  const renderCalloutButton = (spec: ClassicCalloutSpec) => {
    const isSelected = activeZone === spec.zone;
    return (
      <button
        key={spec.id}
        type="button"
        data-classic-callout={spec.id}
        onMouseEnter={() => onSelectZone(spec.zone)}
        onMouseLeave={() => onSelectZone(null)}
        onFocus={() => onSelectZone(spec.zone)}
        onBlur={() => onSelectZone(null)}
        onClick={() => onSelectZone(isSelected ? null : spec.zone)}
        className={`w-full rounded-lg border px-2 py-1.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${
          spec.side === 'left' ? 'text-right' : 'text-left'
        } ${
          isSelected
            ? 'border-[#D4A853] bg-[#D4A853]/16'
            : 'border-white/12 bg-[#16161F] hover:border-white/25'
        }`}
      >
        <div
          className="font-mono text-[11px] font-bold leading-tight whitespace-nowrap"
          style={{ color: spec.accentHex }}
        >
          {spec.keysLabel}
        </div>
        <div className="text-[10px] text-[#B8B4AC] leading-tight mt-0.5 whitespace-nowrap">
          {spec.descLabel}
        </div>
      </button>
    );
  };

  return (
    <div className="w-full">
      {/* Desktop / Tablet (sm+): DualSense centered between callout badges with bright leader lines */}
      <div
        ref={stageRef}
        className="relative hidden sm:grid sm:grid-cols-[minmax(108px,124px)_minmax(210px,1fr)_minmax(108px,124px)] gap-4 items-center py-1"
      >
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-0 overflow-visible"
        >
          {leaderLines.map((line) => {
            const isHighlighted = activeZone === line.zone;
            return (
              <g key={line.key}>
                <polyline
                  points={line.points}
                  fill="none"
                  stroke={line.accentHex}
                  strokeWidth={isHighlighted ? 2.5 : 1.75}
                  strokeOpacity={isHighlighted ? 1 : 0.82}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <circle
                  cx={line.endX}
                  cy={line.endY}
                  r={isHighlighted ? 4 : 3}
                  fill={line.accentHex}
                  fillOpacity={isHighlighted ? 1 : 0.9}
                />
              </g>
            );
          })}
        </svg>

        <div className="relative z-10 flex flex-col gap-3">
          {CLASSIC_LEFT_CALLOUTS.map(renderCalloutButton)}
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[300px]">
          <DualSenseSvg
            activeElementIds={activeElementIds}
            assignedElementIds={CLASSIC_ASSIGNED_ELEMENTS}
            pauseElementIds={EMPTY_ELEMENT_SET}
            onElementHover={handleElementHover}
            onElementSelect={handleElementSelect}
          />
        </div>

        <div className="relative z-10 flex flex-col gap-3">
          {CLASSIC_RIGHT_CALLOUTS.map(renderCalloutButton)}
        </div>
      </div>

      {/* Mobile (< sm): centered DualSense schematic */}
      <div className="sm:hidden mx-auto w-full max-w-[290px] py-1">
        <DualSenseSvg
          activeElementIds={activeElementIds}
          assignedElementIds={CLASSIC_ASSIGNED_ELEMENTS}
          pauseElementIds={EMPTY_ELEMENT_SET}
          onElementHover={handleElementHover}
          onElementSelect={handleElementSelect}
        />
      </div>
    </div>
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
