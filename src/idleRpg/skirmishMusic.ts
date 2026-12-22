import { isRpgSfxMuted } from './soundEffects.ts';

export interface SkirmishBgmTrack {
  id: string;
  title: string;
  vibe: string;
  url: string;
}

export const SKIRMISH_BGM_TRACKS: readonly SkirmishBgmTrack[] = [
  {
    id: 'tokyo_showdown',
    title: 'Tokyo Showdown',
    vibe: 'Acid-Jazz Funk',
    url: '/assets/aistudio/Tokyo_Showdown_eb1c16fd.mp3',
  },
  {
    id: 'velvet_ambush',
    title: 'Velvet Ambush',
    vibe: 'Jazz-Funk',
    url: '/assets/aistudio/Velvet_Ambush_b863c31e.mp3',
  },
  {
    id: 'rebel_skirmish',
    title: 'Rebel Skirmish',
    vibe: 'Jazz-Rock Groove',
    url: '/assets/aistudio/Rebel_Skirmish_bd714a29.mp3',
  },
  {
    id: 'falcon_flight',
    title: 'Falcon Flight',
    vibe: 'Flamenco Sky Duel',
    url: '/assets/aistudio/Falcon_Flight_999db102.mp3',
  },
  {
    id: 'brave_frontier',
    title: 'Brave Frontier',
    vibe: 'Symphonic Rock',
    url: '/assets/aistudio/Brave_Frontier_225bc92c.mp3',
  },
];

/** Dedicated vocal boss theme for the final observatory showdown against Aman (Third Personality). */
export const AMAN_FINAL_BOSS_BGM_TRACK: SkirmishBgmTrack = {
  id: 'stellar_finale',
  title: 'Stellar Finale',
  vibe: 'Symphonic Rock Opera',
  url: '/assets/aistudio/Stellar_Finale_7b030859.mp3',
};

const DEFAULT_BGM_VOLUME = 0.36;

let activeBgmAudio: HTMLAudioElement | null = null;
let activeBgmTrack: SkirmishBgmTrack | null = null;
let bgmPlayToken = 0;
let bgmMutedOverride: boolean | null = null;
let pendingGestureUnlock: (() => void) | null = null;

function clearGestureUnlock(): void {
  if (!pendingGestureUnlock || typeof window === 'undefined') return;
  window.removeEventListener('pointerdown', pendingGestureUnlock, true);
  window.removeEventListener('keydown', pendingGestureUnlock, true);
  pendingGestureUnlock = null;
}

/**
 * Returns a shuffled playlist of battle tracks for one skirmish.
 * Guarantees no repeated tracks within a skirmish for up to 5 rounds (and no adjacent repeats beyond 5).
 */
export function buildSkirmishBgmPlaylist(roundCount: number): SkirmishBgmTrack[] {
  const count = Math.max(1, Math.floor(roundCount));
  const result: SkirmishBgmTrack[] = [];

  while (result.length < count) {
    const pool = [...SKIRMISH_BGM_TRACKS];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    if (result.length > 0 && pool[0].id === result[result.length - 1].id && pool.length > 1) {
      const swapIdx = 1 + Math.floor(Math.random() * (pool.length - 1));
      const tmp = pool[0];
      pool[0] = pool[swapIdx];
      pool[swapIdx] = tmp;
    }
    for (const track of pool) {
      if (result.length < count) {
        result.push(track);
      }
    }
  }

  return result;
}

export function isSkirmishBgmMuted(): boolean {
  if (bgmMutedOverride !== null) return bgmMutedOverride;
  return isRpgSfxMuted();
}

export function stopSkirmishBgm(): void {
  bgmPlayToken += 1;
  clearGestureUnlock();
  if (activeBgmAudio) {
    try {
      activeBgmAudio.pause();
      activeBgmAudio.currentTime = 0;
    } catch {
      // Ignore cleanup errors on unloaded audio
    }
    activeBgmAudio.src = '';
    activeBgmAudio = null;
  }
  activeBgmTrack = null;
}

export function playSkirmishBgmTrack(
  track: SkirmishBgmTrack | null | undefined,
  options?: { volume?: number }
): void {
  if (!track) {
    stopSkirmishBgm();
    return;
  }
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    activeBgmTrack = track;
    return;
  }

  stopSkirmishBgm();
  const token = bgmPlayToken;
  activeBgmTrack = track;

  const el = new Audio(track.url);
  el.loop = true;
  el.preload = 'auto';
  el.volume = Math.max(0, Math.min(1, options?.volume ?? DEFAULT_BGM_VOLUME));
  activeBgmAudio = el;

  if (isSkirmishBgmMuted()) {
    return;
  }

  const tryPlay = () => {
    if (token !== bgmPlayToken || activeBgmAudio !== el || isSkirmishBgmMuted()) return;
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (token !== bgmPlayToken || activeBgmAudio !== el || isSkirmishBgmMuted()) return;
        clearGestureUnlock();
        const unlock = () => {
          clearGestureUnlock();
          if (token !== bgmPlayToken || activeBgmAudio !== el || isSkirmishBgmMuted()) return;
          el.play().catch(() => {});
        };
        pendingGestureUnlock = unlock;
        window.addEventListener('pointerdown', unlock, true);
        window.addEventListener('keydown', unlock, true);
      });
    }
  };

  tryPlay();
}

export function setSkirmishBgmMuted(muted: boolean): void {
  bgmMutedOverride = muted;
  clearGestureUnlock();
  if (!activeBgmAudio) return;
  if (muted) {
    try {
      activeBgmAudio.pause();
    } catch {
      // Ignore pause errors
    }
  } else {
    activeBgmAudio.play().catch(() => {});
  }
}

export function resetSkirmishBgmMuteOverride(): void {
  bgmMutedOverride = null;
}

export function getActiveSkirmishBgmTrack(): SkirmishBgmTrack | null {
  return activeBgmTrack;
}
