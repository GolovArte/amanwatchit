import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Gift, MessageSquare, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useToast } from './Layout';

interface MarqueeItem {
  id: string;
  kind: 'trade' | 'shop' | 'comment' | 'inventory';
  tag: string;
  text: string;
  to: string;
}

export function NotificationMarqueeBar() {
  const { user } = useAuth();
  const { notify } = useToast();

  const initializedRef = useRef(false);
  const lastShopAnnouncementIdRef = useRef<number | null>(null);
  const lastTradeIdRef = useRef<number | null>(null);
  const lastCommentNotifIdRef = useRef<number | null>(null);
  const lastInventoryGrantNotifIdRef = useRef<number | null>(null);

  const notificationsQuery = useQuery({
    queryKey: ['site-notifications', user?.id ?? null],
    queryFn: api.getNotifications,
    enabled: Boolean(user),
    refetchInterval: 90_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

  // Reset tracking when switching user session
  useEffect(() => {
    initializedRef.current = false;
    lastShopAnnouncementIdRef.current = null;
    lastTradeIdRef.current = null;
    lastCommentNotifIdRef.current = null;
    lastInventoryGrantNotifIdRef.current = null;
  }, [user?.id]);

  // Automatically surface newly pushed notifications (reveal sticky header + show toast)
  // without requiring any manual page refresh.
  useEffect(() => {
    const data = notificationsQuery.data;
    if (!user || !data) return;

    const currentShopId =
      data.shop_notification.active && data.shop_notification.announcement
        ? data.shop_notification.announcement.id
        : null;
    const currentTradeId = data.trade_notification.active
      ? (data.trade_notification.latest_trade_id ?? null)
      : null;
    const currentCommentNotifId = data.news_comment_notification?.active
      ? (data.news_comment_notification.latest_notification_id ?? null)
      : null;
    const currentInventoryGrantNotifId = data.inventory_grant_notification?.active
      ? (data.inventory_grant_notification.latest_notification_id ?? null)
      : null;

    if (!initializedRef.current) {
      initializedRef.current = true;
      lastShopAnnouncementIdRef.current = currentShopId;
      lastTradeIdRef.current = currentTradeId;
      lastCommentNotifIdRef.current = currentCommentNotifId;
      lastInventoryGrantNotifIdRef.current = currentInventoryGrantNotifId;
      return;
    }

    if (
      currentShopId !== null &&
      currentShopId !== lastShopAnnouncementIdRef.current &&
      data.shop_notification.announcement
    ) {
      notify(`Магазин: ${data.shop_notification.announcement.message}`, 'info');
    }

    if (
      currentTradeId !== null &&
      currentTradeId !== lastTradeIdRef.current &&
      data.trade_notification.message
    ) {
      notify(`Обмен: ${data.trade_notification.message}`, 'info');
    }

    if (
      currentCommentNotifId !== null &&
      currentCommentNotifId !== lastCommentNotifIdRef.current &&
      data.news_comment_notification?.message
    ) {
      const prefix =
        data.news_comment_notification.latest_kind === 'comment_reply'
          ? 'Ответ'
          : 'Комментарий';
      notify(`${prefix}: ${data.news_comment_notification.message}`, 'info');
    }

    if (
      currentInventoryGrantNotifId !== null &&
      currentInventoryGrantNotifId !== lastInventoryGrantNotifIdRef.current &&
      data.inventory_grant_notification?.message
    ) {
      notify(`Инвентарь: ${data.inventory_grant_notification.message}`, 'success');
    }

    lastShopAnnouncementIdRef.current = currentShopId;
    lastTradeIdRef.current = currentTradeId;
    lastCommentNotifIdRef.current = currentCommentNotifId;
    lastInventoryGrantNotifIdRef.current = currentInventoryGrantNotifId;
  }, [notificationsQuery.data, user, notify]);

  const items = useMemo<MarqueeItem[]>(() => {
    const data = notificationsQuery.data;
    if (!data) return [];

    const next: MarqueeItem[] = [];
    if (data.trade_notification.active && data.trade_notification.message) {
      next.push({
        id: `trade-${data.trade_notification.latest_trade_id ?? 'active'}`,
        kind: 'trade',
        tag: 'Обмен',
        text: data.trade_notification.message,
        to: '/shop?tab=trades',
      });
    }

    if (data.news_comment_notification?.active && data.news_comment_notification.message) {
      const commentNotif = data.news_comment_notification;
      const tag =
        commentNotif.unread_count === 1 && commentNotif.latest_kind === 'comment_reply'
          ? 'Ответ'
          : 'Комментарий';
      next.push({
        id: `comment-${commentNotif.latest_notification_id ?? 'active'}`,
        kind: 'comment',
        tag,
        text: commentNotif.message,
        to: commentNotif.latest_post_id ? `/news?post=${commentNotif.latest_post_id}` : '/news',
      });
    }

    if (data.inventory_grant_notification?.active && data.inventory_grant_notification.message) {
      const grantNotif = data.inventory_grant_notification;
      next.push({
        id: `inventory-${grantNotif.latest_notification_id ?? 'active'}`,
        kind: 'inventory',
        tag: 'Инвентарь',
        text: grantNotif.message,
        to: '/shop?tab=inventory',
      });
    }

    if (data.shop_notification.active && data.shop_notification.announcement) {
      next.push({
        id: `shop-${data.shop_notification.announcement.id}`,
        kind: 'shop',
        tag: 'Магазин',
        text: data.shop_notification.announcement.message,
        to: '/shop',
      });
    }

    return next;
  }, [notificationsQuery.data]);

  if (!user || items.length === 0) {
    return null;
  }

  // Repeat entries within each half so wide screens always have a continuous ribbon without gaps.
  const repeatCount = items.length === 1 ? 4 : 3;
  const repeatedItems: Array<{ key: string; item: MarqueeItem }> = [];
  for (let rep = 0; rep < repeatCount; rep += 1) {
    for (const item of items) {
      repeatedItems.push({ key: `${rep}-${item.id}`, item });
    }
  }

  const totalHalfChars = repeatedItems.reduce(
    (sum, entry) => sum + entry.item.text.length + entry.item.tag.length + 10,
    0
  );
  const durationSeconds = Math.max(22, Math.min(54, Math.round(totalHalfChars * 0.14)));

  const hasTrade = items.some((item) => item.kind === 'trade');
  const hasShop = items.some((item) => item.kind === 'shop');
  const hasComment = items.some((item) => item.kind === 'comment');
  const hasInventory = items.some((item) => item.kind === 'inventory');
  const activeKindCount =
    Number(hasTrade) + Number(hasShop) + Number(hasComment) + Number(hasInventory);

  const barToneClass =
    activeKindCount === 1 && hasShop
      ? 'border-y border-[#FEF08A] bg-gradient-to-r from-[#F59E0B] via-[#FACC15] to-[#F59E0B] text-[#0B0B0E] shadow-[0_6px_28px_rgba(250,204,21,0.48)]'
      : activeKindCount === 1 && hasTrade
        ? 'border-y border-[#BAE6FD] bg-gradient-to-r from-[#0EA5E9] via-[#38BDF8] to-[#0EA5E9] text-[#06111B] shadow-[0_6px_28px_rgba(56,189,248,0.48)]'
        : activeKindCount === 1 && hasComment
          ? 'border-y border-[#A7F3D0] bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#10B981] text-[#041C13] shadow-[0_6px_28px_rgba(52,211,153,0.45)]'
          : activeKindCount === 1 && hasInventory
            ? 'border-y border-[#DDD6FE] bg-gradient-to-r from-[#8B5CF6] via-[#A78BFA] to-[#8B5CF6] text-[#140A29] shadow-[0_6px_28px_rgba(167,139,250,0.48)]'
            : 'border-y border-[#FEF08A] bg-gradient-to-r from-[#38BDF8] via-[#A78BFA] to-[#F59E0B] text-[#0B0B0E] shadow-[0_6px_28px_rgba(250,204,21,0.45)]';

  const leftFadeClass =
    activeKindCount === 1 && hasTrade
      ? 'from-[#0EA5E9]'
      : activeKindCount === 1 && hasComment
        ? 'from-[#10B981]'
        : activeKindCount === 1 && hasInventory
          ? 'from-[#8B5CF6]'
          : activeKindCount === 1 && hasShop
            ? 'from-[#F59E0B]'
            : 'from-[#38BDF8]';

  const rightFadeClass =
    activeKindCount === 1 && hasTrade
      ? 'from-[#0EA5E9]'
      : activeKindCount === 1 && hasComment
        ? 'from-[#10B981]'
        : activeKindCount === 1 && hasInventory
          ? 'from-[#8B5CF6]'
          : 'from-[#F59E0B]';

  const renderGroup = (groupKey: string, ariaHidden: boolean) => (
    <div
      key={groupKey}
      aria-hidden={ariaHidden || undefined}
      className="flex items-center shrink-0"
    >
      {repeatedItems.map(({ key, item }) => {
        const isTrade = item.kind === 'trade';
        const isComment = item.kind === 'comment';
        const isInventory = item.kind === 'inventory';
        return (
          <div key={`${groupKey}-${key}`} className="inline-flex items-center shrink-0">
            <Link
              to={item.to}
              tabIndex={ariaHidden ? -1 : 0}
              className="group inline-flex items-center gap-2.5 px-4 py-1.5 text-xs sm:text-sm leading-none text-[#0B0B0E] hover:opacity-85 transition-opacity whitespace-nowrap"
            >
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md font-extrabold uppercase tracking-[0.08em] text-[10px] sm:text-[11px] shadow-sm ${
                  isTrade
                    ? 'bg-[#06111B] text-[#7DD3FC]'
                    : isComment
                      ? 'bg-[#041C13] text-[#6EE7B7]'
                      : isInventory
                        ? 'bg-[#1E1038] text-[#DDD6FE]'
                        : 'bg-[#0B0B0E] text-[#FDE047]'
                }`}
              >
                {isTrade ? (
                  <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                ) : isComment ? (
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                ) : isInventory ? (
                  <Gift className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{item.tag}</span>
              </span>
              <span className="font-bold tracking-[0.01em] text-[#0B0B0E] group-hover:underline underline-offset-4 decoration-[#0B0B0E]/80 decoration-2">
                {item.text}
              </span>
            </Link>
            <span
              aria-hidden="true"
              className="text-xs font-black text-[#0B0B0E]/45 select-none px-2"
            >
              ◆
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      role="region"
      aria-label="Уведомления сайта"
      aria-live="polite"
      className={`notification-marquee-viewport relative w-full h-11 overflow-hidden ${barToneClass}`}
    >
      {/* Top specular highlight sheen for crisp luminous edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-white/60 z-20"
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 w-8 sm:w-12 z-10 bg-gradient-to-r ${leftFadeClass} to-transparent`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 w-8 sm:w-12 z-10 bg-gradient-to-l ${rightFadeClass} to-transparent`}
      />

      <div
        className="notification-marquee-track h-full flex items-center w-max"
        style={{ '--marquee-duration': `${durationSeconds}s` } as CSSProperties}
      >
        {renderGroup('primary', false)}
        {renderGroup('clone', true)}
      </div>
    </div>
  );
}
