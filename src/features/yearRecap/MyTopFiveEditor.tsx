import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Crown,
  ImagePlus,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import type {
  YearRecapCategory,
  YearRecapClubTitleSearchResultDTO,
  YearRecapEntryDTO,
  YearRecapRank,
  YearRecapRewardGrantedDTO,
} from '../../types';
import {
  YEAR_RECAP_CATEGORY_LABELS,
  YEAR_RECAP_CATEGORY_ORDER,
  YEAR_RECAP_CATEGORY_SHORT_LABELS,
} from '../../types';
import { RecapPosterCard, getCategoryIcon, getRankLabel } from './RecapPosterCard';

interface Props {
  year: number;
  entries: YearRecapEntryDTO[];
  partialCategories: Record<YearRecapCategory, boolean>;
  onRewardGranted?: (reward: YearRecapRewardGrantedDTO) => void;
  onActiveCategoryChange?: (category: YearRecapCategory) => void;
  onSlotModalOpenChange?: (isOpen: boolean) => void;
  onPartialCheckedFear?: () => void;
  onTitleSelected?: (coords: { x: number; y: number }) => void;
  onNoteTyped?: (char: string) => void;
}

interface SlotModalState {
  category: YearRecapCategory;
  rank: YearRecapRank;
  existing: YearRecapEntryDTO | null;
}

const RANKS: YearRecapRank[] = [1, 2, 3, 4, 5];

function getExternalSearchPlaceholder(category: YearRecapCategory): string {
  switch (category) {
    case 'movie':
      return 'Поиск фильмов по базе клуба и TMDB...';
    case 'series':
      return 'Поиск сериалов по базе клуба и TMDB...';
    case 'cartoon':
      return 'Поиск мультфильмов/аниме по базе клуба и TMDB...';
    case 'game':
      return 'Поиск игр по базе клуба и IGDB...';
    case 'reading':
      return 'Поиск манги и комиксов (база клуба, MangaDex, Comic Vine)...';
  }
}

function getExternalSearchLoadingLabel(category: YearRecapCategory): string {
  switch (category) {
    case 'movie':
      return 'Ищем фильмы в базе клуба и TMDB...';
    case 'series':
      return 'Ищем сериалы в базе клуба и TMDB...';
    case 'cartoon':
      return 'Ищем мультфильмы и аниме в базе клуба и TMDB...';
    case 'game':
      return 'Ищем игры в базе клуба и IGDB...';
    case 'reading':
      return 'Ищем в базе клуба, MangaDex и Comic Vine...';
  }
}

function getSourceLabel(item: YearRecapClubTitleSearchResultDTO): string {
  switch (item.source) {
    case 'watched':
      return item.is_watched === false ? 'В вашем списке' : 'Из вашего просмотренного';
    case 'catalog':
      return 'Каталог клуба';
    case 'title':
      return 'База клуба';
    case 'tmdb':
      return item.tmdb_media_type === 'tv' ? 'TMDB (сериал) · нет в каталоге' : 'TMDB · нет в каталоге';
    case 'igdb':
      return 'IGDB · нет в каталоге';
    case 'mangadex':
      return 'MangaDex · нет в каталоге';
    case 'comicvine':
      return 'Comic Vine · нет в каталоге';
  }
}

function normalizeTitleKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function SlotEditorModal({
  year,
  slot,
  categoryEntries,
  onClose,
  onSaved,
  onRewardGranted,
  onTitleSelected,
  onNoteTyped,
}: {
  year: number;
  slot: SlotModalState;
  categoryEntries: YearRecapEntryDTO[];
  onClose: () => void;
  onSaved: () => void;
  onRewardGranted?: (reward: YearRecapRewardGrantedDTO) => void;
  onTitleSelected?: (coords: { x: number; y: number }) => void;
  onNoteTyped?: (char: string) => void;
}) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [searchText, setSearchText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const [clubTitleId, setClubTitleId] = useState<number | null>(
    slot.existing?.club_title_id ?? null
  );
  const [externalMeta, setExternalMeta] = useState<{
    tmdb_id: number | null;
    tmdb_media_type: 'movie' | 'tv' | null;
    igdb_id: number | null;
    mangadex_id: string | null;
    comicvine_id: number | null;
  }>({
    tmdb_id: null,
    tmdb_media_type: null,
    igdb_id: null,
    mangadex_id: null,
    comicvine_id: null,
  });
  const [titleName, setTitleName] = useState(slot.existing?.title_name ?? '');
  const [releaseYearText, setReleaseYearText] = useState(
    slot.existing?.release_year ? String(slot.existing.release_year) : ''
  );
  const [coverUrl, setCoverUrl] = useState(slot.existing?.cover_url ?? '');
  const [note, setNote] = useState(slot.existing?.note ?? '');
  const [isAlreadyWatched, setIsAlreadyWatched] = useState<boolean>(
    Boolean(slot.existing?.is_watched)
  );
  const [addToWatched, setAddToWatched] = useState(false);
  const [watchedRatingText, setWatchedRatingText] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchText.trim());
    }, 320);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const searchQuery = useQuery({
    queryKey: ['year-recap-club-search', slot.category, debouncedQuery],
    queryFn: () => api.searchYearRecapClubTitles(slot.category, debouncedQuery),
    staleTime: 25_000,
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const trimmedTitle = titleName.trim();
      const parsedYear = releaseYearText.trim() ? Number(releaseYearText.trim()) : null;
      const shouldAddToWatched = !isAlreadyWatched && addToWatched;
      const parsedWatchedRating =
        shouldAddToWatched && watchedRatingText.trim() ? Number(watchedRatingText.trim()) : null;
      return api.upsertYearRecapEntry({
        year,
        category: slot.category,
        rank: slot.rank,
        club_title_id: clubTitleId,
        tmdb_id: externalMeta.tmdb_id,
        tmdb_media_type: externalMeta.tmdb_media_type,
        igdb_id: externalMeta.igdb_id,
        mangadex_id: externalMeta.mangadex_id,
        comicvine_id: externalMeta.comicvine_id,
        title_name: trimmedTitle,
        release_year: parsedYear,
        cover_url: coverUrl.trim() || null,
        note: note.trim() || null,
        add_to_watched: shouldAddToWatched,
        watched_rating: parsedWatchedRating,
      });
    },
    onSuccess: (result) => {
      if (result.added_to_watched) {
        void queryClient.invalidateQueries({ queryKey: ['watched'] });
        notify(
          `Место № ${slot.rank} в «${YEAR_RECAP_CATEGORY_SHORT_LABELS[slot.category]}» сохранено и добавлено в просмотрено.`,
          'success'
        );
      } else if (result.already_in_watched) {
        notify(
          `Место № ${slot.rank} сохранено (тайтл уже был в вашем списке просмотренного).`,
          'success'
        );
      } else {
        notify(
          `Место № ${slot.rank} в «${YEAR_RECAP_CATEGORY_SHORT_LABELS[slot.category]}» сохранено.`,
          'success'
        );
      }
      if (result.reward_granted && onRewardGranted) {
        onRewardGranted(result.reward_granted);
      }
      onSaved();
      onClose();
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось сохранить тайтл.';
      setFormError(msg);
    },
  });

  const findDuplicateRank = (candidate: {
    club_title_id?: number | null;
    title_name: string;
  }): YearRecapRank | null => {
    const norm = normalizeTitleKey(candidate.title_name);
    for (const existing of categoryEntries) {
      if (existing.rank === slot.rank) continue;
      if (
        candidate.club_title_id !== undefined &&
        candidate.club_title_id !== null &&
        existing.club_title_id !== null &&
        existing.club_title_id === candidate.club_title_id
      ) {
        return existing.rank;
      }
      if (norm && normalizeTitleKey(existing.title_name) === norm) {
        return existing.rank;
      }
    }
    return null;
  };

  const handleSelectSearchResult = (
    item: YearRecapClubTitleSearchResultDTO,
    buttonEl?: HTMLElement | null
  ) => {
    const dupRank = findDuplicateRank(item);
    if (dupRank !== null) {
      setFormError(`Этот тайтл уже добавлен на ${dupRank} место в этой категории.`);
      return;
    }
    setFormError(null);
    setClubTitleId(item.club_title_id);
    setExternalMeta({
      tmdb_id: item.club_title_id === null ? (item.tmdb_id ?? null) : null,
      tmdb_media_type: item.club_title_id === null ? (item.tmdb_media_type ?? null) : null,
      igdb_id: item.club_title_id === null ? (item.igdb_id ?? null) : null,
      mangadex_id: item.club_title_id === null ? (item.mangadex_id ?? null) : null,
      comicvine_id: item.club_title_id === null ? (item.comicvine_id ?? null) : null,
    });
    setTitleName(item.title_name);
    setReleaseYearText(item.release_year ? String(item.release_year) : '');
    setCoverUrl(item.cover_url ?? '');
    const watched = Boolean(item.is_watched);
    setIsAlreadyWatched(watched);
    if (watched) {
      setAddToWatched(false);
      setWatchedRatingText('');
    }
    if (buttonEl && onTitleSelected) {
      const rect = buttonEl.getBoundingClientRect();
      onTitleSelected({
        x: rect.left + rect.width * 0.54,
        y: rect.top + rect.height * 0.55,
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFormError(null);
    setUploadingCover(true);
    try {
      const uploaded = await api.uploadYearRecapCoverImage(file);
      setCoverUrl(uploaded.url);
      notify('Обложка загружена и оптимизирована.', 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось загрузить обложку.';
      setFormError(msg);
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!titleName.trim()) {
      setFormError('Найдите и выберите тайтл из базы клуба или внешних баз данных.');
      return;
    }
    const dupRank = findDuplicateRank({ club_title_id: clubTitleId, title_name: titleName });
    if (dupRank !== null) {
      setFormError(`Этот тайтл уже добавлен на ${dupRank} место в этой категории.`);
      return;
    }
    if (releaseYearText.trim()) {
      const num = Number(releaseYearText.trim());
      if (!Number.isInteger(num) || num < 1880 || num > 2100) {
        setFormError('Год выхода должен быть числом от 1880 до 2100.');
        return;
      }
    }
    saveMutation.mutate();
  };

  const parsedPreviewYear =
    releaseYearText.trim() && Number.isInteger(Number(releaseYearText.trim()))
      ? Number(releaseYearText.trim())
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recap-slot-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-recap-snezhok-modal="1"
        className="relative w-full max-w-2xl rounded-2xl border border-[#D4A853]/30 bg-[#141419] shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-[#181820]">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#D4A853] font-mono">
              {YEAR_RECAP_CATEGORY_LABELS[slot.category]} · {getRankLabel(slot.rank)}
            </p>
            <h3 id="recap-slot-modal-title" className="font-display text-xl text-[#F5F3EE] mt-0.5">
              {slot.existing ? 'Редактировать позицию' : 'Выбрать тайтл для подарка'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="p-2 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode switch */}
        <div className="px-5 pt-4 flex gap-2 border-b border-white/10 pb-3">
          <button
            type="button"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm bg-[#D4A853] text-[#0B0B0E] font-semibold cursor-default"
          >
            <Search className="w-4 h-4" />
            <span>Поиск по базам данных</span>
          </button>
          <button
            type="button"
            className="hidden items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border border-white/10 text-[#9A968E]"
          >
            <Pencil className="w-4 h-4" />
            <span>Свой тайтл</span>
          </button>
        </div>

        {/* Scrollable body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-5 flex-1">
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#9A968E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={getExternalSearchPlaceholder(slot.category)}
                className="w-full rounded-xl border border-white/12 bg-[#0E0E12] pl-10 pr-4 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#9A968E]/70 focus:outline-none focus:border-[#D4A853]/65"
              />
            </div>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-[#0E0E12] divide-y divide-white/[0.06]">
              {searchQuery.isLoading || searchQuery.isFetching ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#9A968E]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#D4A853]" />
                  <span>
                    {debouncedQuery.length >= 2
                      ? getExternalSearchLoadingLabel(slot.category)
                      : 'Загружаем базу клуба...'}
                  </span>
                </div>
              ) : searchQuery.isError ? (
                <div className="px-4 py-6 text-center space-y-2.5">
                  <p className="text-sm text-[#FCA5A5]">
                    {searchQuery.error instanceof ApiError
                      ? searchQuery.error.detail
                      : 'Не удалось выполнить поиск. Попробуйте ещё раз.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => searchQuery.refetch()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 hover:bg-[#D4A853]/20 text-xs font-medium text-[#F5D27B] transition-colors cursor-pointer"
                  >
                    Повторить поиск
                  </button>
                </div>
              ) : (searchQuery.data?.length ?? 0) === 0 ? (
                <div className="px-4 py-6 text-center space-y-1.5">
                  <p className="text-sm text-[#9A968E]">
                    Ничего не найдено по запросу «{debouncedQuery || searchText.trim()}».
                  </p>
                  <p className="text-xs text-[#9A968E]/75">
                    Попробуйте ввести название на русском или оригинальное название (минимум 2 символа).
                  </p>
                </div>
              ) : (
                searchQuery.data!.map((item, idx) => {
                  const dupRank = findDuplicateRank(item);
                  const isDuplicate = dupRank !== null;
                  const selected =
                    !isDuplicate &&
                    ((item.club_title_id !== null && item.club_title_id === clubTitleId) ||
                      (item.tmdb_id != null && item.tmdb_id === externalMeta.tmdb_id) ||
                      (item.igdb_id != null && item.igdb_id === externalMeta.igdb_id) ||
                      (item.mangadex_id != null && item.mangadex_id === externalMeta.mangadex_id) ||
                      (item.comicvine_id != null && item.comicvine_id === externalMeta.comicvine_id));
                  const isExternal =
                    item.source === 'tmdb' ||
                    item.source === 'igdb' ||
                    item.source === 'mangadex' ||
                    item.source === 'comicvine';
                  return (
                    <button
                      key={`${item.source}-${item.club_title_id ?? item.tmdb_id ?? item.igdb_id ?? item.mangadex_id ?? item.comicvine_id ?? idx}`}
                      type="button"
                      disabled={isDuplicate}
                      onClick={(e) => handleSelectSearchResult(item, e.currentTarget)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                        isDuplicate
                          ? 'opacity-50 cursor-not-allowed'
                          : selected
                            ? 'bg-[#D4A853]/14 cursor-pointer'
                            : 'hover:bg-white/[0.04] cursor-pointer'
                      }`}
                    >
                      <div className="w-9 shrink-0">
                        <RecapPosterCard
                          title={item.title_name}
                          category={slot.category}
                          coverUrl={item.cover_url}
                          releaseYear={item.release_year}
                          compact
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#F5F3EE] truncate">
                          {item.title_name}
                        </p>
                        <p className="text-xs text-[#9A968E] truncate">
                          <span className={isExternal ? 'text-[#D4A853]/90' : undefined}>
                            {getSourceLabel(item)}
                          </span>
                          {item.release_year ? ` · ${item.release_year}` : ''}
                          {item.user_rating ? ` · Ваша оценка ${item.user_rating}/10` : ''}
                        </p>
                      </div>
                      {isDuplicate ? (
                        <span className="text-[11px] font-mono text-[#D4A853] shrink-0 whitespace-nowrap">
                          Уже на {dupRank} месте
                        </span>
                      ) : (
                        selected && <Check className="w-4 h-4 text-[#D4A853] shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Selected / Manual fields + Live Poster Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-4 pt-1">
            <div className="w-28 sm:w-full mx-auto sm:mx-0">
              <RecapPosterCard
                title={titleName.trim() || 'Ваш тайтл'}
                category={slot.category}
                coverUrl={coverUrl.trim() || null}
                releaseYear={parsedPreviewYear}
                compact
              />
            </div>

            <div className="space-y-3.5 min-w-0">
              <div className="hidden">
                <label className="block text-xs uppercase tracking-wider text-[#9A968E] mb-1.5">
                  Название тайтла *
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={titleName}
                  onChange={(e) => setTitleName(e.target.value)}
                  placeholder="Выберите тайтл в поиске выше..."
                  className="w-full rounded-xl border border-white/12 bg-[#0E0E12] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#9A968E]/60 focus:outline-none focus:border-[#D4A853]/65"
                />
              </div>

              <div className="hidden grid-cols-1 sm:grid-cols-[140px_1fr] gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#9A968E] mb-1.5">
                    Год выхода
                  </label>
                  <input
                    type="number"
                    min={1880}
                    max={2100}
                    value={releaseYearText}
                    onChange={(e) => setReleaseYearText(e.target.value)}
                    placeholder="Любой год"
                    className="w-full rounded-xl border border-white/12 bg-[#0E0E12] px-3 py-2 text-sm text-[#F5F3EE] font-mono placeholder:text-[#9A968E]/60 focus:outline-none focus:border-[#D4A853]/65"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#9A968E] mb-1.5">
                    Обложка (файл или ссылка)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/14 bg-[#1D1D24] hover:border-[#D4A853]/55 text-xs font-medium text-[#F5F3EE] transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {uploadingCover ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4A853]" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5 text-[#D4A853]" />
                      )}
                      <span>Загрузить</span>
                    </button>
                    <div className="relative flex-1 min-w-0">
                      <Link2 className="w-3.5 h-3.5 text-[#9A968E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={coverUrl}
                        onChange={(e) => setCoverUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full rounded-xl border border-white/12 bg-[#0E0E12] pl-8 pr-7 py-2 text-xs text-[#F5F3EE] placeholder:text-[#9A968E]/60 focus:outline-none focus:border-[#D4A853]/65"
                      />
                      {coverUrl && (
                        <button
                          type="button"
                          onClick={() => setCoverUrl('')}
                          title="Убрать обложку"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs uppercase tracking-wider text-[#9A968E]">
                    Короткая заметка участника
                  </label>
                  <span className="font-mono text-[11px] text-[#9A968E] tabular-nums">
                    {note.length} / 280
                  </span>
                </div>
                <textarea
                  data-recap-snezhok-note="1"
                  rows={3}
                  maxLength={280}
                  value={note}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    const typedChar =
                      nextVal.length > note.length
                        ? nextVal.charAt(Math.max(0, (e.target.selectionStart ?? nextVal.length) - 1))
                        : '✦';
                    setNote(nextVal);
                    onNoteTyped?.(typedChar);
                  }}
                  placeholder="Почему этот тайтл запомнился в этом году? Друзья увидят вашу заметку при распаковке подарка."
                  className="w-full rounded-xl border border-white/12 bg-[#0E0E12] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#9A968E]/60 focus:outline-none focus:border-[#D4A853]/65 resize-none"
                />
              </div>

              {!isAlreadyWatched && (
                <div className="rounded-xl border border-white/10 bg-[#0E0E12]/80 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2.5 text-sm text-[#F5F3EE] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={addToWatched}
                      onChange={(e) => setAddToWatched(e.target.checked)}
                      className="w-4 h-4 rounded border-white/25 bg-[#1D1D24] accent-[#D4A853] cursor-pointer"
                    />
                    <span>Добавить в просмотрено</span>
                  </label>

                  {addToWatched && (
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-[#9A968E]">Оценка:</span>
                      <select
                        aria-label="Оценка для просмотренного"
                        value={watchedRatingText}
                        onChange={(e) => setWatchedRatingText(e.target.value)}
                        className="rounded-lg border border-white/12 bg-[#141419] px-2.5 py-1.5 text-xs font-mono text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/65 cursor-pointer"
                      >
                        <option value="">Без оценки</option>
                        {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((val) => (
                          <option key={val} value={String(val)}>
                            {val} / 10
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {formError && (
            <div className="rounded-xl border border-[#EF4444]/40 bg-[#261215] px-4 py-2.5 text-sm text-[#FCA5A5]">
              {formError}
            </div>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-white/12 text-sm text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending || uploadingCover}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-55"
            >
              {saveMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Сохранить в Топ-5</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function MyTopFiveEditor({
  year,
  entries,
  partialCategories,
  onRewardGranted,
  onActiveCategoryChange,
  onSlotModalOpenChange,
  onPartialCheckedFear,
  onTitleSelected,
  onNoteTyped,
}: Props) {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const [activeCategory, setActiveCategory] = useState<YearRecapCategory>('movie');
  const [modalSlot, setModalSlot] = useState<SlotModalState | null>(null);

  useEffect(() => {
    onActiveCategoryChange?.(activeCategory);
  }, [activeCategory, onActiveCategoryChange]);

  useEffect(() => {
    onSlotModalOpenChange?.(Boolean(modalSlot));
    return () => {
      onSlotModalOpenChange?.(false);
    };
  }, [modalSlot, onSlotModalOpenChange]);

  const countByCategory = useMemo(() => {
    const counts: Record<YearRecapCategory, number> = {
      movie: 0,
      series: 0,
      cartoon: 0,
      game: 0,
      reading: 0,
    };
    for (const item of entries) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [entries]);

  const completedCategoriesCount = useMemo(() => {
    let completed = 0;
    for (const cat of YEAR_RECAP_CATEGORY_ORDER) {
      const cnt = countByCategory[cat] ?? 0;
      if (cnt >= 5 || (partialCategories[cat] && cnt >= 1)) {
        completed += 1;
      }
    }
    return completed;
  }, [countByCategory, partialCategories]);

  const categoryEntriesByRank = useMemo(() => {
    const map = new Map<YearRecapRank, YearRecapEntryDTO>();
    for (const item of entries) {
      if (item.category === activeCategory) {
        map.set(item.rank, item);
      }
    }
    return map;
  }, [entries, activeCategory]);

  const refreshRecap = () => {
    void queryClient.invalidateQueries({ queryKey: ['year-recap'] });
  };

  const deleteMutation = useMutation({
    mutationFn: (rank: YearRecapRank) =>
      api.deleteYearRecapEntry({ year, category: activeCategory, rank }),
    onSuccess: (res) => {
      if (res.partial_reset) {
        notify('Позиция удалена, галочка неполного списка снята.', 'info');
      } else {
        notify('Позиция удалена из вашего Топ-5.', 'info');
      }
      refreshRecap();
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить позицию.', 'error');
    },
  });

  const swapMutation = useMutation({
    mutationFn: ({ fromRank, toRank }: { fromRank: YearRecapRank; toRank: YearRecapRank }) =>
      api.swapYearRecapRanks({
        year,
        category: activeCategory,
        from_rank: fromRank,
        to_rank: toRank,
      }),
    onSuccess: () => {
      refreshRecap();
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось поменять местами.', 'error');
    },
  });

  const partialMutation = useMutation({
    mutationFn: (allowPartial: boolean) =>
      api.setYearRecapCategoryPartial({
        year,
        category: activeCategory,
        allow_partial: allowPartial,
      }),
    onSuccess: (res) => {
      if (res.allow_partial) {
        notify(
          `Категория «${YEAR_RECAP_CATEGORY_SHORT_LABELS[res.category]}» засчитана как заполненная. Незаполненные места заблокированы.`,
          'success'
        );
      } else {
        notify(
          `Незаполненные места в «${YEAR_RECAP_CATEGORY_SHORT_LABELS[res.category]}» снова открыты.`,
          'info'
        );
      }
      if (res.reward_granted && onRewardGranted) {
        onRewardGranted(res.reward_granted);
      }
      refreshRecap();
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось обновить статус категории.', 'error');
    },
  });

  const totalFilled = entries.length;
  const activeCount = countByCategory[activeCategory] ?? 0;
  const isActivePartial = Boolean(partialCategories[activeCategory]);
  const isActiveCompleted = activeCount >= 5 || (isActivePartial && activeCount >= 1);
  const progressPct = Math.round(
    (completedCategoriesCount / YEAR_RECAP_CATEGORY_ORDER.length) * 100
  );

  return (
    <div className="space-y-6">
      {/* Progress bar */}
      <div className="rounded-2xl border border-white/10 bg-[#141419]/92 p-4 sm:p-5">
        <div className="space-y-2 max-w-xl">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs uppercase tracking-[0.18em] text-[#D4A853]">
              Ваш прогресс за {year} год
            </span>
            <span className="font-mono text-sm font-semibold text-[#F5F3EE] tabular-nums">
              {completedCategoriesCount} / {YEAR_RECAP_CATEGORY_ORDER.length} кат.
              <span className="text-xs text-[#9A968E] font-normal ml-2">
                ({totalFilled} тайтл.)
              </span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#1D6B4F] via-[#D4A853] to-[#F5D27B] transition-[width] duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="text-xs text-[#9A968E]">
            Отмечайте любые тайтлы, к которым прикоснулись в {year} году — год их выхода не важен.
          </p>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {YEAR_RECAP_CATEGORY_ORDER.map((cat) => {
          const active = activeCategory === cat;
          const count = countByCategory[cat];
          const partial = Boolean(partialCategories[cat]);
          const completed = count >= 5 || (partial && count >= 1);
          return (
            <button
              key={cat}
              type="button"
              data-recap-snezhok-cat={cat}
              data-recap-snezhok-active={active ? '1' : '0'}
              onClick={() => setActiveCategory(cat)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                  : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
              }`}
            >
              {getCategoryIcon(cat, 'w-4 h-4')}
              <span>{YEAR_RECAP_CATEGORY_SHORT_LABELS[cat]}</span>
              <span
                className={`inline-flex items-center gap-1 font-mono text-xs tabular-nums ${
                  active
                    ? 'text-[#0B0B0E]/80'
                    : completed
                      ? 'text-[#86EFAC]'
                      : 'text-[#9A968E]/75'
                }`}
              >
                {completed && <Check className="w-3.5 h-3.5" />}
                {partial && count < 5 ? `${count}` : `${count}/5`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Slot Editor */}
      <div className="space-y-4">
          {/* "У меня дед мусульманин" partial-completion toggle bar */}
          <div
            className={`rounded-2xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
              isActivePartial
                ? 'border-[#86EFAC]/35 bg-[#12221B]/80'
                : 'border-white/10 bg-[#141419]/85'
            }`}
          >
            <label
              className={`inline-flex items-start sm:items-center gap-3 select-none ${
                (activeCount === 0 && !isActivePartial) || activeCount >= 5 || partialMutation.isPending
                  ? 'opacity-65 cursor-not-allowed'
                  : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                checked={isActivePartial}
                disabled={
                  partialMutation.isPending ||
                  activeCount >= 5 ||
                  (activeCount === 0 && !isActivePartial)
                }
                onChange={(e) => {
                  const checked = e.target.checked;
                  if (checked) {
                    onPartialCheckedFear?.();
                  }
                  partialMutation.mutate(checked);
                }}
                className="mt-0.5 sm:mt-0 w-4 h-4 rounded border-white/25 bg-[#1D1D24] accent-[#D4A853] cursor-pointer disabled:cursor-not-allowed shrink-0"
              />
              <div className="space-y-0.5">
                <span className="text-sm font-semibold text-[#F5F3EE] block">
                  У меня дед мусульманин
                </span>
                <span className="text-xs text-[#9A968E] block leading-relaxed">
                  {activeCount >= 5
                    ? 'Все 5 мест в этой категории уже заполнены.'
                    : isActivePartial
                      ? 'Незаполненные места заблокированы, категория засчитана как полностью заполненная. Снимите галочку, чтобы добавить ещё тайтлы.'
                      : activeCount === 0
                        ? 'Добавьте хотя бы 1 тайтл — тогда можно поставить галочку, заблокировать пустые места и засчитать категорию заполненной.'
                        : 'Не набирается 5 тайтлов? Поставьте галочку — незаполненные места заблокируются, а категория засчитается как полностью заполненная.'}
                </span>
              </div>
            </label>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {partialMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#D4A853]" />
              ) : isActiveCompleted ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#86EFAC]/35 bg-[#86EFAC]/10 text-[#86EFAC] text-xs font-medium whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Категория готова</span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="space-y-3">
            {RANKS.map((rank) => {
              const entry = categoryEntriesByRank.get(rank) ?? null;
              const isFirst = rank === 1;
              const isLockedEmpty = !entry && isActivePartial;
              const prevRankHasEntry =
                rank > 1 && categoryEntriesByRank.has((rank - 1) as YearRecapRank);
              const nextRankHasEntry =
                rank < 5 && categoryEntriesByRank.has((rank + 1) as YearRecapRank);
              const disableMoveUp =
                rank === 1 || swapMutation.isPending || (isActivePartial && !prevRankHasEntry);
              const disableMoveDown =
                rank === 5 || swapMutation.isPending || (isActivePartial && !nextRankHasEntry);

              return (
                <div
                  key={`${activeCategory}-${rank}`}
                  className={`rounded-2xl border transition-colors ${
                    isLockedEmpty
                      ? 'border-white/[0.06] bg-[#101015]/65 opacity-65'
                      : isFirst
                        ? 'border-[#D4A853]/45 bg-gradient-to-r from-[#1E1713]/95 via-[#141419]/95 to-[#141419]/95'
                        : 'border-white/10 bg-[#141419]/90'
                  }`}
                >
                  {entry ? (
                    <div className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center">
                      {/* Rank number & poster */}
                      <div className="flex items-center gap-3.5 shrink-0">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center font-display font-bold text-lg shrink-0 ${
                            isFirst
                              ? 'border-[#D4A853]/60 bg-[#D4A853]/18 text-[#F5D27B]'
                              : 'border-white/12 bg-[#1D1D24] text-[#F5F3EE]'
                          }`}
                        >
                          {isFirst ? <Crown className="w-5 h-5" /> : rank}
                        </div>
                        <div className="w-14 sm:w-16 shrink-0">
                          <RecapPosterCard
                            title={entry.title_name}
                            category={entry.category}
                            coverUrl={entry.cover_url}
                            releaseYear={entry.release_year}
                            compact
                          />
                        </div>
                      </div>

                      {/* Title & note */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-[#D4A853]">
                          <span className="font-mono">{getRankLabel(rank)}</span>
                          {entry.release_year && (
                            <>
                              <span className="text-white/25">·</span>
                              <span className="font-mono text-[#9A968E] tabular-nums">
                                {entry.release_year}
                              </span>
                            </>
                          )}
                        </div>
                        <h4 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] leading-snug">
                          {entry.title_name}
                        </h4>
                        {entry.note ? (
                          <p className="text-sm text-[#D6D2C9] italic line-clamp-2">
                            «{entry.note}»
                          </p>
                        ) : (
                          <p className="text-xs text-[#9A968E]">
                            Можно добавить короткую заметку о впечатлениях
                          </p>
                        )}
                      </div>

                      {/* Controls */}
                      <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                        <button
                          type="button"
                          disabled={disableMoveUp}
                          onClick={() =>
                            swapMutation.mutate({
                              fromRank: rank,
                              toRank: (rank - 1) as YearRecapRank,
                            })
                          }
                          title="Поднять выше"
                          className="p-2 rounded-lg border border-white/10 bg-[#1D1D24] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={disableMoveDown}
                          onClick={() =>
                            swapMutation.mutate({
                              fromRank: rank,
                              toRank: (rank + 1) as YearRecapRank,
                            })
                          }
                          title="Опустить ниже"
                          className="p-2 rounded-lg border border-white/10 bg-[#1D1D24] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setModalSlot({
                              category: activeCategory,
                              rank,
                              existing: entry,
                            })
                          }
                          title="Редактировать"
                          className="p-2 rounded-lg border border-white/10 bg-[#1D1D24] text-[#D4A853] hover:border-[#D4A853]/50 cursor-pointer transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(rank)}
                          title="Очистить слот"
                          className="p-2 rounded-lg border border-white/10 bg-[#1D1D24] text-[#9A968E] hover:text-[#FCA5A5] hover:border-[#EF4444]/40 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : isLockedEmpty ? (
                    <div className="w-full p-4 sm:p-5 flex items-center gap-4 text-left select-none">
                      <div className="w-10 h-10 rounded-xl border border-white/10 bg-white/[0.03] flex items-center justify-center text-[#9A968E] shrink-0">
                        <Lock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-base text-[#9A968E]">
                          Место № {rank} заблокировано
                        </p>
                        <p className="text-xs text-[#7E7A72] mt-0.5">
                          Активна галочка «У меня дед мусульманин» — снимите её, чтобы открыть слот
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] text-xs font-medium text-[#9A968E] shrink-0">
                        <Lock className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Закрыто</span>
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setModalSlot({
                          category: activeCategory,
                          rank,
                          existing: null,
                        })
                      }
                      className="group w-full p-4 sm:p-5 flex items-center gap-4 text-left hover:bg-white/[0.025] rounded-2xl transition-colors cursor-pointer"
                    >
                      <div
                        className={`w-10 h-10 rounded-xl border border-dashed flex items-center justify-center font-display font-semibold text-lg shrink-0 transition-colors ${
                          isFirst
                            ? 'border-[#D4A853]/55 text-[#D4A853] group-hover:bg-[#D4A853]/12'
                            : 'border-white/20 text-[#9A968E] group-hover:border-[#D4A853]/45 group-hover:text-[#F5F3EE]'
                        }`}
                      >
                        {rank}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-base sm:text-lg text-[#E5E1D8] group-hover:text-[#F5F3EE]">
                          {isFirst
                            ? `Добавить главный тайтл в «${YEAR_RECAP_CATEGORY_SHORT_LABELS[activeCategory]}»`
                            : `Добавить тайтл на ${rank} место`}
                        </p>
                        <p className="text-xs text-[#9A968E] mt-0.5">
                          Выберите из базы клуба или добавьте вручную с обложкой и заметкой
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#1D1D24] group-hover:border-[#D4A853]/50 text-xs font-medium text-[#D4A853] shrink-0">
                        <Plus className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Выбрать</span>
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

      {modalSlot && (
        <SlotEditorModal
          year={year}
          slot={modalSlot}
          categoryEntries={entries.filter((item) => item.category === modalSlot.category)}
          onClose={() => setModalSlot(null)}
          onSaved={refreshRecap}
          onRewardGranted={onRewardGranted}
          onTitleSelected={onTitleSelected}
          onNoteTyped={onNoteTyped}
        />
      )}
    </div>
  );
}
