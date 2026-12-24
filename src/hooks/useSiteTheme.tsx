import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './useAuth';
import type { AuctionLaunchEffect, SiteAppearanceSettingsDTO, UserDTO } from '../types';

const STORAGE_KEY = 'aman_new_year_theme';
const LAUNCH_EFFECT_STORAGE_KEY = 'aman_auction_launch_effect';
const MASCOT_DESKTOP_STORAGE_KEY = 'aman_mascot_desktop';
const MASCOT_MOBILE_STORAGE_KEY = 'aman_mascot_mobile';

function readCachedBool(key: string, defaultValue = true): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
  } catch {
    // Ignore storage access errors in restricted iframes
  }
  return defaultValue;
}

function writeCachedBool(key: string, enabled: boolean): void {
  try {
    window.localStorage.setItem(key, enabled ? '1' : '0');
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
  /** Global admin toggle for interactive Snezhok mascot on desktop (>=768px). */
  mascotDesktopEnabled: boolean;
  /** Global admin toggle for interactive Snezhok mascot on mobile (<768px). */
  mascotMobileEnabled: boolean;
  updatedByUsername: string | null;
  isUpdating: boolean;
  isLaunchEffectUpdating: boolean;
  isMascotSettingsUpdating: boolean;
  isPersonalUpdating: boolean;
  setNewYearThemeEnabled: (enabled: boolean) => Promise<SiteAppearanceSettingsDTO>;
  setAuctionLaunchEffect: (effect: AuctionLaunchEffect) => Promise<SiteAppearanceSettingsDTO>;
  setMascotSettings: (patch: {
    mascot_desktop_enabled?: boolean;
    mascot_mobile_enabled?: boolean;
  }) => Promise<SiteAppearanceSettingsDTO>;
  setPersonalNewYearThemeEnabled: (enabled: boolean) => Promise<UserDTO>;
}

const SiteThemeContext = createContext<SiteThemeContextValue | null>(null);

export function SiteThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading, updatePersonalNewYearThemeLocal } = useAuth();
  const [globalNewYearThemeEnabled, setGlobalNewYearThemeState] = useState<boolean>(() =>
    readCachedBool(STORAGE_KEY, true)
  );
  const [auctionLaunchEffect, setAuctionLaunchEffectState] = useState<AuctionLaunchEffect>(() =>
    readCachedLaunchEffect()
  );
  const [mascotDesktopEnabled, setMascotDesktopEnabledState] = useState<boolean>(() =>
    readCachedBool(MASCOT_DESKTOP_STORAGE_KEY, true)
  );
  const [mascotMobileEnabled, setMascotMobileEnabledState] = useState<boolean>(() =>
    readCachedBool(MASCOT_MOBILE_STORAGE_KEY, true)
  );
  const [updatedByUsername, setUpdatedByUsername] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isLaunchEffectUpdating, setIsLaunchEffectUpdating] = useState(false);
  const [isMascotSettingsUpdating, setIsMascotSettingsUpdating] = useState(false);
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
      writeCachedBool(STORAGE_KEY, settings.new_year_theme_enabled);
      if (
        settings.auction_launch_effect === 'shatter' ||
        settings.auction_launch_effect === 'black_hole' ||
        settings.auction_launch_effect === 'clapperboard'
      ) {
        setAuctionLaunchEffectState(settings.auction_launch_effect);
        writeCachedLaunchEffect(settings.auction_launch_effect);
      }
      const nextDesktop = settings.mascot_desktop_enabled !== false;
      const nextMobile = settings.mascot_mobile_enabled !== false;
      setMascotDesktopEnabledState(nextDesktop);
      setMascotMobileEnabledState(nextMobile);
      writeCachedBool(MASCOT_DESKTOP_STORAGE_KEY, nextDesktop);
      writeCachedBool(MASCOT_MOBILE_STORAGE_KEY, nextMobile);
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
      writeCachedBool(STORAGE_KEY, updated.new_year_theme_enabled);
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

  const setMascotSettings = useCallback(
    async (patch: { mascot_desktop_enabled?: boolean; mascot_mobile_enabled?: boolean }) => {
      setIsMascotSettingsUpdating(true);
      try {
        const updated = await api.updateSiteAppearanceSettings(patch);
        const nextDesktop = updated.mascot_desktop_enabled !== false;
        const nextMobile = updated.mascot_mobile_enabled !== false;
        setMascotDesktopEnabledState(nextDesktop);
        setMascotMobileEnabledState(nextMobile);
        setUpdatedByUsername(updated.updated_by_username);
        writeCachedBool(MASCOT_DESKTOP_STORAGE_KEY, nextDesktop);
        writeCachedBool(MASCOT_MOBILE_STORAGE_KEY, nextMobile);
        return updated;
      } finally {
        setIsMascotSettingsUpdating(false);
      }
    },
    []
  );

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
        mascotDesktopEnabled,
        mascotMobileEnabled,
        updatedByUsername,
        isUpdating,
        isLaunchEffectUpdating,
        isMascotSettingsUpdating,
        isPersonalUpdating,
        setNewYearThemeEnabled,
        setAuctionLaunchEffect,
        setMascotSettings,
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
