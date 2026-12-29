import React, { useEffect, useState } from 'react';
import { BookOpen, Film, Gamepad2, Sparkles, Tv } from 'lucide-react';
import type { YearRecapCategory } from '../../types';
import { YEAR_RECAP_CATEGORY_SHORT_LABELS } from '../../types';

export function getCategoryIcon(category: YearRecapCategory, className = 'w-4 h-4') {
  switch (category) {
    case 'movie':
      return <Film className={className} />;
    case 'series':
      return <Tv className={className} />;
    case 'cartoon':
      return <Sparkles className={className} />;
    case 'game':
      return <Gamepad2 className={className} />;
    case 'reading':
      return <BookOpen className={className} />;
  }
}

const FALLBACK_GRADIENTS: Record<YearRecapCategory, string> = {
  movie: 'from-[#2A141B] via-[#171219] to-[#0E0E14]',
  series: 'from-[#161D2E] via-[#131521] to-[#0E0E14]',
  cartoon: 'from-[#281F12] via-[#18151B] to-[#0E0E14]',
  game: 'from-[#122620] via-[#12191B] to-[#0E0E14]',
  reading: 'from-[#261826] via-[#16131E] to-[#0E0E14]',
};

const AVATAR_STYLES = [
  'bg-[#2C1820] text-[#F8B4C4] border-[#9F1D35]/50',
  'bg-[#132922] text-[#86EFAC] border-[#1D6B4F]/55',
  'bg-[#2B2212] text-[#F5D27B] border-[#D4A853]/50',
  'bg-[#172138] text-[#93C5FD] border-[#3B82F6]/45',
  'bg-[#261A30] text-[#D8B4FE] border-[#9333EA]/45',
];

export function getMemberAvatarClasses(username: string): string {
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = (hash * 31 + username.charCodeAt(i)) >>> 0;
  }
  return AVATAR_STYLES[hash % AVATAR_STYLES.length];
}

export function getMemberInitials(username: string): string {
  const cleaned = username.trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function getRankLabel(rank: number): string {
  switch (rank) {
    case 1:
      return '1 место · Главный фаворит';
    case 2:
      return '2 место';
    case 3:
      return '3 место';
    case 4:
      return '4 место';
    default:
      return '5 место';
  }
}

export function getPointsWord(points: number): string {
  const mod100 = points % 100;
  const mod10 = points % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'баллов';
  if (mod10 === 1) return 'балл';
  if (mod10 >= 2 && mod10 <= 4) return 'балла';
  return 'баллов';
}

export function getMentionsWord(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'участников';
  if (mod10 === 1) return 'участник';
  if (mod10 >= 2 && mod10 <= 4) return 'участника';
  return 'участников';
}

interface PosterCardProps {
  title: string;
  category: YearRecapCategory;
  coverUrl: string | null;
  releaseYear: number | null;
  className?: string;
  compact?: boolean;
}

export function RecapPosterCard({
  title,
  category,
  coverUrl,
  releaseYear,
  className = '',
  compact = false,
}: PosterCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [coverUrl]);
  const showImage = Boolean(coverUrl) && !imgFailed;

  return (
    <div
      className={`relative aspect-[2/3] overflow-hidden rounded-lg border border-white/12 bg-[#141419] select-none ${className}`}
    >
      {showImage ? (
        <img
          src={coverUrl!}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      ) : (
        <div
          className={`w-full h-full bg-gradient-to-br ${FALLBACK_GRADIENTS[category]} flex flex-col justify-between ${
            compact ? 'p-2.5' : 'p-4'
          }`}
        >
          <div className="flex items-center justify-between text-[#D4A853]/75">
            {getCategoryIcon(category, compact ? 'w-3.5 h-3.5' : 'w-4 h-4')}
            {releaseYear && (
              <span className="font-mono text-[10px] tracking-wider text-[#F5F3EE]/60 tabular-nums">
                {releaseYear}
              </span>
            )}
          </div>
          <div className="border-t border-b border-[#D4A853]/25 py-2 my-auto">
            <p
              className={`font-display text-[#F5F3EE] leading-snug line-clamp-4 ${
                compact ? 'text-xs' : 'text-sm sm:text-base'
              }`}
            >
              {title}
            </p>
          </div>
          <span className="text-[10px] uppercase tracking-[0.16em] text-[#9A968E] truncate">
            {YEAR_RECAP_CATEGORY_SHORT_LABELS[category]}
          </span>
        </div>
      )}
    </div>
  );
}
