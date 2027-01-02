import React from 'react';
import type { ControllerElementId } from '../gamepadDiagramMapping';
import type { ControllerSvgProps } from './DualSenseSvg';

const PAUSE_STROKE = '#38BDF8';
const ACTIVE_GOLD = '#D4A853';
const PRESSED_EMERALD = '#34D399';
const LINE_IDLE = '#BBBBBB';

export const XboxSeriesSvg: React.FC<ControllerSvgProps> = ({
  activeElementIds,
  pressedElementIds,
  assignedElementIds,
  pauseElementIds,
  onElementHover,
  onElementSelect,
  className = '',
}) => {
  const isActive = (id: ControllerElementId) => activeElementIds.has(id);
  const isPressed = (id: ControllerElementId) => Boolean(pressedElementIds?.has(id));
  const isAssigned = (id: ControllerElementId) => assignedElementIds.has(id);
  const isPause = (id: ControllerElementId) => pauseElementIds.has(id);

  const getVisualState = (
    id: ControllerElementId,
    accentColor = ACTIVE_GOLD,
    baseStrokeWidth = 3
  ) => {
    const pressed = isPressed(id);
    const active = isActive(id);
    const pause = isPause(id);
    const assigned = isAssigned(id);

    if (pressed) {
      return {
        stroke: PRESSED_EMERALD,
        strokeWidth: baseStrokeWidth + 2,
        fill: 'rgba(16, 185, 129, 0.32)',
        label: '#ECFDF5',
        glow: 'url(#xb-pressed-glow)',
        opacity: 1,
      };
    }
    if (active) {
      const color = pause && !assigned ? PAUSE_STROKE : accentColor;
      return {
        stroke: color,
        strokeWidth: baseStrokeWidth + 1.8,
        fill: pause && !assigned ? 'rgba(56, 189, 248, 0.22)' : 'rgba(212, 168, 83, 0.2)',
        label: '#F8FAFC',
        glow: pause && !assigned ? 'url(#xb-pause-glow)' : 'url(#xb-glow)',
        opacity: 1,
      };
    }
    if (pause) {
      return {
        stroke: PAUSE_STROKE,
        strokeWidth: baseStrokeWidth + 1.2,
        fill: 'rgba(56, 189, 248, 0.14)',
        label: '#E0F2FE',
        glow: 'url(#xb-pause-glow)',
        opacity: 1,
      };
    }
    if (assigned) {
      return {
        stroke: accentColor,
        strokeWidth: baseStrokeWidth + 0.6,
        fill: 'rgba(255, 255, 255, 0.04)',
        label: '#E2E8F0',
        glow: undefined,
        opacity: 1,
      };
    }
    return {
      stroke: LINE_IDLE,
      strokeWidth: baseStrokeWidth,
      fill: 'rgba(17, 19, 27, 0.6)',
      label: '#A1AAB9',
      glow: undefined,
      opacity: 0.85,
    };
  };

  const interactiveProps = (id: ControllerElementId, ariaLabel: string) => ({
    'data-controller-element': id,
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': ariaLabel,
    className: 'cursor-pointer outline-none focus-visible:opacity-100',
    onMouseEnter: () => onElementHover?.(id),
    onMouseLeave: () => onElementHover?.(null),
    onFocus: () => onElementHover?.(id),
    onBlur: () => onElementHover?.(null),
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      onElementSelect?.(id);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onElementSelect?.(id);
      }
    },
  });

  const lt = getVisualState('trigger_l', '#CBD5E1', 4);
  const lb = getVisualState('bumper_l', '#E2E8F0', 5);
  const rb = getVisualState('bumper_r', '#E2E8F0', 5);
  const rt = getVisualState('trigger_r', '#CBD5E1', 4);

  const viewBtn = getVisualState('center_left', ACTIVE_GOLD, 2.5);
  const menuBtn = getVisualState('center_right', ACTIVE_GOLD, 2.5);
  const shareBtn = getVisualState('share', PAUSE_STROKE, 2.5);
  const xboxBtn = getVisualState('home', '#7EC98A', 3);

  const dpadGroupActive =
    isActive('dpad') ||
    isActive('dpad_up') ||
    isActive('dpad_down') ||
    isActive('dpad_left') ||
    isActive('dpad_right');
  const dpadGroupPressed =
    isPressed('dpad') ||
    isPressed('dpad_up') ||
    isPressed('dpad_down') ||
    isPressed('dpad_left') ||
    isPressed('dpad_right');
  const dpadAssigned =
    isAssigned('dpad') ||
    isAssigned('dpad_up') ||
    isAssigned('dpad_down') ||
    isAssigned('dpad_left') ||
    isAssigned('dpad_right');

  const dpadArmFill = (armId: ControllerElementId) => {
    if (isPressed(armId)) return 'rgba(16, 185, 129, 0.55)';
    if (isActive(armId) || dpadGroupActive) return 'rgba(212, 168, 83, 0.38)';
    if (dpadAssigned) return 'rgba(255, 255, 255, 0.1)';
    return 'rgba(255, 255, 255, 0.03)';
  };

  const faceY = getVisualState('face_top', '#E8C95C', 3.2);
  const faceB = getVisualState('face_right', '#E87A6E', 3.2);
  const faceA = getVisualState('face_bottom', '#7EC98A', 3.2);
  const faceX = getVisualState('face_left', '#6EA8E8', 3.2);

  const leftMove = getVisualState('left_stick_move', '#A5B4FC', 4);
  const leftPress = getVisualState('left_stick_press', PAUSE_STROKE, 2.5);
  const rightMove = getVisualState('right_stick_move', '#A5B4FC', 4);
  const rightPress = getVisualState('right_stick_press', PAUSE_STROKE, 2.5);

  return (
    <svg
      viewBox="0 -66 860 650"
      className={`w-full h-auto select-none ${className}`}
      role="img"
      aria-label="Схема геймпада Xbox Series"
    >
      <defs>
        <filter id="xb-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#D4A853" floodOpacity="0.65" />
        </filter>
        <filter id="xb-pause-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="0" stdDeviation="6.5" floodColor="#38BDF8" floodOpacity="0.78" />
        </filter>
        <filter id="xb-pressed-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="0" stdDeviation="6.5" floodColor="#34D399" floodOpacity="0.8" />
        </filter>
      </defs>

      {/* ==================== LT / RT TRIGGERS ==================== */}
      <g
        {...interactiveProps('trigger_l', 'Xbox Series: триггер LT')}
        filter={lt.glow}
        opacity={lt.opacity}
      >
        <path
          d="M166 15 L182 -42 C188 -56 206 -62 232 -62 C258 -62 276 -53 282 -38 L294 2 C270 -2 250 -1 226 3 C202 7 182 11 166 15 Z"
          fill={lt.fill}
          stroke={lt.stroke}
          strokeWidth={lt.strokeWidth}
          strokeLinejoin="round"
        />
        <text
          x="232"
          y="-22"
          textAnchor="middle"
          fill={lt.label}
          fontSize="24"
          fontWeight="700"
          fontFamily="monospace"
        >
          LT
        </text>
      </g>

      <g
        {...interactiveProps('trigger_r', 'Xbox Series: триггер RT')}
        filter={rt.glow}
        opacity={rt.opacity}
      >
        <path
          d="M694 15 L678 -42 C672 -56 654 -62 628 -62 C602 -62 584 -53 578 -38 L566 2 C590 -2 610 -1 634 3 C658 7 678 11 694 15 Z"
          fill={rt.fill}
          stroke={rt.stroke}
          strokeWidth={rt.strokeWidth}
          strokeLinejoin="round"
        />
        <text
          x="628"
          y="-22"
          textAnchor="middle"
          fill={rt.label}
          fontSize="24"
          fontWeight="700"
          fontFamily="monospace"
        >
          RT
        </text>
      </g>

      {/* ==================== LB / RB BUMPERS & TOP BRIDGE ==================== */}
      <path d="M322.635 21.8813 H539.966" stroke={LINE_IDLE} strokeWidth="6" fill="none" />

      <g
        {...interactiveProps('bumper_l', 'Xbox Series: бампер LB')}
        filter={lb.glow}
        opacity={lb.opacity}
      >
        <path
          d="M129 75.7659 L139.658 42.7971 C139.658 42.7971 213.873 6.73339 252.545 3.95043 C291.217 1.16747 322.635 21.8813 322.635 21.8813 L299 62.7659 C283 49 273 41 267.408 38.1077 C242 25 168 54 129 75.7659 Z"
          fill={lb.fill}
          stroke={lb.stroke}
          strokeWidth={lb.strokeWidth}
          strokeLinejoin="round"
        />
        <text
          x="232"
          y="33"
          textAnchor="middle"
          fill={lb.label}
          fontSize="21"
          fontWeight="700"
          fontFamily="monospace"
        >
          LB
        </text>
      </g>

      <g
        {...interactiveProps('bumper_r', 'Xbox Series: бампер RB')}
        filter={rb.glow}
        opacity={rb.opacity}
      >
        <path
          d="M539.966 21.8813 C539.966 21.8813 570.866 -1.99239 614.083 3.95043 C657.299 9.89325 720.576 42.7971 720.576 42.7971 L732 75.7659 C693 54 626 30 600.284 35.491 C591 37 575 49 561 62.7659 L538 22.7659 Z"
          fill={rb.fill}
          stroke={rb.stroke}
          strokeWidth={rb.strokeWidth}
          strokeLinejoin="round"
        />
        <text
          x="628"
          y="33"
          textAnchor="middle"
          fill={rb.label}
          fontSize="21"
          fontWeight="700"
          fontFamily="monospace"
        >
          RB
        </text>
      </g>

      {/* ==================== CONTROLLER SHELL (EXACT USER ARTWORK) ==================== */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M355.894 123.612C366.883 127.699 487.994 123.612 505.19 123.612C518.035 123.612 570.061 40.786 600.284 35.491C630.508 30.196 715.037 59.7861 745.962 85.5461C776.888 111.306 821.538 279.311 848.69 378.957C864.059 435.361 857.22 489.612 835.483 525.693C818.818 553.355 788.306 574.161 767.037 570.154C731.528 563.465 647.001 440.791 597.251 430.708C547.5 420.625 329.305 421.571 274.704 426.782C220.104 431.993 130.194 551.7 95.5299 570.154C84.3039 576.13 56.0467 565.071 37.1537 543.879C13.043 516.834 -6.48679 466.465 7.90877 398.364C33.5846 276.898 86.4818 108.523 113.165 85.5461C139.849 62.5691 238.584 23.0248 267.408 38.1077C296.232 53.1906 344.906 119.526 355.894 123.612Z"
        fill="rgba(16, 18, 26, 0.45)"
        stroke={LINE_IDLE}
        strokeWidth="6"
      />

      {/* ==================== XBOX GUIDE BUTTON ==================== */}
      <g
        {...interactiveProps('home', 'Xbox Series: кнопка Xbox')}
        filter={xboxBtn.glow}
        opacity={xboxBtn.opacity}
      >
        <circle
          cx="430.5"
          cy="79.266"
          r="33"
          fill={xboxBtn.fill}
          stroke={xboxBtn.stroke}
          strokeWidth={xboxBtn.strokeWidth}
        />
        <path
          d="M407 58 C421 68 438 83 451 101 M454 58 C440 68 423 83 410 101"
          fill="none"
          stroke={isActive('home') || isPressed('home') ? xboxBtn.stroke : LINE_IDLE}
          strokeWidth="5"
          strokeLinecap="round"
        />
      </g>

      {/* ==================== VIEW / SHARE / MENU CLUSTER ==================== */}
      {/* View button (center-left) */}
      <g
        {...interactiveProps('center_left', 'Xbox Series: кнопка View')}
        filter={viewBtn.glow}
        opacity={viewBtn.opacity}
      >
        <circle
          cx="370.5"
          cy="174.266"
          r="19.5"
          fill={viewBtn.fill}
          stroke={viewBtn.stroke}
          strokeWidth={viewBtn.strokeWidth}
        />
        <rect
          x="363"
          y="168.766"
          width="10"
          height="6"
          fill="none"
          stroke={isActive('center_left') || isPressed('center_left') ? viewBtn.stroke : LINE_IDLE}
          strokeWidth="2"
        />
        <rect
          x="369"
          y="172.766"
          width="10"
          height="6"
          fill="#0B0B10"
          stroke={isActive('center_left') || isPressed('center_left') ? viewBtn.stroke : LINE_IDLE}
          strokeWidth="2"
        />
      </g>

      {/* Dedicated Xbox Series Share button */}
      <g
        {...interactiveProps('share', 'Xbox Series: кнопка Share')}
        filter={shareBtn.glow}
        opacity={shareBtn.opacity}
      >
        <rect
          x="404"
          y="211"
          width="54"
          height="26"
          rx="13"
          fill={shareBtn.fill}
          stroke={shareBtn.stroke}
          strokeWidth={shareBtn.strokeWidth}
        />
        <path
          d="M422 225 L422 229 L440 229 L440 225 M431 225.5 L431 217 M427 220.5 L431 216.5 L435 220.5"
          fill="none"
          stroke={
            isPause('share') || isActive('share') || isPressed('share')
              ? shareBtn.label
              : LINE_IDLE
          }
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Menu button (center-right) */}
      <g
        {...interactiveProps('center_right', 'Xbox Series: кнопка Menu')}
        filter={menuBtn.glow}
        opacity={menuBtn.opacity}
      >
        <circle
          cx="492.5"
          cy="173.266"
          r="19.5"
          fill={menuBtn.fill}
          stroke={menuBtn.stroke}
          strokeWidth={menuBtn.strokeWidth}
        />
        <rect
          x="485.5"
          y="165.766"
          width="14"
          height="2.8"
          rx="1.4"
          fill={isActive('center_right') || isPressed('center_right') ? menuBtn.stroke : LINE_IDLE}
        />
        <rect
          x="485.5"
          y="171.766"
          width="14"
          height="2.8"
          rx="1.4"
          fill={isActive('center_right') || isPressed('center_right') ? menuBtn.stroke : LINE_IDLE}
        />
        <rect
          x="485.5"
          y="177.766"
          width="14"
          height="2.8"
          rx="1.4"
          fill={isActive('center_right') || isPressed('center_right') ? menuBtn.stroke : LINE_IDLE}
        />
      </g>

      {/* ==================== ASYMMETRIC LEFT ANALOG STICK (UPPER-LEFT) ==================== */}
      <g
        {...interactiveProps('left_stick_move', 'Xbox Series: левый стик (движение)')}
        filter={leftMove.glow}
        opacity={leftMove.opacity}
      >
        <circle
          cx="215.5"
          cy="173.266"
          r="67.5"
          fill={leftMove.fill}
          stroke={leftMove.stroke}
          strokeWidth={leftMove.strokeWidth}
          strokeDasharray={
            isActive('left_stick_move') || isAssigned('left_stick_move') ? '12 6' : undefined
          }
        />
      </g>
      <g
        {...interactiveProps('left_stick_press', 'Xbox Series: нажатие левого стика (LS / L3)')}
        filter={leftPress.glow}
        opacity={leftPress.opacity}
      >
        <circle
          cx="215.5"
          cy="173.266"
          r="47.5"
          fill={leftPress.fill}
          stroke={leftPress.stroke}
          strokeWidth={leftPress.strokeWidth}
        />
        <circle
          cx="215.5"
          cy="173.266"
          r="33.5"
          fill="none"
          stroke={leftPress.stroke}
          strokeWidth="2.47"
        />
        <text
          x="215.5"
          y="180"
          textAnchor="middle"
          fill={leftPress.label}
          fontSize="20"
          fontWeight="700"
          fontFamily="monospace"
        >
          LS
        </text>
      </g>

      {/* ==================== HYBRID D-PAD (LOWER-LEFT) ==================== */}
      <g
        {...interactiveProps('dpad', 'Xbox Series: крестовина (D-Pad)')}
        filter={
          dpadGroupPressed
            ? 'url(#xb-pressed-glow)'
            : dpadGroupActive
              ? 'url(#xb-glow)'
              : undefined
        }
      >
        <circle
          cx="320.5"
          cy="312.266"
          r="67.5"
          fill="rgba(16, 18, 26, 0.55)"
          stroke={dpadGroupPressed ? PRESSED_EMERALD : dpadGroupActive ? ACTIVE_GOLD : LINE_IDLE}
          strokeWidth={dpadGroupActive || dpadGroupPressed ? 5 : 4}
        />
        {/* Individual directional arm fills */}
        <rect
          data-controller-element="dpad_up"
          x="304"
          y="255"
          width="34"
          height="40"
          rx="3"
          fill={dpadArmFill('dpad_up')}
        />
        <rect
          data-controller-element="dpad_down"
          x="304"
          y="329"
          width="34"
          height="40"
          rx="3"
          fill={dpadArmFill('dpad_down')}
        />
        <rect
          data-controller-element="dpad_left"
          x="264"
          y="295"
          width="40"
          height="34"
          rx="3"
          fill={dpadArmFill('dpad_left')}
        />
        <rect
          data-controller-element="dpad_right"
          x="338"
          y="295"
          width="41"
          height="34"
          rx="3"
          fill={dpadArmFill('dpad_right')}
        />
        {/* Exact crisp D-Pad cross outline from user artwork */}
        <path
          d="M335 254.766C336.656 254.766 338 256.109 338 257.766V294.766H376C377.656 294.766 379 296.109 379 297.766V325.766C379 327.423 377.656 328.766 376 328.766H338V366.766C338 368.423 336.656 369.766 335 369.766H307C305.343 369.766 304 368.423 304 366.766V328.766H267C265.343 328.766 264 327.423 264 325.766V297.766C264 296.109 265.343 294.766 267 294.766H304V257.766C304 256.109 305.343 254.766 307 254.766H335Z"
          fill="none"
          stroke={dpadGroupPressed ? PRESSED_EMERALD : dpadGroupActive ? ACTIVE_GOLD : LINE_IDLE}
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
      </g>

      {/* ==================== ASYMMETRIC RIGHT ANALOG STICK (LOWER-RIGHT) ==================== */}
      <g
        {...interactiveProps('right_stick_move', 'Xbox Series: правый стик (движение)')}
        filter={rightMove.glow}
        opacity={rightMove.opacity}
      >
        <circle
          cx="540.5"
          cy="304.266"
          r="67.5"
          fill={rightMove.fill}
          stroke={rightMove.stroke}
          strokeWidth={rightMove.strokeWidth}
          strokeDasharray={
            isActive('right_stick_move') || isAssigned('right_stick_move') ? '12 6' : undefined
          }
        />
      </g>
      <g
        {...interactiveProps('right_stick_press', 'Xbox Series: нажатие правого стика (RS / R3)')}
        filter={rightPress.glow}
        opacity={rightPress.opacity}
      >
        <circle
          cx="540.5"
          cy="304.266"
          r="47.5"
          fill={rightPress.fill}
          stroke={rightPress.stroke}
          strokeWidth={rightPress.strokeWidth}
        />
        <circle
          cx="540.5"
          cy="304.266"
          r="33.5"
          fill="none"
          stroke={rightPress.stroke}
          strokeWidth="2.47"
        />
        <text
          x="540.5"
          y="311"
          textAnchor="middle"
          fill={rightPress.label}
          fontSize="20"
          fontWeight="700"
          fontFamily="monospace"
        >
          RS
        </text>
      </g>

      {/* ==================== ABXY FACE BUTTONS (EXACT USER COLORS & POSITIONS) ==================== */}
      {/* Y (Top) */}
      <g
        {...interactiveProps('face_top', 'Xbox Series: кнопка Y')}
        filter={faceY.glow}
        opacity={faceY.opacity}
      >
        <circle
          cx="649"
          cy="117.766"
          r="30"
          fill={faceY.fill}
          stroke={faceY.stroke}
          strokeWidth={faceY.strokeWidth}
        />
        <text
          x="649"
          y="117.8"
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="Futura, 'Century Gothic', system-ui, sans-serif"
          fontSize="32"
          fontWeight="700"
          fill="#E8C95C"
        >
          Y
        </text>
      </g>

      {/* X (Left) */}
      <g
        {...interactiveProps('face_left', 'Xbox Series: кнопка X')}
        filter={faceX.glow}
        opacity={faceX.opacity}
      >
        <circle
          cx="590"
          cy="175.766"
          r="30"
          fill={faceX.fill}
          stroke={faceX.stroke}
          strokeWidth={faceX.strokeWidth}
        />
        <text
          x="590"
          y="175.8"
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="Futura, 'Century Gothic', system-ui, sans-serif"
          fontSize="32"
          fontWeight="700"
          fill="#6EA8E8"
        >
          X
        </text>
      </g>

      {/* B (Right) */}
      <g
        {...interactiveProps('face_right', 'Xbox Series: кнопка B')}
        filter={faceB.glow}
        opacity={faceB.opacity}
      >
        <circle
          cx="709"
          cy="174.766"
          r="30"
          fill={faceB.fill}
          stroke={faceB.stroke}
          strokeWidth={faceB.strokeWidth}
        />
        <text
          x="709"
          y="174.8"
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="Futura, 'Century Gothic', system-ui, sans-serif"
          fontSize="32"
          fontWeight="700"
          fill="#E87A6E"
        >
          B
        </text>
      </g>

      {/* A (Bottom) */}
      <g
        {...interactiveProps('face_bottom', 'Xbox Series: кнопка A')}
        filter={faceA.glow}
        opacity={faceA.opacity}
      >
        <circle
          cx="649"
          cy="231.766"
          r="30"
          fill={faceA.fill}
          stroke={faceA.stroke}
          strokeWidth={faceA.strokeWidth}
        />
        <text
          x="649"
          y="231.8"
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="Futura, 'Century Gothic', system-ui, sans-serif"
          fontSize="32"
          fontWeight="700"
          fill="#7EC98A"
        >
          A
        </text>
      </g>
    </svg>
  );
};
