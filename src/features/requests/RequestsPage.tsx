import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  Film,
  Gamepad2,
  Gavel,
  Pencil,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import { PosterImage } from '../../components/PosterImage';
import { WatchRezkaButton } from '../../components/WatchRezkaButton';
import {
  CATEGORY_LABELS,
  getMediaDomainForEntry,
  isGameEntry,
  isReadingEntry,
  normalizeTitleCategory,
  REQUEST_STATUS_LABELS,
  type CatalogItemDTO,
  type ComicVineSearchResultDTO,
  type IgdbSearchResultDTO,
  type MangaDexSearchResultDTO,
  type RequestStatus,
  type SiteCatalogTitleDTO,
  type TitleCategory,
  type TmdbSearchResultDTO,
  type WatchedMediaDomain,
} from '../../types';

const MANUAL_CATEGORY_OPTIONS: Array<{ value: TitleCategory; label: string }> = [
  { value: 'movie', label: CATEGORY_LABELS.movie },
  { value: 'series', label: CATEGORY_LABELS.series },
  { value: 'cartoon', label: CATEGORY_LABELS.cartoon },
];

const READING_CATEGORY_OPTIONS: Array<{ value: TitleCategory; label: string }> = [
  { value: 'manga', label: CATEGORY_LABELS.manga },
  { value: 'comic', label: CATEGORY_LABELS.comic },
];

export function RequestsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const titlePickerRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const tmdbReqSeqRef = useRef(0);
  const igdbReqSeqRef = useRef(0);
  const mangadexReqSeqRef = useRef(0);
  const comicvineReqSeqRef = useRef(0);

  const [formMode, setFormMode] = useState<WatchedMediaDomain>('video');
  const isGameMode = formMode === 'game';
  const isReadingMode = formMode === 'reading';
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>('all');
  const [editingLotId, setEditingLotId] = useState<number | null>(null);
  const [editingWhyDraft, setEditingWhyDraft] = useState('');

  // Unified catalog + TMDB / IGDB / MangaDex + Comic Vine picker state
  const [titleQuery, setTitleQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedSiteTitle, setSelectedSiteTitle] = useState<SiteCatalogTitleDTO | null>(null);
  const [selectedTmdbItem, setSelectedTmdbItem] = useState<TmdbSearchResultDTO | null>(null);
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResultDTO[]>([]);
  const [tmdbError, setTmdbError] = useState<string | null>(null);
  const [tmdbSearching, setTmdbSearching] = useState(false);
  const [tmdbHasSearched, setTmdbHasSearched] = useState(false);
  const [selectedIgdbItem, setSelectedIgdbItem] = useState<IgdbSearchResultDTO | null>(null);
  const [igdbResults, setIgdbResults] = useState<IgdbSearchResultDTO[]>([]);
  const [igdbError, setIgdbError] = useState<string | null>(null);
  const [igdbSearching, setIgdbSearching] = useState(false);
  const [igdbHasSearched, setIgdbHasSearched] = useState(false);
  const [selectedMangaDexItem, setSelectedMangaDexItem] = useState<MangaDexSearchResultDTO | null>(
    null
  );
  const [mangadexResults, setMangaDexResults] = useState<MangaDexSearchResultDTO[]>([]);
  const [mangadexError, setMangaDexError] = useState<string | null>(null);
  const [mangadexSearching, setMangaDexSearching] = useState(false);
  const [mangadexHasSearched, setMangaDexHasSearched] = useState(false);
  const [selectedComicVineItem, setSelectedComicVineItem] =
    useState<ComicVineSearchResultDTO | null>(null);
  const [comicvineResults, setComicVineResults] = useState<ComicVineSearchResultDTO[]>([]);
  const [comicvineError, setComicVineError] = useState<string | null>(null);
  const [comicvineSearching, setComicVineSearching] = useState(false);
  const [comicvineHasSearched, setComicVineHasSearched] = useState(false);
  const [category, setCategory] = useState<TitleCategory>('movie');
  const [whyWatch, setWhyWatch] = useState('');

  const requestsQuery = useQuery({
    queryKey: ['requests', statusFilter],
    queryFn: () => api.listRequests(statusFilter === 'all' ? undefined : statusFilter),
  });

  const catalogQuery = useQuery({
    queryKey: ['catalog', 'all'],
    queryFn: () => api.listCatalog('all'),
  });

  const activeLotByTitleId = useMemo(() => {
    const map = new Map<number, CatalogItemDTO>();
    for (const item of catalogQuery.data ?? []) {
      map.set(item.title_id, item);
    }
    return map;
  }, [catalogQuery.data]);

  const updateLotWhyWatchMutation = useMutation({
    mutationFn: ({ itemId, why_watch }: { itemId: number; why_watch: string | null }) =>
      api.updateCatalogItem(itemId, { why_watch }),
    onSuccess: (updated) => {
      queryClient.setQueryData<CatalogItemDTO[]>(['catalog', 'all'], (prev) =>
        prev ? prev.map((item) => (item.id === updated.id ? updated : item)) : prev
      );
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'] });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['current-auction'] });
      queryClient.invalidateQueries({ queryKey: ['auctions'] });
      queryClient.invalidateQueries({ queryKey: ['winners'] });
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      setEditingLotId(null);
      setEditingWhyDraft('');
      notify(
        updated.title.why_watch ? 'Комментарий сохранён.' : 'Комментарий удалён.',
        'success'
      );
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось обновить комментарий.',
        'error'
      );
    },
  });

  const siteTitlesQuery = useQuery({
    queryKey: ['site-titles'],
    queryFn: () => api.listSiteTitles(),
    refetchOnMount: 'always',
  });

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
      setTmdbError(err instanceof ApiError ? err.detail : 'Ошибка обращения к TMDB.');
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
      setIgdbError(err instanceof ApiError ? err.detail : 'Ошибка обращения к IGDB.');
    } finally {
      if (reqId === igdbReqSeqRef.current) {
        setIgdbSearching(false);
      }
    }
  }, []);

  const runMangaDexSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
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
      setMangaDexError(err instanceof ApiError ? err.detail : 'Ошибка обращения к MangaDex.');
    } finally {
      if (reqId === mangadexReqSeqRef.current) {
        setMangaDexSearching(false);
      }
    }
  }, []);

  const runComicVineSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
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
      setComicVineError(err instanceof ApiError ? err.detail : 'Ошибка обращения к Comic Vine.');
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
      selectedSiteTitle ||
      selectedTmdbItem ||
      selectedIgdbItem ||
      selectedMangaDexItem ||
      selectedComicVineItem
    ) {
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
      if (isGameMode) {
        void runIgdbSearch(q);
      } else if (isReadingMode) {
        void runReadingSearch(q);
      } else {
        void runTmdbSearch(q);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [
    selectedSiteTitle,
    selectedTmdbItem,
    selectedIgdbItem,
    selectedMangaDexItem,
    selectedComicVineItem,
    titleQuery,
    isGameMode,
    isReadingMode,
    runTmdbSearch,
    runIgdbSearch,
    runReadingSearch,
  ]);

  // Close dropdown on outside click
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

  const allSiteTitles = siteTitlesQuery.data ?? [];
  const siteTitles = useMemo(
    () =>
      allSiteTitles.filter((item) => getMediaDomainForEntry(item.category, item.title) === formMode),
    [allSiteTitles, formMode]
  );
  const trimmedTitleQuery = titleQuery.trim();
  const normalizedTitleQuery = trimmedTitleQuery.toLowerCase();

  // Map external IDs in site catalog so search results already in auction or won are handled properly
  const siteTitleByTmdbId = useMemo(() => {
    const map = new Map<number, SiteCatalogTitleDTO>();
    for (const item of siteTitles) {
      if (item.title.tmdb_id) {
        map.set(item.title.tmdb_id, item);
      }
    }
    return map;
  }, [siteTitles]);

  const siteTitleByIgdbId = useMemo(() => {
    const map = new Map<number, SiteCatalogTitleDTO>();
    for (const item of siteTitles) {
      if (item.title.igdb_id) {
        map.set(item.title.igdb_id, item);
      }
    }
    return map;
  }, [siteTitles]);

  const siteTitleByMangaDexId = useMemo(() => {
    const map = new Map<string, SiteCatalogTitleDTO>();
    for (const item of siteTitles) {
      if (item.title.mangadex_id) {
        map.set(item.title.mangadex_id, item);
      }
    }
    return map;
  }, [siteTitles]);

  const siteTitleByComicVineId = useMemo(() => {
    const map = new Map<number, SiteCatalogTitleDTO>();
    for (const item of siteTitles) {
      if (item.title.comicvine_id) {
        map.set(item.title.comicvine_id, item);
      }
    }
    return map;
  }, [siteTitles]);

  // Available titles in site catalog (not currently in active lots; previous winners can return)
  const availableSiteTitlesForPicker = useMemo(
    () =>
      siteTitles
        .filter((item) => item.lot_status !== 'in_lots')
        .sort((a, b) => {
          const rankA = a.lot_status === 'none' ? 0 : 1;
          const rankB = b.lot_status === 'none' ? 0 : 1;
          if (rankA !== rankB) return rankA - rankB;
          return b.id - a.id;
        }),
    [siteTitles]
  );

  // When typing: search across ALL site catalog titles in active domain, sorting available & returnable winners first
  const matchingSiteTitles = useMemo(() => {
    if (!normalizedTitleQuery) return [];
    const matches = siteTitles.filter(
      (item) =>
        item.title.name.toLowerCase().includes(normalizedTitleQuery) ||
        (item.title.original_name ?? '').toLowerCase().includes(normalizedTitleQuery)
    );
    const rank = { none: 0, winner: 1, in_lots: 2 } as const;
    return matches.sort((a, b) => {
      if (rank[a.lot_status] !== rank[b.lot_status]) {
        return rank[a.lot_status] - rank[b.lot_status];
      }
      const aStarts = a.title.name.toLowerCase().startsWith(normalizedTitleQuery) ? 0 : 1;
      const bStarts = b.title.name.toLowerCase().startsWith(normalizedTitleQuery) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return b.id - a.id;
    });
  }, [siteTitles, normalizedTitleQuery]);

  // Track selectable site catalog TMDB / IGDB IDs already listed above so they aren't duplicated
  const matchedAvailableCatalogTmdbIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of matchingSiteTitles) {
      if (item.lot_status !== 'in_lots' && item.title.tmdb_id) {
        ids.add(item.title.tmdb_id);
      }
    }
    return ids;
  }, [matchingSiteTitles]);

  const displayTmdbResults = useMemo(
    () => tmdbResults.filter((item) => !matchedAvailableCatalogTmdbIds.has(item.tmdb_id)),
    [tmdbResults, matchedAvailableCatalogTmdbIds]
  );

  const matchedAvailableCatalogIgdbIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of matchingSiteTitles) {
      if (item.lot_status !== 'in_lots' && item.title.igdb_id) {
        ids.add(item.title.igdb_id);
      }
    }
    return ids;
  }, [matchingSiteTitles]);

  const displayIgdbResults = useMemo(
    () => igdbResults.filter((item) => !matchedAvailableCatalogIgdbIds.has(item.igdb_id)),
    [igdbResults, matchedAvailableCatalogIgdbIds]
  );

  const matchedAvailableCatalogMangaDexIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of matchingSiteTitles) {
      if (item.lot_status !== 'in_lots' && item.title.mangadex_id) {
        ids.add(item.title.mangadex_id);
      }
    }
    return ids;
  }, [matchingSiteTitles]);

  const displayMangaDexResults = useMemo(
    () =>
      mangadexResults.filter(
        (item) => !matchedAvailableCatalogMangaDexIds.has(item.mangadex_id)
      ),
    [mangadexResults, matchedAvailableCatalogMangaDexIds]
  );

  const matchedAvailableCatalogComicVineIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of matchingSiteTitles) {
      if (item.lot_status !== 'in_lots' && item.title.comicvine_id) {
        ids.add(item.title.comicvine_id);
      }
    }
    return ids;
  }, [matchingSiteTitles]);

  const displayComicVineResults = useMemo(
    () =>
      comicvineResults.filter(
        (item) => !matchedAvailableCatalogComicVineIds.has(item.comicvine_id)
      ),
    [comicvineResults, matchedAvailableCatalogComicVineIds]
  );

  // Block manual submission only if typed title exactly matches a title currently in active lots
  const blockedManualMatch = useMemo(() => {
    if (
      selectedSiteTitle ||
      selectedTmdbItem ||
      selectedIgdbItem ||
      selectedMangaDexItem ||
      selectedComicVineItem ||
      !normalizedTitleQuery
    ) {
      return null;
    }
    return (
      siteTitles.find(
        (item) =>
          item.lot_status === 'in_lots' &&
          (item.title.name.trim().toLowerCase() === normalizedTitleQuery ||
            (item.title.original_name ?? '').trim().toLowerCase() === normalizedTitleQuery)
      ) ?? null
    );
  }, [
    selectedSiteTitle,
    selectedTmdbItem,
    selectedIgdbItem,
    selectedMangaDexItem,
    selectedComicVineItem,
    normalizedTitleQuery,
    siteTitles,
  ]);

  const addToCatalogMutation = useMutation({
    mutationFn: api.addCatalogItem,
    onSuccess: (created) => {
      const isReturnedWinner = (created.catalog_item.win_count ?? 0) > 0;
      notify(
        isReturnedWinner
          ? `«${created.catalog_item.title.name}» возвращён в лоты (${CATEGORY_LABELS[created.catalog_item.category]}) с 0 е-баллов.`
          : `«${created.catalog_item.title.name}» добавлен в лоты (${CATEGORY_LABELS[created.catalog_item.category]}).`,
        'success'
      );
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'] });
      queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['current-auction'] });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      queryClient.invalidateQueries({ queryKey: ['winners'] });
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
      setMangaDexResults([]);
      setMangaDexError(null);
      setMangaDexHasSearched(false);
      setComicVineResults([]);
      setComicVineError(null);
      setComicVineHasSearched(false);
      setCategory(isGameMode ? 'game' : isReadingMode ? 'manga' : 'movie');
      setWhyWatch('');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить лот.', 'error');
    },
  });

  const handleSwitchFormMode = (nextMode: WatchedMediaDomain) => {
    if (nextMode === formMode) return;
    setFormMode(nextMode);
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
    setMangaDexResults([]);
    setMangaDexError(null);
    setMangaDexHasSearched(false);
    setComicVineResults([]);
    setComicVineError(null);
    setComicVineHasSearched(false);
    setCategory(nextMode === 'game' ? 'game' : nextMode === 'reading' ? 'manga' : 'movie');
  };

  const handleSelectSiteTitle = (item: SiteCatalogTitleDTO) => {
    if (item.lot_status === 'in_lots') return;
    setSelectedSiteTitle(item);
    setSelectedTmdbItem(null);
    setSelectedIgdbItem(null);
    setSelectedMangaDexItem(null);
    setSelectedComicVineItem(null);
    setTitleQuery(item.title.name);
    const normalizedCategory = normalizeTitleCategory(item.category);
    setCategory(
      isGameMode
        ? 'game'
        : isReadingMode
          ? normalizedCategory === 'comic'
            ? 'comic'
            : 'manga'
          : normalizedCategory === 'other'
            ? 'movie'
            : normalizedCategory
    );
    if (item.title.why_watch && !whyWatch.trim()) {
      setWhyWatch(item.title.why_watch);
    }
    setPickerOpen(false);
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
    const existing = siteTitleByTmdbId.get(item.tmdb_id);
    if (existing && existing.lot_status === 'in_lots') {
      return;
    }
    if (existing) {
      handleSelectSiteTitle(existing);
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
    const existing = siteTitleByIgdbId.get(item.igdb_id);
    if (existing && existing.lot_status === 'in_lots') {
      return;
    }
    if (existing) {
      handleSelectSiteTitle(existing);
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
    const existing = siteTitleByMangaDexId.get(item.mangadex_id);
    if (existing && existing.lot_status === 'in_lots') {
      return;
    }
    if (existing) {
      handleSelectSiteTitle(existing);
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
    setMangaDexResults([]);
    setMangaDexError(null);
    setMangaDexHasSearched(false);
    setComicVineResults([]);
    setComicVineError(null);
    setComicVineHasSearched(false);
  };

  const handleSelectComicVineItem = (item: ComicVineSearchResultDTO) => {
    const existing = siteTitleByComicVineId.get(item.comicvine_id);
    if (existing && existing.lot_status === 'in_lots') {
      return;
    }
    if (existing) {
      handleSelectSiteTitle(existing);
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
    setMangaDexResults([]);
    setMangaDexError(null);
    setMangaDexHasSearched(false);
    setComicVineResults([]);
    setComicVineError(null);
    setComicVineHasSearched(false);
  };

  const handleClearSelection = (focusInput = true) => {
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
    setMangaDexResults([]);
    setMangaDexError(null);
    setMangaDexHasSearched(false);
    setComicVineResults([]);
    setComicVineError(null);
    setComicVineHasSearched(false);
    if (focusInput) {
      setPickerOpen(true);
      window.setTimeout(() => titleInputRef.current?.focus(), 0);
    }
  };

  const handleSubmitLot = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedWhy = whyWatch.trim() || undefined;
    const effectiveCategory: TitleCategory = isGameMode
      ? 'game'
      : isReadingMode
        ? category === 'comic'
          ? 'comic'
          : 'manga'
        : category;

    if (selectedSiteTitle) {
      if (selectedSiteTitle.lot_status === 'in_lots') return;
      addToCatalogMutation.mutate({
        title_id: selectedSiteTitle.id,
        category: effectiveCategory,
        why_watch: cleanedWhy,
      });
      return;
    }

    if (selectedIgdbItem) {
      const existing = siteTitleByIgdbId.get(selectedIgdbItem.igdb_id);
      if (existing && existing.lot_status === 'in_lots') return;
      addToCatalogMutation.mutate({
        igdb_id: selectedIgdbItem.igdb_id,
        media_type: 'game',
        category: 'game',
        why_watch: cleanedWhy,
      });
      return;
    }

    if (selectedMangaDexItem) {
      const existing = siteTitleByMangaDexId.get(selectedMangaDexItem.mangadex_id);
      if (existing && existing.lot_status === 'in_lots') return;
      addToCatalogMutation.mutate({
        mangadex_id: selectedMangaDexItem.mangadex_id,
        media_type: 'manga',
        category: 'manga',
        why_watch: cleanedWhy,
      });
      return;
    }

    if (selectedComicVineItem) {
      const existing = siteTitleByComicVineId.get(selectedComicVineItem.comicvine_id);
      if (existing && existing.lot_status === 'in_lots') return;
      addToCatalogMutation.mutate({
        comicvine_id: selectedComicVineItem.comicvine_id,
        media_type: 'comic',
        category: 'comic',
        why_watch: cleanedWhy,
      });
      return;
    }

    if (selectedTmdbItem) {
      const existing = siteTitleByTmdbId.get(selectedTmdbItem.tmdb_id);
      if (existing && existing.lot_status === 'in_lots') return;
      addToCatalogMutation.mutate({
        tmdb_id: selectedTmdbItem.tmdb_id,
        media_type: selectedTmdbItem.media_type,
        category: effectiveCategory,
        why_watch: cleanedWhy,
      });
      return;
    }

    if (!trimmedTitleQuery) {
      notify(
        isGameMode
          ? 'Выберите игру из каталога сайта или IGDB либо введите название.'
          : isReadingMode
            ? 'Выберите мангу/комикс из каталога, MangaDex или Comic Vine либо введите название.'
            : 'Выберите тайтл из каталога сайта или TMDB либо введите название.',
        'error'
      );
      titleInputRef.current?.focus();
      return;
    }
    if (blockedManualMatch) {
      notify('Этот тайтл уже участвует в аукционе.', 'error');
      return;
    }

    addToCatalogMutation.mutate({
      name: trimmedTitleQuery,
      media_type: isGameMode ? 'game' : effectiveCategory,
      category: effectiveCategory,
      why_watch: cleanedWhy,
    });
  };

  const mediaTypeLabel = (mt: string) => {
    if (mt === 'game') return 'Игра';
    if (mt === 'manga') return 'Манга';
    if (mt === 'comic') return 'Комиксы';
    if (mt === 'movie') return 'Фильм';
    if (mt === 'tv' || mt === 'series') return 'Сериал';
    if (mt === 'cartoon' || mt === 'anime') return 'Мультфильм / Аниме';
    return 'Другое';
  };

  const hasSelectedTitle = Boolean(
    selectedSiteTitle ||
      selectedTmdbItem ||
      selectedIgdbItem ||
      selectedMangaDexItem ||
      selectedComicVineItem
  );

  const canSubmit =
    !addToCatalogMutation.isPending &&
    !blockedManualMatch &&
    Boolean(hasSelectedTitle || trimmedTitleQuery);

  return (
    <div className="space-y-10">
      {/* Page header */}
      <div className="border-b border-white/[0.08] pb-6">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
          Добавить лот
        </h1>
        <p className="mt-2 text-sm text-[#9A968E] max-w-2xl">
          {isGameMode
            ? 'Выберите игру из каталога сайта (включая прошлых победителей), найдите новую в базе IGDB или введите название вручную. Возвращённые победители стартуют новый раунд с 0 е-баллов.'
            : isReadingMode
              ? 'Выберите мангу или комикс из каталога сайта, найдите одновременно в базах MangaDex и Comic Vine или введите название вручную. Возвращённые победители стартуют новый раунд с 0 е-баллов.'
              : 'Выберите тайтл из каталога сайта (включая прошлых победителей), найдите новый в базе TMDB или введите название вручную. Нельзя добавить только те тайтлы, которые уже находятся в активных лотах.'}
        </p>
      </div>

      {/* Unified Creation Form */}
      <form
        onSubmit={handleSubmitLot}
        className="rounded-xl border border-white/[0.08] bg-[#141419] p-5 sm:p-6 space-y-5"
      >
        {/* Mode Switcher: Фильмы и сериалы / Игры / Манга и комиксы */}
        <div
          role="tablist"
          aria-label="Тип добавляемого лота"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0B0B0E] border border-[#D4A853]/30 w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={formMode === 'video'}
            onClick={() => handleSwitchFormMode('video')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              formMode === 'video'
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span>Фильмы и сериалы</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isGameMode}
            onClick={() => handleSwitchFormMode('game')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isGameMode
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
            <span>Игры</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isReadingMode}
            onClick={() => handleSwitchFormMode('reading')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isReadingMode
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>Манга и комиксы</span>
          </button>
        </div>

        {/* Unified Site Catalog + External Search Field */}
        <div ref={titlePickerRef} className="space-y-2.5">
          <label htmlFor="unified-title-input" className="block text-xs font-medium text-[#9A968E]">
            {isGameMode
              ? 'Игра — поиск по каталогу сайта и базе IGDB'
              : isReadingMode
                ? 'Манга или комикс — поиск по каталогу, MangaDex и Comic Vine'
                : 'Тайтл — поиск по каталогу сайта и базе TMDB'}
          </label>

          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#9A968E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={titleInputRef}
                id="unified-title-input"
                type="text"
                autoComplete="off"
                maxLength={200}
                value={titleQuery}
                onFocus={() => {
                  if (!hasSelectedTitle) {
                    setPickerOpen(true);
                  }
                }}
                onClick={() => {
                  if (!hasSelectedTitle) {
                    setPickerOpen(true);
                  }
                }}
                onChange={(e) => {
                  setTitleQuery(e.target.value);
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
                  if (e.key === 'Enter' && !hasSelectedTitle) {
                    e.preventDefault();
                    setPickerOpen(true);
                    if (titleQuery.trim().length >= 2) {
                      if (isGameMode) {
                        void runIgdbSearch(titleQuery);
                      } else if (isReadingMode) {
                        void runReadingSearch(titleQuery);
                      } else {
                        void runTmdbSearch(titleQuery);
                      }
                    }
                  }
                }}
                placeholder={
                  isGameMode
                    ? 'Нажмите, чтобы увидеть свободные игры каталога, или введите название для поиска в IGDB...'
                    : isReadingMode
                      ? 'Нажмите, чтобы увидеть каталог, или введите название для поиска в MangaDex и Comic Vine...'
                      : 'Нажмите, чтобы увидеть свободные тайтлы каталога, или введите название для поиска...'
                }
                className="w-full pl-10 pr-9 py-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
              />

              {titleQuery || hasSelectedTitle ? (
                <button
                  type="button"
                  onClick={() => handleClearSelection(true)}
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
                  aria-label="Показать тайтлы каталога сайта"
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

            {!hasSelectedTitle && trimmedTitleQuery.length >= 2 && (
              <button
                type="button"
                disabled={
                  isGameMode
                    ? igdbSearching
                    : isReadingMode
                      ? mangadexSearching && comicvineSearching
                      : tmdbSearching
                }
                onClick={() => {
                  setPickerOpen(true);
                  if (isGameMode) {
                    void runIgdbSearch(titleQuery);
                  } else if (isReadingMode) {
                    void runReadingSearch(titleQuery);
                  } else {
                    void runTmdbSearch(titleQuery);
                  }
                }}
                className="px-3.5 py-2.5 rounded-lg border border-white/12 bg-[#1D1D24] text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isGameMode
                  ? igdbSearching
                    ? 'Ищем...'
                    : 'IGDB'
                  : isReadingMode
                    ? mangadexSearching || comicvineSearching
                      ? 'Ищем...'
                      : 'Найти'
                    : tmdbSearching
                      ? 'Ищем...'
                      : 'TMDB'}
              </button>
            )}
          </div>

          {/* Blocked exact manual match notice */}
          {blockedManualMatch && (
            <div className="p-3 rounded-lg border border-[#EAB308]/35 bg-[#EAB308]/[0.07] flex items-center gap-2.5 text-xs text-[#FDE68A]">
              <AlertCircle className="w-4 h-4 text-[#EAB308] shrink-0" />
              <span>
                {isGameMode ? 'Игра' : 'Тайтл'} «{blockedManualMatch.title.name}» уже участвует в
                аукционе и не может быть добавлен повторно.
              </span>
            </div>
          )}

          {/* Selected Site Catalog Title Info Card */}
          {selectedSiteTitle && (
            <div className="p-3.5 sm:p-4 rounded-xl border border-[#D4A853]/45 bg-[#0B0B0E]/90 flex gap-3.5 items-start">
              <div className="w-12 sm:w-14 aspect-[2/3] rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                <PosterImage
                  src={selectedSiteTitle.title.poster_url}
                  alt={selectedSiteTitle.title.name}
                  compact
                  isGame={isGameMode}
                  isReading={isReadingMode}
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-[#D4A853]">Из каталога сайта</span>
                  {selectedSiteTitle.lot_status === 'winner' && (
                    <>
                      <span className="text-[#68655F]" aria-hidden="true">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#86EFAC]">
                        <Trophy className="w-3 h-3 shrink-0" />
                        <span>
                          Победитель
                          {selectedSiteTitle.win_count > 1
                            ? ` ×${selectedSiteTitle.win_count}`
                            : ''}
                          {' · новый раунд с 0 е-баллов'}
                        </span>
                      </span>
                    </>
                  )}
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
              </div>

              <button
                type="button"
                onClick={() => handleClearSelection(true)}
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
                    {mediaTypeLabel(selectedTmdbItem.media_type)}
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
                onClick={() => handleClearSelection(true)}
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
                onClick={() => handleClearSelection(true)}
                aria-label="Снять выбор из IGDB"
                className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Selected MangaDex Info Card */}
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
                    Авторы: {selectedMangaDexItem.authors.slice(0, 4).join(', ')}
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
                onClick={() => handleClearSelection(true)}
                aria-label="Снять выбор из MangaDex"
                className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Selected Comic Vine Info Card */}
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
                  <span className="text-[#9A968E]">Комиксы</span>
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
                  {selectedComicVineItem.total_issues != null && (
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
                onClick={() => handleClearSelection(true)}
                aria-label="Снять выбор из Comic Vine"
                className="p-1 rounded text-[#9A968E] hover:text-[#F5F3EE] transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Unified Dropdown: Available Site Catalog titles on click, Site Catalog + External Search on typing */}
          {pickerOpen && !hasSelectedTitle && (
            <div className="rounded-xl border border-white/12 bg-[#0B0B0E] shadow-2xl overflow-hidden">
              {trimmedTitleQuery.length === 0 ? (
                <>
                  <div className="px-3.5 py-2 border-b border-white/[0.06] bg-[#141419]/80 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]">
                      {isGameMode
                        ? 'Свободные игры каталога сайта'
                        : isReadingMode
                          ? 'Свободная манга и комиксы каталога'
                          : 'Свободные тайтлы каталога сайта'}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#9A968E]">
                      {availableSiteTitlesForPicker.length}
                    </span>
                  </div>

                  {siteTitlesQuery.isLoading ? (
                    <div className="px-3.5 py-3 text-xs text-[#9A968E]">
                      Загружаем каталог сайта...
                    </div>
                  ) : availableSiteTitlesForPicker.length === 0 ? (
                    <div className="px-3.5 py-3 text-xs text-[#9A968E]">
                      {isGameMode
                        ? 'Свободных игр в каталоге сайта пока нет. Начните вводить название для поиска в IGDB или добавления вручную.'
                        : isReadingMode
                          ? 'Свободной манги и комиксов в каталоге пока нет. Введите название для поиска в MangaDex и Comic Vine или добавления вручную.'
                          : 'Свободных тайтлов в каталоге сайта пока нет. Начните вводить название для поиска в TMDB или добавления вручную.'}
                    </div>
                  ) : (
                    <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.06]">
                      {availableSiteTitlesForPicker.map((item) => (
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
                              isGame={isGameMode}
                              isReading={isReadingMode}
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
                              {isGameMode &&
                                item.title.platforms &&
                                item.title.platforms.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate">
                                      {item.title.platforms.slice(0, 2).join(', ')}
                                    </span>
                                  </>
                                )}
                            </div>
                          </div>
                          {item.lot_status === 'winner' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#22C55E]/35 bg-[#22C55E]/10 text-[11px] font-medium text-[#86EFAC] whitespace-nowrap shrink-0">
                              <Trophy className="w-3 h-3 shrink-0" />
                              <span>
                                Побеждал{item.win_count > 1 ? ` ×${item.win_count}` : ''} · вернуть
                              </span>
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
                    {isGameMode
                      ? 'Показаны доступные игры каталога, включая прошлых победителей (вернутся с 0 е-баллов). Начните вводить название для поиска по каталогу и в IGDB.'
                      : isReadingMode
                        ? 'Показана доступная манга и комиксы каталога. Начните вводить название для одновременного поиска в MangaDex и Comic Vine.'
                        : 'Показаны доступные тайтлы каталога, включая прошлых победителей (вернутся с 0 е-баллов). Начните вводить название для поиска по каталогу и в TMDB.'}
                  </div>
                </>
              ) : (
                <>
                  {/* Part 1: Site Catalog matches */}
                  <div className="px-3.5 py-2 border-b border-white/[0.06] bg-[#141419]/80 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]">
                      {isGameMode
                        ? 'Игры в каталоге сайта'
                        : isReadingMode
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
                      {matchingSiteTitles.map((item) => {
                        const isBlocked = item.lot_status === 'in_lots';
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={isBlocked}
                            onClick={() => handleSelectSiteTitle(item)}
                            className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[#141419] disabled:opacity-50 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                              <PosterImage
                                src={item.title.poster_url}
                                alt={item.title.name}
                                compact
                                isGame={isGameMode}
                                isReading={isReadingMode}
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
                                {isGameMode &&
                                  item.title.platforms &&
                                  item.title.platforms.length > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="truncate">
                                        {item.title.platforms.slice(0, 2).join(', ')}
                                      </span>
                                    </>
                                  )}
                              </div>
                            </div>
                            {item.lot_status === 'winner' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#22C55E]/35 bg-[#22C55E]/10 text-[11px] font-medium text-[#86EFAC] whitespace-nowrap shrink-0">
                                <Trophy className="w-3 h-3 shrink-0" />
                                <span>
                                  Побеждал{item.win_count > 1 ? ` ×${item.win_count}` : ''} · вернуть
                                </span>
                              </span>
                            ) : item.lot_status === 'in_lots' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#D4A853]/30 bg-[#D4A853]/10 text-[11px] font-medium text-[#D4A853] whitespace-nowrap shrink-0">
                                <Gavel className="w-3 h-3 shrink-0" />
                                <span>В аукционе</span>
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#9A968E] whitespace-nowrap shrink-0">
                                Выбрать
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Part 2: External Search Below (IGDB for Games, TMDB for Video) */}
                  {isGameMode ? (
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
                              : displayIgdbResults.length}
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
                          {igdbError} Можно добавить игру вручную без привязки к IGDB.
                        </div>
                      ) : igdbHasSearched && displayIgdbResults.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                          {igdbResults.length > 0
                            ? 'Найденные игры уже отображены в каталоге сайта выше.'
                            : 'В IGDB ничего не найдено — можно добавить лот вручную без привязки к базе.'}
                        </div>
                      ) : (
                        <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.06]">
                          {displayIgdbResults.slice(0, 8).map((item) => {
                            const existingSite = siteTitleByIgdbId.get(item.igdb_id);
                            const isBlocked = Boolean(
                              existingSite && existingSite.lot_status === 'in_lots'
                            );

                            return (
                              <button
                                key={`igdb-${item.igdb_id}`}
                                type="button"
                                disabled={isBlocked}
                                onClick={() => handleSelectIgdbItem(item)}
                                className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[#141419] disabled:opacity-50 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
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
                                    {item.igdb_rating !== null && item.igdb_rating > 0 && (
                                      <>
                                        {item.release_date && <span aria-hidden="true">·</span>}
                                        <span className="font-mono tabular-nums text-[#D4A853]">
                                          ★ {item.igdb_rating.toFixed(1)}
                                        </span>
                                      </>
                                    )}
                                    {item.platforms.length > 0 && (
                                      <>
                                        {(item.release_date || (item.igdb_rating !== null && item.igdb_rating > 0)) && (
                                          <span aria-hidden="true">·</span>
                                        )}
                                        <span className="truncate">
                                          {item.platforms.slice(0, 3).join(', ')}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                {existingSite?.lot_status === 'winner' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#22C55E]/35 bg-[#22C55E]/10 text-[11px] font-medium text-[#86EFAC] whitespace-nowrap shrink-0">
                                    <Trophy className="w-3 h-3 shrink-0" />
                                    <span>Побеждал · вернуть</span>
                                  </span>
                                ) : existingSite?.lot_status === 'in_lots' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#D4A853]/30 bg-[#D4A853]/10 text-[11px] font-medium text-[#D4A853] whitespace-nowrap shrink-0">
                                    <Gavel className="w-3 h-3 shrink-0" />
                                    <span>В аукционе</span>
                                  </span>
                                ) : (
                                  <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="px-3.5 py-2 border-t border-white/[0.06] bg-[#141419]/60 text-[11px] text-[#9A968E]">
                        Выберите доступную игру из каталога сайта или IGDB, либо нажмите «Добавить
                        лот», чтобы создать вручную.
                      </div>
                    </>
                  ) : isReadingMode ? (
                    <>
                      {/* Stacked Group 1: Manga · MangaDex */}
                      <div className="px-3.5 py-2 border-y border-white/10 bg-[#141419]/80 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                          Манга · MangaDex
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                          {mangadexSearching
                            ? 'Поиск...'
                            : trimmedTitleQuery.length < 2
                              ? 'от 2 символов'
                              : displayMangaDexResults.length}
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
                          {mangadexError} Можно добавить тайтл вручную.
                        </div>
                      ) : mangadexHasSearched && displayMangaDexResults.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                          {mangadexResults.length > 0
                            ? 'Найденная манга уже отображена в каталоге сайта выше.'
                            : 'В MangaDex совпадений не найдено.'}
                        </div>
                      ) : (
                        <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06]">
                          {displayMangaDexResults.slice(0, 8).map((item) => {
                            const existingSite = siteTitleByMangaDexId.get(item.mangadex_id);
                            const isBlocked = Boolean(
                              existingSite && existingSite.lot_status === 'in_lots'
                            );
                            return (
                              <button
                                key={`md-${item.mangadex_id}`}
                                type="button"
                                disabled={isBlocked}
                                onClick={() => handleSelectMangaDexItem(item)}
                                className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[#141419] disabled:opacity-50 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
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
                                  </div>
                                </div>
                                {existingSite?.lot_status === 'winner' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#22C55E]/35 bg-[#22C55E]/10 text-[11px] font-medium text-[#86EFAC] whitespace-nowrap shrink-0">
                                    <Trophy className="w-3 h-3 shrink-0" />
                                    <span>Побеждал · вернуть</span>
                                  </span>
                                ) : existingSite?.lot_status === 'in_lots' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#D4A853]/30 bg-[#D4A853]/10 text-[11px] font-medium text-[#D4A853] whitespace-nowrap shrink-0">
                                    <Gavel className="w-3 h-3 shrink-0" />
                                    <span>В аукционе</span>
                                  </span>
                                ) : (
                                  <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                )}
                              </button>
                            );
                          })}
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
                            : trimmedTitleQuery.length < 2
                              ? 'от 2 символов'
                              : displayComicVineResults.length}
                        </span>
                      </div>

                      {trimmedTitleQuery.length < 2 ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                          Введите минимум 2 символа для поиска в Comic Vine.
                        </div>
                      ) : comicvineSearching ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#9A968E]">
                          Ищем комиксы в Comic Vine...
                        </div>
                      ) : comicvineError ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#FDE68A]">
                          {comicvineError} Можно добавить тайтл вручную.
                        </div>
                      ) : comicvineHasSearched && displayComicVineResults.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                          {comicvineResults.length > 0
                            ? 'Найденные комиксы уже отображены в каталоге сайта выше.'
                            : 'В Comic Vine совпадений не найдено.'}
                        </div>
                      ) : (
                        <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06]">
                          {displayComicVineResults.slice(0, 8).map((item) => {
                            const existingSite = siteTitleByComicVineId.get(item.comicvine_id);
                            const isBlocked = Boolean(
                              existingSite && existingSite.lot_status === 'in_lots'
                            );
                            return (
                              <button
                                key={`cv-${item.comicvine_id}`}
                                type="button"
                                disabled={isBlocked}
                                onClick={() => handleSelectComicVineItem(item)}
                                className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[#141419] disabled:opacity-50 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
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
                                    <span>Комиксы</span>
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
                                    {item.total_issues != null && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums">
                                          {item.total_issues} вып.
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                {existingSite?.lot_status === 'winner' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#22C55E]/35 bg-[#22C55E]/10 text-[11px] font-medium text-[#86EFAC] whitespace-nowrap shrink-0">
                                    <Trophy className="w-3 h-3 shrink-0" />
                                    <span>Побеждал · вернуть</span>
                                  </span>
                                ) : existingSite?.lot_status === 'in_lots' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#D4A853]/30 bg-[#D4A853]/10 text-[11px] font-medium text-[#D4A853] whitespace-nowrap shrink-0">
                                    <Gavel className="w-3 h-3 shrink-0" />
                                    <span>В аукционе</span>
                                  </span>
                                ) : (
                                  <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="px-3.5 py-2 border-t border-white/[0.06] bg-[#141419]/60 text-[11px] text-[#9A968E]">
                        Выберите мангу или комикс из каталога, MangaDex или Comic Vine, либо нажмите
                        «Добавить лот», чтобы создать вручную.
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
                              : displayTmdbResults.length}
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
                          {tmdbError} Можно добавить тайтл вручную без привязки к TMDB.
                        </div>
                      ) : tmdbHasSearched && displayTmdbResults.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-[#68655F]">
                          {tmdbResults.length > 0
                            ? 'Найденные тайтлы уже отображены в каталоге сайта выше.'
                            : 'В TMDB ничего не найдено — можно добавить лот вручную без привязки к базе фильмов.'}
                        </div>
                      ) : (
                        <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.06]">
                          {displayTmdbResults.slice(0, 8).map((item) => {
                            const existingSite = siteTitleByTmdbId.get(item.tmdb_id);
                            const isBlocked = Boolean(
                              existingSite && existingSite.lot_status === 'in_lots'
                            );

                            return (
                              <button
                                key={`${item.media_type}-${item.tmdb_id}`}
                                type="button"
                                disabled={isBlocked}
                                onClick={() => handleSelectTmdbItem(item)}
                                className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[#141419] disabled:opacity-50 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
                              >
                                <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                                  <PosterImage src={item.poster_url} alt={item.name} compact />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-medium text-[#F5F3EE] truncate">
                                    {item.name}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9A968E]">
                                    <span>{mediaTypeLabel(item.media_type)}</span>
                                    {item.release_date && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums">
                                          {item.release_date.slice(0, 4)}
                                        </span>
                                      </>
                                    )}
                                    {item.tmdb_rating !== null && item.tmdb_rating > 0 && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums text-[#D4A853]">
                                          ★ {item.tmdb_rating.toFixed(1)}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                {existingSite?.lot_status === 'winner' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#22C55E]/35 bg-[#22C55E]/10 text-[11px] font-medium text-[#86EFAC] whitespace-nowrap shrink-0">
                                    <Trophy className="w-3 h-3 shrink-0" />
                                    <span>Побеждал · вернуть</span>
                                  </span>
                                ) : existingSite?.lot_status === 'in_lots' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#D4A853]/30 bg-[#D4A853]/10 text-[11px] font-medium text-[#D4A853] whitespace-nowrap shrink-0">
                                    <Gavel className="w-3 h-3 shrink-0" />
                                    <span>В аукционе</span>
                                  </span>
                                ) : (
                                  <Check className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="px-3.5 py-2 border-t border-white/[0.06] bg-[#141419]/60 text-[11px] text-[#9A968E]">
                        Выберите доступный тайтл из каталога сайта или TMDB, либо нажмите «Добавить
                        лот», чтобы создать без привязки к базе фильмов.
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Category & Why Watch / Why Play / Why Read */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-1">
          {!isGameMode && (
            <div className="md:col-span-4">
              <label
                htmlFor="manual-category-select"
                className="block text-xs font-medium text-[#9A968E] mb-1.5"
              >
                Тип контента (столбец в лотах)
              </label>
              <select
                id="manual-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as TitleCategory)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
              >
                {(isReadingMode ? READING_CATEGORY_OPTIONS : MANUAL_CATEGORY_OPTIONS).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={isGameMode ? 'md:col-span-12' : 'md:col-span-8'}>
            <label
              htmlFor="why-watch-textarea"
              className="block text-xs font-medium text-[#9A968E] mb-1.5"
            >
              {isGameMode
                ? 'Почему стоит сыграть (необязательно)'
                : isReadingMode
                  ? 'Почему стоит прочитать (необязательно)'
                  : 'Почему стоит посмотреть (необязательно)'}
            </label>
            <textarea
              id="why-watch-textarea"
              rows={1}
              maxLength={1000}
              value={whyWatch}
              onChange={(e) => setWhyWatch(e.target.value)}
              placeholder={
                isGameMode
                  ? 'Напишите пару слов о том, чем интересна эта игра — текст появится в развёрнутой карточке лота...'
                  : isReadingMode
                    ? 'Напишите пару слов о том, чем интересна эта манга или комикс — текст появится в карточке лота...'
                    : 'Напишите пару слов о том, чем интересен этот тайтл — текст появится в развёрнутой карточке лота...'
              }
              className="block w-full h-[42px] min-h-[42px] px-3.5 py-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm leading-5 text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          {(titleQuery || hasSelectedTitle || whyWatch) && (
            <button
              type="button"
              onClick={() => {
                handleClearSelection(false);
                setWhyWatch('');
                setCategory(isGameMode ? 'game' : isReadingMode ? 'manga' : 'movie');
              }}
              className="px-4 py-2.5 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              Сбросить
            </button>
          )}
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>
              {addToCatalogMutation.isPending
                ? 'Добавление...'
                : isGameMode
                  ? 'Добавить игру в лоты'
                  : isReadingMode
                    ? 'Добавить в лоты'
                    : 'Добавить лот'}
            </span>
          </button>
        </div>
      </form>

      {/* Requests list */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
            История добавлений
          </h2>
          <div className="inline-flex items-center p-1 rounded-lg bg-[#141419] border border-white/[0.08] overflow-x-auto">
            {(
              [
                ['all', 'Все'],
                ['pending', 'На рассмотрении'],
                ['approved', 'В лотах'],
                ['rejected', 'Отклонённые'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === key
                    ? 'bg-[#1D1D24] text-[#F5F3EE]'
                    : 'text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {requestsQuery.isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-24 rounded-xl bg-[#141419] animate-pulse border border-white/[0.06]"
              />
            ))}
          </div>
        ) : requestsQuery.isError ? (
          <div className="p-5 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 text-sm text-[#FCA5A5]">
            Не удалось загрузить историю добавлений.
          </div>
        ) : (requestsQuery.data ?? []).length === 0 ? (
          <div className="p-10 rounded-xl border border-white/[0.08] bg-[#141419] text-center">
            <p className="text-base font-medium text-[#F5F3EE]">Добавлений пока нет</p>
            <p className="mt-1 text-sm text-[#9A968E]">
              Добавьте первый фильм, сериал или игру через форму выше.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden">
            {(requestsQuery.data ?? []).map((req) => {
              const year = req.title.release_date ? req.title.release_date.slice(0, 4) : null;
              const reqIsGame = isGameEntry(null, req.title);
              const reqIsReading = isReadingEntry(null, req.title);
              const activeLot = activeLotByTitleId.get(req.title_id);
              const canEditLotWhyWatch = Boolean(
                activeLot &&
                  user &&
                  (user.role === 'admin' || user.id === activeLot.added_by_user_id)
              );
              const isEditingThisLot = Boolean(activeLot && editingLotId === activeLot.id);
              const statusTone =
                req.status === 'approved'
                  ? 'text-[#22C55E]'
                  : req.status === 'rejected'
                    ? 'text-[#EF4444]'
                    : 'text-[#D4A853]';

              return (
                <div
                  key={req.id}
                  className="p-4 sm:p-5 flex items-start gap-4 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="w-14 aspect-[2/3] rounded overflow-hidden shrink-0">
                    <PosterImage
                      src={req.title.poster_url}
                      alt={req.title.name}
                      compact
                      isGame={reqIsGame}
                      isReading={reqIsReading}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-[#F5F3EE] truncate">
                        {req.title.name}
                      </h3>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-xs font-semibold ${statusTone} whitespace-nowrap`}>
                          {REQUEST_STATUS_LABELS[req.status]}
                        </span>
                        <WatchRezkaButton titleName={req.title.name} title={req.title} compact />
                      </div>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9A968E]">
                      <span>{mediaTypeLabel(req.title.media_type)}</span>
                      {year && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{year}</span>
                        </>
                      )}
                      {req.title.tmdb_rating !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#D4A853]">
                            ★{req.title.tmdb_rating.toFixed(1)}
                          </span>
                        </>
                      )}
                      {reqIsGame && req.title.platforms && req.title.platforms.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">
                            {req.title.platforms.slice(0, 3).join(' · ')}
                          </span>
                        </>
                      )}
                      {reqIsReading && req.title.publisher && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{req.title.publisher}</span>
                        </>
                      )}
                    </div>
                    {isEditingThisLot && activeLot ? (
                      <div className="mt-2.5 p-3 rounded-xl bg-[#0B0B0E]/80 border border-[#D4A853]/35 space-y-2.5">
                        <label
                          htmlFor={`edit-why-${activeLot.id}`}
                          className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]"
                        >
                          {reqIsGame
                            ? 'Почему стоит сыграть'
                            : reqIsReading
                              ? 'Почему стоит прочитать'
                              : 'Почему стоит посмотреть'}
                        </label>
                        <textarea
                          id={`edit-why-${activeLot.id}`}
                          rows={3}
                          maxLength={1000}
                          value={editingWhyDraft}
                          onChange={(e) => setEditingWhyDraft(e.target.value)}
                          placeholder={
                            reqIsGame
                              ? 'Напишите пару слов о том, чем интересна эта игра...'
                              : reqIsReading
                                ? 'Напишите пару слов о том, чем интересна эта манга или комикс...'
                                : 'Напишите пару слов о том, чем интересен этот тайтл...'
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#141419] border border-white/12 text-xs sm:text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                            {editingWhyDraft.length}/1000
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={updateLotWhyWatchMutation.isPending}
                              onClick={() => {
                                setEditingLotId(null);
                                setEditingWhyDraft('');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] disabled:opacity-45 transition-colors cursor-pointer"
                            >
                              Отмена
                            </button>
                            <button
                              type="button"
                              disabled={updateLotWhyWatchMutation.isPending}
                              onClick={() =>
                                updateLotWhyWatchMutation.mutate({
                                  itemId: activeLot.id,
                                  why_watch: editingWhyDraft.trim() || null,
                                })
                              }
                              className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
                            >
                              {updateLotWhyWatchMutation.isPending ? 'Сохраняем...' : 'Сохранить'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {req.title.why_watch && (
                          <p className="mt-2 pl-2.5 border-l-2 border-[#D4A853]/50 text-xs text-[#D4D0C8] leading-relaxed whitespace-pre-line">
                            {req.title.why_watch}
                          </p>
                        )}
                        {!req.title.why_watch && req.title.overview && (
                          <p className="mt-2 text-xs text-[#9A968E] line-clamp-2 leading-relaxed">
                            {req.title.overview}
                          </p>
                        )}
                        {canEditLotWhyWatch && activeLot && (
                          <div className="mt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLotId(activeLot.id);
                                setEditingWhyDraft(req.title.why_watch ?? '');
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/12 bg-[#0B0B0E]/70 text-[11px] font-medium text-[#D4A853] hover:border-[#D4A853]/50 hover:bg-[#D4A853]/10 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3 h-3 shrink-0" />
                              <span>
                                {req.title.why_watch
                                  ? reqIsGame
                                    ? 'Изменить «Почему стоит сыграть»'
                                    : reqIsReading
                                      ? 'Изменить «Почему стоит прочитать»'
                                      : 'Изменить «Почему стоит посмотреть»'
                                  : reqIsGame
                                    ? 'Добавить «Почему стоит сыграть»'
                                    : reqIsReading
                                      ? 'Добавить «Почему стоит прочитать»'
                                      : 'Добавить «Почему стоит посмотреть»'}
                              </span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
