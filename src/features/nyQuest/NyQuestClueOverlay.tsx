import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Compass,
  Dices,
  FileText,
  Flame,
  Gift,
  KeyRound,
  Mail,
  PawPrint,
  Ribbon,
  Search,
  Snowflake,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import type { NyQuestClueCatalogEntry, NyQuestSpawnTokenDTO } from '../../types';
import { playQuestClueChime, useNyQuest } from './NyQuestProvider';

const EXCLUDED_ROUTES = new Set([
  '/login',
  '/register',
  '/register-premium',
  '/terms',
  '/dev/snezhok',
  '/quest/snezhok',
  '/year-recap',
]);

const PAGE_LABELS: Record<string, string> = {
  '/catalog': 'Главная (Лоты)',
  '/news': 'Новости клуба',
  '/watched': 'Просмотрено',
  '/calendar': 'Календарь',
  '/earn': 'Мини-игры',
  '/shop': 'Магазин',
  '/den': 'Берлога и профиль',
  '/requests': 'Предложить тайтл',
  '/auction': 'Аукционы',
  '/rpg': 'Элдория',
  '/about': 'О клубе',
};

function getPageSurfaceInfo(pathname: string): { id: string; label: string } | null {
  if (EXCLUDED_ROUTES.has(pathname)) return null;
  if (pathname.startsWith('/auction/')) {
    return { id: 'page:auction-detail', label: 'Страница аукциона' };
  }
  const label = PAGE_LABELS[pathname];
  if (!label) return null;
  const slug = pathname.replace(/^\//, '').replace(/[^a-z0-9_-]/gi, '-') || 'home';
  return { id: `page:${slug}`, label };
}

export function renderQuestClueIcon(
  iconKey: NyQuestClueCatalogEntry['iconKey'],
  className = 'w-4 h-4'
): React.ReactNode {
  switch (iconKey) {
    case 'scarf':
    case 'ribbon':
      return <Ribbon className={className} />;
    case 'pawprint':
      return <PawPrint className={className} />;
    case 'bell':
      return <Bell className={className} />;
    case 'ticket':
      return <Ticket className={className} />;
    case 'card':
      return <Gift className={className} />;
    case 'snowflake':
      return <Snowflake className={className} />;
    case 'key':
      return <KeyRound className={className} />;
    case 'lantern':
      return <Flame className={className} />;
    case 'diary':
      return <FileText className={className} />;
    case 'chip':
    case 'rune':
      return <Sparkles className={className} />;
    case 'dice':
      return <Dices className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'envelope':
      return <Mail className={className} />;
    default:
      return <Search className={className} />;
  }
}

interface ActiveCluePlacement {
  spawn: NyQuestSpawnTokenDTO;
  x: number;
  y: number;
  targetSurfaceId: string;
}

function computeSafePosition(
  anchorRect: DOMRect | null,
  sourceType: 'page' | 'modal'
): { x: number; y: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardW = 240;
  const cardH = 66;
  const pad = 16;

  if (sourceType === 'modal' && anchorRect && anchorRect.width > 120 && anchorRect.height > 120) {
    // Pick one of 4 subtle spots along the top/bottom edges of the modal
    const candidates = [
      { x: anchorRect.right - cardW - 14, y: anchorRect.top + 14 },
      { x: anchorRect.left + 14, y: anchorRect.bottom - cardH - 14 },
      { x: anchorRect.right - cardW - 14, y: anchorRect.bottom - cardH - 14 },
      { x: anchorRect.left + 14, y: anchorRect.top + 56 },
    ];
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    return {
      x: Math.max(pad, Math.min(vw - cardW - pad, picked.x)),
      y: Math.max(pad, Math.min(vh - cardH - pad, picked.y)),
    };
  }

  // Page placement: safe spots along margins (avoiding top nav & mascot corners)
  const spots = [
    { x: Math.min(vw - cardW - 24, Math.max(24, vw * 0.72)), y: 92 + Math.random() * 140 },
    { x: Math.max(24, vw * 0.06), y: 120 + Math.random() * 180 },
    { x: Math.min(vw - cardW - 24, Math.max(24, vw * 0.65)), y: Math.max(120, vh - 160) },
    { x: Math.max(24, vw * 0.14), y: Math.max(130, vh - 170) },
  ];
  const spot = spots[Math.floor(Math.random() * spots.length)];
  return {
    x: Math.max(pad, Math.min(vw - cardW - pad, Math.round(spot.x))),
    y: Math.max(76, Math.min(vh - cardH - pad, Math.round(spot.y))),
  };
}

export function NyQuestClueOverlay() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { notify } = useToast();
  const {
    questActiveForUser,
    collectedCount,
    requiredClues,
    dailyLimitReached,
    applyQuestState,
  } = useNyQuest();

  const [activeClue, setActiveClue] = useState<ActiveCluePlacement | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [unlockedBannerVisible, setUnlockedBannerVisible] = useState(false);

  const lastCheckedSurfaceRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);

  const trySpawnForSurface = useCallback(
    async (
      surfaceId: string,
      surfaceLabel: string,
      sourceType: 'page' | 'modal',
      anchorEl: HTMLElement | null
    ) => {
      if (!user || !questActiveForUser || collectedCount >= requiredClues || dailyLimitReached) {
        setActiveClue(null);
        return;
      }

      const seq = ++requestSeqRef.current;
      try {
        const res = await api.requestNyQuestClueSpawn({
          surface_id: surfaceId,
          surface_label: surfaceLabel,
          source_type: sourceType,
        });
        if (seq !== requestSeqRef.current) return;
        if (!res.spawned || !res.clue_spawn) {
          return;
        }
        const rect = anchorEl && document.contains(anchorEl) ? anchorEl.getBoundingClientRect() : null;
        const pos = computeSafePosition(rect, sourceType);
        setActiveClue({
          spawn: res.clue_spawn,
          x: pos.x,
          y: pos.y,
          targetSurfaceId: surfaceId,
        });
      } catch {
        // Silent fail — clue spawning is non-blocking
      }
    },
    [collectedCount, dailyLimitReached, questActiveForUser, requiredClues, user]
  );

  // Clear active clue when quest becomes inactive, daily limit is reached, or enough clues are collected
  useEffect(() => {
    if (!questActiveForUser || collectedCount >= requiredClues || dailyLimitReached) {
      setActiveClue(null);
    }
  }, [collectedCount, dailyLimitReached, questActiveForUser, requiredClues]);

  // Spawn check on route navigation
  useEffect(() => {
    if (!user || !questActiveForUser || collectedCount >= requiredClues || dailyLimitReached) return;
    const pageSurface = getPageSurfaceInfo(location.pathname);
    setActiveClue(null);
    if (!pageSurface) return;

    const timer = window.setTimeout(() => {
      // Only spawn page clue if no modal surface is currently open
      const modalEl = document.querySelector<HTMLElement>('[data-quest-clue-surface]');
      if (modalEl) return;
      void trySpawnForSurface(pageSurface.id, pageSurface.label, 'page', null);
    }, 950);

    return () => window.clearTimeout(timer);
  }, [
    location.pathname,
    questActiveForUser,
    collectedCount,
    requiredClues,
    dailyLimitReached,
    trySpawnForSurface,
    user,
  ]);

  // Observe opened modal/overlay screens tagged with [data-quest-clue-surface]
  useEffect(() => {
    if (!user || !questActiveForUser || collectedCount >= requiredClues || dailyLimitReached) return;

    let debounceTimer: number | null = null;

    const scanModalSurfaces = () => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>('[data-quest-clue-surface]')
      );
      if (nodes.length === 0) {
        if (lastCheckedSurfaceRef.current?.startsWith('modal:')) {
          lastCheckedSurfaceRef.current = null;
          setActiveClue((prev) => (prev?.spawn.source_type === 'modal' ? null : prev));
        }
        return;
      }
      const topModal = nodes[nodes.length - 1];
      const surfaceId = topModal.dataset.questClueSurface?.trim() || 'modal:overlay';
      const surfaceLabel = topModal.dataset.questClueLabel?.trim() || 'Открытое окно';
      if (lastCheckedSurfaceRef.current === surfaceId) return;
      lastCheckedSurfaceRef.current = surfaceId;

      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        if (!document.contains(topModal)) return;
        void trySpawnForSurface(surfaceId, surfaceLabel, 'modal', topModal);
      }, 450);
    };

    scanModalSurfaces();
    const observer = new MutationObserver(() => {
      scanModalSurfaces();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-quest-clue-surface'],
    });

    return () => {
      observer.disconnect();
      if (debounceTimer) window.clearTimeout(debounceTimer);
    };
  }, [collectedCount, dailyLimitReached, questActiveForUser, requiredClues, trySpawnForSurface, user]);

  const handleClaim = async () => {
    if (!activeClue || claiming) return;
    setClaiming(true);
    try {
      const result = await api.claimNyQuestClueSpawn(activeClue.spawn.token);
      playQuestClueChime();
      applyQuestState(result.state);
      setActiveClue(null);

      if (result.state.collected_count >= result.state.required_clues) {
        setUnlockedBannerVisible(true);
        notify(
          `Найдена последняя улика «${result.clue.title}» (${result.state.collected_count}/${result.state.required_clues})! Пора вернуть Снежка!`,
          'success'
        );
      } else {
        notify(
          `Найдена улика «${result.clue.title}» (${result.state.collected_count}/${result.state.required_clues})`,
          'success'
        );
      }
    } catch (err) {
      setActiveClue(null);
      notify(err instanceof Error ? err.message : 'Улика исчезла в метели', 'error');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <>
      {activeClue && (
        <div
          style={{
            left: `${activeClue.x}px`,
            top: `${activeClue.y}px`,
          }}
          className="fixed z-[75] max-w-[244px] animate-fade-in"
        >
          <div className="relative group rounded-xl border border-[#7DD3FC]/55 bg-[#111521]/95 shadow-[0_12px_36px_rgba(14,165,233,0.28)] backdrop-blur-md p-2.5 pr-7 transition-transform duration-200 hover:scale-[1.03]">
            <button
              type="button"
              onClick={() => setActiveClue(null)}
              aria-label="Скрыть улику"
              className="absolute top-1.5 right-1.5 w-5 h-5 rounded-md flex items-center justify-center text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/10 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleClaim()}
              disabled={claiming}
              className="w-full flex items-center gap-2.5 text-left cursor-pointer disabled:opacity-60"
            >
              <div className="w-9 h-9 rounded-lg shrink-0 bg-gradient-to-br from-[#7DD3FC]/25 to-[#D4A853]/25 border border-[#7DD3FC]/45 flex items-center justify-center text-[#BAE6FD]">
                {renderQuestClueIcon(activeClue.spawn.icon_key, 'w-4 h-4')}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7DD3FC]">
                  Улика по делу Снежка
                </div>
                <div className="text-xs font-medium text-[#F5F3EE] leading-snug truncate">
                  {activeClue.spawn.label}
                </div>
                <div className="text-[11px] text-[#D4A853] mt-0.5">
                  {claiming ? 'Забираем в досье...' : 'Нажми, чтобы забрать'}
                </div>
              </div>
            </button>
          </div>
        </div>
      )}

      {unlockedBannerVisible && location.pathname !== '/quest/snezhok' && (
        <div className="fixed bottom-5 right-5 z-[76] max-w-sm rounded-xl border border-[#D4A853]/50 bg-[#141419]/95 p-4 shadow-[0_18px_48px_rgba(0,0,0,0.65)] backdrop-blur-md">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg shrink-0 bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center text-[#D4A853]">
                <Snowflake className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#F5F3EE]">
                  Все улики собраны!
                </div>
                <p className="text-xs text-[#A8A49C] mt-1 leading-relaxed">
                  Открылась новая страница расследования. Разбери улики и верни Снежка к Угольку!
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockedBannerVisible(false);
                      navigate('/quest/snezhok');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E0B866] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Открыть «Спасти Снежка»
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnlockedBannerVisible(false)}
                    className="px-2.5 py-1.5 rounded-lg text-xs text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                  >
                    Позже
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUnlockedBannerVisible(false)}
              className="text-[#9A968E] hover:text-[#F5F3EE]"
              aria-label="Закрыть уведомление"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
