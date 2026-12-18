import React, { useCallback, useRef } from 'react';
import { Move, RotateCcw } from 'lucide-react';
import { normalizeWalkableBounds } from '../../idleRpg/stageSpec';
import type { RpgWalkableBounds } from '../../types/idleRpg';

type DragMode = 'move' | 'n' | 's' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se';

interface WalkableBoundsOverlayProps {
  bounds: RpgWalkableBounds;
  onChange: (next: RpgWalkableBounds) => void;
  /** Compact mode for small admin preview canvases vs full-size interactive game stage */
  compact?: boolean;
}

/**
 * Interactive virtual walkable-bounds frame rendered directly over a scene's artwork rect.
 * Drag the interior to shift the walkable zone, or drag any edge/corner handle to resize it.
 * Characters (hero, companions, NPCs) are strictly clamped so their feet stay inside this zone.
 */
export function WalkableBoundsOverlay({
  bounds,
  onChange,
  compact = false,
}: WalkableBoundsOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    mode: DragMode;
    startClientX: number;
    startClientY: number;
    startBounds: RpgWalkableBounds;
    rectWidth: number;
    rectHeight: number;
  } | null>(null);

  const beginDrag = useCallback(
    (mode: DragMode, e: React.PointerEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      dragStateRef.current = {
        mode,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startBounds: { ...bounds },
        rectWidth: rect.width,
        rectHeight: rect.height,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    [bounds]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      e.preventDefault();
      e.stopPropagation();

      const dxPct = ((e.clientX - drag.startClientX) / drag.rectWidth) * 100;
      const dyPct = ((e.clientY - drag.startClientY) / drag.rectHeight) * 100;
      const sb = drag.startBounds;

      if (drag.mode === 'move') {
        const width = sb.maxX - sb.minX;
        const height = sb.maxY - sb.minY;
        const nextMinX = Math.max(2, Math.min(98 - width, sb.minX + dxPct));
        const nextMinY = Math.max(15, Math.min(98 - height, sb.minY + dyPct));
        onChange(
          normalizeWalkableBounds({
            minX: nextMinX,
            maxX: nextMinX + width,
            minY: nextMinY,
            maxY: nextMinY + height,
          })
        );
        return;
      }

      let { minX, maxX, minY, maxY } = sb;
      if (drag.mode.includes('w')) {
        minX = Math.max(2, Math.min(maxX - 10, sb.minX + dxPct));
      }
      if (drag.mode.includes('e')) {
        maxX = Math.min(98, Math.max(minX + 10, sb.maxX + dxPct));
      }
      if (drag.mode.includes('n')) {
        minY = Math.max(15, Math.min(maxY - 6, sb.minY + dyPct));
      }
      if (drag.mode.includes('s')) {
        maxY = Math.min(98, Math.max(minY + 6, sb.maxY + dyPct));
      }

      onChange(normalizeWalkableBounds({ minX, maxX, minY, maxY }));
    },
    [onChange]
  );

  const endDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!dragStateRef.current) return;
    e.stopPropagation();
    dragStateRef.current = null;
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
  }, []);

  const handleSizeClass = compact ? 'w-3 h-3' : 'w-3.5 h-3.5';

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      className="absolute inset-0 z-[36] select-none touch-none"
      aria-label="Редактор виртуальных рамок ходьбы"
    >
      {/* Subtle darkened mask outside the walkable rectangle so out-of-bounds areas are obvious */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 bg-[#05060A]/52"
        style={{ height: `${bounds.minY}%` }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#05060A]/52"
        style={{ height: `${Math.max(0, 100 - bounds.maxY)}%` }}
      />
      <div
        className="pointer-events-none absolute left-0 bg-[#05060A]/52"
        style={{
          top: `${bounds.minY}%`,
          height: `${Math.max(0, bounds.maxY - bounds.minY)}%`,
          width: `${bounds.minX}%`,
        }}
      />
      <div
        className="pointer-events-none absolute right-0 bg-[#05060A]/52"
        style={{
          top: `${bounds.minY}%`,
          height: `${Math.max(0, bounds.maxY - bounds.minY)}%`,
          width: `${Math.max(0, 100 - bounds.maxX)}%`,
        }}
      />

      {/* Interactive Walkable Zone Box */}
      <div
        onPointerDown={(e) => beginDrag('move', e)}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          left: `${bounds.minX}%`,
          top: `${bounds.minY}%`,
          width: `${Math.max(5, bounds.maxX - bounds.minX)}%`,
          height: `${Math.max(4, bounds.maxY - bounds.minY)}%`,
        }}
        className="absolute border-2 border-dashed border-[#FBBF24] bg-[#FBBF24]/16 shadow-[0_0_0_1px_rgba(0,0,0,0.65),inset_0_0_24px_rgba(251,191,36,0.18)] cursor-grab active:cursor-grabbing"
      >
        {/* Center road-midline guide */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 top-1/2 -translate-y-1/2 border-t border-dotted border-[#FDE68A]/55"
        />

        {/* Label pill inside walkable zone */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-1">
          <span
            className={`inline-flex items-center gap-1 rounded bg-[#0B0B0E]/88 border border-[#FBBF24]/60 text-[#FDE68A] font-mono tabular-nums whitespace-nowrap shadow ${
              compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[11px]'
            }`}
          >
            <Move className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
            <span>
              Зона ходьбы · X {bounds.minX}–{bounds.maxX}% · Y {bounds.minY}–{bounds.maxY}%
            </span>
          </span>
        </div>

        {/* Edge Resize Handles */}
        <div
          onPointerDown={(e) => beginDrag('n', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Верхняя граница (линия ног в глубине)"
          className="absolute -top-1.5 left-3 right-3 h-3 cursor-ns-resize"
        />
        <div
          onPointerDown={(e) => beginDrag('s', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Нижняя граница (линия ног спереди)"
          className="absolute -bottom-1.5 left-3 right-3 h-3 cursor-ns-resize"
        />
        <div
          onPointerDown={(e) => beginDrag('w', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Левая граница"
          className="absolute top-3 bottom-3 -left-1.5 w-3 cursor-ew-resize"
        />
        <div
          onPointerDown={(e) => beginDrag('e', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Правая граница"
          className="absolute top-3 bottom-3 -right-1.5 w-3 cursor-ew-resize"
        />

        {/* 4 Corner Handles */}
        {(
          [
            ['nw', '-top-1.5 -left-1.5 cursor-nwse-resize'],
            ['ne', '-top-1.5 -right-1.5 cursor-nesw-resize'],
            ['sw', '-bottom-1.5 -left-1.5 cursor-nesw-resize'],
            ['se', '-bottom-1.5 -right-1.5 cursor-nwse-resize'],
          ] as const
        ).map(([mode, posCls]) => (
          <div
            key={mode}
            onPointerDown={(e) => beginDrag(mode, e)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className={`absolute ${posCls} ${handleSizeClass} rounded-sm bg-[#FBBF24] border border-[#0B0B0E] shadow`}
          />
        ))}
      </div>
    </div>
  );
}

interface WalkableBoundsControlsProps {
  bounds: RpgWalkableBounds;
  defaultBounds: RpgWalkableBounds;
  onChange: (next: RpgWalkableBounds) => void;
  onReset?: () => void;
}

export function WalkableBoundsControls({
  bounds,
  defaultBounds,
  onChange,
  onReset,
}: WalkableBoundsControlsProps) {
  const updateField = (key: keyof RpgWalkableBounds, rawValue: number) => {
    if (!Number.isFinite(rawValue)) return;
    onChange(normalizeWalkableBounds({ ...bounds, [key]: rawValue }, defaultBounds));
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px]">
      {(
        [
          ['minX', 'Лево X%', 2, 90],
          ['maxX', 'Право X%', 10, 98],
          ['minY', 'Верх Y%', 15, 92],
          ['maxY', 'Низ Y%', 22, 98],
        ] as const
      ).map(([key, label, min, max]) => (
        <label
          key={key}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-white/[0.08] bg-[#0B0B0E] text-[#9A968E]"
        >
          <span>{label}</span>
          <input
            type="number"
            min={min}
            max={max}
            step={0.5}
            value={bounds[key]}
            onChange={(e) => updateField(key, Number(e.target.value))}
            className="w-14 bg-transparent text-[#F5F3EE] font-mono tabular-nums text-right focus:outline-none"
          />
        </label>
      ))}
      <button
        type="button"
        onClick={() => (onReset ? onReset() : onChange({ ...defaultBounds }))}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-[#D8D3C8] cursor-pointer"
        title="Сбросить рамки к значениям по умолчанию"
      >
        <RotateCcw className="w-3 h-3" />
        <span>Сброс</span>
      </button>
    </div>
  );
}
