import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Film,
  Gamepad2,
  Gavel,
  Lock,
  Plus,
  Search,
  Trash2,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { PosterImage } from '../../components/PosterImage';
import { WatchRezkaButton } from '../../components/WatchRezkaButton';
import { useToast } from '../../components/Layout';
import { useAuth } from '../../hooks/useAuth';
import {
  CATEGORY_LABELS,
  getMediaDomainForEntry,
  hasActivePremiumPrivileges,
  isGameEntry,
  isReadingEntry,
  type CalendarEventDTO,
  type CalendarScope,
  type CalendarSourceKind,
  type ComicVineSearchResultDTO,
  type IgdbSearchResultDTO,
  type MangaDexSearchResultDTO,
  type SiteCatalogTitleDTO,
  type TitleDTO,
  type TmdbSearchResultDTO,
  type WatchedMediaDomain,
  type WinnerDTO,
} from '../../types';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const CALENDAR_PAGE_BG_URL = '/assets/aistudio/images__5__31a3ee6e.jpg';

const MONTHS_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

function formatIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getTodayIso(): string {
  const now = new Date();
  return formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseTimestampToLocalDateAndTime(raw: string): { isoDate: string; time: string | null } {
  const normalized = raw.includes('T')
    ? raw.endsWith('Z')
      ? raw
      : `${raw}Z`
    : `${raw.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    const fallbackDate = raw.slice(0, 10);
    return {
      isoDate: /^\d{4}-\d{2}-\d{2}$/.test(fallbackDate) ? fallbackDate : getTodayIso(),
      time: null,
    };
  }
  const isoDate = formatIsoDate(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const hh = String(parsed.getHours()).padStart(2, '0');
  const mm = String(parsed.getMinutes()).padStart(2, '0');
  return { isoDate, time: `${hh}:${mm}` };
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  // Convert JS Sun=0..Sat=6 to Mon=0..Sun=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, monthIndex, 0).getDate();

  const cells: CalendarCell[] = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i;
    const prevDate = new Date(year, monthIndex - 1, d);
    cells.push({
      iso: formatIsoDate(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
      day: d,
      inCurrentMonth: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      iso: formatIsoDate(year, monthIndex, d),
      day: d,
      inCurrentMonth: true,
    });
  }

  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const trailing = 7 - remainder;
    for (let d = 1; d <= trailing; d++) {
      const nextDate = new Date(year, monthIndex + 1, d);
      cells.push({
        iso: formatIsoDate(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
        day: d,
        inCurrentMonth: false,
      });
    }
  }

  return cells;
}

type CalendarDisplayItem =
  | {
      key: string;
      kind: 'manual';
      event_date: string;
      event_time: string | null;
      title: string;
      subtitle: string | null;
      description: string | null;
      created_by_user_id: number;
      created_by_username: string;
      linked_title: TitleDTO | null;
      event: CalendarEventDTO;
    }
  | {
      key: string;
      kind: 'auto_auction';
      event_date: string;
      event_time: string | null;
      title: string;
      subtitle: string;
      description: string | null;
      created_by_user_id: number | null;
      created_by_username: string;
      linked_title: TitleDTO;
      winner: WinnerDTO;
    };

interface TitlePickerOption {
  optionKey: string;
  titleId: number;
  name: string;
  originalName: string | null;
  posterUrl: string | null;
  categoryLabel: string;
  isGame: boolean;
  isReading: boolean;
  sourceKind: CalendarSourceKind;
  badgeText: string;
  optionLabel: string;
}

export function CalendarPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const canManageAuctionCalendar = hasActivePremiumPrivileges(user);

  const initialTab: CalendarScope =
    searchParams.get('tab') === 'personal' ? 'personal' : 'auction';
  const [activeTab, setActiveTab] = useState<CalendarScope>(initialTab);

  const paramUserId = Number(searchParams.get('user'));
  const [selectedPersonalUserId, setSelectedPersonalUserId] = useState<number | null>(
    Number.isInteger(paramUserId) && paramUserId > 0 ? paramUserId : user?.id ?? null
  );

  const todayIso = useMemo(() => getTodayIso(), []);
  const now = useMemo(() => new Date(), []);

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayIso);

  // Unified Personal Calendar search/picker state (modeled after WatchedPage)
  const [personalMediaMode, setPersonalMediaMode] = useState<WatchedMediaDomain>('video');
  const isPersonalGameMode = personalMediaMode === 'game';
  const isPersonalReadingMode = personalMediaMode === 'reading';
  const [personalTitleQuery, setPersonalTitleQuery] = useState('');
  const [personalPickerOpen, setPersonalPickerOpen] = useState(false);
  const [selectedSiteTitle, setSelectedSiteTitle] = useState<SiteCatalogTitleDTO | null>(null);
  const [selectedTmdbItem, setSelectedTmdbItem] = useState<TmdbSearchResultDTO | null>(null);
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResultDTO[]>([]);
  const [tmdbSearching, setTmdbSearching] = useState(false);
  const [tmdbError, setTmdbError] = useState<string | null>(null);
  const [tmdbHasSearched, setTmdbHasSearched] = useState(false);
  const [selectedIgdbItem, setSelectedIgdbItem] = useState<IgdbSearchResultDTO | null>(null);
  const [igdbResults, setIgdbResults] = useState<IgdbSearchResultDTO[]>([]);
  const [igdbSearching, setIgdbSearching] = useState(false);
  const [igdbError, setIgdbError] = useState<string | null>(null);
  const [igdbHasSearched, setIgdbHasSearched] = useState(false);
  const [selectedMangaDexItem, setSelectedMangaDexItem] =
    useState<MangaDexSearchResultDTO | null>(null);
  const [mangadexResults, setMangaDexResults] = useState<MangaDexSearchResultDTO[]>([]);
  const [mangadexSearching, setMangaDexSearching] = useState(false);
  const [mangadexError, setMangaDexError] = useState<string | null>(null);
  const [mangadexHasSearched, setMangaDexHasSearched] = useState(false);
  const [selectedComicVineItem, setSelectedComicVineItem] =
    useState<ComicVineSearchResultDTO | null>(null);
  const [comicvineResults, setComicVineResults] = useState<ComicVineSearchResultDTO[]>([]);
  const [comicvineSearching, setComicVineSearching] = useState(false);
  const [comicvineError, setComicVineError] = useState<string | null>(null);
  const [comicvineHasSearched, setComicVineHasSearched] = useState(false);
  const personalPickerRef = useRef<HTMLDivElement | null>(null);
  const personalInputRef = useRef<HTMLInputElement | null>(null);
  const tmdbReqSeqRef = useRef(0);
  const igdbReqSeqRef = useRef(0);
  const mangadexReqSeqRef = useRef(0);
  const comicvineReqSeqRef = useRef(0);

  // Auction Calendar form state
  const [titleSearch, setTitleSearch] = useState('');
  const [auctionPickerFilter, setAuctionPickerFilter] = useState<'all' | 'winner' | 'lot'>('all');
  const [selectedOptionKey, setSelectedOptionKey] = useState('');
  const [auctionPickerOpen, setAuctionPickerOpen] = useState(false);
  const auctionPickerRef = useRef<HTMLDivElement | null>(null);
  const [eventTitle, setEventTitle] = useState('');
  const [eventTime, setEventTime] = useState('20:00');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (selectedPersonalUserId === null && user?.id) {
      setSelectedPersonalUserId(user.id);
    }
  }, [selectedPersonalUserId, user?.id]);

  const runTmdbSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
      tmdbReqSeqRef.current += 1;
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
      igdbReqSeqRef.current += 1;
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
      mangadexReqSeqRef.current += 1;
      setMangaDexResults([]);
      setMangaDexError(null);
      setMangaDexHasSearched(false);
      setMangaDexSearching(false);
      return;
    }
    const reqId = ++mangadexReqSeqRef.current;
    setMangaDexSearching(true);
    setMangaDexError(null);
    setMangaDexHasSearched(true);
    try {
      const res = await api.searchMangaDex(q);
      if (reqId !== mangadexReqSeqRef.current) return;
      setMangaDexResults(res.results);
    } catch (err) {
      if (reqId !== mangadexReqSeqRef.current) return;
      setMangaDexResults([]);
      setMangaDexError(err instanceof ApiError ? err.detail : 'Ошибка поиска в MangaDex.');
    } finally {
      if (reqId === mangadexReqSeqRef.current) {
        setMangaDexSearching(false);
      }
    }
  }, []);

  const runComicVineSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
      comicvineReqSeqRef.current += 1;
      setComicVineResults([]);
      setComicVineError(null);
      setComicVineHasSearched(false);
      setComicVineSearching(false);
      return;
    }
    const reqId = ++comicvineReqSeqRef.current;
    setComicVineSearching(true);
    setComicVineError(null);
    setComicVineHasSearched(true);
    try {
      const res = await api.searchComicVine(q);
      if (reqId !== comicvineReqSeqRef.current) return;
      setComicVineResults(res.results);
    } catch (err) {
      if (reqId !== comicvineReqSeqRef.current) return;
      setComicVineResults([]);
      setComicVineError(err instanceof ApiError ? err.detail : 'Ошибка поиска в Comic Vine.');
    } finally {
      if (reqId === comicvineReqSeqRef.current) {
        setComicVineSearching(false);
      }
    }
  }, []);

  const runReadingSearch = useCallback(
    async (rawQuery: string) => {
      await Promise.allSettled([runMangaDexSearch(rawQuery), runComicVineSearch(rawQuery)]);
    },
    [runMangaDexSearch, runComicVineSearch]
  );

  useEffect(() => {
    if (
      activeTab !== 'personal' ||
      selectedSiteTitle ||
      selectedTmdbItem ||
      selectedIgdbItem ||
      selectedMangaDexItem ||
      selectedComicVineItem
    ) {
      return;
    }
    const q = personalTitleQuery.trim();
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
      setMangaDexResults([]);
      setMangaDexError(null);
      setMangaDexHasSearched(false);
      setMangaDexSearching(false);
      setComicVineResults([]);
      setComicVineError(null);
      setComicVineHasSearched(false);
      setComicVineSearching(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (isPersonalGameMode) {
        void runIgdbSearch(q);
      } else if (isPersonalReadingMode) {
        void runReadingSearch(q);
      } else {
        void runTmdbSearch(q);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    selectedSiteTitle,
    selectedTmdbItem,
    selectedIgdbItem,
    selectedMangaDexItem,
    selectedComicVineItem,
    personalTitleQuery,
    isPersonalGameMode,
    isPersonalReadingMode,
    runTmdbSearch,
    runIgdbSearch,
    runReadingSearch,
  ]);

  useEffect(() => {
    if (!personalPickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        personalPickerRef.current &&
        !personalPickerRef.current.contains(event.target as Node)
      ) {
        setPersonalPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [personalPickerOpen]);

  useEffect(() => {
    if (!auctionPickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        auctionPickerRef.current &&
        !auctionPickerRef.current.contains(event.target as Node)
      ) {
        setAuctionPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [auctionPickerOpen]);

  // Queries
  const eventsQuery = useQuery({
    queryKey: ['calendar-events'],
    queryFn: api.listCalendarEvents,
  });

  const usersQuery = useQuery({
    queryKey: ['watched-users'],
    queryFn: api.listWatchedUsers,
  });

  const siteTitlesQuery = useQuery({
    queryKey: ['site-titles'],
    queryFn: () => api.listSiteTitles(),
  });

  const winnersQuery = useQuery({
    queryKey: ['winners'],
    queryFn: api.listWinners,
  });

  const catalogQuery = useQuery({
    queryKey: ['catalog', 'all'],
    queryFn: () => api.listCatalog('all'),
  });

  const allEvents = eventsQuery.data ?? [];

  // Club users sorted with current user first
  const personalUsers = useMemo(() => {
    const raw = usersQuery.data ?? [];
    const personalCounts = new Map<number, number>();
    for (const ev of allEvents) {
      if (ev.calendar_scope === 'personal') {
        personalCounts.set(
          ev.created_by_user_id,
          (personalCounts.get(ev.created_by_user_id) ?? 0) + 1
        );
      }
    }

    const sorted = [...raw].sort((a, b) => {
      if (user && a.id === user.id) return -1;
      if (user && b.id === user.id) return 1;
      return a.username.localeCompare(b.username, 'ru');
    });

    return sorted.map((u) => ({
      ...u,
      personalEventCount: personalCounts.get(u.id) ?? 0,
    }));
  }, [usersQuery.data, allEvents, user]);

  // Ensure selectedPersonalUserId points to an existing member once users load
  const effectivePersonalUserId = useMemo(() => {
    if (selectedPersonalUserId !== null) {
      if (personalUsers.length === 0) return selectedPersonalUserId;
      if (personalUsers.some((u) => u.id === selectedPersonalUserId)) {
        return selectedPersonalUserId;
      }
    }
    if (user?.id) return user.id;
    return personalUsers[0]?.id ?? null;
  }, [selectedPersonalUserId, personalUsers, user?.id]);

  const selectedPersonalUser = useMemo(
    () => personalUsers.find((u) => u.id === effectivePersonalUserId) ?? null,
    [personalUsers, effectivePersonalUserId]
  );

  const isViewingOwnPersonalCalendar = Boolean(
    user && effectivePersonalUserId !== null && user.id === effectivePersonalUserId
  );

  // Automatic conducted auctions for the Auction Calendar tab
  const autoAuctionItems = useMemo<CalendarDisplayItem[]>(() => {
    return (winnersQuery.data ?? []).map((winner) => {
      const { isoDate, time } = parseTimestampToLocalDateAndTime(winner.won_at);
      return {
        key: `auto-auction-${winner.spin_id}`,
        kind: 'auto_auction',
        event_date: isoDate,
        event_time: time,
        title: `${winner.auction_name}: ${winner.title.name}`,
        subtitle: `Победитель · ${CATEGORY_LABELS[winner.category]}`,
        description: `Вес победителя: ${winner.effective_weight}/${winner.total_weight} (${(
          winner.probability * 100
        ).toFixed(1)}%)`,
        created_by_user_id: null,
        created_by_username: winner.created_by_admin_username,
        linked_title: winner.title,
        winner,
      };
    });
  }, [winnersQuery.data]);

  // Tab-specific display items
  const personalCalendarItems = useMemo<CalendarDisplayItem[]>(() => {
    if (effectivePersonalUserId === null) return [];
    return allEvents
      .filter(
        (ev) =>
          ev.calendar_scope === 'personal' &&
          ev.created_by_user_id === effectivePersonalUserId
      )
      .map((ev) => ({
        key: `manual-${ev.id}`,
        kind: 'manual' as const,
        event_date: ev.event_date,
        event_time: ev.event_time,
        title: ev.title,
        subtitle: null,
        description: ev.description,
        created_by_user_id: ev.created_by_user_id,
        created_by_username: ev.created_by_username,
        linked_title: ev.linked_title,
        event: ev,
      }));
  }, [allEvents, effectivePersonalUserId]);

  const auctionCalendarItems = useMemo<CalendarDisplayItem[]>(() => {
    const manualAuction: CalendarDisplayItem[] = allEvents
      .filter((ev) => ev.calendar_scope === 'auction')
      .map((ev) => ({
        key: `manual-${ev.id}`,
        kind: 'manual' as const,
        event_date: ev.event_date,
        event_time: ev.event_time,
        title: ev.title,
        subtitle:
          ev.source_kind === 'winner'
            ? 'Просмотр победителя аукциона'
            : ev.source_kind === 'lot'
              ? 'Просмотр лота участника'
              : 'Событие аукциона',
        description: ev.description,
        created_by_user_id: ev.created_by_user_id,
        created_by_username: ev.created_by_username,
        linked_title: ev.linked_title,
        event: ev,
      }));

    return [...manualAuction, ...autoAuctionItems].sort((a, b) => {
      if (a.event_date !== b.event_date) return a.event_date.localeCompare(b.event_date);
      const ta = a.event_time ?? '99:99';
      const tb = b.event_time ?? '99:99';
      if (ta !== tb) return ta.localeCompare(tb);
      return a.key.localeCompare(b.key);
    });
  }, [allEvents, autoAuctionItems]);

  const activeItems = activeTab === 'personal' ? personalCalendarItems : auctionCalendarItems;

  const myPersonalCount = useMemo(
    () =>
      user
        ? allEvents.filter(
            (ev) => ev.calendar_scope === 'personal' && ev.created_by_user_id === user.id
          ).length
        : 0,
    [allEvents, user]
  );

  // Unified Site Catalog + TMDB / IGDB / MangaDex + Comic Vine lists for Personal Calendar picker
  const allSiteTitles = siteTitlesQuery.data ?? [];
  const siteTitles = useMemo(
    () =>
      allSiteTitles.filter(
        (item) => getMediaDomainForEntry(item.category, item.title) === personalMediaMode
      ),
    [allSiteTitles, personalMediaMode]
  );
  const trimmedPersonalQuery = personalTitleQuery.trim();
  const normalizedPersonalQuery = trimmedPersonalQuery.toLowerCase();

  const siteCatalogForPicker = useMemo(() => {
    const statusRank = { in_lots: 0, winner: 1, none: 2 } as const;
    return [...siteTitles].sort((a, b) => {
      if (statusRank[a.lot_status] !== statusRank[b.lot_status]) {
        return statusRank[a.lot_status] - statusRank[b.lot_status];
      }
      if (b.coins_total !== a.coins_total) return b.coins_total - a.coins_total;
      return b.id - a.id;
    });
  }, [siteTitles]);

  const matchingSiteTitles = useMemo(() => {
    if (!normalizedPersonalQuery) return [];
    const matches = siteTitles.filter(
      (item) =>
        item.title.name.toLowerCase().includes(normalizedPersonalQuery) ||
        (item.title.original_name ?? '').toLowerCase().includes(normalizedPersonalQuery)
    );
    const statusRank = { in_lots: 0, winner: 1, none: 2 } as const;
    return matches.sort((a, b) => {
      const aStarts = a.title.name.toLowerCase().startsWith(normalizedPersonalQuery) ? 0 : 1;
      const bStarts = b.title.name.toLowerCase().startsWith(normalizedPersonalQuery) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      if (statusRank[a.lot_status] !== statusRank[b.lot_status]) {
        return statusRank[a.lot_status] - statusRank[b.lot_status];
      }
      return b.id - a.id;
    });
  }, [siteTitles, normalizedPersonalQuery]);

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

  const auctionTitleOptions = useMemo<TitlePickerOption[]>(() => {
    const list: TitlePickerOption[] = [];
    const seenWinners = new Set<number>();
    for (const w of winnersQuery.data ?? []) {
      if (seenWinners.has(w.title.id)) continue;
      seenWinners.add(w.title.id);
      const catLabel = CATEGORY_LABELS[w.category];
      list.push({
        optionKey: `winner-${w.title.id}`,
        titleId: w.title.id,
        name: w.title.name,
        originalName: w.title.original_name,
        posterUrl: w.title.poster_url,
        categoryLabel: catLabel,
        isGame: isGameEntry(w.category, w.title),
        isReading: isReadingEntry(w.category, w.title),
        sourceKind: 'winner',
        badgeText: 'Победитель аукциона',
        optionLabel: `${w.title.name} · Победитель (${w.auction_name})`,
      });
    }

    const seenLots = new Set<number>();
    for (const lot of catalogQuery.data ?? []) {
      if (seenLots.has(lot.title.id)) continue;
      seenLots.add(lot.title.id);
      const catLabel = CATEGORY_LABELS[lot.category];
      list.push({
        optionKey: `lot-${lot.title.id}`,
        titleId: lot.title.id,
        name: lot.title.name,
        originalName: lot.title.original_name,
        posterUrl: lot.title.poster_url,
        categoryLabel: catLabel,
        isGame: isGameEntry(lot.category, lot.title),
        isReading: isReadingEntry(lot.category, lot.title),
        sourceKind: 'lot',
        badgeText: `Лот · ${catLabel}`,
        optionLabel: `${lot.title.name} · Лот (${catLabel})`,
      });
    }
    return list;
  }, [winnersQuery.data, catalogQuery.data]);

  const filteredAuctionOptions = useMemo(() => {
    const base = auctionTitleOptions.filter((opt) =>
      auctionPickerFilter === 'all' ? true : opt.sourceKind === auctionPickerFilter
    );
    const q = titleSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (opt) =>
        opt.name.toLowerCase().includes(q) ||
        (opt.originalName && opt.originalName.toLowerCase().includes(q)) ||
        opt.optionLabel.toLowerCase().includes(q)
    );
  }, [auctionTitleOptions, auctionPickerFilter, titleSearch]);

  const selectedOption = useMemo(
    () => auctionTitleOptions.find((o) => o.optionKey === selectedOptionKey) ?? null,
    [auctionTitleOptions, selectedOptionKey]
  );

  const clearPersonalPicker = useCallback((focusInput = false) => {
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setPersonalTitleQuery('');
    setTmdbResults([]);
    setTmdbError(null);
    setTmdbHasSearched(false);
    setIgdbResults([]);
    setIgdbError(null);
    setIgdbHasSearched(false);
    setMangaDexResults([]);
    setMangaDexError(null);
    setMangaDexHasSearched(false);
    setComicVineResults([]);
    setComicVineError(null);
    setComicVineHasSearched(false);
    setPersonalPickerOpen(focusInput);
    if (focusInput) {
      window.setTimeout(() => personalInputRef.current?.focus(), 0);
    }
  }, []);

  const handleSelectSiteTitle = (item: SiteCatalogTitleDTO) => {
    setSelectedSiteTitle(item);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setPersonalTitleQuery(item.title.name);
    setPersonalPickerOpen(false);
    setTmdbResults([]);
    setTmdbError(null);
    setTmdbHasSearched(false);
    setIgdbResults([]);
    setIgdbError(null);
    setIgdbHasSearched(false);
    setMangaDexResults([]);
    setMangaDexError(null);
    setMangaDexHasSearched(false);
    setComicVineResults([]);
    setComicVineError(null);
    setComicVineHasSearched(false);
  };

  const handleSelectTmdbItem = (item: TmdbSearchResultDTO) => {
    setSelectedTmdbItem(item);
    setSelectedSiteTitle(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setPersonalTitleQuery(item.name);
    setPersonalPickerOpen(false);
  };

  const handleSelectIgdbItem = (item: IgdbSearchResultDTO) => {
    setSelectedIgdbItem(item);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setPersonalTitleQuery(item.name);
    setPersonalPickerOpen(false);
  };

  const handleSelectMangaDexItem = (item: MangaDexSearchResultDTO) => {
    setSelectedMangaDexItem(item);
    setSelectedComicVineItem(null);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setPersonalTitleQuery(item.name);
    setPersonalPickerOpen(false);
  };

  const handleSelectComicVineItem = (item: ComicVineSearchResultDTO) => {
    setSelectedComicVineItem(item);
    setSelectedMangaDexItem(null);
    setSelectedSiteTitle(null);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setPersonalTitleQuery(item.name);
    setPersonalPickerOpen(false);
  };

  const hasSelectedPersonalTitle = Boolean(
    selectedSiteTitle ||
      selectedTmdbItem ||
      selectedIgdbItem ||
      selectedMangaDexItem ||
      selectedComicVineItem
  );

  const createMutation = useMutation({
    mutationFn: api.createCalendarEvent,
    onSuccess: (created) => {
      queryClient.setQueryData<CalendarEventDTO[]>(['calendar-events'], (prev) => {
        const list = prev ? [...prev] : [];
        if (!list.some((ev) => ev.id === created.id)) {
          list.push(created);
        }
        return list;
      });
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'], refetchType: 'all' });
      void queryClient.refetchQueries({ queryKey: ['site-titles'] });
      clearPersonalPicker(false);
      setSelectedOptionKey('');
      setTitleSearch('');
      setEventTitle('');
      setDescription('');
      notify(
        created.calendar_scope === 'auction'
          ? `Событие «${created.title}» добавлено в календарь аукционов.`
          : `Тайтл «${created.title}» добавлен в ваш личный календарь.`,
        'success'
      );
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить событие.', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteCalendarEvent,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] });
      notify('Событие удалено из календаря.', 'info');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить событие.', 'error');
    },
  });

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarDisplayItem[]>();
    for (const item of activeItems) {
      const list = map.get(item.event_date) ?? [];
      list.push(item);
      map.set(item.event_date, list);
    }
    return map;
  }, [activeItems]);

  const titleArtLookup = useMemo(() => {
    const byId = new Map<number, string>();
    const byName = new Map<string, string>();

    const register = (title: TitleDTO | null | undefined) => {
      if (!title) return;
      const img = title.poster_url ?? title.backdrop_url ?? null;
      if (!img) return;
      if (!byId.has(title.id)) byId.set(title.id, img);
      const normName = title.name.trim().toLowerCase();
      if (normName && !byName.has(normName)) byName.set(normName, img);
      if (title.original_name) {
        const normOrig = title.original_name.trim().toLowerCase();
        if (normOrig && !byName.has(normOrig)) byName.set(normOrig, img);
      }
    };

    for (const item of allSiteTitles) register(item.title);
    for (const w of winnersQuery.data ?? []) register(w.title);
    for (const lot of catalogQuery.data ?? []) register(lot.title);

    return { byId, byName };
  }, [allSiteTitles, winnersQuery.data, catalogQuery.data]);

  const getItemArtUrl = useCallback(
    (item: CalendarDisplayItem): string | null => {
      const direct = item.linked_title?.poster_url ?? item.linked_title?.backdrop_url ?? null;
      if (direct) return direct;
      if (item.kind === 'manual' && item.event.title_id) {
        const fromId = titleArtLookup.byId.get(item.event.title_id);
        if (fromId) return fromId;
      }
      const norm = item.title.trim().toLowerCase();
      return titleArtLookup.byName.get(norm) ?? null;
    },
    [titleArtLookup]
  );

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const selectedDayItems = eventsByDate.get(selectedDate) ?? [];

  const upcomingItems = useMemo(
    () => activeItems.filter((item) => item.event_date >= todayIso).slice(0, 10),
    [activeItems, todayIso]
  );

  const recentAuctions = useMemo(
    () =>
      activeTab === 'auction'
        ? [...autoAuctionItems]
            .sort((a, b) => b.event_date.localeCompare(a.event_date))
            .slice(0, 8)
        : [],
    [activeTab, autoAuctionItems]
  );

  const handleSwitchTab = (tab: CalendarScope) => {
    setActiveTab(tab);
    clearPersonalPicker(false);
    setSelectedOptionKey('');
    setTitleSearch('');
    setEventTitle('');
    setDescription('');
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    if (tab === 'personal' && effectivePersonalUserId) {
      next.set('user', String(effectivePersonalUserId));
    } else {
      next.delete('user');
    }
    setSearchParams(next, { replace: true });
  };

  const handleSelectPersonalUser = (targetUserId: number) => {
    setSelectedPersonalUserId(targetUserId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'personal');
    next.set('user', String(targetUserId));
    setSearchParams(next, { replace: true });
  };

  const goToPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    const current = new Date();
    setViewYear(current.getFullYear());
    setViewMonth(current.getMonth());
    setSelectedDate(getTodayIso());
  };

  const handleJumpToDate = (isoDate: string) => {
    setSelectedDate(isoDate);
    const [y, m] = isoDate.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  };

  const handlePickOption = (optionKey: string) => {
    setSelectedOptionKey(optionKey);
    if (!optionKey) return;
    const found = auctionTitleOptions.find((o) => o.optionKey === optionKey);
    if (found) {
      setTitleSearch(found.name);
      setEventTitle(found.name);
      setAuctionPickerOpen(false);
    }
  };

  const handleCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();

    if (activeTab === 'personal') {
      if (!hasSelectedPersonalTitle && !trimmedPersonalQuery) {
        notify(
          isPersonalGameMode
            ? 'Выберите игру из каталога сайта, найдите в IGDB или введите название.'
            : isPersonalReadingMode
              ? 'Выберите мангу/комикс из каталога сайта, найдите в MangaDex/Comic Vine или введите название.'
              : 'Выберите тайтл из каталога сайта, найдите в TMDB или введите название.',
          'error'
        );
        return;
      }

      createMutation.mutate({
        calendar_scope: 'personal',
        source_kind: 'personal',
        event_date: selectedDate,
        event_time: eventTime.trim() || undefined,
        title:
          selectedSiteTitle?.title.name ??
          selectedIgdbItem?.name ??
          selectedMangaDexItem?.name ??
          selectedComicVineItem?.name ??
          selectedTmdbItem?.name ??
          trimmedPersonalQuery,
        title_id: selectedSiteTitle?.id,
        tmdb_id:
          !selectedSiteTitle &&
          !selectedIgdbItem &&
          !selectedMangaDexItem &&
          !selectedComicVineItem
            ? selectedTmdbItem?.tmdb_id
            : undefined,
        igdb_id: !selectedSiteTitle ? selectedIgdbItem?.igdb_id : undefined,
        mangadex_id: !selectedSiteTitle ? selectedMangaDexItem?.mangadex_id : undefined,
        comicvine_id: !selectedSiteTitle ? selectedComicVineItem?.comicvine_id : undefined,
        media_type: !selectedSiteTitle
          ? isPersonalGameMode
            ? 'game'
            : selectedMangaDexItem
              ? 'manga'
              : selectedComicVineItem
                ? 'comic'
                : isPersonalReadingMode
                  ? 'manga'
                  : selectedTmdbItem?.media_type
          : undefined,
        description: description.trim() || undefined,
      });
      return;
    }

    const trimmedTitle = eventTitle.trim();
    if (!trimmedTitle && !selectedOption) {
      notify('Выберите победителя/лот или укажите название события.', 'error');
      return;
    }

    createMutation.mutate({
      calendar_scope: 'auction',
      source_kind: selectedOption?.sourceKind ?? undefined,
      event_date: selectedDate,
      event_time: eventTime.trim() || undefined,
      title: trimmedTitle || selectedOption?.name || undefined,
      title_id: selectedOption?.titleId,
      description: description.trim() || undefined,
    });
  };

  const selectedDateFormatted = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const winnerOptionsFiltered = filteredAuctionOptions.filter((o) => o.sourceKind === 'winner');
  const lotOptionsFiltered = filteredAuctionOptions.filter((o) => o.sourceKind === 'lot');

  return (
    <>
      {/* Full-viewport atmospheric backdrop for the Calendar («Календарь») tab */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden bg-[#0B0B0E]"
      >
        <img
          src={CALENDAR_PAGE_BG_URL}
          alt=""
          className="w-full h-full object-contain object-center opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/65 via-[#0B0B0E]/45 to-[#0B0B0E]/88" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_22%,rgba(11,11,14,0.8)_100%)]" />
      </div>

      <div className="relative z-10 space-y-7">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
            Календарь просмотров
          </h1>
          <p className="mt-1.5 text-sm text-[#9A968E] max-w-2xl">
            {activeTab === 'personal'
              ? 'Личные планы просмотров участников — ставьте на даты тайтлы из каталога сайта и смотрите календари друг друга.'
              : 'Общий календарь аукционов: даты просмотра победителей и лотов участников, а также автоматическая история проведённых аукционов.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={goToPrevMonth}
            aria-label="Предыдущий месяц"
            className="p-2 rounded-lg border border-white/12 text-[#9A968E] hover:text-[#F5F3EE] hover:border-[#D4A853] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goToToday}
            className="px-3.5 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] transition-colors whitespace-nowrap cursor-pointer"
          >
            Сегодня
          </button>
          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="Следующий месяц"
            className="p-2 rounded-lg border border-white/12 text-[#9A968E] hover:text-[#F5F3EE] hover:border-[#D4A853] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary Tab Switcher: Personal Calendars vs Auction Calendar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-1" role="tablist" aria-label="Разделы календаря">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'auction'}
            onClick={() => handleSwitchTab('auction')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'auction'
                ? 'border-[#D4A853] text-[#F5F3EE]'
                : 'border-transparent text-[#9A968E] hover:text-[#F5F3EE]'
            }`}
          >
            <Gavel className="w-4 h-4 text-[#D4A853]" />
            <span>Календарь аукционов</span>
            <span className="font-mono text-xs tabular-nums text-[#9A968E]">
              {auctionCalendarItems.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'personal'}
            onClick={() => handleSwitchTab('personal')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'personal'
                ? 'border-[#D4A853] text-[#F5F3EE]'
                : 'border-transparent text-[#9A968E] hover:text-[#F5F3EE]'
            }`}
          >
            <User className="w-4 h-4 text-[#D4A853]" />
            <span>Личный календарь</span>
            <span className="font-mono text-xs tabular-nums text-[#9A968E]">
              {activeTab === 'personal' ? personalCalendarItems.length : myPersonalCount}
            </span>
          </button>
        </div>

        {activeTab === 'auction' && (
          <div className="flex flex-wrap items-center gap-4 pb-2 sm:pb-0 text-xs text-[#9A968E]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#D4A853]/70 border border-[#D4A853]" />
              <span>Проведённый аукцион (авто)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#38BDF8]/40 border border-[#38BDF8]" />
              <span>Просмотр победителя / лота</span>
            </span>
          </div>
        )}
      </div>

      {/* Query Error Banner */}
      {(eventsQuery.isError ||
        usersQuery.isError ||
        winnersQuery.isError ||
        siteTitlesQuery.isError ||
        catalogQuery.isError) && (
        <div
          role="alert"
          className="rounded-xl border border-[#EF4444]/35 bg-[#1D1214]/90 backdrop-blur-md p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[#FCA5A5]"
        >
          <span>
            Не удалось загрузить часть данных календаря (
            {[
              eventsQuery.isError && 'события',
              usersQuery.isError && 'участники',
              winnersQuery.isError && 'победители',
              siteTitlesQuery.isError && 'тайтлы сайта',
              catalogQuery.isError && 'каталог',
            ]
              .filter(Boolean)
              .join(', ')}
            ).
          </span>
          <button
            type="button"
            onClick={() => {
              if (eventsQuery.isError) void eventsQuery.refetch();
              if (usersQuery.isError) void usersQuery.refetch();
              if (winnersQuery.isError) void winnersQuery.refetch();
              if (siteTitlesQuery.isError) void siteTitlesQuery.refetch();
              if (catalogQuery.isError) void catalogQuery.refetch();
            }}
            className="px-3.5 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 transition-colors cursor-pointer"
          >
            Повторить
          </button>
        </div>
      )}

      {/* Personal Calendar User Switcher */}
      {activeTab === 'personal' && (
        <section
          aria-label="Переключатель календарей участников"
          className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#9A968E]">
              <Users className="w-4 h-4 text-[#D4A853]" />
              <span>Календарь участника</span>
              {selectedPersonalUser && (
                <span className="text-[#F5F3EE] font-semibold">
                  · {selectedPersonalUser.username}
                  {isViewingOwnPersonalCalendar ? ' (ваш календарь)' : ''}
                </span>
              )}
            </div>

            {!isViewingOwnPersonalCalendar && user && (
              <button
                type="button"
                onClick={() => handleSelectPersonalUser(user.id)}
                className="text-xs font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
              >
                Вернуться к моему календарю
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {personalUsers.map((member) => {
              const isActive = member.id === effectivePersonalUserId;
              const isMe = user?.id === member.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => handleSelectPersonalUser(member.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                      : 'border-white/10 bg-[#0B0B0E]/35 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25'
                  }`}
                >
                  <span>
                    {member.username}
                    {isMe ? ' (вы)' : ''}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      isActive ? 'text-[#D4A853]' : 'text-[#68655F]'
                    }`}
                  >
                    {member.personalEventCount}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Main 12-column Calendar + Selected Day Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Month Grid */}
        <section className="lg:col-span-7 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-2.5 sm:p-5 space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between gap-2 px-1 sm:px-0">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE]">
              {MONTHS_RU[viewMonth]} <span className="font-mono tabular-nums">{viewYear}</span>
            </h2>
            <span className="text-xs text-[#9A968E] font-mono tabular-nums">
              Событий: {activeItems.length}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] sm:text-xs font-medium text-[#9A968E] pb-1 border-b border-white/[0.08]">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1 sm:py-1.5">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {cells.map((cell) => {
              const dayItems = eventsByDate.get(cell.iso) ?? [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDate;

              // Prioritize scheduled/manual events first for day background artwork
              const orderedForArt = [
                ...dayItems.filter((item) => item.kind === 'manual'),
                ...dayItems.filter((item) => item.kind !== 'manual'),
              ];
              const bgImages: string[] = [];
              for (const item of orderedForArt) {
                const imgUrl = getItemArtUrl(item);
                if (imgUrl && !bgImages.includes(imgUrl)) {
                  bgImages.push(imgUrl);
                  if (bgImages.length === 2) break;
                }
              }
              const hasBgImage = bgImages.length > 0;
              const singleItem = dayItems.length === 1 ? dayItems[0] : null;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso)}
                  className={`group relative overflow-hidden min-w-0 min-h-[58px] sm:min-h-[120px] p-1 sm:p-2 rounded-lg border text-left flex flex-col justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#D4A853] ring-1 ring-[#D4A853]/70 bg-[#D4A853]/12'
                      : isToday
                        ? 'border-[#D4A853]/50 bg-[#1D1D24]/55'
                        : hasBgImage
                          ? 'border-white/15 bg-[#0B0B0E]/60 hover:border-[#D4A853]/60'
                          : 'border-white/10 bg-[#0B0B0E]/25 hover:border-white/20'
                  } ${!cell.inCurrentMonth ? 'opacity-45' : ''}`}
                >
                  {/* Scheduled title poster/backdrop background layer */}
                  {hasBgImage && (
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
                      {bgImages.length === 1 ? (
                        <img
                          src={bgImages[0]}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="w-full h-full object-cover object-center opacity-80 group-hover:opacity-95 group-hover:scale-105 transition-all duration-500 ease-out"
                        />
                      ) : (
                        <div className="grid grid-cols-2 gap-px w-full h-full bg-[#0B0B0E]">
                          {bgImages.map((src, idx) => (
                            <img
                              key={`${cell.iso}-bg-${idx}`}
                              src={src}
                              alt=""
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                              className="w-full h-full object-cover object-center opacity-80 group-hover:opacity-95 group-hover:scale-105 transition-all duration-500 ease-out"
                            />
                          ))}
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0E]/95 via-[#0B0B0E]/35 to-[#0B0B0E]/65" />
                    </div>
                  )}

                  {/* Top bar: day number + time or multi-event counter */}
                  <div className="relative z-10 flex items-start justify-between gap-1 w-full">
                    <span
                      className={`font-mono text-xs tabular-nums leading-none ${
                        hasBgImage
                          ? 'px-1.5 py-0.5 rounded bg-[#0B0B0E]/75 backdrop-blur-[2px] shadow-sm'
                          : ''
                      } ${
                        isToday
                          ? 'text-[#D4A853] font-semibold'
                          : isSelected || hasBgImage
                            ? 'text-[#F5F3EE] font-semibold'
                            : 'text-[#9A968E]'
                      }`}
                    >
                      {cell.day}
                    </span>

                    {dayItems.length > 1 ? (
                      <span className="font-mono text-[10px] tabular-nums font-semibold leading-none px-1 py-0.5 rounded bg-[#0B0B0E]/80 text-[#D4A853] backdrop-blur-[2px]">
                        ×{dayItems.length}
                      </span>
                    ) : singleItem ? (
                      singleItem.kind === 'auto_auction' ? (
                        <span
                          title="Проведённый аукцион"
                          className="text-[10px] leading-none px-1 py-0.5 rounded bg-[#0B0B0E]/80 text-[#D4A853] backdrop-blur-[2px]"
                        >
                          ★
                        </span>
                      ) : singleItem.event_time ? (
                        <span className="hidden sm:inline font-mono text-[9px] tabular-nums leading-none px-1 py-0.5 rounded bg-[#0B0B0E]/75 text-[#E5E0D8] backdrop-blur-[2px]">
                          {singleItem.event_time}
                        </span>
                      ) : null
                    ) : null}
                  </div>

                  {/* Mobile compact event indicator strip (< 640px) */}
                  {dayItems.length > 0 && (
                    <div className="relative z-10 flex sm:hidden items-center gap-1 pt-1 w-full">
                      {dayItems.slice(0, 3).map((item) => {
                        const isAutoAuction = item.kind === 'auto_auction';
                        const isAuctionScheduled =
                          item.kind === 'manual' && item.event.calendar_scope === 'auction';
                        const dotColor = isAutoAuction
                          ? 'bg-[#D4A853]'
                          : isAuctionScheduled
                            ? 'bg-[#38BDF8]'
                            : 'bg-[#F5F3EE]';
                        return (
                          <span
                            key={`dot-${item.key}`}
                            className={`h-1.5 w-1.5 rounded-full shrink-0 shadow ${dotColor}`}
                          />
                        );
                      })}
                      {dayItems.length > 3 && (
                        <span className="text-[9px] font-mono font-semibold text-[#D4A853] leading-none">
                          +
                        </span>
                      )}
                    </div>
                  )}

                  {/* Bottom bar: scheduled title names (sm+ viewports) */}
                  {singleItem ? (
                    (() => {
                      const isAutoAuction = singleItem.kind === 'auto_auction';
                      const isAuctionScheduled =
                        singleItem.kind === 'manual' &&
                        singleItem.event.calendar_scope === 'auction';
                      const displayTitle = singleItem.linked_title?.name ?? singleItem.title;
                      const accentClass = isAutoAuction
                        ? 'border-l-2 border-[#D4A853] bg-[#0B0B0E]/80 text-[#F7DF9E]'
                        : isAuctionScheduled
                          ? 'border-l-2 border-[#38BDF8] bg-[#0B0B0E]/80 text-[#E0F2FE]'
                          : hasBgImage
                            ? 'border-l-2 border-[#D4A853]/80 bg-[#0B0B0E]/80 text-[#F5F3EE]'
                            : 'border-l-2 border-[#D4A853]/70 bg-[#D4A853]/18 text-[#F5F3EE]';

                      return (
                        <div className="relative z-10 hidden sm:block w-full min-w-0">
                          <div
                            title={displayTitle}
                            className={`text-[11px] font-medium leading-[1.2] px-1.5 py-1 rounded-r rounded-l-[2px] backdrop-blur-[2px] line-clamp-2 break-words ${accentClass}`}
                          >
                            {displayTitle}
                          </div>
                        </div>
                      );
                    })()
                  ) : dayItems.length > 1 ? (
                    <div className="relative z-10 hidden sm:block space-y-0.5 w-full min-w-0">
                      {dayItems.slice(0, 2).map((item) => {
                        const isAutoAuction = item.kind === 'auto_auction';
                        const isAuctionScheduled =
                          item.kind === 'manual' && item.event.calendar_scope === 'auction';
                        const displayTitle = item.linked_title?.name ?? item.title;
                        const labelTone = hasBgImage
                          ? isAutoAuction
                            ? 'bg-[#0B0B0E]/85 text-[#F7DF9E] border-l-2 border-[#D4A853]'
                            : isAuctionScheduled
                              ? 'bg-[#0B0B0E]/85 text-[#BAE6FD] border-l-2 border-[#38BDF8]'
                              : 'bg-[#0B0B0E]/85 text-[#F5F3EE] border-l-2 border-white/50'
                          : isAutoAuction
                            ? 'bg-[#D4A853]/25 text-[#F5F3EE] border-l-2 border-[#D4A853]'
                            : isAuctionScheduled
                              ? 'bg-[#38BDF8]/18 text-[#E0F2FE] border-l-2 border-[#38BDF8]'
                              : 'bg-[#D4A853]/20 text-[#F5F3EE] border-l-2 border-[#D4A853]/70';

                        return (
                          <div
                            key={item.key}
                            title={displayTitle}
                            className={`text-[10px] leading-tight font-medium px-1.5 py-0.5 rounded-r rounded-l-[2px] truncate backdrop-blur-[2px] ${labelTone}`}
                          >
                            {displayTitle}
                          </div>
                        );
                      })}
                      {dayItems.length > 2 && (
                        <div className="text-[10px] font-mono tabular-nums font-semibold text-[#D4A853] px-1 drop-shadow">
                          +{dayItems.length - 2}
                        </div>
                      )}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Selected Day Details + Add Event Form */}
        <section className="lg:col-span-5 space-y-5">
          {/* Selected day events */}
          <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <p className="text-xs text-[#9A968E]">
                  {activeTab === 'personal'
                    ? `Выбранная дата · ${selectedPersonalUser?.username ?? 'Личный календарь'}`
                    : 'Выбранная дата · Календарь аукционов'}
                </p>
                <h2 className="font-display text-xl font-semibold text-[#F5F3EE] mt-0.5">
                  {selectedDateFormatted}
                </h2>
              </div>
              <CalendarIcon className="w-5 h-5 text-[#D4A853]/80 shrink-0" />
            </div>

            {eventsQuery.isLoading || winnersQuery.isLoading ? (
              <div className="h-20 rounded-lg bg-[#0B0B0E]/50 animate-pulse" />
            ) : selectedDayItems.length === 0 ? (
              <p className="text-xs text-[#9A968E] py-3">
                {activeTab === 'personal'
                  ? isViewingOwnPersonalCalendar
                    ? 'На этот день у вас пока ничего не запланировано. Выберите тайтл из каталога сайта ниже.'
                    : `На этот день у пользователя ${selectedPersonalUser?.username ?? ''} нет запланированных просмотров.`
                  : 'На этот день нет проведённых аукционов и запланированных просмотров.'}
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {selectedDayItems.map((item) => {
                  if (item.kind === 'auto_auction') {
                    const winnerIsGame = isGameEntry(item.winner.category, item.linked_title);
                    const winnerIsReading = isReadingEntry(item.winner.category, item.linked_title);
                    return (
                      <div
                        key={item.key}
                        className="py-3 first:pt-0 last:pb-0 flex items-start gap-3"
                      >
                        <div className="w-11 aspect-[2/3] rounded overflow-hidden bg-[#0B0B0E] shrink-0 border border-[#D4A853]/30">
                          <PosterImage
                            src={item.linked_title.poster_url}
                            alt={item.linked_title.name}
                            compact
                            isGame={winnerIsGame}
                            isReading={winnerIsReading}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D4A853]">
                              <Trophy className="w-3 h-3 shrink-0" />
                              <span>Проведённый аукцион</span>
                            </span>
                            <WatchRezkaButton
                              titleName={item.linked_title.name}
                              category={item.winner.category}
                              title={item.linked_title}
                              compact
                            />
                          </div>
                          <p className="text-sm font-semibold text-[#F5F3EE] leading-snug mt-0.5">
                            {item.winner.title.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#9A968E] flex flex-wrap items-center gap-1.5">
                            {item.event_time && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#D4A853]">
                                <Clock className="w-3 h-3" />
                                <span>{item.event_time}</span>
                              </span>
                            )}
                            {item.event_time && <span aria-hidden="true">·</span>}
                            <span>{item.winner.auction_name}</span>
                          </p>
                          {winnerIsGame &&
                            item.linked_title.platforms &&
                            item.linked_title.platforms.length > 0 && (
                              <p className="mt-0.5 text-[11px] text-[#9A968E] truncate">
                                {item.linked_title.platforms.slice(0, 3).join(' · ')}
                              </p>
                            )}
                          {item.description && (
                            <p className="mt-1 text-[11px] font-mono tabular-nums text-[#9A968E]">
                              {item.description}
                            </p>
                          )}
                          <div className="mt-2">
                            <Link
                              to={`/auction/${item.winner.auction_id}`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors"
                            >
                              <span>Открыть результаты аукциона</span>
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  const ev = item.event;
                  const canDelete =
                    user?.role === 'admin' ||
                    (user &&
                      user.id === ev.created_by_user_id &&
                      (ev.calendar_scope === 'personal' || canManageAuctionCalendar));

                  const watchTitleName = ev.linked_title?.name ?? ev.title;
                  const evIsGame = isGameEntry(null, ev.linked_title);
                  const evIsReading = isReadingEntry(null, ev.linked_title);

                  return (
                    <div key={item.key} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                      {ev.linked_title && (
                        <div className="w-11 aspect-[2/3] rounded overflow-hidden bg-[#0B0B0E] shrink-0">
                          <PosterImage
                            src={ev.linked_title.poster_url}
                            alt={ev.linked_title.name}
                            compact
                            isGame={evIsGame}
                            isReading={evIsReading}
                          />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            {item.subtitle && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7DD3FC] mb-0.5">
                                <Gavel className="w-3 h-3 shrink-0" />
                                <span>{item.subtitle}</span>
                              </span>
                            )}
                            <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                              {ev.title}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <WatchRezkaButton
                              titleName={watchTitleName}
                              title={ev.linked_title}
                              compact
                            />
                            {canDelete && (
                              <button
                                type="button"
                                disabled={deleteMutation.isPending}
                                onClick={() => deleteMutation.mutate(ev.id)}
                                aria-label={`Удалить событие ${ev.title}`}
                                className="p-1 text-[#68655F] hover:text-[#EF4444] transition-colors shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="mt-0.5 text-xs text-[#9A968E] flex flex-wrap items-center gap-1.5">
                          {ev.event_time && (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#D4A853]">
                              <Clock className="w-3 h-3" />
                              <span>{ev.event_time}</span>
                            </span>
                          )}
                          {ev.event_time && <span aria-hidden="true">·</span>}
                          <span>Добавил: {ev.created_by_username}</span>
                        </p>
                        {evIsGame &&
                          ev.linked_title?.platforms &&
                          ev.linked_title.platforms.length > 0 && (
                            <p className="mt-0.5 text-[11px] text-[#9A968E] truncate">
                              {ev.linked_title.platforms.slice(0, 3).join(' · ')}
                            </p>
                          )}
                        {ev.description && (
                          <p className="mt-1.5 text-xs text-[#D4D0C8] whitespace-pre-line">
                            {ev.description}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add Event Form (scoped by tab and role) */}
          {activeTab === 'personal' ? (
            isViewingOwnPersonalCalendar ? (
              <form
                onSubmit={handleCreateEvent}
                className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                      Добавить в личный календарь
                    </h3>
                    <p className="text-xs text-[#9A968E] mt-0.5">
                      Дата: <span className="text-[#D4A853]">{selectedDateFormatted}</span>
                    </p>
                  </div>

                  {/* Compact Films / Games / Manga & Comics toggle */}
                  <div
                    role="tablist"
                    aria-label="Тип тайтла для календаря"
                    className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-[#0B0B0E]/45 border border-white/12"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={personalMediaMode === 'video'}
                      onClick={() => {
                        if (personalMediaMode !== 'video') {
                          setPersonalMediaMode('video');
                          clearPersonalPicker(false);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        personalMediaMode === 'video'
                          ? 'bg-[#D4A853] text-[#0B0B0E]'
                          : 'text-[#9A968E] hover:text-[#F5F3EE]'
                      }`}
                    >
                      <Film className="w-3 h-3 shrink-0" />
                      <span>Фильмы</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isPersonalGameMode}
                      onClick={() => {
                        if (personalMediaMode !== 'game') {
                          setPersonalMediaMode('game');
                          clearPersonalPicker(false);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        isPersonalGameMode
                          ? 'bg-[#D4A853] text-[#0B0B0E]'
                          : 'text-[#9A968E] hover:text-[#F5F3EE]'
                      }`}
                    >
                      <Gamepad2 className="w-3 h-3 shrink-0" />
                      <span>Игры</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isPersonalReadingMode}
                      onClick={() => {
                        if (personalMediaMode !== 'reading') {
                          setPersonalMediaMode('reading');
                          clearPersonalPicker(false);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        isPersonalReadingMode
                          ? 'bg-[#D4A853] text-[#0B0B0E]'
                          : 'text-[#9A968E] hover:text-[#F5F3EE]'
                      }`}
                    >
                      <BookOpen className="w-3 h-3 shrink-0" />
                      <span>Манга и комиксы</span>
                    </button>
                  </div>
                </div>

                {/* Unified Search Bar: Site Catalog first, TMDB / IGDB / MangaDex + Comic Vine below */}
                <div ref={personalPickerRef} className="space-y-2.5">
                  <label
                    htmlFor="cal-personal-search"
                    className="block text-xs font-medium text-[#9A968E]"
                  >
                    {isPersonalGameMode
                      ? 'Поиск игры (каталог сайта и IGDB)'
                      : isPersonalReadingMode
                        ? 'Поиск манги и комиксов (каталог сайта, MangaDex и Comic Vine)'
                        : 'Поиск тайтла (каталог сайта и TMDB)'}
                  </label>

                  <div className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-[#68655F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={personalInputRef}
                        id="cal-personal-search"
                        type="text"
                        autoComplete="off"
                        maxLength={200}
                        value={personalTitleQuery}
                        onFocus={() => {
                          if (!hasSelectedPersonalTitle) {
                            setPersonalPickerOpen(true);
                          }
                        }}
                        onClick={() => {
                          if (!hasSelectedPersonalTitle) {
                            setPersonalPickerOpen(true);
                          }
                        }}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setPersonalTitleQuery(nextVal);
                          if (selectedSiteTitle) setSelectedSiteTitle(null);
                          if (selectedTmdbItem) setSelectedTmdbItem(null);
                          if (selectedIgdbItem) setSelectedIgdbItem(null);
                          if (selectedMangaDexItem) setSelectedMangaDexItem(null);
                          if (selectedComicVineItem) setSelectedComicVineItem(null);
                          setPersonalPickerOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setPersonalPickerOpen(false);
                            return;
                          }
                          if (e.key === 'Enter' && !hasSelectedPersonalTitle) {
                            e.preventDefault();
                            setPersonalPickerOpen(true);
                            if (personalTitleQuery.trim().length >= 2) {
                              if (isPersonalGameMode) {
                                void runIgdbSearch(personalTitleQuery);
                              } else if (isPersonalReadingMode) {
                                void runReadingSearch(personalTitleQuery);
                              } else {
                                void runTmdbSearch(personalTitleQuery);
                              }
                            }
                          }
                        }}
                        placeholder={
                          isPersonalGameMode
                            ? 'Нажмите для каталога игр или введите название...'
                            : isPersonalReadingMode
                              ? 'Нажмите для каталога или введите название манги/комикса...'
                              : 'Нажмите для каталога сайта или введите название...'
                        }
                        className="w-full pl-9 pr-9 py-2.5 rounded-lg bg-[#0B0B0E]/45 border border-white/12 text-xs sm:text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                      />

                      {personalTitleQuery || hasSelectedPersonalTitle ? (
                        <button
                          type="button"
                          onClick={() => clearPersonalPicker(true)}
                          aria-label="Очистить выбор тайтла"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPersonalPickerOpen((prev) => !prev);
                            personalInputRef.current?.focus();
                          }}
                          aria-label="Показать каталог сайта"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-150 ${
                              personalPickerOpen ? 'rotate-180 text-[#D4A853]' : ''
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    {!hasSelectedPersonalTitle && trimmedPersonalQuery.length >= 2 && (
                      <button
                        type="button"
                        disabled={
                          isPersonalGameMode
                            ? igdbSearching
                            : isPersonalReadingMode
                              ? mangadexSearching || comicvineSearching
                              : tmdbSearching
                        }
                        onClick={() => {
                          setPersonalPickerOpen(true);
                          if (isPersonalGameMode) {
                            void runIgdbSearch(personalTitleQuery);
                          } else if (isPersonalReadingMode) {
                            void runReadingSearch(personalTitleQuery);
                          } else {
                            void runTmdbSearch(personalTitleQuery);
                          }
                        }}
                        className="px-3 py-2 rounded-lg border border-white/12 bg-[#1D1D24] text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isPersonalGameMode
                          ? igdbSearching
                            ? 'Ищем...'
                            : 'IGDB'
                          : isPersonalReadingMode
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
                    <div className="p-3 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3 items-start">
                      <div className="w-11 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                        <PosterImage
                          src={selectedSiteTitle.title.poster_url}
                          alt={selectedSiteTitle.title.name}
                          compact
                          isGame={isPersonalGameMode}
                          isReading={isPersonalReadingMode}
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-semibold text-[#D4A853]">Из каталога сайта</span>
                          <span className="text-[#68655F]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[#9A968E]">
                            {CATEGORY_LABELS[selectedSiteTitle.category]}
                          </span>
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
                        {selectedSiteTitle.title.platforms &&
                          selectedSiteTitle.title.platforms.length > 0 && (
                            <p className="text-[11px] text-[#9A968E] truncate">
                              {selectedSiteTitle.title.platforms.slice(0, 4).join(' · ')}
                            </p>
                          )}
                        {selectedSiteTitle.title.original_name &&
                          selectedSiteTitle.title.original_name !== selectedSiteTitle.title.name && (
                            <p className="text-xs text-[#68655F] truncate">
                              {selectedSiteTitle.title.original_name}
                            </p>
                          )}
                      </div>
                      <button
                        type="button"
                        onClick={() => clearPersonalPicker(true)}
                        aria-label="Выбрать другой тайтл"
                        className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Selected TMDB Title Info Card */}
                  {!selectedSiteTitle && selectedTmdbItem && (
                    <div className="p-3 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3 items-start">
                      <div className="w-11 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                        <PosterImage
                          src={selectedTmdbItem.poster_url}
                          alt={selectedTmdbItem.name}
                          compact
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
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
                      </div>
                      <button
                        type="button"
                        onClick={() => clearPersonalPicker(true)}
                        aria-label="Снять выбор из TMDB"
                        className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Selected IGDB Game Info Card */}
                  {!selectedSiteTitle && selectedIgdbItem && (
                    <div className="p-3 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3 items-start">
                      <div className="w-11 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                        <PosterImage
                          src={selectedIgdbItem.poster_url}
                          alt={selectedIgdbItem.name}
                          compact
                          isGame
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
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
                          <p className="text-[11px] text-[#9A968E] truncate">
                            {selectedIgdbItem.platforms.slice(0, 4).join(' · ')}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => clearPersonalPicker(true)}
                        aria-label="Снять выбор из IGDB"
                        className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Selected MangaDex Manga Info Card */}
                  {!selectedSiteTitle && selectedMangaDexItem && (
                    <div className="p-3 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3 items-start">
                      <div className="w-11 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                        <PosterImage
                          src={selectedMangaDexItem.poster_url}
                          alt={selectedMangaDexItem.name}
                          compact
                          isReading
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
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
                        </div>
                        <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                          {selectedMangaDexItem.name}
                        </p>
                        {selectedMangaDexItem.authors.length > 0 && (
                          <p className="text-[11px] text-[#9A968E] truncate">
                            {selectedMangaDexItem.authors.slice(0, 3).join(' · ')}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => clearPersonalPicker(true)}
                        aria-label="Снять выбор из MangaDex"
                        className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Selected Comic Vine Comic Info Card */}
                  {!selectedSiteTitle && selectedComicVineItem && (
                    <div className="p-3 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3 items-start">
                      <div className="w-11 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                        <PosterImage
                          src={selectedComicVineItem.poster_url}
                          alt={selectedComicVineItem.name}
                          compact
                          isReading
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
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
                                {selectedComicVineItem.total_issues} вып.
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                          {selectedComicVineItem.name}
                        </p>
                        {selectedComicVineItem.publisher && (
                          <p className="text-[11px] text-[#9A968E] truncate">
                            {selectedComicVineItem.publisher}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => clearPersonalPicker(true)}
                        aria-label="Снять выбор из Comic Vine"
                        className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Unified Dropdown: Site Catalog first, TMDB / IGDB / MangaDex + Comic Vine search below */}
                  {personalPickerOpen && !hasSelectedPersonalTitle && (
                      <div className="rounded-xl border border-white/12 bg-[#0B0B0E] shadow-2xl overflow-hidden">
                        {trimmedPersonalQuery.length === 0 ? (
                          <>
                            <div className="px-3.5 py-2 border-b border-white/[0.06] bg-[#141419]/80 flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]">
                                {isPersonalGameMode
                                  ? 'Игры в каталоге сайта'
                                  : isPersonalReadingMode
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
                                {isPersonalGameMode
                                  ? 'В каталоге сайта пока нет игр. Начните вводить название для поиска в IGDB.'
                                  : isPersonalReadingMode
                                    ? 'В каталоге сайта пока нет манги и комиксов. Начните вводить название для поиска в MangaDex и Comic Vine.'
                                    : 'Каталог сайта пока пуст. Начните вводить название для поиска в TMDB.'}
                              </div>
                            ) : (
                              <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.06]">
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
                                        isGame={isPersonalGameMode}
                                        isReading={isPersonalReadingMode}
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
                              {isPersonalGameMode
                                ? 'Выберите игру из каталога или начните вводить название для поиска в каталоге сайта и IGDB.'
                                : isPersonalReadingMode
                                  ? 'Выберите тайтл из каталога или начните вводить название для одновременного поиска в MangaDex и Comic Vine.'
                                  : 'Выберите тайтл из каталога или начните вводить название для поиска в каталоге сайта и TMDB.'}
                            </div>
                          </>
                        ) : (
                          <>
                            {/* Part 1: Matching Site Catalog Titles */}
                            <div className="px-3.5 py-2 border-b border-white/[0.06] bg-[#141419]/80 flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]">
                                {isPersonalGameMode
                                  ? 'Игры в каталоге сайта'
                                  : isPersonalReadingMode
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
                              <div className="max-h-48 overflow-y-auto divide-y divide-white/[0.06]">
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
                                        isGame={isPersonalGameMode}
                                        isReading={isPersonalReadingMode}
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

                            {/* Part 2: IGDB or TMDB Search Results Below */}
                            {isPersonalGameMode ? (
                              <>
                                <div className="px-3.5 py-2 border-y border-white/10 bg-[#141419]/80 flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                                    Поиск в IGDB
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                                    {igdbSearching
                                      ? 'Поиск...'
                                      : trimmedPersonalQuery.length < 2
                                        ? 'от 2 символов'
                                        : filteredIgdbResults.length}
                                  </span>
                                </div>

                                {trimmedPersonalQuery.length < 2 ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                                    Введите минимум 2 символа для поиска в базе IGDB.
                                  </div>
                                ) : igdbSearching ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                                    Ищем в базе IGDB...
                                  </div>
                                ) : igdbError ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#FDE68A]">
                                    {igdbError} Можно сохранить название без привязки к IGDB.
                                  </div>
                                ) : igdbHasSearched && filteredIgdbResults.length === 0 ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                                    {igdbResults.length > 0
                                      ? 'Все найденные в IGDB игры уже показаны в каталоге сайта выше.'
                                      : 'В IGDB ничего не найдено — можно сохранить название вручную.'}
                                  </div>
                                ) : (
                                  <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06]">
                                    {filteredIgdbResults.slice(0, 6).map((item) => (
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
                                          <div className="flex items-center gap-1.5 text-[11px] text-[#9A968E]">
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
                                                  {item.platforms.slice(0, 2).join(', ')}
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
                                  Выберите игру из каталога сайта или IGDB, либо нажмите «Поставить
                                  на дату», чтобы сохранить без привязки.
                                </div>
                              </>
                            ) : isPersonalReadingMode ? (
                              <>
                                {/* Stacked Group 1: Manga · MangaDex */}
                                <div className="px-3.5 py-2 border-y border-white/10 bg-[#141419]/80 flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                                    Манга · MangaDex
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                                    {mangadexSearching
                                      ? 'Поиск...'
                                      : trimmedPersonalQuery.length < 2
                                        ? 'от 2 символов'
                                        : filteredMangaDexResults.length}
                                  </span>
                                </div>

                                {trimmedPersonalQuery.length < 2 ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                                    Введите минимум 2 символа для поиска в MangaDex.
                                  </div>
                                ) : mangadexSearching ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                                    Ищем в базе MangaDex...
                                  </div>
                                ) : mangadexError ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#FDE68A]">
                                    {mangadexError}
                                  </div>
                                ) : mangadexHasSearched && filteredMangaDexResults.length === 0 ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                                    {mangadexResults.length > 0
                                      ? 'Все найденные в MangaDex тайтлы уже показаны в каталоге сайта выше.'
                                      : 'В MangaDex ничего не найдено.'}
                                  </div>
                                ) : (
                                  <div className="max-h-48 overflow-y-auto divide-y divide-white/[0.06]">
                                    {filteredMangaDexResults.slice(0, 6).map((item) => (
                                      <button
                                        key={`mangadex-${item.mangadex_id}`}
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
                                          <div className="flex items-center gap-1.5 text-[11px] text-[#9A968E]">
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
                                          </div>
                                        </div>
                                        <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {/* Stacked Group 2: Comics · Comic Vine */}
                                <div className="px-3.5 py-2 border-y border-white/10 bg-[#141419]/80 flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                                    Комиксы · Comic Vine
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                                    {comicvineSearching
                                      ? 'Поиск...'
                                      : trimmedPersonalQuery.length < 2
                                        ? 'от 2 символов'
                                        : filteredComicVineResults.length}
                                  </span>
                                </div>

                                {trimmedPersonalQuery.length < 2 ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                                    Введите минимум 2 символа для поиска в Comic Vine.
                                  </div>
                                ) : comicvineSearching ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                                    Ищем в базе Comic Vine...
                                  </div>
                                ) : comicvineError ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#FDE68A]">
                                    {comicvineError}
                                  </div>
                                ) : comicvineHasSearched && filteredComicVineResults.length === 0 ? (
                                  <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                                    {comicvineResults.length > 0
                                      ? 'Все найденные в Comic Vine серии уже показаны в каталоге сайта выше.'
                                      : 'В Comic Vine ничего не найдено.'}
                                  </div>
                                ) : (
                                  <div className="max-h-48 overflow-y-auto divide-y divide-white/[0.06]">
                                    {filteredComicVineResults.slice(0, 6).map((item) => (
                                      <button
                                        key={`comicvine-${item.comicvine_id}`}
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
                                          <div className="flex items-center gap-1.5 text-[11px] text-[#9A968E]">
                                            <span>Комикс</span>
                                            {item.release_date && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="font-mono tabular-nums">
                                                  {item.release_date.slice(0, 4)}
                                                </span>
                                              </>
                                            )}
                                            {item.publisher && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="truncate">{item.publisher}</span>
                                              </>
                                            )}
                                            {item.total_issues !== null && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="font-mono tabular-nums shrink-0">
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
                                  Выберите мангу/комикс из каталога, MangaDex или Comic Vine, либо
                                  нажмите «Поставить на дату», чтобы сохранить вручную.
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
                                      : trimmedPersonalQuery.length < 2
                                        ? 'от 2 символов'
                                        : filteredTmdbResults.length}
                                  </span>
                                </div>

                                {trimmedPersonalQuery.length < 2 ? (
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
                                      : 'В TMDB ничего не найдено — можно сохранить название вручную.'}
                                  </div>
                                ) : (
                                  <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06]">
                                    {filteredTmdbResults.slice(0, 6).map((item) => (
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
                                  Выберите тайтл из каталога сайта или из TMDB, либо нажмите «Поставить
                                  на дату», чтобы сохранить без привязки.
                                </div>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="cal-event-time"
                      className="block text-xs font-medium text-[#9A968E] mb-1"
                    >
                      Время
                    </label>
                    <input
                      id="cal-event-time"
                      type="time"
                      value={eventTime}
                      onChange={(e) => setEventTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/45 border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-8">
                    <label
                      htmlFor="cal-event-desc"
                      className="block text-xs font-medium text-[#9A968E] mb-1"
                    >
                      Заметка (необязательно)
                    </label>
                    <input
                      id="cal-event-desc"
                      type="text"
                      maxLength={1000}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={
                        isPersonalGameMode
                          ? 'Например, кооператив или первое прохождение...'
                          : isPersonalReadingMode
                            ? 'Например, том 1 или совместное обсуждение...'
                            : 'Например, 1 сезон или совместный просмотр...'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/45 border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    createMutation.isPending ||
                    (!hasSelectedPersonalTitle && !trimmedPersonalQuery)
                  }
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {createMutation.isPending ? 'Добавляем...' : 'Поставить на дату'}
                  </span>
                </button>
              </form>
            ) : (
              <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <User className="w-5 h-5 text-[#D4A853] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                      Просмотр чужого календаря
                    </h3>
                    <p className="text-xs text-[#9A968E] leading-relaxed">
                      Сейчас открыт личный календарь участника{' '}
                      <span className="text-[#F5F3EE] font-medium">
                        {selectedPersonalUser?.username ?? ''}
                      </span>
                      . Чтобы поставить тайтл на дату, переключитесь на свой календарь.
                    </p>
                  </div>
                </div>
                {user && (
                  <button
                    type="button"
                    onClick={() => handleSelectPersonalUser(user.id)}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/12 text-[#D4A853] text-xs font-semibold hover:bg-[#D4A853] hover:text-[#0B0B0E] transition-colors cursor-pointer"
                  >
                    <span>Перейти к моему календарю</span>
                  </button>
                )}
              </div>
            )
          ) : canManageAuctionCalendar ? (
            <form
              onSubmit={handleCreateEvent}
              className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                    Назначить просмотр аукциона
                  </h3>
                  <p className="text-xs text-[#9A968E] mt-0.5">
                    Дата: <span className="text-[#D4A853]">{selectedDateFormatted}</span> ·
                    победители аукционов и лоты участников
                  </p>
                </div>
                <Crown className="w-4 h-4 text-[#D4A853] shrink-0 mt-1" />
              </div>

              {/* Filter source type: All / Winners / Lots */}
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { key: 'all', label: 'Все' },
                    { key: 'winner', label: 'Победители' },
                    { key: 'lot', label: 'Лоты участников' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setAuctionPickerFilter(item.key);
                      setSelectedOptionKey('');
                    }}
                    className={`py-1.5 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                      auctionPickerFilter === item.key
                        ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                        : 'border-white/10 bg-[#0B0B0E]/35 text-[#9A968E] hover:text-[#F5F3EE]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div ref={auctionPickerRef} className="relative">
                <label
                  htmlFor="cal-auction-pick"
                  className="block text-xs font-medium text-[#9A968E] mb-1"
                >
                  Победитель аукциона или лот участника
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#68655F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cal-auction-pick"
                    type="text"
                    role="combobox"
                    aria-expanded={auctionPickerOpen}
                    aria-controls="cal-auction-pick-listbox"
                    aria-autocomplete="list"
                    autoComplete="off"
                    value={titleSearch}
                    onFocus={() => setAuctionPickerOpen(true)}
                    onClick={() => setAuctionPickerOpen(true)}
                    onChange={(e) => {
                      setTitleSearch(e.target.value);
                      if (selectedOptionKey) setSelectedOptionKey('');
                      setAuctionPickerOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setAuctionPickerOpen(false);
                      }
                    }}
                    placeholder="Поиск и выбор победителя или лота..."
                    className="w-full pl-8 pr-14 py-2 rounded-lg bg-[#0B0B0E]/45 border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {(titleSearch || selectedOptionKey) && (
                      <button
                        type="button"
                        aria-label="Очистить выбор"
                        onClick={() => {
                          setTitleSearch('');
                          setSelectedOptionKey('');
                          setAuctionPickerOpen(true);
                        }}
                        className="p-0.5 rounded text-[#68655F] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={auctionPickerOpen ? 'Скрыть список' : 'Открыть список'}
                      onClick={() => setAuctionPickerOpen((prev) => !prev)}
                      className="p-0.5 rounded text-[#68655F] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          auctionPickerOpen ? 'rotate-180 text-[#D4A853]' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {auctionPickerOpen && (
                  <div
                    id="cal-auction-pick-listbox"
                    role="listbox"
                    className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-lg border border-white/15 bg-[#141419]/92 backdrop-blur-xl shadow-2xl max-h-60 overflow-y-auto divide-y divide-white/[0.06]"
                  >
                    {winnerOptionsFiltered.length === 0 && lotOptionsFiltered.length === 0 ? (
                      <div className="px-3.5 py-3 text-xs text-[#9A968E]">
                        Ничего не найдено. Можно указать своё название события ниже.
                      </div>
                    ) : (
                      <>
                        {winnerOptionsFiltered.length > 0 && (
                          <div className="py-1">
                            <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#9A968E]">
                              Победители аукционов
                            </p>
                            {winnerOptionsFiltered.map((opt) => {
                              const isSelected = opt.optionKey === selectedOptionKey;
                              return (
                                <button
                                  key={opt.optionKey}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => handlePickOption(opt.optionKey)}
                                  className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-[#D4A853]/18 text-[#FCE199]'
                                      : 'text-[#F5F3EE] hover:bg-white/[0.06]'
                                  }`}
                                >
                                  <div className="w-6 aspect-[2/3] rounded overflow-hidden bg-[#0B0B0E] shrink-0">
                                    <PosterImage
                                      src={opt.posterUrl}
                                      alt={opt.name}
                                      compact
                                      isGame={opt.isGame}
                                      isReading={opt.isReading}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium truncate">{opt.name}</p>
                                    <p className="text-[10px] text-[#9A968E] truncate">
                                      {opt.badgeText}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {lotOptionsFiltered.length > 0 && (
                          <div className="py-1">
                            <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#9A968E]">
                              Лоты участников
                            </p>
                            {lotOptionsFiltered.map((opt) => {
                              const isSelected = opt.optionKey === selectedOptionKey;
                              return (
                                <button
                                  key={opt.optionKey}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => handlePickOption(opt.optionKey)}
                                  className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-[#D4A853]/18 text-[#FCE199]'
                                      : 'text-[#F5F3EE] hover:bg-white/[0.06]'
                                  }`}
                                >
                                  <div className="w-6 aspect-[2/3] rounded overflow-hidden bg-[#0B0B0E] shrink-0">
                                    <PosterImage
                                      src={opt.posterUrl}
                                      alt={opt.name}
                                      compact
                                      isGame={opt.isGame}
                                      isReading={opt.isReading}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium truncate">{opt.name}</p>
                                    <p className="text-[10px] text-[#9A968E] truncate">
                                      {opt.badgeText}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {selectedOption && (
                <div className="flex items-center gap-3 p-2.5 rounded-lg border border-[#38BDF8]/30 bg-[#0B0B0E]/70">
                  <div className="w-9 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                    <PosterImage
                      src={selectedOption.posterUrl}
                      alt={selectedOption.name}
                      compact
                      isGame={selectedOption.isGame}
                      isReading={selectedOption.isReading}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F5F3EE] truncate">
                      {selectedOption.name}
                    </p>
                    <p className="text-[11px] text-[#7DD3FC]">{selectedOption.badgeText}</p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label
                    htmlFor="cal-auction-title"
                    className="block text-xs font-medium text-[#9A968E] mb-1"
                  >
                    Название события
                  </label>
                  <input
                    id="cal-auction-title"
                    type="text"
                    maxLength={160}
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    placeholder="Например, Показ победителя: Дюна"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/45 border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="cal-auction-time"
                    className="block text-xs font-medium text-[#9A968E] mb-1"
                  >
                    Время
                  </label>
                  <input
                    id="cal-auction-time"
                    type="time"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/45 border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="cal-auction-desc"
                  className="block text-xs font-medium text-[#9A968E] mb-1"
                >
                  Комментарий (необязательно)
                </label>
                <textarea
                  id="cal-auction-desc"
                  rows={2}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ссылка на комнату, формат показа или заметка..."
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/45 border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
                />
              </div>

              <button
                type="submit"
                disabled={createMutation.isPending || (!eventTitle.trim() && !selectedOption)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {createMutation.isPending ? 'Добавляем...' : 'Добавить в календарь аукционов'}
                </span>
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5 space-y-2.5">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-[#D4A853] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                    Доступ для премиум-участников
                  </h3>
                  <p className="text-xs text-[#9A968E] leading-relaxed">
                    Назначать даты просмотра победителей аукционов и лотов участников могут
                    премиум-пользователи и администраторы. Проведённые аукционы добавляются в этот
                    календарь автоматически.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Summary Table */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
          {activeTab === 'personal'
            ? `Ближайшие просмотры · ${selectedPersonalUser?.username ?? ''}`
            : 'Ближайшие события календаря аукционов'}
        </h2>
        {upcomingItems.length === 0 ? (
          <div className="p-8 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md text-center text-sm text-[#9A968E]">
            {activeTab === 'personal'
              ? 'Предстоящих просмотров пока нет.'
              : 'Предстоящих просмотров в календаре аукционов пока нет.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-[#9A968E]">
                  <th className="py-3 px-4 font-medium">Дата</th>
                  <th className="py-3 px-4 font-medium">Время</th>
                  <th className="py-3 px-4 font-medium">Событие</th>
                  <th className="py-3 px-4 font-medium">
                    {activeTab === 'auction' ? 'Тип / Организатор' : 'Участник'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {upcomingItems.map((item) => (
                  <tr
                    key={item.key}
                    onClick={() => handleJumpToDate(item.event_date)}
                    className="hover:bg-white/[0.02] cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#D4A853] whitespace-nowrap">
                      {new Date(`${item.event_date}T00:00:00`).toLocaleDateString('ru-RU')}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#9A968E] whitespace-nowrap">
                      {item.event_time ?? '—'}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#F5F3EE]">{item.title}</td>
                    <td className="py-3 px-4 text-xs text-[#9A968E]">
                      {item.kind === 'auto_auction'
                        ? `Проведённый аукцион · ${item.created_by_username}`
                        : item.subtitle
                          ? `${item.subtitle} · ${item.created_by_username}`
                          : item.created_by_username}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Conducted Auctions History quick jump (Auction Tab) */}
      {activeTab === 'auction' && recentAuctions.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
            Проведённые аукционы в календаре
          </h2>
          <div className="overflow-x-auto rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-[#9A968E]">
                  <th className="py-3 px-4 font-medium">Дата</th>
                  <th className="py-3 px-4 font-medium">Аукцион</th>
                  <th className="py-3 px-4 font-medium">Победитель</th>
                  <th className="py-3 px-4 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {recentAuctions.map((item) => {
                  if (item.kind !== 'auto_auction') return null;
                  return (
                    <tr
                      key={item.key}
                      onClick={() => handleJumpToDate(item.event_date)}
                      className="hover:bg-white/[0.02] cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#D4A853] whitespace-nowrap">
                        {new Date(`${item.event_date}T00:00:00`).toLocaleDateString('ru-RU')}
                        {item.event_time ? ` · ${item.event_time}` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#9A968E]">
                        {item.winner.auction_name}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#F5F3EE]">
                        {item.winner.title.name}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          <WatchRezkaButton
                            titleName={item.winner.title.name}
                            category={item.winner.category}
                            title={item.winner.title}
                            compact
                          />
                          <Link
                            to={`/auction/${item.winner.auction_id}`}
                            className="text-xs font-medium text-[#D4A853] hover:text-[#E5BC6B]"
                          >
                            Итоги →
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
    </>
  );
}
