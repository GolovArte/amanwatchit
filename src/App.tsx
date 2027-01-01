import React, { Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Layout, ToastProvider } from './components/Layout';
import { AppLiveSync } from './components/AppLiveSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { SiteThemeProvider } from './hooks/useSiteTheme';
import { ApiError, api } from './api/client';
import { EldoriaPortalProvider } from './features/idleRpg/EldoriaPortalTransition';
import { NyQuestProvider } from './features/nyQuest/NyQuestProvider';
import { NyQuestClueOverlay } from './features/nyQuest/NyQuestClueOverlay';
import {
  UGOLYOK_GIFT_RELEASE_ID,
  shouldShowUgolyokGift,
  writeLocalUgolyokUnlocked,
} from './features/mascot/ugolyokUnlock';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (failureCount >= 1) return false;
        if (error instanceof ApiError && [400, 401, 403, 404, 409, 422].includes(error.status)) {
          return false;
        }
        return true;
      },
    },
  },
});

function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('chunkloaderror') ||
    lower.includes('loading chunk')
  );
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  retries = 3
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await loader();
      } catch (err) {
        lastError = err;
        if (!isChunkLoadError(err) || attempt === retries) {
          throw err;
        }
        const delayMs = 400 * (attempt + 1);
        await new Promise((resolve) => window.setTimeout(resolve, delayMs));
      }
    }
    throw lastError;
  });
}

const AuthPage = lazyWithRetry(() =>
  import('./features/auth/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const FirstLoginTermsModal = lazyWithRetry(() =>
  import('./features/terms/FirstLoginTermsModal').then((m) => ({
    default: m.FirstLoginTermsModal,
  }))
);
const UgolyokGiftModal = lazyWithRetry(() =>
  import('./features/mascot/UgolyokGiftModal').then((m) => ({
    default: m.UgolyokGiftModal,
  }))
);
const DenPage = lazyWithRetry(() =>
  import('./features/den/DenPage').then((m) => ({ default: m.DenPage }))
);
const RequestsPage = lazyWithRetry(() =>
  import('./features/requests/RequestsPage').then((m) => ({ default: m.RequestsPage }))
);
const CatalogPage = lazyWithRetry(() =>
  import('./features/catalog/CatalogPage').then((m) => ({ default: m.CatalogPage }))
);
const AuctionListPage = lazyWithRetry(() =>
  import('./features/auction/AuctionListPage').then((m) => ({ default: m.AuctionListPage }))
);
const AuctionDetailPage = lazyWithRetry(() =>
  import('./features/auction/AuctionDetailPage').then((m) => ({ default: m.AuctionDetailPage }))
);
const AdminPage = lazyWithRetry(() =>
  import('./features/admin/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const AboutPage = lazyWithRetry(() =>
  import('./features/about/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const TermsPage = lazyWithRetry(() =>
  import('./features/terms/TermsPage').then((m) => ({ default: m.TermsPage }))
);
const WatchedPage = lazyWithRetry(() =>
  import('./features/watched/WatchedPage').then((m) => ({ default: m.WatchedPage }))
);
const CalendarPage = lazyWithRetry(() =>
  import('./features/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage }))
);
const EarnCoinsPage = lazyWithRetry(() =>
  import('./features/minigames/EarnCoinsPage').then((m) => ({ default: m.EarnCoinsPage }))
);
const ShopPage = lazyWithRetry(() =>
  import('./features/shop/ShopPage').then((m) => ({ default: m.ShopPage }))
);
const IdleRpgPage = lazyWithRetry(() =>
  import('./features/idleRpg/IdleRpgPage').then((m) => ({ default: m.IdleRpgPage }))
);
const NewsPage = lazyWithRetry(() =>
  import('./features/news/NewsPage').then((m) => ({ default: m.NewsPage }))
);
const YearRecapPage = lazyWithRetry(() =>
  import('./pages/YearRecapPage').then((m) => ({ default: m.YearRecapPage }))
);
const SnezhokRescuePage = lazyWithRetry(() =>
  import('./features/nyQuest/SnezhokRescuePage').then((m) => ({
    default: m.SnezhokRescuePage,
  }))
);
const SnezhokAnimationLabPage = lazyWithRetry(() =>
  import('./features/dev/SnezhokAnimationLabPage').then((m) => ({
    default: m.SnezhokAnimationLabPage,
  }))
);
const RetroEmulatorPage = lazyWithRetry(() =>
  import('./features/retro/RetroEmulatorPage').then((m) => ({
    default: m.RetroEmulatorPage,
  }))
);

const GIFT_EXCLUDED_PATHS = new Set([
  '/login',
  '/register',
  '/register-premium',
  '/terms',
  '/dev/snezhok',
]);

function AuthConditionalOverlays() {
  const { user, isLoading, acknowledgeRelease } = useAuth();
  const location = useLocation();
  const [giftSessionOpen, setGiftSessionOpen] = useState(false);

  const isExcludedPath = GIFT_EXCLUDED_PATHS.has(location.pathname);

  useEffect(() => {
    if (isLoading || !user || user.terms_accepted === false) {
      setGiftSessionOpen(false);
      return;
    }
    if (shouldShowUgolyokGift(user)) {
      setGiftSessionOpen(true);
    }
  }, [isLoading, user]);

  if (isLoading || !user) return null;

  if (user.terms_accepted === false) {
    return (
      <Suspense fallback={null}>
        <FirstLoginTermsModal />
      </Suspense>
    );
  }

  if (!giftSessionOpen || isExcludedPath) return null;

  return (
    <Suspense fallback={null}>
      <UgolyokGiftModal
        onUnlockPersisted={() => {
          writeLocalUgolyokUnlocked(user.id);
          void acknowledgeRelease(UGOLYOK_GIFT_RELEASE_ID);
        }}
        onClose={() => {
          setGiftSessionOpen(false);
        }}
      />
    </Suspense>
  );
}

function FullPageLoader() {
  return (
    <div className="py-24 flex items-center justify-center">
      <div className="text-sm text-[#9A968E]">Загрузка Watchlist Wheel...</div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.terms_accepted === false) return <div className="min-h-[60vh]" />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.terms_accepted === false) return <div className="min-h-[60vh]" />;
  if (user.role !== 'admin') {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-3">
        <h1 className="font-display text-2xl font-semibold text-[#F5F3EE]">
          Доступ только для администратора
        </h1>
        <p className="text-sm text-[#9A968E]">
          У вашей учётной записи недостаточно прав для просмотра этой страницы.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

function RequireRetroAccess({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const isAdmin = user?.role === 'admin';
  const retroConfigQuery = useQuery({
    queryKey: ['retro-config', user?.id ?? null],
    queryFn: api.getRetroConfig,
    enabled: Boolean(user && !isAdmin && user.terms_accepted !== false),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  if (isLoading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.terms_accepted === false) return <div className="min-h-[60vh]" />;
  if (isAdmin) return <>{children}</>;
  if (retroConfigQuery.isLoading) return <FullPageLoader />;
  if (!retroConfigQuery.data?.retroPublicAccessEnabled) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-3">
        <h1 className="font-display text-2xl font-semibold text-[#F5F3EE]">
          Доступ только для администратора
        </h1>
        <p className="text-sm text-[#9A968E]">
          Раздел «Ретро-эмулятор» сейчас закрыт для участников клуба. Администратор может открыть
          его в настройках раздела.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

function RootRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (user && user.terms_accepted === false) return <div className="min-h-[60vh]" />;
  return <Navigate to={user ? '/catalog' : '/login'} replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ToastProvider>
            <AuthProvider>
              <SiteThemeProvider>
                <NyQuestProvider>
                  <EldoriaPortalProvider>
                    <AppLiveSync />
                    <AuthConditionalOverlays />
                    <NyQuestClueOverlay />
                    <Suspense fallback={<FullPageLoader />}>
                    <Routes>
                      <Route path="/dev/snezhok" element={<SnezhokAnimationLabPage />} />
                      <Route element={<Layout />}>
                        <Route path="/" element={<RootRedirect />} />
                        <Route path="/login" element={<AuthPage mode="login" />} />
                        <Route path="/register" element={<AuthPage mode="register" />} />
                        <Route path="/register-premium" element={<AuthPage mode="register-premium" />} />
                        <Route path="/about" element={<AboutPage />} />
                        <Route path="/terms" element={<TermsPage />} />
                        <Route
                          path="/requests"
                          element={
                            <RequireAuth>
                              <RequestsPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/catalog"
                          element={
                            <RequireAuth>
                              <CatalogPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/news"
                          element={
                            <RequireAuth>
                              <NewsPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/auction"
                          element={
                            <RequireAuth>
                              <AuctionListPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/auction/:id"
                          element={
                            <RequireAuth>
                              <AuctionDetailPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/winners"
                          element={
                            <RequireAuth>
                              <Navigate to="/news?filter=winners" replace />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/watched"
                          element={
                            <RequireAuth>
                              <WatchedPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/calendar"
                          element={
                            <RequireAuth>
                              <CalendarPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/year-recap"
                          element={
                            <RequireAuth>
                              <YearRecapPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/earn"
                          element={
                            <RequireAuth>
                              <EarnCoinsPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/shop"
                          element={
                            <RequireAuth>
                              <ShopPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/den"
                          element={
                            <RequireAuth>
                              <DenPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/rpg"
                          element={
                            <RequireAuth>
                              <IdleRpgPage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/retro"
                          element={
                            <RequireRetroAccess>
                              <RetroEmulatorPage />
                            </RequireRetroAccess>
                          }
                        />
                        <Route
                          path="/profile"
                          element={
                            <RequireAuth>
                              <Navigate to="/den#profile" replace />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/quest/snezhok"
                          element={
                            <RequireAuth>
                              <SnezhokRescuePage />
                            </RequireAuth>
                          }
                        />
                        <Route
                          path="/admin"
                          element={
                            <RequireAdmin>
                              <AdminPage />
                            </RequireAdmin>
                          }
                        />
                        <Route path="*" element={<RootRedirect />} />
                      </Route>
                    </Routes>
                  </Suspense>
                  </EldoriaPortalProvider>
                </NyQuestProvider>
              </SiteThemeProvider>
            </AuthProvider>
          </ToastProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
