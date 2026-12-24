import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './useAuth';
import type { AuctionLaunchEffect, SiteAppearanceSettingsDTO, UserDTO } from '../types';

const STORAGE_KEY = 'aman_new_year_theme';
const LAUNCH_EFFECT_STORAGE_KEY = 'aman_auction_launch_effect';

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

function readCachedLaunchEffect(): AuctionLaunchEffect {
  try {
    const raw = window.localStorage.getItem(LAUNCH_EFFECT_STORAGE_KEY);
    if (raw === 'shatter' || raw === 'black_hole' || raw === 'clapperboard') return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'black_hole';
}

function writeCachedLaunchEffect(effect: AuctionLaunchEffect): void {
  try {
    window.localStorage.setItem(LAUNCH_EFFECT_STORAGE_KEY, effect);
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
  /** Global launch transition animation effect when opening the auction wheel modal. */
  auctionLaunchEffect: AuctionLaunchEffect;
  updatedByUsername: string | null;
  isUpdating: boolean;
  isLaunchEffectUpdating: boolean;
  isPersonalUpdating: boolean;
  setNewYearThemeEnabled: (enabled: boolean) => Promise<SiteAppearanceSettingsDTO>;
  setAuctionLaunchEffect: (effect: AuctionLaunchEffect) => Promise<SiteAppearanceSettingsDTO>;
  setPersonalNewYearThemeEnabled: (enabled: boolean) => Promise<UserDTO>;
}

const SiteThemeContext = createContext<SiteThemeContextValue | null>(null);

export function SiteThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading, updatePersonalNewYearThemeLocal } = useAuth();
  const [globalNewYearThemeEnabled, setGlobalNewYearThemeState] = useState<boolean>(() =>
    readCachedNewYearTheme()
  );
  const [auctionLaunchEffect, setAuctionLaunchEffectState] = useState<AuctionLaunchEffect>(() =>
    readCachedLaunchEffect()
  );
  const [updatedByUsername, setUpdatedByUsername] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isLaunchEffectUpdating, setIsLaunchEffectUpdating] = useState(false);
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
      if (
        settings.auction_launch_effect === 'shatter' ||
        settings.auction_launch_effect === 'black_hole' ||
        settings.auction_launch_effect === 'clapperboard'
      ) {
        setAuctionLaunchEffectState(settings.auction_launch_effect);
        writeCachedLaunchEffect(settings.auction_launch_effect);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [authLoading, user?.id]);

  const setNewYearThemeEnabled = useCallback(async (enabled: boolean) => {
    setIsUpdating(true);
    try {
      const updated = await api.updateSiteAppearanceSettings({ new_year_theme_enabled: enabled });
      setGlobalNewYearThemeState(updated.new_year_theme_enabled);
      setUpdatedByUsername(updated.updated_by_username);
      writeCachedNewYearTheme(updated.new_year_theme_enabled);
      return updated;
    } finally {
      setIsUpdating(false);
    }
  }, []);

  const setAuctionLaunchEffect = useCallback(async (effect: AuctionLaunchEffect) => {
    setIsLaunchEffectUpdating(true);
    try {
      const updated = await api.updateSiteAppearanceSettings({ auction_launch_effect: effect });
      const resolvedEffect =
        updated.auction_launch_effect === 'shatter' ||
        updated.auction_launch_effect === 'black_hole' ||
        updated.auction_launch_effect === 'clapperboard'
          ? updated.auction_launch_effect
          : effect;
      setAuctionLaunchEffectState(resolvedEffect);
      setUpdatedByUsername(updated.updated_by_username);
      writeCachedLaunchEffect(resolvedEffect);
      return updated;
    } finally {
      setIsLaunchEffectUpdating(false);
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
        auctionLaunchEffect,
        updatedByUsername,
        isUpdating,
        isLaunchEffectUpdating,
        isPersonalUpdating,
        setNewYearThemeEnabled,
        setAuctionLaunchEffect,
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
