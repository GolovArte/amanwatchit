import React from 'react';
import {
  DINO_CARD_SPECIES,
  RANK_LABELS,
  SUIT_META,
  type SolitaireCard,
  type SolitaireRank,
} from './types';

export const SOLITAIRE_CARD_BACK_IMAGE =
  '/assets/aistudio/Vintage_playing_card_back_design_6473ec9b_e5b6b6e1.jpg';

export const DINO_CARD_ART_IMAGES: Record<SolitaireRank, string> = {
  1: '/assets/aistudio/Tyrannosaurus_Rex_head_roaring_i__9ee3378d_667666f6.jpg',
  2: '/assets/aistudio/Mosasaurus_marine_reptile_illust__de411374_8f5f9cc4.jpg',
  3: '/assets/aistudio/Allosaurus_predator_emblem_illus__94f3d900_16e16a50.jpg',
  4: '/assets/aistudio/Parasaurolophus_illustration_on___ecd2250d_a1639db6.jpg',
  5: '/assets/aistudio/Diplodocus_illustration_emblem_381a8073_8f889650.jpg',
  6: '/assets/aistudio/Armored_Ankylosaurus_playing_car__3270836e_5bcb6b24.jpg',
  7: '/assets/aistudio/Pterodactyl_illustration_soaring__9a2a344e_1215b56e.jpg',
  8: '/assets/aistudio/Stegosaurus_illustration_on_play__c1aa3d2c_c1a210c4.jpg',
  9: '/assets/aistudio/Brachiosaurus_illustration_playi__96314c5a_481c4244.jpg',
  10: '/assets/aistudio/Spinosaurus_playing_card_emblem___5e303441_5d56b037.jpg',
  11: '/assets/aistudio/Velociraptor_illustration_poised__ee728bb6_e74faffc.jpg',
  12: '/assets/aistudio/Triceratops_playing_card_emblem___66ed928f_d2068475.jpg',
  13: '/assets/aistudio/Tyrannosaurus_Rex_wearing_gold_c__da3a872c_1a700e29.jpg',
};

export const ALL_SOLITAIRE_CARD_IMAGES: readonly string[] = [
  SOLITAIRE_CARD_BACK_IMAGE,
  ...Object.values(DINO_CARD_ART_IMAGES),
];

/**
 * Vintage naturalist playing-card dinosaur emblem artwork for all 13 card ranks.
 */
export function DinoSpeciesArtwork({
  rank,
  className = 'w-full h-full',
}: {
  rank: SolitaireRank;
  suitHex?: string;
  className?: string;
}) {
  const sp = DINO_CARD_SPECIES[rank];
  const src = DINO_CARD_ART_IMAGES[rank];

  return (
    <img
      src={src}
      alt={sp.name}
      draggable={false}
      decoding="async"
      style={{
        maskImage:
          'linear-gradient(to right, transparent 0%, black 6%, black 94%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)',
        WebkitMaskImage:
          'linear-gradient(to right, transparent 0%, black 6%, black 94%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)',
        maskComposite: 'intersect',
        WebkitMaskComposite: 'source-in',
      }}
      className={`object-contain scale-[1.12] pointer-events-none select-none ${className}`}
    />
  );
}

export function SolitaireCardBack({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`relative w-full h-full rounded-lg border border-[#D4A853]/60 bg-[#0E241D] shadow-[0_2px_8px_rgba(0,0,0,0.48)] overflow-hidden select-none ${className}`}
    >
      <img
        src={SOLITAIRE_CARD_BACK_IMAGE}
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        className={`w-full h-full object-cover object-center pointer-events-none select-none ${
          compact ? 'brightness-95' : ''
        }`}
      />
    </div>
  );
}

export function SolitaireCardFace({
  card,
  selected = false,
  hinted = false,
  isStackedHeaderOnly = false,
  className = '',
}: {
  card: SolitaireCard;
  selected?: boolean;
  hinted?: boolean;
  isStackedHeaderOnly?: boolean;
  className?: string;
}) {
  const suitMeta = SUIT_META[card.suit];
  const rankLabel = RANK_LABELS[card.rank];
  const species = DINO_CARD_SPECIES[card.rank];
  const isRed = suitMeta.color === 'red';
  const textColorClass = isRed ? 'text-[#C81E1E]' : 'text-[#18181B]';

  return (
    <div
      className={`relative w-full h-full rounded-lg bg-[#F9F5ED] border select-none overflow-hidden transition-shadow duration-150 ${
        selected
          ? 'border-[#D4A853] ring-2 ring-[#D4A853] shadow-[0_0_20px_rgba(212,168,83,0.48)]'
          : hinted
            ? 'border-[#F59E0B] ring-2 ring-[#F59E0B] shadow-[0_0_20px_rgba(245,158,11,0.55)]'
            : 'border-[#D8D1C2] shadow-[0_3px_10px_rgba(0,0,0,0.38)]'
      } ${className}`}
    >
      {/* Top index strip — always visible even when covered in a tableau cascade */}
      <div className="relative z-10 px-1.5 sm:px-2 pt-1 sm:pt-1.5 flex items-center justify-between gap-1 leading-none">
        <div
          className={`flex items-center gap-0.5 font-mono font-bold tabular-nums shrink-0 ${textColorClass}`}
        >
          <span className="text-xs sm:text-sm tracking-tight">{rankLabel}</span>
          <span className="text-xs sm:text-sm">{suitMeta.symbol}</span>
        </div>
        <span
          className={`min-w-0 text-[9px] lg:text-[9.5px] font-medium tracking-[-0.02em] truncate md:overflow-visible md:text-clip whitespace-nowrap text-right ${
            isRed ? 'text-[#991B1B]/75' : 'text-[#3F3F46]/75'
          }`}
          title={species.name}
        >
          {species.shortName}
        </span>
      </div>

      {/* Center dinosaur artwork & bottom mirrored corner */}
      {!isStackedHeaderOnly && (
        <>
          <div className="px-1 sm:px-1.5 pt-0.5 pb-1 flex flex-col items-center justify-center h-[calc(100%-32px)] sm:h-[calc(100%-38px)]">
            <div className="w-full max-w-[82px] sm:max-w-[98px] aspect-square flex items-center justify-center">
              <DinoSpeciesArtwork rank={card.rank} suitHex={suitMeta.hex} />
            </div>
            <span
              className="relative z-10 mt-0.5 text-[8.5px] md:text-[9.5px] lg:text-[10px] font-semibold tracking-tight text-[#27272A] truncate md:overflow-visible md:text-clip max-w-full leading-none text-center"
              title={species.name}
            >
              {species.name}
            </span>
          </div>

          {/* Bottom-right mirrored corner index */}
          <div
            className={`absolute z-10 bottom-1 right-1.5 sm:bottom-1.5 sm:right-2 flex items-center gap-0.5 font-mono font-bold tabular-nums leading-none rotate-180 ${textColorClass}`}
          >
            <span className="text-[11px] sm:text-xs">{rankLabel}</span>
            <span className="text-[11px] sm:text-xs">{suitMeta.symbol}</span>
          </div>
        </>
      )}
    </div>
  );
}
