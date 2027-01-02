import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'motion/react';
import {
  ArrowDown,
  Calendar,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ImagePlus,
  Link2,
  Loader2,
  Newspaper,
  Play,
  Plus,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useToast } from '../../components/Layout';
import {
  CATEGORY_LABELS,
  canUserPostNews,
  type NewsPostDTO,
  type NewsUnreadStatusDTO,
  type TitleCategory,
} from '../../types';
import { WinnerTimelineCard, type TimelineWinnerEntry } from '../winners/WinnerTimelineCard';
import { WinnerDetailModal } from '../winners/WinnerDetailModal';
import { NewsPostTimelineCard, type TimelineNewsPostEntry } from './NewsPostTimelineCard';
import {
  NEWS_FEED_SCALE_OPTIONS,
  buildNewsFeedSegments,
  buildNewsStoriesQueue,
  isNewsVideoUrl,
  loadSavedNewsFeedScale,
  loadStoriesSeenPostIds,
  saveNewsFeedScale,
  saveStoriesSeenPostIds,
  type NewsFeedScale,
  type NewsStoryItem,
} from './newsFeedUtils';
import { NewsGifVideo } from './NewsGifVideo';
import { NewsPostAgreementModal } from './NewsPostAgreementModal';
import { NewsStoriesViewer } from './NewsStoriesViewer';
import { SnezhokNewsMascotStage } from '../mascot/SnezhokNewsMascotStage';
import {
  useMascotEnabled,
  type MascotPresenceMode,
} from '../mascot/useMascotEnabled';
import { useUgolyokUnlocked } from '../mascot/ugolyokUnlock';
import { UGOLYOK_V2_MASCOT_SPRITE_URLS } from '../dev/ugolyokAssets';
import { useNyQuest } from '../nyQuest/NyQuestProvider';

const WINNERS_PAGE_BG_URL = '/assets/aistudio/images__4__51b063ec.jpg';
const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const NEWS_PAGE_SIZE = 100;
const DEFAULT_MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_GIF_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
]);

async function isAnimatedWebpFile(file: File): Promise<boolean> {
  try {
    const headerBuf = await file.slice(0, 65536).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);
    if (bytes.length < 16) return false;
    // RIFF....WEBP
    if (
      bytes[0] !== 0x52 ||
      bytes[1] !== 0x49 ||
      bytes[2] !== 0x46 ||
      bytes[3] !== 0x46 ||
      bytes[8] !== 0x57 ||
      bytes[9] !== 0x45 ||
      bytes[10] !== 0x42 ||
      bytes[11] !== 0x50
    ) {
      return false;
    }
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const c0 = bytes[offset];
      const c1 = bytes[offset + 1];
      const c2 = bytes[offset + 2];
      const c3 = bytes[offset + 3];
      const chunkSize =
        (bytes[offset + 4] |
          (bytes[offset + 5] << 8) |
          (bytes[offset + 6] << 16) |
          (bytes[offset + 7] << 24)) >>>
        0;
      // VP8X chunk: animation bit is 0x02 at payload byte 0
      if (c0 === 0x56 && c1 === 0x50 && c2 === 0x38 && c3 === 0x58) {
        if (offset + 9 <= bytes.length && (bytes[offset + 8] & 0x02) !== 0) {
          return true;
        }
      }
      // ANIM chunk
      if (c0 === 0x41 && c1 === 0x4e && c2 === 0x49 && c3 === 0x4d) {
        return true;
      }
      const paddedSize = chunkSize + (chunkSize % 2);
      const nextOffset = offset + 8 + paddedSize;
      if (nextOffset <= offset) break;
      offset = nextOffset;
    }
    return false;
  } catch {
    return false;
  }
}

type FeedTab = 'posts' | 'winners';

const FEED_TAB_OPTIONS: Array<{ value: FeedTab; label: string }> = [
  { value: 'posts', label: 'Посты пользователей' },
  { value: 'winners', label: 'Победители' },
];

function parseUtcDate(raw: string): Date {
  if (!raw) return new Date(0);
  const trimmed = raw.trim();
  const normalized = trimmed.includes('T')
    ? trimmed
    : `${trimmed.replace(' ', 'T')}${trimmed.endsWith('Z') ? '' : 'Z'}`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

function formatChapterLabel(date: Date): string {
  const formatted = date.toLocaleDateString('ru-RU', {
    month: 'long',
    year: 'numeric',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1).replace(/\s*г\.?$/, '');
}

function formatFullDate(date: Date): string {
  return date
    .toLocaleDateString('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    .replace(/\s*г\.?$/, '');
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface WinnerTimelineChapter {
  key: string;
  label: string;
  items: TimelineWinnerEntry[];
}

interface NewsEditorFormProps {
  mode: 'create' | 'edit';
  maxImages: number;
  initialTitle?: string;
  initialBody?: string;
  initialImages?: string[];
  initialCensoredImages?: string[];
  initialPinned?: boolean;
  isAdmin: boolean;
  isSubmitting: boolean;
  onCancel: () => void;
  onSubmit: (payload: {
    title: string;
    body: string;
    image_urls: string[];
    censored_image_urls: string[];
    is_pinned?: boolean;
  }) => void;
}

function NewsEditorForm({
  mode,
  maxImages,
  initialTitle = '',
  initialBody = '',
  initialImages = [],
  initialCensoredImages = [],
  initialPinned = false,
  isAdmin,
  isSubmitting,
  onCancel,
  onSubmit,
}: NewsEditorFormProps) {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [images, setImages] = useState<string[]>(initialImages);
  const [censoredImages, setCensoredImages] = useState<Set<string>>(
    () => new Set(initialCensoredImages)
  );
  const [isPinned, setIsPinned] = useState(initialPinned);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [remoteUrl, setRemoteUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const imagesRef = useRef<string[]>(images);
  imagesRef.current = images;
  const uploadingCountRef = useRef(0);

  const uploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      if (maxImages <= 0) {
        notify('Прикрепление изображений к постам сейчас отключено администратором.', 'error');
        return;
      }

      const availableSlots = maxImages - (imagesRef.current.length + uploadingCountRef.current);
      if (availableSlots <= 0) {
        notify(`Можно прикрепить не более ${maxImages} изображений к одному посту.`, 'error');
        return;
      }

      const validFiles: File[] = [];
      for (const file of files) {
        if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
          notify('Поддерживаются изображения PNG, JPEG, WebP, AVIF, а также GIF и MP4.', 'error');
          continue;
        }
        const lowerName = file.name.toLowerCase();
        const isWebpCandidate = file.type === 'image/webp' || lowerName.endsWith('.webp');
        const isAnimatedUpload =
          file.type === 'image/gif' ||
          file.type === 'video/mp4' ||
          lowerName.endsWith('.gif') ||
          lowerName.endsWith('.mp4') ||
          (isWebpCandidate && (await isAnimatedWebpFile(file)));
        const maxAllowedBytes = isAnimatedUpload ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
        if (file.size > maxAllowedBytes) {
          notify(
            `Файл «${file.name}» превышает лимит ${isAnimatedUpload ? '15 МБ' : '5 МБ'}.`,
            'error'
          );
          continue;
        }
        validFiles.push(file);
      }

      if (validFiles.length === 0) return;

      const toUpload = validFiles.slice(0, availableSlots);
      if (validFiles.length > availableSlots) {
        notify(`Добавлены первые ${availableSlots} изображений (лимит ${maxImages}).`, 'info');
      }

      // Reserve slots synchronously across concurrent drop/paste calls before awaiting network I/O
      uploadingCountRef.current += toUpload.length;
      setUploadingCount((c) => c + toUpload.length);

      for (const file of toUpload) {
        try {
          const uploaded = await api.uploadNewsImage(file);
          if (imagesRef.current.length < maxImages && !imagesRef.current.includes(uploaded.url)) {
            const next = [...imagesRef.current, uploaded.url];
            imagesRef.current = next;
            setImages(next);
          }
        } catch (err) {
          notify(
            err instanceof ApiError ? err.detail : 'Не удалось загрузить изображение.',
            'error'
          );
        } finally {
          uploadingCountRef.current = Math.max(0, uploadingCountRef.current - 1);
          setUploadingCount((c) => Math.max(0, c - 1));
        }
      }
    },
    [maxImages, notify]
  );

  const handleAddByUrl = async () => {
    const clean = remoteUrl.trim();
    if (!clean) return;
    if (maxImages <= 0) {
      notify('Прикрепление изображений к постам сейчас отключено администратором.', 'error');
      return;
    }
    if (imagesRef.current.length + uploadingCountRef.current >= maxImages) {
      notify(`Максимум ${maxImages} изображений на пост.`, 'error');
      return;
    }

    uploadingCountRef.current += 1;
    setUploadingCount((c) => c + 1);
    try {
      const uploaded = await api.uploadNewsImageFromUrl(clean);
      if (imagesRef.current.length < maxImages && !imagesRef.current.includes(uploaded.url)) {
        const next = [...imagesRef.current, uploaded.url];
        imagesRef.current = next;
        setImages(next);
      }
      setRemoteUrl('');
      setShowUrlInput(false);
    } catch (err) {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось загрузить изображение по ссылке.',
        'error'
      );
    } finally {
      uploadingCountRef.current = Math.max(0, uploadingCountRef.current - 1);
      setUploadingCount((c) => Math.max(0, c - 1));
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFiles: File[] = [];
    for (const item of Array.from(event.clipboardData.items)) {
      if (item.kind === 'file' && (item.type.startsWith('image/') || item.type === 'video/mp4')) {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      event.preventDefault();
      void uploadFiles(pastedFiles);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void uploadFiles(event.dataTransfer.files);
    }
  };

  const effectiveSaveMaxImages =
    mode === 'edit' ? Math.max(maxImages, initialImages.length) : maxImages;
  const exceedsImageLimit = images.length > effectiveSaveMaxImages;
  const canSubmit =
    !isSubmitting &&
    uploadingCount === 0 &&
    !exceedsImageLimit &&
    (body.trim().length > 0 || images.length > 0);

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit({
      title: title.trim(),
      body: body.trim(),
      image_urls: images,
      censored_image_urls: images.filter((u) => censoredImages.has(u)),
      ...(isAdmin ? { is_pinned: isPinned } : {}),
    });
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`rounded-2xl border backdrop-blur-md p-5 sm:p-6 space-y-4 transition-colors shadow-xl ${
        isDragging
          ? 'border-[#D4A853] bg-[#191820]/90'
          : 'border-white/15 bg-[#141419]/80'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
          {mode === 'create' ? 'Новая публикация' : 'Редактирование публикации'}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Закрыть редактор"
          className="p-2 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-3">
        <input
          type="text"
          maxLength={160}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Заголовок (необязательно)"
          aria-label="Заголовок новости"
          className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B0E]/85 border border-white/12 text-base font-medium text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
        />

        <textarea
          rows={5}
          maxLength={8000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onPaste={handlePaste}
          placeholder="Напишите новость... Можно перетащить картинку или GIF сюда, либо вставить из буфера обмена (Ctrl+V)."
          aria-label="Текст новости"
          className="w-full px-3.5 py-3 rounded-lg bg-[#0B0B0E]/85 border border-white/12 text-sm sm:text-base text-[#F5F3EE] placeholder:text-[#68655F] leading-relaxed focus:border-[#D4A853] focus:outline-none resize-y min-h-[120px]"
        />
      </div>

      {(images.length > 0 || uploadingCount > 0) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {images.map((url, idx) => {
            const isCensored = censoredImages.has(url);
            const isVideo = isNewsVideoUrl(url);
            return (
              <div
                key={`${url}-${idx}`}
                className={`relative aspect-[4/3] rounded-lg overflow-hidden border bg-[#0B0B0E] ${
                  isCensored ? 'border-[#D4A853]/70' : 'border-white/12'
                }`}
              >
                {isVideo ? (
                  <NewsGifVideo
                    src={url}
                    active
                    ariaLabel={`Прикреплённая GIF ${idx + 1}`}
                    className={`w-full h-full object-cover transition-all duration-150 ${
                      isCensored ? 'blur-md opacity-40 scale-105' : ''
                    }`}
                  />
                ) : (
                  <img
                    src={url}
                    alt={`Прикреплённое изображение ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover transition-all duration-150 ${
                      isCensored ? 'blur-md opacity-40 scale-105' : ''
                    }`}
                  />
                )}
                {isVideo && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/80 border border-white/15 font-mono text-[10px] font-semibold tracking-wider text-[#F5F3EE]"
                  >
                    GIF
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCensoredImages((prev) => {
                      const next = new Set(prev);
                      if (next.has(url)) {
                        next.delete(url);
                      } else {
                        next.add(url);
                      }
                      return next;
                    });
                  }}
                  aria-pressed={isCensored}
                  aria-label={
                    isCensored
                      ? `Убрать цензуру с изображения ${idx + 1}`
                      : `Поставить цензуру на изображение ${idx + 1}`
                  }
                  title={isCensored ? 'Убрать цензуру' : 'Скрыть под цензуру'}
                  className={`absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium backdrop-blur-md border transition-colors cursor-pointer ${
                    isCensored
                      ? 'bg-[#D4A853] text-[#0B0B0E] border-[#F5E0B3]/70'
                      : 'bg-black/75 text-[#F5F3EE] border-white/15 hover:border-[#D4A853] hover:text-[#D4A853]'
                  }`}
                >
                  {isCensored ? (
                    <>
                      <EyeOff className="w-3 h-3 shrink-0" />
                      <span>Скрыто</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3 shrink-0" />
                      <span>Цензура</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = imagesRef.current.filter((_, i) => i !== idx);
                    imagesRef.current = next;
                    setImages(next);
                    setCensoredImages((prev) => {
                      const nextSet = new Set(prev);
                      nextSet.delete(url);
                      return nextSet;
                    });
                  }}
                  aria-label="Удалить изображение"
                  className="absolute top-1.5 right-1.5 w-7 h-7 rounded-md bg-black/80 text-[#F5F3EE] hover:bg-[#EF4444] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
          {uploadingCount > 0 && (
            <div className="aspect-[4/3] rounded-lg border border-dashed border-[#D4A853]/45 bg-[#0B0B0E]/70 flex flex-col items-center justify-center gap-1.5 text-xs text-[#D4A853]">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Загрузка...</span>
            </div>
          )}
        </div>
      )}

      {showUrlInput && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={remoteUrl}
            onChange={(e) => setRemoteUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleAddByUrl();
              }
            }}
            placeholder="https://example.com/image.jpg или .gif"
            aria-label="Ссылка на изображение или GIF"
            className="flex-1 px-3.5 py-2 rounded-lg bg-[#0B0B0E]/85 border border-white/12 text-xs sm:text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
          />
          <button
            type="button"
            disabled={!remoteUrl.trim() || uploadingCount > 0}
            onClick={() => void handleAddByUrl()}
            className="px-4 py-2 rounded-lg border border-[#D4A853]/45 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853]/12 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Прикрепить
          </button>
        </div>
      )}

      {exceedsImageLimit && (
        <p className="text-xs text-[#FCA5A5]">
          Превышен текущий лимит картинок ({images.length}/{maxImages}). Удалите лишние файлы,
          чтобы сохранить пост.
        </p>
      )}

      <div className="pt-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                void uploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />

          {maxImages > 0 ? (
            <>
              <button
                type="button"
                disabled={images.length >= maxImages || uploadingCount > 0}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/12 bg-[#0B0B0E]/80 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/55 hover:text-[#D4A853] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4 shrink-0" />
                <span className="font-mono tabular-nums">
                  Фото / GIF ({images.length}/{maxImages})
                </span>
              </button>

              <button
                type="button"
                disabled={images.length >= maxImages || uploadingCount > 0}
                onClick={() => setShowUrlInput((v) => !v)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/12 bg-[#0B0B0E]/80 text-xs font-medium text-[#9A968E] hover:border-[#D4A853]/55 hover:text-[#F5F3EE] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="w-4 h-4 shrink-0" />
                <span>По ссылке</span>
              </button>
            </>
          ) : (
            <span className="text-xs text-[#68655F]">
              Прикрепление картинок отключено в настройках
            </span>
          )}

          {isAdmin && (
            <label className="inline-flex items-center gap-2 px-2 py-1.5 text-xs text-[#9A968E] hover:text-[#F5F3EE] select-none cursor-pointer">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="w-4 h-4 rounded border-white/20 bg-[#0B0B0E] accent-[#D4A853] cursor-pointer"
              />
              <span>Закрепить вверху</span>
            </label>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs sm:text-sm font-semibold disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isSubmitting
                ? 'Сохраняем...'
                : mode === 'create'
                  ? 'Опубликовать'
                  : 'Сохранить'}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
}

export function NewsPage() {
  const { user, acceptNewsPostTerms } = useAuth();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const {
    globalEnabled: globalMascotsEnabled,
    presenceMode,
    setPresenceMode,
  } = useMascotEnabled();
  const { snezhokMissing, ugolyokCrying, collectedCount, requiredClues } = useNyQuest();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const [settingsTabOpen, setSettingsTabOpen] = useState(false);

  const isSnezhokOn = presenceMode === 'both' || presenceMode === 'snezhok';
  const isUgolyokOn = presenceMode === 'both' || presenceMode === 'ugolyok';
  const isUgolyokToggleLocked = !ugolyokUnlocked && !ugolyokCrying;

  const updateMascotToggles = useCallback(
    (nextSnezhok: boolean, nextUgolyok: boolean) => {
      let nextMode: MascotPresenceMode;
      if (nextSnezhok && nextUgolyok) {
        nextMode = 'both';
      } else if (nextSnezhok) {
        nextMode = 'snezhok';
      } else if (nextUgolyok) {
        nextMode = 'ugolyok';
      } else {
        nextMode = 'hidden';
      }
      setPresenceMode(nextMode);
    },
    [setPresenceMode]
  );

  const canPublish = canUserPostNews(user);
  const isAdmin = user?.role === 'admin';

  const paramFilter = searchParams.get('filter');
  const feedTab: FeedTab = paramFilter === 'winners' ? 'winners' : 'posts';

  const setFeedTab = (next: FeedTab) => {
    const updated = new URLSearchParams(searchParams);
    if (next === 'posts') {
      updated.delete('filter');
    } else {
      updated.set('filter', 'winners');
    }
    setSearchParams(updated, { replace: true });
  };

  const [composerOpen, setComposerOpen] = useState(false);
  const [agreementModalOpen, setAgreementModalOpen] = useState(false);
  const [agreementSubmitting, setAgreementSubmitting] = useState(false);
  const [agreementError, setAgreementError] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<number | null>(null);

  const handleRequestOpenComposer = () => {
    if (user && !user.news_post_terms_accepted) {
      setAgreementError(null);
      setAgreementModalOpen(true);
      return;
    }
    setEditingPostId(null);
    setFeedTab('posts');
    setComposerOpen(true);
  };

  const handleAcceptNewsAgreement = async () => {
    if (agreementSubmitting) return;
    setAgreementError(null);
    setAgreementSubmitting(true);
    try {
      await acceptNewsPostTerms();
      setAgreementModalOpen(false);
      setEditingPostId(null);
      setFeedTab('posts');
      setComposerOpen(true);
      notify('Клятва автора заверена! Добро пожаловать в хронику.', 'success');
    } catch {
      setAgreementError('Не удалось сохранить согласие. Попробуйте ещё раз.');
    } finally {
      setAgreementSubmitting(false);
    }
  };
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    censoredUrls: string[];
  } | null>(null);
  const [revealedCensoredUrls, setRevealedCensoredUrls] = useState<Set<string>>(() => new Set());
  const lightboxTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [selectedSpinId, setSelectedSpinId] = useState<number | null>(null);
  const [autoOpenedPostId, setAutoOpenedPostId] = useState<number | null>(null);
  const [feedScale, setFeedScale] = useState<NewsFeedScale>(() => loadSavedNewsFeedScale());
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [storiesQueue, setStoriesQueue] = useState<NewsStoryItem[]>([]);
  const [storiesSeenPostIds, setStoriesSeenPostIds] = useState<Set<number>>(() =>
    loadStoriesSeenPostIds(user?.id)
  );

  const revealCensoredImage = useCallback((url: string) => {
    setRevealedCensoredUrls((prev) => {
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const hideCensoredImage = useCallback((url: string) => {
    setRevealedCensoredUrls((prev) => {
      const next = new Set(prev);
      next.delete(url);
      return next;
    });
  }, []);

  const handleSelectFeedScale = useCallback((nextScale: NewsFeedScale) => {
    setFeedScale(nextScale);
    saveNewsFeedScale(nextScale);
  }, []);

  const paramPostIdRaw = searchParams.get('post');
  const paramPostId =
    paramPostIdRaw && /^\d+$/.test(paramPostIdRaw) ? Number(paramPostIdRaw) : null;
  const [pinnedDeepLinkPostId, setPinnedDeepLinkPostId] = useState<number | null>(
    () => paramPostId
  );

  useEffect(() => {
    if (paramPostId) {
      setPinnedDeepLinkPostId(paramPostId);
    }
  }, [paramPostId]);

  const activeDeepLinkPostId = paramPostId ?? pinnedDeepLinkPostId;

  useBodyScrollLock(Boolean(lightbox || storiesOpen));

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightbox(null);
      } else if (event.key === 'ArrowRight' && lightbox.images.length > 1) {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
        );
      } else if (event.key === 'ArrowLeft' && lightbox.images.length > 1) {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }
            : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const newsSettingsQuery = useQuery({
    queryKey: ['news-settings'],
    queryFn: api.getNewsSettings,
  });

  const maxImagesPerPost = newsSettingsQuery.data?.max_images_per_post ?? DEFAULT_MAX_IMAGES;
  const coinsPerLike = newsSettingsQuery.data?.coins_per_like ?? 1;

  const newsQuery = useInfiniteQuery({
    queryKey: ['news-posts'],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => api.listNewsPosts(NEWS_PAGE_SIZE, pageParam),
    getNextPageParam: (lastPage) => {
      if (lastPage.length < NEWS_PAGE_SIZE) return undefined;
      let minRegularId: number | null = null;
      for (const post of lastPage) {
        if (!post.is_pinned && (minRegularId === null || post.id < minRegularId)) {
          minRegularId = post.id;
        }
      }
      return minRegularId ?? undefined;
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const feedPosts = useMemo<NewsPostDTO[]>(() => {
    const pages = newsQuery.data?.pages;
    if (!pages || pages.length === 0) return [];
    const seen = new Set<number>();
    const merged: NewsPostDTO[] = [];
    for (const page of pages) {
      for (const post of page) {
        if (!seen.has(post.id)) {
          seen.add(post.id);
          merged.push(post);
        }
      }
    }
    return merged;
  }, [newsQuery.data]);

  const updateFeedPostCache = useCallback(
    (updater: (post: NewsPostDTO) => NewsPostDTO, targetPostIds?: number[]) => {
      queryClient.setQueryData<InfiniteData<NewsPostDTO[]>>(['news-posts'], (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pages: prev.pages.map((page) => page.map(updater)),
        };
      });
      if (targetPostIds && targetPostIds.length > 0) {
        for (const id of targetPostIds) {
          queryClient.setQueryData<NewsPostDTO>(['news-post', id], (prev) =>
            prev ? updater(prev) : prev
          );
        }
      } else if (activeDeepLinkPostId) {
        queryClient.setQueryData<NewsPostDTO>(['news-post', activeDeepLinkPostId], (prev) =>
          prev ? updater(prev) : prev
        );
      }
    },
    [activeDeepLinkPostId, queryClient]
  );

  const winnersQuery = useQuery({
    queryKey: ['winners'],
    queryFn: api.listWinners,
  });

  const newsUnreadQuery = useQuery({
    queryKey: ['news-unread', user?.id ?? null],
    queryFn: api.getNewsUnreadStatus,
    enabled: Boolean(user),
  });

  const siteNotificationsQuery = useQuery({
    queryKey: ['site-notifications', user?.id ?? null],
    queryFn: api.getNotifications,
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const unreadCommentPostIds = useMemo(
    () => new Set(siteNotificationsQuery.data?.news_comment_notification?.unread_post_ids ?? []),
    [siteNotificationsQuery.data?.news_comment_notification?.unread_post_ids]
  );

  const markPostCommentNotificationsSeen = useCallback(
    (postId?: number) => {
      if (!user) return;
      api
        .markNewsCommentsNotificationSeen(postId)
        .then((updated) => {
          queryClient.setQueryData(['site-notifications', user.id], updated);
        })
        .catch(() => {
          // ignore transient network errors
        });
    },
    [queryClient, user]
  );

  const isDeepLinkMissingFromFeed = Boolean(
    activeDeepLinkPostId &&
      newsQuery.data &&
      !feedPosts.some((p) => p.id === activeDeepLinkPostId)
  );

  const deepLinkPostQuery = useQuery({
    queryKey: ['news-post', activeDeepLinkPostId],
    queryFn: () => api.getNewsPost(activeDeepLinkPostId!),
    enabled: isDeepLinkMissingFromFeed,
    retry: false,
  });

  // When arriving from a comment notification link (/news?post=<id>), open that post's comments,
  // scroll straight to it, and mark its comment notifications as seen.
  useEffect(() => {
    if (!paramPostId) return;
    if (feedTab !== 'posts') {
      setFeedTab('posts');
    }
    setAutoOpenedPostId(paramPostId);
    if (user) {
      markPostCommentNotificationsSeen(paramPostId);
      void queryClient.invalidateQueries({ queryKey: ['news-post-comments', paramPostId] });
    }
  }, [paramPostId, user?.id]);

  useEffect(() => {
    if (!paramPostId || feedTab !== 'posts' || !newsQuery.data) return;
    const targetExists =
      feedPosts.some((p) => p.id === paramPostId) ||
      deepLinkPostQuery.data?.id === paramPostId;
    if (!targetExists) return;

    const timer = window.setTimeout(() => {
      const el = document.getElementById(`news-post-${paramPostId}`);
      if (el) {
        el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
      }
      const next = new URLSearchParams(searchParams);
      if (next.has('post')) {
        next.delete('post');
        setSearchParams(next, { replace: true });
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [paramPostId, feedTab, newsQuery.data, feedPosts, deepLinkPostQuery.data, prefersReducedMotion]);

  const unreadPostsCount = newsUnreadQuery.data?.unread_count ?? 0;
  const hasUnreadPosts = Boolean(newsUnreadQuery.data?.has_unread);
  const markedPostIdsRef = useRef<Set<number>>(new Set());
  const initialUnreadCapturedRef = useRef(false);
  const [sessionUnreadPostIds, setSessionUnreadPostIds] = useState<Set<number>>(() => new Set());

  const markAllReadMutation = useMutation({
    mutationFn: () => api.markAllNewsPostsViewed(),
    onSuccess: (res) => {
      if (user) {
        queryClient.setQueryData(['news-unread', user.id], (prev: NewsUnreadStatusDTO | undefined) =>
          prev
            ? { ...prev, unread_count: res.unread_count, has_unread: res.has_unread }
            : { unread_count: res.unread_count, has_unread: res.has_unread, total_posts_count: 0 }
        );
      }
      initialUnreadCapturedRef.current = true;
      setSessionUnreadPostIds(new Set());
      setStoriesSeenPostIds((prev) => {
        const next = new Set(prev);
        for (const post of feedPosts) {
          next.add(post.id);
        }
        saveStoriesSeenPostIds(user?.id, next);
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ['news-unread'] });
      void queryClient.invalidateQueries({ queryKey: ['news-posts'] });
      if (activeDeepLinkPostId) {
        void queryClient.invalidateQueries({ queryKey: ['news-post', activeDeepLinkPostId] });
      }
      notify('Все публикации отмечены прочитанными.', 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось отметить публикации прочитанными.',
        'error'
      );
    },
  });

  useEffect(() => {
    markedPostIdsRef.current.clear();
    initialUnreadCapturedRef.current = false;
    setSessionUnreadPostIds(new Set());
    setStoriesSeenPostIds(loadStoriesSeenPostIds(user?.id));
    setStoriesOpen(false);
    setStoriesQueue([]);
  }, [user?.id]);

  useEffect(() => {
    if (feedTab === 'posts' && hasUnreadPosts && !newsQuery.isFetching) {
      void newsQuery.refetch();
    }
  }, [feedTab, hasUnreadPosts]);

  const markViewsMutation = useMutation({
    mutationFn: async (postIds: number[]) => {
      const mergedViews: Record<number, { views_count: number; viewer_usernames: string[] }> = {};
      let latestUnreadCount = 0;
      let latestHasUnread = false;

      for (let i = 0; i < postIds.length; i += 100) {
        const chunk = postIds.slice(i, i + 100);
        const res = await api.markNewsPostsViewed(chunk);
        latestUnreadCount = res.unread_count;
        latestHasUnread = res.has_unread;
        Object.assign(mergedViews, res.views_by_post);
      }

      return {
        unread_count: latestUnreadCount,
        has_unread: latestHasUnread,
        views_by_post: mergedViews,
      };
    },
    onSuccess: (res) => {
      queryClient.setQueryData<{
        unread_count: number;
        has_unread: boolean;
        total_posts_count?: number;
      }>(['news-unread', user?.id ?? null], (prev) => ({
        unread_count: res.unread_count,
        has_unread: res.has_unread,
        total_posts_count: prev?.total_posts_count,
      }));
      const updatedIds = Object.keys(res.views_by_post).map(Number);
      if (updatedIds.length > 0) {
        updateFeedPostCache((p) => {
          const updatedViews = res.views_by_post[p.id];
          if (!updatedViews) return p;
          return {
            ...p,
            views_count: updatedViews.views_count,
            viewer_usernames: updatedViews.viewer_usernames,
          };
        }, updatedIds);
      }
    },
    onError: (_err, postIds) => {
      for (const id of postIds) {
        markedPostIdsRef.current.delete(id);
      }
    },
  });

  useEffect(() => {
    if (!user || feedTab !== 'posts') {
      return;
    }

    const visiblePosts: NewsPostDTO[] =
      deepLinkPostQuery.data && !feedPosts.some((p) => p.id === deepLinkPostQuery.data!.id)
        ? [...feedPosts, deepLinkPostQuery.data]
        : feedPosts;

    if (visiblePosts.length === 0) {
      return;
    }

    const unseenIds: number[] = [];
    const initialUnreadForDivider: number[] = [];
    const captureInitialDivider = !initialUnreadCapturedRef.current && feedPosts.length > 0;

    for (const post of visiblePosts) {
      if (
        !post.viewer_usernames.includes(user.username) &&
        !markedPostIdsRef.current.has(post.id)
      ) {
        unseenIds.push(post.id);
        if (captureInitialDivider && post.author_id !== user.id) {
          initialUnreadForDivider.push(post.id);
        }
      }
    }

    if (captureInitialDivider) {
      initialUnreadCapturedRef.current = true;
      if (initialUnreadForDivider.length > 0) {
        setSessionUnreadPostIds(new Set(initialUnreadForDivider));
      }
    }

    if (unseenIds.length === 0) return;

    for (const id of unseenIds) {
      markedPostIdsRef.current.add(id);
    }
    markViewsMutation.mutate(unseenIds);
  }, [feedTab, feedPosts, deepLinkPostQuery.data, user]);

  const createMutation = useMutation({
    mutationFn: api.createNewsPost,
    onSuccess: () => {
      notify('Новость опубликована.', 'success');
      setComposerOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['news-posts'] });
      void queryClient.invalidateQueries({ queryKey: ['news-unread'] });
    },
    onError: (err) =>
      notify(err instanceof ApiError ? err.detail : 'Не удалось опубликовать новость.', 'error'),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      postId,
      payload,
    }: {
      postId: number;
      payload: {
        title?: string;
        body?: string;
        image_urls?: string[];
        censored_image_urls?: string[];
        is_pinned?: boolean;
      };
    }) => api.updateNewsPost(postId, payload),
    onSuccess: (updated) => {
      notify('Публикация обновлена.', 'success');
      setEditingPostId(null);
      updateFeedPostCache((p) => (p.id === updated.id ? updated : p), [updated.id]);
      void queryClient.invalidateQueries({ queryKey: ['news-posts'] });
      void queryClient.invalidateQueries({ queryKey: ['news-post', updated.id] });
    },
    onError: (err) =>
      notify(err instanceof ApiError ? err.detail : 'Не удалось обновить публикацию.', 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteNewsPost,
    onSuccess: (_res, deletedPostId) => {
      notify('Публикация удалена.', 'info');
      setConfirmDeleteId(null);
      setPinnedDeepLinkPostId((prev) => (prev === deletedPostId ? null : prev));
      queryClient.removeQueries({ queryKey: ['news-post', deletedPostId] });
      void queryClient.invalidateQueries({ queryKey: ['news-posts'] });
      void queryClient.invalidateQueries({ queryKey: ['news-unread'] });
    },
    onError: (err) =>
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить публикацию.', 'error'),
  });

  const likeMutation = useMutation({
    mutationFn: api.toggleNewsPostLike,
    onSuccess: (res) => {
      updateFeedPostCache((p) => (p.id === res.post.id ? res.post : p), [res.post.id]);
      if (res.coins_awarded > 0) {
        notify(
          `Лайк поставлен! Автору начислено +${res.coins_awarded} Е.`,
          'success'
        );
      }
    },
    onError: (err) =>
      notify(err instanceof ApiError ? err.detail : 'Не удалось обновить лайк.', 'error'),
  });

  const collapseMutation = useMutation({
    mutationFn: ({ postId, collapsed }: { postId: number; collapsed: boolean }) =>
      api.setNewsPostCollapsed(postId, collapsed),
    onMutate: async ({ postId, collapsed }) => {
      await queryClient.cancelQueries({ queryKey: ['news-posts'] });
      await queryClient.cancelQueries({ queryKey: ['news-post', postId] });
      const previousFeed = queryClient.getQueryData<InfiniteData<NewsPostDTO[]>>(['news-posts']);
      const previousSingle = queryClient.getQueryData<NewsPostDTO>(['news-post', postId]);
      updateFeedPostCache(
        (p) => (p.id === postId ? { ...p, collapsed_by_me: collapsed } : p),
        [postId]
      );
      return { previousFeed, previousSingle, postId };
    },
    onError: (err, _vars, context) => {
      if (context?.previousFeed) {
        queryClient.setQueryData(['news-posts'], context.previousFeed);
      }
      if (context?.previousSingle !== undefined) {
        queryClient.setQueryData(['news-post', context.postId], context.previousSingle);
      }
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить состояние поста.',
        'error'
      );
    },
    onSuccess: (res) => {
      updateFeedPostCache(
        (p) => (p.id === res.post_id ? { ...p, collapsed_by_me: res.collapsed } : p),
        [res.post_id]
      );
    },
  });

  const returnToLotsMutation = useMutation({
    mutationFn: ({ titleId, category }: { titleId: number; category: TitleCategory }) =>
      api.returnWinnerToLots(titleId, category),
    onSuccess: (created) => {
      notify(
        `«${created.catalog_item.title.name}» возвращён в лоты (${CATEGORY_LABELS[created.catalog_item.category]}) с 0 е-баллов.`,
        'success'
      );
      void queryClient.invalidateQueries({ queryKey: ['winners'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['site-titles'] });
      void queryClient.invalidateQueries({ queryKey: ['requests'] });
      void queryClient.invalidateQueries({ queryKey: ['current-auction'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['watched'] });
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось вернуть тайтл в лоты.',
        'error'
      );
    },
  });

  // Stable historical win numbers (#1 = first win ever, #N = most recent win)
  const indexedWinners = useMemo<TimelineWinnerEntry[]>(() => {
    const raw = winnersQuery.data ?? [];
    const total = raw.length;
    return raw.map((winner, idx) => {
      const date = parseUtcDate(winner.won_at);
      return {
        winner,
        winNumber: total - idx,
        date,
        formattedDate: formatFullDate(date),
        formattedTime: formatTime(date),
        isLatest: idx === 0,
      };
    });
  }, [winnersQuery.data]);

  const indexedPosts = useMemo<TimelineNewsPostEntry[]>(() => {
    const extra =
      deepLinkPostQuery.data && !feedPosts.some((p) => p.id === deepLinkPostQuery.data!.id)
        ? [...feedPosts, deepLinkPostQuery.data]
        : feedPosts;
    return extra.map((post) => {
      const date = parseUtcDate(post.created_at);
      return {
        post,
        date,
        formattedDate: formatFullDate(date),
        formattedShortDate: formatShortDate(date),
        formattedTime: formatTime(date),
      };
    });
  }, [feedPosts, deepLinkPostQuery.data]);

  const { pinnedPosts, regularPosts, sortedPosts } = useMemo(() => {
    const pinned: TimelineNewsPostEntry[] = [];
    const regular: TimelineNewsPostEntry[] = [];
    for (const entry of indexedPosts) {
      if (entry.post.is_pinned) {
        pinned.push(entry);
      } else {
        regular.push(entry);
      }
    }
    pinned.sort((a, b) => b.date.getTime() - a.date.getTime() || b.post.id - a.post.id);
    regular.sort((a, b) => b.date.getTime() - a.date.getTime() || b.post.id - a.post.id);
    return {
      pinnedPosts: pinned,
      regularPosts: regular,
      sortedPosts: [...pinned, ...regular],
    };
  }, [indexedPosts]);

  const feedSegments = useMemo(
    () => buildNewsFeedSegments(pinnedPosts, regularPosts, sessionUnreadPostIds),
    [pinnedPosts, regularPosts, sessionUnreadPostIds]
  );

  const liveEntryById = useMemo(
    () => new Map(indexedPosts.map((entry) => [entry.post.id, entry])),
    [indexedPosts]
  );

  const upcomingStoriesQueue = useMemo(
    () =>
      buildNewsStoriesQueue(
        pinnedPosts,
        regularPosts,
        sessionUnreadPostIds,
        user?.username,
        storiesSeenPostIds
      ),
    [pinnedPosts, regularPosts, sessionUnreadPostIds, user?.username, storiesSeenPostIds]
  );

  const unseenStoriesCount = useMemo(
    () => upcomingStoriesQueue.filter((item) => item.isUnseen).length,
    [upcomingStoriesQueue]
  );

  const handleOpenStories = useCallback(() => {
    if (upcomingStoriesQueue.length === 0) return;
    setStoriesQueue(upcomingStoriesQueue);
    setStoriesOpen(true);
  }, [upcomingStoriesQueue]);

  // Append newly paginated regular posts to the active Stories session without disturbing current order
  useEffect(() => {
    if (!storiesOpen) return;
    setStoriesQueue((prev) => {
      const existingIds = new Set(prev.map((item) => item.entry.post.id));
      const additions: NewsStoryItem[] = [];
      for (const entry of regularPosts) {
        if (existingIds.has(entry.post.id)) continue;
        existingIds.add(entry.post.id);
        const isUnseen =
          sessionUnreadPostIds.has(entry.post.id) ||
          (Boolean(user?.username) && !entry.post.viewer_usernames.includes(user!.username));
        additions.push({
          entry,
          section: 'feed',
          isUnseen,
        });
      }
      if (additions.length === 0) return prev;
      return [...prev, ...additions];
    });
  }, [storiesOpen, regularPosts, sessionUnreadPostIds, user?.username]);

  const handleStoryViewed = useCallback(
    (postId: number) => {
      setStoriesSeenPostIds((prev) => {
        if (prev.has(postId)) return prev;
        const next = new Set(prev);
        next.add(postId);
        saveStoriesSeenPostIds(user?.id, next);
        return next;
      });
      if (user && !markedPostIdsRef.current.has(postId)) {
        markedPostIdsRef.current.add(postId);
        markViewsMutation.mutate([postId]);
      }
    },
    [user, markViewsMutation]
  );

  const handleJumpToPostFromStories = useCallback(
    (postId: number) => {
      setStoriesOpen(false);
      window.setTimeout(() => {
        const el = document.getElementById(`news-post-${postId}`);
        if (el) {
          el.scrollIntoView({
            behavior: prefersReducedMotion ? 'auto' : 'smooth',
            block: 'center',
          });
        }
      }, 60);
    },
    [prefersReducedMotion]
  );

  const unreadDividerInfo = useMemo(() => {
    const dividerIndex = feedSegments.findIndex((seg) => seg.type === 'unread-divider');
    if (dividerIndex < 0) return null;
    const seg = feedSegments[dividerIndex];
    let firstReadPostId: number | null = null;
    for (let i = dividerIndex + 1; i < feedSegments.length; i += 1) {
      const next = feedSegments[i];
      if (next.type === 'posts' && next.entries.length > 0) {
        firstReadPostId = next.entries[0].post.id;
        break;
      }
    }
    return {
      unreadCount: seg.type === 'unread-divider' ? seg.unreadCount : 0,
      firstReadPostId,
    };
  }, [feedSegments]);

  const lastReadTargetPostId = useMemo(() => {
    if (unreadDividerInfo?.firstReadPostId) {
      return unreadDividerInfo.firstReadPostId;
    }
    if (!user) return null;
    const firstReadRegular = regularPosts.find((entry) =>
      entry.post.viewer_usernames.includes(user.username)
    );
    return firstReadRegular?.post.id ?? null;
  }, [unreadDividerInfo, regularPosts, user]);

  const handleScrollToLastRead = useCallback(() => {
    const targetEl = unreadDividerInfo
      ? document.getElementById('news-unread-divider')
      : lastReadTargetPostId !== null
        ? document.getElementById(`news-post-${lastReadTargetPostId}`)
        : null;
    if (!targetEl) return;
    const headerOffset = 88;
    const top = Math.max(0, targetEl.getBoundingClientRect().top + window.scrollY - headerOffset);
    window.scrollTo({
      top,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [unreadDividerInfo, lastReadTargetPostId, prefersReducedMotion]);

  const winnerChapters = useMemo<WinnerTimelineChapter[]>(() => {
    const sorted = [...indexedWinners].sort((a, b) => b.date.getTime() - a.date.getTime());
    const groups: WinnerTimelineChapter[] = [];
    for (const entry of sorted) {
      const year = entry.date.getFullYear();
      const month = String(entry.date.getMonth() + 1).padStart(2, '0');
      const key = `${year}-${month}`;
      const existing = groups[groups.length - 1];
      if (existing && existing.key === key) {
        existing.items.push(entry);
      } else {
        groups.push({
          key,
          label: formatChapterLabel(entry.date),
          items: [entry],
        });
      }
    }
    return groups;
  }, [indexedWinners]);

  const selectedWinnerEntry = useMemo(
    () => indexedWinners.find((item) => item.winner.spin_id === selectedSpinId) ?? null,
    [indexedWinners, selectedSpinId]
  );

  const totalPosts = Math.max(
    newsUnreadQuery.data?.total_posts_count ?? 0,
    indexedPosts.length
  );
  const totalWinners = indexedWinners.length;
  const totalAll = totalPosts + totalWinners;

  const scrollToChapter = (chapterKey: string) => {
    const el = document.getElementById(`news-chapter-${chapterKey}`);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  return (
    <>
      {/* Full-viewport atmospheric backdrop taken from the Winners page */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden bg-[#0B0B0E]"
      >
        <img
          src={WINNERS_PAGE_BG_URL}
          alt=""
          className="w-full h-full object-contain object-center opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/65 via-[#0B0B0E]/45 to-[#0B0B0E]/88" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_22%,rgba(11,11,14,0.8)_100%)]" />
      </div>

      <div className="relative z-10 space-y-8 pb-10">
        {/* Editorial Chronicle Header */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
          className="flex flex-col gap-5 border-b border-white/[0.08] pb-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E] mb-1.5">
                <span>Клубная хроника</span>
                {isAdmin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <Link
                      to="/admin"
                      className="text-[#D4A853] hover:text-[#E5BC6B] transition-colors"
                    >
                      Назначить авторов в Админке
                    </Link>
                  </>
                )}
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
                Лента новостей
              </h1>
              <p className="mt-2 text-sm text-[#9A968E] max-w-2xl leading-relaxed">
                Публикации пользователей клуба и хроника победителей колеса аукциона. Любого
                победителя можно вернуть в активные лоты с 0 е-баллов.
              </p>
            </div>

            {canPublish && !composerOpen && (
              <button
                type="button"
                onClick={handleRequestOpenComposer}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Написать пост</span>
              </button>
            )}
          </div>

          <div className="w-full pt-4 border-t border-white/[0.08]">
            <div className="w-full grid grid-cols-3 items-center">
              <div className="text-center px-3">
                <p className="text-xs text-[#9A968E]">Всего в ленте</p>
                <p className="mt-0.5 text-xl font-mono font-semibold tabular-nums text-[#F5F3EE]">
                  {totalAll}
                </p>
              </div>
              <div className="text-center px-3 border-l border-white/[0.08]">
                <p className="text-xs text-[#9A968E]">Публикаций</p>
                <p className="mt-0.5 text-xl font-mono font-semibold tabular-nums text-[#F5F3EE]">
                  {totalPosts}
                </p>
              </div>
              <div className="text-center px-3 border-l border-white/[0.08]">
                <p className="text-xs text-[#9A968E]">Побед на колесе</p>
                <p className="mt-0.5 text-xl font-mono font-semibold tabular-nums text-[#D4A853]">
                  {totalWinners}
                </p>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Inline Post Composer */}
        {canPublish && composerOpen && (
          <div className="max-w-3xl mx-auto">
            <NewsEditorForm
              mode="create"
              maxImages={maxImagesPerPost}
              isAdmin={Boolean(isAdmin)}
              isSubmitting={createMutation.isPending}
              onCancel={() => setComposerOpen(false)}
              onSubmit={(payload) => createMutation.mutate(payload)}
            />
          </div>
        )}

        {/* Feed Section Switcher & Winners Chapter Quick-Jump Rail */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.06, ease: EASE_OUT_EXPO }}
          className="space-y-3.5"
        >
          <div
            className={`${
              feedTab === 'posts' && feedScale !== 'compact' ? 'max-w-3xl' : 'max-w-5xl'
            } mx-auto flex flex-wrap items-center justify-center gap-2.5`}
          >
            <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#141419]/40 backdrop-blur-md border border-white/15 shrink-0">
              <div
                role="tablist"
                aria-label="Раздел ленты новостей"
                className="inline-flex items-center"
              >
                {FEED_TAB_OPTIONS.map((opt) => {
                  const active = feedTab === opt.value;
                  const count = opt.value === 'posts' ? totalPosts : totalWinners;
                  const showTabDot = opt.value === 'posts' && !active && hasUnreadPosts;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFeedTab(opt.value)}
                      className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                          : showTabDot
                            ? 'text-[#F5F3EE] ring-1 ring-[#D4A853]/70 bg-[#D4A853]/10'
                            : 'text-[#9A968E] hover:text-[#F5F3EE]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          active ? 'text-[#0B0B0E]/80' : 'text-[#68655F]'
                        }`}
                      >
                        {count}
                      </span>
                      {showTabDot && (
                        <span
                          aria-label="Есть непрочитанные посты"
                          className="w-2 h-2 rounded-full bg-[#FB7185] shadow-[0_0_8px_rgba(251,113,133,0.85)] shrink-0"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <span aria-hidden="true" className="mx-1 h-4 w-px bg-white/12 shrink-0" />

              <button
                type="button"
                aria-expanded={settingsTabOpen}
                aria-controls="news-feed-settings-panel"
                onClick={() => setSettingsTabOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  settingsTabOpen
                    ? 'bg-[#D4A853]/18 text-[#E5BC6B] ring-1 ring-[#D4A853]/50 font-semibold'
                    : 'text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>Настройки</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    settingsTabOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {feedTab === 'posts' && upcomingStoriesQueue.length > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1 h-4 w-px bg-white/12 shrink-0" />
                  <button
                    type="button"
                    onClick={handleOpenStories}
                    title="Смотреть посты в формате Stories"
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold text-white transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110 active:scale-[0.98] ${
                      unseenStoriesCount > 0
                        ? 'bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#F59E0B] ring-1 ring-[#FDA4AF]/70 shadow-[0_0_18px_rgba(244,63,94,0.48)]'
                        : 'bg-gradient-to-r from-[#BE123C]/90 via-[#E11D48]/85 to-[#D97706]/90 ring-1 ring-[#FB7185]/50 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                    <span>Stories</span>
                    {unseenStoriesCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-black/25 font-mono text-[11px] font-bold leading-none tabular-nums text-white">
                        {unseenStoriesCount}
                      </span>
                    )}
                  </button>
                </>
              )}
            </div>

            {feedTab === 'posts' && user && unreadPostsCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={markAllReadMutation.isPending}
                  onClick={() => markAllReadMutation.mutate()}
                  title="Отметить все новости прочитанными"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4A853]/40 bg-[#141419]/50 backdrop-blur-md text-xs font-medium text-[#D4A853] hover:bg-[#D4A853]/15 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {markAllReadMutation.isPending
                      ? 'Сохраняем...'
                      : `Прочитать все (${unreadPostsCount})`}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Collapsible Settings Tab Panel: Feed Scale + Snezhok/Ugolyok Toggles */}
          <AnimatePresence initial={false}>
            {settingsTabOpen && (
              <motion.div
                id="news-feed-settings-panel"
                initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className={`${
                  feedTab === 'posts' && feedScale !== 'compact' ? 'max-w-3xl' : 'max-w-5xl'
                } mx-auto rounded-xl border border-white/15 bg-[#141419]/60 backdrop-blur-md px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_10px_28px_rgba(0,0,0,0.42)]`}
              >
                {/* Feed scale switcher */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A968E] whitespace-nowrap shrink-0">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                    <span>На экране:</span>
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Масштаб ленты новостей"
                    className="inline-flex items-center p-1 rounded-lg bg-[#0B0B0E]/65 border border-white/12 shrink-0"
                  >
                    {NEWS_FEED_SCALE_OPTIONS.map((opt) => {
                      const active = feedScale === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          title={opt.description}
                          onClick={() => handleSelectFeedScale(opt.value)}
                          className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                              : 'text-[#9A968E] hover:text-[#F5F3EE]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Snezhok & Ugolyok on/off switches */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A968E] whitespace-nowrap shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                    <span>Спутницы:</span>
                  </span>

                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 select-none cursor-pointer">
                      <span
                        className={`text-xs font-medium whitespace-nowrap ${
                          isSnezhokOn ? 'text-[#F5F3EE]' : 'text-[#9A968E]'
                        }`}
                      >
                        Снежок
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isSnezhokOn}
                        aria-label="Включить или отключить Снежка"
                        onClick={() => updateMascotToggles(!isSnezhokOn, isUgolyokOn)}
                        className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer ${
                          isSnezhokOn
                            ? 'border-[#D4A853] bg-[#D4A853]/85'
                            : 'border-white/15 bg-[#0B0B0E]/70'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                            isSnezhokOn
                              ? 'translate-x-5 bg-[#0B0B0E]'
                              : 'translate-x-1 bg-[#9A968E]'
                          }`}
                        />
                      </button>
                    </label>

                    <label
                      className={`inline-flex items-center gap-2 select-none ${
                        isUgolyokToggleLocked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                      title={
                        isUgolyokToggleLocked
                          ? 'Откройте Уголька в Элдории, чтобы включить её'
                          : 'Включить или отключить Уголька'
                      }
                    >
                      <span
                        className={`text-xs font-medium whitespace-nowrap ${
                          isUgolyokOn && !isUgolyokToggleLocked
                            ? 'text-[#F5F3EE]'
                            : 'text-[#9A968E]'
                        }`}
                      >
                        Уголёк
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isUgolyokOn && !isUgolyokToggleLocked}
                        aria-label="Включить или отключить Уголька"
                        disabled={isUgolyokToggleLocked}
                        onClick={() => updateMascotToggles(isSnezhokOn, !isUgolyokOn)}
                        className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:cursor-not-allowed ${
                          isUgolyokOn && !isUgolyokToggleLocked
                            ? 'border-[#D4A853] bg-[#D4A853]/85'
                            : 'border-white/15 bg-[#0B0B0E]/70'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                            isUgolyokOn && !isUgolyokToggleLocked
                              ? 'translate-x-5 bg-[#0B0B0E]'
                              : 'translate-x-1 bg-[#9A968E]'
                          }`}
                        />
                      </button>
                    </label>
                  </div>

                  {!globalMascotsEnabled && (
                    <span className="text-[11px] text-[#D4A853]/85">
                      Отключено администратором
                    </span>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Chapter Quick-Jump Rail for Winners */}
          {feedTab === 'winners' && winnerChapters.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="inline-flex items-center gap-1.5 text-xs text-[#68655F] whitespace-nowrap shrink-0">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>Периоды:</span>
              </span>
              <div className="flex items-center gap-1.5">
                {winnerChapters.map((chapter) => (
                  <button
                    key={chapter.key}
                    type="button"
                    onClick={() => scrollToChapter(chapter.key)}
                    className="px-2.5 py-1 rounded-md border border-white/15 bg-[#141419]/35 backdrop-blur-md text-xs text-[#9A968E] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {chapter.label}{' '}
                    <span className="font-mono tabular-nums text-[#68655F]">
                      ({chapter.items.length})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.div>

        {/* Active Tab Content */}
        {feedTab === 'posts' ? (
          newsQuery.isLoading ? (
            <div className="max-w-3xl mx-auto space-y-5 py-2">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-48 rounded-xl bg-[#141419]/30 backdrop-blur-md animate-pulse border border-white/15"
                />
              ))}
            </div>
          ) : newsQuery.isError ? (
            <div className="max-w-3xl mx-auto p-6 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 text-sm text-[#FCA5A5] text-center space-y-3">
              <p>Не удалось загрузить посты пользователей. Обновите страницу.</p>
              <button
                type="button"
                onClick={() => void newsQuery.refetch()}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] cursor-pointer"
              >
                Повторить
              </button>
            </div>
          ) : sortedPosts.length === 0 ? (
            <div
              data-mascot-news-posts-container="true"
              className="max-w-3xl mx-auto p-12 rounded-xl border border-white/15 bg-[#141419]/35 backdrop-blur-md text-center space-y-3"
            >
              <Newspaper className="w-8 h-8 text-[#D4A853]/70 mx-auto" />
              <p className="font-display text-xl text-[#F5F3EE]">Постов пока нет</p>
              <p className="text-sm text-[#9A968E] max-w-md mx-auto">
                {canPublish
                  ? 'Напишите первый пост — он появится здесь для всех участников клуба.'
                  : 'Скоро здесь появятся публикации от авторов клуба.'}
              </p>
              {canPublish && !composerOpen && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleRequestOpenComposer}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Написать первый пост</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div
              data-mascot-news-posts-container="true"
              className={`${
                feedScale === 'compact' ? 'max-w-5xl space-y-4' : 'max-w-3xl space-y-4'
              } mx-auto`}
            >
              {feedSegments.map((segment) => {
                if (segment.type === 'date-divider') {
                  return (
                    <div
                      key={segment.key}
                      role="separator"
                      aria-label={`Публикации за ${segment.label}`}
                      className="flex items-center gap-3 pt-2 pb-0.5 select-none"
                    >
                      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-white/15 to-white/15" />
                      <time
                        dateTime={segment.dayKey}
                        className="text-xs font-medium text-[#9A968E] tracking-wide whitespace-nowrap shrink-0"
                      >
                        {segment.label}
                      </time>
                      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-white/15 to-white/15" />
                    </div>
                  );
                }

                if (segment.type === 'unread-divider') {
                  return (
                    <div
                      id="news-unread-divider"
                      key={segment.key}
                      role="separator"
                      aria-label="Новые посты выше, ранее просмотренные ниже"
                      className="scroll-mt-24 flex items-center gap-3 py-2 select-none"
                    >
                      <div className="h-[1.5px] flex-1 bg-gradient-to-r from-transparent via-[#D4A853]/75 to-[#D4A853]/75" />
                      <div className="flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0">
                        <span className="text-[#D4A853] font-semibold">
                          Новые посты выше
                        </span>
                        <span aria-hidden="true" className="text-[#68655F]">
                          ·
                        </span>
                        <span className="text-[#9A968E]">Просмотренные ниже</span>
                      </div>
                      <div className="h-[1.5px] flex-1 bg-gradient-to-l from-transparent via-[#D4A853]/75 to-[#D4A853]/75" />
                    </div>
                  );
                }

                const chunkContainerClass =
                  feedScale === 'compact'
                    ? 'grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start'
                    : feedScale === 'medium'
                      ? 'space-y-3.5'
                      : 'space-y-5';

                return (
                  <div key={segment.key} className={chunkContainerClass}>
                    {segment.entries.map((entry) => {
                      const post = entry.post;
                      if (editingPostId === post.id) {
                        return (
                          <div
                            key={`post-${post.id}`}
                            className={feedScale === 'compact' ? 'md:col-span-2' : undefined}
                          >
                            <NewsEditorForm
                              mode="edit"
                              maxImages={maxImagesPerPost}
                              initialTitle={post.title}
                              initialBody={post.body}
                              initialImages={post.image_urls}
                              initialCensoredImages={post.censored_image_urls ?? []}
                              initialPinned={post.is_pinned}
                              isAdmin={Boolean(isAdmin)}
                              isSubmitting={updateMutation.isPending}
                              onCancel={() => setEditingPostId(null)}
                              onSubmit={(payload) =>
                                updateMutation.mutate({ postId: post.id, payload })
                              }
                            />
                          </div>
                        );
                      }

                      const isOwnPost = user?.id !== undefined && post.author_id === user.id;
                      const canEdit = Boolean(isAdmin || (isOwnPost && canPublish));
                      const canDelete = Boolean(isAdmin || isOwnPost);

                      return (
                        <NewsPostTimelineCard
                          key={`post-${post.id}`}
                          entry={entry}
                          scale={feedScale}
                          isUnread={sessionUnreadPostIds.has(post.id)}
                          isAdmin={Boolean(isAdmin)}
                          isOwnPost={isOwnPost}
                          canEdit={canEdit}
                          canDelete={canDelete}
                          coinsPerLike={coinsPerLike}
                          isLiking={
                            likeMutation.isPending && likeMutation.variables === post.id
                          }
                          isConfirmingDelete={confirmDeleteId === post.id}
                          isUpdating={updateMutation.isPending}
                          isDeleting={deleteMutation.isPending}
                          isTogglingCollapse={
                            collapseMutation.isPending &&
                            collapseMutation.variables?.postId === post.id
                          }
                          hasUnreadCommentNotif={unreadCommentPostIds.has(post.id)}
                          forceOpenComments={autoOpenedPostId === post.id}
                          onDeepLinkExpanded={(targetPostId) =>
                            setAutoOpenedPostId((prev) => (prev === targetPostId ? null : prev))
                          }
                          onCommentsOpened={(targetPostId) => {
                            if (unreadCommentPostIds.has(targetPostId)) {
                              markPostCommentNotificationsSeen(targetPostId);
                            }
                          }}
                          onToggleLike={(postId) => likeMutation.mutate(postId)}
                          onTogglePin={(target) =>
                            updateMutation.mutate({
                              postId: target.id,
                              payload: { is_pinned: !target.is_pinned },
                            })
                          }
                          onToggleCollapse={(target) => {
                            setAutoOpenedPostId((prev) => (prev === target.id ? null : prev));
                            collapseMutation.mutate({
                              postId: target.id,
                              collapsed: !target.collapsed_by_me,
                            });
                          }}
                          onStartEdit={(target) => {
                            setComposerOpen(false);
                            setConfirmDeleteId(null);
                            setEditingPostId(target.id);
                          }}
                          onRequestDelete={(postId) => setConfirmDeleteId(postId)}
                          onCancelDelete={() => setConfirmDeleteId(null)}
                          onConfirmDelete={(postId) => deleteMutation.mutate(postId)}
                          onOpenLightbox={(imgs, index, censoredUrls) =>
                            setLightbox({ images: imgs, index, censoredUrls })
                          }
                          revealedCensoredUrls={revealedCensoredUrls}
                          onRevealCensoredImage={revealCensoredImage}
                          onHideCensoredImage={hideCensoredImage}
                        />
                      );
                    })}
                  </div>
                );
              })}

              <div className="pt-4 flex flex-col items-center gap-2.5">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-white/15 bg-[#141419]/35 backdrop-blur-md text-xs text-[#9A968E]">
                  <Newspaper className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                  <span>
                    Показано публикаций:{' '}
                    <span className="font-mono tabular-nums text-[#F5F3EE] font-semibold">
                      {sortedPosts.length}
                    </span>
                    {totalPosts > sortedPosts.length && (
                      <>
                        {' '}
                        из{' '}
                        <span className="font-mono tabular-nums text-[#F5F3EE] font-semibold">
                          {totalPosts}
                        </span>
                      </>
                    )}
                  </span>
                </div>
                {newsQuery.hasNextPage && totalPosts > sortedPosts.length && (
                  <button
                    type="button"
                    disabled={newsQuery.isFetchingNextPage}
                    onClick={() => void newsQuery.fetchNextPage()}
                    className="px-4 py-2 rounded-lg border border-[#D4A853]/45 bg-[#141419]/60 backdrop-blur-md text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853]/15 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {newsQuery.isFetchingNextPage ? 'Загрузка...' : 'Показать ещё посты'}
                  </button>
                )}
              </div>
            </div>
          )
        ) : winnersQuery.isLoading ? (
          <div className="relative max-w-5xl mx-auto py-6 space-y-8">
            <div
              aria-hidden="true"
              className="hidden lg:block absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-white/[0.08]"
            />
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="grid grid-cols-1 lg:grid-cols-[1fr_72px_1fr] items-center gap-4"
              >
                <div
                  className={
                    n % 2 === 1
                      ? 'h-48 rounded-xl bg-[#141419]/30 backdrop-blur-md animate-pulse border border-white/15'
                      : 'hidden lg:block'
                  }
                />
                <div className="hidden lg:flex justify-center">
                  <div className="w-10 h-10 rounded-full bg-[#141419]/40 border border-white/15" />
                </div>
                <div
                  className={
                    n % 2 === 0
                      ? 'h-48 rounded-xl bg-[#141419]/30 backdrop-blur-md animate-pulse border border-white/15'
                      : 'hidden lg:block'
                  }
                />
              </div>
            ))}
          </div>
        ) : winnersQuery.isError ? (
          <div className="p-6 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 text-sm text-[#FCA5A5] text-center space-y-3">
            <p>Не удалось загрузить победителей. Обновите страницу.</p>
            <button
              type="button"
              onClick={() => void winnersQuery.refetch()}
              className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] cursor-pointer"
            >
              Повторить
            </button>
          </div>
        ) : totalWinners === 0 ? (
          <div className="p-12 rounded-xl border border-white/15 bg-[#141419]/35 backdrop-blur-md text-center space-y-3">
            <Trophy className="w-8 h-8 text-[#D4A853]/70 mx-auto" />
            <p className="font-display text-xl text-[#F5F3EE]">Победителей пока нет</p>
            <p className="text-sm text-[#9A968E] max-w-md mx-auto">
              Проведите аукцион — победители колеса появятся здесь автоматически.
            </p>
            <div className="pt-2">
              <Link
                to="/catalog#auctions"
                className="inline-flex px-4 py-2 rounded-lg border border-white/15 text-[#F5F3EE] text-xs font-semibold hover:border-[#D4A853] hover:text-[#D4A853] transition-colors"
              >
                Перейти к аукциону
              </Link>
            </div>
          </div>
        ) : (
          <WinnersTimelineTrack
            chapters={winnerChapters}
            totalShown={totalWinners}
            prefersReducedMotion={Boolean(prefersReducedMotion)}
            returningTitleId={
              returnToLotsMutation.isPending
                ? (returnToLotsMutation.variables?.titleId ?? null)
                : null
            }
            onReturnToLots={(titleId, category) =>
              returnToLotsMutation.mutate({ titleId, category })
            }
            onSelectWinner={(spinId) => setSelectedSpinId(spinId)}
          />
        )}
      </div>

      {/* Expanded Winner Detail Modal */}
      <WinnerDetailModal
        entry={selectedWinnerEntry}
        returningTitleId={
          returnToLotsMutation.isPending
            ? (returnToLotsMutation.variables?.titleId ?? null)
            : null
        }
        onReturnToLots={(titleId, category) =>
          returnToLotsMutation.mutate({ titleId, category })
        }
        onClose={() => setSelectedSpinId(null)}
      />

      {/* Fullscreen Post Image Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/92 backdrop-blur-md p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label="Просмотр изображения"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Закрыть просмотр"
            className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20 inline-flex items-center justify-center w-11 h-11 rounded-lg border border-white/15 bg-[#141419]/85 text-[#F5F3EE] hover:border-[#D4A853] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {lightbox.images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index - 1 + prev.images.length) % prev.images.length,
                        }
                      : null
                  );
                }}
                aria-label="Предыдущее изображение"
                className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 inline-flex items-center justify-center w-11 h-11 rounded-lg border border-white/15 bg-[#141419]/85 text-[#F5F3EE] hover:border-[#D4A853] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((prev) =>
                    prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
                  );
                }}
                aria-label="Следующее изображение"
                className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 inline-flex items-center justify-center w-11 h-11 rounded-lg border border-white/15 bg-[#141419]/85 text-[#F5F3EE] hover:border-[#D4A853] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          <div
            className="relative max-w-5xl max-h-[86vh] flex flex-col items-center gap-3 touch-pan-y select-none"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              if (lightbox.images.length <= 1 || e.touches.length !== 1) return;
              lightboxTouchStartRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            }}
            onTouchEnd={(e) => {
              const start = lightboxTouchStartRef.current;
              lightboxTouchStartRef.current = null;
              if (!start || lightbox.images.length <= 1 || e.changedTouches.length === 0) return;
              const dx = e.changedTouches[0].clientX - start.x;
              const dy = e.changedTouches[0].clientY - start.y;
              if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                setLightbox((prev) => {
                  if (!prev) return null;
                  const delta = dx < 0 ? 1 : -1;
                  return {
                    ...prev,
                    index: (prev.index + delta + prev.images.length) % prev.images.length,
                  };
                });
              }
            }}
          >
            {(() => {
              const currentLightboxUrl = lightbox.images[lightbox.index];
              const isLightboxVideo = isNewsVideoUrl(currentLightboxUrl);
              const isLightboxHidden =
                lightbox.censoredUrls.includes(currentLightboxUrl) &&
                !revealedCensoredUrls.has(currentLightboxUrl);
              if (isLightboxHidden) {
                return (
                  <button
                    type="button"
                    onClick={() => revealCensoredImage(currentLightboxUrl)}
                    className="w-[min(86vw,640px)] h-[min(64vh,420px)] rounded-xl border border-[#D4A853]/35 bg-[radial-gradient(ellipse_at_center,rgba(212,168,83,0.12)_0%,rgba(14,14,19,0.98)_70%)] flex flex-col items-center justify-center gap-3 px-6 text-center cursor-pointer"
                  >
                    <EyeOff className="w-10 h-10 text-[#D4A853]" />
                    <span className="text-base font-semibold text-[#F5F3EE]">
                      {isLightboxVideo ? 'GIF скрыта' : 'Изображение скрыто'}
                    </span>
                    <span className="text-sm text-[#9A968E]">Нажмите, чтобы показать</span>
                  </button>
                );
              }
              if (isLightboxVideo) {
                return (
                  <NewsGifVideo
                    key={currentLightboxUrl}
                    src={currentLightboxUrl}
                    active
                    ariaLabel={`GIF ${lightbox.index + 1} из ${lightbox.images.length}`}
                    className="max-w-full max-h-[80vh] rounded-xl border border-white/10 object-contain shadow-2xl select-none"
                  />
                );
              }
              return (
                <img
                  src={currentLightboxUrl}
                  alt={`Изображение ${lightbox.index + 1} из ${lightbox.images.length}`}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[80vh] rounded-xl border border-white/10 object-contain shadow-2xl select-none"
                />
              );
            })()}
            {lightbox.images.length > 1 && (
              <span className="font-mono text-xs tabular-nums text-[#9A968E]">
                {lightbox.index + 1} / {lightbox.images.length}
              </span>
            )}
          </div>
        </div>
      )}

      <NewsStoriesViewer
        isOpen={storiesOpen}
        items={storiesQueue}
        liveEntryById={liveEntryById}
        currentUserId={user?.id ?? null}
        coinsPerLike={coinsPerLike}
        likingPostId={likeMutation.isPending ? (likeMutation.variables ?? null) : null}
        collapsingPostId={
          collapseMutation.isPending ? (collapseMutation.variables?.postId ?? null) : null
        }
        unreadCommentPostIds={unreadCommentPostIds}
        revealedCensoredUrls={revealedCensoredUrls}
        hasNextPage={Boolean(newsQuery.hasNextPage)}
        isFetchingNextPage={newsQuery.isFetchingNextPage}
        onLoadMore={() => {
          if (newsQuery.hasNextPage && !newsQuery.isFetchingNextPage) {
            void newsQuery.fetchNextPage();
          }
        }}
        onStoryViewed={handleStoryViewed}
        onToggleLike={(postId) => likeMutation.mutate(postId)}
        onToggleCollapse={(target) => {
          setAutoOpenedPostId((prev) => (prev === target.id ? null : prev));
          collapseMutation.mutate({
            postId: target.id,
            collapsed: !target.collapsed_by_me,
          });
        }}
        onCommentsOpened={(targetPostId) => {
          if (unreadCommentPostIds.has(targetPostId)) {
            markPostCommentNotificationsSeen(targetPostId);
          }
        }}
        onRevealCensoredImage={revealCensoredImage}
        onHideCensoredImage={hideCensoredImage}
        onJumpToPost={handleJumpToPostFromStories}
        onClose={() => setStoriesOpen(false)}
      />

      <NewsPostAgreementModal
        isOpen={agreementModalOpen}
        isSubmitting={agreementSubmitting}
        error={agreementError}
        onAccept={() => void handleAcceptNewsAgreement()}
        onClose={() => setAgreementModalOpen(false)}
      />

      {feedTab === 'posts' &&
        !lightbox &&
        !storiesOpen &&
        !selectedWinnerEntry &&
        (unreadDividerInfo !== null || lastReadTargetPostId !== null) && (
          <button
            type="button"
            onClick={handleScrollToLastRead}
            title={
              unreadDividerInfo
                ? `К последнему прочитанному посту (новых: ${unreadDividerInfo.unreadCount})`
                : 'К последнему прочитанному посту'
            }
            aria-label="Перейти к последнему прочитанному посту"
            className={`fixed bottom-6 right-5 z-[38] inline-flex items-center justify-center w-11 h-11 rounded-full border backdrop-blur-xl shadow-[0_10px_30px_rgba(0,0,0,0.55)] transition-colors duration-150 cursor-pointer ${
              unreadDividerInfo
                ? 'border-[#D4A853]/70 bg-[#141419]/85 text-[#D4A853] hover:bg-[#D4A853] hover:text-[#0B0B0E]'
                : 'border-white/15 bg-[#141419]/75 text-[#E6E1D6] hover:border-[#D4A853]/60 hover:text-[#D4A853]'
            }`}
          >
            <ArrowDown className="w-5 h-5" />
            {unreadDividerInfo && unreadDividerInfo.unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#D4A853] text-[#0B0B0E] font-mono text-[10px] font-bold tabular-nums flex items-center justify-center shadow-md"
              >
                {unreadDividerInfo.unreadCount > 99 ? '99+' : unreadDividerInfo.unreadCount}
              </span>
            )}
          </button>
        )}

      {/* Interactive Snezhok Mascot on the right edge of the News Feed (hidden while Snezhok is missing) */}
      {!snezhokMissing && (
        <SnezhokNewsMascotStage
          active={feedTab === 'posts' && !lightbox && !storiesOpen && !selectedWinnerEntry}
          layoutVersion={feedScale}
        />
      )}

      {/* Interactive Ugolyok v2 Mascot on the left edge of the News Feed (cries when Snezhok is missing) */}
      {(ugolyokUnlocked || ugolyokCrying) && (
        <SnezhokNewsMascotStage
          active={feedTab === 'posts' && !lightbox && !storiesOpen && !selectedWinnerEntry}
          layoutVersion={feedScale}
          edge="left"
          cacheKey="ugolyok_v2"
          spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
          cryingMode={ugolyokCrying}
          questProgress={{ collected: collectedCount, required: requiredClues }}
        />
      )}
    </>
  );
}

interface WinnersTimelineTrackProps {
  chapters: WinnerTimelineChapter[];
  totalShown: number;
  prefersReducedMotion: boolean;
  returningTitleId: number | null;
  onReturnToLots: (titleId: number, category: TitleCategory) => void;
  onSelectWinner: (spinId: number) => void;
}

function WinnersTimelineTrack({
  chapters,
  totalShown,
  prefersReducedMotion,
  returningTitleId,
  onReturnToLots,
  onSelectWinner,
}: WinnersTimelineTrackProps) {
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: timelineRef,
    offset: ['start 72%', 'end 82%'],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 26,
    restDelta: 0.001,
  });

  let runningCardIndex = 0;

  return (
    <div ref={timelineRef} className="relative pt-2 pb-10">
      {/* Vertical Timeline Spine: left-aligned on mobile/tablet, centered on desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-4 left-5 lg:left-1/2 -translate-x-1/2 w-[2px] overflow-hidden"
      >
        <div className="absolute inset-0 bg-gradient-to-b from-white/[0.04] via-white/[0.11] to-white/[0.03]" />

        {!prefersReducedMotion && (
          <div className="animate-timeline-beam-flow absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-transparent via-[#E5BC6B]/65 to-transparent" />
        )}

        <motion.div
          style={{
            scaleY: prefersReducedMotion ? 1 : smoothProgress,
            transformOrigin: 'top center',
          }}
          className="absolute inset-0 bg-gradient-to-b from-[#D4A853] via-[#F2D28B] to-[#D4A853]/85 shadow-[0_0_16px_rgba(212,168,83,0.65)]"
        />
      </div>

      {/* Chapters & Alternating Entries */}
      <div className="space-y-12">
        {chapters.map((chapter) => (
          <section
            key={chapter.key}
            id={`news-chapter-${chapter.key}`}
            className="scroll-mt-24 space-y-8"
          >
            {/* Chapter Divider straddling the central spine */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10, scale: 0.96 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
              className="relative z-20 flex items-center lg:justify-center pl-12 sm:pl-14 lg:pl-0"
            >
              <span
                aria-hidden="true"
                className="lg:hidden absolute left-5 -translate-x-1/2 w-2.5 h-2.5 rotate-45 border border-[#D4A853] bg-[#0B0B0E]"
              />
              <div className="inline-flex items-center gap-3 px-4 py-1.5 rounded-lg border border-[#D4A853]/30 bg-[#141419]/45 backdrop-blur-md shadow-[0_6px_24px_rgba(0,0,0,0.45)]">
                <span className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE]">
                  {chapter.label}
                </span>
                <span aria-hidden="true" className="text-[#68655F]">
                  ·
                </span>
                <span className="text-xs font-mono tabular-nums text-[#D4A853]">
                  {chapter.items.length}
                </span>
              </div>
            </motion.div>

            {/* Alternating Tree Entries */}
            <div className="space-y-8 lg:space-y-10">
              <AnimatePresence mode="popLayout">
                {chapter.items.map((entry) => {
                  const side: 'left' | 'right' = runningCardIndex % 2 === 0 ? 'left' : 'right';
                  runningCardIndex += 1;

                  return (
                    <WinnerTimelineCard
                      key={`winner-${entry.winner.spin_id}`}
                      entry={entry}
                      side={side}
                      isReturning={returningTitleId === entry.winner.title.id}
                      onReturnToLots={onReturnToLots}
                      onSelectDetail={(selected) => onSelectWinner(selected.winner.spin_id)}
                    />
                  );
                })}
              </AnimatePresence>
            </div>
          </section>
        ))}
      </div>

      {/* Bottom Chronicle Finial Cap */}
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.85 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
        className="relative z-20 mt-12 flex items-center lg:justify-center pl-12 sm:pl-14 lg:pl-0"
      >
        <span
          aria-hidden="true"
          className="lg:hidden absolute left-5 -translate-x-1/2 w-3 h-3 rounded-full border border-[#D4A853]/70 bg-[#141419]"
        />
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-white/15 bg-[#141419]/35 backdrop-blur-md text-xs text-[#9A968E]">
          <Trophy className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
          <span>
            Показано побед:{' '}
            <span className="font-mono tabular-nums text-[#F5F3EE] font-semibold">
              {totalShown}
            </span>
          </span>
        </div>
      </motion.div>
    </div>
  );
}
