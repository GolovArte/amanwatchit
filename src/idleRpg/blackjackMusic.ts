import { isRpgSfxMuted } from './soundEffects.ts';
import type { CastleGameHost } from './castleLife.ts';

export interface BlackjackBgmTrack {
  id: string;
  title: string;
  vibe: string;
  url: string;
  host?: CastleGameHost;
  /** Ready-to-use Lyria 4 prompt with lyrics for generating this track. */
  lyria4Prompt?: string;
}

/**
 * Background music for the Castle mini-games with Snezhok or Ugolyok.
 * Session flow: when a game starts (or first bet is placed in Blackjack),
 * the active host's signature vocal song plays once; as soon as it ends
 * (or if a host track file is not generated yet), "High Stakes" takes over on an infinite loop.
 */
export type CastleGameMusicKind = 'blackjack' | 'slots' | 'dice_poker';

export const BLACKJACK_INTRO_TRACK: BlackjackBgmTrack = {
  id: 'golden_bet',
  title: 'Golden Bet',
  vibe: 'Electro-Swing Vocals',
  url: '/assets/aistudio/Golden_Bet_a7b79626.ogg',
  host: 'snezhok',
};

export const SLOTS_INTRO_TRACK: BlackjackBgmTrack = {
  id: 'gnomish_jackpot',
  title: 'Gnomish Jackpot',
  vibe: 'Dwarven Electro-Folk Vocals',
  url: '/assets/aistudio/Gnomish_Jackpot_2a788712.ogg',
  host: 'snezhok',
};

export const DICE_POKER_INTRO_TRACK: BlackjackBgmTrack = {
  id: 'tavern_luck',
  title: 'Tavern Luck',
  vibe: 'Tavern Swing Vocals',
  url: '/assets/aistudio/Tavern_Luck_ce7b60fc.ogg',
  host: 'snezhok',
};

/**
 * Ready-to-use Lyria 4 prompts (with full Russian lyrics) for Ugolyok's 3 castle game songs.
 * Each song reflects Ugolyok's smoky, confident, crimson-and-gold ember croupier persona
 * while contrasting Snezhok's bright bouncy soundtracks.
 */
export const UGOLYOK_LYRIA_4_SONG_PROMPTS: Readonly<
  Record<
    CastleGameMusicKind,
    {
      id: string;
      title: string;
      vibe: string;
      targetFile: string;
      prompt: string;
    }
  >
> = {
  blackjack: {
    id: 'ember_velvet_21',
    title: 'Бархат и Угли (21)',
    vibe: 'Dark Electro-Swing · Sultry Alto Vocals',
    targetFile: '/assets/aistudio/High_Stakes_ugolyok_e49a6284.ogg',
    prompt: `Genre: Dark cabaret electro-swing, smoky medieval-noir jazz lounge, 118 BPM, D minor.
Instrumentation: Punchy walking upright bass, brushed swing snare with subtle electro kick, muted brass stabs, sultry tenor saxophone fills, warm Fender Rhodes chords, subtle finger snaps and card-shuffle percussion textures.
Vocals: Velvety, confident, slightly husky young female alto singing in crisp Russian with playful deadpan charm, smoky cabaret phrasing, and effortless rhythmic swagger.
Mood: Candlelit high-stakes castle card parlor, crimson velvet, glowing embers, seductive tension, cheeky elegance.

Lyrics:
[Verse 1]
Свечи тают на зелёном сукне,
Ты глядишь на карты, но думаешь обо мне.
Снежок смеётся где-то там за стеной,
А здесь по-тихому играют со мной.
Алый плащ, золотая кайма,
От моих раскладов кругом идёт голова.
Не спеши, герой, придержи свой пыл —
Ты ещё не знаешь, что я в рукаве прикрыл.

[Pre-Chorus]
Стук монет — как искры из огня,
Ставь по-крупному, взгляни на меня.
Ещё одну карту или хватит рисковать?
Уголёк умеет ждать…

[Chorus]
Двадцать одно — и золото горит!
Бархат и угли, азарт не спит!
Тяни ещё карту, если смел, герой —
Сегодня вся удача спорит со мной!
Туз на столе, в глазах янтарный свет,
В замке Элдории жарче ставок нет!

[Verse 2]
Холодный расчёт и тёплая ладонь,
Удвоишь ставку — разожжёшь огонь.
Перебор? Не страшно, золотой звенит,
Я соберу твои монеты без лишних обид.
Ну а если блэкджек вытянешь вдруг —
Приподниму бровь и очерчу круг:
Забирай свой куш, лорд, красивая игра…
Только не уходи со стола до утра.

[Chorus]
Двадцать одно — и золото горит!
Бархат и угли, азарт не спит!
Тяни ещё карту, если смел, герой —
Сегодня вся удача спорит со мной!
Туз на столе, в глазах янтарный свет,
В замке Элдории жарче ставок нет!

[Outro]
Шёпот карт, янтарный взгляд…
Ещё раздачу? Ставь наугад.
Уголёк раздаёт — двадцать одно.`,
  },
  slots: {
    id: 'forge_ember_jackpot',
    title: 'Искра Рунической Кузни',
    vibe: 'Dark Folk-Electro Rock · Fiery Alto Vocals',
    targetFile: '/assets/aistudio/Brass_and_Embers_2208912c.ogg',
    prompt: `Genre: Driving dark fantasy electro-folk rock, dwarven steampunk groove, 128 BPM, E minor.
Instrumentation: Heavy rhythmic anvil clanks and brass gear ticks integrated into a punchy electro-rock beat, distorted bass synth, fiery Eastern-tinged fiddle and bouzouki riffs, bold low brass section, shimmering golden chime accents on the chorus.
Vocals: Rich, sultry, energetic young female alto singing in clear Russian with fiery confidence, teasing smirk, and commanding theatrical delivery.
Mood: Glowing dwarven forge parlor, molten gold, spinning brass reels, risky thrill, magical sparks.

Lyrics:
[Verse 1]
Латунь дрожит, в шестернях живёт жар,
Гномы сковали этот хитрый дар.
Три барабана — как три сердца в огне,
Бросай монету и шагай ко мне.
Мечи, зелья, сундук до краёв,
И зелёный череп средь древних рун и снов.
Снежок хлопочет, а я тихо стою —
Я слышу, как металл поёт судьбу твою.

[Pre-Chorus]
Хватай рычаг, не дрожи, мой лорд,
Здесь смелый забирает золотой аккорд!
Раз, два, три — замри и гляди,
Какая искра вспыхнет впереди!

[Chorus]
Крути барабаны! Пылает руна кузни!
Золото сыплется, а череп пусть уснёт!
Тяни за рычаг, проверь свой жар и пульс —
Уголёк рядом, когда джекпот поёт!
Три руны в ряд — и вспыхнет весь зал!
Ты сам этот огонь сегодня призвал!

[Verse 2]
Щёлк — первый меч, щёлк — алый эликсир,
Замер третий круг, и затаился мир.
Проклятый череп скалит изумрудный взгляд —
Не унывай, герой, попробуй всё назад!
Автомат упрямый, он любит смельчаков,
Что не боятся жара и звенящих оков.
Ещё монету — и посмотрим сейчас,
Кто сорвёт куш в этот полуночный час!

[Chorus]
Крути барабаны! Пылает руна кузни!
Золото сыплется, а череп пусть уснёт!
Тяни за рычаг, проверь свой жар и пульс —
Уголёк рядом, когда джекпот поёт!
Три руны в ряд — и вспыхнет весь зал!
Ты сам этот огонь сегодня призвал!

[Outro]
Звон монет, шестерёнок бег…
С Угольком в кузне не бывает скучных ставок.
Тяни рычаг.`,
  },
  dice_poker: {
    id: 'ashes_and_sixes',
    title: 'Пепел и Шестёрки',
    vibe: 'Gypsy-Swing & Hearth Tavern Blues · Husky Alto Vocals',
    targetFile: '/assets/aistudio/Ashes_and_Sixes_0749259f.ogg',
    prompt: `Genre: Sultry Balkan gypsy-swing meets medieval hearth tavern blues, 112 BPM, A minor.
Instrumentation: Rhythmic wooden dice-cup rattle and tabletop knocks as organic percussion, nimble acoustic gypsy guitar (la pompe), warm smoky accordion, plucked double bass, sly violin slides, occasional clinking gold coins.
Vocals: Warm, velvety, slightly husky young female alto singing in expressive Russian with witty tavern poise, calm teasing cadence, and playful smiles in the phrasing.
Mood: Cozy firelit castle oak table, five warm dice, clever second-roll tension, smoky fireside rivalry.

Lyrics:
[Verse 1]
Пять тёплых костей в дубовом лотке,
Трещит камин, блестит вино в кубке.
Здесь не спасёт ни щит, ни острый меч —
Здесь грани решат, чьё золото сберечь.
Тряси стакан, герой, не прячь глаза,
Второй бросок — как перед бурей гроза.
Пара или тройка? Малый стрит в руках?
Уголёк читает удачу в угольках.

[Pre-Chorus]
Стук по дереву — раз и два,
От этих граней кружится голова.
Что оставишь, а что бросишь вновь?
В покере на костях закипает кровь!

[Chorus]
Пепел и шестёрки! Стучат кости в ряд!
Пять граней спорят, чьи глаза горят!
Фулл-хаус, каре или покер на стол —
Против Уголька ты на жаркий бой пришёл!
Кружится стакан, и звенит дубовый край —
Бросай смелее, лорд, не отступай!

[Verse 2]
Снежок бы кричала и дула на кубы,
А я лишь грею грани у огня судьбы.
Выпало каре? Признаю — хорош,
За такой бросок и казну не жаль отдашь.
Ну а коль единицы выстроятся в строй —
Я тихо улыбнусь и заберу куш свой.
Налей ещё вина, проверь свою ладонь —
Пока горит очаг, мы держим этот огонь.

[Chorus]
Пепел и шестёрки! Стучат кости в ряд!
Пять граней спорят, чьи глаза горят!
Фулл-хаус, каре или покер на стол —
Против Уголька ты на жаркий бой пришёл!
Кружится стакан, и звенит дубовый край —
Бросай смелее, лорд, не отступай!

[Outro]
Стук костей, тёплый дым очага…
Шестёрки любят твёрдую руку.
Твой бросок, хозяин.`,
  },
};

export const UGOLYOK_BLACKJACK_INTRO_TRACK: BlackjackBgmTrack = {
  id: UGOLYOK_LYRIA_4_SONG_PROMPTS.blackjack.id,
  title: UGOLYOK_LYRIA_4_SONG_PROMPTS.blackjack.title,
  vibe: UGOLYOK_LYRIA_4_SONG_PROMPTS.blackjack.vibe,
  url: UGOLYOK_LYRIA_4_SONG_PROMPTS.blackjack.targetFile,
  host: 'ugolyok',
  lyria4Prompt: UGOLYOK_LYRIA_4_SONG_PROMPTS.blackjack.prompt,
};

export const UGOLYOK_SLOTS_INTRO_TRACK: BlackjackBgmTrack = {
  id: UGOLYOK_LYRIA_4_SONG_PROMPTS.slots.id,
  title: UGOLYOK_LYRIA_4_SONG_PROMPTS.slots.title,
  vibe: UGOLYOK_LYRIA_4_SONG_PROMPTS.slots.vibe,
  url: UGOLYOK_LYRIA_4_SONG_PROMPTS.slots.targetFile,
  host: 'ugolyok',
  lyria4Prompt: UGOLYOK_LYRIA_4_SONG_PROMPTS.slots.prompt,
};

export const UGOLYOK_DICE_POKER_INTRO_TRACK: BlackjackBgmTrack = {
  id: UGOLYOK_LYRIA_4_SONG_PROMPTS.dice_poker.id,
  title: UGOLYOK_LYRIA_4_SONG_PROMPTS.dice_poker.title,
  vibe: UGOLYOK_LYRIA_4_SONG_PROMPTS.dice_poker.vibe,
  url: UGOLYOK_LYRIA_4_SONG_PROMPTS.dice_poker.targetFile,
  host: 'ugolyok',
  lyria4Prompt: UGOLYOK_LYRIA_4_SONG_PROMPTS.dice_poker.prompt,
};

export const BLACKJACK_LOOP_TRACK: BlackjackBgmTrack = {
  id: 'high_stakes',
  title: 'High Stakes',
  vibe: 'Jazz-Funk Instrumental',
  url: '/assets/aistudio/High_Stakes_04eec28d.ogg',
};

export const BLACKJACK_BGM_TRACKS: readonly BlackjackBgmTrack[] = [
  BLACKJACK_INTRO_TRACK,
  UGOLYOK_BLACKJACK_INTRO_TRACK,
  BLACKJACK_LOOP_TRACK,
];

const GAME_INTRO_TRACK_BY_HOST: Record<
  CastleGameHost,
  Record<CastleGameMusicKind, BlackjackBgmTrack>
> = {
  snezhok: {
    blackjack: BLACKJACK_INTRO_TRACK,
    slots: SLOTS_INTRO_TRACK,
    dice_poker: DICE_POKER_INTRO_TRACK,
  },
  ugolyok: {
    blackjack: UGOLYOK_BLACKJACK_INTRO_TRACK,
    slots: UGOLYOK_SLOTS_INTRO_TRACK,
    dice_poker: UGOLYOK_DICE_POKER_INTRO_TRACK,
  },
};

const INTRO_VOCAL_TRACK_IDS = new Set<string>([
  BLACKJACK_INTRO_TRACK.id,
  SLOTS_INTRO_TRACK.id,
  DICE_POKER_INTRO_TRACK.id,
  UGOLYOK_BLACKJACK_INTRO_TRACK.id,
  UGOLYOK_SLOTS_INTRO_TRACK.id,
  UGOLYOK_DICE_POKER_INTRO_TRACK.id,
]);

export function isCastleIntroVocalTrack(trackId: string | null | undefined): boolean {
  return Boolean(trackId && INTRO_VOCAL_TRACK_IDS.has(trackId));
}

export function getCastleGameIntroTrack(
  game: CastleGameMusicKind,
  host: CastleGameHost = 'snezhok'
): BlackjackBgmTrack {
  return GAME_INTRO_TRACK_BY_HOST[host]?.[game] ?? BLACKJACK_INTRO_TRACK;
}

const BLACKJACK_BGM_MUTE_STORAGE_KEY = 'eldoria_blackjack_bgm_muted';
const DEFAULT_BLACKJACK_BGM_VOLUME = 0.34;
const DUCKED_BLACKJACK_BGM_VOLUME = 0.14;

let activeAudio: HTMLAudioElement | null = null;
let activeTrack: BlackjackBgmTrack | null = null;
let activeGameKind: CastleGameMusicKind | null = null;
let activeGameHost: CastleGameHost | null = null;
let playToken = 0;
let cachedMutedOverride: boolean | null = null;
let pendingGestureUnlock: (() => void) | null = null;
let activeTargetVolume = DEFAULT_BLACKJACK_BGM_VOLUME;
let isDucked = false;

function applyActiveBgmVolume(): void {
  if (!activeAudio) return;
  const nextVol = isDucked
    ? Math.min(activeTargetVolume, DUCKED_BLACKJACK_BGM_VOLUME)
    : activeTargetVolume;
  activeAudio.volume = Math.max(0, Math.min(1, nextVol));
}

export function setBlackjackBgmDucked(ducked: boolean): void {
  isDucked = ducked;
  applyActiveBgmVolume();
}

export interface BlackjackBgmOptions {
  host?: CastleGameHost;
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
      activeAudio.onerror = null;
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
  activeGameHost = null;
}

function playSingleTrack(
  track: BlackjackBgmTrack,
  gameKind: CastleGameMusicKind,
  host: CastleGameHost,
  loop: boolean,
  options?: BlackjackBgmOptions,
  onFinished?: () => void,
  onFallbackError?: () => void
): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return;
  }

  stopBlackjackBgm();
  const token = playToken;
  activeTrack = track;
  activeGameKind = gameKind;
  activeGameHost = host;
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
  if (onFallbackError) {
    el.onerror = () => {
      if (token !== playToken || activeAudio !== el) return;
      onFallbackError();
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
      // If the source itself failed to load (e.g. ungenerated Ugolyok song), let onerror fall back
      if (el.error) {
        onFallbackError?.();
        return;
      }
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
 * Starts a castle mini-game soundtrack sequence for the selected host ('snezhok' | 'ugolyok'):
 * 1) Plays the active host's signature vocal song once.
 *    When Ugolyok is selected, plays Ugolyok's song instead of Snezhok's (never Snezhok's song!).
 *    If Ugolyok's audio file has not been generated/placed yet, cleanly falls back to "High Stakes".
 * 2) When the vocal song ends, seamlessly transitions to "High Stakes" instrumental on an infinite loop.
 */
export function startCastleGameMusicSequence(
  game: CastleGameMusicKind,
  options?: BlackjackBgmOptions
): BlackjackBgmTrack | null {
  const host: CastleGameHost = options?.host ?? 'snezhok';
  if (activeAudio && activeGameKind === game && activeGameHost === host) {
    options?.onTrackChange?.(activeTrack);
    return activeTrack;
  }
  const introTrack = getCastleGameIntroTrack(game, host);
  const startLoopFallback = () => {
    playSingleTrack(BLACKJACK_LOOP_TRACK, game, host, true, options);
  };
  playSingleTrack(introTrack, game, host, false, options, startLoopFallback, startLoopFallback);
  return activeTrack;
}

/**
 * Starts the blackjack table soundtrack sequence on the player's first bet.
 * Safe to call repeatedly for the same host; switching host swaps to the new host's song.
 */
export function startBlackjackBetMusicSequence(
  options?: BlackjackBgmOptions
): BlackjackBgmTrack | null {
  return startCastleGameMusicSequence('blackjack', options);
}

export function getActiveBlackjackBgmTrack(): BlackjackBgmTrack | null {
  return activeTrack;
}
