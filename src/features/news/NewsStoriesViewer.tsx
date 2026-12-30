import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  Heart,
  Loader2,
  MessageSquare,
  Pause,
  Pin,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { NewsPostDTO } from '../../types';
import type { TimelineNewsPostEntry } from './NewsPostTimelineCard';
import { NewsPostComments } from './NewsPostComments';
import { NewsGifVideo } from './NewsGifVideo';
import {
  getStoryProgressWindow,
  getStorySlideDurationMs,
  isNewsVideoUrl,
  type NewsStoryItem,
} from './newsFeedUtils';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
const HOLD_THRESHOLD_MS = 180;

export interface NewsStoriesViewerProps {
  isOpen: boolean;
  items: NewsStoryItem[];
  liveEntryById: ReadonlyMap<number, TimelineNewsPostEntry>;
  currentUserId?: number | null;
  coinsPerLike: number;
  likingPostId: number | null;
  collapsingPostId: number | null;
  unreadCommentPostIds: ReadonlySet<number>;
  revealedCensoredUrls: ReadonlySet<string>;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
  onStoryViewed: (postId: number) => void;
  onToggleLike: (postId: number) => void;
  onToggleCollapse: (post: NewsPostDTO) => void;
  onCommentsOpened: (postId: number) => void;
  onRevealCensoredImage: (url: string) => void;
  onHideCensoredImage: (url: string) => void;
  onJumpToPost: (postId: number) => void;
  onClose: () => void;
}

export function isStoryInteractiveTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  let element: Pick<Element, 'closest'> | null = null;
  if (typeof Element !== 'undefined' && target instanceof Element) {
    element = target;
  } else if (typeof Node !== 'undefined' && target instanceof Node) {
    element = target.parentElement;
  } else if ('closest' in target && typeof (target as { closest?: unknown }).closest === 'function') {
    element = target as unknown as Pick<Element, 'closest'>;
  }
  if (!element) return false;
  return Boolean(
    element.closest(
      'button, a, input, textarea, select, label, [role="button"], [data-story-interactive="true"]'
    )
  );
}

export function NewsStoriesViewer({
  isOpen,
  items,
  liveEntryById,
  currentUserId,
  coinsPerLike,
  likingPostId,
  collapsingPostId,
  unreadCommentPostIds,
  revealedCensoredUrls,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  onStoryViewed,
  onToggleLike,
  onToggleCollapse,
  onCommentsOpened,
  onRevealCensoredImage,
  onHideCensoredImage,
  onJumpToPost,
  onClose,
}: NewsStoriesViewerProps) {
  const prefersReducedMotion = useReducedMotion();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [mediaIndex, setMediaIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [textExpanded, setTextExpanded] = useState(false);
  const [finished, setFinished] = useState(false);
  const [waitingForMore, setWaitingForMore] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  const activeBarRef = useRef<HTMLDivElement | null>(null);
  const elapsedMsRef = useRef(0);
  const lastFrameTimeRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const pointerStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    wasHolding: boolean;
    startedInteractive: boolean;
  } | null>(null);
  const prevItemsLengthRef = useRef(items.length);

  // Reset viewer state cleanly whenever reopened
  useEffect(() => {
    if (!isOpen) return;
    setCurrentIndex(0);
    setMediaIndex(0);
    setDirection(1);
    setIsManuallyPaused(false);
    setIsHolding(false);
    setCommentsOpen(false);
    setViewersOpen(false);
    setTextExpanded(false);
    setFinished(false);
    setWaitingForMore(false);
    elapsedMsRef.current = 0;
    lastFrameTimeRef.current = null;
    prevItemsLengthRef.current = items.length;
  }, [isOpen]);

  // Clamp index if queue shrinks unexpectedly
  useEffect(() => {
    if (!isOpen) return;
    if (items.length === 0) {
      setCurrentIndex(0);
      return;
    }
    if (currentIndex >= items.length) {
      setCurrentIndex(items.length - 1);
      setMediaIndex(0);
    }
  }, [isOpen, items.length, currentIndex]);

  // If user reached the end while next page was loading, seamlessly advance once new posts arrive
  useEffect(() => {
    const prevLen = prevItemsLengthRef.current;
    prevItemsLengthRef.current = items.length;
    if (!isOpen || !waitingForMore) return;
    if (items.length > prevLen) {
      setWaitingForMore(false);
      setDirection(1);
      setCurrentIndex(prevLen);
      setMediaIndex(0);
      elapsedMsRef.current = 0;
    } else if (!isFetchingNextPage && !hasNextPage) {
      setWaitingForMore(false);
      setFinished(true);
    }
  }, [isOpen, items.length, waitingForMore, isFetchingNextPage, hasNextPage]);

  // Pause playback when browser tab goes hidden
  useEffect(() => {
    if (!isOpen) return;
    const handleVisibility = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isOpen]);

  const currentStory = items[currentIndex] ?? null;
  const liveEntry = useMemo(() => {
    if (!currentStory) return null;
    return liveEntryById.get(currentStory.entry.post.id) ?? currentStory.entry;
  }, [currentStory, liveEntryById]);

  const currentPost = liveEntry?.post ?? null;
  const currentImages = currentPost?.image_urls ?? [];
  const safeMediaIndex =
    currentImages.length > 0 ? Math.min(mediaIndex, currentImages.length - 1) : 0;
  const currentMediaUrl = currentImages[safeMediaIndex] ?? null;
  const isCurrentMediaVideo = currentMediaUrl ? isNewsVideoUrl(currentMediaUrl) : false;
  const isCurrentMediaCensored = Boolean(
    currentMediaUrl &&
      currentPost?.censored_image_urls?.includes(currentMediaUrl) &&
      !revealedCensoredUrls.has(currentMediaUrl)
  );
  const isCurrentMediaExplicitlyCensored = Boolean(
    currentMediaUrl && currentPost?.censored_image_urls?.includes(currentMediaUrl)
  );

  // Notify parent when viewing a story so it is marked seen
  useEffect(() => {
    if (!isOpen || finished || !currentPost) return;
    onStoryViewed(currentPost.id);
  }, [isOpen, finished, currentPost?.id, onStoryViewed]);

  // Prefetch next feed page as user approaches the end of currently loaded stories
  useEffect(() => {
    if (!isOpen || finished) return;
    if (hasNextPage && !isFetchingNextPage && items.length > 0 && currentIndex >= items.length - 3) {
      onLoadMore();
    }
  }, [isOpen, finished, currentIndex, items.length, hasNextPage, isFetchingNextPage, onLoadMore]);

  // Reset per-story popovers when changing story
  useEffect(() => {
    setViewersOpen(false);
    setTextExpanded(false);
    elapsedMsRef.current = 0;
    lastFrameTimeRef.current = null;
    if (activeBarRef.current) {
      activeBarRef.current.style.transform = 'scaleX(0)';
    }
  }, [currentIndex, safeMediaIndex, finished]);

  // Keep comment notification badge synced when comments panel is open for a story
  useEffect(() => {
    if (isOpen && commentsOpen && currentPost) {
      onCommentsOpened(currentPost.id);
    }
  }, [isOpen, commentsOpen, currentPost?.id, onCommentsOpened]);

  const isPaused =
    !isOpen ||
    finished ||
    waitingForMore ||
    isManuallyPaused ||
    isHolding ||
    isTabHidden ||
    commentsOpen ||
    viewersOpen ||
    textExpanded;

  const slideDurationMs = useMemo(() => {
    if (!currentPost) return 7000;
    return getStorySlideDurationMs(currentPost, safeMediaIndex);
  }, [currentPost, safeMediaIndex]);

  const goNext = useCallback(() => {
    if (finished) return;
    if (currentImages.length > 0 && safeMediaIndex < currentImages.length - 1) {
      setMediaIndex(safeMediaIndex + 1);
      return;
    }
    if (currentIndex < items.length - 1) {
      setDirection(1);
      setCurrentIndex(currentIndex + 1);
      setMediaIndex(0);
      return;
    }
    if (hasNextPage) {
      setWaitingForMore(true);
      if (!isFetchingNextPage) {
        onLoadMore();
      }
      return;
    }
    setFinished(true);
  }, [
    finished,
    currentImages.length,
    safeMediaIndex,
    currentIndex,
    items.length,
    hasNextPage,
    isFetchingNextPage,
    onLoadMore,
  ]);

  const goPrev = useCallback(() => {
    if (waitingForMore) {
      setWaitingForMore(false);
      return;
    }
    if (finished) {
      setFinished(false);
      setDirection(-1);
      const lastIdx = Math.max(0, items.length - 1);
      const lastEntry = items[lastIdx]?.entry;
      const lastImages = lastEntry?.post.image_urls ?? [];
      setCurrentIndex(lastIdx);
      setMediaIndex(Math.max(0, lastImages.length - 1));
      return;
    }
    if (safeMediaIndex > 0) {
      setMediaIndex(safeMediaIndex - 1);
      return;
    }
    if (currentIndex > 0) {
      setDirection(-1);
      setCurrentIndex(currentIndex - 1);
      setMediaIndex(0);
      return;
    }
    // At first slide: restart progress cleanly
    elapsedMsRef.current = 0;
    lastFrameTimeRef.current = null;
    if (activeBarRef.current) {
      activeBarRef.current.style.transform = 'scaleX(0)';
    }
  }, [waitingForMore, finished, items, safeMediaIndex, currentIndex]);

  const goToStoryIndex = useCallback(
    (targetIdx: number) => {
      if (targetIdx < 0 || targetIdx >= items.length) return;
      setFinished(false);
      setWaitingForMore(false);
      setDirection(targetIdx >= currentIndex ? 1 : -1);
      setCurrentIndex(targetIdx);
      setMediaIndex(0);
    },
    [items.length, currentIndex]
  );

  const handleRestartFromBeginning = useCallback(() => {
    setFinished(false);
    setWaitingForMore(false);
    setDirection(-1);
    setCurrentIndex(0);
    setMediaIndex(0);
    setIsManuallyPaused(false);
    elapsedMsRef.current = 0;
  }, []);

  // Keep latest goNext in ref for the RAF timer loop
  const goNextRef = useRef(goNext);
  goNextRef.current = goNext;

  const currentPostId = currentPost?.id ?? null;
  const currentMediaCount = Math.max(1, currentImages.length);

  // Smooth compositor-only progress animation loop
  useEffect(() => {
    if (!isOpen || finished || waitingForMore || currentPostId === null) return;
    if (isPaused) {
      lastFrameTimeRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const delta = now - lastFrameTimeRef.current;
      lastFrameTimeRef.current = now;
      elapsedMsRef.current += Math.min(delta, 100);

      const slideFraction = Math.min(1, elapsedMsRef.current / slideDurationMs);
      const overallStoryProgress = (safeMediaIndex + slideFraction) / currentMediaCount;

      if (activeBarRef.current) {
        activeBarRef.current.style.transform = `scaleX(${overallStoryProgress})`;
      }

      if (elapsedMsRef.current >= slideDurationMs) {
        goNextRef.current();
        return;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      lastFrameTimeRef.current = null;
    };
  }, [
    isOpen,
    isPaused,
    finished,
    waitingForMore,
    currentPostId,
    currentMediaCount,
    safeMediaIndex,
    slideDurationMs,
  ]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (event.key === 'Escape') {
        if (commentsOpen) {
          setCommentsOpen(false);
        } else if (viewersOpen) {
          setViewersOpen(false);
        } else if (textExpanded) {
          setTextExpanded(false);
        } else {
          onClose();
        }
        return;
      }

      if (isTyping) return;

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.key === ' ') {
        event.preventDefault();
        setIsManuallyPaused((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, commentsOpen, viewersOpen, textExpanded, goNext, goPrev, onClose]);

  // Cleanup hold timer on unmount
  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const startedInteractive = isStoryInteractiveTarget(e.target);
    if (startedInteractive) {
      pointerStateRef.current = null;
      return;
    }

    clearHoldTimer();
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      wasHolding: false,
      startedInteractive: false,
    };

    holdTimerRef.current = window.setTimeout(() => {
      if (pointerStateRef.current && pointerStateRef.current.pointerId === e.pointerId) {
        pointerStateRef.current.wasHolding = true;
        setIsHolding(true);
      }
    }, HOLD_THRESHOLD_MS);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (Math.hypot(dx, dy) > 14) {
      clearHoldTimer();
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    clearHoldTimer();
    const state = pointerStateRef.current;
    pointerStateRef.current = null;
    if (!state || state.pointerId !== e.pointerId) {
      setIsHolding(false);
      return;
    }

    if (state.wasHolding) {
      setIsHolding(false);
      return;
    }

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    // Horizontal swipe -> jump between stories
    if (absDx >= 48 && absDx > absDy * 1.25) {
      if (dx < 0) {
        if (currentIndex < items.length - 1) {
          goToStoryIndex(currentIndex + 1);
        } else {
          goNext();
        }
      } else if (currentIndex > 0) {
        goToStoryIndex(currentIndex - 1);
      } else {
        goPrev();
      }
      return;
    }

    // Downward swipe -> close viewer (when full text reader isn't open)
    if (dy >= 96 && dy > absDx * 1.5 && !textExpanded && !commentsOpen) {
      onClose();
      return;
    }

    // Short tap -> left 32% previous, right 68% next (never when releasing on interactive controls)
    if (isStoryInteractiveTarget(e.target)) {
      return;
    }
    const elapsed = performance.now() - state.startTime;
    if (elapsed < HOLD_THRESHOLD_MS + 140 && Math.hypot(dx, dy) < 14) {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (relX < 0.32) {
        goPrev();
      } else {
        goNext();
      }
    }
  };

  const handleStagePointerCancel = () => {
    clearHoldTimer();
    pointerStateRef.current = null;
    setIsHolding(false);
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const progressWindow = getStoryProgressWindow(items.length, currentIndex, 16);
  const pinnedUnseenTotal = items.filter((item) => item.section === 'pinned_unseen').length;
  const prevPreviewEntry =
    !finished && currentIndex > 0
      ? (liveEntryById.get(items[currentIndex - 1].entry.post.id) ?? items[currentIndex - 1].entry)
      : null;
  const nextPreviewEntry =
    !finished && currentIndex < items.length - 1
      ? (liveEntryById.get(items[currentIndex + 1].entry.post.id) ?? items[currentIndex + 1].entry)
      : null;

  const isOwnPost = Boolean(
    currentPost && currentUserId !== null && currentUserId !== undefined && currentPost.author_id === currentUserId
  );
  const hasLongBody = Boolean(
    currentPost &&
      (currentPost.body.length > 220 || currentPost.body.split('\n').length > 4)
  );
  const hasMedia = currentImages.length > 0;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр новостей в формате Stories"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#060609]/96 backdrop-blur-2xl select-none overflow-hidden"
    >
      {/* Subtle ambient obsidian & gold vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(212,168,83,0.11)_0%,rgba(6,6,9,0)_52%)]"
      />

      {/* Desktop Top-Right Global Close Button (outside frame for quick exit) */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Закрыть Stories"
        className="hidden lg:inline-flex fixed top-5 right-6 z-30 items-center justify-center w-11 h-11 rounded-lg border border-white/15 bg-[#141419]/80 text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>

      {/* Main Responsive Stage: Optional Left Peek + Prev + Center Story Frame + Next + Optional Right Peek / Comments */}
      <div className="relative z-10 flex items-center justify-center w-full h-full lg:px-6 lg:py-5 gap-4 xl:gap-6">
        {/* XL Desktop Previous Story Peek Card */}
        {!commentsOpen && (
          <div className="hidden xl:flex w-48 justify-end shrink-0">
            {prevPreviewEntry ? (
              <button
                type="button"
                onClick={() => goToStoryIndex(currentIndex - 1)}
                className="group relative w-44 h-72 rounded-xl overflow-hidden border border-white/10 bg-[#121218]/80 hover:border-[#D4A853]/50 transition-all text-left opacity-55 hover:opacity-90 cursor-pointer"
                aria-label={`Предыдущая история: ${prevPreviewEntry.post.title}`}
              >
                {prevPreviewEntry.post.image_urls[0] &&
                !prevPreviewEntry.post.censored_image_urls?.includes(
                  prevPreviewEntry.post.image_urls[0]
                ) &&
                !isNewsVideoUrl(prevPreviewEntry.post.image_urls[0]) ? (
                  <img
                    src={prevPreviewEntry.post.image_urls[0]}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-45 group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090D] via-[#09090D]/70 to-[#09090D]/30" />
                <div className="relative h-full flex flex-col justify-between p-3.5">
                  <span className="text-[11px] font-mono tabular-nums text-[#9A968E]">
                    {currentIndex} / {items.length}
                  </span>
                  <div className="space-y-1">
                    <p className="text-[11px] text-[#D4A853] truncate">
                      {prevPreviewEntry.post.author_username}
                    </p>
                    <p className="font-display text-sm font-semibold text-[#F5F3EE] line-clamp-3 leading-snug">
                      {prevPreviewEntry.post.title}
                    </p>
                  </div>
                </div>
              </button>
            ) : (
              <div className="w-44" aria-hidden="true" />
            )}
          </div>
        )}

        {/* Desktop Previous Arrow */}
        <button
          type="button"
          onClick={goPrev}
          disabled={!finished && currentIndex === 0 && safeMediaIndex === 0}
          aria-label="Предыдущий слайд"
          className="hidden lg:inline-flex items-center justify-center w-12 h-12 rounded-full border border-white/15 bg-[#141419]/80 text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] disabled:opacity-25 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        {/* Central Story Frame */}
        <div
          className={`relative flex flex-col w-full h-[100dvh] lg:h-[min(94dvh,960px)] lg:rounded-2xl overflow-hidden bg-[#0D0D12] lg:border lg:border-white/15 lg:shadow-[0_24px_80px_rgba(0,0,0,0.75)] shrink-0 ${
            commentsOpen
              ? 'lg:w-[min(680px,43vw)] xl:w-[min(820px,52vw)] 2xl:w-[min(920px,56vw)]'
              : 'lg:w-[min(760px,74vw)] xl:w-[min(880px,50vw)] 2xl:w-[min(960px,56vw)]'
          }`}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerCancel}
        >
          {/* Top Progress Bar + Header Chrome */}
          <div
            data-story-interactive="true"
            className="relative z-20 px-3.5 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2.5 bg-gradient-to-b from-[#07070B]/95 via-[#07070B]/75 to-transparent"
          >
            {/* Bounded Segmented Progress Bar */}
            {items.length > 0 && (
              <div
                aria-hidden="true"
                className="flex items-center gap-1 mb-2.5"
              >
                {Array.from(
                  { length: progressWindow.endIndex - progressWindow.startIndex },
                  (_, offset) => {
                    const idx = progressWindow.startIndex + offset;
                    const isCompleted = finished || idx < currentIndex;
                    const isCurrent = !finished && idx === currentIndex;
                    const itemSection = items[idx]?.section;
                    const fillColor =
                      itemSection === 'pinned_unseen'
                        ? 'bg-[#E5BC6B]'
                        : 'bg-[#F5F3EE]';

                    return (
                      <button
                        key={items[idx]?.entry.post.id ?? idx}
                        type="button"
                        onClick={() => goToStoryIndex(idx)}
                        aria-label={`Перейти к истории ${idx + 1}`}
                        className="relative h-1 flex-1 rounded-full bg-white/20 overflow-hidden cursor-pointer hover:bg-white/30 transition-colors"
                      >
                        {isCompleted ? (
                          <div className={`h-full w-full ${fillColor}`} />
                        ) : isCurrent ? (
                          <div
                            ref={activeBarRef}
                            style={{ transform: 'scaleX(0)', transformOrigin: 'left center' }}
                            className={`h-full w-full will-change-transform ${fillColor}`}
                          />
                        ) : null}
                      </button>
                    );
                  }
                )}
              </div>
            )}

            {/* Top Metadata & Playback Controls */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                {finished ? (
                  <div className="flex items-center gap-2 text-xs text-[#9A968E]">
                    <span className="font-semibold text-[#F5F3EE]">Stories новостей</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {items.length} / {items.length}
                    </span>
                  </div>
                ) : currentPost && currentStory ? (
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs min-w-0">
                      {currentStory.section === 'pinned_unseen' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#E5BC6B] shrink-0">
                          <Pin className="w-3 h-3 shrink-0" />
                          <span>Закреплено</span>
                        </span>
                      ) : currentPost.is_pinned ? (
                        <span className="inline-flex items-center gap-1 font-medium text-[#D4A853] shrink-0">
                          <Pin className="w-3 h-3 shrink-0" />
                          <span>Закреплено</span>
                        </span>
                      ) : (
                        <span className="font-medium text-[#9A968E] shrink-0">Лента</span>
                      )}
                      {currentStory.isUnseen && (
                        <>
                          <span aria-hidden="true" className="text-[#68655F]">
                            ·
                          </span>
                          <span className="font-semibold text-[#34D399] shrink-0">Новый</span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-[#68655F]">
                        ·
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#9A968E] shrink-0">
                        {currentIndex + 1} / {items.length}
                        {hasNextPage ? '+' : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-[#9A968E] min-w-0">
                      <span className="font-semibold text-[#F5F3EE] truncate">
                        {currentPost.author_username}
                      </span>
                      <span aria-hidden="true" className="text-[#68655F] shrink-0">
                        ·
                      </span>
                      <span className="truncate">
                        {liveEntry?.formattedShortDate || liveEntry?.formattedDate}{' '}
                        {liveEntry?.formattedTime}
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Compact Header Action Buttons */}
              <div className="flex items-center gap-1 shrink-0">
                {!finished && currentPost?.is_pinned && currentUserId !== null && currentUserId !== undefined && (
                  <button
                    type="button"
                    disabled={collapsingPostId === currentPost.id}
                    onClick={() => onToggleCollapse(currentPost)}
                    title={
                      currentPost.collapsed_by_me
                        ? 'Развернуть закреплённый пост в ленте'
                        : 'Свернуть закреплённый пост в ленте'
                    }
                    aria-label={
                      currentPost.collapsed_by_me
                        ? 'Развернуть закреплённый пост'
                        : 'Свернуть закреплённый пост'
                    }
                    className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#D4A853] hover:bg-white/10 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {currentPost.collapsed_by_me ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronUp className="w-4 h-4" />
                    )}
                  </button>
                )}

                {!finished && (
                  <button
                    type="button"
                    onClick={() => setIsManuallyPaused((prev) => !prev)}
                    aria-label={isManuallyPaused ? 'Продолжить воспроизведение' : 'Пауза'}
                    title={isManuallyPaused ? 'Продолжить (Пробел)' : 'Пауза (Пробел)'}
                    className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#F5F3EE] hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {isManuallyPaused || isHolding ? (
                      <Play className="w-4 h-4 fill-current" />
                    ) : (
                      <Pause className="w-4 h-4" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть Stories"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#F5F3EE] hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Story Content Stage */}
          <div className="relative flex-1 min-h-0 overflow-hidden">
            {waitingForMore ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
                <Loader2 className="w-7 h-7 text-[#D4A853] animate-spin" />
                <p className="text-sm text-[#9A968E]">Загружаем следующие посты ленты...</p>
              </div>
            ) : finished || !currentPost ? (
              <div className="h-full flex flex-col items-center justify-center px-7 text-center bg-[radial-gradient(ellipse_at_center,rgba(212,168,83,0.12)_0%,rgba(13,13,18,0.98)_70%)]">
                <div className="w-12 h-0.5 bg-[#D4A853] mb-5" />
                <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                  Лента просмотрена
                </h2>
                <p className="mt-2.5 text-sm text-[#9A968E] max-w-xs leading-relaxed">
                  {pinnedUnseenTotal > 0
                    ? `Вы просмотрели закреплённые и все загруженные посты ленты (${items.length}).`
                    : `Вы дошли до конца загруженной ленты (${items.length}).`}
                </p>
                <div
                  data-story-interactive="true"
                  className="mt-7 flex flex-col sm:flex-row items-center gap-2.5 w-full max-w-xs"
                >
                  <button
                    type="button"
                    onClick={handleRestartFromBeginning}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Смотреть сначала</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-white/15 bg-[#141419]/80 hover:border-[#D4A853]/60 text-[#F5F3EE] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>К ленте</span>
                  </button>
                </div>
              </div>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`${currentPost.id}-${safeMediaIndex}`}
                  initial={
                    prefersReducedMotion
                      ? false
                      : { opacity: 0, x: direction * 18 }
                  }
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: direction * -18 }
                  }
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="relative h-full w-full flex flex-col"
                >
                  {hasMedia && currentMediaUrl ? (
                    <>
                      {/* Media Canvas (uncropped contain + ambient blurred backdrop for non-censored photos) */}
                      <div className="relative flex-1 min-h-0 flex items-center justify-center bg-[#08080C] overflow-hidden">
                        {!isCurrentMediaCensored &&
                          !isCurrentMediaVideo &&
                          !failedUrls[currentMediaUrl] && (
                            <img
                              src={currentMediaUrl}
                              alt=""
                              aria-hidden="true"
                              referrerPolicy="no-referrer"
                              className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-22"
                            />
                          )}

                        {isCurrentMediaCensored ? (
                          <div
                            data-story-interactive="true"
                            className="relative z-10 w-[86%] max-w-sm rounded-xl border border-[#D4A853]/35 bg-[radial-gradient(ellipse_at_center,rgba(212,168,83,0.14)_0%,rgba(14,14,19,0.96)_72%)] p-6 text-center space-y-3"
                          >
                            <EyeOff className="w-9 h-9 text-[#D4A853] mx-auto" />
                            <div className="space-y-1">
                              <p className="text-base font-semibold text-[#F5F3EE]">
                                {isCurrentMediaVideo ? 'GIF скрыта' : 'Изображение скрыто'}
                              </p>
                              <p className="text-xs text-[#9A968E]">
                                Автор отметил медиафайл как скрытый
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRevealCensoredImage(currentMediaUrl)}
                              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Eye className="w-4 h-4 shrink-0" />
                              <span>Показать</span>
                            </button>
                          </div>
                        ) : isCurrentMediaVideo ? (
                          <NewsGifVideo
                            key={currentMediaUrl}
                            src={currentMediaUrl}
                            active={!isPaused}
                            ariaLabel={currentPost.title}
                            className="relative z-10 max-w-full max-h-full object-contain"
                          />
                        ) : failedUrls[currentMediaUrl] ? (
                          <div className="relative z-10 px-6 text-center text-xs text-[#9A968E]">
                            Не удалось загрузить изображение
                          </div>
                        ) : (
                          <img
                            src={currentMediaUrl}
                            alt={currentPost.title}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedUrls((prev) => ({ ...prev, [currentMediaUrl]: true }))
                            }
                            className="relative z-10 max-w-full max-h-full object-contain"
                          />
                        )}

                        {/* Re-hide censored media button once revealed */}
                        {isCurrentMediaExplicitlyCensored && !isCurrentMediaCensored && (
                          <button
                            type="button"
                            data-story-interactive="true"
                            onClick={() => onHideCensoredImage(currentMediaUrl)}
                            className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#0B0B0E]/80 text-xs text-[#F5F3EE] hover:border-[#D4A853] transition-colors cursor-pointer"
                          >
                            <EyeOff className="w-3.5 h-3.5 shrink-0" />
                            <span>Скрыть</span>
                          </button>
                        )}

                        {/* Multi-media indicator inside current post */}
                        {currentImages.length > 1 && (
                          <div
                            data-story-interactive="true"
                            className="absolute top-3 left-3 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B0B0E]/75 border border-white/10"
                          >
                            <span className="font-mono text-[11px] tabular-nums text-[#F5F3EE]">
                              {safeMediaIndex + 1} / {currentImages.length}
                            </span>
                            <div className="flex items-center gap-1 ml-1">
                              {currentImages.map((url, idx) => (
                                <button
                                  key={`${url}-${idx}`}
                                  type="button"
                                  onClick={() => setMediaIndex(idx)}
                                  aria-label={`Медиа ${idx + 1} из ${currentImages.length}`}
                                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                    idx === safeMediaIndex
                                      ? 'w-4 bg-[#D4A853]'
                                      : 'w-1.5 bg-white/35 hover:bg-white/60'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Bottom Editorial Text Scrim */}
                      <div
                        data-story-interactive="true"
                        className="relative z-20 px-4 pt-4 pb-3 bg-gradient-to-t from-[#0B0B0E] via-[#0B0B0E]/95 to-[#0B0B0E]/82 border-t border-white/[0.06]"
                      >
                        <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] leading-snug line-clamp-2">
                          {currentPost.title}
                        </h2>
                        {currentPost.body.trim().length > 0 && (
                          <div className="mt-1.5">
                            <p className="text-sm text-[#D6D1C7] leading-relaxed whitespace-pre-wrap break-words line-clamp-3">
                              {currentPost.body}
                            </p>
                            {hasLongBody && (
                              <button
                                type="button"
                                onClick={() => setTextExpanded(true)}
                                className="mt-1.5 text-xs font-semibold text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
                              >
                                Читать полностью
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    /* Text-Only Editorial Story Layout */
                    <div className="relative h-full flex flex-col justify-center px-6 py-6 bg-[radial-gradient(ellipse_at_top,rgba(212,168,83,0.14)_0%,rgba(14,14,19,0.98)_65%)]">
                      <div className="w-10 h-0.5 bg-[#D4A853] mb-4 shrink-0" />
                      <h2 className="font-display text-2xl sm:text-[26px] font-semibold text-[#F5F3EE] leading-tight shrink-0">
                        {currentPost.title}
                      </h2>
                      {currentPost.body.trim().length > 0 && (
                        <div
                          data-story-interactive="true"
                          className="mt-4 overflow-y-auto pr-1 max-h-[54vh] text-[15px] text-[#E6E1D6] leading-relaxed whitespace-pre-wrap break-words"
                        >
                          {currentPost.body}
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            )}

            {/* Expanded Full-Text Overlay for Long Media Posts */}
            <AnimatePresence>
              {textExpanded && currentPost && (
                <motion.div
                  data-story-interactive="true"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
                  transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                  className="absolute inset-0 z-30 flex flex-col bg-[#0C0C11]/96 backdrop-blur-xl"
                >
                  <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
                    <span className="text-xs font-semibold text-[#D4A853] truncate">
                      {currentPost.author_username} · полный текст
                    </span>
                    <button
                      type="button"
                      onClick={() => setTextExpanded(false)}
                      aria-label="Свернуть текст"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#F5F3EE] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                    <h2 className="font-display text-xl font-semibold text-[#F5F3EE] leading-snug">
                      {currentPost.title}
                    </h2>
                    <p className="text-sm text-[#E6E1D6] leading-relaxed whitespace-pre-wrap break-words">
                      {currentPost.body}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Viewers Popover */}
            <AnimatePresence>
              {viewersOpen && currentPost && (
                <motion.div
                  data-story-interactive="true"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="absolute inset-x-3 bottom-3 z-30 rounded-xl border border-white/15 bg-[#121218]/96 backdrop-blur-xl p-4 shadow-2xl"
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-semibold text-[#F5F3EE]">
                      Просмотры ({currentPost.views_count})
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewersOpen(false)}
                      aria-label="Закрыть список просмотров"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {currentPost.viewer_usernames.length > 0 ? (
                    <div className="max-h-36 overflow-y-auto flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-[#D6D1C7]">
                      {currentPost.viewer_usernames.map((username) => (
                        <span key={username}>{username}</span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#9A968E]">Пока никто не просмотрел.</p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom Thumb-Zone Action Bar */}
          {!finished && currentPost && (
            <div
              data-story-interactive="true"
              className="relative z-20 flex items-center justify-between gap-2 px-3.5 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] bg-[#0B0B0E] border-t border-white/[0.08]"
            >
              <div className="flex items-center gap-1.5">
                {/* Like Button */}
                {isOwnPost ? (
                  <div
                    title="Нельзя лайкать собственный пост"
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs text-[#9A968E] font-mono tabular-nums"
                  >
                    <Heart className="w-4 h-4 text-[#FB7185]/70" />
                    <span>{currentPost.likes_count}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={likingPostId === currentPost.id || !currentUserId}
                    onClick={() => onToggleLike(currentPost.id)}
                    title={
                      currentPost.liked_by_me
                        ? 'Убрать лайк'
                        : `Поставить лайк (+${coinsPerLike} Е автору)`
                    }
                    className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                      currentPost.liked_by_me
                        ? 'bg-[#FB7185]/15 text-[#FB7185] border border-[#FB7185]/35'
                        : 'text-[#F5F3EE] hover:bg-white/10 border border-transparent'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 shrink-0 ${currentPost.liked_by_me ? 'fill-current' : ''}`}
                    />
                    <span className="font-mono tabular-nums">{currentPost.likes_count}</span>
                  </button>
                )}

                {/* Comments Button */}
                <button
                  type="button"
                  onClick={() => setCommentsOpen((prev) => !prev)}
                  aria-label={`Комментарии (${currentPost.comments_count})`}
                  className={`relative inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    commentsOpen
                      ? 'bg-[#D4A853]/20 text-[#D4A853] border border-[#D4A853]/40'
                      : 'text-[#F5F3EE] hover:bg-white/10 border border-transparent'
                  }`}
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span className="font-mono tabular-nums">{currentPost.comments_count}</span>
                  {unreadCommentPostIds.has(currentPost.id) && !commentsOpen && (
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-[#34D399] shrink-0"
                    />
                  )}
                </button>

                {/* Views Button */}
                <button
                  type="button"
                  onClick={() => setViewersOpen((prev) => !prev)}
                  aria-label={`Просмотры (${currentPost.views_count})`}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    viewersOpen
                      ? 'bg-white/15 text-[#F5F3EE]'
                      : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/10'
                  }`}
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span className="font-mono tabular-nums">{currentPost.views_count}</span>
                </button>
              </div>

              {/* Jump to Post in Feed */}
              <button
                type="button"
                onClick={() => onJumpToPost(currentPost.id)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-white/15 bg-[#141419] hover:border-[#D4A853]/60 text-xs font-medium text-[#F5F3EE] hover:text-[#D4A853] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>К посту</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          )}

          {/* Mobile Bottom-Sheet Comments Drawer (inside Story frame on < lg) */}
          <AnimatePresence>
            {commentsOpen && currentPost && (
              <motion.div
                data-story-interactive="true"
                initial={prefersReducedMotion ? false : { y: '100%' }}
                animate={{ y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
                transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                className="lg:hidden absolute inset-x-0 bottom-0 z-40 flex flex-col max-h-[78dvh] rounded-t-2xl border-t border-white/15 bg-[#111117] shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 shrink-0">
                  <span className="text-sm font-semibold text-[#F5F3EE]">
                    Комментарии ({currentPost.comments_count})
                  </span>
                  <button
                    type="button"
                    onClick={() => setCommentsOpen(false)}
                    aria-label="Закрыть комментарии"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto px-4 py-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
                  <NewsPostComments postId={currentPost.id} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Desktop Next Arrow */}
        <button
          type="button"
          onClick={goNext}
          disabled={finished}
          aria-label="Следующий слайд"
          className="hidden lg:inline-flex items-center justify-center w-12 h-12 rounded-full border border-white/15 bg-[#141419]/80 text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] disabled:opacity-25 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Desktop Docked Comments Side Panel (when comments open on >= lg) */}
        <AnimatePresence>
          {commentsOpen && currentPost && (
            <motion.aside
              initial={prefersReducedMotion ? false : { opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="hidden lg:flex flex-col w-[380px] h-[min(92dvh,840px)] rounded-2xl border border-white/15 bg-[#111117]/95 backdrop-blur-xl shadow-2xl overflow-hidden shrink-0"
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-white/10 shrink-0">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F5F3EE]">
                    Комментарии ({currentPost.comments_count})
                  </p>
                  <p className="text-xs text-[#9A968E] truncate">{currentPost.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCommentsOpen(false)}
                  aria-label="Закрыть панель комментариев"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3">
                <NewsPostComments postId={currentPost.id} />
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* XL Desktop Next Story Peek Card (hidden when desktop comments panel is open) */}
        {!commentsOpen && (
          <div className="hidden xl:flex w-48 justify-start shrink-0">
            {nextPreviewEntry ? (
              <button
                type="button"
                onClick={() => goToStoryIndex(currentIndex + 1)}
                className="group relative w-44 h-72 rounded-xl overflow-hidden border border-white/10 bg-[#121218]/80 hover:border-[#D4A853]/50 transition-all text-left opacity-55 hover:opacity-90 cursor-pointer"
                aria-label={`Следующая история: ${nextPreviewEntry.post.title}`}
              >
                {nextPreviewEntry.post.image_urls[0] &&
                !nextPreviewEntry.post.censored_image_urls?.includes(
                  nextPreviewEntry.post.image_urls[0]
                ) &&
                !isNewsVideoUrl(nextPreviewEntry.post.image_urls[0]) ? (
                  <img
                    src={nextPreviewEntry.post.image_urls[0]}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-45 group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090D] via-[#09090D]/70 to-[#09090D]/30" />
                <div className="relative h-full flex flex-col justify-between p-3.5">
                  <span className="text-[11px] font-mono tabular-nums text-[#9A968E]">
                    {currentIndex + 2} / {items.length}
                  </span>
                  <div className="space-y-1">
                    <p className="text-[11px] text-[#D4A853] truncate">
                      {nextPreviewEntry.post.author_username}
                    </p>
                    <p className="font-display text-sm font-semibold text-[#F5F3EE] line-clamp-3 leading-snug">
                      {nextPreviewEntry.post.title}
                    </p>
                  </div>
                </div>
              </button>
            ) : (
              <div className="w-44" aria-hidden="true" />
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
