import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pause, SlidersHorizontal } from 'lucide-react';
import type {
  ControllerDiagramCallout,
  ControllerElementId,
  ResolvedControllerDiagramModel,
} from '../gamepadDiagramMapping';
import { DualSenseSvg } from './DualSenseSvg';
import { XboxSeriesSvg } from './XboxSeriesSvg';

export interface GamepadDiagramViewProps {
  model: ResolvedControllerDiagramModel;
  pressedElementIds?: ReadonlySet<ControllerElementId>;
  onRequestAssignPause?: (deviceKey?: string) => void;
}

interface LeaderLineSegment {
  key: string;
  calloutId: string;
  targetElementId: ControllerElementId;
  points: string;
  endX: number;
  endY: number;
  accentHex: string;
  isPause: boolean;
}

const PAUSE_ACCENT = '#38BDF8';
const PRESSED_ACCENT = '#34D399';

export const GamepadDiagramView: React.FC<GamepadDiagramViewProps> = ({
  model,
  pressedElementIds,
  onRequestAssignPause,
}) => {
  const [hoveredCalloutId, setHoveredCalloutId] = useState<string | null>(null);
  const [selectedCalloutId, setSelectedCalloutId] = useState<string | null>(null);
  const [hoveredSvgElement, setHoveredSvgElement] = useState<ControllerElementId | null>(null);
  const [selectedSvgElement, setSelectedSvgElement] = useState<ControllerElementId | null>(null);

  const desktopContainerRef = useRef<HTMLDivElement | null>(null);
  const [leaderLines, setLeaderLines] = useState<LeaderLineSegment[]>([]);

  // Reset local selection cleanly when switching between DualSense / Xbox Series
  useEffect(() => {
    setHoveredCalloutId(null);
    setSelectedCalloutId(null);
    setHoveredSvgElement(null);
    setSelectedSvgElement(null);
  }, [model.variant]);

  const calloutById = useMemo(() => {
    const map = new Map<string, ControllerDiagramCallout>();
    for (const c of model.callouts) {
      map.set(c.id, c);
    }
    return map;
  }, [model.callouts]);

  const elementToCalloutIds = useMemo(() => {
    const map = new Map<ControllerElementId, string[]>();
    for (const c of model.callouts) {
      for (const el of c.highlightElementIds) {
        const list = map.get(el) ?? [];
        list.push(c.id);
        map.set(el, list);
      }
    }
    for (const el of model.pauseCallout.highlightedElements) {
      const list = map.get(el) ?? [];
      list.push('callout-pause');
      map.set(el, list);
    }
    return map;
  }, [model.callouts, model.pauseCallout.highlightedElements]);

  const assignedElementIds = useMemo(() => {
    const set = new Set<ControllerElementId>();
    for (const c of model.callouts) {
      for (const el of c.highlightElementIds) {
        set.add(el);
      }
    }
    return set;
  }, [model.callouts]);

  const pauseElementIds = useMemo(
    () => new Set<ControllerElementId>(model.pauseCallout.highlightedElements),
    [model.pauseCallout.highlightedElements]
  );

  // Bidirectional highlight resolution (hover OR tap/focus selection)
  const activeCalloutIds = useMemo(() => {
    const set = new Set<string>();
    if (hoveredCalloutId) set.add(hoveredCalloutId);
    if (selectedCalloutId) set.add(selectedCalloutId);
    if (hoveredSvgElement) {
      for (const cid of elementToCalloutIds.get(hoveredSvgElement) ?? []) {
        set.add(cid);
      }
    }
    if (selectedSvgElement) {
      for (const cid of elementToCalloutIds.get(selectedSvgElement) ?? []) {
        set.add(cid);
      }
    }
    return set;
  }, [hoveredCalloutId, selectedCalloutId, hoveredSvgElement, selectedSvgElement, elementToCalloutIds]);

  const activeElementIds = useMemo(() => {
    const set = new Set<ControllerElementId>();
    if (hoveredSvgElement) set.add(hoveredSvgElement);
    if (selectedSvgElement) set.add(selectedSvgElement);
    for (const cid of activeCalloutIds) {
      if (cid === 'callout-pause') {
        for (const el of model.pauseCallout.highlightedElements) {
          set.add(el);
        }
      } else {
        const c = calloutById.get(cid);
        if (c) {
          for (const el of c.highlightElementIds) {
            set.add(el);
          }
        }
      }
    }
    return set;
  }, [
    hoveredSvgElement,
    selectedSvgElement,
    activeCalloutIds,
    calloutById,
    model.pauseCallout.highlightedElements,
  ]);

  const isCalloutPressed = useCallback(
    (callout: ControllerDiagramCallout): boolean => {
      if (!pressedElementIds || pressedElementIds.size === 0) return false;
      return callout.highlightElementIds.some((el) => pressedElementIds.has(el));
    },
    [pressedElementIds]
  );

  const isPausePressed = useMemo(() => {
    if (!pressedElementIds || pressedElementIds.size === 0) return false;
    if (model.pauseCallout.highlightedElements.length === 0) return false;
    return model.pauseCallout.highlightedElements.every((el) => pressedElementIds.has(el));
  }, [pressedElementIds, model.pauseCallout.highlightedElements]);

  const handleToggleCalloutSelect = useCallback((calloutId: string) => {
    setSelectedSvgElement(null);
    setSelectedCalloutId((prev) => (prev === calloutId ? null : calloutId));
  }, []);

  const handleToggleSvgElementSelect = useCallback((elId: ControllerElementId) => {
    setSelectedCalloutId(null);
    setSelectedSvgElement((prev) => (prev === elId ? null : elId));
  }, []);

  // Compute pixel-exact elbow leader lines connecting desktop callouts to SVG controller elements
  const recomputeLeaderLines = useCallback(() => {
    const root = desktopContainerRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();
    if (rootRect.width === 0 || rootRect.height === 0) {
      setLeaderLines([]);
      return;
    }

    const nextLines: LeaderLineSegment[] = [];

    const addLineForCallout = (
      calloutId: string,
      side: 'left' | 'right' | 'bottom',
      targetElId: ControllerElementId,
      accentHex: string,
      isPause: boolean
    ) => {
      const cardEl = root.querySelector<HTMLElement>(`[data-callout-id="${calloutId}"]`);
      const svgTargetEl = root.querySelector<Element>(`[data-controller-element="${targetElId}"]`);
      if (!cardEl || !svgTargetEl) return;

      const cardRect = cardEl.getBoundingClientRect();
      const targetRect = svgTargetEl.getBoundingClientRect();
      if (targetRect.width === 0 && targetRect.height === 0) return;

      const endX = targetRect.left - rootRect.left + targetRect.width / 2;
      const endY = targetRect.top - rootRect.top + targetRect.height / 2;

      if (side === 'left') {
        const startX = cardRect.right - rootRect.left;
        const startY = cardRect.top - rootRect.top + cardRect.height / 2;
        const elbowX = startX + Math.min(26, Math.max(12, (endX - startX) * 0.25));
        nextLines.push({
          key: `${calloutId}->${targetElId}`,
          calloutId,
          targetElementId: targetElId,
          points: `${startX.toFixed(1)},${startY.toFixed(1)} ${elbowX.toFixed(1)},${startY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`,
          endX,
          endY,
          accentHex,
          isPause,
        });
      } else if (side === 'right') {
        const startX = cardRect.left - rootRect.left;
        const startY = cardRect.top - rootRect.top + cardRect.height / 2;
        const elbowX = startX - Math.min(26, Math.max(12, (startX - endX) * 0.25));
        nextLines.push({
          key: `${calloutId}->${targetElId}`,
          calloutId,
          targetElementId: targetElId,
          points: `${startX.toFixed(1)},${startY.toFixed(1)} ${elbowX.toFixed(1)},${startY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`,
          endX,
          endY,
          accentHex,
          isPause,
        });
      } else {
        // Bottom pause card -> target button(s) on controller
        const startX = cardRect.left - rootRect.left + cardRect.width / 2;
        const startY = cardRect.top - rootRect.top;
        const midY = startY - Math.min(18, Math.max(8, (startY - endY) * 0.22));
        nextLines.push({
          key: `${calloutId}->${targetElId}`,
          calloutId,
          targetElementId: targetElId,
          points: `${startX.toFixed(1)},${startY.toFixed(1)} ${startX.toFixed(1)},${midY.toFixed(1)} ${endX.toFixed(1)},${midY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`,
          endX,
          endY,
          accentHex,
          isPause,
        });
      }
    };

    for (const c of model.leftCallouts) {
      addLineForCallout(c.id, 'left', c.elementId, c.accentHex, false);
    }
    for (const c of model.rightCallouts) {
      addLineForCallout(c.id, 'right', c.elementId, c.accentHex, false);
    }
    for (const elId of model.pauseCallout.highlightedElements) {
      addLineForCallout('callout-pause', 'bottom', elId, PAUSE_ACCENT, true);
    }

    setLeaderLines(nextLines);
  }, [model.leftCallouts, model.rightCallouts, model.pauseCallout.highlightedElements]);

  useLayoutEffect(() => {
    recomputeLeaderLines();
    const root = desktopContainerRef.current;
    if (!root) return undefined;

    let rafId = 0;
    const schedule = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(recomputeLeaderLines);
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
  }, [recomputeLeaderLines]);

  const ControllerSvg = model.variant === 'dualsense' ? DualSenseSvg : XboxSeriesSvg;

  const renderCalloutCard = (callout: ControllerDiagramCallout, align: 'left' | 'right' | 'mobile') => {
    const isActive = activeCalloutIds.has(callout.id);
    const pressed = isCalloutPressed(callout);
    const isRightAligned = align === 'left';

    return (
      <button
        key={callout.id}
        type="button"
        data-callout-id={align === 'mobile' ? undefined : callout.id}
        onMouseEnter={() => setHoveredCalloutId(callout.id)}
        onMouseLeave={() => setHoveredCalloutId(null)}
        onFocus={() => setHoveredCalloutId(callout.id)}
        onBlur={() => setHoveredCalloutId(null)}
        onClick={(e) => {
          e.stopPropagation();
          handleToggleCalloutSelect(callout.id);
        }}
        aria-pressed={selectedCalloutId === callout.id}
        className={`group w-full rounded-lg border px-2.5 py-2 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${
          pressed
            ? 'border-emerald-400/75 bg-emerald-500/15'
            : isActive
              ? 'border-[#D4A853]/70 bg-[#1B1A22]'
              : 'border-white/[0.07] bg-[#0D0D12] hover:border-white/20 hover:bg-[#13131B]'
        }`}
      >
        <div
          className={`flex items-start gap-2 ${
            isRightAligned ? 'flex-row-reverse text-right' : 'flex-row text-left'
          }`}
        >
          {/* Physical Controller Button Marker */}
          <span
            className="inline-flex min-w-[30px] items-center justify-center rounded-md border px-1.5 py-1 font-mono text-[11px] font-bold leading-none shrink-0"
            style={{
              borderColor: pressed ? PRESSED_ACCENT : `${callout.accentHex}66`,
              backgroundColor: pressed ? 'rgba(16, 185, 129, 0.2)' : `${callout.accentHex}18`,
              color: pressed ? '#A7F3D0' : callout.accentHex,
            }}
            title={callout.physicalFullLabel}
          >
            {callout.physicalLabel}
          </span>

          {/* Game Action + Source Console Context */}
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-medium leading-snug text-[#F5F3EE] break-words">
              {callout.actionText}
            </p>
            {callout.subLines && callout.subLines.length > 0 && (
              <div className="space-y-0.5 pt-0.5">
                {callout.subLines.map((line) => (
                  <p
                    key={`${callout.id}-${line.direction}`}
                    className="text-[11px] leading-tight text-[#A7A39A]"
                  >
                    <span className="font-mono text-[#D4A853]">{line.direction}</span>{' '}
                    <span>{line.text}</span>
                  </p>
                ))}
              </div>
            )}
            <p className="text-[10px] text-[#8E8A82]">
              {callout.consoleLabels.join(' / ')}
              {callout.isSystemButton ? ' · меню игры' : ''}
            </p>
          </div>
        </div>
      </button>
    );
  };

  const renderPauseCard = (isDesktop: boolean) => {
    const pause = model.pauseCallout;
    const isActive = activeCalloutIds.has('callout-pause');
    const isInteractive = pause.highlightedElements.length > 0;

    return (
      <div
        data-callout-id={isDesktop ? 'callout-pause' : undefined}
        onMouseEnter={isInteractive ? () => setHoveredCalloutId('callout-pause') : undefined}
        onMouseLeave={isInteractive ? () => setHoveredCalloutId(null) : undefined}
        onFocus={isInteractive ? () => setHoveredCalloutId('callout-pause') : undefined}
        onBlur={isInteractive ? () => setHoveredCalloutId(null) : undefined}
        onClick={
          isInteractive
            ? (e) => {
                e.stopPropagation();
                handleToggleCalloutSelect('callout-pause');
              }
            : undefined
        }
        role={isInteractive ? 'button' : undefined}
        tabIndex={isInteractive ? 0 : undefined}
        onKeyDown={
          isInteractive
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleToggleCalloutSelect('callout-pause');
                }
              }
            : undefined
        }
        className={`w-full rounded-lg border border-dashed px-3 py-2.5 transition-colors duration-150 ${
          isInteractive ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70' : ''
        } ${
          isPausePressed
            ? 'border-emerald-400/80 bg-emerald-500/14'
            : isActive
              ? 'border-sky-400/80 bg-sky-500/14'
              : 'border-sky-400/35 bg-[#0C121B]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Pause className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-semibold text-sky-300 whitespace-nowrap">
              {pause.title}
            </span>
            <span className="text-[11px] text-[#7A8496]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#F5F3EE]">
              {pause.bindingBadge}
            </span>
          </div>

          {pause.status === 'unassigned' && onRequestAssignPause && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRequestAssignPause(pause.captureDeviceKey);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-sky-400/45 bg-sky-400/15 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-400/25 transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Назначить</span>
            </button>
          )}
        </div>

        <p className="mt-1 text-xs text-[#E8E6E0] leading-snug">{pause.description}</p>

        {pause.status !== 'guest-managed' && !pause.isConfirmedOnDevice && (
          <p className="mt-0.5 text-[10px] text-[#8E99AB]">
            {pause.status === 'default-fallback'
              ? 'Стандартная схема (геймпад не подключён — проверьте при подключении)'
              : 'Сохранённая привязка (геймпад сейчас не подключён)'}
          </p>
        )}

        {pause.missingExtraHint && (
          <p className="mt-1 text-[11px] text-amber-300/90 leading-snug">
            {pause.missingExtraHint}
          </p>
        )}
      </div>
    );
  };

  // Helper text for touch users who tap a button directly on the SVG on mobile
  const mobileSelectedSummary = useMemo(() => {
    if (selectedCalloutId === 'callout-pause') {
      return `${model.pauseCallout.title}: ${model.pauseCallout.description}`;
    }
    if (selectedCalloutId) {
      const c = calloutById.get(selectedCalloutId);
      if (c) return `${c.physicalFullLabel} — ${c.actionText}`;
    }
    if (selectedSvgElement) {
      const ids = elementToCalloutIds.get(selectedSvgElement) ?? [];
      if (ids.includes('callout-pause')) {
        return `${model.pauseCallout.title}: ${model.pauseCallout.description}`;
      }
      const firstCallout = ids.map((id) => calloutById.get(id)).find(Boolean);
      if (firstCallout) {
        return `${firstCallout.physicalFullLabel} — ${firstCallout.actionText}`;
      }
      return 'Эта кнопка не назначена для текущей игры';
    }
    return null;
  }, [selectedCalloutId, selectedSvgElement, calloutById, elementToCalloutIds, model.pauseCallout]);

  return (
    <div
      className="mt-3.5 space-y-3"
      onClick={() => {
        setSelectedCalloutId(null);
        setSelectedSvgElement(null);
      }}
    >
      {/* Quiet unboxed mapping source & truthfulness strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[#9A968E]">
        <p className="leading-snug">
          <span>{model.sourceNotice}</span>
          {!model.hasCustomGameDescriptions && (
            <>
              <span className="mx-1.5 text-white/20" aria-hidden="true">
                ·
              </span>
              <span>показаны кнопки исходной консоли {model.platformLabel}</span>
            </>
          )}
        </p>
        <p className="text-[10px] text-[#7A766F]">
          Наведите или нажмите на кнопку для подсветки
        </p>
      </div>

      {/* ==================== DESKTOP DIAGRAM WITH LEADER LINES (md+) ==================== */}
      <div
        ref={desktopContainerRef}
        className="relative hidden md:grid md:grid-cols-[minmax(195px,1fr)_minmax(310px,450px)_minmax(195px,1fr)] md:gap-5 lg:gap-7 items-center rounded-xl border border-white/[0.06] bg-[#0B0B10] px-4 py-4"
      >
        {/* Dynamic SVG Leader-Line Layer */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-0 overflow-visible"
        >
          {leaderLines.map((line) => {
            const isHighlighted = activeCalloutIds.has(line.calloutId);
            const isPressed = Boolean(pressedElementIds?.has(line.targetElementId));
            const strokeColor = isPressed
              ? PRESSED_ACCENT
              : line.isPause
                ? PAUSE_ACCENT
                : line.accentHex;
            return (
              <g key={line.key}>
                <polyline
                  points={line.points}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isHighlighted || isPressed ? 2.6 : 1.85}
                  strokeOpacity={isHighlighted || isPressed ? 1 : line.isPause ? 0.92 : 0.85}
                  strokeDasharray={line.isPause ? '5 3' : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <circle
                  cx={line.endX}
                  cy={line.endY}
                  r={isHighlighted || isPressed ? 4.2 : 3.2}
                  fill={strokeColor}
                  fillOpacity={isHighlighted || isPressed ? 1 : line.isPause ? 0.95 : 0.9}
                />
              </g>
            );
          })}
        </svg>

        {/* Left Column Callouts */}
        <div className="relative z-10 flex flex-col gap-2">
          {model.leftCallouts.map((callout) => renderCalloutCard(callout, 'left'))}
        </div>

        {/* Center Controller SVG + Dedicated Emulator Pause Box */}
        <div className="relative z-10 flex flex-col items-center gap-3">
          <div className="w-full max-w-[430px]">
            <ControllerSvg
              activeElementIds={activeElementIds}
              pressedElementIds={pressedElementIds}
              assignedElementIds={assignedElementIds}
              pauseElementIds={pauseElementIds}
              onElementHover={setHoveredSvgElement}
              onElementSelect={handleToggleSvgElementSelect}
            />
          </div>

          {/* Dedicated Emulator Pause Callout (Visually separated from in-game Start/Menu) */}
          <div className="w-full max-w-[380px] pt-1">{renderPauseCard(true)}</div>
        </div>

        {/* Right Column Callouts */}
        <div className="relative z-10 flex flex-col gap-2">
          {model.rightCallouts.map((callout) => renderCalloutCard(callout, 'right'))}
        </div>
      </div>

      {/* ==================== MOBILE LAYOUT (< md): SVG ON TOP + COMPACT LIST BELOW ==================== */}
      <div className="md:hidden space-y-3">
        <div className="rounded-xl border border-white/[0.06] bg-[#0B0B10] px-3 py-3">
          <ControllerSvg
            activeElementIds={activeElementIds}
            pressedElementIds={pressedElementIds}
            assignedElementIds={assignedElementIds}
            pauseElementIds={pauseElementIds}
            onElementHover={setHoveredSvgElement}
            onElementSelect={handleToggleSvgElementSelect}
          />
          {mobileSelectedSummary && (
            <p
              role="status"
              aria-live="polite"
              className="mt-2 border-t border-white/[0.06] pt-2 text-center text-xs text-[#F5F3EE]"
            >
              {mobileSelectedSummary}
            </p>
          )}
        </div>

        {/* Dedicated Emulator Pause Card */}
        {renderPauseCard(false)}

        {/* Compact Action List with Matching Button Colors & Markers (Zero Text Overlap) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {model.callouts.map((callout) => renderCalloutCard(callout, 'mobile'))}
        </div>
      </div>
    </div>
  );
};
