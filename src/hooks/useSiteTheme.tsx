import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './useAuth';
import type { SiteAppearanceSettingsDTO, UserDTO } from '../types';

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
  /** Effective New Year theme state for the current user (global AND personal). */
  newYearThemeEnabled: boolean;
  /** Global site-wide New Year theme setting controlled by admin. */
  globalNewYearThemeEnabled: boolean;
  /** Per-user New Year theme preference controlled by the signed-in user in Profile. */
  personalNewYearThemeEnabled: boolean;
  updatedByUsername: string | null;
  isUpdating: boolean;
  isPersonalUpdating: boolean;
  setNewYearThemeEnabled: (enabled: boolean) => Promise<SiteAppearanceSettingsDTO>;
  setPersonalNewYearThemeEnabled: (enabled: boolean) => Promise<UserDTO>;
}

const SiteThemeContext = createContext<SiteThemeContextValue | null>(null);

export function SiteThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading, updatePersonalNewYearThemeLocal } = useAuth();
  const [globalNewYearThemeEnabled, setGlobalNewYearThemeState] = useState<boolean>(() =>
    readCachedNewYearTheme()
  );
  const [updatedByUsername, setUpdatedByUsername] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isPersonalUpdating, setIsPersonalUpdating] = useState(false);

  const personalNewYearThemeEnabled = user ? user.new_year_theme_enabled !== false : true;
  const newYearThemeEnabled = globalNewYearThemeEnabled && personalNewYearThemeEnabled;

  // Sync root document class so global/personal festive accents apply seamlessly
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

  // Sync global appearance setting once authenticated
  useEffect(() => {
    if (authLoading || !user) return;

    const unsubscribe = api.subscribeSiteAppearanceSettings((settings) => {
      setGlobalNewYearThemeState(settings.new_year_theme_enabled);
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
      setGlobalNewYearThemeState(updated.new_year_theme_enabled);
      setUpdatedByUsername(updated.updated_by_username);
      writeCachedNewYearTheme(updated.new_year_theme_enabled);
      return updated;
    } finally {
      setIsUpdating(false);
    }
  }, []);

  const setPersonalNewYearThemeEnabled = useCallback(
    async (enabled: boolean) => {
      setIsPersonalUpdating(true);
      try {
        const updatedUser = await api.updatePersonalAppearance(enabled);
        updatePersonalNewYearThemeLocal(updatedUser.new_year_theme_enabled !== false);
        return updatedUser;
      } finally {
        setIsPersonalUpdating(false);
      }
    },
    [updatePersonalNewYearThemeLocal]
  );

  return (
    <SiteThemeContext.Provider
      value={{
        newYearThemeEnabled,
        globalNewYearThemeEnabled,
        personalNewYearThemeEnabled,
        updatedByUsername,
        isUpdating,
        isPersonalUpdating,
        setNewYearThemeEnabled,
        setPersonalNewYearThemeEnabled,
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
