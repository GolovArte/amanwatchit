import React, { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Coins,
  Compass,
  HelpCircle,
  Lock,
  Search,
  Snowflake,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import {
  MASCOT_PRESETS,
  NY_QUEST_BADGE_META,
  NY_QUEST_CORRECT_HYPOTHESIS_ID,
  NY_QUEST_HYPOTHESES,
  type NyQuestClueDTO,
} from '../../types';
import { MimicChestRescueStage } from './MimicChestRescueStage';
import { renderQuestClueIcon } from './NyQuestClueOverlay';
import { useNyQuest } from './NyQuestProvider';

const REUNION_BACKDROP_URL =
  '/src/assets/images/ny_quest_reunion_backdrop_1798525842833.jpg';

const SOURCE_TYPE_LABELS: Record<NyQuestClueDTO['source_type'], string> = {
  page: 'На странице сайта',
  modal: 'Внутри открытого окна',
  eldoria: 'Крупный выигрыш в Элдории',
};

export function SnezhokRescuePage() {
  const { updateBalanceLocal, refreshUser } = useAuth();
  const { notify } = useToast();
  const {
    questState,
    isLoading,
    collectedCount,
    requiredClues,
    foundTodayCount,
    dailyClueLimit,
    dailyLimitReached,
    completed,
    applyQuestState,
  } = useNyQuest();

  const [selectedHypothesisId, setSelectedHypothesisId] = useState<string | null>(null);
  const [wrongHint, setWrongHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [mimicDiscovered, setMimicDiscovered] = useState(false);
  const [backdropError, setBackdropError] = useState(false);
  const [badgeError, setBadgeError] = useState(false);
  const mimicSectionRef = useRef<HTMLDivElement | null>(null);

  const clues = questState?.clues ?? [];
  const canSolve = collectedCount >= requiredClues && !completed;
  const showMimicChestStage = completed || (canSolve && mimicDiscovered);
  const progressPct = Math.min(
    100,
    Math.round((collectedCount / Math.max(1, requiredClues)) * 100)
  );
  const homePreset =
    MASCOT_PRESETS[questState?.config.home_preset ?? 'classic_duo_v1'] ??
    MASCOT_PRESETS.classic_duo_v1;

  const handleConfirmHypothesis = async () => {
    if (!selectedHypothesisId || submitting) return;
    setWrongHint(null);

    // If user chose the correct hypothesis, reveal the Eldoria Mimic Chest on this page!
    // Actual quest completion & coin/badge reward trigger when they pry the chest open and free Snezhok.
    if (selectedHypothesisId === NY_QUEST_CORRECT_HYPOTHESIS_ID) {
      setMimicDiscovered(true);
      notify(
        'Версия верна! Снежок внутри сундука-мимика из Элдории — возьми монтировку и освободи её!',
        'success'
      );
      window.setTimeout(() => {
        mimicSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      return;
    }

    // Wrong hypothesis -> ask server for clue-based hint
    setSubmitting(true);
    try {
      const res = await api.solveNyQuest(selectedHypothesisId);
      if (!res.solved) {
        setWrongHint(
          res.hint ||
            'Эта версия не сходится со всеми уликами. Перечитай заметки и попробуй ещё раз.'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Не удалось проверить версию', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinalizeRescue = useCallback(async () => {
    if (completed) return;
    try {
      const res = await api.solveNyQuest(NY_QUEST_CORRECT_HYPOTHESIS_ID);
      if (!res.solved) return;
      applyQuestState(res.state);
      if (typeof res.coins_balance === 'number') {
        updateBalanceLocal(res.coins_balance);
      } else {
        void refreshUser();
      }
      if (!res.already_completed) {
        notify(
          res.coins_awarded > 0
            ? `Снежок возвращена! Награда: +${res.coins_awarded} е-баллов и значок «${NY_QUEST_BADGE_META.title}»!`
            : `Снежок возвращена! Получен значок «${NY_QUEST_BADGE_META.title}»!`,
          'success'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Не удалось завершить спасение Снежка', 'error');
    }
  }, [applyQuestState, completed, notify, refreshUser, updateBalanceLocal]);

  if (isLoading && !questState) {
    return (
      <div className="max-w-5xl mx-auto py-20 text-center text-sm text-[#9A968E]">
        Загружаем материалы новогоднего расследования...
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto pb-16 space-y-8">
      {/* Top atmospheric hero header */}
      <section className="relative rounded-2xl border border-white/12 bg-[#12141E] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.55)]">
        {!backdropError && (
          <img
            src={REUNION_BACKDROP_URL}
            alt=""
            aria-hidden="true"
            onError={() => setBackdropError(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-40"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0B0B0E] via-[#0B0D14]/78 to-[#0B0D14]/45"
        />

        <div className="relative z-10 p-6 sm:p-8 lg:p-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/catalog"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A8A49C] hover:text-[#F5F3EE] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>На главную</span>
            </Link>

            <div className="text-xs font-medium text-[#7DD3FC] tabular-nums">
              {completed
                ? 'Дело раскрыто · Снежок дома'
                : `Улики: ${collectedCount} из ${requiredClues} · Награда: ${questState?.config.reward_coins ?? 50} Е + значок`}
            </div>
          </div>

          <div className="max-w-2xl space-y-2.5">
            <h1
              className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-[#F5F3EE]"
              style={{ textWrap: 'balance' }}
            >
              {completed
                ? 'Снежок вернулась на сайт!'
                : showMimicChestStage
                  ? 'Сундук-мимик из Элдории найден!'
                  : canSolve
                    ? 'Новогоднее дело: Верни Снежка'
                    : 'Расследование пропажи Снежка'}
            </h1>
            <p className="text-sm sm:text-base text-[#C6C2BA] leading-relaxed">
              {completed
                ? `Сундук-мимик взломан, а Снежок снова в строю! Для тебя восстановлена расстановка «${homePreset.name}», но ты можешь в любой момент повторить сцену с сундуком ниже.`
                : showMimicChestStage
                  ? 'Ты раскрыл тайну: Снежок проглотил сундук-мимик из Элдории! Возьми монтировку и взломай замок, чтобы выпустить её.'
                  : canSolve
                    ? 'Все улики собраны в одном досье. Изучи зацепки, выбери верную версию событий и найди, куда пропала Снежок.'
                    : 'Снежок пропала со всех страниц клуба и из комнат Элдории — её силуэт виден только на «Итогах года». Собери достаточно улик, чтобы открыть развязку.'}
            </p>
          </div>

          {/* Progress track */}
          <div className="max-w-xl space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#A8A49C]">
              <span>Прогресс расследования</span>
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {Math.min(collectedCount, requiredClues)} / {requiredClues}
                {dailyClueLimit > 0 && !completed && (
                  <span className="text-[#848078] ml-2">
                    (сегодня: {foundTodayCount}/{dailyClueLimit})
                  </span>
                )}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  completed
                    ? 'bg-gradient-to-r from-[#34D399] to-[#D4A853]'
                    : 'bg-gradient-to-r from-[#7DD3FC] to-[#D4A853]'
                }`}
                style={{ width: `${completed ? 100 : progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Eldoria Mimic Chest Interactive Finale (shown after player solves where Snezhok disappeared, or anytime after completion) */}
      {showMimicChestStage && (
        <div ref={mimicSectionRef}>
          <MimicChestRescueStage
            completed={completed}
            rewardCoins={completed ? (questState?.coins_awarded ?? 50) : (questState?.config.reward_coins ?? 50)}
            homePreset={homePreset}
            onUnlockComplete={handleFinalizeRescue}
          />
        </div>
      )}

      {/* Locked State when not enough clues */}
      {!completed && !canSolve && (
        <section className="rounded-2xl border border-white/10 bg-[#141419] p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-[#7DD3FC]/12 border border-[#7DD3FC]/30 flex items-center justify-center text-[#7DD3FC] shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                Нужно ещё {Math.max(0, requiredClues - collectedCount)} улик
              </h2>
              <p className="text-sm text-[#9A968E] leading-relaxed">
                Как только соберёшь {requiredClues} улик, здесь откроется финальный выбор версии и
                сундук с возвращением Снежка.
                {dailyLimitReached && dailyClueLimit > 0 && (
                  <span className="block mt-1 text-[#FDE68A]">
                    Дневной лимит улик ({dailyClueLimit} в день) на сегодня достигнут — новые улики
                    появятся завтра!
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="rounded-xl border border-white/[0.08] bg-[#0F1016] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F5F3EE]">
                <Compass className="w-4 h-4 text-[#7DD3FC]" />
                <span>Страницы клуба</span>
              </div>
              <p className="text-xs text-[#9A968E] leading-relaxed">
                Переходи по разделам: Главная, Новости, Просмотр, Календарь, Магазин, Берлога.
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0F1016] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F5F3EE]">
                <Search className="w-4 h-4 text-[#D4A853]" />
                <span>Открытые окна</span>
              </div>
              <p className="text-xs text-[#9A968E] leading-relaxed">
                Открывай карточки тайтлов на весь экран, окно инвестирования и форму добавления в
                «Просмотрено».
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0F1016] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F5F3EE]">
                <Sparkles className="w-4 h-4 text-[#FDA4AF]" />
                <span>Игры Уголька в Элдории</span>
              </div>
              <p className="text-xs text-[#9A968E] leading-relaxed">
                Крупные выигрыши в Блэкджеке, Руническом автомате и Покере на костях в замке сразу
                дают улику!
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Completed Reward & Badge Showcase */}
      {completed && (
        <section className="rounded-2xl border border-[#D4A853]/35 bg-[#141419] p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6">
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl border border-[#D4A853]/50 bg-[#0B0D14] overflow-hidden shrink-0 shadow-[0_12px_32px_rgba(212,168,83,0.22)] flex items-center justify-center">
            {!badgeError ? (
              <img
                src={NY_QUEST_BADGE_META.imageUrl}
                alt={NY_QUEST_BADGE_META.title}
                onError={() => setBadgeError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Award className="w-12 h-12 text-[#D4A853]" />
            )}
          </div>

          <div className="flex-1 text-center sm:text-left space-y-2">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-medium text-[#34D399]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Новогодний значок получен и отображается в профиле</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
              {NY_QUEST_BADGE_META.title}
            </h2>
            <p className="text-sm text-[#A8A49C] leading-relaxed">
              {NY_QUEST_BADGE_META.description}
            </p>
            <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-2 text-xs text-[#C6C2BA]">
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#D4A853]">
                <Coins className="w-3.5 h-3.5" />
                +{questState?.coins_awarded ?? 0} е-баллов
              </span>
              <span className="text-white/25">·</span>
              <span>Восстановлен пресет: {homePreset.name}</span>
            </div>
          </div>

          <div className="flex flex-col gap-2 shrink-0">
            <Link
              to="/den#profile"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853]/15 hover:bg-[#D4A853]/25 border border-[#D4A853]/40 text-xs font-medium text-[#FDE68A] transition-colors whitespace-nowrap"
            >
              <Award className="w-3.5 h-3.5" />
              <span>Открыть профиль</span>
            </Link>
          </div>
        </section>
      )}

      {/* Deduction Puzzle (shown once all clues are collected and before mimic is discovered) */}
      {canSolve && !mimicDiscovered && (
        <section className="rounded-2xl border border-[#D4A853]/35 bg-[#141419] p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#D4A853]">Финальный вывод</div>
            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
              Что же случилось со Снежком?
            </h2>
            <p className="text-sm text-[#9A968E]">
              Сопоставь найденные улики и выбери верную версию, чтобы найти место, где прячут
              Снежка.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            {NY_QUEST_HYPOTHESES.map((hyp, index) => {
              const isSelected = selectedHypothesisId === hyp.id;
              return (
                <button
                  key={hyp.id}
                  type="button"
                  onClick={() => {
                    setSelectedHypothesisId(hyp.id);
                    setWrongHint(null);
                  }}
                  className={`text-left rounded-xl border p-4 sm:p-5 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#D4A853] bg-[#D4A853]/10 shadow-[0_0_24px_rgba(212,168,83,0.14)]'
                      : 'border-white/10 bg-[#0F1016] hover:border-white/25 hover:bg-[#171822]'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className={`mt-0.5 w-6 h-6 rounded-full shrink-0 flex items-center justify-center font-mono text-xs font-bold border ${
                        isSelected
                          ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0B0E]'
                          : 'border-white/20 text-[#9A968E]'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <div className="space-y-1">
                      <div className="text-sm sm:text-base font-semibold text-[#F5F3EE]">
                        {hyp.title}
                      </div>
                      <p className="text-xs sm:text-sm text-[#A8A49C] leading-relaxed">
                        {hyp.summary}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {wrongHint && (
            <div className="rounded-xl border border-[#7DD3FC]/40 bg-[#0E1826] p-4 flex items-start gap-3">
              <HelpCircle className="w-5 h-5 text-[#7DD3FC] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#BAE6FD]">Подсказка по уликам</div>
                <p className="text-xs sm:text-sm text-[#D7E9F7] leading-relaxed">{wrongHint}</p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="text-xs text-[#9A968E]">
              За спасение Снежка ты получишь{' '}
              <span className="font-mono font-semibold text-[#D4A853]">
                +{questState?.config.reward_coins ?? 50} е-баллов
              </span>{' '}
              и значок «{NY_QUEST_BADGE_META.title}».
            </div>
            <button
              type="button"
              disabled={!selectedHypothesisId || submitting}
              onClick={() => void handleConfirmHypothesis()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E4BB6B] disabled:opacity-45 disabled:cursor-not-allowed text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
            >
              <Snowflake className="w-4 h-4" />
              <span>{submitting ? 'Проверяем версию...' : 'Подтвердить версию'}</span>
            </button>
          </div>
        </section>
      )}

      {/* Collected Clues Dossier */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
            Досье собранных улик
          </h2>
          <span className="text-xs font-mono tabular-nums text-[#9A968E]">
            Найдено: {clues.length}
          </span>
        </div>

        {clues.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-8 text-center text-sm text-[#9A968E]">
            В досье пока пусто — ищи сияющие зимние улики на страницах сайта, внутри открытых окон и
            в играх Уголька в Элдории.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {clues.map((clue, index) => (
              <article
                key={clue.id}
                className="rounded-xl border border-white/[0.09] bg-[#141419] p-4 sm:p-5 flex items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-lg shrink-0 bg-[#7DD3FC]/12 border border-[#7DD3FC]/30 flex items-center justify-center text-[#BAE6FD]">
                  {renderQuestClueIcon(clue.icon_key, 'w-5 h-5')}
                </div>
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#F5F3EE] leading-snug">
                      {index + 1}. {clue.title}
                    </h3>
                  </div>
                  <p className="text-xs text-[#C6C2BA] leading-relaxed">{clue.description}</p>
                  <p className="text-xs text-[#7DD3FC] leading-relaxed">
                    Вывод: {clue.hint_text}
                  </p>
                  <div className="text-[11px] text-[#7D7970] pt-0.5">
                    {SOURCE_TYPE_LABELS[clue.source_type]} · {clue.surface_label}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
