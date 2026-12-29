import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, registerUnauthorizedHandler, type SetupStatusResponse } from '../api/client';
import { useToast } from '../components/Layout';
import type { UserDTO } from '../types';

interface AuthContextValue {
  user: UserDTO | null;
  setupStatus: SetupStatusResponse | null;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<UserDTO>;
  register: (username: string, password: string) => Promise<UserDTO>;
  registerPremium: (username: string, password: string) => Promise<UserDTO>;
  setupFirstAdmin: (username: string, password: string) => Promise<UserDTO>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateBalanceLocal: (newBalance: number) => void;
  updatePersonalNewYearThemeLocal: (enabled: boolean) => void;
  acceptTerms: () => Promise<void>;
  acceptNewsPostTerms: () => Promise<void>;
  acknowledgeRelease: (releaseId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserDTO | null>(null);
  const userRef = useRef<UserDTO | null>(null);
  const lastSessionExpiredToastAtRef = useRef(0);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    return registerUnauthorizedHandler(() => {
      if (!userRef.current) return;
      userRef.current = null;
      setUser(null);
      queryClient.clear();
      const now = Date.now();
      if (now - lastSessionExpiredToastAtRef.current >= 5_000) {
        lastSessionExpiredToastAtRef.current = now;
        notify('Сессия истекла. Войдите снова.', 'error');
      }
    });
  }, [notify, queryClient]);

  const setupQuery = useQuery({
    queryKey: ['setup-status'],
    queryFn: api.getSetupStatus,
    enabled: authReady && !user,
    staleTime: 300_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  useEffect(() => {
    let active = true;

    api
      .getMe()
      .then((profile) => {
        if (!active) return;
        setUser(profile);
        queryClient.setQueryData(['me'], profile);
      })
      .catch((err) => {
        if (!active) return;
        if (!(err instanceof ApiError && err.status === 401)) {
          console.error('[auth-session]', err);
        }
        setUser(null);
        queryClient.setQueryData(['me'], null);
      })
      .finally(() => {
        if (active) {
          setAuthReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, [queryClient]);

  const login = useCallback(
    async (username: string, password: string) => {
      const profile = await api.login(username, password);
      queryClient.clear();
      userRef.current = profile;
      setUser(profile);
      queryClient.setQueryData(['me'], profile);
      return profile;
    },
    [queryClient]
  );

  const register = useCallback(
    async (username: string, password: string) => {
      const profile = await api.register(username, password);
      queryClient.clear();
      userRef.current = profile;
      setUser(profile);
      queryClient.setQueryData(['me'], profile);
      return profile;
    },
    [queryClient]
  );

  const registerPremium = useCallback(
    async (username: string, password: string) => {
      const profile = await api.registerPremium(username, password);
      queryClient.clear();
      userRef.current = profile;
      setUser(profile);
      queryClient.setQueryData(['me'], profile);
      return profile;
    },
    [queryClient]
  );

  const setupFirstAdmin = useCallback(
    async (username: string, password: string) => {
      const profile = await api.setupFirstAdmin(username, password);
      queryClient.clear();
      userRef.current = profile;
      setUser(profile);
      queryClient.setQueryData(['me'], profile);
      queryClient.invalidateQueries({ queryKey: ['setup-status'] });
      return profile;
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    userRef.current = null;
    try {
      await api.logout();
    } catch {
      // Clear local session state even if network logout fails
    } finally {
      setUser(null);
      queryClient.setQueryData(['me'], null);
      queryClient.clear();
    }
  }, [queryClient]);

  const refreshUser = useCallback(async () => {
    try {
      const profile = await api.getMe();
      setUser(profile);
      queryClient.setQueryData(['me'], profile);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        queryClient.setQueryData(['me'], null);
      }
    }
  }, [queryClient]);

  const updateBalanceLocal = useCallback(
    (newBalance: number) => {
      setUser((prev) =>
        prev && prev.coins_balance !== newBalance ? { ...prev, coins_balance: newBalance } : prev
      );
      queryClient.setQueryData<UserDTO | null>(['me'], (prev) =>
        prev && prev.coins_balance !== newBalance ? { ...prev, coins_balance: newBalance } : prev
      );
    },
    [queryClient]
  );

  const updatePersonalNewYearThemeLocal = useCallback(
    (enabled: boolean) => {
      setUser((prev) =>
        prev && prev.new_year_theme_enabled !== enabled
          ? { ...prev, new_year_theme_enabled: enabled }
          : prev
      );
      queryClient.setQueryData<UserDTO | null>(['me'], (prev) =>
        prev && prev.new_year_theme_enabled !== enabled
          ? { ...prev, new_year_theme_enabled: enabled }
          : prev
      );
    },
    [queryClient]
  );

  const isLoggedIn = Boolean(user);

  useEffect(() => {
    if (!isLoggedIn) return;
    let lastSyncAt = Date.now();

    const syncIfVisible = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastSyncAt < 60_000) return;
      lastSyncAt = now;
      void refreshUser();
    };

    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [isLoggedIn, refreshUser]);

  const acceptTerms = useCallback(async () => {
    await api.acceptTerms();
    setUser((prev) => (prev ? { ...prev, terms_accepted: true } : prev));
    queryClient.setQueryData<UserDTO | null>(['me'], (prev) =>
      prev ? { ...prev, terms_accepted: true } : prev
    );
  }, [queryClient]);

  const acceptNewsPostTerms = useCallback(async () => {
    const updated = await api.acceptNewsPostTerms();
    setUser(updated);
    queryClient.setQueryData<UserDTO | null>(['me'], updated);
  }, [queryClient]);

  const acknowledgeRelease = useCallback(
    async (releaseId: string) => {
      const applyAck = (prev: UserDTO | null): UserDTO | null => {
        if (!prev) return prev;
        const prevList = Array.isArray(prev.acknowledged_release_ids)
          ? prev.acknowledged_release_ids
          : prev.last_seen_release_id
            ? [prev.last_seen_release_id]
            : [];
        const nextList = prevList.includes(releaseId) ? prevList : [...prevList, releaseId];
        return {
          ...prev,
          last_seen_release_id: releaseId,
          acknowledged_release_ids: nextList,
        };
      };
      setUser(applyAck);
      queryClient.setQueryData<UserDTO | null>(['me'], (prev) => (prev ? applyAck(prev) : prev));
      try {
        const updated = await api.acknowledgeRelease(releaseId);
        setUser(updated);
        queryClient.setQueryData(['me'], updated);
      } catch (err) {
        console.error('[acknowledge-release]', err);
      }
    },
    [queryClient]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      setupStatus: setupQuery.data ?? null,
      isLoading: !authReady,
      login,
      register,
      registerPremium,
      setupFirstAdmin,
      logout,
      refreshUser,
      updateBalanceLocal,
      updatePersonalNewYearThemeLocal,
      acceptTerms,
      acceptNewsPostTerms,
      acknowledgeRelease,
    }),
    [
      user,
      setupQuery.data,
      authReady,
      login,
      register,
      registerPremium,
      setupFirstAdmin,
      logout,
      refreshUser,
      updateBalanceLocal,
      updatePersonalNewYearThemeLocal,
      acceptTerms,
      acceptNewsPostTerms,
      acknowledgeRelease,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth должен использоваться внутри AuthProvider');
  }
  return ctx;
}
