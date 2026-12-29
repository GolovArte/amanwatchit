import React, { useEffect, useState } from 'react';
import { ArrowLeft, Coins, Dice5, Dices, Flame, Music, Play, Sparkles } from 'lucide-react';
import {
  CASTLE_BLACKJACK_TABLE_BACKDROP,
  type CastleGameHost,
} from '../../idleRpg/castleLife';
import { CASTLE_RUNIC_SLOTS_BACKDROP } from '../../idleRpg/castleSlots';
import { CASTLE_DICE_POKER_BACKDROP } from '../../idleRpg/castleDicePoker';
import { SnezhokFullBodyPortrait } from './SnezhokFullBodyPortrait';
import { CastleGameHostToggle } from './CastleGameHostToggle';
import { playCustomAudioTrack, stopDialogueAudio } from '../../idleRpg/soundEffects';

export type CastleSnezhokGameId = 'blackjack' | 'slots' | 'dice_poker';

interface CastleGamesHubOverlayProps {
  heroDisplayName: string;
  heroGold: number;
  gameHost: CastleGameHost;
  onChangeGameHost: (host: CastleGameHost) => void;
  onSelectGame: (gameId: CastleSnezhokGameId) => void;
  onExit: () => void;
}

const HUB_GREETINGS: readonly string[] = [
  'Добро пожаловать в мой тайный игровой уголок, хозяин! Выбирай, во что сегодня будешь проигрывать мне золотые!',
  'Карты перетасованы, гномий автомат гудит, а кости уже греются в стаканчике. Во что сыграем, красавчик?',
  'У нас тут три честных развлечения: блэкджек, гномьи слоты и покер на костях. В каждом твоё золото смотрится потрясающе!',
];

const UGOLYOK_HUB_GREETINGS: readonly string[] = [
  'Проходи ближе к свету, хозяин. Со мной ставки горячее, а ночь в зале пролетает незаметно.',
  'Карты пахнут бархатом, руническая кузня гудит, а кости уже нагрелись в моих ладонях. С чего начнём?',
  'Блэкджек, гномий автомат или покер на костях — выбирай, куда сегодня вложишь своё золото и удачу.',
];

const HUB_GREETING_AUDIO_URLS: readonly string[] = [
  '/assets/audio/castle_snezhok/hub_greeting_01.ogg',
  '/assets/audio/castle_snezhok/hub_greeting_02.ogg',
  '/assets/audio/castle_snezhok/hub_greeting_03.ogg',
];

const UGOLYOK_HUB_GREETING_AUDIO_URLS: readonly string[] = [
  '/assets/audio/castle_ugolyok/hub_greeting_01.ogg',
  '/assets/audio/castle_ugolyok/hub_greeting_02.ogg',
  '/assets/audio/castle_ugolyok/hub_greeting_03.ogg',
];

interface GameMenuItem {
  id: CastleSnezhokGameId;
  title: string;
  subtitle: string;
  description: string;
  meta: string;
  imageUrl: string;
  fallbackGradient: string;
  ctaLabel: string;
}

function buildCastleGamesList(host: CastleGameHost): readonly GameMenuItem[] {
  const isUgolyok = host === 'ugolyok';
  return [
    {
      id: 'blackjack',
      title: isUgolyok ? 'Блэкджек с Угольком' : 'Блэкджек со Снежком',
      subtitle: 'Классическое двадцать одно',
      description: isUgolyok
        ? 'Партия против знойной крупье Уголька за зелёным сукном. Добрать карту, остановиться или удвоить ставку ради выплаты 3 к 2.'
        : 'Партия против крупье Снежка за зелёным сукном. Добрать карту, остановиться или удвоить ставку ради выплаты 3 к 2.',
      meta: 'Дилер стоит на 17 · Выплата 3 к 2 · 10–5 000 з.',
      imageUrl: CASTLE_BLACKJACK_TABLE_BACKDROP,
      fallbackGradient: 'from-[#144634] via-[#0B281E] to-[#06130F]',
      ctaLabel: 'Сесть за стол',
    },
    {
      id: 'slots',
      title: 'Фэнтези-слоты · Рунический автомат',
      subtitle: 'Гномья машина с 3 барабанами',
      description:
        'Механический гномий автомат с мечами, зельями, сундуками, проклятыми черепами и Рунами Кузни. Дёргай рычаг и лови до ×35.',
      meta: '3 барабана · 5 символов · До ×35 · 10–1 000 з.',
      imageUrl: CASTLE_RUNIC_SLOTS_BACKDROP,
      fallbackGradient: 'from-[#3B2112] via-[#1E130D] to-[#0D0A09]',
      ctaLabel: 'Крутить автомат',
    },
    {
      id: 'dice_poker',
      title: 'Покер на костях',
      subtitle: '5 костей · 2 броска как в «Ведьмаке»',
      description: isUgolyok
        ? 'Дуэль на пяти костях против Уголька: первый бросок, выбор костей на переброс и вскрытие комбинаций от пары до Покера.'
        : 'Дуэль на пяти костях против Снежка: первый бросок, выбор костей на переброс и вскрытие комбинаций от пары до Покера.',
      meta: '5 костей · 2 броска · До ×2.4 · 10–2 000 з.',
      imageUrl: CASTLE_DICE_POKER_BACKDROP,
      fallbackGradient: 'from-[#3F1620] via-[#1E0F14] to-[#0D0A0C]',
      ctaLabel: 'Бросить кости',
    },
  ];
}

export const CastleGamesHubOverlay: React.FC<CastleGamesHubOverlayProps> = ({
  heroDisplayName,
  heroGold,
  gameHost,
  onChangeGameHost,
  onSelectGame,
  onExit,
}) => {
  const isUgolyok = gameHost === 'ugolyok';
  const activeGreetings = isUgolyok ? UGOLYOK_HUB_GREETINGS : HUB_GREETINGS;
  const gamesList = buildCastleGamesList(gameHost);

  const [greetingIndex, setGreetingIndex] = useState<number>(() =>
    Math.floor(Math.random() * HUB_GREETINGS.length)
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [backdropFailed, setBackdropFailed] = useState<boolean>(false);
  const [danceTrigger, setDanceTrigger] = useState<number>(0);
  const [danceMode, setDanceMode] = useState<boolean>(false);

  const greeting = activeGreetings[greetingIndex % activeGreetings.length] ?? activeGreetings[0];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExit]);

  // Play active host's voiced parlor greeting (both Snezhok and Ugolyok)
  useEffect(() => {
    const activeAudioUrls = isUgolyok ? UGOLYOK_HUB_GREETING_AUDIO_URLS : HUB_GREETING_AUDIO_URLS;
    const audioUrl = activeAudioUrls[greetingIndex % activeAudioUrls.length];
    if (!audioUrl) {
      stopDialogueAudio();
      return;
    }
    playCustomAudioTrack(audioUrl);
    return () => {
      stopDialogueAudio();
    };
  }, [greetingIndex, isUgolyok]);

  const handleNextGreeting = () => {
    setGreetingIndex((prev) => (prev + 1) % activeGreetings.length);
  };

  return (
    <section
      aria-label={isUgolyok ? 'Игры с Угольком' : 'Игры со Снежком'}
      className="relative w-full min-h-[720px] sm:min-h-[780px] lg:min-h-[840px] overflow-hidden bg-[#0A0A0F] flex flex-col justify-between select-none"
    >
      {/* Atmospheric castle parlor backdrop */}
      {!backdropFailed ? (
        <img
          src={CASTLE_RUNIC_SLOTS_BACKDROP}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-45 pointer-events-none"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#291A10_0%,#110D10_60%,#08070A_100%)] pointer-events-none"
        />
      )}

      {/* Measured contrast scrims */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_50%_40%,rgba(12,10,14,0.48)_0%,rgba(8,7,11,0.86)_74%,rgba(6,6,9,0.96)_100%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-20 pointer-events-none bg-gradient-to-b from-[#07070A]/92 to-transparent"
      />

      {/* TOP BAR */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-4 sm:px-6 pt-3.5 pb-2.5 border-b border-[#D4A853]/20">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-display text-base sm:text-lg font-semibold text-[#F8E7BA] tracking-wide truncate">
              {isUgolyok ? 'Игры с Угольком' : 'Игры со Снежком'}
            </h3>
            <span className="hidden md:inline text-[11px] text-[#C8BEAA]/80">
              Игорный зал замка · Ставки на золото героя
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-sm sm:text-base font-semibold text-[#FDE68A] tabular-nums">
            <Coins className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span>{heroGold.toLocaleString('ru-RU')} з.</span>
          </div>

          <button
            type="button"
            onClick={onExit}
            title="Вернуться в комнаты замка (Esc)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#121116]/85 hover:bg-[#1E1C24] hover:border-[#D4A853]/55 text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Вернуться в замок</span>
          </button>
        </div>
      </header>

      {/* MAIN CONTENT: Game Cards Grid + Selected Host on the Side */}
      <div className="relative z-10 flex-1 flex flex-col lg:flex-row items-stretch justify-between gap-5 px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
        {/* Left/Center: Game Selection Cards */}
        <div className="flex-1 flex flex-col justify-center min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#C8BEAA]">
              Игрок: <span className="text-[#F8E7BA] font-medium">{heroDisplayName}</span> · Выберите соперницу и игру на золото
            </p>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[#C8BEAA]">С кем играть:</span>
              <CastleGameHostToggle
                host={gameHost}
                onChange={onChangeGameHost}
                size="prominent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {gamesList.map((game) => {
              const imgBroken = Boolean(failedImages[game.id]);
              return (
                <div
                  key={game.id}
                  className="group relative flex flex-col rounded-xl border border-[#D4A853]/30 bg-[#131118]/92 overflow-hidden transition-all duration-200 hover:border-[#FBBF24]/70 hover:-translate-y-0.5 shadow-[0_14px_34px_rgba(0,0,0,0.65)]"
                >
                  {/* Visual Cover */}
                  <div className="relative h-36 sm:h-40 w-full overflow-hidden bg-[#0C0B10]">
                    {!imgBroken ? (
                      <img
                        src={game.imageUrl}
                        alt={game.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [game.id]: true }))
                        }
                        className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div
                        className={`w-full h-full bg-gradient-to-br ${game.fallbackGradient} flex items-center justify-center`}
                      >
                        {game.id === 'slots' ? (
                          <Flame className="w-10 h-10 text-[#F59E0B]/70" />
                        ) : game.id === 'dice_poker' ? (
                          <Dices className="w-10 h-10 text-[#FBBF24]/75" />
                        ) : (
                          <Dice5 className="w-10 h-10 text-[#4ADE80]/70" />
                        )}
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#131118] via-[#131118]/25 to-transparent"
                    />
                  </div>

                  {/* Card Body */}
                  <div className="flex-1 flex flex-col justify-between p-4 sm:p-5 gap-4">
                    <div>
                      <div className="text-xs text-[#D4A853]/90 font-medium mb-1">
                        {game.subtitle}
                      </div>
                      <h4 className="font-display text-lg font-semibold text-[#FAF0D7] leading-snug">
                        {game.title}
                      </h4>
                      <p className="mt-2 text-xs sm:text-[13px] leading-relaxed text-[#C8C0B2]">
                        {game.description}
                      </p>
                      <div className="mt-3 text-[11px] text-[#9E9587] tabular-nums">
                        {game.meta}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectGame(game.id)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#FBBF24]/70 bg-gradient-to-b from-[#D99B26] to-[#A66D14] hover:from-[#E7AA32] hover:to-[#B87A18] text-xs sm:text-sm font-semibold text-[#160F06] shadow-[0_6px_18px_rgba(217,155,38,0.28)] transition-all cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                      <span>{game.ctaLabel}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Edge: Full-Height Standing Snezhok Parlor Host (pose changes & tavern dance!) */}
        <aside className="w-full lg:w-[355px] xl:w-[400px] shrink-0 flex flex-col items-center justify-end gap-2.5 pt-2 lg:pt-0 border-t lg:border-t-0 lg:border-l border-[#D4A853]/15 lg:pl-5">
          {/* Speech bubble cleanly above her head */}
          <div className="relative w-full max-w-[335px] rounded-xl border border-[#D4A853]/45 bg-[#120F16]/94 px-3.5 py-3 shadow-[0_10px_28px_rgba(0,0,0,0.65)]">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span
                className={`text-[11px] font-semibold ${
                  isUgolyok ? 'text-[#FDA4AF]' : 'text-[#E5BC6B]'
                }`}
              >
                {isUgolyok ? 'Уголёк · Знойная крупье' : 'Снежок · Хозяйка зала'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDanceMode((prev) => {
                      const next = !prev;
                      if (next) setDanceTrigger((d) => d + 1);
                      return next;
                    });
                  }}
                  aria-pressed={danceMode}
                  title={
                    danceMode
                      ? 'Остановить танец'
                      : isUgolyok
                        ? 'Танец Уголька'
                        : 'Танец Снежка'
                  }
                  className={`inline-flex items-center gap-1 text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                    danceMode
                      ? 'text-[#FDE047] font-semibold'
                      : 'text-[#B5AA99] hover:text-[#FDE68A]'
                  }`}
                >
                  <Music className="w-3 h-3" />
                  <span>{danceMode ? 'Танцует!' : 'Танец'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleNextGreeting}
                  title="Другая реплика"
                  className="text-[11px] text-[#B5AA99] hover:text-[#FDE68A] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-[#F5EFE2]">
              «{greeting}»
            </p>
            <span
              aria-hidden="true"
              className="hidden lg:block absolute -bottom-[7px] left-1/2 -translate-x-1/2 w-3 h-3 rotate-45 border-b border-r border-[#D4A853]/45 bg-[#120F16]/94"
            />
          </div>

          {/* Full-Body Standing Parlor Host (Head to Boots, no cropping, click to dance!) */}
          <button
            type="button"
            onClick={() => {
              handleNextGreeting();
              setDanceTrigger((d) => d + 1);
            }}
            title={
              isUgolyok
                ? 'Нажмите на Уголька — станцует и сменит позу!'
                : 'Нажмите на Снежка — станцует и сменит позу!'
            }
            className="relative shrink-0 flex items-end justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]/70 rounded-xl overflow-visible"
          >
            <SnezhokFullBodyPortrait
              key={gameHost}
              host={gameHost}
              state="idle"
              quipTrigger={greeting}
              actionTrigger={greetingIndex}
              danceTrigger={danceTrigger}
              dancing={danceMode}
              className="h-[420px] w-[280px] sm:h-[490px] sm:w-[327px] lg:h-[545px] lg:w-[364px] xl:h-[595px] xl:w-[397px]"
            />
          </button>
        </aside>
      </div>
    </section>
  );
};
