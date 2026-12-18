import React from 'react';

interface EldoriaOrnamentalFrameProps {
  topHeightPx: number;
  bottomHeightPx: number;
  accentHex?: string;
}

function CornerFiligree({ flipX = false, flipY = false }: { flipX?: boolean; flipY?: boolean }) {
  return (
    <svg
      width="44"
      height="22"
      viewBox="0 0 44 22"
      fill="none"
      aria-hidden="true"
      className="shrink-0 opacity-85"
      style={{
        transform: `${flipX ? 'scaleX(-1)' : ''} ${flipY ? 'scaleY(-1)' : ''}`.trim() || undefined,
      }}
    >
      <path
        d="M2 20V6C2 3.79 3.79 2 6 2H42"
        stroke="#D4A853"
        strokeWidth="1.4"
        strokeOpacity="0.82"
      />
      <path
        d="M6 20V9C6 7.34 7.34 6 9 6H30"
        stroke="#A47B32"
        strokeWidth="1"
        strokeOpacity="0.65"
      />
      <polygon points="10,10 14,13 10,16 6,13" fill="#D4A853" fillOpacity="0.72" />
      <circle cx="22" cy="10" r="1.5" fill="#F3D68C" fillOpacity="0.75" />
    </svg>
  );
}

function CenterCrest({ compact }: { compact: boolean }) {
  if (compact) {
    return (
      <svg width="72" height="14" viewBox="0 0 72 14" fill="none" aria-hidden="true">
        <path d="M2 7H26M46 7H70" stroke="#D4A853" strokeWidth="1" strokeOpacity="0.55" />
        <polygon
          points="36,1.5 42,7 36,12.5 30,7"
          fill="#1B1610"
          stroke="#D4A853"
          strokeWidth="1.2"
        />
        <polygon points="36,4.2 39,7 36,9.8 33,7" fill="#F3D68C" fillOpacity="0.85" />
      </svg>
    );
  }

  return (
    <svg width="164" height="24" viewBox="0 0 164 24" fill="none" aria-hidden="true">
      <path
        d="M2 12H58M106 12H162"
        stroke="#D4A853"
        strokeWidth="1.1"
        strokeOpacity="0.52"
      />
      <path
        d="M20 8L24 12L20 16L16 12Z M144 8L148 12L144 16L140 12Z"
        fill="#D4A853"
        fillOpacity="0.45"
      />
      <path
        d="M58 12C64 6 70 4 82 4C94 4 100 6 106 12C100 18 94 20 82 20C70 20 64 18 58 12Z"
        fill="#16121A"
        stroke="#D4A853"
        strokeWidth="1.2"
        strokeOpacity="0.82"
      />
      <polygon
        points="82,5.5 89.5,12 82,18.5 74.5,12"
        fill="#241C13"
        stroke="#F3D68C"
        strokeWidth="1.15"
      />
      <polygon points="82,8.5 85.5,12 82,15.5 78.5,12" fill="#F3D68C" fillOpacity="0.9" />
    </svg>
  );
}

const ORNAMENT_PATTERN_BG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36' viewBox='0 0 36 36'%3E%3Cpath d='M18 2L34 18L18 34L2 18Z' fill='none' stroke='%23D4A853' stroke-opacity='0.14' stroke-width='1'/%3E%3Cpath d='M18 10L26 18L18 26L10 18Z' fill='none' stroke='%23D4A853' stroke-opacity='0.11' stroke-width='0.9'/%3E%3Ccircle cx='18' cy='18' r='1.2' fill='%23D4A853' fill-opacity='0.18'/%3E%3C/svg%3E\")";

/**
 * Medieval pixel-fantasy ornamental frame rendered automatically above and below
 * locations whose natural artwork height is shorter than the expanded game stage
 * (such as complete indoor rooms or legacy/uploaded wide banners).
 */
export function EldoriaOrnamentalFrame({
  topHeightPx,
  bottomHeightPx,
  accentHex = '#D4A853',
}: EldoriaOrnamentalFrameProps) {
  const showTop = topHeightPx > 0;
  const showBottom = bottomHeightPx > 0;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[12] select-none">
      {/* Subtle gilded inner side moldings tying top and bottom ornamental bands into one frame */}
      <div className="absolute inset-y-0 left-0 w-[3px] bg-gradient-to-b from-[#D4A853]/55 via-[#D4A853]/25 to-[#D4A853]/55" />
      <div className="absolute inset-y-0 right-0 w-[3px] bg-gradient-to-b from-[#D4A853]/55 via-[#D4A853]/25 to-[#D4A853]/55" />

      {/* Top Ornamental Band */}
      {showTop && (
        <div
          style={{
            height: `${topHeightPx}px`,
            backgroundImage: `${ORNAMENT_PATTERN_BG}, linear-gradient(180deg, #0D0B12 0%, #16131D 76%, #1C1612 100%)`,
          }}
          className="absolute inset-x-0 top-0 overflow-hidden flex items-center justify-between px-2.5 sm:px-4"
        >
          {/* Subtle accent glow in upper filigree */}
          <div
            className="absolute inset-0 opacity-20"
            style={{
              background: `radial-gradient(ellipse 46% 90% at 50% 100%, ${accentHex} 0%, transparent 72%)`,
            }}
          />

          {topHeightPx >= 26 && (
            <div className="relative z-10 w-full flex items-center justify-between gap-2">
              <CornerFiligree />
              <div className="flex-1 flex items-center justify-center">
                <CenterCrest compact={topHeightPx < 44} />
              </div>
              <CornerFiligree flipX />
            </div>
          )}

          {/* Double-beveled burnished gold molding touching the top edge of the scene */}
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#6D4E1D] via-[#F2D28B] to-[#6D4E1D]" />
          <div className="absolute inset-x-0 bottom-[4px] h-px bg-[#D4A853]/35" />
        </div>
      )}

      {/* Subtle recessed inner shadow cast below the top ornamental rail onto the scene */}
      {showTop && (
        <div
          style={{ top: `${topHeightPx}px` }}
          className="absolute inset-x-0 h-3.5 bg-gradient-to-b from-black/55 to-transparent"
        />
      )}

      {/* Subtle recessed inner shadow cast above the bottom ornamental plinth onto the scene */}
      {showBottom && (
        <div
          style={{ bottom: `${bottomHeightPx}px` }}
          className="absolute inset-x-0 h-4 bg-gradient-to-t from-black/55 to-transparent"
        />
      )}

      {/* Bottom Ornamental Plinth */}
      {showBottom && (
        <div
          style={{
            height: `${bottomHeightPx}px`,
            backgroundImage: `${ORNAMENT_PATTERN_BG}, linear-gradient(0deg, #0C0A11 0%, #15121C 76%, #1D1712 100%)`,
          }}
          className="absolute inset-x-0 bottom-0 overflow-hidden flex items-center justify-between px-2.5 sm:px-4"
        >
          <div
            className="absolute inset-0 opacity-20"
            style={{
              background: `radial-gradient(ellipse 46% 90% at 50% 0%, ${accentHex} 0%, transparent 72%)`,
            }}
          />

          {bottomHeightPx >= 26 && (
            <div className="relative z-10 w-full flex items-center justify-between gap-2">
              <CornerFiligree flipY />
              <div className="flex-1 flex items-center justify-center">
                <CenterCrest compact={bottomHeightPx < 44} />
              </div>
              <CornerFiligree flipX flipY />
            </div>
          )}

          {/* Double-beveled burnished gold rail touching the bottom edge of the scene */}
          <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#6D4E1D] via-[#F2D28B] to-[#6D4E1D]" />
          <div className="absolute inset-x-0 top-[4px] h-px bg-[#D4A853]/35" />
        </div>
      )}
    </div>
  );
}
