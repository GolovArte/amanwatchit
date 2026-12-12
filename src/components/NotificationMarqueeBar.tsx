import { useMemo, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../hooks/useAuth';

interface MarqueeItem {
  id: string;
  kind: 'trade' | 'shop';
  tag: string;
  text: string;
  to: string;
}

export function NotificationMarqueeBar() {
  const { user } = useAuth();

  const notificationsQuery = useQuery({
    queryKey: ['site-notifications', user?.id ?? null],
    queryFn: api.getNotifications,
    enabled: Boolean(user),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    staleTime: 5_000,
  });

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
  const barToneClass =
    hasShop && !hasTrade
      ? 'border-[#D4A853]/30 bg-gradient-to-r from-[#18130A]/92 via-[#21190D]/92 to-[#18130A]/92'
      : hasTrade && !hasShop
        ? 'border-[#38BDF8]/30 bg-gradient-to-r from-[#0B151D]/92 via-[#101E29]/92 to-[#0B151D]/92'
        : 'border-[#D4A853]/30 bg-gradient-to-r from-[#0D161E]/92 via-[#1F180D]/92 to-[#18130A]/92';

  const renderGroup = (groupKey: string, ariaHidden: boolean) => (
    <div
      key={groupKey}
      aria-hidden={ariaHidden || undefined}
      className="flex items-center shrink-0"
    >
      {repeatedItems.map(({ key, item }) => {
        const isTrade = item.kind === 'trade';
        return (
          <div key={`${groupKey}-${key}`} className="inline-flex items-center shrink-0">
            <Link
              to={item.to}
              tabIndex={ariaHidden ? -1 : 0}
              className="group inline-flex items-center gap-2 px-4 py-1 text-xs sm:text-[13px] leading-none text-[#F5F3EE] hover:text-white transition-colors whitespace-nowrap"
            >
              <span
                className={`inline-flex items-center gap-1.5 font-semibold uppercase tracking-[0.08em] text-[10px] ${
                  isTrade ? 'text-[#38BDF8]' : 'text-[#D4A853]'
                }`}
              >
                {isTrade ? (
                  <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{item.tag}</span>
              </span>
              <span className="font-medium text-[#F5F3EE]/95 group-hover:underline underline-offset-4 decoration-[#D4A853]/70">
                {item.text}
              </span>
            </Link>
            <span
              aria-hidden="true"
              className="text-[10px] text-[#D4A853]/45 select-none px-2"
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
      className={`notification-marquee-viewport relative w-full h-9 overflow-hidden border-b backdrop-blur-md ${barToneClass}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-8 sm:w-12 z-10 bg-gradient-to-r from-[#0B0B0E]/90 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-8 sm:w-12 z-10 bg-gradient-to-l from-[#0B0B0E]/90 to-transparent"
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
