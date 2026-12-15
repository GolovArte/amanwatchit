import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout, ToastProvider } from './components/Layout';
import { AppLiveSync } from './components/AppLiveSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { SiteThemeProvider } from './hooks/useSiteTheme';
import { AuthPage } from './features/auth/AuthPage';
import { RequestsPage } from './features/requests/RequestsPage';
import { CatalogPage } from './features/catalog/CatalogPage';
import { AuctionListPage } from './features/auction/AuctionListPage';
import { AuctionDetailPage } from './features/auction/AuctionDetailPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { AdminPage } from './features/admin/AdminPage';
import { AboutPage } from './features/about/AboutPage';
import { TermsPage } from './features/terms/TermsPage';
import { FirstLoginTermsModal } from './features/terms/FirstLoginTermsModal';
import { WinnersPage } from './features/winners/WinnersPage';
import { WatchedPage } from './features/watched/WatchedPage';
import { CalendarPage } from './features/calendar/CalendarPage';
import { EarnCoinsPage } from './features/minigames/EarnCoinsPage';
import { ShopPage } from './features/shop/ShopPage';
import { DenPage } from './features/den/DenPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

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
          <AuthProvider>
            <SiteThemeProvider>
              <ToastProvider>
                <AppLiveSync />
                <FirstLoginTermsModal />
                <Routes>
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
                      <WinnersPage />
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
                  path="/profile"
                  element={
                    <RequireAuth>
                      <ProfilePage />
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
              </ToastProvider>
            </SiteThemeProvider>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
