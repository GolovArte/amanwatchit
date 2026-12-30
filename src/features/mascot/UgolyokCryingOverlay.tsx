import React, { useEffect, useMemo, useState } from 'react';

export interface UgolyokCryingOverlayProps {
  variant: 'catalog' | 'news' | 'den' | 'profile' | 'shop' | 'watched' | 'retro';
  collectedCount: number;
  requiredClues: number;
  bubbleAlign?: 'center' | 'left' | 'right';
}

export const UgolyokCryingOverlay: React.FC<UgolyokCryingOverlayProps> = ({
  variant,
  collectedCount,
  requiredClues,
  bubbleAlign = 'center',
}) => {
  const readyToRescue = collectedCount >= requiredClues;

  const lines = useMemo(() => {
    if (readyToRescue) {
      return [
        'Все улики собраны! Открой «Спасти Снежка»!',
        'Хнык… мы уже почти вернули Снежка!',
      ];
    }
    if (variant === 'news') {
      return [
        `Снежок пропала… хнык… (${collectedCount}/${requiredClues})`,
        'В новостях её нет… где же она?',
        'Говорят, её видели только на «Итогах года»…',
        'Помоги найти улики на сайте и в Элдории!',
      ];
    }
    if (variant === 'den') {
      return [
        `В Берлоге так тихо без Снежка… хнык… (${collectedCount}/${requiredClues})`,
        'Даже у камина холодно, пока она не нашлась…',
        'Поищи улики на сайте и в моих играх в Элдории!',
        'Говорят, её видели только на «Итогах года»…',
      ];
    }
    if (variant === 'profile') {
      return [
        `Снежок пропала… (${collectedCount}/${requiredClues})`,
        'Открой квест выше — давай найдём её скорее!',
        'Даже в профиле без неё пусто… хнык…',
      ];
    }
    if (variant === 'shop') {
      return [
        `Без Снежка на витрине совсем грустно… хнык… (${collectedCount}/${requiredClues})`,
        'Не до торговли, пока она не нашлась…',
        'Ищи улики на сайте и заходи в Элдорию!',
      ];
    }
    if (variant === 'watched') {
      return [
        `В списке просмотров без Снежка пусто… хнык… (${collectedCount}/${requiredClues})`,
        'Никакого кино и игр, пока мы не найдём её…',
        'Даже оценки ставить грустно без неё… ищи улики!',
      ];
    }
    if (variant === 'retro') {
      return [
        `Второй геймпад лежит без дела… Снежок пропала… хнык… (${collectedCount}/${requiredClues})`,
        'Не с кем пройти кооп на приставке, пока мы её не найдём…',
        'Помоги собрать улики на сайте и в Элдории!',
      ];
    }
    return [
      `Снежок исчезла… хнык… (${collectedCount}/${requiredClues})`,
      'Ищи улики на страницах и в карточках тайтлов!',
      'Выиграй крупно у меня в Элдории — там тоже есть зацепки…',
      'Она осталась видна только на «Итогах года»…',
    ];
  }, [collectedCount, readyToRescue, requiredClues, variant]);

  const [lineIndex, setLineIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setLineIndex((prev) => (prev + 1) % lines.length);
    }, 6200);
    return () => window.clearInterval(timer);
  }, [lines.length]);

  const currentLine = lines[lineIndex % lines.length];

  const alignClass =
    bubbleAlign === 'left'
      ? 'left-0 translate-x-0'
      : bubbleAlign === 'right'
        ? 'right-0 translate-x-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <div className="pointer-events-none select-none" aria-hidden="true">
      {/* Expressive pixel-style crying teardrops falling from Ugolyok's eyes */}
      <div className="absolute inset-0 pointer-events-none overflow-visible">
        <span className="ny-tear-drop ny-tear-drop-l1 absolute left-[35%] top-[34%] w-[5px] h-[7px] rounded-full bg-[#7DD3FC] shadow-[0_0_6px_rgba(125,211,252,0.9)]" />
        <span className="ny-tear-drop ny-tear-drop-l2 absolute left-[33%] top-[37%] w-[4px] h-[6px] rounded-full bg-[#BAE6FD] shadow-[0_0_5px_rgba(186,230,253,0.85)]" />
        <span className="ny-tear-drop ny-tear-drop-r1 absolute right-[35%] top-[34%] w-[5px] h-[7px] rounded-full bg-[#7DD3FC] shadow-[0_0_6px_rgba(125,211,252,0.9)]" />
        <span className="ny-tear-drop ny-tear-drop-r2 absolute right-[33%] top-[37%] w-[4px] h-[6px] rounded-full bg-[#BAE6FD] shadow-[0_0_5px_rgba(186,230,253,0.85)]" />

        {/* Subtle watery puddle glint near boots */}
        <span className="absolute left-[38%] bottom-[4%] w-2.5 h-1 rounded-full bg-[#7DD3FC]/40 blur-[1px]" />
        <span className="absolute right-[38%] bottom-[4%] w-2 h-1 rounded-full bg-[#7DD3FC]/35 blur-[1px]" />
      </div>

      {/* Sad speech bubble above Ugolyok */}
      <div
        className={`absolute -top-11 ${alignClass} w-max max-w-[188px] rounded-lg border border-[#7DD3FC]/45 bg-[#0F131F]/92 px-2.5 py-1.5 text-[10px] leading-snug text-[#E0F2FE] shadow-[0_8px_22px_rgba(0,0,0,0.65)] backdrop-blur-md`}
      >
        <span className="block">{currentLine}</span>
      </div>
    </div>
  );
};
