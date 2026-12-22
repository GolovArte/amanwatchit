import React, { useEffect } from 'react';
import { Castle, Compass, Crown, Hammer, Sparkles, X } from 'lucide-react';

export interface CastleWelcomePlaqueProps {
  heroName: string;
  onDismiss: () => void;
}

/**
 * Ceremonial medieval welcome plaque shown once upon the player's first arrival
 * in their personal Castle (`player_castle`) after completing the New Year finale.
 */
export const CastleWelcomePlaque: React.FC<CastleWelcomePlaqueProps> = ({
  heroName,
  onDismiss,
}) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="castle-welcome-plaque-title"
      className="fixed inset-0 z-[92] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-[fadeIn_0.28s_ease-out]"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-[#D4A853]/55 bg-gradient-to-b from-[#1A161F] via-[#131119] to-[#0D0C12] shadow-[0_24px_80px_rgba(0,0,0,0.85),0_0_40px_rgba(212,168,83,0.18)] overflow-hidden">
        {/* Top gilded filigree accent bar */}
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-transparent via-[#E5B85C] to-transparent"
        />

        {/* Subtle ornamental corner glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-72 h-40 rounded-full bg-[#D4A853]/15 blur-3xl"
        />

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Закрыть табличку приветствия"
          className="absolute top-3.5 right-3.5 z-10 inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.12] text-[#A8A29E] hover:text-[#F5EFE0] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="relative px-6 pt-7 pb-6 sm:px-8 sm:pt-8 sm:pb-7 flex flex-col items-center text-center">
          {/* Crest Medallion */}
          <div className="relative mb-4 flex items-center justify-center w-16 h-16 rounded-2xl border border-[#E5B85C]/50 bg-gradient-to-br from-[#2B2216] via-[#1B1622] to-[#121018] shadow-[0_0_28px_rgba(212,168,83,0.28)]">
            <Castle className="w-8 h-8 text-[#F5D07A]" />
            <Crown className="w-4 h-4 text-[#FBBF24] absolute -top-2 -right-2 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]" />
          </div>

          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4A853]">
            Личные владения героя
          </p>

          <h2
            id="castle-welcome-plaque-title"
            className="mt-1.5 font-display text-2xl sm:text-[26px] font-bold text-[#FBF5E6] leading-tight"
          >
            Добро пожаловать в свой Замок
            {heroName ? `, ${heroName}` : ''}!
          </h2>

          <p className="mt-3 text-sm text-[#CEC7B8] leading-relaxed max-w-md">
            Ключи от родового замка над Крепостью Дубовый Щит теперь в твоих руках. Отдыхай у
            очага, обустраивай залы и готовься к новым походам по Элдории.
          </p>

          {/* Key Castle Features */}
          <div className="mt-5 w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
            <div className="rounded-xl border border-[#D4A853]/20 bg-white/[0.03] px-3.5 py-3 flex items-start gap-2.5">
              <Hammer className="w-4 h-4 text-[#E5B85C] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-[#F4EBD6]">14 залов и мастерских</p>
                <p className="text-[11px] text-[#A8A29E] mt-0.5 leading-snug">
                  Развивай кузницу, библиотеку, бани, оружейную, обсерваторию и алхимическую
                  лабораторию.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#D4A853]/20 bg-white/[0.03] px-3.5 py-3 flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-[#F5D07A] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-[#F4EBD6]">Горничная Снежок и отряд</p>
                <p className="text-[11px] text-[#A8A29E] mt-0.5 leading-snug">
                  Снежок присмотрит за порядком и раздаст карты в блэкджек, а спутники отдохнут в
                  покоях.
                </p>
              </div>
            </div>
          </div>

          {/* Unlocked Upper District Callout */}
          <div className="mt-3.5 w-full rounded-xl border border-[#4ADE80]/30 bg-[#4ADE80]/[0.07] px-4 py-2.5 flex items-center gap-2.5 text-left">
            <Compass className="w-4 h-4 text-[#4ADE80] shrink-0" />
            <p className="text-xs text-[#DCFCE7] leading-snug">
              <span className="font-semibold text-[#86EFAC]">Ограничение снято:</span> теперь на
              карте и в Крепости Дубовый Щит открыты переходы в{' '}
              <span className="font-semibold text-white">Замок</span> и{' '}
              <span className="font-semibold text-white">Верхний квартал</span>!
            </p>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="mt-6 w-full sm:w-auto min-w-[220px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#C8963E] via-[#E5B85C] to-[#C8963E] hover:brightness-110 text-[#120F0A] text-sm font-bold shadow-[0_8px_24px_rgba(212,168,83,0.35)] transition-all cursor-pointer"
          >
            <Castle className="w-4 h-4" />
            <span>Осмотреть Большой зал</span>
          </button>
        </div>

        <div
          aria-hidden="true"
          className="h-0.5 w-full bg-gradient-to-r from-transparent via-[#D4A853]/50 to-transparent"
        />
      </div>
    </div>
  );
};
