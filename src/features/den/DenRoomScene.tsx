import React from 'react';

const DEN_CASTLE_ROOM_IMAGE_URL = '/assets/den/castle_room.jpg';
const DEN_FIREBOX_STRIP_URL = '/assets/den/castle_firebox_strip.png';
const DEN_CANDLE_TALL_STRIP_URL = '/assets/den/castle_candle_tall_strip.png';
const DEN_CANDLE_SHORT_STRIP_URL = '/assets/den/castle_candle_short_strip.png';
const DEN_ARMCHAIR_IMAGE_URL = '/assets/den/armchair_pepe.png';

/**
 * Renders the pixel-art medieval castle hall interior with live 6-frame animated gothic fireplace flames,
 * flickering dual mantelpiece candles, and subtle ambient hearth glow.
 * All coordinates are percentage-locked to the exact 16:9 castle hall backdrop.
 */
export function DenFireplaceWallBackdrop() {
  return (
    <div aria-hidden="true" className="absolute inset-0 select-none pointer-events-none overflow-hidden">
      {/* Pixel-art castle hall room (16:9) */}
      <img
        src={DEN_CASTLE_ROOM_IMAGE_URL}
        alt=""
        draggable={false}
        className="absolute inset-0 w-full h-full object-fill [image-rendering:pixelated]"
      />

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
