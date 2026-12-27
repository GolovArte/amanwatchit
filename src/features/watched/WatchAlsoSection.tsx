import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Clock,
  ExternalLink,
  Eye,
  Heart,
  Link2,
  Loader2,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  Radio,
  Search,
  Sparkles,
  Trash2,
  Tv,
  User,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useAuth } from '../../hooks/useAuth';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../../hooks/useModalBackNavigation';
import {
  WATCH_RECOMMENDATION_KIND_LABELS,
  type WatchRecommendationDTO,
  type WatchRecommendationKind,
  type YouTubePreviewDTO,
} from '../../types';

const SAFE_YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const KIND_OPTIONS: Array<{
  value: WatchRecommendationKind;
  label: string;
  shortLabel: string;
  icon: typeof Youtube;
}> = [
  { value: 'youtube', label: 'YouTube видео', shortLabel: 'YouTube', icon: Youtube },
];

function getSafeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getHostnameLabel(raw: string): string {
  try {
    const parsed = new URL(raw);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return 'Ссылка';
  }
}

function isLikelyYouTubeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /(?:youtube\.com|youtu\.be)/i.test(trimmed);
}

function formatDuration(seconds: number | null | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatViewCountRu(views: number | null | undefined): string | null {
  if (views === null || views === undefined || !Number.isFinite(views) || views < 0) return null;
  if (views >= 1_000_000) {
    const mln = views / 1_000_000;
    return `${mln >= 10 ? Math.round(mln) : mln.toFixed(1).replace('.', ',')} млн просм.`;
  }
  if (views >= 1_000) {
    const k = views / 1_000;
    return `${k >= 10 ? Math.round(k) : k.toFixed(1).replace('.', ',')} тыс. просм.`;
  }
  return `${views.toLocaleString('ru-RU')} просм.`;
}

function formatDateRuShort(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return iso.slice(0, 10);
  const months = [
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
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = months[monthIdx];
  if (!month) return iso.slice(0, 10);
  return `${day} ${month} ${match[1]}`;
}

function getKindBadgeStyle(kind: WatchRecommendationKind): string {
  switch (kind) {
    case 'youtube':
      return 'bg-[#EF4444]/85 text-white border-[#EF4444]/40';
    case 'stream':
      return 'bg-[#9333EA]/85 text-white border-[#A855F7]/40';
    case 'blogger':
      return 'bg-[#D4A853]/90 text-[#0B0B0E] border-[#E5BC6B]/50';
    default:
      return 'bg-[#1D1D24]/90 text-[#F5F3EE] border-white/15';
  }
}

interface WatchAlsoSectionProps {
  items: WatchRecommendationDTO[];
  isLoading: boolean;
  showAddForm: boolean;
  onShowAddFormChange: (open: boolean) => void;
}

export function WatchAlsoSection({
  items,
  isLoading,
  showAddForm,
  onShowAddFormChange,
}: WatchAlsoSectionProps) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [kindFilter, setKindFilter] = useState<'all' | WatchRecommendationKind>('all');
  const [userFilter, setUserFilter] = useState<'all' | number>('all');
  const [searchText, setSearchText] = useState('');

  // Form state (create / edit)
  const [editingItem, setEditingItem] = useState<WatchRecommendationDTO | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [kindInput, setKindInput] = useState<WatchRecommendationKind>('youtube');
  const [titleInput, setTitleInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [commentInput, setCommentInput] = useState('');
  const [channelNameInput, setChannelNameInput] = useState('');
  const [channelUrlInput, setChannelUrlInput] = useState('');
  const [thumbnailUrlInput, setThumbnailUrlInput] = useState('');
  const [youtubeVideoIdInput, setYoutubeVideoIdInput] = useState<string | null>(null);
  const [durationSecondsInput, setDurationSecondsInput] = useState<number | null>(null);
  const [viewCountInput, setViewCountInput] = useState<number | null>(null);
  const [publishedAtInput, setPublishedAtInput] = useState<string | null>(null);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<YouTubePreviewDTO | null>(null);
  const lastFetchedUrlRef = useRef<string>('');
  const previewReqSeqRef = useRef<number>(0);
  const formRef = useRef<HTMLFormElement | null>(null);

  // Detail / Embedded YouTube player modal
  const [selectedItem, setSelectedItem] = useState<WatchRecommendationDTO | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Set<number>>(() => new Set());

  const closeDetailModal = useCallback(() => setSelectedItem(null), []);
  useBodyScrollLock(Boolean(selectedItem));
  useModalBackNavigation(Boolean(selectedItem), closeDetailModal);
  const detailBackdropProps = useBackdropClose(closeDetailModal);

  useEffect(() => {
    if (!selectedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem]);

  const resetForm = useCallback(() => {
    setEditingItem(null);
    setUrlInput('');
    setKindInput('youtube');
    setTitleInput('');
    setDescriptionInput('');
    setCommentInput('');
    setChannelNameInput('');
    setChannelUrlInput('');
    setThumbnailUrlInput('');
    setYoutubeVideoIdInput(null);
    setDurationSecondsInput(null);
    setViewCountInput(null);
    setPublishedAtInput(null);
    setPreviewMeta(null);
    setPreviewError(null);
    setPreviewLoading(false);
    lastFetchedUrlRef.current = '';
  }, []);

  // Reset editing state when parent closes the form
  useEffect(() => {
    if (!showAddForm) {
      resetForm();
    }
  }, [showAddForm, resetForm]);

  const fetchPreviewForUrl = useCallback(async (rawUrl: string, force = false) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      setPreviewError(null);
      setPreviewMeta(null);
      return;
    }
    if (!force && trimmed === lastFetchedUrlRef.current) return;

    const reqId = ++previewReqSeqRef.current;
    setPreviewLoading(true);
    setPreviewError(null);

    try {
      const data = await api.previewWatchRecommendationUrl(trimmed);
      if (reqId !== previewReqSeqRef.current) return;

      lastFetchedUrlRef.current = trimmed;
      setPreviewMeta(data);
      setKindInput(data.suggested_kind);
      if (data.title) setTitleInput(data.title);
      if (data.description) setDescriptionInput(data.description);
      if (data.channel_name) setChannelNameInput(data.channel_name);
      if (data.channel_url) setChannelUrlInput(data.channel_url);
      if (data.thumbnail_url) setThumbnailUrlInput(data.thumbnail_url);
      setYoutubeVideoIdInput(data.youtube_video_id);
      setDurationSecondsInput(data.duration_seconds);
      setViewCountInput(data.view_count);
      setPublishedAtInput(data.published_at);
    } catch (err) {
      if (reqId !== previewReqSeqRef.current) return;
      setPreviewError(
        err instanceof ApiError
          ? err.detail
          : 'Не удалось получить данные по ссылке. Заполните название вручную.'
      );
    } finally {
      if (reqId === previewReqSeqRef.current) {
        setPreviewLoading(false);
      }
    }
  }, []);

  // Auto-fetch YouTube metadata shortly after user pastes/types a YouTube link
  useEffect(() => {
    if (!showAddForm || editingItem) return;
    const trimmed = urlInput.trim();
    if (!trimmed || !isLikelyYouTubeUrl(trimmed)) return;
    if (trimmed === lastFetchedUrlRef.current) return;

    const timer = window.setTimeout(() => {
      void fetchPreviewForUrl(trimmed);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [urlInput, showAddForm, editingItem, fetchPreviewForUrl]);

  const openEditForm = useCallback(
    (item: WatchRecommendationDTO) => {
      setEditingItem(item);
      setUrlInput(item.url);
      setKindInput(item.kind);
      setTitleInput(item.title);
      setDescriptionInput(item.description ?? '');
      setCommentInput(item.comment ?? '');
      setChannelNameInput(item.channel_name ?? '');
      setChannelUrlInput(item.channel_url ?? '');
      setThumbnailUrlInput(item.thumbnail_url ?? '');
      setYoutubeVideoIdInput(item.youtube_video_id);
      setDurationSecondsInput(item.duration_seconds);
      setViewCountInput(item.view_count);
      setPublishedAtInput(item.published_at);
      setPreviewError(null);
      setPreviewMeta(null);
      lastFetchedUrlRef.current = item.url;
      onShowAddFormChange(true);
      window.setTimeout(() => {
        formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    },
    [onShowAddFormChange]
  );

  const createMutation = useMutation({
    mutationFn: () =>
      api.createWatchRecommendation({
        url: urlInput.trim(),
        kind: kindInput,
        title: titleInput.trim() || undefined,
        description: descriptionInput.trim() || null,
        comment: commentInput.trim() || null,
        channel_name: channelNameInput.trim() || null,
        channel_url: channelUrlInput.trim() || null,
        thumbnail_url: thumbnailUrlInput.trim() || null,
        youtube_video_id: youtubeVideoIdInput,
        duration_seconds: durationSecondsInput,
        view_count: viewCountInput,
        published_at: publishedAtInput,
      }),
    onSuccess: (created) => {
      queryClient.setQueryData<WatchRecommendationDTO[]>(['watch-recommendations'], (prev) =>
        prev ? [created, ...prev] : [created]
      );
      notify('Добавлено в «Че ещё взглянуть»!', 'success');
      resetForm();
      onShowAddFormChange(false);
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить рекомендацию.', 'error');
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingItem) throw new Error('Нет выбранной записи.');
      return api.updateWatchRecommendation(editingItem.id, {
        url: urlInput.trim(),
        kind: kindInput,
        title: titleInput.trim(),
        description: descriptionInput.trim() || null,
        comment: commentInput.trim() || null,
        channel_name: channelNameInput.trim() || null,
        channel_url: channelUrlInput.trim() || null,
        thumbnail_url: thumbnailUrlInput.trim() || null,
        duration_seconds: durationSecondsInput,
        view_count: viewCountInput,
        published_at: publishedAtInput,
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<WatchRecommendationDTO[]>(['watch-recommendations'], (prev) =>
        (prev ?? []).map((item) => (item.id === updated.id ? updated : item))
      );
      if (selectedItem?.id === updated.id) {
        setSelectedItem(updated);
      }
      notify('Рекомендация обновлена.', 'success');
      resetForm();
      onShowAddFormChange(false);
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось обновить рекомендацию.', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteWatchRecommendation(id),
    onSuccess: (_, deletedId) => {
      queryClient.setQueryData<WatchRecommendationDTO[]>(['watch-recommendations'], (prev) =>
        (prev ?? []).filter((item) => item.id !== deletedId)
      );
      if (selectedItem?.id === deletedId) {
        setSelectedItem(null);
      }
      setConfirmDeleteId(null);
      notify('Рекомендация удалена.', 'info');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить рекомендацию.', 'error');
    },
  });

  const likeMutation = useMutation({
    mutationFn: (id: number) => api.toggleWatchRecommendationLike(id),
    onSuccess: (updated) => {
      queryClient.setQueryData<WatchRecommendationDTO[]>(['watch-recommendations'], (prev) =>
        (prev ?? []).map((item) => (item.id === updated.id ? updated : item))
      );
      if (selectedItem?.id === updated.id) {
        setSelectedItem(updated);
      }
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось поставить отметку.', 'error');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) {
      notify('Вставьте ссылку на видео, канал или стрим.', 'error');
      return;
    }
    if (!titleInput.trim() && !isLikelyYouTubeUrl(urlInput)) {
      notify('Укажите название.', 'error');
      return;
    }
    if (editingItem) {
      updateMutation.mutate();
    } else {
      createMutation.mutate();
    }
  };

  const kindCounts = useMemo(() => {
    const counts: Record<'all' | WatchRecommendationKind, number> = {
      all: items.length,
      youtube: 0,
      blogger: 0,
      stream: 0,
      other: 0,
    };
    for (const item of items) {
      counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    }
    return counts;
  }, [items]);

  const authorsList = useMemo(() => {
    const map = new Map<number, { id: number; username: string; count: number }>();
    for (const item of items) {
      const existing = map.get(item.added_by_user_id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.added_by_user_id, {
          id: item.added_by_user_id,
          username: item.added_by_username,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (userFilter !== 'all' && item.added_by_user_id !== userFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.channel_name?.toLowerCase().includes(q) ?? false) ||
        (item.description?.toLowerCase().includes(q) ?? false) ||
        (item.comment?.toLowerCase().includes(q) ?? false) ||
        item.added_by_username.toLowerCase().includes(q)
      );
    });
  }, [items, kindFilter, userFilter, searchText]);

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const previewDurationLabel = formatDuration(durationSecondsInput);
  const previewViewsLabel = formatViewCountRu(viewCountInput);
  const previewDateLabel = formatDateRuShort(publishedAtInput);
  const safePreviewThumb = getSafeExternalUrl(thumbnailUrlInput);

  const selectedSafeUrl = selectedItem ? getSafeExternalUrl(selectedItem.url) : null;
  const selectedSafeChannelUrl = selectedItem ? getSafeExternalUrl(selectedItem.channel_url) : null;
  const selectedEmbedId =
    selectedItem?.youtube_video_id && SAFE_YOUTUBE_ID_RE.test(selectedItem.youtube_video_id)
      ? selectedItem.youtube_video_id
      : null;

  return (
    <div className="space-y-6">
      {/* Add / Edit Recommendation Form */}
      {showAddForm && (
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="p-5 sm:p-6 rounded-xl border border-[#D4A853]/30 bg-[#141419]/95 backdrop-blur-md space-y-5 scroll-mt-24 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                {editingItem ? 'Редактировать рекомендацию' : 'Поделиться находкой с участниками'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm();
                onShowAddFormChange(false);
              }}
              aria-label="Закрыть форму"
              className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* URL input + YouTube Fetch button */}
          <div className="space-y-2">
            <label htmlFor="also-url-input" className="block text-xs font-medium text-[#9A968E]">
              Ссылка на ютуб, вашу любимую онлифанс модель, стримершу марамойку, открытку с добрым утром.
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-[#68655F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="also-url-input"
                  type="url"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (pasted && isLikelyYouTubeUrl(pasted)) {
                      window.setTimeout(() => {
                        void fetchPreviewForUrl(pasted, true);
                      }, 40);
                    }
                  }}
                  placeholder="https://www.youtube.com/watch?v=... или https://youtu.be/... или https://twitch.tv/..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853] transition-colors"
                />
              </div>
              <button
                type="button"
                disabled={previewLoading || !urlInput.trim()}
                onClick={() => void fetchPreviewForUrl(urlInput, true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853] hover:text-[#0B0B0E] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {previewLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Youtube className="w-3.5 h-3.5" />
                )}
                <span>{previewLoading ? 'Загружаем...' : 'Подтянуть с YouTube'}</span>
              </button>
            </div>
            {previewError && <p className="text-xs text-[#FCA5A5]">{previewError}</p>}
          </div>

          {/* Live YouTube Preview Card inside the form */}
          {(safePreviewThumb || previewMeta?.is_youtube) && (
            <div className="rounded-xl border border-white/10 bg-[#0B0B0E]/85 p-3.5 flex flex-col sm:flex-row gap-4 items-start">
              {safePreviewThumb && (
                <div className="relative w-full sm:w-52 aspect-video rounded-lg overflow-hidden bg-[#141419] border border-white/10 shrink-0">
                  <img
                    src={safePreviewThumb}
                    alt={titleInput || 'Превью видео'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {previewDurationLabel && (
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[11px] font-mono font-semibold text-white">
                      {previewDurationLabel}
                    </span>
                  )}
                  {previewMeta?.is_live && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#EF4444] text-[10px] font-semibold text-white">
                      LIVE
                    </span>
                  )}
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#D4A853]">
                  <Youtube className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold">Данные с YouTube загружены</span>
                  {previewViewsLabel && (
                    <span className="text-[#9A968E]">· {previewViewsLabel}</span>
                  )}
                  {previewDateLabel && (
                    <span className="text-[#9A968E]">· {previewDateLabel}</span>
                  )}
                </div>
                <p className="text-sm font-semibold text-[#F5F3EE] line-clamp-2">
                  {titleInput || 'Без названия'}
                </p>
                {channelNameInput && (
                  <p className="text-xs text-[#9A968E]">Канал: {channelNameInput}</p>
                )}
                {descriptionInput && (
                  <p className="text-xs text-[#9A968E]/85 line-clamp-2 whitespace-pre-line">
                    {descriptionInput}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Type Selector + Title + Channel */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {(isLikelyYouTubeUrl(urlInput) || Boolean(previewMeta?.is_youtube)) && (
              <div className="md:col-span-12 space-y-2">
                <span className="block text-xs font-medium text-[#9A968E]">Формат контента</span>
                <div className="flex flex-wrap gap-2">
                  {KIND_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = kindInput === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setKindInput(opt.value)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D4A853] text-[#0B0B0E] border-[#D4A853]'
                            : 'bg-[#0B0B0E] text-[#9A968E] border-white/12 hover:text-[#F5F3EE] hover:border-white/25'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="md:col-span-7 space-y-1.5">
              <label htmlFor="also-title-input" className="block text-xs font-medium text-[#9A968E]">
                Название *
              </label>
              <input
                id="also-title-input"
                type="text"
                maxLength={240}
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="Название ролика, блогера или стрима (для YouTube заполнится само)"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853] transition-colors"
              />
            </div>

            <div className="md:col-span-5 space-y-1.5">
              <label
                htmlFor="also-channel-input"
                className="block text-xs font-medium text-[#9A968E]"
              >
                Автор / канал
              </label>
              <input
                id="also-channel-input"
                type="text"
                maxLength={160}
                value={channelNameInput}
                onChange={(e) => setChannelNameInput(e.target.value)}
                placeholder="Например, Utopia Show, Kuplinov, Twitch-стример..."
                className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853] transition-colors"
              />
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label
                htmlFor="also-comment-input"
                className="block text-xs font-medium text-[#D4A853]"
              >
                Почему стоит взглянуть (ваш комментарий)
              </label>
              <textarea
                id="also-comment-input"
                rows={3}
                maxLength={1200}
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Коротко расскажите остальным, чем цепляет это видео, канал или стрим..."
                className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-[#D4A853]/30 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853] transition-colors resize-y"
              />
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label htmlFor="also-desc-input" className="block text-xs font-medium text-[#9A968E]">
                Описание видео / канала
              </label>
              <textarea
                id="also-desc-input"
                rows={3}
                maxLength={2000}
                value={descriptionInput}
                onChange={(e) => setDescriptionInput(e.target.value)}
                placeholder="Подтягивается автоматически с YouTube или можно написать своё..."
                className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853] transition-colors resize-y"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                resetForm();
                onShowAddFormChange(false);
              }}
              className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSaving || previewLoading}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>
                {isSaving
                  ? 'Сохраняем...'
                  : editingItem
                    ? 'Сохранить изменения'
                    : 'Опубликовать рекомендацию'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3.5 rounded-xl border border-white/[0.08] bg-[#141419]/75 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setKindFilter('all')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              kindFilter === 'all'
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.05]'
            }`}
          >
            <span>Все</span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                kindFilter === 'all' ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
              }`}
            >
              {kindCounts.all}
            </span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {authorsList.length > 0 && (
            <div className="relative">
              <Users className="w-3.5 h-3.5 text-[#9A968E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Фильтр по участнику"
                value={userFilter === 'all' ? 'all' : String(userFilter)}
                onChange={(e) =>
                  setUserFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="w-full sm:w-auto pl-8 pr-8 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] focus:outline-none focus:border-[#D4A853] cursor-pointer"
              >
                <option value="all">Все участники ({items.length})</option>
                {authorsList.map((author) => (
                  <option key={author.id} value={author.id}>
                    {author.username} ({author.count})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#68655F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Поиск видео, канала..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]"
            />
          </div>
        </div>
      </div>

      {/* Content Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-xl border border-white/[0.08] bg-[#141419]/80 overflow-hidden animate-pulse"
            >
              <div className="aspect-video bg-white/[0.05]" />
              <div className="p-4 space-y-3">
                <div className="h-4 w-3/4 rounded bg-white/[0.08]" />
                <div className="h-3 w-1/2 rounded bg-white/[0.05]" />
                <div className="h-12 w-full rounded bg-white/[0.04]" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-10 rounded-xl border border-white/[0.08] bg-[#141419]/70 backdrop-blur-md text-center space-y-3">
          <Tv className="w-10 h-10 text-[#D4A853]/70 mx-auto" />
          <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
            {items.length === 0
              ? 'В «Че ещё взглянуть» пока пусто'
              : 'По выбранным фильтрам ничего не найдено'}
          </h3>
          <p className="text-xs text-[#9A968E] max-w-md mx-auto">
            {items.length === 0
              ? 'Поделитесь крутым роликом с YouTube, интересным блогером, стримом или подкастом — остальные участники смогут сразу посмотреть превью и описание.'
              : 'Попробуйте сбросить фильтр или изменить поисковый запрос.'}
          </p>
          {items.length === 0 && !showAddForm && (
            <button
              type="button"
              onClick={() => onShowAddFormChange(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Добавить первую рекомендацию</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const safeUrl = getSafeExternalUrl(item.url);
            const safeChannelUrl = getSafeExternalUrl(item.channel_url);
            const safeThumb =
              !failedThumbIds.has(item.id) ? getSafeExternalUrl(item.thumbnail_url) : null;
            const durationLabel = formatDuration(item.duration_seconds);
            const viewsLabel = formatViewCountRu(item.view_count);
            const pubDateLabel = formatDateRuShort(item.published_at);
            const hasEmbed = Boolean(
              item.youtube_video_id && SAFE_YOUTUBE_ID_RE.test(item.youtube_video_id)
            );
            const canManage =
              user?.role === 'admin' || user?.id === item.added_by_user_id;

            return (
              <article
                key={item.id}
                className="group flex flex-col rounded-xl border border-white/[0.08] bg-[#141419]/90 backdrop-blur-md overflow-hidden hover:border-[#D4A853]/45 transition-all duration-200 shadow-lg"
              >
                {/* 16:9 Preview Area */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedItem(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedItem(item);
                    }
                  }}
                  aria-label={
                    hasEmbed
                      ? `Смотреть «${item.title}»`
                      : `Открыть подробности «${item.title}»`
                  }
                  className="relative aspect-video w-full overflow-hidden bg-[#0B0B0E] cursor-pointer"
                >
                  {safeThumb ? (
                    <img
                      src={safeThumb}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={() =>
                        setFailedThumbIds((prev) => {
                          const next = new Set(prev);
                          next.add(item.id);
                          return next;
                        })
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1C1B22] via-[#141419] to-[#0B0B0E] p-5 text-center">
                      {item.kind === 'stream' ? (
                        <Radio className="w-9 h-9 text-[#A855F7]/80" />
                      ) : item.kind === 'blogger' ? (
                        <User className="w-9 h-9 text-[#D4A853]/80" />
                      ) : item.kind === 'youtube' ? (
                        <Youtube className="w-9 h-9 text-[#EF4444]/80" />
                      ) : (
                        <Tv className="w-9 h-9 text-[#D4A853]/80" />
                      )}
                      <span className="text-[11px] font-mono text-[#9A968E]">
                        {getHostnameLabel(item.url)}
                      </span>
                    </div>
                  )}

                  {/* Subtle vignette */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/35 pointer-events-none" />

                  {/* Kind Badge */}
                  <span
                    className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold tracking-wide ${getKindBadgeStyle(
                      item.kind
                    )}`}
                  >
                    {WATCH_RECOMMENDATION_KIND_LABELS[item.kind]}
                  </span>

                  {/* Duration Badge */}
                  {durationLabel && (
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/85 text-[11px] font-mono font-semibold text-white">
                      <Clock className="w-2.5 h-2.5 text-[#D4A853]" />
                      {durationLabel}
                    </span>
                  )}

                  {/* Center Play overlay for YouTube videos */}
                  {hasEmbed && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-black/65 border border-[#D4A853]/70 flex items-center justify-center text-[#F5F3EE] group-hover:bg-[#D4A853] group-hover:text-[#0B0B0E] group-hover:scale-110 transition-all duration-200 shadow-lg">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="text-left font-display text-base font-semibold text-[#F5F3EE] group-hover:text-[#D4A853] transition-colors line-clamp-2 leading-snug cursor-pointer"
                  >
                    {item.title}
                  </button>

                  {/* Channel + Views + Date */}
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#9A968E]">
                    {item.channel_name &&
                      (safeChannelUrl ? (
                        <a
                          href={safeChannelUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[#D4D0C8] hover:text-[#D4A853] transition-colors truncate max-w-[180px]"
                        >
                          {item.channel_name}
                        </a>
                      ) : (
                        <span className="font-medium text-[#D4D0C8] truncate max-w-[180px]">
                          {item.channel_name}
                        </span>
                      ))}
                    {viewsLabel && (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Eye className="w-3 h-3 text-[#68655F]" />
                        {viewsLabel}
                      </span>
                    )}
                    {pubDateLabel && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#68655F]" />
                        {pubDateLabel}
                      </span>
                    )}
                  </div>

                  {/* Description excerpt */}
                  {item.description && (
                    <p className="text-xs text-[#9A968E] line-clamp-3 leading-relaxed whitespace-pre-line">
                      {item.description}
                    </p>
                  )}

                  {/* User recommendation comment */}
                  {item.comment && (
                    <div className="mt-auto pt-1">
                      <div className="p-2.5 rounded-lg bg-[#D4A853]/[0.07] border border-[#D4A853]/25 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#D4A853]">
                          <MessageSquare className="w-3 h-3 shrink-0" />
                          <span>Советует {item.added_by_username}</span>
                        </div>
                        <p className="text-xs text-[#F5F3EE]/90 line-clamp-3 whitespace-pre-line leading-relaxed">
                          {item.comment}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Footer */}
                  <div className="mt-auto pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] text-[#9A968E] truncate">
                        от <strong className="text-[#D4D0C8] font-medium">{item.added_by_username}</strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={likeMutation.isPending}
                        onClick={() => likeMutation.mutate(item.id)}
                        title={item.liked_by_me ? 'Убрать отметку' : 'Интересно!'}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                          item.liked_by_me
                            ? 'border-[#FB7185]/50 bg-[#FB7185]/15 text-[#FB7185]'
                            : 'border-white/10 bg-white/[0.03] text-[#9A968E] hover:border-[#FB7185]/40 hover:text-[#FB7185]'
                        }`}
                      >
                        <Heart
                          className={`w-3 h-3 ${item.liked_by_me ? 'fill-current' : ''}`}
                        />
                        <span>{item.likes_count}</span>
                      </button>

                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Открыть ссылку в новой вкладке"
                          className="p-1.5 rounded-md border border-white/10 bg-white/[0.03] text-[#9A968E] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            title="Редактировать"
                            className="p-1.5 rounded-md border border-white/10 bg-white/[0.03] text-[#9A968E] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deleteMutation.isPending}
                                onClick={() => deleteMutation.mutate(item.id)}
                                className="px-2 py-1 rounded-md bg-[#EF4444] text-white text-[10px] font-semibold hover:bg-[#DC2626] transition-colors cursor-pointer"
                              >
                                Удалить
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 rounded-md border border-white/15 text-[10px] text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                              >
                                Нет
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              title="Удалить"
                              className="p-1.5 rounded-md border border-white/10 bg-white/[0.03] text-[#9A968E] hover:border-[#EF4444]/50 hover:text-[#FCA5A5] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Video Player & Full Metadata Modal */}
      {selectedItem && (
        <div
          {...detailBackdropProps}
          role="dialog"
          aria-modal="true"
          aria-labelledby="also-detail-heading"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6 overscroll-contain"
        >
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-[#D4A853]/35 bg-[#141419] overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${getKindBadgeStyle(
                    selectedItem.kind
                  )}`}
                >
                  {WATCH_RECOMMENDATION_KIND_LABELS[selectedItem.kind]}
                </span>
                <span className="text-xs text-[#9A968E] truncate">
                  Рекомендовал {selectedItem.added_by_username}
                </span>
              </div>
              <button
                type="button"
                onClick={closeDetailModal}
                aria-label="Закрыть окно"
                className="p-1 text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {/* Embedded YouTube player or Thumbnail */}
              {selectedEmbedId ? (
                <div className="aspect-video w-full rounded-lg overflow-hidden bg-black border border-white/10">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${selectedEmbedId}?rel=0`}
                    title={selectedItem.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              ) : (
                getSafeExternalUrl(selectedItem.thumbnail_url) && (
                  <div className="aspect-video w-full rounded-lg overflow-hidden bg-[#0B0B0E] border border-white/10">
                    <img
                      src={getSafeExternalUrl(selectedItem.thumbnail_url)!}
                      alt={selectedItem.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )
              )}

              <div className="space-y-2">
                <h3
                  id="also-detail-heading"
                  className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] leading-snug"
                >
                  {selectedItem.title}
                </h3>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#9A968E]">
                  {selectedItem.channel_name &&
                    (selectedSafeChannelUrl ? (
                      <a
                        href={selectedSafeChannelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#D4A853] hover:text-[#E5BC6B] transition-colors"
                      >
                        {selectedItem.channel_name}
                      </a>
                    ) : (
                      <span className="font-semibold text-[#F5F3EE]">
                        {selectedItem.channel_name}
                      </span>
                    ))}
                  {formatDuration(selectedItem.duration_seconds) && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-[#68655F]" />
                      {formatDuration(selectedItem.duration_seconds)}
                    </span>
                  )}
                  {formatViewCountRu(selectedItem.view_count) && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Eye className="w-3.5 h-3.5 text-[#68655F]" />
                      {formatViewCountRu(selectedItem.view_count)}
                    </span>
                  )}
                  {formatDateRuShort(selectedItem.published_at) && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#68655F]" />
                      {formatDateRuShort(selectedItem.published_at)}
                    </span>
                  )}
                </div>
              </div>

              {selectedItem.comment && (
                <div className="p-3.5 rounded-lg bg-[#D4A853]/[0.08] border border-[#D4A853]/30 space-y-1">
                  <p className="text-xs font-semibold text-[#D4A853]">
                    Комментарий от {selectedItem.added_by_username}:
                  </p>
                  <p className="text-sm text-[#F5F3EE] whitespace-pre-line leading-relaxed">
                    {selectedItem.comment}
                  </p>
                </div>
              )}

              {selectedItem.description && (
                <div className="p-3.5 rounded-lg bg-[#0B0B0E] border border-white/[0.08] space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                    Описание
                  </p>
                  <p className="text-xs sm:text-sm text-[#D4D0C8] whitespace-pre-line leading-relaxed break-words">
                    {selectedItem.description}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  disabled={likeMutation.isPending}
                  onClick={() => likeMutation.mutate(selectedItem.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    selectedItem.liked_by_me
                      ? 'border-[#FB7185]/50 bg-[#FB7185]/15 text-[#FB7185]'
                      : 'border-white/12 bg-white/[0.04] text-[#F5F3EE] hover:border-[#FB7185]/50 hover:text-[#FB7185]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${selectedItem.liked_by_me ? 'fill-current' : ''}`} />
                  <span>Интересно ({selectedItem.likes_count})</span>
                </button>

                {selectedSafeUrl && (
                  <a
                    href={selectedSafeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Открыть на {getHostnameLabel(selectedSafeUrl)}</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
