import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './useAuth';
import type { SiteAppearanceSettingsDTO } from '../types';

const STORAGE_KEY = 'aman_new_year_theme';

function readCachedNewYearTheme(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
  } catch {
    // Ignore storage access errors in restricted iframes
  }
  return true;
}

function writeCachedNewYearTheme(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage access errors
  }
}

interface SiteThemeContextValue {
  newYearThemeEnabled: boolean;
  updatedByUsername: string | null;
  isUpdating: boolean;
  setNewYearThemeEnabled: (enabled: boolean) => Promise<SiteAppearanceSettingsDTO>;
}

const SiteThemeContext = createContext<SiteThemeContextValue | null>(null);

export function SiteThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();
  const [newYearThemeEnabled, setNewYearThemeState] = useState<boolean>(() =>
    readCachedNewYearTheme()
  );
  const [updatedByUsername, setUpdatedByUsername] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  // Sync root document class so global festive accents apply seamlessly
  useEffect(() => {
    const root = document.documentElement;
    if (newYearThemeEnabled) {
      root.classList.add('theme-new-year');
    } else {
      root.classList.remove('theme-new-year');
    }
    return () => {
      root.classList.remove('theme-new-year');
    };
  }, [newYearThemeEnabled]);

  // Real-time Firestore subscription once authenticated
  useEffect(() => {
    if (authLoading || !user) return;

    const unsubscribe = api.subscribeSiteAppearanceSettings((settings) => {
      setNewYearThemeState(settings.new_year_theme_enabled);
      setUpdatedByUsername(settings.updated_by_username);
      writeCachedNewYearTheme(settings.new_year_theme_enabled);
    });

    return () => {
      unsubscribe();
    };
  }, [authLoading, user?.id]);

  const setNewYearThemeEnabled = useCallback(async (enabled: boolean) => {
    setIsUpdating(true);
    try {
      const updated = await api.updateSiteAppearanceSettings(enabled);
      setNewYearThemeState(updated.new_year_theme_enabled);
      setUpdatedByUsername(updated.updated_by_username);
      writeCachedNewYearTheme(updated.new_year_theme_enabled);
      return updated;
    } finally {
      setIsUpdating(false);
    }
  }, []);

  return (
    <SiteThemeContext.Provider
      value={{
        newYearThemeEnabled,
        updatedByUsername,
        isUpdating,
        setNewYearThemeEnabled,
      }}
    >
      {children}
    </SiteThemeContext.Provider>
  );
}

export function useSiteTheme(): SiteThemeContextValue {
  const ctx = useContext(SiteThemeContext);
  if (!ctx) {
    throw new Error('useSiteTheme должен использоваться внутри SiteThemeProvider');
  }
  return ctx;
}
