import { Gamepad2, Play } from 'lucide-react';
import { isGameEntry, type TitleCategory, type TitleDTO } from '../types';

export function buildRezkaSearchUrl(titleName: string): string {
  const params = new URLSearchParams({
    do: 'search',
    subaction: 'search',
    q: titleName.trim(),
  });
  return `https://rezka.ag/search/?${params.toString()}`;
}

export function buildSteamSearchUrl(titleName: string): string {
  const params = new URLSearchParams({
    term: titleName.trim(),
  });
  return `https://store.steampowered.com/search/?${params.toString()}`;
}

function getSafeExternalHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

interface WatchRezkaButtonProps {
  titleName: string;
  compact?: boolean;
  iconOnlyOnMobile?: boolean;
  className?: string;
  isGame?: boolean;
  category?: TitleCategory | string | null;
  title?: Pick<TitleDTO, 'media_type' | 'igdb_id' | 'steam_url' | 'igdb_url'> | null;
}

export function WatchRezkaButton({
  titleName,
  compact = false,
  iconOnlyOnMobile = false,
  className = '',
  isGame,
  category,
  title,
}: WatchRezkaButtonProps) {
  const resolvedIsGame = Boolean(isGame || isGameEntry(category, title));
  const hideLabelOnMobile = iconOnlyOnMobile && resolvedIsGame;

  let href: string;
  let label: string;
  let tooltip: string;

  if (resolvedIsGame) {
    const safeSteamUrl = getSafeExternalHttpsUrl(title?.steam_url);
    const safeIgdbUrl = getSafeExternalHttpsUrl(title?.igdb_url);
    if (safeSteamUrl) {
      href = safeSteamUrl;
      label = 'Steam';
      tooltip = `Открыть «${titleName}» в Steam`;
    } else if (safeIgdbUrl) {
      href = safeIgdbUrl;
      label = 'IGDB';
      tooltip = `Открыть «${titleName}» на IGDB`;
    } else {
      href = buildSteamSearchUrl(titleName);
      label = 'Steam';
      tooltip = `Найти «${titleName}» в Steam`;
    }
  } else {
    href = buildRezkaSearchUrl(titleName);
    label = 'Смотреть';
    tooltip = `Смотреть «${titleName}» на Rezka`;
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      title={tooltip}
      aria-label={`${tooltip} в новой вкладке`}
      className={`inline-flex items-center justify-center rounded-md border border-[#D4A853]/35 bg-[#D4A853]/12 text-[#D4A853] font-medium whitespace-nowrap shrink-0 transition-colors hover:bg-[#D4A853] hover:text-[#0B0B0E] hover:border-[#D4A853] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${
        compact
          ? hideLabelOnMobile
            ? 'gap-0 sm:gap-1 px-1.5 py-1 sm:px-2 text-[11px] leading-none'
            : 'gap-1 px-2 py-1 text-[11px] leading-none'
          : hideLabelOnMobile
          ? 'gap-0 sm:gap-1.5 px-2 py-1 sm:px-2.5 text-xs leading-tight'
          : 'gap-1.5 px-2.5 py-1 text-xs leading-tight'
      } ${className}`}
    >
      {resolvedIsGame ? (
        <Gamepad2
          className={
            compact
              ? hideLabelOnMobile
                ? 'w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0'
                : 'w-3 h-3 shrink-0'
              : 'w-3.5 h-3.5 shrink-0'
          }
        />
      ) : (
        <Play className={compact ? 'w-2.5 h-2.5 fill-current shrink-0' : 'w-3 h-3 fill-current shrink-0'} />
      )}
      <span className={hideLabelOnMobile ? 'hidden sm:inline' : undefined}>{label}</span>
    </a>
  );
}
