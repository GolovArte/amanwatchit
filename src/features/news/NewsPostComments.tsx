import React, { useMemo, useState } from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { CornerDownRight, Heart, Loader2, MessageSquare, Send, Trash2, X } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import type { NewsPostCommentDTO, NewsPostDTO } from '../../types';

const MAX_COMMENT_LENGTH = 2000;
const MAX_VISUAL_DEPTH = 4;

interface CommentNode {
  comment: NewsPostCommentDTO;
  children: CommentNode[];
}

function buildCommentTree(comments: NewsPostCommentDTO[]): CommentNode[] {
  const byId = new Map<number, CommentNode>();
  const roots: CommentNode[] = [];

  for (const comment of comments) {
    byId.set(comment.id, { comment, children: [] });
  }

  for (const comment of comments) {
    const node = byId.get(comment.id)!;
    const parent =
      comment.parent_comment_id !== null ? byId.get(comment.parent_comment_id) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

function formatCommentDate(iso: string): string {
  const normalized = iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function updatePostCommentsCount(
  queryClient: ReturnType<typeof useQueryClient>,
  postId: number,
  commentsCount: number
) {
  queryClient.setQueriesData<InfiniteData<NewsPostDTO[]> | NewsPostDTO[]>(
    { queryKey: ['news-posts'] },
    (prev) => {
      if (!prev) return prev;
      if (Array.isArray(prev)) {
        return prev.map((p) => (p.id === postId ? { ...p, comments_count: commentsCount } : p));
      }
      if ('pages' in prev && Array.isArray(prev.pages)) {
        return {
          ...prev,
          pages: prev.pages.map((page) =>
            page.map((p) => (p.id === postId ? { ...p, comments_count: commentsCount } : p))
          ),
        };
      }
      return prev;
    }
  );
  queryClient.setQueryData<NewsPostDTO>(['news-post', postId], (prev) =>
    prev ? { ...prev, comments_count: commentsCount } : prev
  );
}

interface NewsPostCommentsProps {
  postId: number;
}

export function NewsPostComments({ postId }: NewsPostCommentsProps) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [newCommentText, setNewCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: number; username: string } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const commentsQuery = useQuery({
    queryKey: ['news-post-comments', postId],
    queryFn: () => api.listNewsPostComments(postId),
    staleTime: 15_000,
  });

  const createCommentMutation = useMutation({
    mutationFn: (payload: { body: string; parent_comment_id?: number | null }) =>
      api.createNewsPostComment(postId, payload),
    onSuccess: (res, variables) => {
      queryClient.setQueryData<NewsPostCommentDTO[]>(['news-post-comments', postId], (prev) =>
        prev ? [...prev, res.comment] : [res.comment]
      );
      updatePostCommentsCount(queryClient, postId, res.comments_count);
      if (variables.parent_comment_id) {
        setReplyText('');
        setReplyTarget(null);
      } else {
        setNewCommentText('');
      }
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось отправить комментарий.';
      notify(msg, 'error');
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId: number) => api.deleteNewsPostComment(postId, commentId),
    onSuccess: (res) => {
      setConfirmDeleteId(null);
      updatePostCommentsCount(queryClient, postId, res.comments_count);
      void queryClient.invalidateQueries({ queryKey: ['news-post-comments', postId] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось удалить комментарий.';
      notify(msg, 'error');
    },
  });

  const likeCommentMutation = useMutation({
    mutationFn: (commentId: number) => api.toggleNewsPostCommentLike(postId, commentId),
    onSuccess: (res) => {
      queryClient.setQueryData<NewsPostCommentDTO[]>(['news-post-comments', postId], (prev) =>
        prev ? prev.map((c) => (c.id === res.comment.id ? res.comment : c)) : prev
      );
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось обновить лайк комментария.';
      notify(msg, 'error');
    },
  });

  const commentTree = useMemo(
    () => buildCommentTree(commentsQuery.data ?? []),
    [commentsQuery.data]
  );

  const submitRoot = () => {
    const trimmed = newCommentText.trim();
    if (!trimmed || createCommentMutation.isPending) return;
    createCommentMutation.mutate({ body: trimmed, parent_comment_id: null });
  };

  const handleSubmitRoot = (e: React.FormEvent) => {
    e.preventDefault();
    submitRoot();
  };

  const submitReply = (parentCommentId: number) => {
    const trimmed = replyText.trim();
    if (!trimmed || createCommentMutation.isPending) return;
    createCommentMutation.mutate({ body: trimmed, parent_comment_id: parentCommentId });
  };

  const handleSubmitReply = (e: React.FormEvent, parentCommentId: number) => {
    e.preventDefault();
    submitReply(parentCommentId);
  };

  const renderCommentNode = (node: CommentNode, depth: number) => {
    const { comment, children } = node;
    const isAdmin = user?.role === 'admin';
    const canDelete = Boolean(isAdmin || (user && comment.author_id === user.id));
    const isReplyingHere = replyTarget?.id === comment.id;
    const isConfirmingDelete = confirmDeleteId === comment.id;
    const shouldIndent = depth > 0 && depth <= MAX_VISUAL_DEPTH;

    return (
      <div
        key={comment.id}
        className={shouldIndent ? 'ml-4 sm:ml-6 pl-3 border-l border-white/10 space-y-2' : 'space-y-2'}
      >
        <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/55 px-3 py-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#9A968E] min-w-0">
              {depth > 0 && (
                <CornerDownRight className="w-3 h-3 text-[#68655F] shrink-0" />
              )}
              <span className="font-semibold text-[#F5F3EE]">{comment.author_username}</span>
              {comment.author_role === 'admin' && (
                <span className="text-[#D4A853]">Админ</span>
              )}
              <span aria-hidden="true">·</span>
              <time dateTime={comment.created_at} className="font-mono tabular-nums text-[#68655F]">
                {formatCommentDate(comment.created_at)}
              </time>
            </div>

            {canDelete && (
              <div className="flex items-center gap-1 shrink-0">
                {!isConfirmingDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(comment.id)}
                    title="Удалить комментарий"
                    aria-label="Удалить комментарий"
                    className="p-1 rounded text-[#68655F] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={deleteCommentMutation.isPending}
                      onClick={() => deleteCommentMutation.mutate(comment.id)}
                      className="px-1.5 py-0.5 rounded bg-[#EF4444] text-white text-[10px] font-semibold hover:bg-[#DC2626] disabled:opacity-50 cursor-pointer"
                    >
                      Удалить
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-1.5 py-0.5 rounded border border-white/15 text-[10px] text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                    >
                      Отмена
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <p className="text-xs sm:text-[13px] text-[#E6E1D6] leading-relaxed whitespace-pre-wrap break-words">
            {comment.body}
          </p>

          <div className="pt-0.5 flex items-center gap-3">
            <button
              type="button"
              disabled={
                likeCommentMutation.isPending && likeCommentMutation.variables === comment.id
              }
              onClick={() => likeCommentMutation.mutate(comment.id)}
              aria-pressed={comment.liked_by_me}
              aria-label={
                comment.liked_by_me ? 'Убрать лайк с комментария' : 'Поставить лайк комментарию'
              }
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                comment.liked_by_me
                  ? 'border-[#FB7185]/45 bg-[#FB7185]/12 text-[#FDA4AF] hover:bg-[#FB7185]/18'
                  : 'border-white/10 bg-[#141419]/60 text-[#9A968E] hover:border-[#FB7185]/45 hover:text-[#FDA4AF]'
              }`}
            >
              <Heart
                className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                  comment.liked_by_me ? 'fill-[#FB7185] text-[#FB7185] scale-105' : ''
                }`}
              />
              {comment.likes_count > 0 && (
                <span className="font-mono tabular-nums font-semibold">
                  {comment.likes_count}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (isReplyingHere) {
                  setReplyTarget(null);
                  setReplyText('');
                } else {
                  setReplyTarget({ id: comment.id, username: comment.author_username });
                  setReplyText('');
                }
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9A968E] hover:text-[#D4A853] transition-colors cursor-pointer"
            >
              <CornerDownRight className="w-3 h-3 shrink-0" />
              <span>{isReplyingHere ? 'Отменить ответ' : 'Ответить'}</span>
            </button>
          </div>

          {isReplyingHere && (
            <form
              onSubmit={(e) => handleSubmitReply(e, comment.id)}
              className="pt-2 space-y-2 border-t border-white/[0.06]"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9A968E]">
                <span>
                  Ответ пользователю{' '}
                  <span className="font-semibold text-[#D4A853]">{comment.author_username}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTarget(null);
                    setReplyText('');
                  }}
                  aria-label="Закрыть поле ответа"
                  className="text-[#68655F] hover:text-[#F5F3EE] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    submitReply(comment.id);
                  }
                }}
                rows={2}
                maxLength={MAX_COMMENT_LENGTH}
                autoFocus
                placeholder="Напишите ответ..."
                className="w-full resize-y rounded-lg border border-white/12 bg-[#141419]/85 px-3 py-2 text-xs sm:text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853]/65 focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono tabular-nums text-[#68655F]">
                  {replyText.length}/{MAX_COMMENT_LENGTH}
                </span>
                <button
                  type="submit"
                  disabled={!replyText.trim() || createCommentMutation.isPending}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E2BC6C] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {createCommentMutation.isPending ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Send className="w-3 h-3" />
                  )}
                  <span>Отправить</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {children.length > 0 && (
          <div className="space-y-2">{children.map((child) => renderCommentNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="pt-3 border-t border-white/[0.07] space-y-3">
      {/* New top-level comment form (text only) */}
      <form onSubmit={handleSubmitRoot} className="space-y-2">
        <textarea
          value={newCommentText}
          onChange={(e) => setNewCommentText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              submitRoot();
            }
          }}
          rows={2}
          maxLength={MAX_COMMENT_LENGTH}
          placeholder="Написать комментарий к посту (только текст)..."
          className="w-full resize-y rounded-lg border border-white/12 bg-[#0B0B0E]/70 px-3 py-2 text-xs sm:text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853]/65 focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
            {newCommentText.length}/{MAX_COMMENT_LENGTH}
          </span>
          <button
            type="submit"
            disabled={!newCommentText.trim() || createCommentMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E2BC6C] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {createCommentMutation.isPending && !replyTarget ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Отправить</span>
          </button>
        </div>
      </form>

      {/* Comments list */}
      {commentsQuery.isLoading ? (
        <div className="flex items-center gap-2 py-2 text-xs text-[#9A968E]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4A853]" />
          <span>Загружаем комментарии...</span>
        </div>
      ) : commentsQuery.isError ? (
        <div className="text-xs text-[#FCA5A5] py-1">
          Не удалось загрузить комментарии.{' '}
          <button
            type="button"
            onClick={() => void commentsQuery.refetch()}
            className="underline hover:text-white cursor-pointer"
          >
            Повторить
          </button>
        </div>
      ) : commentTree.length === 0 ? (
        <div className="flex items-center gap-2 py-2 text-xs text-[#68655F]">
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          <span>Пока нет комментариев. Станьте первым!</span>
        </div>
      ) : (
        <div className="space-y-2">{commentTree.map((node) => renderCommentNode(node, 0))}</div>
      )}
    </div>
  );
}
