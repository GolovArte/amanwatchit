import { Disc3, Flame, Lock, Sparkles } from 'lucide-react';
import {
  AUCTION_MODES,
  getAuctionModeDefinition,
  type AuctionType,
} from '../types';

interface AuctionTypeSwitcherProps {
  value: AuctionType;
  onChange: (nextType: AuctionType) => void;
  disabled?: boolean;
  lockedReason?: string;
  compact?: boolean;
}

function renderModeIcon(modeId: AuctionType, active: boolean) {
  const iconClass = `w-4 h-4 shrink-0 ${active ? 'text-[#D4A853]' : 'text-[#9A968E]'}`;
  switch (modeId) {
    case 'elimination':
      return <Flame className={iconClass} />;
    case 'classic':
      return <Disc3 className={iconClass} />;
    default:
      return <Sparkles className={iconClass} />;
  }
}

export function AuctionTypeSwitcher({
  value,
  onChange,
  disabled = false,
  lockedReason,
  compact = false,
}: AuctionTypeSwitcherProps) {
  const activeMode = getAuctionModeDefinition(value);

  return (
    <div className="rounded-lg border border-white/12 bg-[#0B0B0E]/30 backdrop-blur-sm p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <span className="text-xs font-medium text-[#F5F3EE]">Тип колеса аукциона</span>
          {!compact && (
            <p className="text-[11px] text-[#9A968E]">{activeMode.description}</p>
          )}
        </div>
        {disabled && lockedReason && (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#9A968E]">
            <Lock className="w-3 h-3 shrink-0" />
            <span>{lockedReason}</span>
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Тип колеса аукциона"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2"
      >
        {AUCTION_MODES.map((mode) => {
          const isSelected = mode.id === value;
          return (
            <button
              key={mode.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => {
                if (!disabled && mode.id !== value) {
                  onChange(mode.id);
                }
              }}
              className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                isSelected
                  ? 'border-[#D4A853]/65 bg-[#D4A853]/15 text-[#F5F3EE]'
                  : 'border-white/10 bg-[#141419]/45 text-[#9A968E] hover:border-white/25 hover:text-[#F5F3EE]'
              } ${
                disabled
                  ? 'opacity-75 cursor-not-allowed'
                  : 'cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 min-w-0">
                  {renderModeIcon(mode.id, isSelected)}
                  <span className="text-xs font-semibold truncate">{mode.label}</span>
                </span>
                {mode.isDefault && (
                  <span className="text-[10px] font-medium uppercase tracking-wider text-[#D4A853] shrink-0">
                    Базовый
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-[#9A968E] leading-snug">{mode.tagline}</p>
            </button>
          );
        })}
      </div>

      {compact && (
        <p className="text-[11px] text-[#9A968E] leading-relaxed">{activeMode.description}</p>
      )}
    </div>
  );
}
