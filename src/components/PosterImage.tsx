import { useEffect, useState } from 'react';
import { BookOpen, Film, Gamepad2 } from 'lucide-react';

const FALLBACK_POSTER = '/src/assets/images/poster_cinema_placeholder_1796507281057.webp';

interface PosterImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  compact?: boolean;
  isGame?: boolean;
  isReading?: boolean;
}

export function PosterImage({
  src,
  alt,
  className = '',
  compact = false,
  isGame = false,
  isReading = false,
}: PosterImageProps) {
  const [failed, setFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    setFallbackFailed(false);
  }, [src]);

  const showPrimary = Boolean(src) && !failed;

  if (showPrimary) {
    return (
      <img
        src={src!}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  const PlaceholderIcon = isGame ? Gamepad2 : isReading ? BookOpen : Film;

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[#141419] flex flex-col items-center justify-end text-center ${className}`}
    >
      {!fallbackFailed && (
        <img
          src={FALLBACK_POSTER}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFallbackFailed(true)}
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0E]/95 via-[#0B0B0E]/45 to-transparent" />
      <div className={`relative z-10 w-full ${compact ? 'p-2' : 'p-4'}`}>
        <PlaceholderIcon
          className={`${compact ? 'w-4 h-4 mb-1' : 'w-5 h-5 mb-2'} mx-auto text-[#D4A853]/80`}
        />
        <p
          className={`font-display text-[#F5F3EE] leading-snug line-clamp-3 ${
            compact ? 'text-[11px]' : 'text-sm'
          }`}
        >
          {alt}
        </p>
      </div>
    </div>
  );
}
