import React from 'react';
import type { CastleGameHost } from '../../idleRpg/castleLife';
import { UGOLYOK_V2_MAID_IDLE_URL } from '../dev/ugolyokAssets';

export interface CastleGameHostToggleProps {
  host: CastleGameHost;
  onChange: (next: CastleGameHost) => void;
  disabled?: boolean;
  size?: 'compact' | 'prominent';
  className?: string;
}

const SNEZHOK_AVATAR_URL = '/assets/npcs/maid_snezhok.png';

/**
 * Reusable opponent/dealer selector for all Castle Games ("Снежок" vs "Уголёк").
 */
export const CastleGameHostToggle: React.FC<CastleGameHostToggleProps> = ({
  host,
  onChange,
  disabled = false,
  size = 'compact',
  className = '',
}) => {
  const isProminent = size === 'prominent';

  return (
    <div
      role="group"
      aria-label="Выбор соперницы для игр замка"
      className={`inline-flex items-center rounded-xl border border-[#D4A853]/35 bg-[#120D0B]/90 p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${
        disabled ? 'opacity-60' : ''
      } ${className}`}
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={host === 'snezhok'}
        onClick={() => {
          if (host !== 'snezhok') onChange('snezhok');
        }}
        title={disabled ? 'Дождитесь окончания хода, чтобы сменить соперницу' : 'Играть со Снежком'}
        className={`inline-flex items-center gap-1.5 rounded-lg font-semibold transition-all cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${
          isProminent ? 'px-3 py-1.5 text-xs sm:text-sm' : 'px-2 py-1 text-[11px]'
        } ${
          host === 'snezhok'
            ? 'bg-gradient-to-b from-[#3A2B14] to-[#241A0B] text-[#FDE68A] border border-[#FBBF24]/65 shadow-[0_2px_10px_rgba(251,191,36,0.22)]'
            : 'border border-transparent text-[#B8B0A0] hover:text-[#FAF3E3] hover:bg-white/[0.04]'
        }`}
      >
        <span
          className={`relative shrink-0 rounded-md overflow-hidden border border-[#FBBF24]/40 bg-[#1B1510] ${
            isProminent ? 'w-6 h-6' : 'w-4 h-4'
          }`}
        >
          <img
            src={SNEZHOK_AVATAR_URL}
            alt="Снежок"
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-full h-full object-cover object-top"
            style={{ imageRendering: 'pixelated' }}
          />
        </span>
        <span>Снежок</span>
      </button>

      <button
        type="button"
        disabled={disabled}
        aria-pressed={host === 'ugolyok'}
        onClick={() => {
          if (host !== 'ugolyok') onChange('ugolyok');
        }}
        title={disabled ? 'Дождитесь окончания хода, чтобы сменить соперницу' : 'Играть с Угольком'}
        className={`inline-flex items-center gap-1.5 rounded-lg font-semibold transition-all cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${
          isProminent ? 'px-3 py-1.5 text-xs sm:text-sm' : 'px-2 py-1 text-[11px]'
        } ${
          host === 'ugolyok'
            ? 'bg-gradient-to-b from-[#5E162B] to-[#360C19] text-[#FFE4E6] border border-[#FB7185]/70 shadow-[0_2px_12px_rgba(244,63,94,0.28)]'
            : 'border border-transparent text-[#B8B0A0] hover:text-[#FAF3E3] hover:bg-white/[0.04]'
        }`}
      >
        <span
          className={`relative shrink-0 rounded-md overflow-hidden border border-[#FB7185]/45 bg-[#240D15] ${
            isProminent ? 'w-6 h-6' : 'w-4 h-4'
          }`}
        >
          <img
            src={UGOLYOK_V2_MAID_IDLE_URL}
            alt="Уголёк"
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-full h-full object-cover object-top"
            style={{ imageRendering: 'pixelated' }}
          />
        </span>
        <span>Уголёк</span>
      </button>
    </div>
  );
};
