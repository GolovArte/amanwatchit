import React, { useEffect } from 'react';
import {
  Backpack,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Dice5,
  Flame,
  Keyboard,
  Shield,
  Swords,
  X,
} from 'lucide-react';
import type { SkirmishWaveConfig } from '../../idleRpg/skirmishEngine';

interface SkirmishTutorialModalProps {
  stepIndex: number;
  waves: readonly SkirmishWaveConfig[];
  onStepChange: (nextIdx: number) => void;
  onStartBattle: () => void;
}

interface TutorialStepSpec {
  id: string;
  badge: string;
  title: string;
  lead: string;
  icon: React.ReactNode;
  accentBorder: string;
  accentBg: string;
  bullets: readonly { label: string; text: string }[];
  tip: string;
}

const TUTORIAL_STEPS: readonly TutorialStepSpec[] = [
  {
    id: 'overview_initiative',
    badge: 'Основы стычки',
    title: 'Пошаговый бой и бросок инициативы',
    lead: 'В отличие от автобоя в рейдах, стычка — это тактическое сражение из нескольких раундов, где каждое действие зависит от вас.',
    icon: <Dice5 className="w-5 h-5 text-amber-300" />,
    accentBorder: 'border-amber-400/40',
    accentBg: 'bg-amber-500/15',
    bullets: [
      {
        label: '3 раунда подряд',
        text: 'Одолейте всех врагов текущего раунда, чтобы на арену вышла следующая волна. Между раундами здоровье всех бойцов (включая павших) восстанавливается на 50%, усталость снижается на 50%, а перезарядка всех навыков обнуляется.',
      },
      {
        label: 'Кубик инициативы (d20)',
        text: 'В начале каждого раунда герои, спутники и враги бросают d20 + бонус ловкости. Верхняя лента показывает точный порядок ходов.',
      },
    ],
    tip: 'Смотрите на шкалу инициативы сверху — вы всегда заранее видите, кто из врагов походит следующим.',
  },
  {
    id: 'attack_typing',
    badge: 'Атака и ввод слов',
    title: 'Выбор цели, умений и испытание печати',
    lead: 'В свой ход выберите цель (мышкой или клавишами ← →) и боевое умение, затем точно введите показанное слово или фразу.',
    icon: <Keyboard className="w-5 h-5 text-sky-300" />,
    accentBorder: 'border-sky-400/40',
    accentBg: 'bg-sky-500/15',
    bullets: [
      {
        label: 'Точность решает силу удара',
        text: 'Безошибочный ввод в срок даёт 100% мощности приёма. Опечатка или истёкший таймер снижают эффективность до 30%.',
      },
      {
        label: 'Любая раскладка клавиатуры',
        text: 'Ввод работает на русской и английской раскладке автоматически — переключать язык не нужно. Чем мощнее приём, тем длиннее слово и выше перезарядка (КД).',
      },
    ],
    tip: 'Для добивания ослабленного врага часто выгоднее «Быстрый выпад» с коротким словом и без перезарядки.',
  },
  {
    id: 'active_defense',
    badge: 'Активная защита',
    title: 'Защищайтесь прямо в ход врага',
    lead: 'Когда противник замахивается на вашего героя или спутника, бой ставится на паузу — вы сами выбираете, как отразить удар.',
    icon: <Shield className="w-5 h-5 text-emerald-300" />,
    accentBorder: 'border-emerald-400/40',
    accentBg: 'bg-emerald-500/15',
    bullets: [
      {
        label: 'Четыре стиля защиты',
        text: '«Глухой блок» надёжно гасит 65% урона, «Уклонение» даёт шанс полностью избежать удара, «Контратака» бьёт в ответ, а «Стойка передышки» подлечивает.',
      },
      {
        label: 'Ввод в защите',
        text: 'Как и в атаке, защитный приём закрепляется вводом слова. Точный ввод активирует защиту на полную силу!',
      },
    ],
    tip: 'Против тяжёлых врагов вроде Энта и Рыцаря Пепла надёжный блок или уклонение спасут десятки очков здоровья.',
  },
  {
    id: 'fatigue_statuses',
    badge: 'Выносливость и статусы',
    title: 'Усталость, передышка и ослабления',
    lead: 'Сильная шкала под здоровьем — это усталость. Следите и за своей выносливостью, и за усталостью врагов!',
    icon: <Flame className="w-5 h-5 text-orange-300" />,
    accentBorder: 'border-orange-400/40',
    accentBg: 'bg-orange-500/15',
    bullets: [
      {
        label: 'Передышка («Пропустить ход»)',
        text: 'При усталости от 70% (или когда не хватает сил на умения) появляется кнопка «Пропустить ход» — она сбрасывает 30% усталости и ускоряет КД.',
      },
      {
        label: 'Измотанные бойцы уязвимы',
        text: 'Если боец полностью выдохся, он получает +35% урона и чаще ловит дебаффы: Ослабление (-25% силы), Дезориентацию (сложнее ввод) и Изнурение (+40% расхода сил).',
      },
    ],
    tip: 'Ваши атаки тоже утомляют врагов — вы можете измотать сильного противника и лишить его опасных ударов.',
  },
  {
    id: 'consumables_waves',
    badge: 'Припасы и враги двора',
    title: 'Припасы без потери хода и состав испытания',
    lead: 'Во вкладке «Припасы» доступны зелья лечения, снятия усталости, очищения дебаффов и баффы. Применение припаса НЕ тратит ваш ход!',
    icon: <Backpack className="w-5 h-5 text-violet-300" />,
    accentBorder: 'border-violet-400/40',
    accentBg: 'bg-violet-500/15',
    bullets: [
      {
        label: 'Лимит припасов',
        text: 'Можно выпить 1 припас за ход (и до 2 за раунд), после чего сразу же выполнить атаку. В этой тестовой стычке Aman выдал учебный набор, а ваши реальные вещи и HP в Элдории в безопасности.',
      },
    ],
    tip: 'Победите все 3 подготовленные Aman волны, чтобы завершить испытание на заднем дворе!',
  },
];

export const SKIRMISH_TUTORIAL_STEP_COUNT = TUTORIAL_STEPS.length;

export const SkirmishTutorialModal: React.FC<SkirmishTutorialModalProps> = ({
  stepIndex,
  waves,
  onStepChange,
  onStartBattle,
}) => {
  const safeIdx = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, stepIndex));
  const step = TUTORIAL_STEPS[safeIdx];
  const isFirst = safeIdx === 0;
  const isLast = safeIdx === TUTORIAL_STEPS.length - 1;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (isLast) {
          onStartBattle();
        } else {
          onStepChange(safeIdx + 1);
        }
      } else if (e.key === 'ArrowLeft' && !isFirst) {
        e.preventDefault();
        e.stopPropagation();
        onStepChange(safeIdx - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isFirst, isLast, onStartBattle, onStepChange, safeIdx]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Инструктаж стычки: ${step.title}`}
      className="absolute inset-0 z-50 flex items-center justify-center bg-[#090B12]/78 backdrop-blur-[3px] p-3 sm:p-5"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#D4A853]/45 bg-[#12141E] text-[#F5F3EE] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden flex flex-col max-h-full">
        {/* Top Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-white/[0.08] bg-[#0C0E16]">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#E5BC6B] truncate">
              Инструктаж Aman · Шаг {safeIdx + 1} из {TUTORIAL_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onStartBattle}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[#ABA69C] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <span>Пропустить</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Step Progress Strip */}
        <div className="grid grid-cols-5 gap-1 px-4 sm:px-5 pt-3">
          {TUTORIAL_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onStepChange(idx)}
              aria-label={`Шаг ${idx + 1}: ${s.title}`}
              className={`h-1.5 rounded-full transition-colors cursor-pointer ${
                idx <= safeIdx ? 'bg-[#D4A853]' : 'bg-white/12 hover:bg-white/25'
              }`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="px-4 sm:px-5 py-4 space-y-3.5 overflow-y-auto">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl border ${step.accentBorder} ${step.accentBg} flex items-center justify-center shrink-0 mt-0.5`}
            >
              {step.icon}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#C7B69B]">
                {step.badge}
              </div>
              <h3 className="mt-0.5 font-display text-lg sm:text-xl font-bold text-[#FFFDF7] leading-snug">
                {step.title}
              </h3>
            </div>
          </div>

          <p className="text-xs sm:text-[13px] text-[#E3DCCD] leading-relaxed">{step.lead}</p>

          <div className="space-y-2">
            {step.bullets.map((b) => (
              <div
                key={b.label}
                className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5"
              >
                <div className="text-xs font-bold text-[#FDE68A]">{b.label}</div>
                <p className="mt-0.5 text-xs text-[#CFCAC0] leading-relaxed">{b.text}</p>
              </div>
            ))}
          </div>

          {/* Fixed 3-Wave Preview on the Final Tutorial Step */}
          {isLast && waves.length > 0 && (
            <div className="rounded-xl border border-[#D4A853]/35 bg-[#1B1610] p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FDE68A]">
                <Swords className="w-3.5 h-3.5 text-[#D4A853]" />
                <span>Подготовленные раунды на заднем дворе</span>
              </div>
              <div className="space-y-1.5">
                {waves.map((w) => {
                  const counts = new Map<string, number>();
                  for (const enemy of w.enemies) {
                    counts.set(enemy.name, (counts.get(enemy.name) ?? 0) + 1);
                  }
                  const summary = Array.from(counts.entries())
                    .map(([name, qty]) => (qty > 1 ? `${name} ×${qty}` : name))
                    .join(' · ');
                  return (
                    <div
                      key={w.roundNumber}
                      className="flex items-baseline justify-between gap-2 text-xs rounded-lg bg-black/30 px-2.5 py-1.5 border border-white/[0.05]"
                    >
                      <span className="font-mono text-[11px] font-bold text-[#E5BC6B] shrink-0">
                        Раунд {w.roundNumber}
                      </span>
                      <span className="text-[#F5F2EA] text-right">{summary}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tip Banner */}
          <div className="rounded-lg border border-[#D4A853]/25 bg-[#D4A853]/[0.08] px-3 py-2 text-[11px] text-[#F5E0A8] leading-snug">
            <strong className="text-[#FDE68A]">Совет Aman:</strong> {step.tip}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2.5 px-4 sm:px-5 py-3 border-t border-white/[0.08] bg-[#0C0E16]">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => onStepChange(Math.max(0, safeIdx - 1))}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] disabled:opacity-35 text-xs font-semibold text-[#F5F3EE] transition-colors cursor-pointer disabled:cursor-default"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Назад</span>
          </button>

          <span className="hidden sm:inline text-[11px] text-[#8E8980]">
            Enter / ← → для навигации
          </span>

          {isLast ? (
            <button
              type="button"
              onClick={onStartBattle}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs sm:text-sm font-bold transition-colors shadow-[0_6px_20px_rgba(212,168,83,0.35)] cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              <span>Начать стычку!</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onStepChange(Math.min(TUTORIAL_STEPS.length - 1, safeIdx + 1))}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              <span>Далее</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
