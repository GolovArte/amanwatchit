import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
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

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export interface TimelineNewsPostEntry {
  post: NewsPostDTO;
  date: Date;
  formattedDate: string;
  formattedTime: string;
}

interface NewsPostTimelineCardProps {
  entry: TimelineNewsPostEntry;
  isAdmin: boolean;
  isOwnPost: boolean;
  canEdit: boolean;
  canDelete: boolean;
  coinsPerLike: number;
  isLiking: boolean;
  isConfirmingDelete: boolean;
  isUpdating: boolean;
  isDeleting: boolean;
  hasUnreadCommentNotif?: boolean;
  forceOpenComments?: boolean;
  onCommentsOpened?: (postId: number) => void;
  onToggleLike: (postId: number) => void;
  onTogglePin: (post: NewsPostDTO) => void;
  onStartEdit: (post: NewsPostDTO) => void;
  onRequestDelete: (postId: number) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (postId: number) => void;
  onOpenLightbox: (images: string[], index: number) => void;
}

function NewsTimelineImageGallery({
  images,
  postTitle,
  onOpenLightbox,
}: {
  images: string[];
  postTitle: string;
  onOpenLightbox: (images: string[], index: number) => void;
}) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex((prev) => (images.length === 0 ? 0 : Math.min(prev, images.length - 1)));
  }, [images.length]);

  if (images.length === 0) return null;

  const safeIndex = Math.min(activeIndex, images.length - 1);
  const currentUrl = images[safeIndex];
  const currentFailed = Boolean(failedUrls[currentUrl]);
  const hasMultiple = images.length > 1;

  const handlePrev = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev + 1) % images.length);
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

  return (
    <div className="pt-1 space-y-2.5" onKeyDown={handleKeyDown}>
      <div className="group/stage relative overflow-hidden rounded-lg border border-white/[0.08] bg-[#09090C]">
        <button
          type="button"
          onClick={() => onOpenLightbox(images, safeIndex)}
          aria-label={
            hasMultiple
              ? `Открыть изображение ${safeIndex + 1} из ${images.length} на весь экран`
              : 'Открыть изображение на весь экран'
          }
          className="group/img relative block w-full overflow-hidden bg-[#09090C] text-left focus-visible:outline-2 focus-visible:outline-[#D4A853] cursor-pointer"
        >
          {currentFailed ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-14 px-3 text-xs text-[#9A968E] bg-[#101015]">
              <ImagePlus className="w-5 h-5 text-[#68655F]" />
              <span>Не удалось загрузить изображение</span>
            </div>
          ) : (
            <img
              key={`${currentUrl}-${safeIndex}`}
              src={currentUrl}
              alt={
                postTitle
                  ? `${postTitle} — изображение ${safeIndex + 1}`
                  : `Изображение ${safeIndex + 1}`
              }
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFailedUrls((prev) => ({ ...prev, [currentUrl]: true }))}
              className="w-full max-h-[460px] object-contain bg-[#09090C] transition-transform duration-300 ease-out group-hover/img:scale-[1.015]"
            />
          )}
        </button>

        {hasMultiple && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 font-mono text-[11px] font-semibold tabular-nums text-[#F5F3EE] shadow-md"
            >
              {safeIndex + 1} / {images.length}
            </span>

            <button
              type="button"
              onClick={handlePrev}
              aria-label="Предыдущее изображение"
              title="Предыдущее изображение"
              className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full border border-white/20 bg-black/70 backdrop-blur-md text-[#F5F3EE] hover:bg-[#D4A853] hover:border-[#D4A853] hover:text-[#0B0B0E] flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.55)] opacity-0 group-hover/stage:opacity-100 focus-visible:opacity-100 transition-all duration-200 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Следующее изображение"
              title="Следующее изображение"
              className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full border border-white/20 bg-black/70 backdrop-blur-md text-[#F5F3EE] hover:bg-[#D4A853] hover:border-[#D4A853] hover:text-[#0B0B0E] flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.55)] opacity-0 group-hover/stage:opacity-100 focus-visible:opacity-100 transition-all duration-200 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {hasMultiple && (
        <div
          role="tablist"
          aria-label="Выбор изображения поста"
          className="flex items-center justify-center flex-wrap gap-2 pt-0.5"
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
                onClick={() => setActiveIndex(idx)}
                className={`h-2.5 rounded-full transition-all duration-200 focus-visible:outline-2 focus-visible:outline-[#D4A853] focus-visible:outline-offset-2 cursor-pointer ${
                  isSelected
                    ? 'w-11 sm:w-12 bg-[#D4A853] border border-[#F5E0B3]/80 shadow-[0_0_14px_rgba(212,168,83,0.65)]'
                    : 'w-6 sm:w-7 bg-white/25 hover:bg-white/50 border border-white/15'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export function NewsPostTimelineCard({
  entry,
  isAdmin,
  isOwnPost,
  canEdit,
  canDelete,
  coinsPerLike,
  isLiking,
  isConfirmingDelete,
  isUpdating,
  isDeleting,
  hasUnreadCommentNotif = false,
  forceOpenComments = false,
  onCommentsOpened,
  onToggleLike,
  onTogglePin,
  onStartEdit,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onOpenLightbox,
}: NewsPostTimelineCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLElement | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(forceOpenComments);
  const { post, formattedDate, formattedTime } = entry;
  const wasEdited = post.updated_at !== post.created_at;

  useEffect(() => {
    if (forceOpenComments) {
      setCommentsOpen(true);
    }
  }, [forceOpenComments]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (prefersReducedMotion || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    cardRef.current.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    cardRef.current.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  return (
    <motion.article
      id={`news-post-${post.id}`}
      ref={cardRef}
      layout="position"
      onMouseMove={handleMouseMove}
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
      className={`winner-timeline-card overflow-visible hover:z-20 focus-within:z-20 rounded-xl border bg-[#141419]/40 backdrop-blur-md transition-all duration-200 ${
        post.is_pinned
          ? 'border-[#D4A853]/50 shadow-[0_14px_40px_rgba(0,0,0,0.45),0_0_28px_rgba(212,168,83,0.1)] hover:bg-[#141419]/50 hover:border-[#D4A853]/80'
          : 'border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.38)] hover:bg-[#141419]/50 hover:border-[#D4A853]/50'
      }`}
    >
      <div className="relative z-10 p-4 sm:p-5 space-y-3.5">
        {/* Header metadata (nickname + date & time) + actions */}
        <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9A968E] min-w-0">
            {post.is_pinned && (
              <>
                <span className="inline-flex items-center gap-1 text-[#D4A853] font-semibold">
                  <Pin className="w-3 h-3 shrink-0" />
                  <span>Закреплено</span>
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="font-semibold text-[#F5F3EE]">{post.author_username}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={post.created_at} className="font-mono tabular-nums text-[#9A968E]">
              {formattedDate}, {formattedTime}
            </time>
            <span aria-hidden="true">·</span>
            <span className={post.author_role === 'admin' ? 'text-[#D4A853]' : 'text-[#9A968E]'}>
              {post.author_role === 'admin' ? 'Администратор' : 'Автор'}
            </span>
            {wasEdited && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#68655F]">изменено</span>
              </>
            )}
          </div>

          {(canEdit || canDelete || isAdmin) && (
            <div className="flex items-center gap-0.5 shrink-0">
              {isAdmin && (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onTogglePin(post)}
                  title={post.is_pinned ? 'Открепить' : 'Закрепить вверху'}
                  aria-label={post.is_pinned ? 'Открепить новость' : 'Закрепить новость'}
                  className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#D4A853] hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-40"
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
                  className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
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
                  className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors cursor-pointer"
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

        {/* Post Title */}
        {post.title && (
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] leading-snug">
            {post.title}
          </h2>
        )}

        {/* Post Body */}
        {post.body && (
          <p className="text-sm sm:text-[15px] text-[#E6E1D6] leading-relaxed whitespace-pre-wrap break-words">
            {post.body}
          </p>
        )}

        {/* Attached Images */}
        <NewsTimelineImageGallery
          images={post.image_urls}
          postTitle={post.title}
          onOpenLightbox={onOpenLightbox}
        />

        {/* Post Like & Views Action Bar */}
        <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            {isOwnPost ? (
              <div className="inline-flex items-center gap-2 text-xs text-[#9A968E]">
                <span
                  title="Нельзя ставить лайк на свой собственный пост"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#0B0B0E]/45 text-[#9A968E] select-none"
                >
                  <Heart className="w-3.5 h-3.5 text-[#68655F] shrink-0" />
                  <span className="font-mono tabular-nums font-medium text-[#D4D0C8]">
                    {post.likes_count}
                  </span>
                </span>
                <span className="text-[11px] text-[#68655F]">Ваш пост</span>
              </div>
            ) : (
              <button
                type="button"
                disabled={isLiking}
                onClick={() => onToggleLike(post.id)}
                aria-pressed={post.liked_by_me}
                aria-label={
                  post.liked_by_me ? 'Убрать лайк с поста' : 'Поставить лайк на пост'
                }
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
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
                <span>{post.liked_by_me ? 'Нравится' : 'Лайк'}</span>
                <span className="font-mono tabular-nums font-semibold">
                  {post.likes_count}
                </span>
              </button>
            )}

            {!isOwnPost && coinsPerLike > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-[#9A968E]">
                +{coinsPerLike} Е автору за лайк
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
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                commentsOpen
                  ? 'border-[#D4A853]/55 bg-[#D4A853]/12 text-[#F5E0B3] hover:bg-[#D4A853]/18'
                  : hasUnreadCommentNotif
                    ? 'border-[#34D399]/60 bg-[#10B981]/14 text-[#A7F3D0] hover:bg-[#10B981]/22'
                    : 'border-white/12 bg-[#0B0B0E]/50 text-[#D4D0C8] hover:border-[#D4A853]/45 hover:text-[#F5F3EE]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>Комментарии</span>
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
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#0B0B0E]/45 text-xs text-[#9A968E] hover:border-[#D4A853]/45 hover:text-[#F5F3EE] focus-visible:outline-2 focus-visible:outline-[#D4A853] transition-colors cursor-default"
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
      </div>
    </motion.article>
  );
}
