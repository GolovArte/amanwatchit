import React, { useMemo, useState } from 'react';
import {
  Backpack,
  BookOpen,
  Check,
  Coins,
  Compass,
  Dices,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  UserRound,
} from 'lucide-react';
import { computeHeroStats, RPG_CLASS_REGISTRY } from '../../idleRpg/classes';
import {
  getBackstoriesForClass,
  resolveBackstoryForGender,
  RPG_GENDER_LABELS,
  RPG_RANDOM_HERO_NAMES,
  RPG_STARTER_CLASS_LIST,
  RPG_STARTER_CLASS_MAP,
} from '../../idleRpg/characterCreation';
import { getEquipmentByIds } from '../../idleRpg/equipment';
import {
  EQUIPMENT_SLOT_LABELS,
  RPG_RARITY_META,
  RPG_STAT_LABELS,
  type RpgBackstoryId,
  type RpgHeroGender,
  type RpgStarterClassId,
} from '../../types';
import { PixelEquipIcon, PixelHeroSprite } from './PixelSprites';

export interface CharacterCreationSubmitPayload {
  character_name: string;
  gender: RpgHeroGender;
  starting_class: RpgStarterClassId;
  backstory_id: RpgBackstoryId;
}

interface CharacterCreationScreenProps {
  defaultName?: string;
  isSubmitting: boolean;
  onSubmit: (payload: CharacterCreationSubmitPayload) => void;
}

const VALID_NAME_REGEX = /^[\p{L}\p{N} '\-]+$/u;
const CITADEL_BACKDROP_URL = '/src/assets/images/idle_loc_citadel_1797366369805.webp';

function sanitizeInitialName(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  if (cleaned.length >= 2 && VALID_NAME_REGEX.test(cleaned)) {
    return cleaned;
  }
  return '';
}

export function CharacterCreationScreen({
  defaultName,
  isSubmitting,
  onSubmit,
}: CharacterCreationScreenProps) {
  const [gender, setGender] = useState<RpgHeroGender>('male');
  const [characterName, setCharacterName] = useState<string>(
    () => sanitizeInitialName(defaultName) || RPG_RANDOM_HERO_NAMES.male[0]
  );
  const [startingClass, setStartingClass] = useState<RpgStarterClassId>('warrior');
  const [backstoryId, setBackstoryId] = useState<RpgBackstoryId>(
    () => getBackstoriesForClass('warrior')[0].id
  );
  const [touchedName, setTouchedName] = useState<boolean>(false);

  const selectedPreset = RPG_STARTER_CLASS_MAP[startingClass];
  const selectedClassDef = RPG_CLASS_REGISTRY[startingClass];
  const classBackstories = useMemo(
    () => getBackstoriesForClass(startingClass, gender),
    [startingClass, gender]
  );
  const selectedBackstory = useMemo(
    () => resolveBackstoryForGender(backstoryId, gender),
    [backstoryId, gender]
  );

  const handleClassChange = (nextClass: RpgStarterClassId) => {
    setStartingClass(nextClass);
    const available = getBackstoriesForClass(nextClass);
    if (!available.some((b) => b.id === backstoryId)) {
      setBackstoryId(available[0].id);
    }
  };

  const equippedItems = useMemo(
    () => getEquipmentByIds(selectedPreset.equippedIds),
    [selectedPreset.equippedIds]
  );
  const bagItems = useMemo(
    () => getEquipmentByIds(selectedPreset.bagIds),
    [selectedPreset.bagIds]
  );

  const previewStats = useMemo(
    () => computeHeroStats(1, equippedItems, backstoryId).stats,
    [equippedItems, backstoryId]
  );
  const startingGold = 45 + selectedBackstory.bonusGold;

  const trimmedName = characterName.trim().replace(/\s+/g, ' ');
  const nameValidationError = useMemo(() => {
    if (trimmedName.length < 2) {
      return 'Введите имя героя длиной от 2 до 24 символов.';
    }
    if (trimmedName.length > 24) {
      return 'Имя не может быть длиннее 24 символов.';
    }
    if (!VALID_NAME_REGEX.test(trimmedName)) {
      return 'Допустимы буквы, цифры, пробел, дефис и апостроф.';
    }
    return null;
  }, [trimmedName]);

  const handleRandomName = (targetGender: RpgHeroGender = gender) => {
    const pool = RPG_RANDOM_HERO_NAMES[targetGender];
    const candidates = pool.filter((n) => n !== trimmedName);
    const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
    setCharacterName(picked);
    setTouchedName(false);
  };

  const handleGenderChange = (nextGender: RpgHeroGender) => {
    if (nextGender === gender) return;
    const prevPool = RPG_RANDOM_HERO_NAMES[gender];
    const isUsingPresetName = prevPool.includes(trimmedName);
    setGender(nextGender);
    // Keep custom names intact, but swap preset placeholder names to match newly selected gender
    if (isUsingPresetName) {
      const nextPool = RPG_RANDOM_HERO_NAMES[nextGender];
      const nextIndex = Math.max(0, prevPool.indexOf(trimmedName)) % nextPool.length;
      setCharacterName(nextPool[nextIndex]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouchedName(true);
    if (nameValidationError || isSubmitting) return;
    onSubmit({
      character_name: trimmedName,
      gender,
      starting_class: startingClass,
      backstory_id: backstoryId,
    });
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Welcome Intro Hero Banner */}
      <section className="relative rounded-2xl border border-[#D4A853]/30 bg-[#101116] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
        <div className="relative min-h-[220px] sm:min-h-[250px] flex flex-col justify-end p-5 sm:p-8">
          <img
            src={CITADEL_BACKDROP_URL}
            alt="Цитадель Дубовый Щит"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
            style={{ imageRendering: 'pixelated' }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0E] via-[#0B0B0E]/75 to-[#0B0B0E]/35" />

          <div className="relative z-10 max-w-3xl space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D4A853]">
              Пиксельная фэнтези Idle RPG · Первый вход
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE] leading-tight">
              Добро пожаловать в Хроники Элдории
            </h1>
            <p className="text-sm sm:text-base text-[#D6D1C7] leading-relaxed">
              За воротами цитадели Дубовый Щит раскинулись Шепчущая Роща, Забытые Руины, Болота
              Ведьм и Пепельная Крепость. Создайте своего героя, чтобы начать поход — даже когда вы
              заняты делами, персонаж продолжит сражаться, копить золото и добывать трофеи.
            </p>
          </div>
        </div>

        {/* 3 Core Game Pillars */}
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.08] bg-[#121319] border-t border-white/[0.08]">
          <div className="p-4 sm:px-6 flex items-start gap-3">
            <Swords className="w-4 h-4 text-[#D4A853] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h2 className="text-xs sm:text-sm font-semibold text-[#F5F3EE]">
                Класс определяется снаряжением
              </h2>
              <p className="text-xs text-[#9A968E] leading-relaxed">
                Стартовый класс задаст первую экипировку, но в походе вы сможете свободно стать
                Паладином, Некромантом или любым из 8 классов.
              </p>
            </div>
          </div>

          <div className="p-4 sm:px-6 flex items-start gap-3">
            <Compass className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h2 className="text-xs sm:text-sm font-semibold text-[#F5F3EE]">
                Карта мира и автопрогресс
              </h2>
              <p className="text-xs text-[#9A968E] leading-relaxed">
                Путешествуйте между мирными городами, дикими землями и подземельями. Прогресс и
                добыча начисляются автоматически и офлайн.
              </p>
            </div>
          </div>

          <div className="p-4 sm:px-6 flex items-start gap-3">
            <ScrollText className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h2 className="text-xs sm:text-sm font-semibold text-[#F5F3EE]">
                Квесты и награды для сайта
              </h2>
              <p className="text-xs text-[#9A968E] leading-relaxed">
                Делайте выборы в заданиях NPC, проходите проверки характеристик d20 и получайте
                е-баллы и уникальные реликвии в инвентарь сайта.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Character Builder Form */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): Name, Gender, Class & Backstory Selection */}
        <div className="lg:col-span-7 space-y-6">
          {/* Step 1: Name & Gender */}
          <section className="rounded-2xl border border-white/[0.09] bg-[#14141A] p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-white/[0.07] pb-3">
              <UserRound className="w-4 h-4 text-[#D4A853]" />
              <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                1. Имя и пол персонажа
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              {/* Name Input */}
              <div className="sm:col-span-7 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="rpg-hero-name" className="font-medium text-[#C7C2B8]">
                    Имя героя
                  </label>
                  <span className="font-mono tabular-nums text-[#8E8A82]">
                    {trimmedName.length}/24
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="rpg-hero-name"
                    type="text"
                    value={characterName}
                    maxLength={24}
                    autoComplete="off"
                    onChange={(e) => setCharacterName(e.target.value)}
                    onBlur={() => setTouchedName(true)}
                    placeholder="Например: Алдрик или Селена"
                    className="w-full rounded-lg border border-white/15 bg-[#0B0B0E] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#66635C] focus:border-[#D4A853] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRandomName(gender)}
                    title="Сгенерировать случайное имя"
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-[#E5BC6B] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Dices className="w-4 h-4" />
                    <span className="hidden sm:inline">Случайное</span>
                  </button>
                </div>
                {touchedName && nameValidationError && (
                  <p className="text-xs text-[#FCA5A5]">{nameValidationError}</p>
                )}
              </div>

              {/* Gender Toggle */}
              <div className="sm:col-span-5 space-y-1.5">
                <span className="block text-xs font-medium text-[#C7C2B8]">Пол</span>
                <div
                  role="radiogroup"
                  aria-label="Пол персонажа"
                  className="grid grid-cols-2 gap-1.5 p-1 rounded-lg border border-white/12 bg-[#0B0B0E]"
                >
                  {(['male', 'female'] as const).map((g) => {
                    const active = gender === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handleGenderChange(g)}
                        className={`py-2 px-3 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                            : 'text-[#B5B0A6] hover:text-[#F5F3EE] hover:bg-white/[0.05]'
                        }`}
                      >
                        {RPG_GENDER_LABELS[g]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Step 2: Starting Class */}
          <section className="rounded-2xl border border-white/[0.09] bg-[#14141A] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#D4A853]" />
                <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                  2. Стартовый класс
                </h2>
              </div>
              <span className="text-xs text-[#9A968E]">Определяет начальное снаряжение</span>
            </div>

            <div
              role="radiogroup"
              aria-label="Выбор стартового класса"
              className="grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              {RPG_STARTER_CLASS_LIST.map((preset) => {
                const cls = RPG_CLASS_REGISTRY[preset.classId];
                const active = startingClass === preset.classId;
                return (
                  <button
                    key={preset.classId}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleClassChange(preset.classId)}
                    className={`group text-left rounded-2xl border overflow-hidden transition-all cursor-pointer flex flex-col ${
                      active
                        ? 'border-[#D4A853] bg-[#1C1A16] shadow-[0_0_0_1px_rgba(212,168,83,0.45),0_14px_30px_rgba(0,0,0,0.5)]'
                        : 'border-white/[0.09] bg-[#0F1016] hover:border-white/25 hover:bg-[#14161F]'
                    }`}
                  >
                    {/* Large Portrait Showcase Stage */}
                    <div className="relative h-44 sm:h-48 w-full bg-gradient-to-b from-[#171925] via-[#11131B] to-[#0B0C10] flex items-end justify-center pt-3 pb-2 overflow-hidden border-b border-white/[0.07]">
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none transition-opacity duration-200"
                        style={{
                          opacity: active ? 0.28 : 0.1,
                          background: `radial-gradient(circle at 50% 62%, ${cls.accentHex}, transparent 68%)`,
                        }}
                      />
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute top-3 right-3 w-6 h-6 rounded-full bg-[#D4A853] text-[#0B0B0E] flex items-center justify-center shadow"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                        </span>
                      )}
                      <PixelHeroSprite
                        classId={preset.classId}
                        gender={gender}
                        className="relative z-10 w-36 h-36 sm:w-40 sm:h-40 drop-shadow-[0_12px_20px_rgba(0,0,0,0.92)] transition-transform duration-200 group-hover:scale-105"
                      />
                    </div>

                    {/* Class Details */}
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="font-display text-lg font-semibold"
                            style={{ color: cls.accentHex }}
                          >
                            {cls.name}
                          </span>
                          <span className="text-[11px] text-[#8E8A82]">{cls.title}</span>
                        </div>
                        <p className="text-xs sm:text-[13px] text-[#C7C2B8] leading-relaxed">
                          {preset.pitch}
                        </p>
                      </div>
                      <p className="text-[11px] font-medium text-[#9A968E] pt-2 border-t border-white/[0.06]">
                        {cls.bonusSummary}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-[#8E8A82]">
              Совет: в рюкзаке сразу будут запасные виды оружия. В дальнейшем вы сможете открыть все
              8 классов — включая Паладина и Некроманта — просто надевая новое снаряжение.
            </p>
          </section>

          {/* Step 3: Class-Unique Backstories */}
          <section className="rounded-2xl border border-white/[0.09] bg-[#14141A] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#D4A853]" />
                <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                  3. Предыстория класса «
                  <span style={{ color: selectedClassDef.accentHex }}>{selectedClassDef.name}</span>
                  »
                </h2>
              </div>
              <span className="text-xs text-[#9A968E]">
                Характер и постоянный бонус персонажа
              </span>
            </div>

            <div role="radiogroup" aria-label="Выбор предыстории" className="space-y-2.5">
              {classBackstories.map((story) => {
                const active = backstoryId === story.id;
                return (
                  <button
                    key={story.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setBackstoryId(story.id)}
                    className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer space-y-1.5 ${
                      active
                        ? 'border-[#D4A853] bg-[#1C1A16]'
                        : 'border-white/[0.08] bg-[#0F1016] hover:border-white/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-sm sm:text-base text-[#F5F3EE]">
                          {story.name}
                        </span>
                        <span className="text-xs text-[#8E8A82]">· {story.tagline}</span>
                      </div>
                      <span className="font-mono text-xs font-semibold text-[#E5BC6B]">
                        {story.bonusSummary}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#B8B4AA] leading-relaxed">
                      {story.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT STICKY COLUMN (5 cols): Live Hero Preview, Stats, Starting Kit & Enter CTA */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="rounded-2xl border border-[#D4A853]/30 bg-[#14141A] overflow-hidden">
            {/* Live Pixel Stage Card */}
            <div className="relative h-64 bg-[#0B0B0E] flex flex-col items-center justify-end pb-4 overflow-hidden">
              <img
                src={CITADEL_BACKDROP_URL}
                alt="Предпросмотр героя в Дубовом Щите"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-bottom opacity-60"
                style={{ imageRendering: 'pixelated' }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#14141A] via-black/30 to-black/45" />

              <div className="relative z-10 flex flex-col items-center">
                <PixelHeroSprite
                  classId={startingClass}
                  gender={gender}
                  className="w-36 h-36 sm:w-40 sm:h-40 drop-shadow-[0_12px_20px_rgba(0,0,0,0.9)] animate-bounce [animation-duration:2.5s]"
                />
                <div className="mt-1 text-center">
                  <div className="font-display text-2xl font-semibold text-[#F5F3EE]">
                    {trimmedName || 'Безымянный герой'}
                  </div>
                  <div className="text-xs text-[#C7C2B8] mt-0.5 flex flex-wrap items-center justify-center gap-x-2">
                    <span className="font-semibold" style={{ color: selectedClassDef.accentHex }}>
                      {selectedClassDef.name}
                    </span>
                    <span className="text-white/25">·</span>
                    <span>{RPG_GENDER_LABELS[gender]}</span>
                    <span className="text-white/25">·</span>
                    <span className="text-[#E5BC6B]">{selectedBackstory.name}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-5 space-y-4">
              {/* Starting Attributes Preview */}
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-[#C7C2B8]">Стартовые характеристики (Ур. 1)</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[#FBBF24]">
                    <Coins className="w-3.5 h-3.5" />
                    {startingGold} золота
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      ['damage', previewStats.damage, 'text-[#FB923C]'],
                      ['defense', previewStats.defense, 'text-[#60A5FA]'],
                      ['critChance', `${previewStats.critChance}%`, 'text-[#FBBF24]'],
                      ['maxHp', previewStats.maxHp, 'text-[#F87171]'],
                      ['strength', previewStats.strength, 'text-[#F5F3EE]'],
                      ['agility', previewStats.agility, 'text-[#4ADE80]'],
                      ['intellect', previewStats.intellect, 'text-[#C084FC]'],
                      ['charisma', previewStats.charisma, 'text-[#E5BC6B]'],
                    ] as const
                  ).map(([key, val, colorCls]) => (
                    <div
                      key={key}
                      className="rounded-lg border border-white/[0.07] bg-[#0F1016] px-2.5 py-2"
                    >
                      <div className="text-[10px] text-[#8E8A82] truncate">
                        {RPG_STAT_LABELS[key]}
                      </div>
                      <div className={`font-mono text-sm font-semibold tabular-nums mt-0.5 ${colorCls}`}>
                        {val}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Starting Equipped Kit */}
              <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                <h3 className="text-xs font-semibold text-[#C7C2B8]">Стартовая экипировка</h3>
                <div className="space-y-1.5">
                  {equippedItems.map((item) => {
                    const rarity = RPG_RARITY_META[item.rarity];
                    return (
                      <div
                        key={item.id}
                        className="flex items-center gap-2.5 rounded-lg border border-white/[0.07] bg-[#0F1016] px-2.5 py-1.5"
                      >
                        <div className="w-7 h-7 rounded bg-[#0B0B0E] border border-white/10 flex items-center justify-center shrink-0">
                          <PixelEquipIcon iconKey={item.iconKey} className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className={`text-xs font-semibold truncate ${rarity.textClass}`}>
                            {item.name}
                          </div>
                          <div className="text-[11px] text-[#8E8A82]">
                            {EQUIPMENT_SLOT_LABELS[item.slot]}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {bagItems.length > 0 && (
                  <div className="flex items-start gap-2 pt-1 text-xs text-[#9A968E]">
                    <Backpack className="w-3.5 h-3.5 text-[#D4A853] shrink-0 mt-0.5" />
                    <span>
                      В рюкзаке для смены класса:{' '}
                      <span className="text-[#C7C2B8]">
                        {bagItems.map((i) => i.name).join(', ')}
                      </span>
                    </span>
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <div className="pt-2 space-y-2">
                <button
                  type="submit"
                  disabled={isSubmitting || Boolean(nameValidationError)}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isSubmitting ? 'Создаём героя...' : 'Создать героя и войти в Элдорию'}
                  </span>
                </button>
                <p className="text-[11px] text-center text-[#8E8A82]">
                  Стартовая точка: мирная цитадель «Дубовый Щит»
                </p>
              </div>
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
