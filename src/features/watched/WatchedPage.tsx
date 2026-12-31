import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Film,
  Gamepad2,
  Gavel,
  Layers,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Trophy,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { WatchAlsoSection } from './WatchAlsoSection';
import { WatchedHeaderMascots } from './WatchedHeaderMascots';
import { WatchedReviewMotivatorMascot } from './WatchedReviewMotivatorMascot';
import { WatchedEmptyStateMascots } from './WatchedEmptyStateMascots';
import {
  isLastEpisodeMarked,
  isLastReadingUnitMarked,
  type WatchedMascotEvent,
} from './watchedMascotLogic';
import { AddToWatchedModal } from '../../components/AddToWatchedModal';
import { EpisodeProgressGrid } from '../../components/EpisodeProgressGrid';
import { PosterImage } from '../../components/PosterImage';
import { ReadingProgressControl } from '../../components/ReadingProgressControl';
import { WatchedCollectionCard } from '../../components/WatchedCollectionCard';
import { WatchedCollectionModal } from '../../components/WatchedCollectionModal';
import { WatchRezkaButton } from '../../components/WatchRezkaButton';
import {
  WatchedRewardProgressBanner,
  WatchedReviewCharHint,
  WatchedReviewShortNudge,
  formatWatchedRewardToast,
} from '../../components/WatchedRewardHint';
import { useToast } from '../../components/Layout';
import { useAuth } from '../../hooks/useAuth';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../../hooks/useModalBackNavigation';
import {
  CATEGORY_LABELS,
  getMediaDomainForEntry,
  getWatchStatusLabel,
  isGameEntry,
  isReadingEntry,
  normalizeTitleCategory,
  type ComicVineSearchResultDTO,
  type IgdbSearchResultDTO,
  type MangaDexSearchResultDTO,
  type SiteCatalogTitleDTO,
  type TitleCategory,
  type TmdbSearchResultDTO,
  type WatchedCollectionDTO,
  type WatchedCollectionSortOrder,
  type WatchedEntryDTO,
  type WatchedMediaDomain,
  type WatchedReviewRewardProgressDTO,
  type WatchedUserSummaryDTO,
  type WatchStatus,
} from '../../types';

type MediaDomain = WatchedMediaDomain;

const CATEGORY_OPTIONS: Array<{ value: TitleCategory | 'all'; label: string }> = [
  { value: 'all', label: 'Все категории' },
  { value: 'movie', label: 'Фильмы' },
  { value: 'series', label: 'Сериалы' },
  { value: 'cartoon', label: 'Мультфильмы / Аниме' },
  { value: 'other', label: 'Другое' },
];

const READING_CATEGORY_OPTIONS: Array<{ value: TitleCategory | 'all'; label: string }> = [
  { value: 'all', label: 'Все категории' },
  { value: 'manga', label: 'Манга' },
  { value: 'comic', label: 'Комиксы' },
];

const CAROUSEL_ORDER: WatchStatus[] = ['watched', 'watching', 'plan_to_watch'];
const WATCHED_PAGE_BG_URL = '/assets/aistudio/wmc-swr-ed194d544_1_fdb6a73b.webp';
const COMPLETED_GAMES_BG_URL = '/assets/aistudio/HY8rzJHXsAADcTb_76eacc35.jpg';
const PLAYING_GAMES_BG_URL = '/assets/aistudio/e28b0602-15bd-4b75-bd3c-929674abbae5_fabba8a3.webp';
const PLANNED_GAMES_BG_URL =
  '/assets/aistudio/in-ace-combat-8-wings-of-theve-every-time-she-is-on-the-v0-qrnp3vpvby6g1_479c118e.webp';
const TAB_BG_URLS: Record<WatchStatus, string> = {
  watched: '/assets/aistudio/oBYAbeask6xobOUjsdcT6PHVLaO_2b37ce3c.webp',
  watching: '/assets/aistudio/images__3__5fdaa34c.jpg',
  plan_to_watch: '/assets/aistudio/Peacemaker_-_Title_Card_36da1911.webp',
};

function getTabBgUrl(status: WatchStatus, domainOrIsGames: MediaDomain | boolean): string {
  const isGames = domainOrIsGames === true || domainOrIsGames === 'game';
  if (isGames) {
    if (status === 'watched') return COMPLETED_GAMES_BG_URL;
    if (status === 'watching') return PLAYING_GAMES_BG_URL;
    if (status === 'plan_to_watch') return PLANNED_GAMES_BG_URL;
  }
  return TAB_BG_URLS[status];
}

function parseWatchTabParam(raw: string | null): WatchStatus {
  if (raw === 'watching' || raw === 'plan_to_watch' || raw === 'watched') {
    return raw;
  }
  return 'watched';
}

function parseMediaDomainParam(raw: string | null): MediaDomain {
  if (raw === 'games' || raw === 'game') return 'game';
  if (raw === 'reading' || raw === 'manga' || raw === 'comics') return 'reading';
  return 'video';
}

function getStatusIcon(status: WatchStatus) {
  if (status === 'watching') return Play;
  if (status === 'plan_to_watch') return Bookmark;
  return CheckCircle2;
}

const SHORT_MONTHS_GENITIVE_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'мая',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

const SHORT_MONTHS_NOMINATIVE_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentMonthIso(): string {
  return getTodayIso().slice(0, 7);
}

function formatDateRu(isoDate: string): string {
  const trimmed = isoDate.trim();
  const monthOnlyMatch = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (monthOnlyMatch) {
    const year = monthOnlyMatch[1];
    const monthIndex = Number(monthOnlyMatch[2]) - 1;
    const monthLabel = SHORT_MONTHS_NOMINATIVE_RU[monthIndex];
    if (monthLabel) {
      return `${monthLabel} ${year}`;
    }
  }

  const fullDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (fullDateMatch) {
    const year = fullDateMatch[1];
    const monthIndex = Number(fullDateMatch[2]) - 1;
    const day = Number(fullDateMatch[3]);
    const monthLabel = SHORT_MONTHS_GENITIVE_RU[monthIndex];
    if (monthLabel && day >= 1 && day <= 31) {
      return `${day} ${monthLabel} ${year}`;
    }
  }

  return trimmed;
}

/** Backend stores 1..10 half-star steps (1 = 0.5★, 10 = 5★). */
function formatStars(halfSteps: number): string {
  const stars = halfSteps / 2;
  return Number.isInteger(stars) ? `${stars}` : stars.toFixed(1);
}

interface StarRatingInputProps {
  id?: string;
  value: number | null;
  onChange: (next: number | null) => void;
  required?: boolean;
  invalid?: boolean;
}

function StarRatingInput({
  id,
  value,
  onChange,
  required = false,
  invalid = false,
}: StarRatingInputProps) {
  const [hoverValue, setHoverValue] = useState<number | null>(null);
  const displayValue = hoverValue ?? value ?? 0;

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label="Оценка от 0.5 до 5 звёзд"
      aria-required={required}
      aria-invalid={invalid}
      onMouseLeave={() => setHoverValue(null)}
      className={`w-full px-3 py-1.5 min-h-[38px] rounded-lg bg-[#0B0B0E] border transition-colors flex items-center justify-between gap-2 ${
        invalid
          ? 'border-[#EF4444]/75 focus-within:border-[#EF4444]'
          : 'border-white/12 focus-within:border-[#D4A853]'
      }`}
    >
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const fullStep = starIndex * 2;
          const halfStep = fullStep - 1;
          const fillState =
            displayValue >= fullStep ? 'full' : displayValue >= halfStep ? 'half' : 'empty';
          const isHoveredTarget = hoverValue === halfStep || hoverValue === fullStep;
          const isHoveredTrail = hoverValue !== null && displayValue >= halfStep && !isHoveredTarget;

          return (
            <div
              key={starIndex}
              className={`relative w-6 h-6 shrink-0 transition-transform duration-150 ease-out ${
                isHoveredTarget
                  ? 'scale-125 -translate-y-0.5 drop-shadow-[0_0_8px_rgba(212,168,83,0.65)]'
                  : isHoveredTrail
                    ? 'scale-110 drop-shadow-[0_0_4px_rgba(212,168,83,0.3)]'
                    : 'scale-100'
              }`}
            >
              {/* Base empty star */}
              <Star
                aria-hidden="true"
                className="w-6 h-6 text-white/20 transition-colors duration-150"
              />

              {/* Filled gold overlay (0%, 50%, or 100%) */}
              <span
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 overflow-hidden pointer-events-none transition-all duration-150 ease-out ${
                  fillState === 'full' ? 'w-full' : fillState === 'half' ? 'w-1/2' : 'w-0'
                }`}
              >
                <Star className="w-6 h-6 shrink-0 text-[#D4A853] fill-[#D4A853]" />
              </span>

              {/* Left half-star interactive hit target */}
              <button
                type="button"
                role="radio"
                aria-checked={value === halfStep}
                aria-label={`${formatStars(halfStep)} из 5 звёзд`}
                onMouseEnter={() => setHoverValue(halfStep)}
                onFocus={() => setHoverValue(halfStep)}
                onBlur={() => setHoverValue(null)}
                onClick={() => onChange(required ? halfStep : value === halfStep ? null : halfStep)}
                className="absolute inset-y-0 left-0 w-1/2 cursor-pointer focus:outline-none"
              />

              {/* Right full-star interactive hit target */}
              <button
                type="button"
                role="radio"
                aria-checked={value === fullStep}
                aria-label={`${formatStars(fullStep)} из 5 звёзд`}
                onMouseEnter={() => setHoverValue(fullStep)}
                onFocus={() => setHoverValue(fullStep)}
                onBlur={() => setHoverValue(null)}
                onClick={() => onChange(required ? fullStep : value === fullStep ? null : fullStep)}
                className="absolute inset-y-0 right-0 w-1/2 cursor-pointer focus:outline-none"
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className={`font-mono text-xs tabular-nums transition-colors duration-150 ${
            displayValue > 0
              ? 'font-semibold text-[#D4A853]'
              : invalid
                ? 'text-[#FCA5A5]'
                : 'text-[#68655F]'
          }`}
        >
          {displayValue > 0
            ? `${formatStars(displayValue)} / 5`
            : required
              ? 'Выберите оценку'
              : 'Без оценки'}
        </span>
        {!required && value !== null && (
          <button
            type="button"
            onClick={() => {
              setHoverValue(null);
              onChange(null);
            }}
            aria-label="Сбросить оценку"
            className="p-0.5 rounded text-[#68655F] hover:text-[#F5F3EE] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function StarRatingDisplay({
  rating,
  hideStarsOnMobile = false,
}: {
  rating: number;
  hideStarsOnMobile?: boolean;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5"
      aria-label={`Оценка ${formatStars(rating)} из 5`}
    >
      <span
        className={`${hideStarsOnMobile ? 'hidden sm:inline-flex' : 'inline-flex'} items-center gap-0.5`}
        aria-hidden="true"
      >
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const fullStep = starIndex * 2;
          const halfStep = fullStep - 1;
          const fillState =
            rating >= fullStep ? 'full' : rating >= halfStep ? 'half' : 'empty';
          return (
            <span key={starIndex} className="relative w-3.5 h-3.5 shrink-0">
              <Star className="w-3.5 h-3.5 text-white/15" />
              <span
                className={`absolute inset-y-0 left-0 overflow-hidden ${
                  fillState === 'full' ? 'w-full' : fillState === 'half' ? 'w-1/2' : 'w-0'
                }`}
              >
                <Star className="w-3.5 h-3.5 shrink-0 text-[#D4A853] fill-[#D4A853]" />
              </span>
            </span>
          );
        })}
      </span>
      <span className="font-mono text-xs font-semibold tabular-nums text-[#D4A853]">
        {formatStars(rating)}/5
      </span>
    </span>
  );
}

const QUICK_ADD_STATUS_KEYS: WatchStatus[] = ['watched', 'watching', 'plan_to_watch'];

interface QuickAddToListMenuProps {
  titleName: string;
  currentOwnStatus: WatchStatus | null;
  isPending: boolean;
  pendingStatus: WatchStatus | null;
  onSelectStatus: (status: WatchStatus) => void;
  onPrimaryClick?: () => void;
  mode?: 'add' | 'move';
  showListOptions?: boolean;
  lotStatus?: WatchedEntryDTO['lot_status'];
  isPromotingLot?: boolean;
  onPromoteLot?: () => void;
  fullWidth?: boolean;
  compactFullWidth?: boolean;
  isGame?: boolean;
  mediaDomain?: MediaDomain;
}

function QuickAddToListMenu({
  titleName,
  currentOwnStatus,
  isPending,
  pendingStatus,
  onSelectStatus,
  onPrimaryClick,
  mode = 'add',
  showListOptions = true,
  lotStatus,
  isPromotingLot = false,
  onPromoteLot,
  fullWidth = false,
  compactFullWidth = false,
  isGame = false,
  mediaDomain,
}: QuickAddToListMenuProps) {
  const resolvedDomain: MediaDomain = mediaDomain ?? (isGame ? 'game' : 'video');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isMoveMode = mode === 'move';
  const canPromoteLot = Boolean(onPromoteLot && lotStatus && lotStatus !== 'in_lots');
  const showMoveLabel = isMoveMode && !canPromoteLot;
  const isBusy = isPending || isPromotingLot;
  const buttonLabel = isPromotingLot
    ? lotStatus === 'winner'
      ? 'Возвращаем...'
      : 'Добавляем...'
    : isPending
      ? isMoveMode
        ? 'Переносим...'
        : 'Добавляем...'
      : showMoveLabel
        ? 'Перенести в'
        : 'Добавить в';

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!showListOptions && !canPromoteLot) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setOpen(false);
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className={`relative ${fullWidth || compactFullWidth ? 'w-full' : 'inline-block'}`}
    >
      <button
        type="button"
        disabled={isBusy}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={showMoveLabel ? `Перенести «${titleName}»` : `Добавить «${titleName}»`}
        onClick={() => {
          const supportsHover =
            typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches;
          if (onPrimaryClick && (!canPromoteLot || supportsHover)) {
            setOpen(false);
            onPrimaryClick();
          } else {
            setOpen((prev) => !prev);
          }
        }}
        className={`${
          fullWidth
            ? 'w-full justify-center py-2 px-3 text-xs rounded-lg'
            : compactFullWidth
              ? 'w-full justify-center px-2.5 py-1 text-[11px] rounded-md'
              : 'px-2.5 py-1 text-[11px] rounded-md'
        } inline-flex items-center gap-1.5 border border-[#D4A853]/45 bg-[#D4A853]/12 font-semibold text-[#D4A853] hover:bg-[#D4A853] hover:text-[#0B0B0E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/60 disabled:opacity-45 transition-colors duration-150 whitespace-nowrap cursor-pointer`}
      >
        {showMoveLabel ? (
          <ArrowRightLeft className={`${fullWidth ? 'w-3.5 h-3.5' : 'w-3 h-3'} shrink-0`} />
        ) : (
          <Plus className={`${fullWidth ? 'w-3.5 h-3.5' : 'w-3 h-3'} shrink-0`} />
        )}
        <span>{buttonLabel}</span>
        <ChevronDown
          className={`${fullWidth ? 'w-3.5 h-3.5' : 'w-3 h-3'} shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Upward popover with seamless hover bridge (pb-1.5) so cursor never drops hover */}
      <div
        role="menu"
        aria-label={`Выбор назначения для «${titleName}»`}
        className={`absolute ${
          fullWidth
            ? 'left-0 right-0'
            : compactFullWidth
              ? 'left-0 right-0 min-w-[180px] max-w-[calc(100vw-2rem)]'
              : 'left-0 sm:left-auto sm:right-0 w-48 sm:w-52 max-w-[calc(100vw-2rem)]'
        } bottom-full pb-1.5 z-50 transition-all duration-150 ease-out origin-bottom-left sm:origin-bottom-right ${
          open
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-1 pointer-events-none'
        }`}
      >
        <div className="rounded-lg border border-[#D4A853]/30 bg-[#141419]/98 backdrop-blur-md shadow-[0_14px_36px_rgba(0,0,0,0.8)] py-1">
          {showListOptions &&
            QUICK_ADD_STATUS_KEYS.map((statusKey) => {
              const Icon = getStatusIcon(statusKey);
              const isAlreadyHere = currentOwnStatus === statusKey;
              const isSavingThis = isPending && pendingStatus === statusKey;
              const label = getWatchStatusLabel(statusKey, resolvedDomain);
              return (
                <button
                  key={statusKey}
                  type="button"
                  role="menuitem"
                  disabled={isBusy || isAlreadyHere}
                  onClick={() => {
                    setOpen(false);
                    onSelectStatus(statusKey);
                  }}
                  className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                    isAlreadyHere
                      ? 'text-[#9A968E] bg-white/[0.03] cursor-default'
                      : 'text-[#F5F3EE] hover:bg-[#D4A853]/15 hover:text-[#D4A853] focus-visible:bg-[#D4A853]/15 focus-visible:text-[#D4A853] focus-visible:outline-none cursor-pointer disabled:opacity-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isAlreadyHere ? 'text-[#22C55E]' : 'text-[#D4A853]/80'
                      }`}
                    />
                    <span className="truncate">
                      {isSavingThis ? 'Сохраняем...' : label}
                    </span>
                  </span>
                  {isAlreadyHere && (
                    <Check
                      aria-label="Уже в этом разделе"
                      className="w-3.5 h-3.5 text-[#22C55E] shrink-0"
                    />
                  )}
                </button>
              );
            })}

          {canPromoteLot && onPromoteLot && (
            <>
              {showListOptions && <hr className="border-0 h-px bg-white/10 my-1" />}
              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => {
                  setOpen(false);
                  onPromoteLot();
                }}
                className="w-full px-3 py-2 text-left text-xs font-medium flex items-center gap-2 text-[#F5F3EE] hover:bg-[#D4A853]/15 hover:text-[#D4A853] focus-visible:bg-[#D4A853]/15 focus-visible:text-[#D4A853] focus-visible:outline-none transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {lotStatus === 'winner' ? (
                  <RotateCcw className="w-3.5 h-3.5 shrink-0 text-[#D4A853]/80" />
                ) : (
                  <Gavel className="w-3.5 h-3.5 shrink-0 text-[#D4A853]/80" />
                )}
                <span className="truncate">
                  {isPromotingLot
                    ? lotStatus === 'winner'
                      ? 'Возвращаем...'
                      : 'Добавляем...'
                    : lotStatus === 'winner'
                      ? 'Вернуть в лоты'
                      : 'Добавить лот'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function WatchedPage() {
  const { user, updateBalanceLocal } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [searchParams, setSearchParams] = useSearchParams();
  const [mediaDomain, setMediaDomain] = useState<MediaDomain>(() =>
    parseMediaDomainParam(searchParams.get('mode'))
  );
  const [isAlsoTab, setIsAlsoTab] = useState<boolean>(() => {
    const raw = searchParams.get('mode');
    return raw === 'also' || raw === 'watch_also';
  });
  const [showAlsoAddForm, setShowAlsoAddForm] = useState(false);
  const isGamesDomain = !isAlsoTab && mediaDomain === 'game';
  const isReadingDomain = !isAlsoTab && mediaDomain === 'reading';
  const [activeStatus, setActiveStatus] = useState<WatchStatus>(() =>
    parseWatchTabParam(searchParams.get('tab'))
  );
  const [exitingStatus, setExitingStatus] = useState<WatchStatus | null>(null);
  const [carouselAnimKey, setCarouselAnimKey] = useState(0);
  const carouselTimerRef = useRef<number | null>(null);
  const [selectedUserFilter, setSelectedUserFilter] = useState<'all' | number>('all');
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<TitleCategory | 'all'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [formTargetStatus, setFormTargetStatus] = useState<WatchStatus>(() =>
    parseWatchTabParam(searchParams.get('tab'))
  );
  const [movingEntry, setMovingEntry] = useState<WatchedEntryDTO | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<WatchedEntryDTO | null>(null);
  const [compactBackdropUrl, setCompactBackdropUrl] = useState<string | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<number | null>(null);
  const [editNotesDraft, setEditNotesDraft] = useState('');
  const [editRatingDraft, setEditRatingDraft] = useState<number | null>(null);
  const [editWatchedDateDraft, setEditWatchedDateDraft] = useState('');
  const [editIncludeWatchedDay, setEditIncludeWatchedDay] = useState(false);
  const [expandedCollectionIds, setExpandedCollectionIds] = useState<Set<number>>(() => new Set());
  const [collectionModalState, setCollectionModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    collection: WatchedCollectionDTO | null;
  }>({ open: false, mode: 'create', collection: null });
  const [quickAddModalState, setQuickAddModalState] = useState<{
    entry: WatchedEntryDTO;
    initialStatus: WatchStatus;
    existingEntry?: WatchedEntryDTO | null;
    allowStatusSelect?: boolean;
  } | null>(null);

  const [mascotEvent, setMascotEvent] = useState<WatchedMascotEvent | null>(null);
  const mascotEventSeqRef = useRef(0);
  const tabCountsPlanRef = useRef(0);
  const domainCollectionsRef = useRef<WatchedCollectionDTO[]>([]);
  const mediaDomainRef = useRef<MediaDomain>(mediaDomain);
  const isAlsoTabRef = useRef<boolean>(isAlsoTab);
  mediaDomainRef.current = mediaDomain;
  isAlsoTabRef.current = isAlsoTab;

  type WatchedMascotEventPayload =
    | { type: 'domain_changed'; domain: MediaDomain | 'also' }
    | { type: 'status_changed'; status: WatchStatus; domain: MediaDomain | 'also'; planCount: number }
    | { type: 'rating_selected'; rating: number; domain: MediaDomain | 'also'; titleName?: string }
    | {
        type: 'entry_completed';
        titleName: string;
        domain: MediaDomain | 'also';
        rating?: number | null;
        rewardCoins?: number;
      }
    | { type: 'progress_finale'; titleName: string; domain: MediaDomain | 'also'; label: string }
    | {
        type: 'review_saved';
        titleName: string;
        domain: MediaDomain | 'also';
        rating?: number | null;
        rewardCoins?: number;
      }
    | { type: 'review_threshold_reached'; domain: MediaDomain | 'also'; rewardSummary?: string }
    | {
        type: 'collection_expanded';
        collectionName: string;
        count: number;
        domain: MediaDomain | 'also';
      };

  const emitMascotEvent = useCallback((payload: WatchedMascotEventPayload) => {
    const seq = ++mascotEventSeqRef.current;
    setMascotEvent({ ...payload, seq });
  }, []);

  const toggleCollectionExpanded = useCallback(
    (collectionId: number) => {
      setExpandedCollectionIds((prev) => {
        const next = new Set(prev);
        if (next.has(collectionId)) {
          next.delete(collectionId);
        } else {
          next.add(collectionId);
          const col = domainCollectionsRef.current.find((c) => c.id === collectionId);
          if (col) {
            emitMascotEvent({
              type: 'collection_expanded',
              collectionName: col.name,
              count: col.entry_ids.length,
              domain: mediaDomainRef.current,
            });
          }
        }
        return next;
      });
    },
    [emitMascotEvent]
  );

  const switchWatchStatus = useCallback(
    (nextStatus: WatchStatus) => {
      if (nextStatus === activeStatus) return;
      if (carouselTimerRef.current !== null) {
        window.clearTimeout(carouselTimerRef.current);
      }
      setExitingStatus(activeStatus);
      setActiveStatus(nextStatus);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextStatus === 'watched') {
            next.delete('tab');
          } else {
            next.set('tab', nextStatus);
          }
          return next;
        },
        { replace: true }
      );
      setCarouselAnimKey((k) => k + 1);
      if (showAddForm && !movingEntry) {
        setFormTargetStatus(nextStatus);
      }
      emitMascotEvent({
        type: 'status_changed',
        status: nextStatus,
        domain: isAlsoTabRef.current ? 'also' : mediaDomainRef.current,
        planCount: tabCountsPlanRef.current,
      });
      carouselTimerRef.current = window.setTimeout(() => {
        setExitingStatus(null);
        carouselTimerRef.current = null;
      }, 420);
    },
    [activeStatus, emitMascotEvent, setSearchParams, showAddForm, movingEntry]
  );

  useEffect(() => {
    return () => {
      if (carouselTimerRef.current !== null) {
        window.clearTimeout(carouselTimerRef.current);
      }
    };
  }, []);

  // Unified title picker & add form state
  const [titleQuery, setTitleQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedSiteTitle, setSelectedSiteTitle] = useState<SiteCatalogTitleDTO | null>(null);
  const [selectedTmdbItem, setSelectedTmdbItem] = useState<TmdbSearchResultDTO | null>(null);
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResultDTO[]>([]);
  const [tmdbSearching, setTmdbSearching] = useState(false);
  const [tmdbError, setTmdbError] = useState<string | null>(null);
  const [tmdbHasSearched, setTmdbHasSearched] = useState(false);
  const tmdbReqSeqRef = useRef(0);
  const [selectedIgdbItem, setSelectedIgdbItem] = useState<IgdbSearchResultDTO | null>(null);
  const [igdbResults, setIgdbResults] = useState<IgdbSearchResultDTO[]>([]);
  const [igdbSearching, setIgdbSearching] = useState(false);
  const [igdbError, setIgdbError] = useState<string | null>(null);
  const [igdbHasSearched, setIgdbHasSearched] = useState(false);
  const igdbReqSeqRef = useRef(0);
  const [selectedMangaDexItem, setSelectedMangaDexItem] =
    useState<MangaDexSearchResultDTO | null>(null);
  const [mangadexResults, setMangadexResults] = useState<MangaDexSearchResultDTO[]>([]);
  const [mangadexSearching, setMangadexSearching] = useState(false);
  const [mangadexError, setMangadexError] = useState<string | null>(null);
  const [mangadexHasSearched, setMangadexHasSearched] = useState(false);
  const mangadexReqSeqRef = useRef(0);
  const [selectedComicVineItem, setSelectedComicVineItem] =
    useState<ComicVineSearchResultDTO | null>(null);
  const [comicvineResults, setComicvineResults] = useState<ComicVineSearchResultDTO[]>([]);
  const [comicvineSearching, setComicvineSearching] = useState(false);
  const [comicvineError, setComicvineError] = useState<string | null>(null);
  const [comicvineHasSearched, setComicvineHasSearched] = useState(false);
  const comicvineReqSeqRef = useRef(0);
  const titlePickerRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const addFormRef = useRef<HTMLFormElement | null>(null);
  const [category, setCategory] = useState<TitleCategory>(() => {
    const initialDomain = parseMediaDomainParam(searchParams.get('mode'));
    if (initialDomain === 'game') return 'game';
    if (initialDomain === 'reading') return 'manga';
    return 'movie';
  });
  const [manualSeasonsCount, setManualSeasonsCount] = useState('');
  const [manualEpisodesCount, setManualEpisodesCount] = useState('');
  const [watchedDate, setWatchedDate] = useState(getCurrentMonthIso);
  const [includeWatchedDay, setIncludeWatchedDay] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [ratingError, setRatingError] = useState(false);
  const [editRatingError, setEditRatingError] = useState(false);
  const [notes, setNotes] = useState('');

  const switchMediaDomain = useCallback(
    (nextDomain: MediaDomain) => {
      if (!isAlsoTab && nextDomain === mediaDomain) return;
      setIsAlsoTab(false);
      setShowAlsoAddForm(false);
      setMediaDomain(nextDomain);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextDomain === 'game') {
            next.set('mode', 'games');
          } else if (nextDomain === 'reading') {
            next.set('mode', 'reading');
          } else {
            next.delete('mode');
          }
          return next;
        },
        { replace: true }
      );
      setSearchText('');
      setCategoryFilter('all');
      setMovingEntry(null);
      setSelectedSiteTitle(null);
      setSelectedTmdbItem(null);
      setSelectedIgdbItem(null);
      setSelectedMangaDexItem(null);
      setSelectedComicVineItem(null);
      setTitleQuery('');
      setPickerOpen(false);
      setTmdbResults([]);
      setTmdbError(null);
      setTmdbHasSearched(false);
      setIgdbResults([]);
      setIgdbError(null);
      setIgdbHasSearched(false);
      setMangadexResults([]);
      setMangadexError(null);
      setMangadexHasSearched(false);
      setComicvineResults([]);
      setComicvineError(null);
      setComicvineHasSearched(false);
      setCategory(nextDomain === 'game' ? 'game' : nextDomain === 'reading' ? 'manga' : 'movie');
      setManualSeasonsCount('');
      setManualEpisodesCount('');
      emitMascotEvent({ type: 'domain_changed', domain: nextDomain });
    },
    [emitMascotEvent, isAlsoTab, mediaDomain, setSearchParams]
  );

  const switchToAlsoTab = useCallback(() => {
    if (isAlsoTab) return;
    setIsAlsoTab(true);
    setShowAddForm(false);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('mode', 'also');
        next.delete('tab');
        return next;
      },
      { replace: true }
    );
    emitMascotEvent({ type: 'domain_changed', domain: 'also' });
  }, [emitMascotEvent, isAlsoTab, setSearchParams]);

  const runTmdbSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
      setTmdbResults([]);
      setTmdbError(null);
      setTmdbHasSearched(false);
      setTmdbSearching(false);
      return;
    }
    const reqId = ++tmdbReqSeqRef.current;
    setTmdbSearching(true);
    setTmdbError(null);
    setTmdbHasSearched(true);
    try {
      const res = await api.searchTmdb(q);
      if (reqId !== tmdbReqSeqRef.current) return;
      setTmdbResults(res.results);
    } catch (err) {
      if (reqId !== tmdbReqSeqRef.current) return;
      setTmdbResults([]);
      setTmdbError(err instanceof ApiError ? err.detail : 'Ошибка поиска в TMDB.');
    } finally {
      if (reqId === tmdbReqSeqRef.current) {
        setTmdbSearching(false);
      }
    }
  }, []);

  const runIgdbSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
      setIgdbResults([]);
      setIgdbError(null);
      setIgdbHasSearched(false);
      setIgdbSearching(false);
      return;
    }
    const reqId = ++igdbReqSeqRef.current;
    setIgdbSearching(true);
    setIgdbError(null);
    setIgdbHasSearched(true);
    try {
      const res = await api.searchIgdb(q);
      if (reqId !== igdbReqSeqRef.current) return;
      setIgdbResults(res.results);
    } catch (err) {
      if (reqId !== igdbReqSeqRef.current) return;
      setIgdbResults([]);
      setIgdbError(err instanceof ApiError ? err.detail : 'Ошибка поиска в IGDB.');
    } finally {
      if (reqId === igdbReqSeqRef.current) {
        setIgdbSearching(false);
      }
    }
  }, []);

  const runMangaDexSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
      setMangadexResults([]);
      setMangadexError(null);
      setMangadexHasSearched(false);
      setMangadexSearching(false);
      return;
    }
    const reqId = ++mangadexReqSeqRef.current;
    setMangadexSearching(true);
    setMangadexError(null);
    setMangadexHasSearched(true);
    try {
      const res = await api.searchMangaDex(q);
      if (reqId !== mangadexReqSeqRef.current) return;
      setMangadexResults(res.results);
    } catch (err) {
      if (reqId !== mangadexReqSeqRef.current) return;
      setMangadexResults([]);
      setMangadexError(err instanceof ApiError ? err.detail : 'Ошибка поиска в MangaDex.');
    } finally {
      if (reqId === mangadexReqSeqRef.current) {
        setMangadexSearching(false);
      }
    }
  }, []);

  const runComicVineSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
      setComicvineResults([]);
      setComicvineError(null);
      setComicvineHasSearched(false);
      setComicvineSearching(false);
      return;
    }
    const reqId = ++comicvineReqSeqRef.current;
    setComicvineSearching(true);
    setComicvineError(null);
    setComicvineHasSearched(true);
    try {
      const res = await api.searchComicVine(q);
      if (reqId !== comicvineReqSeqRef.current) return;
      setComicvineResults(res.results);
    } catch (err) {
      if (reqId !== comicvineReqSeqRef.current) return;
      setComicvineResults([]);
      setComicvineError(err instanceof ApiError ? err.detail : 'Ошибка поиска в Comic Vine.');
    } finally {
      if (reqId === comicvineReqSeqRef.current) {
        setComicvineSearching(false);
      }
    }
  }, []);

  const runReadingSearch = useCallback(
    async (rawQuery: string) => {
      await Promise.allSettled([runMangaDexSearch(rawQuery), runComicVineSearch(rawQuery)]);
    },
    [runMangaDexSearch, runComicVineSearch]
  );

  const hasSelectedExternalOrSite = Boolean(
    selectedSiteTitle ||
      selectedTmdbItem ||
      selectedIgdbItem ||
      selectedMangaDexItem ||
      selectedComicVineItem
  );

  useEffect(() => {
    if (!showAddForm || hasSelectedExternalOrSite) {
      return;
    }
    const q = titleQuery.trim();
    if (q.length < 2) {
      tmdbReqSeqRef.current += 1;
      igdbReqSeqRef.current += 1;
      mangadexReqSeqRef.current += 1;
      comicvineReqSeqRef.current += 1;
      setTmdbResults([]);
      setTmdbError(null);
      setTmdbHasSearched(false);
      setTmdbSearching(false);
      setIgdbResults([]);
      setIgdbError(null);
      setIgdbHasSearched(false);
      setIgdbSearching(false);
      setMangadexResults([]);
      setMangadexError(null);
      setMangadexHasSearched(false);
      setMangadexSearching(false);
      setComicvineResults([]);
      setComicvineError(null);
      setComicvineHasSearched(false);
      setComicvineSearching(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (isGamesDomain) {
        void runIgdbSearch(q);
      } else if (isReadingDomain) {
        void runReadingSearch(q);
      } else {
        void runTmdbSearch(q);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [
    showAddForm,
    hasSelectedExternalOrSite,
    titleQuery,
    isGamesDomain,
    isReadingDomain,
    runTmdbSearch,
    runIgdbSearch,
    runReadingSearch,
  ]);

  // Close unified title picker dropdown on outside click
  useEffect(() => {
    if (!pickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (titlePickerRef.current && !titlePickerRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [pickerOpen]);

  const isViewingAll = selectedUserFilter === 'all';
  const isViewingOwnList = !isViewingAll && user?.id === selectedUserFilter;

  const watchedUsersQuery = useQuery({
    queryKey: ['watched-users'],
    queryFn: api.listWatchedUsers,
  });

  const rewardStatusQuery = useQuery({
    queryKey: ['watched-reward-status'],
    queryFn: api.getWatchedRewardStatus,
  });

  const lastBackfillToastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const data = rewardStatusQuery.data;
    if (!data || !data.newly_awarded_coins || data.newly_awarded_coins <= 0) return;

    const toastKey = `${data.newly_awarded_coins}:${data.newly_awarded_reviews ?? 0}:${data.total_coins_earned}:${data.coins_balance ?? ''}`;
    if (lastBackfillToastKeyRef.current === toastKey) return;
    lastBackfillToastKeyRef.current = toastKey;

    if (typeof data.coins_balance === 'number') {
      updateBalanceLocal(data.coins_balance);
    }
    queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
    queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
    notify(
      `За ранее написанные отзывы (${data.newly_awarded_reviews ?? 1}) начислено +${data.newly_awarded_coins} Е!`,
      'success'
    );
    queryClient.setQueryData<WatchedReviewRewardProgressDTO>(
      ['watched-reward-status'],
      (prev) => (prev ? { ...prev, newly_awarded_coins: 0, newly_awarded_reviews: 0 } : prev)
    );
  }, [
    rewardStatusQuery.data,
    updateBalanceLocal,
    queryClient,
    notify,
  ]);

  const watchedQuery = useQuery({
    queryKey: ['watched', 'all-statuses', selectedUserFilter],
    queryFn: () =>
      api.listWatched(selectedUserFilter === 'all' ? undefined : selectedUserFilter),
  });

  const allWatchedForDomainCountsQuery = useQuery({
    queryKey: ['watched', 'all-for-domain-counts'],
    queryFn: () => api.listWatched(),
    enabled: !isViewingAll,
  });

  const myAllWatchedQuery = useQuery({
    queryKey: ['watched', 'my-all', user?.id],
    queryFn: () => api.listWatched(user?.id),
    enabled: Boolean(user?.id) && !isViewingOwnList && !isViewingAll,
  });

  const siteTitlesQuery = useQuery({
    queryKey: ['site-titles'],
    queryFn: () => api.listSiteTitles(),
    refetchOnMount: 'always',
  });

  const watchedCollectionsQuery = useQuery({
    queryKey: ['watched-collections', mediaDomain],
    queryFn: () => api.listWatchedCollections(undefined, mediaDomain),
  });

  const watchRecommendationsQuery = useQuery({
    queryKey: ['watch-recommendations'],
    queryFn: () => api.listWatchRecommendations(),
  });

  const reviewsQuery = useQuery({
    queryKey: ['watched-reviews', selectedEntry?.id],
    queryFn: () => api.listWatchedReviews(selectedEntry!.id),
    enabled: Boolean(selectedEntry),
  });

  const closeSelectedEntry = useCallback(() => setSelectedEntry(null), []);
  const detailBackdropClose = useBackdropClose(closeSelectedEntry);

  useBodyScrollLock(Boolean(selectedEntry));
  useModalBackNavigation(Boolean(selectedEntry), closeSelectedEntry);

  // Reset inline note/review editor when switching or closing the modal
  useEffect(() => {
    setEditingEntryId(null);
    setEditNotesDraft('');
    setEditRatingDraft(null);
  }, [selectedEntry?.id]);

  // Close expanded card modal on Escape (only when no nested modal is stacked above it)
  useEffect(() => {
    if (!selectedEntry || quickAddModalState || collectionModalState.open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedEntry(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEntry, quickAddModalState, collectionModalState.open]);

  const domainWatchedData = useMemo(
    () => (watchedQuery.data ?? []).filter((e) => getMediaDomainForEntry(e.category, e.title) === mediaDomain),
    [watchedQuery.data, mediaDomain]
  );

  const allDomainWatchedEntries = useMemo(() => {
    const raw = isViewingAll
      ? (watchedQuery.data ?? [])
      : (allWatchedForDomainCountsQuery.data ?? watchedQuery.data ?? []);
    return raw.filter((e) => getMediaDomainForEntry(e.category, e.title) === mediaDomain);
  }, [isViewingAll, watchedQuery.data, allWatchedForDomainCountsQuery.data, mediaDomain]);

  const domainCollections = useMemo(
    () => watchedCollectionsQuery.data ?? [],
    [watchedCollectionsQuery.data]
  );

  const collectionByEntryId = useMemo(() => {
    const map = new Map<number, WatchedCollectionDTO>();
    for (const col of domainCollections) {
      for (const entryId of col.entry_ids) {
        map.set(entryId, col);
      }
    }
    return map;
  }, [domainCollections]);

  const myDomainEntries = useMemo(() => {
    if (!user?.id) return [];
    if (isViewingOwnList || isViewingAll) {
      return domainWatchedData.filter((e) => e.added_by_user_id === user.id);
    }
    return (myAllWatchedQuery.data ?? []).filter(
      (e) => getMediaDomainForEntry(e.category, e.title) === mediaDomain
    );
  }, [user?.id, isViewingOwnList, isViewingAll, domainWatchedData, myAllWatchedQuery.data, mediaDomain]);

  const modalAvailableEntries = useMemo(() => {
    const source =
      collectionModalState.mode === 'edit' && collectionModalState.collection
        ? collectionModalState.collection.user_id === user?.id
          ? myDomainEntries
          : allDomainWatchedEntries.filter(
              (e) => e.added_by_user_id === collectionModalState.collection!.user_id
            )
        : myDomainEntries;
    return source.filter((e) => e.watch_status === 'watched');
  }, [collectionModalState, user?.id, myDomainEntries, allDomainWatchedEntries]);

  const domainCountsByUser = useMemo(() => {
    const map = new Map<number, { watched: number; watching: number; plan_to_watch: number }>();
    for (const item of allDomainWatchedEntries) {
      let bucket = map.get(item.added_by_user_id);
      if (!bucket) {
        bucket = { watched: 0, watching: 0, plan_to_watch: 0 };
        map.set(item.added_by_user_id, bucket);
      }
      if (item.watch_status === 'watching') {
        bucket.watching += 1;
      } else if (item.watch_status === 'plan_to_watch') {
        bucket.plan_to_watch += 1;
      } else {
        bucket.watched += 1;
      }
    }
    return map;
  }, [allDomainWatchedEntries]);

  const getUserStatusCount = useCallback(
    (u: WatchedUserSummaryDTO, status: WatchStatus) => {
      const bucket = domainCountsByUser.get(u.id);
      if (!bucket) return 0;
      if (status === 'watching') return bucket.watching;
      if (status === 'plan_to_watch') return bucket.plan_to_watch;
      return bucket.watched;
    },
    [domainCountsByUser]
  );

  const selectedUser = useMemo(
    () =>
      selectedUserFilter === 'all'
        ? null
        : ((watchedUsersQuery.data ?? []).find((u) => u.id === selectedUserFilter) ?? null),
    [watchedUsersQuery.data, selectedUserFilter]
  );

  const tabCounts = useMemo(() => {
    const targetUserId = selectedUserFilter === 'all' ? user?.id : selectedUserFilter;
    if (!targetUserId) {
      return { watched: 0, watching: 0, plan_to_watch: 0 };
    }
    const bucket = domainCountsByUser.get(targetUserId);
    if (bucket) return bucket;
    return {
      watched: domainWatchedData.filter(
        (e) => e.added_by_user_id === targetUserId && e.watch_status === 'watched'
      ).length,
      watching: domainWatchedData.filter(
        (e) => e.added_by_user_id === targetUserId && e.watch_status === 'watching'
      ).length,
      plan_to_watch: domainWatchedData.filter(
        (e) => e.added_by_user_id === targetUserId && e.watch_status === 'plan_to_watch'
      ).length,
    };
  }, [selectedUserFilter, user?.id, domainCountsByUser, domainWatchedData]);

  tabCountsPlanRef.current = tabCounts.plan_to_watch;
  domainCollectionsRef.current = domainCollections;

  const totalAllActiveStatusCount = useMemo(
    () =>
      allDomainWatchedEntries.filter((e) => {
        const key: WatchStatus =
          e.watch_status === 'watching' || e.watch_status === 'plan_to_watch'
            ? e.watch_status
            : 'watched';
        return key === activeStatus;
      }).length,
    [allDomainWatchedEntries, activeStatus]
  );

  const entriesByStatus = useMemo(() => {
    const grouped: Record<WatchStatus, WatchedEntryDTO[]> = {
      watched: [],
      watching: [],
      plan_to_watch: [],
    };
    for (const item of domainWatchedData) {
      const key: WatchStatus =
        item.watch_status === 'watching' || item.watch_status === 'plan_to_watch'
          ? item.watch_status
          : 'watched';
      grouped[key].push(item);
    }
    return grouped;
  }, [domainWatchedData]);

  // Track current logged-in user's existing entry & watch status per title across all 3 categories
  const myEntryLookup = useMemo(() => {
    const byTitleId = new Map<number, WatchedEntryDTO>();
    const byName = new Map<string, WatchedEntryDTO>();
    const source =
      isViewingOwnList || isViewingAll
        ? domainWatchedData.filter((e) => e.added_by_user_id === user?.id)
        : (myAllWatchedQuery.data ?? []).filter(
            (e) => getMediaDomainForEntry(e.category, e.title) === mediaDomain
          );

    for (const item of source) {
      if (item.title_id) {
        byTitleId.set(item.title_id, item);
      }
      byName.set(item.name.trim().toLowerCase(), item);
    }
    return { byTitleId, byName };
  }, [isViewingOwnList, isViewingAll, domainWatchedData, myAllWatchedQuery.data, user?.id, mediaDomain]);

  const getMyEntryForEntry = useCallback(
    (entry: WatchedEntryDTO): WatchedEntryDTO | null => {
      if (entry.title_id && myEntryLookup.byTitleId.has(entry.title_id)) {
        return myEntryLookup.byTitleId.get(entry.title_id) ?? null;
      }
      return myEntryLookup.byName.get(entry.name.trim().toLowerCase()) ?? null;
    },
    [myEntryLookup]
  );

  const getMyStatusForEntry = useCallback(
    (entry: WatchedEntryDTO): WatchStatus | null => {
      const own = getMyEntryForEntry(entry);
      if (!own) return null;
      return own.watch_status === 'watching' || own.watch_status === 'plan_to_watch'
        ? own.watch_status
        : 'watched';
    },
    [getMyEntryForEntry]
  );

  // Collect all titles the current logged-in user already has in ANY of the 3 categories on Watched page
  const myAnyListIds = useMemo(() => {
    const titleIds = new Set<number>();
    const tmdbIds = new Set<number>();
    const igdbIds = new Set<number>();
    const mangadexIds = new Set<string>();
    const comicvineIds = new Set<number>();
    const source =
      isViewingOwnList || isViewingAll
        ? domainWatchedData.filter((e) => e.added_by_user_id === user?.id)
        : (myAllWatchedQuery.data ?? []).filter(
            (e) => getMediaDomainForEntry(e.category, e.title) === mediaDomain
          );

    for (const item of source) {
      if (item.title_id) titleIds.add(item.title_id);
      if (item.title?.tmdb_id) tmdbIds.add(item.title.tmdb_id);
      if (item.title?.igdb_id) igdbIds.add(item.title.igdb_id);
      if (item.title?.mangadex_id) mangadexIds.add(item.title.mangadex_id);
      if (item.title?.comicvine_id) comicvineIds.add(item.title.comicvine_id);
    }
    return { titleIds, tmdbIds, igdbIds, mangadexIds, comicvineIds };
  }, [isViewingOwnList, isViewingAll, domainWatchedData, myAllWatchedQuery.data, user?.id, mediaDomain]);

  const isSiteTitleInMyAnyList = useCallback(
    (item: SiteCatalogTitleDTO): boolean => {
      if (myAnyListIds.titleIds.has(item.id)) return true;
      if (item.title.tmdb_id && myAnyListIds.tmdbIds.has(item.title.tmdb_id)) return true;
      if (item.title.igdb_id && myAnyListIds.igdbIds.has(item.title.igdb_id)) return true;
      if (item.title.mangadex_id && myAnyListIds.mangadexIds.has(item.title.mangadex_id)) return true;
      if (item.title.comicvine_id && myAnyListIds.comicvineIds.has(item.title.comicvine_id)) return true;
      return false;
    },
    [myAnyListIds]
  );

  const siteTitles = siteTitlesQuery.data ?? [];
  const domainSiteTitles = useMemo(
    () => siteTitles.filter((item) => getMediaDomainForEntry(item.category, item.title) === mediaDomain),
    [siteTitles, mediaDomain]
  );
  const trimmedTitleQuery = titleQuery.trim();
  const normalizedTitleQuery = trimmedTitleQuery.toLowerCase();

  // Unified site catalog list on empty focus (exclude titles already in ANY of user's 3 lists)
  const siteCatalogForPicker = useMemo(() => {
    const statusRank = { in_lots: 0, winner: 1, none: 2 } as const;
    return domainSiteTitles
      .filter((item) => !isSiteTitleInMyAnyList(item))
      .sort((a, b) => {
        if (statusRank[a.lot_status] !== statusRank[b.lot_status]) {
          return statusRank[a.lot_status] - statusRank[b.lot_status];
        }
        if (b.coins_total !== a.coins_total) return b.coins_total - a.coins_total;
        return b.id - a.id;
      });
  }, [domainSiteTitles, isSiteTitleInMyAnyList]);

  // When typing: search across site catalog titles NOT already in ANY of user's 3 lists
  const matchingSiteTitles = useMemo(() => {
    if (!normalizedTitleQuery) return [];
    const matches = domainSiteTitles.filter(
      (item) =>
        !isSiteTitleInMyAnyList(item) &&
        (item.title.name.toLowerCase().includes(normalizedTitleQuery) ||
          (item.title.original_name ?? '').toLowerCase().includes(normalizedTitleQuery))
    );
    const statusRank = { in_lots: 0, winner: 1, none: 2 } as const;
    return matches.sort((a, b) => {
      const aStarts = a.title.name.toLowerCase().startsWith(normalizedTitleQuery) ? 0 : 1;
      const bStarts = b.title.name.toLowerCase().startsWith(normalizedTitleQuery) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      if (statusRank[a.lot_status] !== statusRank[b.lot_status]) {
        return statusRank[a.lot_status] - statusRank[b.lot_status];
      }
      return b.id - a.id;
    });
  }, [domainSiteTitles, normalizedTitleQuery, isSiteTitleInMyAnyList]);

  // Deduplicate TMDB / IGDB results already shown in the matching site catalog section above
  const matchedCatalogTmdbIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of matchingSiteTitles) {
      if (item.title.tmdb_id) {
        ids.add(item.title.tmdb_id);
      }
    }
    return ids;
  }, [matchingSiteTitles]);

  const filteredTmdbResults = useMemo(
    () => tmdbResults.filter((item) => !matchedCatalogTmdbIds.has(item.tmdb_id)),
    [tmdbResults, matchedCatalogTmdbIds]
  );

  const matchedCatalogIgdbIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of matchingSiteTitles) {
      if (item.title.igdb_id) {
        ids.add(item.title.igdb_id);
      }
    }
    return ids;
  }, [matchingSiteTitles]);

  const filteredIgdbResults = useMemo(
    () => igdbResults.filter((item) => !matchedCatalogIgdbIds.has(item.igdb_id)),
    [igdbResults, matchedCatalogIgdbIds]
  );

  const matchedCatalogMangaDexIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of matchingSiteTitles) {
      if (item.title.mangadex_id) {
        ids.add(item.title.mangadex_id);
      }
    }
    return ids;
  }, [matchingSiteTitles]);

  const filteredMangaDexResults = useMemo(
    () => mangadexResults.filter((item) => !matchedCatalogMangaDexIds.has(item.mangadex_id)),
    [mangadexResults, matchedCatalogMangaDexIds]
  );

  const matchedCatalogComicVineIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of matchingSiteTitles) {
      if (item.title.comicvine_id) {
        ids.add(item.title.comicvine_id);
      }
    }
    return ids;
  }, [matchingSiteTitles]);

  const filteredComicVineResults = useMemo(
    () => comicvineResults.filter((item) => !matchedCatalogComicVineIds.has(item.comicvine_id)),
    [comicvineResults, matchedCatalogComicVineIds]
  );

  const resetFormState = useCallback(() => {
    setMovingEntry(null);
    setTitleQuery('');
    setPickerOpen(false);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setTmdbResults([]);
    setTmdbError(null);
    setTmdbHasSearched(false);
    setIgdbResults([]);
    setIgdbError(null);
    setIgdbHasSearched(false);
    setMangadexResults([]);
    setMangadexError(null);
    setMangadexHasSearched(false);
    setComicvineResults([]);
    setComicvineError(null);
    setComicvineHasSearched(false);
    setRating(null);
    setRatingError(false);
    setNotes('');
    setCategory(isGamesDomain ? 'game' : isReadingDomain ? 'manga' : 'movie');
    setManualSeasonsCount('');
    setManualEpisodesCount('');
    setWatchedDate(getCurrentMonthIso());
    setIncludeWatchedDay(false);
    setShowAddForm(false);
  }, [isGamesDomain, isReadingDomain]);

  const createMutation = useMutation({
    mutationFn: api.createWatched,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      queryClient.invalidateQueries({ queryKey: ['watched-users'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'], refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      void queryClient.refetchQueries({ queryKey: ['site-titles'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reward-status'] });
      if (created.reward && created.reward.coins_awarded > 0) {
        updateBalanceLocal(created.reward.coins_balance);
        queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
        queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
      }
      if (!isViewingAll && user?.id) {
        setSelectedUserFilter(user.id);
      }
      switchWatchStatus(created.watch_status);
      resetFormState();
      const createdDomain = getMediaDomainForEntry(created.category, created.title);
      if (created.watch_status === 'watched') {
        emitMascotEvent({
          type: 'entry_completed',
          titleName: created.name,
          domain: createdDomain,
          rating: created.rating,
          rewardCoins: created.reward?.coins_awarded,
        });
      }
      const isFeminine = createdDomain === 'game' || created.category === 'manga';
      const baseMsg = `«${created.name}» ${isFeminine ? 'добавлена' : 'добавлен'} в список «${getWatchStatusLabel(created.watch_status, createdDomain)}».`;
      notify(formatWatchedRewardToast(baseMsg, created.reward), 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось сохранить запись.', 'error');
    },
  });

  const moveStatusMutation = useMutation({
    mutationFn: (vars: {
      entryId: number;
      payload: {
        watch_status: WatchStatus;
        category?: TitleCategory;
        watched_date?: string;
        rating?: number | null;
        notes?: string | null;
      };
      switchTab?: boolean;
      fromForm?: boolean;
    }) => api.updateWatched(vars.entryId, vars.payload),
    onSuccess: (updated, vars) => {
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      queryClient.invalidateQueries({ queryKey: ['watched-users'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['watched-collections'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'], refetchType: 'all' });
      void queryClient.refetchQueries({ queryKey: ['site-titles'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reward-status'] });
      if (updated.reward && updated.reward.coins_awarded > 0) {
        updateBalanceLocal(updated.reward.coins_balance);
        queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
        queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
      }

      if (vars.fromForm) {
        resetFormState();
      }
      if (vars.switchTab) {
        switchWatchStatus(updated.watch_status);
      }
      setSelectedEntry((prev) => (prev && prev.id === updated.id ? updated : prev));
      const updatedDomain = getMediaDomainForEntry(updated.category, updated.title);
      if (updated.watch_status === 'watched') {
        emitMascotEvent({
          type: 'entry_completed',
          titleName: updated.name,
          domain: updatedDomain,
          rating: updated.rating,
          rewardCoins: updated.reward?.coins_awarded,
        });
      }
      const isFeminine = updatedDomain === 'game' || updated.category === 'manga';
      const baseMsg = `«${updated.name}» ${isFeminine ? 'перенесена' : 'перенесён'} в «${getWatchStatusLabel(updated.watch_status, updatedDomain)}».`;
      notify(formatWatchedRewardToast(baseMsg, updated.reward), 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось перенести тайтл.', 'error');
    },
  });

  const startEditingEntryNotes = (target: WatchedEntryDTO) => {
    setEditingEntryId(target.id);
    setEditNotesDraft(target.notes ?? '');
    setEditRatingDraft(target.rating ?? null);
    setEditRatingError(false);
    const initialDate = target.watched_date || getCurrentMonthIso();
    setEditWatchedDateDraft(initialDate);
    setEditIncludeWatchedDay(/^\d{4}-\d{2}-\d{2}$/.test(initialDate));
  };

  const cancelEditingEntryNotes = () => {
    setEditingEntryId(null);
    setEditNotesDraft('');
    setEditRatingDraft(null);
    setEditRatingError(false);
    setEditWatchedDateDraft('');
    setEditIncludeWatchedDay(false);
  };

  const updateNotesMutation = useMutation({
    mutationFn: (vars: {
      entryId: number;
      notes: string | null;
      rating?: number | null;
      watched_date?: string;
      isReview: boolean;
    }) =>
      api.updateWatched(vars.entryId, {
        notes: vars.notes,
        ...(vars.isReview
          ? {
              ...(vars.rating !== undefined ? { rating: vars.rating } : {}),
              ...(vars.watched_date ? { watched_date: vars.watched_date } : {}),
            }
          : {}),
      }),
    onSuccess: (updated, vars) => {
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      queryClient.invalidateQueries({ queryKey: ['watched-users'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reward-status'] });
      if (updated.reward && updated.reward.coins_awarded > 0) {
        updateBalanceLocal(updated.reward.coins_balance);
        queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
        queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
      }
      setSelectedEntry((prev) => (prev && prev.id === updated.id ? updated : prev));
      cancelEditingEntryNotes();
      if (vars.isReview) {
        emitMascotEvent({
          type: 'review_saved',
          titleName: updated.name,
          domain: getMediaDomainForEntry(updated.category, updated.title),
          rating: updated.rating,
          rewardCoins: updated.reward?.coins_awarded,
        });
      }
      const baseMsg = vars.isReview ? 'Отзыв сохранён.' : 'Заметка сохранена.';
      notify(formatWatchedRewardToast(baseMsg, updated.reward), 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось сохранить изменения.', 'error');
    },
  });

  const updateProgressMutation = useMutation({
    mutationFn: (vars: {
      entryId: number;
      watched_season: number;
      watched_episode: number;
    }) =>
      api.updateWatched(vars.entryId, {
        watched_season: vars.watched_season,
        watched_episode: vars.watched_episode,
      }),
    onMutate: async (vars) => {
      const listKey = ['watched', 'all-statuses', selectedUserFilter] as const;
      await queryClient.cancelQueries({ queryKey: listKey });
      const previousList = queryClient.getQueryData<WatchedEntryDTO[]>(listKey);
      const previousSelected = selectedEntry;

      queryClient.setQueryData<WatchedEntryDTO[]>(listKey, (old) =>
        old?.map((item) =>
          item.id === vars.entryId
            ? {
                ...item,
                watched_season: vars.watched_season,
                watched_episode: vars.watched_episode,
              }
            : item
        )
      );
      setSelectedEntry((prev) =>
        prev && prev.id === vars.entryId
          ? {
              ...prev,
              watched_season: vars.watched_season,
              watched_episode: vars.watched_episode,
            }
          : prev
      );

      return { listKey, previousList, previousSelected };
    },
    onSuccess: (updated, vars) => {
      queryClient.setQueriesData<WatchedEntryDTO[]>(
        { queryKey: ['watched'] },
        (old) => (Array.isArray(old) ? old.map((item) => (item.id === updated.id ? updated : item)) : old)
      );
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      setSelectedEntry((prev) => (prev && prev.id === updated.id ? updated : prev));
      const updatedDomain = getMediaDomainForEntry(updated.category, updated.title);
      if (
        updatedDomain === 'video' &&
        isLastEpisodeMarked(updated.title?.seasons, vars.watched_season, vars.watched_episode)
      ) {
        emitMascotEvent({
          type: 'progress_finale',
          titleName: updated.name,
          domain: updatedDomain,
          label: `S${vars.watched_season}E${vars.watched_episode}`,
        });
      } else if (
        updatedDomain === 'reading' &&
        isLastReadingUnitMarked(
          updated.category,
          vars.watched_episode,
          updated.title?.last_chapter,
          updated.title?.total_issues
        )
      ) {
        emitMascotEvent({
          type: 'progress_finale',
          titleName: updated.name,
          domain: updatedDomain,
          label:
            updated.category === 'comic'
              ? `Выпуск #${vars.watched_episode}`
              : `Глава ${vars.watched_episode}`,
        });
      }
    },
    onError: (err, _vars, context) => {
      if (context?.previousList) {
        queryClient.setQueryData(context.listKey, context.previousList);
      }
      if (context?.previousSelected) {
        setSelectedEntry(context.previousSelected);
      }
      notify(err instanceof ApiError ? err.detail : 'Не удалось сохранить прогресс просмотра.', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteWatched,
    onSuccess: (_data, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      queryClient.invalidateQueries({ queryKey: ['watched-users'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['watched-collections'] });
      if (selectedEntry?.id === deletedId) {
        setSelectedEntry(null);
      }
      if (movingEntry?.id === deletedId) {
        resetFormState();
      }
      notify('Запись удалена.', 'info');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить запись.', 'error');
    },
  });

  const createCollectionMutation = useMutation({
    mutationFn: api.createWatchedCollection,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['watched-collections'] });
      setCollectionModalState({ open: false, mode: 'create', collection: null });
      notify(`Коллекция «${created.name}» создана.`, 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось создать коллекцию.', 'error');
    },
  });

  const updateCollectionMutation = useMutation({
    mutationFn: (vars: {
      collectionId: number;
      payload: {
        name?: string;
        rating?: number | null;
        notes?: string | null;
        sort_order?: WatchedCollectionSortOrder;
        entry_ids?: number[];
      };
    }) => api.updateWatchedCollection(vars.collectionId, vars.payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['watched-collections'] });
      setCollectionModalState((prev) =>
        prev.open && prev.collection?.id === updated.id
          ? { open: false, mode: 'create', collection: null }
          : prev
      );
      notify(`Коллекция «${updated.name}» обновлена.`, 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось обновить коллекцию.', 'error');
    },
  });

  const deleteCollectionMutation = useMutation({
    mutationFn: api.deleteWatchedCollection,
    onSuccess: (_data, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['watched-collections'] });
      setExpandedCollectionIds((prev) => {
        if (!prev.has(deletedId)) return prev;
        const next = new Set(prev);
        next.delete(deletedId);
        return next;
      });
      setCollectionModalState({ open: false, mode: 'create', collection: null });
      notify('Коллекция удалена. Все тайтлы остались в списке.', 'info');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить коллекцию.', 'error');
    },
  });

  const handleSaveCollectionModal = async (payload: {
    id?: number;
    name: string;
    rating: number | null;
    notes: string | null;
    sort_order: WatchedCollectionSortOrder;
    entry_ids: number[];
  }) => {
    try {
      if (payload.id) {
        await updateCollectionMutation.mutateAsync({
          collectionId: payload.id,
          payload: {
            name: payload.name,
            rating: payload.rating,
            notes: payload.notes,
            sort_order: payload.sort_order,
            entry_ids: payload.entry_ids,
          },
        });
      } else {
        await createCollectionMutation.mutateAsync({
          name: payload.name,
          media_domain: mediaDomain,
          rating: payload.rating,
          notes: payload.notes,
          sort_order: payload.sort_order,
          entry_ids: payload.entry_ids,
        });
      }
    } catch {
      // Error toast is handled by mutation onError
    }
  };

  const handleQuickSaveCollectionReview = useCallback(
    async (collectionId: number, payload: { rating: number | null; notes: string | null }) => {
      try {
        await updateCollectionMutation.mutateAsync({
          collectionId,
          payload,
        });
        return true;
      } catch {
        // Error toast is handled by mutation onError
        return false;
      }
    },
    [updateCollectionMutation]
  );

  const handleDeleteCollection = async (collectionId: number) => {
    try {
      await deleteCollectionMutation.mutateAsync(collectionId);
    } catch {
      // Error toast is handled by mutation onError
    }
  };

  const promoteLotMutation = useMutation({
    mutationFn: api.promoteWatchedToLot,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'] });
      queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['current-auction'] });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['winners'] });
      setSelectedEntry((prev) => {
        if (!prev) return prev;
        if (prev.id === res.entry.id || (prev.title_id && prev.title_id === res.entry.title_id)) {
          return { ...prev, lot_status: 'in_lots' };
        }
        return prev;
      });
      notify(
        `«${res.catalog_item.title.name}» добавлен в лоты (${CATEGORY_LABELS[res.catalog_item.category]}).`,
        'success'
      );
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить лот.', 'error');
    },
  });

  const scrollToAddForm = () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        addFormRef.current?.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'start',
        });
      });
    });
  };

  const handleOpenAddFormForStatus = (status: WatchStatus) => {
    setMovingEntry(null);
    setFormTargetStatus(status);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setTitleQuery('');
    setPickerOpen(false);
    setTmdbResults([]);
    setTmdbError(null);
    setTmdbHasSearched(false);
    setIgdbResults([]);
    setIgdbError(null);
    setIgdbHasSearched(false);
    setMangadexResults([]);
    setMangadexError(null);
    setMangadexHasSearched(false);
    setComicvineResults([]);
    setComicvineError(null);
    setComicvineHasSearched(false);
    setRating(null);
    setNotes('');
    setCategory(isGamesDomain ? 'game' : isReadingDomain ? 'manga' : 'movie');
    setManualSeasonsCount('');
    setManualEpisodesCount('');
    setWatchedDate(getCurrentMonthIso());
    setIncludeWatchedDay(false);
    setShowAddForm(true);
    scrollToAddForm();
  };

  /**
   * Opens the "Добавить в мой список просмотренного / пройденного / прочитанного" form pre-filled
   * with the title being transferred from «Запланировано» or «Смотрю» / «Играю» / «Читаю».
   */
  const handleStartMoveToWatched = (entry: WatchedEntryDTO) => {
    setSelectedEntry(null);
    setMovingEntry(entry);
    setFormTargetStatus('watched');

    const matchedSite = entry.title_id
      ? siteTitles.find((t) => t.id === entry.title_id)
      : undefined;

    if (matchedSite) {
      setSelectedSiteTitle(matchedSite);
    } else if (entry.title) {
      setSelectedSiteTitle({
        id: entry.title.id,
        title: entry.title,
        category: entry.category,
        lot_status: entry.lot_status,
        win_count: entry.lot_status === 'winner' ? 1 : 0,
        coins_total: 0,
        catalog_item_id: null,
      });
    } else {
      setSelectedSiteTitle(null);
    }

    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setTitleQuery(entry.name);
    setCategory(
      isGameEntry(entry.category, entry.title) ? 'game' : normalizeTitleCategory(entry.category)
    );
    setWatchedDate(getCurrentMonthIso());
    setIncludeWatchedDay(false);
    setRating(entry.rating ?? null);
    setRatingError(false);
    setNotes(entry.notes ?? '');
    setPickerOpen(false);
    setTmdbResults([]);
    setTmdbError(null);
    setTmdbHasSearched(false);
    setIgdbResults([]);
    setIgdbError(null);
    setIgdbHasSearched(false);
    setMangadexResults([]);
    setMangadexError(null);
    setMangadexHasSearched(false);
    setComicvineResults([]);
    setComicvineError(null);
    setComicvineHasSearched(false);
    setShowAddForm(true);
    scrollToAddForm();
  };

  const handleSelectSiteTitle = (item: SiteCatalogTitleDTO) => {
    setSelectedSiteTitle(item);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setTitleQuery(item.title.name);
    setCategory(
      isGameEntry(item.category, item.title) ? 'game' : normalizeTitleCategory(item.category)
    );
    setPickerOpen(false);
    setTmdbResults([]);
    setTmdbError(null);
    setTmdbHasSearched(false);
    setIgdbResults([]);
    setIgdbError(null);
    setIgdbHasSearched(false);
    setMangadexResults([]);
    setMangadexError(null);
    setMangadexHasSearched(false);
    setComicvineResults([]);
    setComicvineError(null);
    setComicvineHasSearched(false);
  };

  const handleSelectTmdbItem = (item: TmdbSearchResultDTO) => {
    const existingSiteTitle = domainSiteTitles.find((t) => t.title.tmdb_id === item.tmdb_id);
    if (existingSiteTitle) {
      handleSelectSiteTitle(existingSiteTitle);
      return;
    }
    setSelectedTmdbItem(item);
    setSelectedSiteTitle(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setTitleQuery(item.name);
    setPickerOpen(false);
    setTmdbResults([]);
    setTmdbError(null);
    setTmdbHasSearched(false);
    const lowerGenres = item.genres.map((g) => g.toLowerCase());
    if (lowerGenres.some((g) => g.includes('мультфильм') || g.includes('animation'))) {
      setCategory('cartoon');
    } else if (item.media_type === 'tv') {
      setCategory('series');
    } else {
      setCategory('movie');
    }
  };

  const handleSelectIgdbItem = (item: IgdbSearchResultDTO) => {
    const existingSiteTitle = domainSiteTitles.find((t) => t.title.igdb_id === item.igdb_id);
    if (existingSiteTitle) {
      handleSelectSiteTitle(existingSiteTitle);
      return;
    }
    setSelectedIgdbItem(item);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setTitleQuery(item.name);
    setCategory('game');
    setPickerOpen(false);
    setIgdbResults([]);
    setIgdbError(null);
    setIgdbHasSearched(false);
  };

  const handleSelectMangaDexItem = (item: MangaDexSearchResultDTO) => {
    const existingSiteTitle = domainSiteTitles.find(
      (t) => t.title.mangadex_id === item.mangadex_id
    );
    if (existingSiteTitle) {
      handleSelectSiteTitle(existingSiteTitle);
      return;
    }
    setSelectedMangaDexItem(item);
    setSelectedComicVineItem(null);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setTitleQuery(item.name);
    setCategory('manga');
    setPickerOpen(false);
    setMangadexResults([]);
    setMangadexError(null);
    setMangadexHasSearched(false);
    setComicvineResults([]);
    setComicvineError(null);
    setComicvineHasSearched(false);
  };

  const handleSelectComicVineItem = (item: ComicVineSearchResultDTO) => {
    const existingSiteTitle = domainSiteTitles.find(
      (t) => t.title.comicvine_id === item.comicvine_id
    );
    if (existingSiteTitle) {
      handleSelectSiteTitle(existingSiteTitle);
      return;
    }
    setSelectedComicVineItem(item);
    setSelectedMangaDexItem(null);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setTitleQuery(item.name);
    setCategory('comic');
    setPickerOpen(false);
    setMangadexResults([]);
    setMangadexError(null);
    setMangadexHasSearched(false);
    setComicvineResults([]);
    setComicvineError(null);
    setComicvineHasSearched(false);
  };

  const handleClearTitleSelection = (focusInput = true) => {
    setMovingEntry(null);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setTitleQuery('');
    setTmdbResults([]);
    setTmdbError(null);
    setTmdbHasSearched(false);
    setIgdbResults([]);
    setIgdbError(null);
    setIgdbHasSearched(false);
    setMangadexResults([]);
    setMangadexError(null);
    setMangadexHasSearched(false);
    setComicvineResults([]);
    setComicvineError(null);
    setComicvineHasSearched(false);
    if (focusInput) {
      setPickerOpen(true);
      window.setTimeout(() => titleInputRef.current?.focus(), 0);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const requiresRating = Boolean(movingEntry) || formTargetStatus === 'watched';
    if (requiresRating && rating === null) {
      setRatingError(true);
      const submitDomain = movingEntry
        ? getMediaDomainForEntry(movingEntry.category, movingEntry.title)
        : mediaDomain;
      notify(
        submitDomain === 'game'
          ? 'Поставьте оценку от 0.5 до 5 звёзд для пройденной игры.'
          : submitDomain === 'reading'
            ? 'Поставьте оценку от 0.5 до 5 звёзд для прочитанного тайтла.'
            : 'Поставьте оценку от 0.5 до 5 звёзд для просмотренного тайтла.',
        'error'
      );
      return;
    }
    setRatingError(false);

    const ratingVal = requiresRating ? rating : null;
    const effectiveDate = formTargetStatus === 'watched' ? watchedDate : getCurrentMonthIso();
    const cleanedNotes = notes.trim() || undefined;
    const effectiveCategory: TitleCategory = isGamesDomain
      ? 'game'
      : isReadingDomain
        ? category === 'comic'
          ? 'comic'
          : 'manga'
        : category;

    // Transferring an existing entry -> «Просмотрено»/«Пройдено»/«Прочитано»
    if (movingEntry) {
      moveStatusMutation.mutate({
        entryId: movingEntry.id,
        payload: {
          watch_status: 'watched',
          category: isGameEntry(movingEntry.category, movingEntry.title) ? 'game' : effectiveCategory,
          watched_date: watchedDate,
          rating: ratingVal,
          notes: cleanedNotes ?? null,
        },
        switchTab: true,
        fromForm: true,
      });
      return;
    }

    const commonPayload = {
      category: effectiveCategory,
      watch_status: formTargetStatus,
      watched_date: effectiveDate,
      rating: ratingVal,
      notes: cleanedNotes,
    };

    if (selectedSiteTitle) {
      createMutation.mutate({
        title_id: selectedSiteTitle.id,
        ...commonPayload,
      });
      return;
    }

    if (selectedIgdbItem) {
      createMutation.mutate({
        igdb_id: selectedIgdbItem.igdb_id,
        media_type: 'game',
        ...commonPayload,
        category: 'game',
      });
      return;
    }

    if (selectedMangaDexItem) {
      createMutation.mutate({
        mangadex_id: selectedMangaDexItem.mangadex_id,
        media_type: 'manga',
        ...commonPayload,
        category: 'manga',
      });
      return;
    }

    if (selectedComicVineItem) {
      createMutation.mutate({
        comicvine_id: selectedComicVineItem.comicvine_id,
        media_type: 'comic',
        ...commonPayload,
        category: 'comic',
      });
      return;
    }

    if (selectedTmdbItem) {
      createMutation.mutate({
        tmdb_id: selectedTmdbItem.tmdb_id,
        media_type: selectedTmdbItem.media_type,
        ...commonPayload,
      });
      return;
    }

    if (!trimmedTitleQuery) {
      notify(
        isGamesDomain
          ? 'Выберите игру из каталога или IGDB либо введите название.'
          : isReadingDomain
            ? 'Выберите мангу или комикс из каталога, MangaDex или Comic Vine либо введите название.'
            : 'Выберите тайтл из каталога или TMDB либо введите название.',
        'error'
      );
      return;
    }

    if (isGamesDomain) {
      createMutation.mutate({
        name: trimmedTitleQuery,
        media_type: 'game',
        ...commonPayload,
        category: 'game',
      });
      return;
    }

    if (isReadingDomain) {
      createMutation.mutate({
        name: trimmedTitleQuery,
        media_type: effectiveCategory === 'comic' ? 'comic' : 'manga',
        ...commonPayload,
        category: effectiveCategory === 'comic' ? 'comic' : 'manga',
      });
      return;
    }

    let manualSeasons: Array<{ season_number: number; episode_count: number }> | undefined;
    const parsedEpCount = Number(manualEpisodesCount);
    if (
      (effectiveCategory === 'series' ||
        effectiveCategory === 'anime' ||
        effectiveCategory === 'cartoon') &&
      manualEpisodesCount.trim() !== '' &&
      Number.isInteger(parsedEpCount) &&
      parsedEpCount >= 1
    ) {
      const parsedSeasonCount =
        manualSeasonsCount.trim() !== '' &&
        Number.isInteger(Number(manualSeasonsCount)) &&
        Number(manualSeasonsCount) >= 1
          ? Math.min(50, Number(manualSeasonsCount))
          : 1;
      const clampedEps = Math.min(1000, parsedEpCount);
      manualSeasons = Array.from({ length: parsedSeasonCount }, (_, i) => ({
        season_number: i + 1,
        episode_count: clampedEps,
      }));
    }

    createMutation.mutate({
      name: trimmedTitleQuery,
      seasons: manualSeasons,
      ...commonPayload,
    });
  };

  const entries = entriesByStatus[activeStatus];

  const filterEntriesForStatus = useCallback(
    (status: WatchStatus) => {
      const q = searchText.trim().toLowerCase();
      return entriesByStatus[status].filter((item) => {
        if (
          categoryFilter !== 'all' &&
          normalizeTitleCategory(item.category) !== categoryFilter
        ) {
          return false;
        }
        if (!q) return true;
        const parentCollection = status === 'watched' ? collectionByEntryId.get(item.id) : undefined;
        return (
          item.name.toLowerCase().includes(q) ||
          (item.title?.original_name ?? '').toLowerCase().includes(q) ||
          (item.notes ?? '').toLowerCase().includes(q) ||
          (parentCollection?.name ?? '').toLowerCase().includes(q) ||
          (parentCollection?.notes ?? '').toLowerCase().includes(q)
        );
      });
    },
    [entriesByStatus, searchText, categoryFilter, collectionByEntryId]
  );

  const buildDisplayUnits = useCallback(
    (items: WatchedEntryDTO[], collections: WatchedCollectionDTO[], queryText = '') => {
      const colByEntry = new Map<number, WatchedCollectionDTO>();
      for (const col of collections) {
        for (const eid of col.entry_ids) {
          colByEntry.set(eid, col);
        }
      }

      const itemsById = new Map<number, WatchedEntryDTO>();
      for (const item of items) {
        itemsById.set(item.id, item);
      }

      const consumed = new Set<number>();
      const emittedCollectionIds = new Set<number>();
      const units: Array<
        | { kind: 'entry'; entry: WatchedEntryDTO }
        | { kind: 'collection'; collection: WatchedCollectionDTO; entries: WatchedEntryDTO[] }
      > = [];

      for (const item of items) {
        if (consumed.has(item.id)) continue;
        const col = colByEntry.get(item.id);
        if (col) {
          const orderedEntries: WatchedEntryDTO[] = [];
          for (const eid of col.entry_ids) {
            const matched = itemsById.get(eid);
            if (matched && !consumed.has(matched.id)) {
              orderedEntries.push(matched);
              consumed.add(matched.id);
            }
          }
          if (orderedEntries.length > 0) {
            const isDesc = col.sort_order === 'release_desc';
            orderedEntries.sort((a, b) => {
              const aDate = a.title?.release_date?.trim() ?? '';
              const bDate = b.title?.release_date?.trim() ?? '';
              if (aDate && bDate) {
                const cmp = isDesc ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate);
                if (cmp !== 0) return cmp;
              } else if (aDate && !bDate) {
                return -1;
              } else if (!aDate && bDate) {
                return 1;
              }
              return 0;
            });
            emittedCollectionIds.add(col.id);
            units.push({ kind: 'collection', collection: col, entries: orderedEntries });
            continue;
          }
        }
        consumed.add(item.id);
        units.push({ kind: 'entry', entry: item });
      }

      // Surface empty collections (0 entries) so owners/admins can rename, populate, or delete them
      const q = queryText.trim().toLowerCase();
      for (const col of collections) {
        if (emittedCollectionIds.has(col.id) || col.entry_ids.length > 0) continue;
        if (
          q &&
          !col.name.toLowerCase().includes(q) &&
          !(col.notes ?? '').toLowerCase().includes(q)
        ) {
          continue;
        }
        emittedCollectionIds.add(col.id);
        units.push({ kind: 'collection', collection: col, entries: [] });
      }

      return units;
    },
    []
  );

  const filteredEntries = useMemo(
    () => filterEntriesForStatus(activeStatus),
    [filterEntriesForStatus, activeStatus]
  );

  const groupEntriesByUser = useCallback(
    (items: WatchedEntryDTO[]) => {
      if (!isViewingAll) return [];
      const byUser = new Map<
        number,
        { userId: number; username: string; items: WatchedEntryDTO[] }
      >();
      for (const item of items) {
        const existing = byUser.get(item.added_by_user_id);
        if (existing) {
          existing.items.push(item);
        } else {
          byUser.set(item.added_by_user_id, {
            userId: item.added_by_user_id,
            username: item.added_by_username,
            items: [item],
          });
        }
      }

      const ordered: Array<{ userId: number; username: string; items: WatchedEntryDTO[] }> = [];
      if (user?.id && byUser.has(user.id)) {
        ordered.push(byUser.get(user.id)!);
        byUser.delete(user.id);
      }
      for (const u of watchedUsersQuery.data ?? []) {
        if (byUser.has(u.id)) {
          ordered.push(byUser.get(u.id)!);
          byUser.delete(u.id);
        }
      }
      for (const remaining of byUser.values()) {
        ordered.push(remaining);
      }
      return ordered;
    },
    [isViewingAll, user?.id, watchedUsersQuery.data]
  );

  const activeCarouselIndex = CAROUSEL_ORDER.indexOf(activeStatus);
  const nextPeekStatus = CAROUSEL_ORDER[(activeCarouselIndex + 1) % CAROUSEL_ORDER.length];
  const thirdPeekStatus = CAROUSEL_ORDER[(activeCarouselIndex + 2) % CAROUSEL_ORDER.length];

  const modalReviews =
    reviewsQuery.data ??
    (selectedEntry && selectedEntry.watch_status === 'watched' ? [selectedEntry] : []);
  const averageClubRating = useMemo(() => {
    const rated = modalReviews.filter((r) => r.rating !== null);
    if (rated.length === 0) return null;
    const sum = rated.reduce((acc, r) => acc + (r.rating ?? 0) / 2, 0);
    return sum / rated.length;
  }, [modalReviews]);

  const renderEntryCard = (entry: WatchedEntryDTO) => {
    const entryDomain = getMediaDomainForEntry(entry.category, entry.title);
    const entryIsGame = entryDomain === 'game';
    const entryIsReading = entryDomain === 'reading';
    const releaseYear = entry.title?.release_date ? entry.title.release_date.slice(0, 4) : null;
    const canManage =
      user?.role === 'admin' || (user && user.id === entry.added_by_user_id);
    const isOwnEntry = Boolean(user && entry.added_by_user_id === user.id);
    const isOtherUsersEntry = Boolean(user && entry.added_by_user_id !== user.id);
    const myOwnStatus = isOtherUsersEntry ? getMyStatusForEntry(entry) : null;
    const isMovingThis =
      moveStatusMutation.isPending && moveStatusMutation.variables?.entryId === entry.id;
    const platformsList = entry.title?.platforms ?? [];
    const publisherName = entry.title?.publisher ?? null;
    const totalIssuesCount = entry.title?.total_issues ?? null;
    const authorsList = entry.title?.authors ?? [];

    return (
      <article
        key={entry.id}
        role="button"
        tabIndex={0}
        onClick={() => setSelectedEntry(entry)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedEntry(entry);
          }
        }}
        aria-label={`Открыть карточку «${entry.name}»`}
        className={`relative min-w-0 max-w-full hover:z-30 focus-within:z-30 p-3 sm:p-5 rounded-xl border border-white/[0.14] ${
          getTabBgUrl(entry.watch_status, entryDomain)
            ? 'bg-[#14141B]/30 backdrop-blur-md'
            : 'bg-[#16161D]/33 backdrop-blur-md'
        } hover:bg-[#14141B]/45 hover:border-[#D4A853]/45 focus:outline-none focus:border-[#D4A853] transition-colors flex gap-3 sm:gap-4 cursor-pointer text-left`}
      >
        <div className="w-20 sm:w-24 aspect-[2/3] rounded-lg overflow-hidden bg-[#0B0B0E] shrink-0">
          <PosterImage
            src={entry.title?.poster_url ?? null}
            alt={entry.name}
            compact
            isGame={entryIsGame}
            isReading={entryIsReading}
          />
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-start justify-between gap-2 mb-1.5 min-w-0">
              {(() => {
                const hasYear = Boolean(releaseYear);
                const hasRating = entry.watch_status === 'watched' && entry.rating !== null;
                const hasPlatforms = entryIsGame && platformsList.length > 0;
                const readingMeta = entryIsReading
                  ? publisherName
                    ? totalIssuesCount
                      ? `${publisherName} · ${totalIssuesCount} вып.`
                      : publisherName
                    : authorsList.length > 0
                      ? authorsList.slice(0, 2).join(', ')
                      : totalIssuesCount
                        ? `${totalIssuesCount} вып.`
                        : null
                  : null;
                return (
                  <div className="flex flex-wrap items-center gap-y-0.5 gap-x-1.5 text-xs text-[#9A968E] min-w-0 flex-1">
                    <span className="hidden sm:inline leading-tight">
                      {CATEGORY_LABELS[entry.category]}
                    </span>
                    {hasYear && (
                      <>
                        <span aria-hidden="true" className="hidden sm:inline">
                          ·
                        </span>
                        <span className="font-mono tabular-nums whitespace-nowrap">
                          {releaseYear}
                        </span>
                      </>
                    )}
                    {hasRating && entry.rating !== null && (
                      <>
                        <span aria-hidden="true" className={hasYear ? 'inline' : 'hidden sm:inline'}>
                          ·
                        </span>
                        <StarRatingDisplay rating={entry.rating} hideStarsOnMobile />
                      </>
                    )}
                    {hasPlatforms && (
                      <>
                        <span
                          aria-hidden="true"
                          className={hasYear || hasRating ? 'inline' : 'hidden sm:inline'}
                        >
                          ·
                        </span>
                        <span
                          title={platformsList.join(' · ')}
                          className="text-[11px] text-[#9A968E] truncate max-w-full"
                        >
                          {platformsList.slice(0, 3).join(' · ')}
                          {platformsList.length > 3 ? ` +${platformsList.length - 3}` : ''}
                        </span>
                      </>
                    )}
                    {readingMeta && (
                      <>
                        <span
                          aria-hidden="true"
                          className={hasYear || hasRating ? 'inline' : 'hidden sm:inline'}
                        >
                          ·
                        </span>
                        <span
                          title={readingMeta}
                          className="text-[11px] text-[#9A968E] truncate max-w-full"
                        >
                          {readingMeta}
                        </span>
                      </>
                    )}
                  </div>
                );
              })()}

              <div className="flex items-center gap-1.5 shrink-0 self-start">
                <WatchRezkaButton
                  titleName={entry.name}
                  category={entry.category}
                  title={entry.title}
                  compact
                  iconOnlyOnMobile
                />
              </div>
            </div>

            <h3 className="font-display text-xl font-semibold text-[#F5F3EE] leading-snug">
              {entry.name}
            </h3>

            {entry.title?.original_name && entry.title.original_name !== entry.name && (
              <p className="text-xs text-[#68655F] truncate mt-0.5">
                {entry.title.original_name}
              </p>
            )}

            {entry.notes && (
              <p className="mt-1.5 text-xs text-[#D4D0C8] leading-relaxed line-clamp-6 sm:line-clamp-5 whitespace-pre-line">
                {entry.notes}
              </p>
            )}

            {!entryIsGame &&
              !entryIsReading &&
              entry.watch_status !== 'watched' &&
              entry.title?.seasons &&
              entry.title.seasons.length > 0 && (
                <EpisodeProgressGrid
                  seasons={entry.title.seasons}
                  watchedSeason={entry.watched_season}
                  watchedEpisode={entry.watched_episode}
                  interactive={Boolean(canManage)}
                  isUpdating={
                    updateProgressMutation.isPending &&
                    updateProgressMutation.variables?.entryId === entry.id
                  }
                  compact
                  onSelectProgress={(watched_season, watched_episode) =>
                    updateProgressMutation.mutate({
                      entryId: entry.id,
                      watched_season,
                      watched_episode,
                    })
                  }
                />
              )}

            {entryIsReading && entry.watch_status === 'watching' && (
              <div className="mt-2.5">
                <ReadingProgressControl
                  category={entry.category}
                  watchedSeason={entry.watched_season}
                  watchedEpisode={entry.watched_episode}
                  lastVolume={entry.title?.last_volume}
                  lastChapter={entry.title?.last_chapter}
                  totalIssues={entry.title?.total_issues}
                  interactive={Boolean(canManage)}
                  isUpdating={
                    updateProgressMutation.isPending &&
                    updateProgressMutation.variables?.entryId === entry.id
                  }
                  compact
                  onSelectProgress={(watched_season, watched_episode) =>
                    updateProgressMutation.mutate({
                      entryId: entry.id,
                      watched_season,
                      watched_episode,
                    })
                  }
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            {/* Quick status transfer controls */}
            {canManage && entry.watch_status !== 'watched' && (
              <div
                className="flex flex-nowrap items-center gap-1.5 sm:gap-2 pt-1 min-w-0"
                onClick={(e) => e.stopPropagation()}
              >
                {entry.watch_status === 'plan_to_watch' && (
                  <button
                    type="button"
                    disabled={isMovingThis}
                    onClick={() =>
                      moveStatusMutation.mutate({
                        entryId: entry.id,
                        payload: { watch_status: 'watching' },
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-md border border-[#D4A853]/40 bg-[#D4A853]/12 text-[10px] sm:text-[11px] font-semibold text-[#D4A853] hover:bg-[#D4A853] hover:text-[#0B0B0E] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap min-w-0"
                  >
                    <Play className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                    <span className="truncate">{getWatchStatusLabel('watching', entryDomain)}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isMovingThis}
                  onClick={() => handleStartMoveToWatched(entry)}
                  className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-md bg-[#D4A853] text-[#0B0B0E] text-[10px] sm:text-[11px] font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap min-w-0"
                >
                  <CheckCircle2 className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                  <span className="truncate">{getWatchStatusLabel('watched', entryDomain)}</span>
                </button>

                {entry.watch_status === 'watching' && (
                  <button
                    type="button"
                    disabled={isMovingThis}
                    onClick={() =>
                      moveStatusMutation.mutate({
                        entryId: entry.id,
                        payload: { watch_status: 'plan_to_watch' },
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-md border border-white/12 bg-[#0B0B0E]/60 text-[10px] sm:text-[11px] font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap min-w-0"
                  >
                    <Bookmark className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                    <span className="truncate">{getWatchStatusLabel('plan_to_watch', entryDomain)}</span>
                  </button>
                )}
              </div>
            )}

            <div className="pt-2.5 border-t border-white/[0.06] flex flex-col gap-2 text-[11px] text-[#9A968E] min-w-0">
              {(() => {
                const showReviewsBadge =
                  entry.reviews_count > 1 ||
                  (entry.reviews_count === 1 && entry.watch_status !== 'watched');
                if (!showReviewsBadge) return null;
                return (
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquare className="w-3 h-3 text-[#D4A853]/80 shrink-0" />
                      <span className="text-[#D4A853] font-medium">
                        Отзывов: {entry.reviews_count}
                      </span>
                    </span>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 w-full min-w-0">
                {(isOwnEntry || isOtherUsersEntry || entry.lot_status !== 'in_lots') && (
                  <QuickAddToListMenu
                    titleName={entry.name}
                    mode={isOwnEntry ? 'move' : 'add'}
                    currentOwnStatus={isOwnEntry ? entry.watch_status : myOwnStatus}
                    isPending={isOwnEntry ? isMovingThis : false}
                    mediaDomain={entryDomain}
                    compactFullWidth
                    showListOptions={isOwnEntry || isOtherUsersEntry}
                    lotStatus={entry.lot_status}
                    isPromotingLot={
                      promoteLotMutation.isPending && promoteLotMutation.variables === entry.id
                    }
                    onPromoteLot={() => promoteLotMutation.mutate(entry.id)}
                    onPrimaryClick={
                      isOtherUsersEntry
                        ? () =>
                            setQuickAddModalState({
                              entry,
                              initialStatus: entry.watch_status,
                            })
                        : undefined
                    }
                    pendingStatus={
                      isOwnEntry && isMovingThis
                        ? (moveStatusMutation.variables?.payload.watch_status ?? null)
                        : null
                    }
                    onSelectStatus={(watch_status) => {
                      if (isOwnEntry) {
                        if (watch_status === 'watched' && entry.watch_status !== 'watched') {
                          setQuickAddModalState({
                            entry,
                            initialStatus: 'watched',
                            existingEntry: entry,
                            allowStatusSelect: false,
                          });
                        } else {
                          moveStatusMutation.mutate({
                            entryId: entry.id,
                            payload: { watch_status },
                          });
                        }
                      } else {
                        setQuickAddModalState({
                          entry,
                          initialStatus: watch_status,
                        });
                      }
                    }}
                  />
                )}

                {entry.lot_status === 'winner' ? (
                  <span
                    aria-label="Статус: победитель аукциона"
                    className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-md border border-[#22C55E]/30 bg-[#22C55E]/10 text-[11px] font-medium text-[#86EFAC] select-none cursor-default whitespace-nowrap"
                  >
                    <Trophy className="w-3 h-3 shrink-0" />
                    <span>Победитель</span>
                  </span>
                ) : entry.lot_status === 'in_lots' ? (
                  <span
                    aria-label="Статус: участвует в аукционе"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-md border border-[#D4A853]/30 bg-[#D4A853]/10 text-[11px] font-medium text-[#D4A853] select-none cursor-default whitespace-nowrap"
                  >
                    <Gavel className="w-3 h-3 shrink-0" />
                    <span>В аукционе</span>
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  };

  const primaryAddButtonLabel = isGamesDomain
    ? activeStatus === 'watched'
      ? 'Отметить пройденной'
      : activeStatus === 'watching'
        ? 'Добавить в «Играю»'
        : 'Добавить в «Запланировано»'
    : isReadingDomain
      ? activeStatus === 'watched'
        ? 'Отметить прочитанным'
        : activeStatus === 'watching'
          ? 'Добавить в «Читаю»'
          : 'Добавить в «Запланировано»'
      : activeStatus === 'watched'
        ? 'Отметить просмотренным'
        : activeStatus === 'watching'
          ? 'Добавить в «Смотрю»'
          : 'Добавить в список';

  return (
    <>
      {/* Full-viewport atmospheric backdrop for the Watch («Просмотр») page */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden"
      >
        <img
          src={WATCHED_PAGE_BG_URL}
          alt=""
          className="w-full h-full object-cover object-[center_22%] opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/65 via-[#0B0B0E]/45 to-[#0B0B0E]/86" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_24%,rgba(11,11,14,0.65)_100%)]" />
      </div>

      <div className="relative z-10 space-y-7">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
            Просмотр
          </h1>
          <p className="mt-1.5 text-sm text-[#9A968E] max-w-2xl">
            {isAlsoTab
              ? 'Общая подборка рекомендаций от участников: ролики с YouTube, интересные блогеры, стримы и прочие находки, на которые стоит обратить внимание.'
              : isGamesDomain
                ? activeStatus === 'watched'
                  ? isViewingAll
                    ? 'Списки пройденных игр всех участников. Выберите пользователя в фильтре или нажмите на карточку для чтения всех отзывов.'
                    : isViewingOwnList
                      ? 'Ваш личный архив пройденных игр. Нажмите на карточку, чтобы читать все отзывы участников.'
                      : `Список пройденных игр участника ${selectedUser?.username ?? ''}. Нажмите на карточку, чтобы увидеть отзывы всех участников.`
                  : activeStatus === 'watching'
                    ? 'Игры, которые участники проходят прямо сейчас. Переносите завершённые игры в «Пройдено» с оценкой и отзывом.'
                    : 'Игры в планах. В один клик переносите игры в «Играю» или сразу в «Пройдено» с оценкой и отзывом.'
                : isReadingDomain
                  ? activeStatus === 'watched'
                    ? isViewingAll
                      ? 'Списки прочитанной манги и комиксов всех участников. Выберите пользователя в фильтре или нажмите на карточку для чтения всех отзывов.'
                      : isViewingOwnList
                        ? 'Ваш личный архив прочитанной манги и комиксов. Нажмите на карточку, чтобы читать все отзывы участников.'
                        : `Список прочитанного участника ${selectedUser?.username ?? ''}. Нажмите на карточку, чтобы увидеть отзывы всех участников.`
                    : activeStatus === 'watching'
                      ? 'Манга и комиксы, которые участники читают прямо сейчас. Отмечайте том, главу или выпуск и переносите завершённое в «Прочитано».'
                      : 'Планы на чтение манги и комиксов. В один клик переносите тайтлы в «Читаю» или сразу в «Прочитано» с оценкой и отзывом.'
                  : activeStatus === 'watched'
                    ? isViewingAll
                      ? 'Списки просмотренных тайтлов всех участников. Выберите пользователя в фильтре или нажмите на карточку для чтения всех отзывов.'
                      : isViewingOwnList
                        ? 'Ваш личный архив просмотренных тайтлов. Нажмите на карточку, чтобы читать все отзывы участников.'
                        : `Список просмотренного участника ${selectedUser?.username ?? ''}. Нажмите на карточку, чтобы увидеть отзывы всех участников.`
                    : activeStatus === 'watching'
                      ? 'Тайтлы, которые участники смотрят прямо сейчас. Переносите завершённые тайтлы в «Просмотрено» с оценкой и отзывом.'
                      : 'Планы на просмотр. В один клик переносите тайтлы в «Смотрю» или сразу в «Просмотрено» с оценкой и отзывом.'}
          </p>
        </div>

        <div className="flex flex-col gap-2 w-full md:w-[376px] shrink-0 overflow-visible">
          <WatchedHeaderMascots
            domain={isAlsoTab ? 'also' : mediaDomain}
            activeStatus={activeStatus}
            planCount={tabCounts.plan_to_watch}
            event={mascotEvent}
          />
          <div className="flex items-center justify-between gap-3 sm:gap-5 w-full">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-[#9A968E] truncate">
                {isAlsoTab
                  ? 'Всего находок'
                  : isViewingAll || isViewingOwnList
                    ? 'В моём списке'
                    : `У ${selectedUser?.username ?? 'участника'}`}
              </p>
              <p className="mt-0.5 text-xl font-mono font-semibold tabular-nums text-[#D4A853] leading-7">
                {isAlsoTab
                  ? (watchRecommendationsQuery.data?.length ?? 0)
                  : tabCounts[activeStatus]}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (isAlsoTab) {
                  setShowAlsoAddForm((prev) => !prev);
                } else if (showAddForm) {
                  resetFormState();
                } else {
                  handleOpenAddFormForStatus(activeStatus);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 w-[224px] sm:w-[236px] h-10 px-2.5 sm:px-4 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {(isAlsoTab ? showAlsoAddForm : showAddForm) ? (
                <X className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              ) : (
                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span className="truncate">
                {isAlsoTab
                  ? showAlsoAddForm
                    ? 'Скрыть форму'
                    : 'Добавить рекомендацию'
                  : showAddForm
                    ? 'Скрыть форму'
                    : primaryAddButtonLabel}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Watched Review Reward Progress Banner */}
      {!isAlsoTab && <WatchedRewardProgressBanner progress={rewardStatusQuery.data} />}

      {/* Top-Level Domain Switcher (Фильмы / Игры / Манга и комиксы / Че ещё взглянуть) + 3-Tab Status Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Тип контента"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#141419]/30 backdrop-blur-md border border-[#D4A853]/30 w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isAlsoTab && mediaDomain === 'video'}
            onClick={() => switchMediaDomain('video')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              !isAlsoTab && mediaDomain === 'video'
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06]'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span>Фильмы</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isGamesDomain}
            onClick={() => switchMediaDomain('game')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isGamesDomain
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06]'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
            <span>Игры</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isReadingDomain}
            onClick={() => switchMediaDomain('reading')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isReadingDomain
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>Манга и комиксы</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isAlsoTab}
            onClick={switchToAlsoTab}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isAlsoTab
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06]'
            }`}
          >
            <Tv className="w-3.5 h-3.5 shrink-0" />
            <span>Че ещё взглянуть</span>
            {(watchRecommendationsQuery.data?.length ?? 0) > 0 && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isAlsoTab ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
                }`}
              >
                {watchRecommendationsQuery.data?.length}
              </span>
            )}
          </button>
        </div>

        {!isAlsoTab && (
          <div
            role="tablist"
            aria-label={
              isGamesDomain
                ? 'Раздел списка игр'
                : isReadingDomain
                  ? 'Раздел списка чтения'
                  : 'Раздел списка просмотра'
            }
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#141419]/30 backdrop-blur-md border border-white/15 w-full sm:w-auto"
          >
            {(
              [
                { key: 'watched' as const, icon: CheckCircle2 },
                { key: 'watching' as const, icon: Play },
                { key: 'plan_to_watch' as const, icon: Bookmark },
              ] as const
            ).map(({ key, icon: Icon }) => {
              const isActive = activeStatus === key;
              const count = tabCounts[key];
              const label = getWatchStatusLabel(key, mediaDomain);
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => switchWatchStatus(key)}
                  className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#D4A853] text-[#0B0B0E]'
                      : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isActive ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {isAlsoTab ? (
        <WatchAlsoSection
          items={watchRecommendationsQuery.data ?? []}
          isLoading={watchRecommendationsQuery.isLoading}
          showAddForm={showAlsoAddForm}
          onShowAddFormChange={setShowAlsoAddForm}
        />
      ) : (
        <>
      {/* Add / Move Entry Form */}
      {showAddForm && (
        <form
          ref={addFormRef}
          onSubmit={handleSubmit}
          className="p-5 sm:p-6 rounded-xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl shadow-2xl space-y-4 scroll-mt-24"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                {isGamesDomain
                  ? formTargetStatus === 'watched'
                    ? 'Добавить в мой список пройденных игр'
                    : formTargetStatus === 'watching'
                      ? 'Добавить в «Играю»'
                      : 'Добавить в «Запланировано»'
                  : isReadingDomain
                    ? formTargetStatus === 'watched'
                      ? 'Добавить в мой список прочитанного'
                      : formTargetStatus === 'watching'
                        ? 'Добавить в «Читаю»'
                        : 'Добавить в «Запланировано»'
                    : formTargetStatus === 'watched'
                      ? 'Добавить в мой список просмотренного'
                      : formTargetStatus === 'watching'
                        ? 'Добавить в «Смотрю»'
                        : 'Добавить в «Запланировано»'}
              </h2>
              {movingEntry && (
                <span className="text-xs font-medium text-[#D4A853]">
                  Перенос из «
                  {getWatchStatusLabel(
                    movingEntry.watch_status,
                    getMediaDomainForEntry(movingEntry.category, movingEntry.title)
                  )}
                  »
                </span>
              )}
            </div>
            {!isViewingOwnList && (
              <span className="text-xs text-[#9A968E]">
                Запись сохранится в ваш профиль ({user?.username})
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div ref={titlePickerRef} className="md:col-span-12 space-y-2">
              <label
                htmlFor="watched-title-search"
                className="block text-xs font-medium text-[#9A968E]"
              >
                {isGamesDomain
                  ? 'Игра — выберите из каталога сайта или найдите в IGDB'
                  : isReadingDomain
                    ? 'Манга или комикс — выберите из каталога сайта или найдите одновременно в MangaDex и Comic Vine'
                    : 'Тайтл — выберите из каталога сайта или найдите в TMDB'}
              </label>

              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-[#9A968E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={titleInputRef}
                    id="watched-title-search"
                    type="text"
                    autoComplete="off"
                    maxLength={200}
                    value={titleQuery}
                    onFocus={() => {
                      if (!hasSelectedExternalOrSite) {
                        setPickerOpen(true);
                      }
                    }}
                    onClick={() => {
                      if (!hasSelectedExternalOrSite) {
                        setPickerOpen(true);
                      }
                    }}
                    onChange={(e) => {
                      setTitleQuery(e.target.value);
                      if (movingEntry) setMovingEntry(null);
                      if (selectedSiteTitle) setSelectedSiteTitle(null);
                      if (selectedTmdbItem) setSelectedTmdbItem(null);
                      if (selectedIgdbItem) setSelectedIgdbItem(null);
                      if (selectedMangaDexItem) setSelectedMangaDexItem(null);
                      if (selectedComicVineItem) setSelectedComicVineItem(null);
                      setPickerOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setPickerOpen(false);
                        return;
                      }
                      if (e.key === 'Enter' && !hasSelectedExternalOrSite) {
                        e.preventDefault();
                        setPickerOpen(true);
                        if (titleQuery.trim().length >= 2) {
                          if (isGamesDomain) {
                            void runIgdbSearch(titleQuery);
                          } else if (isReadingDomain) {
                            void runReadingSearch(titleQuery);
                          } else {
                            void runTmdbSearch(titleQuery);
                          }
                        }
                      }
                    }}
                    placeholder={
                      isGamesDomain
                        ? 'Нажмите, чтобы открыть каталог игр сайта, или введите название для поиска в IGDB...'
                        : isReadingDomain
                          ? 'Нажмите, чтобы открыть каталог, или введите название для поиска в MangaDex и Comic Vine...'
                          : 'Нажмите, чтобы открыть каталог сайта, или введите название для поиска...'
                    }
                    className="w-full pl-9 pr-9 py-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                  />

                  {titleQuery || hasSelectedExternalOrSite ? (
                    <button
                      type="button"
                      onClick={() => handleClearTitleSelection(true)}
                      aria-label="Очистить выбор тайтла"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPickerOpen((prev) => !prev);
                        titleInputRef.current?.focus();
                      }}
                      aria-label="Показать каталог сайта"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-150 ${
                          pickerOpen ? 'rotate-180 text-[#D4A853]' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>

                {!hasSelectedExternalOrSite && trimmedTitleQuery.length >= 2 && (
                  <button
                    type="button"
                    disabled={
                      isGamesDomain
                        ? igdbSearching
                        : isReadingDomain
                          ? mangadexSearching && comicvineSearching
                          : tmdbSearching
                    }
                    onClick={() => {
                      setPickerOpen(true);
                      if (isGamesDomain) {
                        void runIgdbSearch(titleQuery);
                      } else if (isReadingDomain) {
                        void runReadingSearch(titleQuery);
                      } else {
                        void runTmdbSearch(titleQuery);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg border border-white/12 bg-[#1D1D24] text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isGamesDomain
                      ? igdbSearching
                        ? 'Ищем...'
                        : 'IGDB'
                      : isReadingDomain
                        ? mangadexSearching || comicvineSearching
                          ? 'Ищем...'
                          : 'Найти'
                        : tmdbSearching
                          ? 'Ищем...'
                          : 'TMDB'}
                  </button>
                )}
              </div>

              {/* Selected Site Catalog Title Info Card */}
              {selectedSiteTitle && (
                <div className="p-3.5 sm:p-4 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3.5 items-start">
                  <div className="w-12 sm:w-14 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                    <PosterImage
                      src={selectedSiteTitle.title.poster_url}
                      alt={selectedSiteTitle.title.name}
                      compact
                      isGame={isGameEntry(selectedSiteTitle.category, selectedSiteTitle.title)}
                      isReading={isReadingEntry(selectedSiteTitle.category, selectedSiteTitle.title)}
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#D4A853]">Из каталога сайта</span>
                      <span className="text-[#68655F]" aria-hidden="true">
                        ·
                      </span>
                      {selectedSiteTitle.lot_status === 'winner' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-[#86EFAC]">
                          <Trophy className="w-3 h-3 shrink-0" />
                          <span>Победитель</span>
                        </span>
                      ) : selectedSiteTitle.lot_status === 'in_lots' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-[#D4A853]">
                          <Gavel className="w-3 h-3 shrink-0" />
                          <span>
                            В аукционе
                            {selectedSiteTitle.coins_total > 0
                              ? ` · ${selectedSiteTitle.coins_total} Е`
                              : ''}
                          </span>
                        </span>
                      ) : (
                        <span className="text-[#9A968E]">В каталоге</span>
                      )}
                      {selectedSiteTitle.title.release_date && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#9A968E]">
                            {selectedSiteTitle.title.release_date.slice(0, 4)}
                          </span>
                        </>
                      )}
                      {selectedSiteTitle.title.tmdb_rating !== null && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#D4A853] font-medium">
                            ★ {selectedSiteTitle.title.tmdb_rating.toFixed(1)}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                      {selectedSiteTitle.title.name}
                    </p>

                    {selectedSiteTitle.title.original_name &&
                      selectedSiteTitle.title.original_name !== selectedSiteTitle.title.name && (
                        <p className="text-xs text-[#68655F] truncate">
                          {selectedSiteTitle.title.original_name}
                        </p>
                      )}

                    {selectedSiteTitle.title.platforms &&
                      selectedSiteTitle.title.platforms.length > 0 && (
                        <p className="text-[11px] text-[#D4A853]/85 truncate">
                          Платформы: {selectedSiteTitle.title.platforms.slice(0, 5).join(' · ')}
                        </p>
                      )}

                    {selectedSiteTitle.title.genres.length > 0 && (
                      <p className="text-[11px] text-[#9A968E] truncate">
                        {selectedSiteTitle.title.genres.join(', ')}
                      </p>
                    )}

                    {selectedSiteTitle.title.overview && (
                      <p className="text-xs text-[#D4D0C8] leading-relaxed line-clamp-2 pt-0.5">
                        {selectedSiteTitle.title.overview}
                      </p>
                    )}

                    {!selectedSiteTitle.title.overview && selectedSiteTitle.title.why_watch && (
                      <p className="text-xs text-[#D4D0C8] leading-relaxed line-clamp-2 pt-0.5">
                        {selectedSiteTitle.title.why_watch}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleClearTitleSelection(true)}
                    aria-label="Выбрать другой тайтл"
                    className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Selected TMDB Title Info Card */}
              {!selectedSiteTitle && selectedTmdbItem && (
                <div className="p-3.5 sm:p-4 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3.5 items-start">
                  <div className="w-12 sm:w-14 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                    <PosterImage
                      src={selectedTmdbItem.poster_url}
                      alt={selectedTmdbItem.name}
                      compact
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#D4A853]">Из базы TMDB</span>
                      <span className="text-[#68655F]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#9A968E]">
                        {selectedTmdbItem.media_type === 'tv' ? 'Сериал' : 'Фильм'}
                      </span>
                      {selectedTmdbItem.release_date && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#9A968E]">
                            {selectedTmdbItem.release_date.slice(0, 4)}
                          </span>
                        </>
                      )}
                      {selectedTmdbItem.tmdb_rating !== null && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#D4A853] font-medium">
                            ★ {selectedTmdbItem.tmdb_rating.toFixed(1)}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                      {selectedTmdbItem.name}
                    </p>

                    {selectedTmdbItem.original_name &&
                      selectedTmdbItem.original_name !== selectedTmdbItem.name && (
                        <p className="text-xs text-[#68655F] truncate">
                          {selectedTmdbItem.original_name}
                        </p>
                      )}

                    {selectedTmdbItem.genres.length > 0 && (
                      <p className="text-[11px] text-[#9A968E] truncate">
                        {selectedTmdbItem.genres.join(', ')}
                      </p>
                    )}

                    {selectedTmdbItem.overview && (
                      <p className="text-xs text-[#D4D0C8] leading-relaxed line-clamp-2 pt-0.5">
                        {selectedTmdbItem.overview}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleClearTitleSelection(true)}
                    aria-label="Снять выбор из TMDB"
                    className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Selected IGDB Game Info Card */}
              {!selectedSiteTitle && selectedIgdbItem && (
                <div className="p-3.5 sm:p-4 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3.5 items-start">
                  <div className="w-12 sm:w-14 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                    <PosterImage
                      src={selectedIgdbItem.poster_url}
                      alt={selectedIgdbItem.name}
                      compact
                      isGame
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#D4A853]">Из базы IGDB</span>
                      <span className="text-[#68655F]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#9A968E]">Игра</span>
                      {selectedIgdbItem.release_date && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#9A968E]">
                            {selectedIgdbItem.release_date.slice(0, 4)}
                          </span>
                        </>
                      )}
                      {selectedIgdbItem.igdb_rating !== null && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#D4A853] font-medium">
                            ★ {selectedIgdbItem.igdb_rating.toFixed(1)}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                      {selectedIgdbItem.name}
                    </p>

                    {selectedIgdbItem.platforms.length > 0 && (
                      <p className="text-[11px] text-[#D4A853]/85 truncate">
                        Платформы: {selectedIgdbItem.platforms.slice(0, 5).join(' · ')}
                      </p>
                    )}

                    {selectedIgdbItem.genres.length > 0 && (
                      <p className="text-[11px] text-[#9A968E] truncate">
                        {selectedIgdbItem.genres.join(', ')}
                      </p>
                    )}

                    {selectedIgdbItem.overview && (
                      <p className="text-xs text-[#D4D0C8] leading-relaxed line-clamp-2 pt-0.5">
                        {selectedIgdbItem.overview}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleClearTitleSelection(true)}
                    aria-label="Снять выбор из IGDB"
                    className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Selected MangaDex Manga Info Card */}
              {!selectedSiteTitle && selectedMangaDexItem && (
                <div className="p-3.5 sm:p-4 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3.5 items-start">
                  <div className="w-12 sm:w-14 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                    <PosterImage
                      src={selectedMangaDexItem.poster_url}
                      alt={selectedMangaDexItem.name}
                      compact
                      isReading
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#D4A853]">Из базы MangaDex</span>
                      <span className="text-[#68655F]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#9A968E]">Манга</span>
                      {selectedMangaDexItem.release_date && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#9A968E]">
                            {selectedMangaDexItem.release_date.slice(0, 4)}
                          </span>
                        </>
                      )}
                      {selectedMangaDexItem.last_chapter && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#9A968E]">
                            Гл. {selectedMangaDexItem.last_chapter}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                      {selectedMangaDexItem.name}
                    </p>

                    {selectedMangaDexItem.original_name &&
                      selectedMangaDexItem.original_name !== selectedMangaDexItem.name && (
                        <p className="text-xs text-[#68655F] truncate">
                          {selectedMangaDexItem.original_name}
                        </p>
                      )}

                    {selectedMangaDexItem.authors.length > 0 && (
                      <p className="text-[11px] text-[#D4A853]/85 truncate">
                        Авторы: {selectedMangaDexItem.authors.join(', ')}
                      </p>
                    )}

                    {selectedMangaDexItem.genres.length > 0 && (
                      <p className="text-[11px] text-[#9A968E] truncate">
                        {selectedMangaDexItem.genres.join(', ')}
                      </p>
                    )}

                    {selectedMangaDexItem.overview && (
                      <p className="text-xs text-[#D4D0C8] leading-relaxed line-clamp-2 pt-0.5">
                        {selectedMangaDexItem.overview}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleClearTitleSelection(true)}
                    aria-label="Снять выбор из MangaDex"
                    className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Selected Comic Vine Comic Info Card */}
              {!selectedSiteTitle && selectedComicVineItem && (
                <div className="p-3.5 sm:p-4 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3.5 items-start">
                  <div className="w-12 sm:w-14 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                    <PosterImage
                      src={selectedComicVineItem.poster_url}
                      alt={selectedComicVineItem.name}
                      compact
                      isReading
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#D4A853]">Из базы Comic Vine</span>
                      <span className="text-[#68655F]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#9A968E]">Комикс</span>
                      {selectedComicVineItem.release_date && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#9A968E]">
                            {selectedComicVineItem.release_date.slice(0, 4)}
                          </span>
                        </>
                      )}
                      {selectedComicVineItem.total_issues !== null && (
                        <>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[#9A968E]">
                            Выпусков: {selectedComicVineItem.total_issues}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                      {selectedComicVineItem.name}
                    </p>

                    {selectedComicVineItem.publisher && (
                      <p className="text-[11px] text-[#D4A853]/85 truncate">
                        Издатель: {selectedComicVineItem.publisher}
                      </p>
                    )}

                    {selectedComicVineItem.overview && (
                      <p className="text-xs text-[#D4D0C8] leading-relaxed line-clamp-2 pt-0.5">
                        {selectedComicVineItem.overview}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleClearTitleSelection(true)}
                    aria-label="Снять выбор из Comic Vine"
                    className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Unified Dropdown: Site Catalog on click, or Site Catalog + TMDB / IGDB / (MangaDex + Comic Vine) when typing */}
              {pickerOpen && !hasSelectedExternalOrSite && (
                <div className="rounded-xl border border-white/12 bg-[#0B0B0E] shadow-2xl overflow-hidden">
                  {trimmedTitleQuery.length === 0 ? (
                    <>
                      <div className="px-3.5 py-2 border-b border-white/[0.06] bg-[#141419]/80 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]">
                          {isGamesDomain
                            ? 'Игры в каталоге сайта'
                            : isReadingDomain
                              ? 'Манга и комиксы в каталоге сайта'
                              : 'Каталог сайта'}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[#9A968E]">
                          {siteCatalogForPicker.length}
                        </span>
                      </div>

                      {siteTitlesQuery.isLoading ? (
                        <div className="px-3.5 py-3 text-xs text-[#9A968E]">
                          Загружаем каталог сайта...
                        </div>
                      ) : siteCatalogForPicker.length === 0 ? (
                        <div className="px-3.5 py-3 text-xs text-[#9A968E]">
                          {domainSiteTitles.length > 0
                            ? isGamesDomain
                              ? 'Все игры из каталога сайта уже добавлены в ваши списки. Введите название для поиска в IGDB или добавления вручную.'
                              : isReadingDomain
                                ? 'Вся манга и комиксы из каталога сайта уже добавлены в ваши списки. Введите название для поиска в MangaDex и Comic Vine или добавления вручную.'
                                : 'Все тайтлы из каталога сайта уже добавлены в ваши списки. Введите название для поиска в TMDB или добавления вручную.'
                            : isGamesDomain
                              ? 'В каталоге сайта пока нет игр. Начните вводить название для поиска в IGDB или добавления вручную.'
                              : isReadingDomain
                                ? 'В каталоге сайта пока нет манги и комиксов. Начните вводить название для поиска одновременно в MangaDex и Comic Vine.'
                                : 'Каталог сайта пока пуст. Начните вводить название для поиска в TMDB или добавления вручную.'}
                        </div>
                      ) : (
                        <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.06]">
                          {siteCatalogForPicker.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleSelectSiteTitle(item)}
                              className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[#141419] transition-colors cursor-pointer"
                            >
                              <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                                <PosterImage
                                  src={item.title.poster_url}
                                  alt={item.title.name}
                                  compact
                                  isGame={isGamesDomain}
                                  isReading={isReadingDomain}
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-[#F5F3EE] truncate">
                                  {item.title.name}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9A968E]">
                                  <span>{CATEGORY_LABELS[item.category]}</span>
                                  {item.title.release_date && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">
                                        {item.title.release_date.slice(0, 4)}
                                      </span>
                                    </>
                                  )}
                                  {item.title.tmdb_rating !== null && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-[#D4A853]">
                                        ★ {item.title.tmdb_rating.toFixed(1)}
                                      </span>
                                    </>
                                  )}
                                  {isGamesDomain &&
                                    item.title.platforms &&
                                    item.title.platforms.length > 0 && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="truncate">
                                          {item.title.platforms.slice(0, 2).join(', ')}
                                        </span>
                                      </>
                                    )}
                                  {isReadingDomain && item.title.publisher && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="truncate">{item.title.publisher}</span>
                                    </>
                                  )}
                                  {item.lot_status === 'in_lots' && item.coins_total > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-[#D4A853]">
                                        {item.coins_total} Е
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              {item.lot_status === 'winner' ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#86EFAC] whitespace-nowrap shrink-0">
                                  <Trophy className="w-3 h-3 shrink-0" />
                                  <span>Победитель</span>
                                </span>
                              ) : item.lot_status === 'in_lots' ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D4A853] whitespace-nowrap shrink-0">
                                  <Gavel className="w-3 h-3 shrink-0" />
                                  <span>В лотах</span>
                                </span>
                              ) : (
                                <span className="text-[11px] text-[#9A968E] whitespace-nowrap shrink-0">
                                  В каталоге
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="px-3.5 py-2 border-t border-white/[0.06] bg-[#141419]/60 text-[11px] text-[#9A968E]">
                        {isGamesDomain
                          ? 'Нажмите на игру из списка или начните вводить название для поиска по каталогу сайта и в базе IGDB.'
                          : isReadingDomain
                            ? 'Нажмите на тайтл из списка или начните вводить название для одновременного поиска в MangaDex и Comic Vine.'
                            : 'Нажмите на тайтл из списка или начните вводить буквы для поиска по каталогу сайта и в базе TMDB.'}
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Typing Mode — Part 1: Site Catalog Search */}
                      <div className="px-3.5 py-2 border-b border-white/[0.06] bg-[#141419]/80 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]">
                          {isGamesDomain
                            ? 'Игры в каталоге сайта'
                            : isReadingDomain
                              ? 'Манга и комиксы в каталоге сайта'
                              : 'Каталог сайта'}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[#9A968E]">
                          {matchingSiteTitles.length}
                        </span>
                      </div>

                      {siteTitlesQuery.isLoading ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                          Поиск по каталогу сайта...
                        </div>
                      ) : matchingSiteTitles.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                          В каталоге сайта совпадений не найдено.
                        </div>
                      ) : (
                        <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06]">
                          {matchingSiteTitles.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleSelectSiteTitle(item)}
                              className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[#141419] transition-colors cursor-pointer"
                            >
                              <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                                <PosterImage
                                  src={item.title.poster_url}
                                  alt={item.title.name}
                                  compact
                                  isGame={isGamesDomain}
                                  isReading={isReadingDomain}
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-[#F5F3EE] truncate">
                                  {item.title.name}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9A968E]">
                                  <span>{CATEGORY_LABELS[item.category]}</span>
                                  {item.title.release_date && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">
                                        {item.title.release_date.slice(0, 4)}
                                      </span>
                                    </>
                                  )}
                                  {item.title.tmdb_rating !== null && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-[#D4A853]">
                                        ★ {item.title.tmdb_rating.toFixed(1)}
                                      </span>
                                    </>
                                  )}
                                  {isGamesDomain &&
                                    item.title.platforms &&
                                    item.title.platforms.length > 0 && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="truncate">
                                          {item.title.platforms.slice(0, 2).join(', ')}
                                        </span>
                                      </>
                                    )}
                                  {isReadingDomain && item.title.publisher && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="truncate">{item.title.publisher}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                              {item.lot_status === 'winner' ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#86EFAC] whitespace-nowrap shrink-0">
                                  <Trophy className="w-3 h-3 shrink-0" />
                                  <span>Победитель</span>
                                </span>
                              ) : item.lot_status === 'in_lots' ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D4A853] whitespace-nowrap shrink-0">
                                  <Gavel className="w-3 h-3 shrink-0" />
                                  <span>В лотах</span>
                                </span>
                              ) : (
                                <span className="text-[11px] text-[#9A968E] whitespace-nowrap shrink-0">
                                  В каталоге
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Typing Mode — Part 2: External Search (IGDB for Games, MangaDex + Comic Vine stacked for Reading, TMDB for Films) */}
                      {isGamesDomain ? (
                        <>
                          <div className="px-3.5 py-2 border-y border-white/10 bg-[#141419]/80 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                              Поиск в IGDB
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                              {igdbSearching
                                ? 'Поиск...'
                                : trimmedTitleQuery.length < 2
                                  ? 'от 2 символов'
                                  : filteredIgdbResults.length}
                            </span>
                          </div>

                          {trimmedTitleQuery.length < 2 ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                              Введите минимум 2 символа для поиска в базе IGDB.
                            </div>
                          ) : igdbSearching ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                              Ищем в базе IGDB...
                            </div>
                          ) : igdbError ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#FDE68A]">
                              {igdbError} Можно сохранить название игры без привязки к IGDB.
                            </div>
                          ) : igdbHasSearched && filteredIgdbResults.length === 0 ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                              {igdbResults.length > 0
                                ? 'Все найденные в IGDB игры уже показаны в каталоге сайта выше.'
                                : 'В IGDB ничего не найдено — при сохранении игра добавится без привязки к базе.'}
                            </div>
                          ) : (
                            <div className="max-h-96 overflow-y-auto divide-y divide-white/[0.06]">
                              {filteredIgdbResults.map((item) => (
                                <button
                                  key={`igdb-${item.igdb_id}`}
                                  type="button"
                                  onClick={() => handleSelectIgdbItem(item)}
                                  className="w-full px-3.5 py-2 flex items-center gap-3 text-left hover:bg-[#141419] transition-colors cursor-pointer"
                                >
                                  <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                                    <PosterImage
                                      src={item.poster_url}
                                      alt={item.name}
                                      compact
                                      isGame
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium text-[#F5F3EE] truncate">
                                      {item.name}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9A968E]">
                                      {item.release_date && (
                                        <span className="font-mono tabular-nums">
                                          {item.release_date.slice(0, 4)}
                                        </span>
                                      )}
                                      {item.igdb_rating !== null && (
                                        <>
                                          {item.release_date && <span aria-hidden="true">·</span>}
                                          <span className="font-mono tabular-nums text-[#D4A853]">
                                            ★ {item.igdb_rating.toFixed(1)}
                                          </span>
                                        </>
                                      )}
                                      {item.platforms.length > 0 && (
                                        <>
                                          {(item.release_date || item.igdb_rating !== null) && (
                                            <span aria-hidden="true">·</span>
                                          )}
                                          <span className="truncate">
                                            {item.platforms.slice(0, 3).join(', ')}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                  <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="px-3.5 py-2 border-t border-white/[0.06] bg-[#141419]/60 text-[11px] text-[#9A968E]">
                            Выберите игру из каталога сайта или из IGDB, либо нажмите «Сохранить»,
                            чтобы добавить вручную.
                          </div>
                        </>
                      ) : isReadingDomain ? (
                        <>
                          {/* Stacked Result Group 1: Manga · MangaDex */}
                          <div className="px-3.5 py-2 border-y border-white/10 bg-[#141419]/80 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]">
                              Манга · MangaDex
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                              {mangadexSearching
                                ? 'Поиск...'
                                : trimmedTitleQuery.length < 2
                                  ? 'от 2 символов'
                                  : filteredMangaDexResults.length}
                            </span>
                          </div>

                          {trimmedTitleQuery.length < 2 ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                              Введите минимум 2 символа для поиска в MangaDex.
                            </div>
                          ) : mangadexSearching ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                              Ищем мангу в MangaDex...
                            </div>
                          ) : mangadexError ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#FDE68A]">
                              {mangadexError}
                            </div>
                          ) : mangadexHasSearched && filteredMangaDexResults.length === 0 ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                              {mangadexResults.length > 0
                                ? 'Вся найденная манга уже показана в каталоге сайта выше.'
                                : 'В MangaDex совпадений не найдено.'}
                            </div>
                          ) : (
                            <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.06]">
                              {filteredMangaDexResults.map((item) => (
                                <button
                                  key={`md-${item.mangadex_id}`}
                                  type="button"
                                  onClick={() => handleSelectMangaDexItem(item)}
                                  className="w-full px-3.5 py-2 flex items-center gap-3 text-left hover:bg-[#141419] transition-colors cursor-pointer"
                                >
                                  <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                                    <PosterImage
                                      src={item.poster_url}
                                      alt={item.name}
                                      compact
                                      isReading
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium text-[#F5F3EE] truncate">
                                      {item.name}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9A968E]">
                                      <span>Манга</span>
                                      {item.release_date && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            {item.release_date.slice(0, 4)}
                                          </span>
                                        </>
                                      )}
                                      {item.authors.length > 0 && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="truncate">
                                            {item.authors.slice(0, 2).join(', ')}
                                          </span>
                                        </>
                                      )}
                                      {item.genres.length > 0 && item.authors.length === 0 && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="truncate">
                                            {item.genres.slice(0, 3).join(', ')}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                  <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Stacked Result Group 2: Comics · Comic Vine */}
                          <div className="px-3.5 py-2 border-y border-white/10 bg-[#141419]/80 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]">
                              Комиксы · Comic Vine
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                              {comicvineSearching
                                ? 'Поиск...'
                                : trimmedTitleQuery.length < 2
                                  ? 'от 2 символов'
                                  : filteredComicVineResults.length}
                            </span>
                          </div>

                          {trimmedTitleQuery.length < 2 ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                              Введите минимум 2 символа для поиска в Comic Vine.
                            </div>
                          ) : comicvineSearching ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                              Ищем серии комиксов в Comic Vine...
                            </div>
                          ) : comicvineError ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#FDE68A]">
                              {comicvineError}
                            </div>
                          ) : comicvineHasSearched && filteredComicVineResults.length === 0 ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                              {comicvineResults.length > 0
                                ? 'Все найденные серии комиксов уже показаны в каталоге сайта выше.'
                                : 'В Comic Vine совпадений не найдено.'}
                            </div>
                          ) : (
                            <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.06]">
                              {filteredComicVineResults.map((item) => (
                                <button
                                  key={`cv-${item.comicvine_id}`}
                                  type="button"
                                  onClick={() => handleSelectComicVineItem(item)}
                                  className="w-full px-3.5 py-2 flex items-center gap-3 text-left hover:bg-[#141419] transition-colors cursor-pointer"
                                >
                                  <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                                    <PosterImage
                                      src={item.poster_url}
                                      alt={item.name}
                                      compact
                                      isReading
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium text-[#F5F3EE] truncate">
                                      {item.name}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9A968E]">
                                      <span>Комикс</span>
                                      {item.publisher && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="truncate">{item.publisher}</span>
                                        </>
                                      )}
                                      {item.release_date && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            {item.release_date.slice(0, 4)}
                                          </span>
                                        </>
                                      )}
                                      {item.total_issues !== null && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums text-[#D4A853]">
                                            {item.total_issues} вып.
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                  <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="px-3.5 py-2 border-t border-white/[0.06] bg-[#141419]/60 text-[11px] text-[#9A968E]">
                            Выберите тайтл из каталога, MangaDex или Comic Vine, либо нажмите
                            «Сохранить», чтобы добавить вручную.
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="px-3.5 py-2 border-y border-white/10 bg-[#141419]/80 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                              Поиск в TMDB
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                              {tmdbSearching
                                ? 'Поиск...'
                                : trimmedTitleQuery.length < 2
                                  ? 'от 2 символов'
                                  : filteredTmdbResults.length}
                            </span>
                          </div>

                          {trimmedTitleQuery.length < 2 ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                              Введите минимум 2 символа для поиска в базе TMDB.
                            </div>
                          ) : tmdbSearching ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                              Ищем в базе TMDB...
                            </div>
                          ) : tmdbError ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#FDE68A]">
                              {tmdbError} Можно сохранить название без привязки к базе фильмов.
                            </div>
                          ) : tmdbHasSearched && filteredTmdbResults.length === 0 ? (
                            <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                              {tmdbResults.length > 0
                                ? 'Все найденные в TMDB тайтлы уже показаны в каталоге сайта выше.'
                                : 'В TMDB ничего не найдено — при сохранении добавится без привязки к базе фильмов.'}
                            </div>
                          ) : (
                            <div className="max-h-96 overflow-y-auto divide-y divide-white/[0.06]">
                              {filteredTmdbResults.map((item) => (
                                <button
                                  key={`${item.media_type}-${item.tmdb_id}`}
                                  type="button"
                                  onClick={() => handleSelectTmdbItem(item)}
                                  className="w-full px-3.5 py-2 flex items-center gap-3 text-left hover:bg-[#141419] transition-colors cursor-pointer"
                                >
                                  <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                                    <PosterImage src={item.poster_url} alt={item.name} compact />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium text-[#F5F3EE] truncate">
                                      {item.name}
                                    </p>
                                    <div className="flex items-center gap-1.5 text-[11px] text-[#9A968E]">
                                      <span>{item.media_type === 'tv' ? 'Сериал' : 'Фильм'}</span>
                                      {item.release_date && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            {item.release_date.slice(0, 4)}
                                          </span>
                                        </>
                                      )}
                                      {item.tmdb_rating !== null && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums text-[#D4A853]">
                                            ★ {item.tmdb_rating.toFixed(1)}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                  <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="px-3.5 py-2 border-t border-white/[0.06] bg-[#141419]/60 text-[11px] text-[#9A968E]">
                            Выберите тайтл из каталога сайта или из TMDB, либо нажмите «Сохранить»,
                            чтобы добавить без привязки к базе фильмов.
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {!isGamesDomain && (
              <div className="md:col-span-4">
                <label
                  htmlFor="watched-cat"
                  className="block text-xs font-medium text-[#9A968E] mb-1.5"
                >
                  Категория
                </label>
                <select
                  id="watched-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TitleCategory)}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                >
                  {(isReadingDomain ? READING_CATEGORY_OPTIONS : CATEGORY_OPTIONS)
                    .filter((o) => o.value !== 'all')
                    .map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {!isGamesDomain &&
              !isReadingDomain &&
              formTargetStatus !== 'watched' &&
              !selectedSiteTitle &&
              !selectedTmdbItem &&
              (category === 'series' || category === 'anime' || category === 'cartoon') && (
                <>
                  <div className="md:col-span-4">
                    <label
                      htmlFor="watched-manual-seasons"
                      className="block text-xs font-medium text-[#9A968E] mb-1.5"
                    >
                      Сезонов (необязательно)
                    </label>
                    <input
                      id="watched-manual-seasons"
                      type="number"
                      min={1}
                      max={50}
                      inputMode="numeric"
                      value={manualSeasonsCount}
                      onChange={(e) => setManualSeasonsCount(e.target.value)}
                      placeholder="Например, 2"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label
                      htmlFor="watched-manual-episodes"
                      className="block text-xs font-medium text-[#9A968E] mb-1.5"
                    >
                      Эпизодов в сезоне (необязательно)
                    </label>
                    <input
                      id="watched-manual-episodes"
                      type="number"
                      min={1}
                      max={1000}
                      inputMode="numeric"
                      value={manualEpisodesCount}
                      onChange={(e) => setManualEpisodesCount(e.target.value)}
                      placeholder="Например, 12"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                </>
              )}

            {formTargetStatus === 'watched' && (
              <>
                <div className={isGamesDomain ? 'md:col-span-6' : 'md:col-span-4'}>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="watched-date"
                      className="block text-xs font-medium text-[#9A968E]"
                    >
                      {isGamesDomain
                        ? includeWatchedDay
                          ? 'Дата прохождения'
                          : 'Месяц прохождения'
                        : isReadingDomain
                          ? includeWatchedDay
                            ? 'Дата прочтения'
                            : 'Месяц прочтения'
                          : includeWatchedDay
                            ? 'Дата просмотра'
                            : 'Месяц просмотра'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (includeWatchedDay) {
                          setIncludeWatchedDay(false);
                          setWatchedDate((prev) => prev.slice(0, 7) || getCurrentMonthIso());
                        } else {
                          setIncludeWatchedDay(true);
                          setWatchedDate((prev) => {
                            if (/^\d{4}-\d{2}-\d{2}$/.test(prev)) return prev;
                            const monthPart = /^\d{4}-\d{2}$/.test(prev)
                              ? prev
                              : getCurrentMonthIso();
                            const today = getTodayIso();
                            return monthPart === today.slice(0, 7) ? today : `${monthPart}-01`;
                          });
                        }
                      }}
                      className="text-[11px] font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
                    >
                      {includeWatchedDay ? 'Только месяц' : '+ Указать день'}
                    </button>
                  </div>
                  <input
                    id="watched-date"
                    type={includeWatchedDay ? 'date' : 'month'}
                    required
                    value={watchedDate}
                    onChange={(e) => setWatchedDate(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                  />
                </div>

                <div className={isGamesDomain ? 'md:col-span-6' : 'md:col-span-4'}>
                  <label
                    htmlFor="watched-rating"
                    className="block text-xs font-medium text-[#9A968E] mb-1.5"
                  >
                    Оценка <span className="text-[#D4A853]">*</span>
                  </label>
                  <StarRatingInput
                    id="watched-rating"
                    value={rating}
                    onChange={(next) => {
                      setRating(next);
                      if (next !== null) {
                        setRatingError(false);
                        emitMascotEvent({
                          type: 'rating_selected',
                          rating: next,
                          domain: mediaDomain,
                          titleName:
                            movingEntry?.name ??
                            selectedSiteTitle?.title.name ??
                            selectedTmdbItem?.name ??
                            selectedIgdbItem?.name ??
                            selectedMangaDexItem?.name ??
                            selectedComicVineItem?.name ??
                            (titleQuery.trim() || undefined),
                        });
                      }
                    }}
                    required
                    invalid={ratingError}
                  />
                  {ratingError && (
                    <p className="mt-1 text-[11px] text-[#FCA5A5]">
                      Укажите оценку для раздела «{getWatchStatusLabel('watched', mediaDomain)}».
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="md:col-span-12">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="watched-notes"
                  className="block text-xs font-medium text-[#9A968E]"
                >
                  {formTargetStatus === 'watched'
                    ? 'Отзыв или впечатления (необязательно)'
                    : formTargetStatus === 'watching'
                      ? isGamesDomain
                        ? 'Заметка о прохождении (необязательно)'
                        : isReadingDomain
                          ? 'Заметка о чтении (необязательно)'
                          : 'Заметка о просмотре (необязательно)'
                      : 'Заметка (необязательно)'}
                </label>
                <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                  {notes.length}/1000
                </span>
              </div>
              <textarea
                id="watched-notes"
                rows={formTargetStatus === 'watched' ? 3 : 2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isGamesDomain
                    ? formTargetStatus === 'watched'
                      ? 'Поделитесь впечатлениями после прохождения...'
                      : formTargetStatus === 'watching'
                        ? 'На каком этапе остановились или первые впечатления...'
                        : 'Почему хотите сыграть в эту игру...'
                    : isReadingDomain
                      ? formTargetStatus === 'watched'
                        ? 'Поделитесь впечатлениями после прочтения...'
                        : formTargetStatus === 'watching'
                          ? 'На какой главе или выпуске остановились, первые впечатления...'
                          : 'Почему хотите прочитать эту мангу или комикс...'
                      : formTargetStatus === 'watched'
                        ? 'Поделитесь впечатлениями после просмотра...'
                        : formTargetStatus === 'watching'
                          ? 'На какой серии остановились или первые впечатления...'
                          : 'Почему хотите посмотреть этот тайтл...'
                }
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
              />
              <div className="mt-1.5">
                <WatchedReviewCharHint
                  text={notes}
                  progress={rewardStatusQuery.data}
                  titleId={movingEntry?.title_id ?? selectedSiteTitle?.id ?? null}
                  kind={formTargetStatus === 'watched' ? 'review' : 'note'}
                />
                {formTargetStatus === 'watched' && (
                  <WatchedReviewMotivatorMascot
                    text={notes}
                    rating={rating}
                    domain={mediaDomain}
                    progress={rewardStatusQuery.data}
                    titleId={movingEntry?.title_id ?? selectedSiteTitle?.id ?? null}
                    onThresholdReached={() =>
                      emitMascotEvent({
                        type: 'review_threshold_reached',
                        domain: mediaDomain,
                      })
                    }
                  />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={resetFormState}
              className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={
                createMutation.isPending ||
                moveStatusMutation.isPending ||
                (!movingEntry && !hasSelectedExternalOrSite && !trimmedTitleQuery)
              }
              className="px-5 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 cursor-pointer"
            >
              {moveStatusMutation.isPending || createMutation.isPending
                ? 'Сохраняем...'
                : movingEntry
                  ? isGamesDomain
                    ? 'Перенести в пройдено'
                    : isReadingDomain
                      ? 'Перенести в прочитано'
                      : 'Перенести в просмотрено'
                  : 'Сохранить'}
            </button>
          </div>
        </form>
      )}

      {/* User selector & Filters Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* User list selector dropdown */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2.5">
            <label
              htmlFor="watched-user-select"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A968E] whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 text-[#D4A853]" />
              <span>Пользователь:</span>
            </label>
            <select
              id="watched-user-select"
              aria-label="Выбрать список пользователя"
              value={selectedUserFilter === 'all' ? 'all' : String(selectedUserFilter)}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'all') {
                  setSelectedUserFilter('all');
                } else {
                  const nextId = Number(val);
                  if (Number.isInteger(nextId) && nextId > 0) {
                    setSelectedUserFilter(nextId);
                  }
                }
                setSearchText('');
                setCategoryFilter('all');
              }}
              className="min-w-[210px] px-3 py-2 rounded-lg bg-[#141419]/30 backdrop-blur-md border border-[#D4A853]/35 text-xs font-medium text-[#F5F3EE] focus:border-[#D4A853] focus:bg-[#141419]/45 focus:outline-none transition-colors cursor-pointer"
            >
              <option value="all" className="bg-[#141419] text-[#F5F3EE]">
                Все{totalAllActiveStatusCount > 0 ? ` · ${totalAllActiveStatusCount}` : ''}
              </option>
              {(watchedUsersQuery.data ?? []).map((u) => (
                <option key={u.id} value={u.id} className="bg-[#141419] text-[#F5F3EE]">
                  {u.username}
                  {u.id === user?.id ? ' (Мой список)' : ''} · {getUserStatusCount(u, activeStatus)}
                </option>
              ))}
            </select>
          </div>

          {entries.length > 0 && (
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-[#9A968E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Поиск по названию или отзыву..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#141419]/30 backdrop-blur-md border border-white/15 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:bg-[#141419]/45 focus:outline-none transition-colors"
              />
            </div>
          )}
        </div>

        {entries.length > 0 && (
          <div className="flex items-center gap-4">
            <span className="text-xs text-[#9A968E] font-mono tabular-nums whitespace-nowrap">
              Показано: {filteredEntries.length}
            </span>
            {!isGamesDomain && (
              <select
                aria-label="Фильтр по категории"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as TitleCategory | 'all')}
                className="px-3 py-2 rounded-lg bg-[#141419] border border-white/10 text-xs text-[#F5F3EE] focus:border-[#D4A853]"
              >
                {(isReadingDomain ? READING_CATEGORY_OPTIONS : CATEGORY_OPTIONS).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Layered Vertical Carousel Deck: inactive sub-sections peek behind the open panel */}
      <div className="relative -mx-4 sm:mx-0 pt-[84px] sm:pt-[92px]">
        {/* Background Layer 2 (furthest behind) */}
        {(() => {
          const Back2Icon = getStatusIcon(thirdPeekStatus);
          const bgUrl = getTabBgUrl(thirdPeekStatus, mediaDomain);
          const thirdLabel = getWatchStatusLabel(thirdPeekStatus, mediaDomain);
          return (
            <button
              key={`peek2-${thirdPeekStatus}-${carouselAnimKey}`}
              type="button"
              onClick={() => switchWatchStatus(thirdPeekStatus)}
              aria-label={`Открыть раздел «${thirdLabel}»`}
              className={`absolute inset-x-6 sm:inset-x-10 top-0 h-[150px] z-10 rounded-2xl border border-white/[0.08] bg-[#121218]/85 px-4 sm:px-6 pt-2.5 text-left transition-all duration-300 hover:bg-[#171721] hover:border-white/20 hover:-translate-y-1 cursor-pointer overflow-hidden ${
                carouselAnimKey > 0 ? 'animate-carousel-peek-shift' : ''
              }`}
            >
              {bgUrl && (
                <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 z-0">
                  <img
                    src={bgUrl}
                    alt=""
                    className="w-full h-full object-cover object-center opacity-35"
                  />
                  <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/70 via-[#121218]/60 to-[#0B0B0E]/85" />
                </div>
              )}
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Back2Icon className="w-3.5 h-3.5 text-[#9A968E] shrink-0" />
                  <span className="text-xs font-semibold text-[#9A968E] truncate">
                    {thirdLabel}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#68655F] shrink-0">
                    {tabCounts[thirdPeekStatus]}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#68655F] whitespace-nowrap shrink-0">
                  <span>Открыть</span>
                  <ArrowUp className="w-3 h-3" />
                </span>
              </div>
            </button>
          );
        })()}

        {/* Background Layer 1 (directly behind open section) */}
        {(() => {
          const Back1Icon = getStatusIcon(nextPeekStatus);
          const back1Items = entriesByStatus[nextPeekStatus];
          const previewNames = back1Items.slice(0, 3).map((item) => item.name);
          const bgUrl = getTabBgUrl(nextPeekStatus, mediaDomain);
          const nextLabel = getWatchStatusLabel(nextPeekStatus, mediaDomain);
          return (
            <button
              key={`peek1-${nextPeekStatus}-${carouselAnimKey}`}
              type="button"
              onClick={() => switchWatchStatus(nextPeekStatus)}
              aria-label={`Поднять раздел «${nextLabel}»`}
              className={`absolute inset-x-3 sm:inset-x-5 top-[40px] sm:top-[44px] h-[175px] z-20 rounded-2xl border border-white/[0.14] bg-[#15151E]/95 shadow-[0_-10px_30px_rgba(0,0,0,0.45)] px-4 sm:px-6 pt-3 text-left transition-all duration-300 hover:border-[#D4A853]/45 hover:bg-[#1A1A25] hover:-translate-y-1 cursor-pointer overflow-hidden group ${
                carouselAnimKey > 0 ? 'animate-carousel-peek-shift' : ''
              }`}
            >
              {bgUrl && (
                <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 z-0">
                  <img
                    src={bgUrl}
                    alt=""
                    className="w-full h-full object-cover object-center opacity-40"
                  />
                  <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/68 via-[#15151E]/58 to-[#0B0B0E]/85" />
                </div>
              )}
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Back1Icon className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold text-[#E8E4DC] group-hover:text-[#F5F3EE] whitespace-nowrap">
                    {nextLabel}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#D4A853] shrink-0">
                    {tabCounts[nextPeekStatus]}
                  </span>
                  {previewNames.length > 0 && (
                    <span className="hidden md:inline text-xs text-[#68655F] truncate">
                      · {previewNames.join(', ')}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D4A853]/85 group-hover:text-[#D4A853] whitespace-nowrap shrink-0">
                  <span>Поднять</span>
                  <ArrowUp className="w-3 h-3 transition-transform duration-200 group-hover:-translate-y-0.5" />
                </span>
              </div>

              {/* Subtle blurred preview strip of the next section's cards behind the open panel */}
              {back1Items.length > 0 && (
                <div
                  aria-hidden="true"
                  className="relative z-10 mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 opacity-35 pointer-events-none"
                >
                  {back1Items.slice(0, 4).map((preview) => (
                    <div
                      key={preview.id}
                      className="flex items-center gap-2.5 p-2 rounded-lg bg-[#0B0B0E]/60 border border-white/[0.05]"
                    >
                      <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#0B0B0E] shrink-0">
                        <PosterImage
                          src={preview.title?.poster_url ?? null}
                          alt=""
                          compact
                          isGame={isGamesDomain}
                          isReading={isReadingDomain}
                        />
                      </div>
                      <span className="text-[11px] text-[#9A968E] truncate">{preview.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </button>
          );
        })()}

        {/* Exiting Foreground Section (animates DOWN and fades as the next rises up) */}
        {exitingStatus &&
          (() => {
            const ExitIcon = getStatusIcon(exitingStatus);
            const exitEntries = filterEntriesForStatus(exitingStatus);
            const bgUrl = getTabBgUrl(exitingStatus, mediaDomain);
            return (
              <div
                key={`exit-${exitingStatus}-${carouselAnimKey}`}
                aria-hidden="true"
                className="absolute inset-x-0 top-[84px] sm:top-[92px] z-[25] rounded-2xl border border-white/10 bg-[#111116]/33 backdrop-blur-md px-2 py-4 sm:p-6 max-h-[520px] overflow-hidden pointer-events-none animate-carousel-drop-down"
              >
                {bgUrl && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-x-0 top-0 z-0 overflow-hidden md:inset-0"
                  >
                    <img
                      src={bgUrl}
                      alt=""
                      className="w-full h-auto min-h-[220px] sm:min-h-[250px] max-h-[420px] object-cover object-center opacity-45 md:opacity-40 md:h-full md:min-h-0 md:max-h-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/25 via-[#111116]/12 to-[#111116]/33 md:from-[#0B0B0E]/33 md:via-[#111116]/20 md:to-[#0B0B0E]/35" />
                  </div>
                )}
                <div className="relative z-10 space-y-5">
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <ExitIcon className="w-4 h-4 text-[#D4A853]" />
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE]">
                        {getWatchStatusLabel(exitingStatus, mediaDomain)}
                      </h2>
                      <span className="font-mono text-xs tabular-nums text-[#9A968E]">
                        {tabCounts[exitingStatus]}
                      </span>
                    </div>
                  </div>
                  <div className={bgUrl ? 'pt-24 sm:pt-28 md:pt-0' : ''}>
                    {exitEntries.length > 0 ? (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 opacity-80">
                        {exitEntries.slice(0, 4).map((entry) => renderEntryCard(entry))}
                      </div>
                    ) : (
                      <div className="py-10 text-center text-sm text-[#68655F]">
                        Список пуст
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Active Foreground Section (rises UP smoothly into top layer) */}
        {(() => {
          const ActiveIcon = getStatusIcon(activeStatus);
          const groupedUserSections = groupEntriesByUser(filteredEntries);
          const bgUrl = getTabBgUrl(activeStatus, mediaDomain);
          const activeStatusLabel = getWatchStatusLabel(activeStatus, mediaDomain);
          return (
            <div
              key={`active-${activeStatus}-${carouselAnimKey}`}
              role="tabpanel"
              aria-label={activeStatusLabel}
              className={`relative z-30 rounded-2xl border border-[#D4A853]/25 bg-[#111116]/33 backdrop-blur-md shadow-[0_-18px_48px_rgba(0,0,0,0.72)] px-2 py-4 sm:p-6 overflow-hidden ${
                carouselAnimKey > 0 ? 'animate-carousel-rise-up' : ''
              }`}
            >
              {bgUrl && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-x-0 top-0 z-0 overflow-hidden md:inset-0"
                >
                  <img
                    src={bgUrl}
                    alt=""
                    className={`w-full h-auto min-h-[220px] sm:min-h-[250px] max-h-[420px] object-cover md:h-full md:min-h-0 md:max-h-none ${
                      activeStatus === 'watching' && isGamesDomain
                        ? 'object-[center_22%] opacity-50 md:opacity-40'
                        : activeStatus === 'watched' && isGamesDomain
                          ? 'object-[center_32%] opacity-55 md:opacity-45'
                          : activeStatus === 'plan_to_watch' && isGamesDomain
                            ? 'object-[center_25%] opacity-55 md:opacity-45'
                            : activeStatus === 'watching'
                              ? 'object-center opacity-50 md:opacity-40'
                              : 'object-center opacity-55 md:opacity-45'
                    }`}
                  />
                  <div
                    className={`absolute inset-0 bg-gradient-to-b ${
                      activeStatus === 'watching'
                        ? 'from-[#0B0B0E]/25 via-[#111116]/12 to-[#111116]/33 md:from-[#0B0B0E]/33 md:via-[#111116]/20 md:to-[#0B0B0E]/35'
                        : 'from-[#0B0B0E]/24 via-[#111116]/10 to-[#111116]/33 md:from-[#0B0B0E]/28 md:via-[#111116]/16 md:to-[#0B0B0E]/33'
                    }`}
                  />
                </div>
              )}

              <div className="relative z-10 space-y-5">
                {/* Active Deck Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-1.5 sm:px-0 pb-3.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ActiveIcon className="w-4 h-4 text-[#D4A853] shrink-0" />
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] truncate">
                      {activeStatusLabel}
                    </h2>
                    <span className="font-mono text-xs tabular-nums text-[#D4A853] shrink-0">
                      {tabCounts[activeStatus]}
                    </span>
                  </div>

                  {user && activeStatus === 'watched' && (
                    <button
                      type="button"
                      onClick={() =>
                        setCollectionModalState({ open: true, mode: 'create', collection: null })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/10 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853]/20 hover:border-[#D4A853]/60 transition-colors cursor-pointer shrink-0"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Создать коллекцию</span>
                    </button>
                  )}
                </div>

                {/* Active List Content */}
                <div className={bgUrl ? 'pt-24 sm:pt-28 md:pt-0' : ''}>
                {(() => {
                  const relevantCollections =
                    activeStatus === 'watched'
                      ? isViewingAll
                        ? domainCollections
                        : domainCollections.filter((col) => col.user_id === selectedUserFilter)
                      : [];
                  const emptyCollections = relevantCollections.filter(
                    (col) => col.entry_ids.length === 0
                  );
                  const singleUserUnits = !isViewingAll
                    ? buildDisplayUnits(filteredEntries, relevantCollections, searchText)
                    : [];

                  // Include users who only have empty collections when viewing all on 'watched' tab
                  const allUserSectionsWithEmptyCollections = isViewingAll
                    ? (() => {
                        const sections = [...groupedUserSections];
                        const existingUserIds = new Set(sections.map((s) => s.userId));
                        const q = searchText.trim().toLowerCase();
                        for (const col of emptyCollections) {
                          if (existingUserIds.has(col.user_id)) continue;
                          if (
                            q &&
                            !col.name.toLowerCase().includes(q) &&
                            !(col.notes ?? '').toLowerCase().includes(q)
                          ) {
                            continue;
                          }
                          existingUserIds.add(col.user_id);
                          sections.push({
                            userId: col.user_id,
                            username: col.username,
                            items: [],
                          });
                        }
                        return sections;
                      })()
                    : [];

                  if (watchedQuery.isLoading) {
                    return (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        {[1, 2, 3, 4].map((n) => (
                          <div
                            key={n}
                            className="h-40 rounded-xl bg-[#16161D]/80 animate-pulse border border-white/[0.06]"
                          />
                        ))}
                      </div>
                    );
                  }
                  if (watchedQuery.isError) {
                    return (
                      <div className="p-6 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 text-sm text-[#FCA5A5]">
                        Не удалось загрузить список тайтлов. Обновите страницу.
                      </div>
                    );
                  }
                  if (entries.length === 0 && emptyCollections.length === 0) {
                    return (
                      <div className="p-10 sm:p-12 rounded-xl border border-white/[0.06] bg-[#16161D]/70 backdrop-blur-[2px] text-center space-y-3">
                        <WatchedEmptyStateMascots
                          kind="empty_list"
                          domain={mediaDomain}
                          activeStatus={activeStatus}
                        />
                        <ActiveIcon className="w-7 h-7 text-[#D4A853]/70 mx-auto" />
                        <p className="font-display text-xl text-[#F5F3EE]">
                          {isViewingAll
                            ? isGamesDomain
                              ? activeStatus === 'watched'
                                ? 'Список пройденных игр пока пуст'
                                : activeStatus === 'watching'
                                  ? 'В разделе «Играю» пока нет игр'
                                  : 'В разделе «Запланировано» пока нет игр'
                              : isReadingDomain
                                ? activeStatus === 'watched'
                                  ? 'Список прочитанного пока пуст'
                                  : activeStatus === 'watching'
                                    ? 'В разделе «Читаю» пока нет манги и комиксов'
                                    : 'В разделе «Запланировано» пока нет манги и комиксов'
                                : activeStatus === 'watched'
                                  ? 'Список просмотренного пока пуст'
                                  : activeStatus === 'watching'
                                    ? 'В разделе «Смотрю» пока нет тайтлов'
                                    : 'В разделе «Запланировано» пока нет тайтлов'
                            : isViewingOwnList
                              ? isGamesDomain
                                ? activeStatus === 'watched'
                                  ? 'Ваш список пройденных игр пока пуст'
                                  : activeStatus === 'watching'
                                    ? 'Вы пока не отметили игры в «Играю»'
                                    : 'В вашем разделе «Запланировано» пока нет игр'
                                : isReadingDomain
                                  ? activeStatus === 'watched'
                                    ? 'Ваш список прочитанного пока пуст'
                                    : activeStatus === 'watching'
                                      ? 'Вы пока не отметили тайтлы в «Читаю»'
                                      : 'В вашем разделе «Запланировано» пока нет манги и комиксов'
                                  : activeStatus === 'watched'
                                    ? 'Ваш список просмотренного пока пуст'
                                    : activeStatus === 'watching'
                                      ? 'Вы пока не отметили тайтлы в «Смотрю»'
                                      : 'В вашем разделе «Запланировано» пока пусто'
                              : `У пользователя ${selectedUser?.username ?? ''} в разделе «${activeStatusLabel}» пока пусто`}
                        </p>
                        <p className="text-sm text-[#9A968E] max-w-md mx-auto">
                          {isGamesDomain
                            ? activeStatus === 'watched'
                              ? isViewingAll || isViewingOwnList
                                ? 'Отмечайте пройденные игры из каталога сайта или IGDB, выставляйте оценки и оставляйте отзывы.'
                                : 'Выберите другого участника из списка выше или добавьте пройденную игру в свой профиль.'
                              : activeStatus === 'watching'
                                ? 'Добавляйте сюда игры, которые проходите сейчас, или переносите их из «Запланировано».'
                                : 'Сохраняйте интересные игры на будущее и в один клик переносите их в «Играю» или «Пройдено».'
                            : isReadingDomain
                              ? activeStatus === 'watched'
                                ? isViewingAll || isViewingOwnList
                                  ? 'Отмечайте прочитанную мангу и комиксы из MangaDex и Comic Vine, выставляйте оценки и оставляйте отзывы.'
                                  : 'Выберите другого участника из списка выше или добавьте прочитанный тайтл в свой профиль.'
                                : activeStatus === 'watching'
                                  ? 'Добавляйте сюда мангу и комиксы, которые читаете сейчас, и отмечайте том, главу или выпуск.'
                                  : 'Сохраняйте интересную мангу и комиксы на будущее и в один клик переносите их в «Читаю» или «Прочитано».'
                              : activeStatus === 'watched'
                                ? isViewingAll || isViewingOwnList
                                  ? 'Отмечайте фильмы, сериалы и аниме после просмотра, выставляйте оценки и оставляйте отзывы.'
                                  : 'Выберите другого участника из списка выше или добавьте просмотренный тайтл в свой профиль.'
                                : activeStatus === 'watching'
                                  ? 'Добавляйте сюда то, что смотрите сейчас, или переносите тайтлы из «Запланировано».'
                                  : 'Сохраняйте интересные тайтлы на будущее и в один клик переносите их в «Смотрю» или «Просмотрено».'}
                        </p>
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() => handleOpenAddFormForStatus(activeStatus)}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {isViewingAll || isViewingOwnList
                                ? activeStatus === 'watched'
                                  ? isGamesDomain
                                    ? 'Добавить первую игру'
                                    : 'Добавить первый тайтл'
                                  : `Добавить в «${activeStatusLabel}»`
                                : 'Добавить в свой список'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  }
                  if (
                    isViewingAll
                      ? allUserSectionsWithEmptyCollections.length === 0
                      : singleUserUnits.length === 0
                  ) {
                    return (
                      <div className="p-10 rounded-xl border border-white/[0.06] bg-[#16161D]/70 text-center text-sm text-[#9A968E] space-y-2">
                        <WatchedEmptyStateMascots
                          kind="no_search_results"
                          domain={mediaDomain}
                          activeStatus={activeStatus}
                        />
                        <p>По заданному фильтру ничего не найдено.</p>
                      </div>
                    );
                  }
                  if (isViewingAll) {
                    return (
                      <div className="space-y-8">
                        {allUserSectionsWithEmptyCollections.map((section, idx) => {
                          const userCollections =
                            activeStatus === 'watched'
                              ? domainCollections.filter((col) => col.user_id === section.userId)
                              : [];
                          const sectionUnits = buildDisplayUnits(
                            section.items,
                            userCollections,
                            searchText
                          );
                          return (
                            <React.Fragment key={section.userId}>
                              {idx > 0 && (
                                <div className="py-1" role="separator" aria-orientation="horizontal">
                                  <hr className="border-0 h-px bg-white/15" />
                                </div>
                              )}
                              <section
                                aria-label={`Список пользователя ${section.username}`}
                                className="space-y-4"
                              >
                                <div className="flex items-baseline justify-between gap-3 px-1.5 sm:px-0">
                                  <div className="flex items-baseline gap-2.5 min-w-0">
                                    <h3 className="font-display text-2xl font-semibold text-[#F5F3EE] truncate">
                                      {section.username}
                                    </h3>
                                    {section.userId === user?.id && (
                                      <span className="text-xs font-medium text-[#D4A853] shrink-0">
                                        (Мой список)
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-xs font-mono tabular-nums text-[#9A968E] shrink-0">
                                    {isGamesDomain ? 'Игр' : 'Тайтлов'}: {section.items.length}
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-5">
                                  {sectionUnits.map((unit) =>
                                    unit.kind === 'collection' ? (
                                      <WatchedCollectionCard
                                        key={`col-${unit.collection.id}`}
                                        collection={unit.collection}
                                        entries={unit.entries}
                                        totalEntriesCount={unit.collection.entry_ids.length}
                                        isGamesDomain={isGamesDomain}
                                        mediaDomain={mediaDomain}
                                        isExpanded={expandedCollectionIds.has(unit.collection.id)}
                                        canManage={Boolean(
                                          user?.role === 'admin' ||
                                            (user && user.id === unit.collection.user_id)
                                        )}
                                        isSavingReview={updateCollectionMutation.isPending}
                                        onToggleExpand={toggleCollectionExpanded}
                                        onOpenEditModal={(col) =>
                                          setCollectionModalState({
                                            open: true,
                                            mode: 'edit',
                                            collection: col,
                                          })
                                        }
                                        onQuickSaveReview={handleQuickSaveCollectionReview}
                                        renderEntryCard={renderEntryCard}
                                      />
                                    ) : (
                                      renderEntryCard(unit.entry)
                                    )
                                  )}
                                </div>
                              </section>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-5">
                      {singleUserUnits.map((unit) =>
                        unit.kind === 'collection' ? (
                          <WatchedCollectionCard
                            key={`col-${unit.collection.id}`}
                            collection={unit.collection}
                            entries={unit.entries}
                            totalEntriesCount={unit.collection.entry_ids.length}
                            isGamesDomain={isGamesDomain}
                            mediaDomain={mediaDomain}
                            isExpanded={expandedCollectionIds.has(unit.collection.id)}
                            canManage={Boolean(
                              user?.role === 'admin' ||
                                (user && user.id === unit.collection.user_id)
                            )}
                            isSavingReview={updateCollectionMutation.isPending}
                            onToggleExpand={toggleCollectionExpanded}
                            onOpenEditModal={(col) =>
                              setCollectionModalState({
                                open: true,
                                mode: 'edit',
                                collection: col,
                              })
                            }
                            onQuickSaveReview={handleQuickSaveCollectionReview}
                            renderEntryCard={renderEntryCard}
                          />
                        ) : (
                          renderEntryCard(unit.entry)
                        )
                      )}
                    </div>
                  );
                })()}
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Expanded Watched Title Modal (~67% viewport) with stacked multi-user reviews */}
      {selectedEntry && (() => {
        const selectedDomain = getMediaDomainForEntry(selectedEntry.category, selectedEntry.title);
        const selectedIsGame = selectedDomain === 'game';
        const selectedIsReading = selectedDomain === 'reading';
        const selectedPlatforms = selectedEntry.title?.platforms ?? [];
        const selectedAuthors = selectedEntry.title?.authors ?? [];
        const selectedPublisher = selectedEntry.title?.publisher ?? null;
        const selectedTotalIssues = selectedEntry.title?.total_issues ?? null;
        const ratingProvider = selectedIsGame || selectedEntry.title?.igdb_id ? 'IGDB' : 'TMDB';
        const canManageSelected = Boolean(
          user?.role === 'admin' || (user && user.id === selectedEntry.added_by_user_id)
        );
        const backdropUrl = selectedEntry.title?.backdrop_url ?? null;
        const isFullCardBackdrop = Boolean(backdropUrl && backdropUrl !== compactBackdropUrl);
        return (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 sm:p-6 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="watched-detail-modal-heading"
          {...detailBackdropClose}
        >
          <div
            data-quest-clue-surface={`modal:watched-detail:${selectedEntry.id}`}
            data-quest-clue-label="Карточка просмотренного тайтла"
            className="relative w-[94vw] md:w-[78vw] lg:w-[67vw] max-h-[84vh] min-h-[55vh] rounded-2xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cinema backdrop underlay */}
            {backdropUrl && (
              <div
                className={`absolute inset-x-0 top-0 pointer-events-none overflow-hidden ${
                  isFullCardBackdrop ? 'bottom-0' : 'h-[58%]'
                }`}
              >
                <img
                  src={backdropUrl}
                  alt=""
                  aria-hidden="true"
                  onLoad={(e) => {
                    const { naturalWidth, naturalHeight } = e.currentTarget;
                    if (naturalWidth > 0 && (naturalWidth < 640 || naturalHeight < 360)) {
                      setCompactBackdropUrl(backdropUrl);
                    }
                  }}
                  className="w-full h-full object-cover object-center opacity-55"
                />
                <div
                  className={`absolute inset-0 ${
                    isFullCardBackdrop
                      ? 'bg-gradient-to-b from-[#0B0B0E]/20 via-[#141419]/55 via-45% to-[#141419]/75'
                      : 'bg-gradient-to-b from-[#0B0B0E]/15 via-[#141419]/55 via-65% to-[#141419]/90'
                  }`}
                />
              </div>
            )}

            {/* Top-left action: Delete */}
            {canManageSelected && (
              <div className="absolute top-4 left-4 z-10">
                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(selectedEntry.id)}
                  title={`Удалить «${selectedEntry.name}»`}
                  aria-label={`Удалить ${selectedEntry.name}`}
                  className="p-2 rounded-lg bg-[#0B0B0E]/60 backdrop-blur-md border border-white/15 text-[#9A968E] hover:text-[#EF4444] hover:border-[#EF4444]/40 disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            )}

            {/* Top-right actions: Watch/Steam/IGDB/MangaDex/ComicVine + Close */}
            <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
              <WatchRezkaButton
                titleName={selectedEntry.name}
                category={selectedEntry.category}
                title={selectedEntry.title}
                className="bg-[#0B0B0E]/65 backdrop-blur-md py-2 px-3"
              />
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                aria-label="Закрыть карточку тайтла"
                className="p-2 rounded-lg bg-[#0B0B0E]/60 backdrop-blur-md border border-white/15 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/30 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="relative z-[1] flex-1 overflow-y-auto overscroll-contain px-6 sm:px-8 pt-16 sm:pt-20 pb-7">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-start">
                {/* Left column: Poster + Club Rating Summary */}
                <div className="md:col-span-4 space-y-4">
                  <div className="w-40 sm:w-48 md:w-full mx-auto md:mx-0 aspect-[2/3] rounded-xl overflow-hidden bg-[#0B0B0E]/80 border border-white/15 shadow-xl">
                    <PosterImage
                      src={selectedEntry.title?.poster_url ?? null}
                      alt={selectedEntry.name}
                      isGame={selectedIsGame}
                      isReading={selectedIsReading}
                    />
                  </div>

                  <div className="p-4 rounded-xl bg-[#0B0B0E]/45 backdrop-blur-md border border-white/12 space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-[#9A968E]">
                        {selectedIsGame
                          ? 'Прошли'
                          : selectedIsReading
                            ? 'Прочитали'
                            : 'Посмотрели'}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
                        {modalReviews.length}
                      </span>
                    </div>
                    {averageClubRating !== null && (
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-[#9A968E]">Средняя оценка</span>
                        <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-[#D4A853]">
                          <Star className="w-3.5 h-3.5 fill-current" />
                          <span>{averageClubRating.toFixed(1)}/5</span>
                        </span>
                      </div>
                    )}

                    {user && (selectedEntry.added_by_user_id !== user.id || selectedEntry.lot_status !== 'in_lots') && (
                      <div className="pt-2.5 border-t border-white/[0.08] space-y-2">
                        <span className="block text-[11px] font-medium text-[#9A968E]">
                          {selectedEntry.added_by_user_id !== user.id
                            ? 'В свой список и лоты'
                            : 'Аукцион'}
                        </span>
                        <QuickAddToListMenu
                          titleName={selectedEntry.name}
                          currentOwnStatus={getMyStatusForEntry(selectedEntry)}
                          mediaDomain={selectedDomain}
                          showListOptions={selectedEntry.added_by_user_id !== user.id}
                          lotStatus={selectedEntry.lot_status}
                          isPromotingLot={
                            promoteLotMutation.isPending &&
                            promoteLotMutation.variables === selectedEntry.id
                          }
                          onPromoteLot={() => promoteLotMutation.mutate(selectedEntry.id)}
                          isPending={false}
                          pendingStatus={null}
                          onPrimaryClick={
                            selectedEntry.added_by_user_id !== user.id
                              ? () =>
                                  setQuickAddModalState({
                                    entry: selectedEntry,
                                    initialStatus: selectedEntry.watch_status,
                                  })
                              : undefined
                          }
                          onSelectStatus={(watch_status) =>
                            setQuickAddModalState({
                              entry: selectedEntry,
                              initialStatus: watch_status,
                            })
                          }
                          fullWidth
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Right column: Full title metadata, description, and user reviews */}
                <div className="md:col-span-8 flex flex-col min-w-0 pt-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E] mb-2">
                    <span className="text-[#D4A853] font-medium">
                      {CATEGORY_LABELS[selectedEntry.category]}
                    </span>
                    {selectedEntry.lot_status === 'winner' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#86EFAC]">
                          <Trophy className="w-3 h-3 shrink-0" />
                          <span>Победитель</span>
                        </span>
                      </>
                    )}
                    {selectedEntry.lot_status === 'in_lots' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#D4A853]">
                          <Gavel className="w-3 h-3 shrink-0" />
                          <span>В аукционе</span>
                        </span>
                      </>
                    )}
                    {selectedEntry.title?.release_date && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {selectedEntry.title.release_date}
                        </span>
                      </>
                    )}
                    {selectedTotalIssues !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Выпусков: {selectedTotalIssues}
                        </span>
                      </>
                    )}
                    {selectedEntry.title?.tmdb_rating !== null &&
                      selectedEntry.title?.tmdb_rating !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#D4A853] font-semibold">
                            ★ {selectedEntry.title.tmdb_rating.toFixed(1)} {ratingProvider}
                          </span>
                        </>
                      )}
                  </div>

                  <h2
                    id="watched-detail-modal-heading"
                    className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] leading-tight pr-8 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]"
                  >
                    {selectedEntry.name}
                  </h2>

                  {selectedEntry.title?.original_name &&
                    selectedEntry.title.original_name !== selectedEntry.name && (
                      <p className="mt-1 text-sm text-[#9A968E]">
                        {selectedEntry.title.original_name}
                      </p>
                    )}

                  {selectedPlatforms.length > 0 && (
                    <p className="mt-2.5 text-xs text-[#D4A853]/95">
                      Платформы: {selectedPlatforms.join(' · ')}
                    </p>
                  )}

                  {selectedPublisher && (
                    <p className="mt-2.5 text-xs text-[#D4A853]/95">
                      Издатель: {selectedPublisher}
                    </p>
                  )}

                  {selectedAuthors.length > 0 && (
                    <p className="mt-2 text-xs text-[#D4A853]/95">
                      Авторы: {selectedAuthors.join(', ')}
                    </p>
                  )}

                  {selectedEntry.title && selectedEntry.title.genres.length > 0 && (
                    <p className="mt-2 text-xs text-[#B8B3AA]">
                      {selectedEntry.title.genres.join(' · ')}
                    </p>
                  )}

                  <div className="mt-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#B8B3AA] mb-1.5">
                      Описание
                    </h3>
                    {selectedEntry.title?.overview ? (
                      <p className="text-sm text-[#E8E4DC] leading-relaxed whitespace-pre-line">
                        {selectedEntry.title.overview}
                      </p>
                    ) : (
                      <p className="text-sm text-[#9A968E] italic">
                        {selectedIsGame
                          ? 'Описание для этой игры не указано.'
                          : 'Описание для этого тайтла не указано.'}
                      </p>
                    )}
                  </div>

                  {/* Stacked multi-user reviews directly under Описание */}
                  <section
                    aria-label="Отзывы пользователей"
                    className="mt-6 pt-5 border-t border-white/15 space-y-4"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                        Отзывы пользователей
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-[#B8B3AA]">
                        {reviewsQuery.isLoading ? '...' : `Всего записей: ${modalReviews.length}`}
                      </span>
                    </div>

                    {reviewsQuery.isLoading ? (
                      <div className="space-y-3">
                        <div className="h-20 rounded-xl bg-[#0B0B0E]/45 backdrop-blur-md animate-pulse border border-white/10" />
                        <div className="h-20 rounded-xl bg-[#0B0B0E]/45 backdrop-blur-md animate-pulse border border-white/10" />
                      </div>
                    ) : reviewsQuery.isError ? (
                      <div className="p-4 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/15 backdrop-blur-md text-xs text-[#FCA5A5]">
                        Не удалось загрузить отзывы пользователей.
                      </div>
                    ) : modalReviews.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#0B0B0E]/45 backdrop-blur-md border border-white/12 text-xs text-[#B8B3AA]">
                        {selectedIsGame
                          ? 'Пока никто из участников не отметил эту игру пройденной.'
                          : selectedIsReading
                            ? 'Пока никто из участников не отметил этот тайтл прочитанным.'
                            : 'Пока никто из участников не отметил этот тайтл просмотренным.'}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {modalReviews.map((review) => {
                          const isOwnReview = user?.id === review.added_by_user_id;
                          const canEditReview = Boolean(
                            user && (user.role === 'admin' || user.id === review.added_by_user_id)
                          );
                          const isEditingThisReview = editingEntryId === review.id;
                          const reviewDate = formatDateRu(review.watched_date);

                          return (
                            <div
                              key={review.id}
                              className={`p-4 rounded-xl bg-[#0B0B0E]/45 backdrop-blur-md border space-y-2.5 ${
                                isEditingThisReview ? 'border-[#D4A853]/50' : 'border-white/12'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-semibold text-[#F5F3EE]">
                                    {review.added_by_username}
                                  </span>
                                  {isOwnReview && (
                                    <span className="text-[#D4A853] font-medium">(Вы)</span>
                                  )}
                                  <span className="text-[#68655F]" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums text-[#B8B3AA]">
                                    {reviewDate}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {!isEditingThisReview &&
                                    (review.rating !== null ? (
                                      <StarRatingDisplay rating={review.rating} />
                                    ) : (
                                      <span className="text-[11px] text-[#9A968E]/80 italic">
                                        Без оценки
                                      </span>
                                    ))}
                                  {canEditReview && !isEditingThisReview && (
                                    <button
                                      type="button"
                                      onClick={() => startEditingEntryNotes(review)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/15 bg-[#141419]/60 backdrop-blur-sm text-[11px] font-medium text-[#D4A853] hover:border-[#D4A853]/50 hover:bg-[#D4A853]/15 transition-colors cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3 shrink-0" />
                                      <span>
                                        {review.notes
                                          ? 'Изменить'
                                          : review.rating === null
                                            ? 'Оценить'
                                            : 'Добавить отзыв'}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isEditingThisReview ? (
                                <div className="space-y-3 pt-1">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                      <span className="block text-[11px] font-medium text-[#9A968E]">
                                        Оценка{' '}
                                        {(isOwnReview || review.rating !== null) && (
                                          <span className="text-[#D4A853]">*</span>
                                        )}
                                      </span>
                                      <StarRatingInput
                                        id={`edit-review-rating-${review.id}`}
                                        value={editRatingDraft}
                                        onChange={(next) => {
                                          setEditRatingDraft(next);
                                          if (next !== null) {
                                            setEditRatingError(false);
                                            emitMascotEvent({
                                              type: 'rating_selected',
                                              rating: next,
                                              domain: selectedDomain,
                                              titleName: selectedEntry.name,
                                            });
                                          }
                                        }}
                                        required={isOwnReview || review.rating !== null}
                                        invalid={editRatingError}
                                      />
                                      {editRatingError ? (
                                        <p className="text-[11px] text-[#FCA5A5]">
                                          Поставьте оценку от 0.5 до 5 звёзд.
                                        </p>
                                      ) : isOwnReview &&
                                        review.rating === null &&
                                        editRatingDraft === null ? (
                                        <p className="text-[11px] text-[#D4A853]/90">
                                          У этой записи ещё нет оценки — выберите звёзды, чтобы
                                          сохранить.
                                        </p>
                                      ) : null}
                                    </div>

                                    <div className="space-y-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <label
                                          htmlFor={`edit-review-date-${review.id}`}
                                          className="block text-[11px] font-medium text-[#9A968E]"
                                        >
                                          {selectedIsGame
                                            ? editIncludeWatchedDay
                                              ? 'Дата прохождения'
                                              : 'Месяц прохождения'
                                            : selectedIsReading
                                              ? editIncludeWatchedDay
                                                ? 'Дата прочтения'
                                                : 'Месяц прочтения'
                                              : editIncludeWatchedDay
                                                ? 'Дата просмотра'
                                                : 'Месяц просмотра'}
                                        </label>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (editIncludeWatchedDay) {
                                              setEditIncludeWatchedDay(false);
                                              setEditWatchedDateDraft(
                                                (prev) => prev.slice(0, 7) || getCurrentMonthIso()
                                              );
                                            } else {
                                              setEditIncludeWatchedDay(true);
                                              setEditWatchedDateDraft((prev) => {
                                                if (/^\d{4}-\d{2}-\d{2}$/.test(prev)) return prev;
                                                const monthPart = /^\d{4}-\d{2}$/.test(prev)
                                                  ? prev
                                                  : getCurrentMonthIso();
                                                const today = getTodayIso();
                                                return monthPart === today.slice(0, 7)
                                                  ? today
                                                  : `${monthPart}-01`;
                                              });
                                            }
                                          }}
                                          className="text-[11px] font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
                                        >
                                          {editIncludeWatchedDay ? 'Только месяц' : '+ Указать день'}
                                        </button>
                                      </div>
                                      <input
                                        id={`edit-review-date-${review.id}`}
                                        type={editIncludeWatchedDay ? 'date' : 'month'}
                                        required
                                        value={editWatchedDateDraft}
                                        onChange={(e) => setEditWatchedDateDraft(e.target.value)}
                                        className="w-full px-3 py-1.5 rounded-lg bg-[#141419] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                                      />
                                    </div>
                                  </div>

                                  <textarea
                                    rows={3}
                                    maxLength={1000}
                                    value={editNotesDraft}
                                    onChange={(e) => setEditNotesDraft(e.target.value)}
                                    placeholder={
                                      selectedIsGame
                                        ? 'Поделитесь впечатлениями после прохождения...'
                                        : selectedIsReading
                                          ? 'Поделитесь впечатлениями после прочтения...'
                                          : 'Поделитесь впечатлениями после просмотра...'
                                    }
                                    className="w-full px-3 py-2 rounded-lg bg-[#141419] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
                                  />

                                  {isOwnReview && (
                                    <WatchedReviewMotivatorMascot
                                      text={editNotesDraft}
                                      rating={editRatingDraft}
                                      domain={selectedDomain}
                                      progress={rewardStatusQuery.data}
                                      titleId={review.title_id}
                                      onThresholdReached={() =>
                                        emitMascotEvent({
                                          type: 'review_threshold_reached',
                                          domain: selectedDomain,
                                        })
                                      }
                                    />
                                  )}

                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-3">
                                      <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                                        {editNotesDraft.length}/1000
                                      </span>
                                      {isOwnReview && (
                                        <WatchedReviewCharHint
                                          text={editNotesDraft}
                                          progress={rewardStatusQuery.data}
                                          titleId={review.title_id}
                                        />
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={updateNotesMutation.isPending}
                                        onClick={cancelEditingEntryNotes}
                                        className="px-3 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] disabled:opacity-45 transition-colors cursor-pointer"
                                      >
                                        Отмена
                                      </button>
                                      <button
                                        type="button"
                                        disabled={
                                          updateNotesMutation.isPending || !editWatchedDateDraft
                                        }
                                        onClick={() => {
                                          const mustHaveRating =
                                            isOwnReview || review.rating !== null;
                                          if (mustHaveRating && editRatingDraft === null) {
                                            setEditRatingError(true);
                                            notify(
                                              selectedIsGame
                                                ? 'Поставьте оценку от 0.5 до 5 звёзд для пройденной игры.'
                                                : selectedIsReading
                                                  ? 'Поставьте оценку от 0.5 до 5 звёзд для прочитанного тайтла.'
                                                  : 'Поставьте оценку от 0.5 до 5 звёзд для просмотренного тайтла.',
                                              'error'
                                            );
                                            return;
                                          }
                                          setEditRatingError(false);
                                          updateNotesMutation.mutate({
                                            entryId: review.id,
                                            notes: editNotesDraft.trim() || null,
                                            rating:
                                              !mustHaveRating && editRatingDraft === null
                                                ? undefined
                                                : editRatingDraft,
                                            watched_date: editWatchedDateDraft,
                                            isReview: true,
                                          });
                                        }}
                                        className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
                                      >
                                        {updateNotesMutation.isPending
                                          ? 'Сохраняем...'
                                          : 'Сохранить'}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ) : review.notes ? (
                                <div className="space-y-1.5">
                                  <p className="text-sm text-[#E8E4DC] leading-relaxed whitespace-pre-line">
                                    {review.notes}
                                  </p>
                                  {isOwnReview && (
                                    <WatchedReviewShortNudge
                                      text={review.notes}
                                      progress={rewardStatusQuery.data}
                                      titleId={review.title_id}
                                      onEdit={() => startEditingEntryNotes(review)}
                                    />
                                  )}
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  <p className="text-xs text-[#68655F] italic">
                                    {selectedIsGame
                                      ? 'Отмечено пройденной без текстового отзыва.'
                                      : selectedIsReading
                                        ? 'Отмечено прочитанным без текстового отзыва.'
                                        : 'Отмечено просмотренным без текстового отзыва.'}
                                  </p>
                                  {isOwnReview && (
                                    <WatchedReviewShortNudge
                                      text={null}
                                      progress={rewardStatusQuery.data}
                                      titleId={review.title_id}
                                      onEdit={() => startEditingEntryNotes(review)}
                                    />
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {!selectedIsGame &&
                    !selectedIsReading &&
                    selectedEntry.watch_status !== 'watched' &&
                    selectedEntry.title?.seasons &&
                    selectedEntry.title.seasons.length > 0 && (
                      <div className="mt-5 pt-4 border-t border-white/[0.08]">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9A968E] mb-3">
                          Сезоны и эпизоды
                        </h3>
                        <EpisodeProgressGrid
                          seasons={selectedEntry.title.seasons}
                          watchedSeason={selectedEntry.watched_season}
                          watchedEpisode={selectedEntry.watched_episode}
                          interactive={Boolean(
                            user?.role === 'admin' || user?.id === selectedEntry.added_by_user_id
                          )}
                          isUpdating={
                            updateProgressMutation.isPending &&
                            updateProgressMutation.variables?.entryId === selectedEntry.id
                          }
                          onSelectProgress={(watched_season, watched_episode) =>
                            updateProgressMutation.mutate({
                              entryId: selectedEntry.id,
                              watched_season,
                              watched_episode,
                            })
                          }
                        />
                      </div>
                    )}

                  {selectedIsReading && selectedEntry.watch_status !== 'watched' && (
                    <div className="mt-5 pt-4 border-t border-white/[0.08]">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9A968E] mb-3">
                        Прогресс чтения
                      </h3>
                      <ReadingProgressControl
                        category={selectedEntry.category}
                        watchedSeason={selectedEntry.watched_season}
                        watchedEpisode={selectedEntry.watched_episode}
                        lastVolume={selectedEntry.title?.last_volume}
                        lastChapter={selectedEntry.title?.last_chapter}
                        totalIssues={selectedEntry.title?.total_issues}
                        interactive={Boolean(
                          user?.role === 'admin' || user?.id === selectedEntry.added_by_user_id
                        )}
                        isUpdating={
                          updateProgressMutation.isPending &&
                          updateProgressMutation.variables?.entryId === selectedEntry.id
                        }
                        onSelectProgress={(watched_season, watched_episode) =>
                          updateProgressMutation.mutate({
                            entryId: selectedEntry.id,
                            watched_season,
                            watched_episode,
                          })
                        }
                      />
                    </div>
                  )}

                  {/* Note section for «Смотрю» / «Играю» / «Читаю» / «Запланировано» entries */}
                  {selectedEntry.watch_status !== 'watched' &&
                    (Boolean(selectedEntry.notes) || canManageSelected) && (
                      <div className="mt-5 pt-4 border-t border-white/[0.08] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9A968E]">
                            {selectedEntry.added_by_user_id === user?.id
                              ? selectedEntry.watch_status === 'watching'
                                ? selectedIsGame
                                  ? 'Заметка о прохождении'
                                  : selectedIsReading
                                    ? 'Заметка о чтении'
                                    : 'Заметка о просмотре'
                                : 'Моя заметка'
                              : `Заметка · ${selectedEntry.added_by_username}`}
                          </h3>

                          {canManageSelected && editingEntryId !== selectedEntry.id && (
                            <button
                              type="button"
                              onClick={() => startEditingEntryNotes(selectedEntry)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/12 bg-[#0B0B0E]/70 text-[11px] font-medium text-[#D4A853] hover:border-[#D4A853]/50 hover:bg-[#D4A853]/10 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3 h-3 shrink-0" />
                              <span>{selectedEntry.notes ? 'Изменить' : 'Добавить заметку'}</span>
                            </button>
                          )}
                        </div>

                        {editingEntryId === selectedEntry.id ? (
                          <div className="p-3.5 rounded-xl bg-[#0B0B0E]/80 border border-[#D4A853]/35 space-y-3">
                            <textarea
                              rows={3}
                              maxLength={1000}
                              value={editNotesDraft}
                              onChange={(e) => setEditNotesDraft(e.target.value)}
                              placeholder={
                                selectedIsGame
                                  ? selectedEntry.watch_status === 'watching'
                                    ? 'На каком этапе остановились или первые впечатления...'
                                    : 'Почему хотите сыграть в эту игру...'
                                  : selectedIsReading
                                    ? selectedEntry.watch_status === 'watching'
                                      ? 'На какой главе или выпуске остановились, первые впечатления...'
                                      : 'Почему хотите прочитать эту мангу или комикс...'
                                    : selectedEntry.watch_status === 'watching'
                                      ? 'На какой серии остановились или первые впечатления...'
                                      : 'Почему хотите посмотреть этот тайтл...'
                              }
                              className="w-full px-3 py-2 rounded-lg bg-[#141419] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                                {editNotesDraft.length}/1000
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={updateNotesMutation.isPending}
                                  onClick={cancelEditingEntryNotes}
                                  className="px-3 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] disabled:opacity-45 transition-colors cursor-pointer"
                                >
                                  Отмена
                                </button>
                                <button
                                  type="button"
                                  disabled={updateNotesMutation.isPending}
                                  onClick={() =>
                                    updateNotesMutation.mutate({
                                      entryId: selectedEntry.id,
                                      notes: editNotesDraft.trim() || null,
                                      isReview: false,
                                    })
                                  }
                                  className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
                                >
                                  {updateNotesMutation.isPending ? 'Сохраняем...' : 'Сохранить'}
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : selectedEntry.notes ? (
                          <p className="p-3.5 rounded-xl bg-[#0B0B0E]/70 border border-white/[0.08] text-sm text-[#E8E4DC] leading-relaxed whitespace-pre-line">
                            {selectedEntry.notes}
                          </p>
                        ) : (
                          <p className="text-xs text-[#68655F] italic">
                            Заметка пока не добавлена.
                          </p>
                        )}
                      </div>
                    )}
                </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}
      <WatchedCollectionModal
        isOpen={collectionModalState.open}
        mode={collectionModalState.mode}
        mediaDomain={mediaDomain}
        initialCollection={collectionModalState.collection}
        availableEntries={modalAvailableEntries}
        allCollections={domainCollections.filter(
          (col) =>
            col.user_id ===
            (collectionModalState.mode === 'edit' && collectionModalState.collection
              ? collectionModalState.collection.user_id
              : user?.id)
        )}
        isSubmitting={createCollectionMutation.isPending || updateCollectionMutation.isPending}
        isDeleting={deleteCollectionMutation.isPending}
        onClose={() => setCollectionModalState({ open: false, mode: 'create', collection: null })}
        onSave={handleSaveCollectionModal}
        onDelete={handleDeleteCollection}
      />
      {quickAddModalState && (
        <AddToWatchedModal
          title={quickAddModalState.entry.title}
          customName={quickAddModalState.entry.name}
          category={quickAddModalState.entry.category}
          initialStatus={quickAddModalState.initialStatus}
          allowStatusSelect={quickAddModalState.allowStatusSelect ?? true}
          existingEntry={
            quickAddModalState.existingEntry !== undefined
              ? quickAddModalState.existingEntry
              : getMyEntryForEntry(quickAddModalState.entry)
          }
          onSaved={(saved) => {
            setSelectedEntry((prev) => (prev && prev.id === saved.id ? saved : prev));
          }}
          onClose={() => setQuickAddModalState(null)}
        />
      )}
        </>
      )}
      </div>
    </>
  );
}
