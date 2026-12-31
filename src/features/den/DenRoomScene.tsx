import React from 'react';

const DEN_CASTLE_ROOM_IMAGE_URL = '/assets/den/castle_room.jpg';
const DEN_CASTLE_CEILING_IMAGE_URL = '/assets/den/castle_ceiling.jpg';
const DEN_CASTLE_WALL_SEGMENT_IMAGE_URL = '/assets/den/castle_wall_segment.jpg';
const DEN_CASTLE_LOWER_IMAGE_URL = '/assets/den/castle_lower.jpg';
const DEN_FIREBOX_STRIP_URL = '/assets/den/castle_firebox_strip.webp';
const DEN_CANDLE_TALL_STRIP_URL = '/assets/den/castle_candle_tall_strip.webp';
const DEN_CANDLE_SHORT_STRIP_URL = '/assets/den/castle_candle_short_strip.webp';
const DEN_ARMCHAIR_IMAGE_URL = '/assets/den/armchair_pepe.webp';

export const DEN_BASE_WIDTH_PX = 1600;
export const DEN_BASE_HEIGHT_PX = 900;
export const DEN_CEILING_CAP_PX = 248;
export const DEN_LOWER_ROOM_PX = 652;
export const DEN_WALL_SEGMENT_PX = 360;
export const DEN_WALL_TOP_OFFSET_PX = 121.5; // 13.5% of 900px
export const DEN_WALL_BOTTOM_OFFSET_PX = 418.5; // 46.5% of 900px
export const DEN_FIREBOX_CENTER_FROM_BOTTOM_PX = 212.94; // (1 - 0.7634) * 900px

export function getDenTotalHeightPx(wallSegments: number): number {
  const safeSegments = Math.max(1, Math.floor(wallSegments || 1));
  return DEN_BASE_HEIGHT_PX + (safeSegments - 1) * DEN_WALL_SEGMENT_PX;
}

/**
 * Renders the pixel-art medieval castle hall interior with live 6-frame animated gothic fireplace flames,
 * flickering dual mantelpiece candles, and subtle ambient hearth glow.
 * Supports seamless vertical wall extension by lifting the ceiling cap and inserting matched stone segments.
 */
export function DenFireplaceWallBackdrop({ wallSegments = 1 }: { wallSegments?: number }) {
  const safeSegments = Math.max(1, Math.floor(wallSegments || 1));
  const totalHeightPx = getDenTotalHeightPx(safeSegments);
  const baseRoomHeightPct = (DEN_BASE_HEIGHT_PX / totalHeightPx) * 100;
  const extraSegments = safeSegments - 1;

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 select-none pointer-events-none overflow-hidden bg-[#7A6C59]"
    >
      {extraSegments === 0 ? (
        /* Default 1-segment 16:9 castle hall backdrop */
        <img
          src={DEN_CASTLE_ROOM_IMAGE_URL}
          alt=""
          draggable={false}
          className="absolute inset-0 w-full h-full object-fill [image-rendering:pixelated]"
        />
      ) : (
        /* Seamless stacked multi-segment castle hall: ceiling cap + repeatable stone wall + lower room */
        <>
          <img
            src={DEN_CASTLE_CEILING_IMAGE_URL}
            alt=""
            draggable={false}
            style={{
              top: '0%',
              height: `${(DEN_CEILING_CAP_PX / totalHeightPx) * 100}%`,
            }}
            className="absolute left-0 w-full object-fill block z-[3] [image-rendering:pixelated]"
          />

          {Array.from({ length: extraSegments }).map((_, idx) => (
            <img
              key={idx}
              src={DEN_CASTLE_WALL_SEGMENT_IMAGE_URL}
              alt=""
              draggable={false}
              style={{
                top: `${((DEN_CEILING_CAP_PX + idx * DEN_WALL_SEGMENT_PX) / totalHeightPx) * 100}%`,
                // 2px bleed tucked behind the next slice eliminates subpixel hairline seams at any zoom level
                height: `${((DEN_WALL_SEGMENT_PX + 2) / totalHeightPx) * 100}%`,
              }}
              className="absolute left-0 w-full object-fill block z-[2] [image-rendering:pixelated]"
            />
          ))}

          <img
            src={DEN_CASTLE_LOWER_IMAGE_URL}
            alt=""
            draggable={false}
            style={{
              top: `${((DEN_CEILING_CAP_PX + extraSegments * DEN_WALL_SEGMENT_PX) / totalHeightPx) * 100}%`,
              height: `${(DEN_LOWER_ROOM_PX / totalHeightPx) * 100}%`,
            }}
            className="absolute left-0 w-full object-fill block z-[3] [image-rendering:pixelated]"
          />
        </>
      )}

      {/* Lower-room animated overlays stay pixel-locked to the original 16:9 base coordinate box */}
      <div
        className="absolute inset-x-0 bottom-0 z-[4]"
        style={{ height: `${baseRoomHeightPct}%` }}
      >
        {/* Live 6-frame animated gothic firebox flames, glowing logs & rising sparks */}
        <div
          className="absolute overflow-hidden"
          style={{
            left: '41.94%',
            top: '64.56%',
            width: '16.13%',
            height: '23.56%',
          }}
        >
          <img
            src={DEN_FIREBOX_STRIP_URL}
            alt=""
            draggable={false}
            className="h-full w-[600%] max-w-none block den-sprite-fire [image-rendering:pixelated]"
          />
        </div>

        {/* Live 6-frame animated tall candle flame (left of mantel) */}
        <div
          className="absolute overflow-hidden"
          style={{
            left: '38.69%',
            top: '44.56%',
            width: '1.5%',
            height: '4%',
          }}
        >
          <img
            src={DEN_CANDLE_TALL_STRIP_URL}
            alt=""
            draggable={false}
            className="h-full w-[600%] max-w-none block den-sprite-candle [image-rendering:pixelated]"
          />
        </div>

        {/* Live 6-frame animated short candle flame (beside tall candle, offset phase for natural flicker) */}
        <div
          className="absolute overflow-hidden"
          style={{
            left: '41.56%',
            top: '47%',
            width: '1.38%',
            height: '3.78%',
          }}
        >
          <img
            src={DEN_CANDLE_SHORT_STRIP_URL}
            alt=""
            draggable={false}
            style={{ animationDelay: '-0.38s' }}
            className="h-full w-[600%] max-w-none block den-sprite-candle [image-rendering:pixelated]"
          />
        </div>

        {/* Subtle warm firelight pulse over the castle hearth & mantelpiece candles */}
        <div
          className="absolute inset-0 den-firelight-glow mix-blend-screen"
          style={{
            background:
              'radial-gradient(ellipse 24% 22% at 50% 76%, rgba(255, 164, 62, 0.22) 0%, rgba(235, 114, 34, 0.08) 52%, transparent 100%), radial-gradient(circle at 40.4% 48%, rgba(255, 202, 98, 0.16) 0%, transparent 11%)',
          }}
        />
      </div>
    </div>
  );
}

/**
 * Pixel-art tufted leather wingback armchair positioned in the foreground facing the castle hearth.
 * Kept strictly `pointer-events-none` so it frames the room warmly without blocking wall editing.
 */
export function DenArmchairForeground() {
  return (
    <div
      aria-hidden="true"
      className="absolute bottom-[1%] left-[4.5%] w-[21%] select-none pointer-events-none"
    >
      {/* Grounding floor contact shadow beneath the chair legs */}
      <div
        className="absolute left-[10%] right-[8%] -bottom-[3%] h-[11%] rounded-full blur-[6px]"
        style={{
          background: 'radial-gradient(ellipse at center, rgba(6, 4, 3, 0.78) 0%, rgba(6, 4, 3, 0) 75%)',
        }}
      />
      <img
        src={DEN_ARMCHAIR_IMAGE_URL}
        alt=""
        draggable={false}
        className="relative w-full h-auto block [image-rendering:pixelated] drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)]"
      />
    </div>
  );
}
