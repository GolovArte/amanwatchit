import React from 'react';
import { Gamepad2, Keyboard } from 'lucide-react';
import { PLATFORM_META_BY_NAME, type RetroPlatform } from './emulatorConfig';
import type { ConnectedGamepadInfo } from './useConnectedGamepads';

export interface RetroControlsGuideProps {
  platform?: RetroPlatform;
  gamepads: readonly ConnectedGamepadInfo[];
}

const KEYBOARD_BINDINGS: ReadonlyArray<{ action: string; keys: string }> = [
  { action: 'Крестовина / движение', keys: '↑ ↓ ← →' },
  { action: 'Кнопки действий (A / B / X / Y)', keys: 'Z · X · A · S' },
  { action: 'Шифты (L / R)', keys: 'Q · E' },
  { action: 'Start / Select', keys: 'Enter · Shift' },
  { action: 'Быстрое сохранение / загрузка', keys: 'Меню EmulatorJS (внизу экрана)' },
];

export const RetroControlsGuide: React.FC<RetroControlsGuideProps> = ({
  platform,
  gamepads,
}) => {
  const platformMeta = platform ? PLATFORM_META_BY_NAME[platform] : null;
  const hasGamepads = gamepads.length > 0;

  return (
    <section
      aria-label="Подсказка по управлению"
      className="rounded-xl border border-white/[0.08] bg-[#141419]/85 p-4 sm:p-5"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Keyboard controls */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F3EE]">
            <Keyboard className="w-4 h-4 text-[#D4A853] shrink-0" aria-hidden="true" />
            <h2>Управление с клавиатуры</h2>
            {platformMeta && (
              <span className="text-xs font-normal text-[#9A968E] truncate">
                · {platformMeta.controlsSummary}
              </span>
            )}
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
            {KEYBOARD_BINDINGS.map((item) => (
              <div
                key={item.action}
                className="flex items-baseline justify-between gap-3 py-1 border-b border-white/[0.06]"
              >
                <dt className="text-[#9A968E]">{item.action}</dt>
                <dd className="font-mono text-[#F5F3EE] whitespace-nowrap shrink-0">
                  {item.keys}
                </dd>
              </div>
            ))}
          </dl>

          <p className="text-xs text-[#9A968E] leading-relaxed">
            Кликните по экрану игры для захвата клавиш. На мобильных устройствах автоматически
            появляется сенсорный геймпад; переназначить клавиши можно в настройках панели
            EmulatorJS.
          </p>
        </div>

        {/* Gamepad API live status */}
        <div className="lg:col-span-5 lg:border-l lg:border-white/[0.08] lg:pl-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F3EE]">
              <Gamepad2 className="w-4 h-4 text-[#D4A853] shrink-0" aria-hidden="true" />
              <h2>Геймпады (Gamepad API)</h2>
            </div>
            <span
              className={`text-xs font-mono tabular-nums ${
                hasGamepads ? 'text-[#34D399]' : 'text-[#9A968E]'
              }`}
            >
              {hasGamepads ? `Подключено: ${gamepads.length}` : 'Не обнаружен'}
            </span>
          </div>

          {hasGamepads ? (
            <ul className="space-y-1.5 text-xs text-[#E8E6E0]">
              {gamepads.map((pad) => (
                <li
                  key={pad.index}
                  className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-white/[0.03] border border-[#34D399]/25"
                >
                  <span className="truncate">{pad.id}</span>
                  <span className="font-mono text-[11px] text-[#34D399] shrink-0">
                    Порт {pad.index + 1}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#9A968E] leading-relaxed">
              Подключите контроллер Xbox, DualShock/DualSense, Switch Pro или USB-геймпад и нажмите
              любую кнопку — браузер подхватит его автоматически через стандартный Gamepad API.
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
