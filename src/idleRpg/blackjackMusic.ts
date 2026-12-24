import { isRpgSfxMuted } from './soundEffects.ts';

export interface BlackjackBgmTrack {
  id: string;
  title: string;
  vibe: string;
  url: string;
}

/**
 * Background music for the Castle Blackjack table with Snezhok.
 * Session flow: when the player places their first bet, "Golden Bet" plays once;
 * as soon as it ends, "High Stakes" takes over on an infinite loop.
 */
export type CastleGameMusicKind = 'blackjack' | 'slots' | 'dice_poker';

export const BLACKJACK_INTRO_TRACK: BlackjackBgmTrack = {
  id: 'golden_bet',
  title: 'Golden Bet',
  vibe: 'Electro-Swing Vocals',
  url: '/assets/aistudio/Golden_Bet_a7b79626.ogg',
};

export const SLOTS_INTRO_TRACK: BlackjackBgmTrack = {
  id: 'gnomish_jackpot',
  title: 'Gnomish Jackpot',
  vibe: 'Dwarven Electro-Folk Vocals',
  url: '/assets/aistudio/Gnomish_Jackpot_2a788712.ogg',
};

export const DICE_POKER_INTRO_TRACK: BlackjackBgmTrack = {
  id: 'tavern_luck',
  title: 'Tavern Luck',
  vibe: 'Tavern Swing Vocals',
  url: '/assets/aistudio/Tavern_Luck_ce7b60fc.ogg',
};

export const BLACKJACK_LOOP_TRACK: BlackjackBgmTrack = {
  id: 'high_stakes',
  title: 'High Stakes',
  vibe: 'Jazz-Funk Instrumental',
  url: '/assets/aistudio/High_Stakes_04eec28d.ogg',
};

export const BLACKJACK_BGM_TRACKS: readonly BlackjackBgmTrack[] = [
  BLACKJACK_INTRO_TRACK,
  BLACKJACK_LOOP_TRACK,
];

const GAME_INTRO_TRACK_MAP: Record<CastleGameMusicKind, BlackjackBgmTrack> = {
  blackjack: BLACKJACK_INTRO_TRACK,
  slots: SLOTS_INTRO_TRACK,
  dice_poker: DICE_POKER_INTRO_TRACK,
};

const BLACKJACK_BGM_MUTE_STORAGE_KEY = 'eldoria_blackjack_bgm_muted';
const DEFAULT_BLACKJACK_BGM_VOLUME = 0.34;
const DUCKED_BLACKJACK_BGM_VOLUME = 0.14;

let activeAudio: HTMLAudioElement | null = null;
let activeTrack: BlackjackBgmTrack | null = null;
let activeGameKind: CastleGameMusicKind | null = null;
let playToken = 0;
let cachedMutedOverride: boolean | null = null;
let pendingGestureUnlock: (() => void) | null = null;
let activeTargetVolume = DEFAULT_BLACKJACK_BGM_VOLUME;
let isDucked = false;

function applyActiveBgmVolume(): void {
  if (!activeAudio) return;
  const nextVol = isDucked ? Math.min(activeTargetVolume, DUCKED_BLACKJACK_BGM_VOLUME) : activeTargetVolume;
  activeAudio.volume = Math.max(0, Math.min(1, nextVol));
}

export function setBlackjackBgmDucked(ducked: boolean): void {
  isDucked = ducked;
  applyActiveBgmVolume();
}

export interface BlackjackBgmOptions {
  volume?: number;
  onTrackChange?: (track: BlackjackBgmTrack | null) => void;
}

function clearGestureUnlock(): void {
  if (!pendingGestureUnlock || typeof window === 'undefined') return;
  window.removeEventListener('pointerdown', pendingGestureUnlock, true);
  window.removeEventListener('keydown', pendingGestureUnlock, true);
  pendingGestureUnlock = null;
}

function readStoredMutePreference(): boolean | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BLACKJACK_BGM_MUTE_STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function isBlackjackBgmMuted(): boolean {
  if (cachedMutedOverride !== null) return cachedMutedOverride;
  const stored = readStoredMutePreference();
  if (stored !== null) {
    cachedMutedOverride = stored;
    return stored;
  }
  return isRpgSfxMuted();
}

export function setBlackjackBgmMuted(muted: boolean): void {
  cachedMutedOverride = muted;
  clearGestureUnlock();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BLACKJACK_BGM_MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  if (!activeAudio) return;
  if (muted) {
    try {
      activeAudio.pause();
    } catch {
      // Ignore pause errors
    }
  } else {
    activeAudio.play().catch(() => {});
  }
}

export function stopBlackjackBgm(): void {
  playToken += 1;
  clearGestureUnlock();
  isDucked = false;
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ignore cleanup errors
    }
    activeAudio.src = '';
    activeAudio = null;
  }
  activeTrack = null;
  activeGameKind = null;
}

function playSingleTrack(
  track: BlackjackBgmTrack,
  gameKind: CastleGameMusicKind,
  loop: boolean,
  options?: BlackjackBgmOptions,
  onFinished?: () => void
): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return;
  }

  stopBlackjackBgm();
  const token = playToken;
  activeTrack = track;
  activeGameKind = gameKind;
  options?.onTrackChange?.(track);

  activeTargetVolume = Math.max(0, Math.min(1, options?.volume ?? DEFAULT_BLACKJACK_BGM_VOLUME));
  const el = new Audio(track.url);
  el.loop = loop;
  el.preload = 'auto';
  if (!loop && onFinished) {
    el.onended = () => {
      if (token !== playToken || activeAudio !== el) return;
      onFinished();
    };
  }
  activeAudio = el;
  applyActiveBgmVolume();

  if (isBlackjackBgmMuted()) {
    return;
  }

  const p = el.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      if (token !== playToken || activeAudio !== el || isBlackjackBgmMuted()) return;
      clearGestureUnlock();
      const unlock = () => {
        clearGestureUnlock();
        if (token !== playToken || activeAudio !== el || isBlackjackBgmMuted()) return;
        el.play().catch(() => {});
      };
      pendingGestureUnlock = unlock;
      window.addEventListener('pointerdown', unlock, true);
      window.addEventListener('keydown', unlock, true);
    });
  }
}

/**
 * Starts a castle mini-game soundtrack sequence:
 * 1) Plays the game's signature vocal song once ("Golden Bet", "Gnomish Jackpot", or "Tavern Luck").
 * 2) When the vocal song ends, seamlessly transitions to "High Stakes" instrumental on an infinite loop.
 */
export function startCastleGameMusicSequence(
  game: CastleGameMusicKind,
  options?: BlackjackBgmOptions
): BlackjackBgmTrack | null {
  if (activeAudio && activeGameKind === game) {
    options?.onTrackChange?.(activeTrack);
    return activeTrack;
  }
  const introTrack = GAME_INTRO_TRACK_MAP[game] ?? BLACKJACK_INTRO_TRACK;
  playSingleTrack(introTrack, game, false, options, () => {
    playSingleTrack(BLACKJACK_LOOP_TRACK, game, true, options);
  });
  return activeTrack;
}

/**
 * Starts the blackjack table soundtrack sequence on the player's first bet:
 * 1) Plays "Golden Bet" once.
 * 2) When "Golden Bet" ends, seamlessly switches to "High Stakes" on an infinite loop.
 * Safe to call repeatedly — if the session soundtrack has already started, this is a no-op.
 */
export function startBlackjackBetMusicSequence(
  options?: BlackjackBgmOptions
): BlackjackBgmTrack | null {
  return startCastleGameMusicSequence('blackjack', options);
}

export function getActiveBlackjackBgmTrack(): BlackjackBgmTrack | null {
  return activeTrack;
}
