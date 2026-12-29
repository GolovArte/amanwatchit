import React, { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import type { MascotPresetId, NyQuestClueDTO, NyQuestStateDTO } from '../../types';
import { DEFAULT_MASCOT_HOME_PRESET } from '../../types';

export interface NyQuestContextValue {
  questState: NyQuestStateDTO | null;
  isLoading: boolean;
  effectivePreset: MascotPresetId;
  questActiveForUser: boolean;
  snezhokMissing: boolean;
  ugolyokCrying: boolean;
  canAccessRescuePage: boolean;
  completed: boolean;
  hasBadge: boolean;
  collectedCount: number;
  requiredClues: number;
  foundTodayCount: number;
  dailyClueLimit: number;
  dailyLimitReached: boolean;
  refreshQuestState: () => Promise<void>;
  applyQuestState: (next: NyQuestStateDTO) => void;
  notifyEldoriaClueAwarded: (clue: NyQuestClueDTO | null | undefined) => void;
}

const DEFAULT_CONTEXT: NyQuestContextValue = {
  questState: null,
  isLoading: false,
  effectivePreset: DEFAULT_MASCOT_HOME_PRESET,
  questActiveForUser: false,
  snezhokMissing: false,
  ugolyokCrying: false,
  canAccessRescuePage: false,
  completed: false,
  hasBadge: false,
  collectedCount: 0,
  requiredClues: 7,
  foundTodayCount: 0,
  dailyClueLimit: 0,
  dailyLimitReached: false,
  refreshQuestState: async () => {},
  applyQuestState: () => {},
  notifyEldoriaClueAwarded: () => {},
};

const NyQuestContext = createContext<NyQuestContextValue>(DEFAULT_CONTEXT);

export function playQuestClueChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [659.25, 880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.36);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Web Audio unavailable or blocked
  }
}

export function playQuestReunionFanfare(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx >= 3 ? 'sine' : 'triangle';
      const t = now + idx * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Web Audio unavailable or blocked
  }
}

export function NyQuestProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const { data: questState = null, isLoading, refetch } = useQuery<NyQuestStateDTO>({
    queryKey: ['ny-quest-state', user?.id ?? null],
    queryFn: () => api.getNyQuestState(),
    enabled: Boolean(user && user.terms_accepted !== false),
    staleTime: 30_000,
  });

  const refreshQuestState = useCallback(async () => {
    if (!user) return;
    await refetch();
  }, [refetch, user]);

  const applyQuestState = useCallback(
    (next: NyQuestStateDTO) => {
      queryClient.setQueryData(['ny-quest-state', user?.id ?? null], next);
    },
    [queryClient, user?.id]
  );

  useEffect(() => {
    const onExternalUpdate = () => {
      void queryClient.invalidateQueries({ queryKey: ['ny-quest-state'] });
    };
    window.addEventListener('ny-quest:updated', onExternalUpdate);
    return () => window.removeEventListener('ny-quest:updated', onExternalUpdate);
  }, [queryClient]);

  const notifyEldoriaClueAwarded = useCallback(
    (clue: NyQuestClueDTO | null | undefined) => {
      if (!clue) return;
      playQuestClueChime();
      const currentCollected = (questState?.collected_count ?? 0) + 1;
      const required = questState?.required_clues ?? 7;
      if (currentCollected >= required) {
        notify(
          `Улика из Элдории: «${clue.title}» (${currentCollected}/${required})! Все улики собраны — открылась страница «Спасти Снежка»!`,
          'success'
        );
      } else {
        notify(
          `Крупный выигрыш у Уголька! Найдена улика: «${clue.title}» (${currentCollected}/${required})`,
          'success'
        );
      }
      void queryClient.invalidateQueries({ queryKey: ['ny-quest-state'] });
    },
    [notify, queryClient, questState?.collected_count, questState?.required_clues]
  );

  const value = useMemo<NyQuestContextValue>(() => {
    const effectivePreset = questState?.effective_preset ?? DEFAULT_MASCOT_HOME_PRESET;
    return {
      questState,
      isLoading,
      effectivePreset,
      questActiveForUser: Boolean(questState?.quest_active_for_user),
      snezhokMissing: Boolean(questState?.snezhok_missing),
      ugolyokCrying: Boolean(questState?.ugolyok_crying),
      canAccessRescuePage: Boolean(questState?.can_access_rescue_page),
      completed: Boolean(questState?.completed),
      hasBadge: Boolean(questState?.has_badge),
      collectedCount: questState?.collected_count ?? 0,
      requiredClues: questState?.required_clues ?? 7,
      foundTodayCount: questState?.found_today_count ?? 0,
      dailyClueLimit: questState?.daily_clue_limit ?? 0,
      dailyLimitReached: Boolean(questState?.daily_limit_reached),
      refreshQuestState,
      applyQuestState,
      notifyEldoriaClueAwarded,
    };
  }, [applyQuestState, isLoading, notifyEldoriaClueAwarded, questState, refreshQuestState]);

  return <NyQuestContext.Provider value={value}>{children}</NyQuestContext.Provider>;
}

export function useNyQuest(): NyQuestContextValue {
  return useContext(NyQuestContext);
}
