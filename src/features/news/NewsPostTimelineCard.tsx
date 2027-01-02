import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  Heart,
  ImagePlus,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Trash2,
} from 'lucide-react';
import type { NewsPostDTO } from '../../types';
import { NewsPostComments } from './NewsPostComments';
import { isNewsVideoUrl, type NewsFeedScale } from './newsFeedUtils';
import { NewsGifVideo } from './NewsGifVideo';

export interface TimelineNewsPostEntry {
  post: NewsPostDTO;
  date: Date;
  formattedDate: string;
  formattedShortDate?: string;
  formattedTime: string;
}

interface NewsPostTimelineCardProps {
  entry: TimelineNewsPostEntry;
  scale?: NewsFeedScale;
  isUnread?: boolean;
  isAdmin: boolean;
  isOwnPost: boolean;
  canEdit: boolean;
  canDelete: boolean;
  coinsPerLike: number;
  isLiking: boolean;
  isConfirmingDelete: boolean;
  isUpdating: boolean;
  isDeleting: boolean;
  isTogglingCollapse?: boolean;
  hasUnreadCommentNotif?: boolean;
  forceOpenComments?: boolean;
  onDeepLinkExpanded?: (postId: number) => void;
  onCommentsOpened?: (postId: number) => void;
  onToggleLike: (postId: number) => void;
  onTogglePin: (post: NewsPostDTO) => void;
  onToggleCollapse?: (post: NewsPostDTO) => void;
  onStartEdit: (post: NewsPostDTO) => void;
  onRequestDelete: (postId: number) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (postId: number) => void;
  onOpenLightbox: (images: string[], index: number, censoredUrls: string[]) => void;
  revealedCensoredUrls?: ReadonlySet<string>;
  onRevealCensoredImage?: (url: string) => void;
  onHideCensoredImage?: (url: string) => void;
}

function getGalleryStageHeightClass(scale: NewsFeedScale, hasMultiple: boolean): string {
  if (scale === 'compact') {
    return 'h-[155px] sm:h-[180px]';
  }
  if (scale === 'medium') {
    return 'h-[200px] sm:h-[245px]';
  }
  // Large scale: fixed height for multi-image carousels so switching slides never causes
  // layout shifts or flicker; also fixed clean frame for single images to avoid jump on load.
  return hasMultiple ? 'h-[270px] sm:h-[420px]' : 'h-[250px] sm:h-[400px]';
}

function NewsTimelineImageGallery({
  images,
  censoredImages,
  revealedUrls,
  onRevealImage,
  onHideImage,
  postTitle,
  scale,
  onOpenLightbox,
}: {
  images: string[];
  censoredImages: string[];
  revealedUrls: ReadonlySet<string>;
  onRevealImage: (url: string) => void;
  onHideImage: (url: string) => void;
  postTitle: string;
  scale: NewsFeedScale;
  onOpenLightbox: (images: string[], index: number, censoredUrls: string[]) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const touchStateRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    lastDx: number;
    lockedAxis: 'horizontal' | 'vertical' | null;
  } | null>(null);
  const suppressClickUntilRef = useRef(0);

  useEffect(() => {
    setActiveIndex((prev) => (images.length === 0 ? 0 : Math.min(prev, images.length - 1)));
    setDragOffsetPx(0);
    setIsDragging(false);
  }, [images.length]);

  if (images.length === 0) return null;

  const safeIndex = Math.min(activeIndex, images.length - 1);
  const hasMultiple = images.length > 1;
  const stageHeightClass = getGalleryStageHeightClass(scale, hasMultiple);
  const censoredSet = new Set(censoredImages);

  const goToIndex = (nextIndex: number) => {
    const clamped = ((nextIndex % images.length) + images.length) % images.length;
    setActiveIndex(clamped);
    setDragOffsetPx(0);
    setIsDragging(false);
  };

  const handlePrev = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    goToIndex(safeIndex - 1);
  };

  const handleNext = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    goToIndex(safeIndex + 1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hasMultiple) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handlePrev(e);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleNext(e);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!hasMultiple || e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStateRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lastDx: 0,
      lockedAxis: null,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = touchStateRef.current;
    if (!state || !hasMultiple || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;

    if (state.lockedAxis === null) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        state.lockedAxis = 'horizontal';
        setIsDragging(true);
      } else if (Math.abs(dy) > 8) {
        state.lockedAxis = 'vertical';
        return;
      } else {
        return;
      }
    }

    if (state.lockedAxis !== 'horizontal') return;

    state.lastDx = dx;
    const pullingPastEdge =
      (safeIndex === 0 && dx > 0) || (safeIndex === images.length - 1 && dx < 0);
    setDragOffsetPx(pullingPastEdge ? dx * 0.3 : dx);
  };

  const finishTouchSwipe = () => {
    const state = touchStateRef.current;
    touchStateRef.current = null;
    if (!state) return;

    if (state.lockedAxis === 'horizontal') {
      const elapsed = Math.max(1, Date.now() - state.startTime);
      const dx = state.lastDx;
      const velocity = Math.abs(dx) / elapsed;
      const shouldStep = Math.abs(dx) >= 44 || (Math.abs(dx) >= 22 && velocity >= 0.32);

      if (shouldStep) {
        if (dx < 0 && safeIndex < images.length - 1) {
          setActiveIndex(safeIndex + 1);
        } else if (dx > 0 && safeIndex > 0) {
          setActiveIndex(safeIndex - 1);
        }
      }
      suppressClickUntilRef.current = Date.now() + 320;
    }

    setIsDragging(false);
    setDragOffsetPx(0);
  };

  const handleStageClick = () => {
    if (Date.now() < suppressClickUntilRef.current) return;
    const currentUrl = images[safeIndex];
    if (censoredSet.has(currentUrl) && !revealedUrls.has(currentUrl)) {
      onRevealImage(currentUrl);
      return;
    }
    onOpenLightbox(images, safeIndex, censoredImages);
  };

  const isCompact = scale === 'compact';

  return (
    <div className={isCompact ? 'space-y-1' : 'pt-0.5 space-y-1.5'} onKeyDown={handleKeyDown}>
      <div
        className={`group/stage relative w-full ${stageHeightClass} overflow-hidden rounded-lg border border-white/[0.08] bg-[#09090C] touch-pan-y select-none`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishTouchSwipe}
        onTouchCancel={finishTouchSwipe}
      >
        {/* Sliding track keeps all slides mounted in fixed-height frames -> 0px layout shift, 0 flicker */}
        <div
          className="flex h-full w-full will-change-transform"
          style={{
            transform: `translate3d(calc(${-safeIndex * 100}% + ${dragOffsetPx}px), 0, 0)`,
            transition:
              isDragging || prefersReducedMotion
                ? 'none'
                : 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {images.map((url, idx) => {
            const isFailed = Boolean(failedUrls[url]);
            const isNearActive = Math.abs(idx - safeIndex) <= 1;
            const isVideo = isNewsVideoUrl(url);
            const isCensored = censoredSet.has(url);
            const isHidden = isCensored && !revealedUrls.has(url);
            return (
              <div
                key={`${url}-${idx}`}
                className="relative w-full h-full shrink-0 flex items-center justify-center bg-[#09090C]"
              >
                <button
                  type="button"
                  tabIndex={idx === safeIndex ? 0 : -1}
                  onClick={handleStageClick}
                  aria-label={
                    isHidden
                      ? `Показать скрытое ${isVideo ? 'GIF' : 'изображение'} ${idx + 1} из ${images.length}`
                      : hasMultiple
                        ? `Открыть ${isVideo ? 'GIF' : 'изображение'} ${idx + 1} из ${images.length} на весь экран`
                        : isVideo
                          ? 'Открыть GIF на весь экран'
                          : 'Открыть изображение на весь экран'
                  }
                  className="relative w-full h-full flex items-center justify-center bg-[#09090C] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#D4A853] cursor-pointer"
                >
                  {isHidden ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-4 text-center bg-[radial-gradient(ellipse_at_center,rgba(212,168,83,0.1)_0%,rgba(14,14,19,0.96)_68%)] hover:bg-[radial-gradient(ellipse_at_center,rgba(212,168,83,0.18)_0%,rgba(14,14,19,0.96)_68%)] transition-colors">
                      <EyeOff
                        className={`${isCompact ? 'w-6 h-6' : 'w-8 h-8'} text-[#D4A853] shrink-0`}
                      />
                      <span
                        className={`${
                          isCompact ? 'text-xs' : 'text-sm'
                        } font-semibold text-[#F5F3EE]`}
                      >
                        {isVideo ? 'GIF скрыта' : 'Изображение скрыто'}
                      </span>
                      <span className="text-xs text-[#9A968E]">
                        Нажмите, чтобы показать
                      </span>
                    </div>
                  ) : isFailed ? (
                    <div className="flex flex-col items-center justify-center gap-1.5 px-3 text-xs text-[#9A968E] bg-[#101015] w-full h-full">
                      <ImagePlus className="w-5 h-5 text-[#68655F]" />
                      <span>Не удалось загрузить {isVideo ? 'GIF' : 'изображение'}</span>
                    </div>
                  ) : isVideo ? (
                    <NewsGifVideo
                      src={url}
                      active={idx === safeIndex}
                      preload={isNearActive ? 'auto' : 'metadata'}
                      ariaLabel={
                        postTitle
                          ? `${postTitle} — GIF ${idx + 1}`
                          : `GIF ${idx + 1}`
                      }
                      onError={() => setFailedUrls((prev) => ({ ...prev, [url]: true }))}
                      className="w-full h-full object-contain bg-[#09090C] select-none pointer-events-none"
                    />
                  ) : (
                    <img
                      src={url}
                      alt={
                        postTitle
                          ? `${postTitle} — изображение ${idx + 1}`
                          : `Изображение ${idx + 1}`
                      }
                      loading={isNearActive ? 'eager' : 'lazy'}
                      decoding="async"
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedUrls((prev) => ({ ...prev, [url]: true }))}
                      className="w-full h-full object-contain bg-[#09090C] select-none pointer-events-none"
                    />
                  )}
                </button>

                {isVideo && !isHidden && !isFailed && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-2 left-2 z-10 px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-md border border-white/15 font-mono text-[10px] font-semibold tracking-wider text-[#F5F3EE] shadow-md"
                  >
                    GIF
                  </span>
                )}

                {isCensored && !isHidden && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onHideImage(url);
                    }}
                    title={isVideo ? 'Скрыть GIF' : 'Скрыть изображение'}
                    aria-label={isVideo ? 'Скрыть GIF' : 'Скрыть изображение'}
                    className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/75 backdrop-blur-md border border-white/15 text-[11px] font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                    {!isCompact && <span>Скрыть</span>}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {hasMultiple && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-2 right-2 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md border border-white/15 font-mono text-[11px] font-semibold tabular-nums text-[#F5F3EE] shadow-md"
            >
              {safeIndex + 1} / {images.length}
            </span>

            <button
              type="button"
              onClick={handlePrev}
              aria-label="Предыдущее изображение"
              title="Предыдущее изображение"
              className={`absolute left-2 top-1/2 -translate-y-1/2 ${
                isCompact ? 'w-8 h-8' : 'w-10 h-10'
              } rounded-full border border-white/20 bg-black/70 backdrop-blur-md text-[#F5F3EE] hover:bg-[#D4A853] hover:border-[#D4A853] hover:text-[#0B0B0E] hidden sm:flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.55)] opacity-0 group-hover/stage:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 cursor-pointer`}
            >
              <ChevronLeft className={isCompact ? 'w-4 h-4' : 'w-5 h-5'} />
            </button>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Следующее изображение"
              title="Следующее изображение"
              className={`absolute right-2 top-1/2 -translate-y-1/2 ${
                isCompact ? 'w-8 h-8' : 'w-10 h-10'
              } rounded-full border border-white/20 bg-black/70 backdrop-blur-md text-[#F5F3EE] hover:bg-[#D4A853] hover:border-[#D4A853] hover:text-[#0B0B0E] hidden sm:flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.55)] opacity-0 group-hover/stage:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 cursor-pointer`}
            >
              <ChevronRight className={isCompact ? 'w-4 h-4' : 'w-5 h-5'} />
            </button>
          </>
        )}
      </div>

      {hasMultiple && (
        <div
          role="tablist"
          aria-label="Выбор изображения поста"
          className="flex items-center justify-center flex-wrap gap-1.5"
        >
          {images.map((url, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <button
                key={`${url}-capsule-${idx}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`Изображение ${idx + 1} из ${images.length}`}
                title={`Изображение ${idx + 1} из ${images.length}`}
                onClick={() => goToIndex(idx)}
                className="py-1.5 px-0.5 flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#D4A853] focus-visible:outline-offset-2 rounded cursor-pointer"
              >
                <span
                  className={`block ${
                    isCompact ? 'h-1.5' : 'h-2'
                  } rounded-full transition-all duration-200 ${
                    isSelected
                      ? isCompact
                        ? 'w-7 bg-[#D4A853]'
                        : 'w-10 sm:w-11 bg-[#D4A853] shadow-[0_0_12px_rgba(212,168,83,0.55)]'
                      : isCompact
                        ? 'w-4 bg-white/25 hover:bg-white/50'
                        : 'w-5 sm:w-6 bg-white/25 hover:bg-white/50'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function NewsPostTimelineCard({
  entry,
  scale = 'large',
  isUnread = false,
  isAdmin,
  isOwnPost,
  canEdit,
  canDelete,
  coinsPerLike,
  isLiking,
  isConfirmingDelete,
  isUpdating,
  isDeleting,
  isTogglingCollapse = false,
  hasUnreadCommentNotif = false,
  forceOpenComments = false,
  onDeepLinkExpanded,
  onCommentsOpened,
  onToggleLike,
  onTogglePin,
  onToggleCollapse,
  onStartEdit,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onOpenLightbox,
  revealedCensoredUrls,
  onRevealCensoredImage,
  onHideCensoredImage,
}: NewsPostTimelineCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLElement | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(forceOpenComments);
  const [bodyExpanded, setBodyExpanded] = useState(false);
  const [localRevealedUrls, setLocalRevealedUrls] = useState<Set<string>>(() => new Set());
  const { post, formattedDate, formattedShortDate, formattedTime } = entry;

  const effectiveRevealedUrls = revealedCensoredUrls ?? localRevealedUrls;
  const handleRevealImage = (url: string) => {
    if (onRevealCensoredImage) {
      onRevealCensoredImage(url);
    } else {
      setLocalRevealedUrls((prev) => {
        const next = new Set(prev);
        next.add(url);
        return next;
      });
    }
  };
  const handleHideImage = (url: string) => {
    if (onHideCensoredImage) {
      onHideCensoredImage(url);
    } else {
      setLocalRevealedUrls((prev) => {
        const next = new Set(prev);
        next.delete(url);
        return next;
      });
    }
  };
  const wasEdited = post.updated_at !== post.created_at;
  const displayShortDateTime = `${formattedShortDate ?? formattedDate} ${formattedTime}`;

  const isCompact = scale === 'compact';
  const isMedium = scale === 'medium';
  const [deepLinkUncollapsed, setDeepLinkUncollapsed] = useState(false);
  const uncollapseTriggeredRef = useRef(false);
  const isCollapsed = Boolean(post.is_pinned && post.collapsed_by_me && !deepLinkUncollapsed);
  const shouldClampBody = isCompact && !bodyExpanded && post.body.length > 220;
  const collapsedPreview =
    post.title.trim() ||
    post.body.trim().split('\n')[0]?.trim() ||
    (post.image_urls.length > 0 ? `Медиа: ${post.image_urls.length} шт.` : 'Закреплённая публикация');

  useEffect(() => {
    if (!post.collapsed_by_me && deepLinkUncollapsed) {
      setDeepLinkUncollapsed(false);
    }
  }, [post.collapsed_by_me, deepLinkUncollapsed]);

  useEffect(() => {
    if (forceOpenComments) {
      setCommentsOpen(true);
      if (post.is_pinned && post.collapsed_by_me && !uncollapseTriggeredRef.current) {
        uncollapseTriggeredRef.current = true;
        setDeepLinkUncollapsed(true);
        onToggleCollapse?.(post);
      }
      onDeepLinkExpanded?.(post.id);
    } else {
      uncollapseTriggeredRef.current = false;
      setDeepLinkUncollapsed(false);
    }
  }, [forceOpenComments, post.id, post.is_pinned, post.collapsed_by_me]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (prefersReducedMotion || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    cardRef.current.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    cardRef.current.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  const containerPaddingClass = isCompact
    ? 'p-2.5 sm:p-3 space-y-1.5'
    : isMedium
      ? 'p-3 sm:p-3.5 space-y-1.5'
      : 'p-3.5 sm:p-4 space-y-2';

  const titleClass = isCompact
    ? 'font-display text-base sm:text-lg font-semibold text-[#F5F3EE] leading-tight'
    : isMedium
      ? 'font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] leading-tight'
      : 'font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] leading-tight';

  const bodyClass = isCompact
    ? 'text-xs sm:text-[13px] text-[#E6E1D6] leading-snug whitespace-pre-wrap break-words'
    : isMedium
      ? 'text-xs sm:text-sm text-[#E6E1D6] leading-normal whitespace-pre-wrap break-words'
      : 'text-sm sm:text-[15px] text-[#E6E1D6] leading-normal whitespace-pre-wrap break-words';

  const isAdminPost = post.author_role === 'admin';

  return (
    <article
      id={`news-post-${post.id}`}
      ref={cardRef}
      onMouseMove={handleMouseMove}
      className={`winner-timeline-card overflow-visible hover:z-20 focus-within:z-20 rounded-xl border bg-[#141419]/45 backdrop-blur-md transition-colors duration-200 ${
        isAdminPost
          ? 'border-[#D4A853]/80 shadow-[0_14px_40px_rgba(0,0,0,0.45),0_0_24px_rgba(212,168,83,0.18)] hover:bg-[#141419]/55 hover:border-[#E5BC6B]'
          : post.is_pinned
            ? 'border-[#D4A853]/50 shadow-[0_14px_40px_rgba(0,0,0,0.45),0_0_24px_rgba(212,168,83,0.1)] hover:bg-[#141419]/55 hover:border-[#D4A853]/80'
            : isUnread
              ? 'border-white/25 shadow-[0_12px_32px_rgba(0,0,0,0.38)] hover:bg-[#141419]/55 hover:border-[#D4A853]/55'
              : 'border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.38)] hover:bg-[#141419]/55 hover:border-[#D4A853]/50'
      }`}
    >
      <div className={`relative z-10 ${containerPaddingClass}`}>
        {/* Header metadata (nickname + date & time) + actions */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${
            isCollapsed
              ? ''
              : `border-b border-white/[0.07] ${isCompact ? 'pb-1' : 'pb-1.5'}`
          }`}
        >
          <div
            className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 ${
              isCompact ? 'text-[11px]' : 'text-xs'
            } text-[#9A968E] min-w-0`}
          >
            {post.is_pinned && (
              <>
                <span className="inline-flex items-center gap-1 text-[#D4A853] font-semibold">
                  <Pin className="w-3 h-3 shrink-0" />
                  <span>Закреплено</span>
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            {isUnread && (
              <>
                <span className="text-[#D4A853] font-semibold">Новый</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="font-semibold text-[#F5F3EE]">{post.author_username}</span>
            <span aria-hidden="true">·</span>
            <time
              dateTime={post.created_at}
              title={`${formattedDate}, ${formattedTime}`}
              className="font-mono tabular-nums text-[#9A968E] whitespace-nowrap"
            >
              {isCompact ? formattedTime : displayShortDateTime}
            </time>
            {!isCompact && !isAdminPost && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#9A968E]">Автор</span>
              </>
            )}
            {wasEdited && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#68655F]">изменено</span>
              </>
            )}
          </div>

          {(post.is_pinned || canEdit || canDelete || isAdmin) && (
            <div className="flex items-center gap-0.5 shrink-0">
              {post.is_pinned && onToggleCollapse && (
                <button
                  type="button"
                  disabled={isTogglingCollapse}
                  onClick={() => {
                    setDeepLinkUncollapsed(false);
                    onToggleCollapse(post);
                  }}
                  aria-expanded={!isCollapsed}
                  title={isCollapsed ? 'Развернуть закреплённый пост' : 'Свернуть закреплённый пост'}
                  aria-label={
                    isCollapsed ? 'Развернуть закреплённый пост' : 'Свернуть закреплённый пост'
                  }
                  className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium text-[#D4A853] hover:text-[#E5BC6B] hover:bg-[#D4A853]/12 transition-colors cursor-pointer disabled:opacity-40"
                >
                  {isCollapsed ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="hidden sm:inline">{isCollapsed ? 'Развернуть' : 'Свернуть'}</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onTogglePin(post)}
                  title={post.is_pinned ? 'Открепить' : 'Закрепить вверху'}
                  aria-label={post.is_pinned ? 'Открепить новость' : 'Закрепить новость'}
                  className="p-1 rounded-md text-[#9A968E] hover:text-[#D4A853] hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-40"
                >
                  {post.is_pinned ? (
                    <PinOff className="w-3.5 h-3.5" />
                  ) : (
                    <Pin className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => onStartEdit(post)}
                  title="Редактировать"
                  aria-label="Редактировать новость"
                  className="p-1 rounded-md text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}

              {canDelete && !isConfirmingDelete && (
                <button
                  type="button"
                  onClick={() => onRequestDelete(post.id)}
                  title="Удалить"
                  aria-label="Удалить новость"
                  className="p-1 rounded-md text-[#9A968E] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}

              {canDelete && isConfirmingDelete && (
                <div className="flex items-center gap-1 pl-1">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => onConfirmDelete(post.id)}
                    className="px-2 py-1 rounded bg-[#EF4444] text-white text-[11px] font-semibold hover:bg-[#DC2626] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    Удалить
                  </button>
                  <button
                    type="button"
                    onClick={onCancelDelete}
                    className="px-2 py-1 rounded border border-white/15 text-[11px] text-[#9A968E] hover:text-[#F5F3EE] whitespace-nowrap cursor-pointer"
                  >
                    Отмена
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {isCollapsed ? (
          <button
            type="button"
            disabled={isTogglingCollapse}
            onClick={() => onToggleCollapse?.(post)}
            className="w-full text-left flex items-center justify-between gap-2 pt-0.5 text-xs sm:text-sm text-[#D4D0C8] hover:text-[#F5F3EE] transition-colors cursor-pointer disabled:opacity-60"
          >
            <span className="font-medium truncate">{collapsedPreview}</span>
            <span className="text-[11px] text-[#9A968E] shrink-0">
              {post.comments_count > 0 ? `комм.: ${post.comments_count}` : 'нажмите, чтобы открыть'}
            </span>
          </button>
        ) : (
          <>
            {/* Post Title */}
            {post.title && <h2 className={titleClass}>{post.title}</h2>}

        {/* Post Body */}
        {post.body && (
          <div className="space-y-1">
            <p className={`${bodyClass} ${shouldClampBody ? 'line-clamp-4' : ''}`}>{post.body}</p>
            {isCompact && post.body.length > 220 && (
              <button
                type="button"
                onClick={() => setBodyExpanded((v) => !v)}
                className="text-[11px] font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
              >
                {bodyExpanded ? 'Свернуть' : 'Показать полностью'}
              </button>
            )}
          </div>
        )}

        {/* Attached Images */}
        <NewsTimelineImageGallery
          images={post.image_urls}
          censoredImages={post.censored_image_urls ?? []}
          revealedUrls={effectiveRevealedUrls}
          onRevealImage={handleRevealImage}
          onHideImage={handleHideImage}
          postTitle={post.title}
          scale={scale}
          onOpenLightbox={onOpenLightbox}
        />

        {/* Post Like & Views Action Bar */}
        <div
          className={`${
            isCompact ? 'pt-1.5' : 'pt-2'
          } border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {/* Like button/counter with hover/focus liker list */}
            <div className="relative group/likes shrink-0">
              {isOwnPost ? (
                <span
                  tabIndex={0}
                  aria-label={`Лайки: ${post.likes_count}`}
                  className={`inline-flex items-center gap-1.5 ${
                    isCompact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
                  } rounded-lg border border-white/10 bg-[#0B0B0E]/45 text-[#9A968E] hover:border-[#FB7185]/35 hover:text-[#F5F3EE] focus-visible:outline-2 focus-visible:outline-[#D4A853] transition-colors select-none cursor-default`}
                >
                  <Heart className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                  <span className="font-mono tabular-nums font-medium text-[#D4D0C8]">
                    {post.likes_count}
                  </span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isLiking}
                  onClick={() => onToggleLike(post.id)}
                  aria-pressed={post.liked_by_me}
                  aria-label={
                    post.liked_by_me ? 'Убрать лайк с поста' : 'Поставить лайк на пост'
                  }
                  className={`inline-flex items-center gap-1.5 ${
                    isCompact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
                  } rounded-lg border font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    post.liked_by_me
                      ? 'border-[#FB7185]/45 bg-[#FB7185]/12 text-[#FDA4AF] hover:bg-[#FB7185]/18'
                      : 'border-white/12 bg-[#0B0B0E]/50 text-[#D4D0C8] hover:border-[#FB7185]/45 hover:text-[#FDA4AF]'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                      post.liked_by_me ? 'fill-[#FB7185] text-[#FB7185] scale-105' : ''
                    }`}
                  />
                  <span className="font-mono tabular-nums font-semibold">
                    {post.likes_count}
                  </span>
                </button>
              )}

              <div
                role="tooltip"
                className="pointer-events-none opacity-0 translate-y-1 group-hover/likes:pointer-events-auto group-hover/likes:opacity-100 group-hover/likes:translate-y-0 group-focus-within/likes:pointer-events-auto group-focus-within/likes:opacity-100 group-focus-within/likes:translate-y-0 transition-all duration-150 absolute bottom-full left-0 mb-2 z-30 w-56 max-w-[75vw] rounded-xl border border-white/15 bg-[#121217]/95 backdrop-blur-xl shadow-[0_14px_34px_rgba(0,0,0,0.7)] p-3"
              >
                <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/[0.08] text-[11px] text-[#9A968E]">
                  <span className="font-medium text-[#FB7185]">Понравилось</span>
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    {post.likes_count}
                  </span>
                </div>
                {(post.liker_usernames?.length ?? 0) > 0 ? (
                  <ul className="max-h-44 overflow-y-auto space-y-1 text-xs text-[#E6E1D6] pr-1">
                    {post.liker_usernames!.map((username) => (
                      <li key={username} className="truncate">
                        {username}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#68655F]">Пока никто не лайкнул</p>
                )}
                {isOwnPost && (
                  <p className="mt-2 pt-1.5 border-t border-white/[0.06] text-[11px] text-[#68655F]">
                    Нельзя поставить лайк своему посту
                  </p>
                )}
              </div>
            </div>

            {!isOwnPost && coinsPerLike > 0 && (
              <span
                title={`+${coinsPerLike} Е автору за лайк`}
                className="text-[11px] font-mono tabular-nums text-[#9A968E]"
              >
                +{coinsPerLike} Е
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                setCommentsOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    onCommentsOpened?.(post.id);
                  }
                  return next;
                });
              }}
              aria-expanded={commentsOpen}
              aria-label={
                post.comments_count > 0
                  ? `Комментарии: ${post.comments_count}`
                  : 'Комментарии'
              }
              title="Комментарии"
              className={`inline-flex items-center gap-1.5 ${
                isCompact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
              } rounded-lg border font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                commentsOpen
                  ? 'border-[#D4A853]/55 bg-[#D4A853]/12 text-[#F5E0B3] hover:bg-[#D4A853]/18'
                  : hasUnreadCommentNotif
                    ? 'border-[#34D399]/60 bg-[#10B981]/14 text-[#A7F3D0] hover:bg-[#10B981]/22'
                    : 'border-white/12 bg-[#0B0B0E]/50 text-[#D4D0C8] hover:border-[#D4A853]/45 hover:text-[#F5F3EE]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              {post.comments_count > 0 && (
                <span className="font-mono tabular-nums font-semibold">
                  {post.comments_count}
                </span>
              )}
              {hasUnreadCommentNotif && !commentsOpen && (
                <span
                  aria-label="Новые комментарии"
                  className="w-2 h-2 rounded-full bg-[#34D399] shadow-[0_0_8px_rgba(52,211,153,0.9)] shrink-0"
                />
              )}
            </button>
          </div>

          {/* Views counter with hover/focus viewer list */}
          <div className="relative group/views shrink-0">
            <button
              type="button"
              aria-label={`Просмотры: ${post.views_count}`}
              className={`inline-flex items-center gap-1.5 ${
                isCompact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
              } rounded-lg border border-white/10 bg-[#0B0B0E]/45 text-[#9A968E] hover:border-[#D4A853]/45 hover:text-[#F5F3EE] focus-visible:outline-2 focus-visible:outline-[#D4A853] transition-colors cursor-default`}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono tabular-nums font-medium">{post.views_count}</span>
            </button>

            <div
              role="tooltip"
              className="pointer-events-none opacity-0 translate-y-1 group-hover/views:pointer-events-auto group-hover/views:opacity-100 group-hover/views:translate-y-0 group-focus-within/views:pointer-events-auto group-focus-within/views:opacity-100 group-focus-within/views:translate-y-0 transition-all duration-150 absolute bottom-full right-0 mb-2 z-30 w-56 max-w-[75vw] rounded-xl border border-white/15 bg-[#121217]/95 backdrop-blur-xl shadow-[0_14px_34px_rgba(0,0,0,0.7)] p-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/[0.08] text-[11px] text-[#9A968E]">
                <span className="font-medium text-[#D4A853]">Посмотрели</span>
                <span className="font-mono tabular-nums text-[#F5F3EE]">
                  {post.views_count}
                </span>
              </div>
              {post.viewer_usernames.length > 0 ? (
                <ul className="max-h-44 overflow-y-auto space-y-1 text-xs text-[#E6E1D6] pr-1">
                  {post.viewer_usernames.map((username) => (
                    <li key={username} className="truncate">
                      {username}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#68655F]">Пока никто не смотрел</p>
              )}
            </div>
          </div>
        </div>

            {/* Collapsible text-only comments section */}
            {commentsOpen && <NewsPostComments postId={post.id} />}
          </>
        )}
      </div>
    </article>
  );
}
