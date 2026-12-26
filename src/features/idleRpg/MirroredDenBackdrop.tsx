import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Image as ImageIcon } from 'lucide-react';
import { api } from '../../api/client';
import type { DenFrameStyle, DenWallPlacementDTO } from '../../types';
import { resolveShopItemIconUrl } from '../shop/shopItemIcons';
import {
  DEN_WALL_BOTTOM_OFFSET_PX,
  DEN_WALL_TOP_OFFSET_PX,
  DenFireplaceWallBackdrop,
  getDenTotalHeightPx,
} from '../den/DenRoomScene';
import { PixelNpcSprite } from './PixelSprites';

const MIN_WIDTH_PERCENT = 8;
const MAX_WIDTH_PERCENT = 55;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

function getFrameOuterClasses(frameStyle: DenFrameStyle): string {
  switch (frameStyle) {
    case 'gold':
      return 'p-1 sm:p-1.5 rounded-[3px] bg-gradient-to-br from-[#ECC774] via-[#A97E35] to-[#5C4015] shadow-[0_12px_24px_rgba(0,0,0,0.75)] ring-1 ring-[#F7DC94]/35';
    case 'wood':
      return 'p-1 sm:p-1.5 rounded-[3px] bg-gradient-to-br from-[#784C2C] via-[#4A2B16] to-[#261409] shadow-[0_12px_24px_rgba(0,0,0,0.75)] ring-1 ring-[#9C6942]/35';
    case 'none':
    default:
      return 'rounded-[2px] shadow-[0_12px_22px_rgba(0,0,0,0.7)]';
  }
}

function getFrameInnerClasses(frameStyle: DenFrameStyle): string {
  switch (frameStyle) {
    case 'gold':
      return 'p-[2px] bg-[#19120C] rounded-[1px]';
    case 'wood':
      return 'p-[2px] bg-[#140D09] rounded-[1px]';
    case 'none':
    default:
      return '';
  }
}

const MirroredPaintingImage: React.FC<{
  placement: DenWallPlacementDTO;
  wallSegments: number;
  onAspectRatio: (ratio: number) => void;
}> = ({ placement, wallSegments, onAspectRatio }) => {
  const src = resolveShopItemIconUrl(placement.icon_key, placement.icon_url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-full aspect-square bg-[#1E1713] flex items-center justify-center text-[#9A968E] p-2">
        <ImageIcon className="w-5 h-5 opacity-60" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={placement.item_name}
      draggable={false}
      style={{ maxHeight: `calc(${roundTwo(128 / wallSegments)}cqh - 14px)` }}
      onLoad={(e) => {
        const { naturalWidth, naturalHeight } = e.currentTarget;
        if (naturalWidth > 0 && naturalHeight > 0) {
          onAspectRatio(naturalWidth / naturalHeight);
        }
      }}
      onError={() => setFailed(true)}
      className="block w-full h-auto object-contain select-none pointer-events-none"
    />
  );
};

/**
 * Renders an exact replica of the player's own Den («Берлога») with animated gothic fireplace,
 * mantelpiece candles, and ALL of the player's real placed wall paintings —
 * EXCEPT the leather armchair is gone and Aman stands ominously in its place!
 */
export const MirroredDenBackdrop: React.FC<{ hideAman?: boolean }> = ({
  hideAman = false,
}) => {
  const wallRef = useRef<HTMLDivElement | null>(null);
  const [wallSize, setWallSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [aspectRatioByArtKey, setAspectRatioByArtKey] = useState<Record<string, number>>({});

  const denQuery = useQuery({
    queryKey: ['den-state'],
    queryFn: () => api.getDenState(),
    staleTime: 30_000,
  });

  const placements = denQuery.data?.placements ?? [];
  const wallSegments = Math.max(1, denQuery.data?.wall_segments ?? 1);
  const totalHeightPx = getDenTotalHeightPx(wallSegments);
  const wallTopPct = (DEN_WALL_TOP_OFFSET_PX / totalHeightPx) * 100;
  const wallBottomPct = (DEN_WALL_BOTTOM_OFFSET_PX / totalHeightPx) * 100;

  useEffect(() => {
    const el = wallRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setWallSize((prev) =>
          Math.abs(prev.width - rect.width) > 0.5 || Math.abs(prev.height - rect.height) > 0.5
            ? { width: rect.width, height: rect.height }
            : prev
        );
      }
    };
    update();
    let rafId = 0;
    const obs = new ResizeObserver(() => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        update();
      });
    });
    obs.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      obs.disconnect();
    };
  }, [wallSegments]);

  const sortedPlacements = useMemo(
    () => [...placements].sort((a, b) => a.z_index - b.z_index),
    [placements]
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#120F0C] select-none">
      {/* Exact pixel-art fireplace hall backdrop with animated flames & candles */}
      <DenFireplaceWallBackdrop wallSegments={wallSegments} />

      {/* Subtle uncanny eerie indigo vignette differentiating the mirrored castle den */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[6]"
        style={{
          background:
            'radial-gradient(ellipse 75% 70% at 50% 52%, transparent 45%, rgba(9, 7, 18, 0.42) 100%)',
        }}
      />

      {/* Exact replica of the player's wall paintings */}
      <div
        ref={wallRef}
        style={{
          top: `${wallTopPct}%`,
          bottom: `${wallBottomPct}%`,
        }}
        className="pointer-events-none absolute left-[5%] right-[5%] z-[10] [container-type:size]"
      >
        {sortedPlacements.map((placement) => {
          const artKey = `${placement.icon_key}::${placement.icon_url ?? ''}`;
          const ratio = aspectRatioByArtKey[artKey];
          const hasFrame = placement.frame_style !== 'none';
          const framePadHorizontalPx = hasFrame ? (wallSize.width >= 640 ? 16 : 12) : 0;
          const framePadVerticalPx = hasFrame ? (wallSize.width >= 640 ? 22 : 18) : 6;

          let fittedWidthCss = `${placement.width_percent}%`;
          let renderedX = placement.x_percent;
          let renderedY = placement.y_percent;

          if (wallSize.width > 0 && wallSize.height > 0 && ratio && ratio > 0) {
            const DEFAULT_WIDTH_PCT = 22;
            const BASE_WALL_HEIGHT_FACTOR = 0.94;
            const MAX_OVERSIZE_HEIGHT_FACTOR = 1.28;
            const singleSegmentHeightPx = wallSize.height / wallSegments;

            const maxFitImgHeightPx = Math.max(
              18,
              singleSegmentHeightPx * BASE_WALL_HEIGHT_FACTOR - framePadVerticalPx
            );
            const maxOversizeImgHeightPx = Math.max(
              22,
              singleSegmentHeightPx * MAX_OVERSIZE_HEIGHT_FACTOR - framePadVerticalPx
            );

            const fitTotalWidthPx = maxFitImgHeightPx * ratio + framePadHorizontalPx;
            const oversizeTotalWidthPx = maxOversizeImgHeightPx * ratio + framePadHorizontalPx;
            const defaultTotalWidthPx = (DEFAULT_WIDTH_PCT / 100) * wallSize.width;
            const desiredTotalWidthPx = (placement.width_percent / 100) * wallSize.width;

            let finalTotalWidthPx: number;
            if (fitTotalWidthPx < defaultTotalWidthPx) {
              if (placement.width_percent <= DEFAULT_WIDTH_PCT) {
                const downT = clamp(
                  (placement.width_percent - MIN_WIDTH_PERCENT) /
                    (DEFAULT_WIDTH_PCT - MIN_WIDTH_PERCENT),
                  0,
                  1
                );
                const minTallWidthPx = Math.max(
                  framePadHorizontalPx + 14,
                  Math.min(fitTotalWidthPx * 0.48, (MIN_WIDTH_PERCENT / 100) * wallSize.width)
                );
                finalTotalWidthPx = minTallWidthPx + downT * (fitTotalWidthPx - minTallWidthPx);
              } else {
                const upT = clamp(
                  (placement.width_percent - DEFAULT_WIDTH_PCT) /
                    (MAX_WIDTH_PERCENT - DEFAULT_WIDTH_PCT),
                  0,
                  1
                );
                finalTotalWidthPx =
                  fitTotalWidthPx + upT * (oversizeTotalWidthPx - fitTotalWidthPx);
              }
            } else {
              finalTotalWidthPx = Math.min(desiredTotalWidthPx, oversizeTotalWidthPx);
            }

            const finalImgWidthPx = Math.max(12, finalTotalWidthPx - framePadHorizontalPx);
            const finalTotalHeightPx = finalImgWidthPx / ratio + framePadVerticalPx;

            fittedWidthCss = `${roundTwo((finalTotalWidthPx / wallSize.width) * 100)}%`;

            const halfWidthPct = (finalTotalWidthPx / 2 / wallSize.width) * 100;
            const halfHeightPct = (finalTotalHeightPx / 2 / wallSize.height) * 100;
            const minX = Math.min(50, halfWidthPct + 0.5);
            const maxX = Math.max(50, 100 - halfWidthPct - 0.5);
            const edgePadPct = 1 / wallSegments;
            let minY: number;
            let maxY: number;
            if (halfHeightPct <= 50 - edgePadPct) {
              minY = halfHeightPct + edgePadPct;
              maxY = 100 - halfHeightPct - edgePadPct;
            } else {
              const overflowPct = halfHeightPct - (50 - edgePadPct);
              minY = Math.min(50, halfHeightPct - Math.min(10, overflowPct * 0.7));
              maxY = Math.max(50, 100 - halfHeightPct + Math.min(28, overflowPct * 1.9));
            }
            renderedX = clamp(placement.x_percent, minX, maxX);
            renderedY = clamp(placement.y_percent, minY, maxY);
          }

          return (
            <div
              key={placement.id}
              style={{
                left: `${renderedX}%`,
                top: `${renderedY}%`,
                width: fittedWidthCss,
                zIndex: placement.z_index,
                transform: 'translate(-50%, -50%)',
              }}
              className="absolute select-none"
            >
              <div
                aria-hidden="true"
                className="mx-auto mb-0.5 w-1.5 h-1.5 rounded-full bg-[#D4A853]/70 shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
              />
              <div className={getFrameOuterClasses(placement.frame_style)}>
                <div className={getFrameInnerClasses(placement.frame_style)}>
                  <MirroredPaintingImage
                    placement={placement}
                    wallSegments={wallSegments}
                    onAspectRatio={(nextRatio) => {
                      setAspectRatioByArtKey((prev) =>
                        prev[artKey] && Math.abs(prev[artKey] - nextRatio) < 0.001
                          ? prev
                          : { ...prev, [artKey]: nextRatio }
                      );
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Aman standing exactly where the armchair normally sits (hidden once he slips into the secret passage) */}
      {!hideAman && (
        <div
          aria-hidden="true"
          style={{
            left: '14.5%',
            bottom: '5.5%',
            transform: 'translateX(-50%)',
          }}
          className="pointer-events-none absolute z-[22] flex flex-col items-center"
        >
          <div className="relative">
            {/* Grounding shadow */}
            <div
              className="absolute left-1/2 -translate-x-1/2 bottom-0 w-24 h-5 rounded-full blur-[5px]"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(6, 4, 3, 0.85) 0%, rgba(6, 4, 3, 0) 75%)',
              }}
            />
            <PixelNpcSprite
              spriteKey="aman"
              className="relative w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 drop-shadow-[0_10px_20px_rgba(0,0,0,0.85)]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
