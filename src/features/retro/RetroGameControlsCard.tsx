import React, { useEffect, useMemo, useState } from 'react';
import { Gamepad2, Keyboard, Pause, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { PLATFORM_META_BY_NAME, type RetroGameEntry } from './emulatorConfig';
import type { ConnectedGamepadInfo } from './useConnectedGamepads';
import type { GuestKeyMap } from './webrtcConfig';
import {
  L3_R3_COMBO,
  MISSING_EXTRA_BUTTON_HINT,
  buildGamepadBindingKey,
  formatGamepadComboLabel,
  resolveGamepadPauseProfile,
  type GamepadPauseBinding,
} from './gamepadPause';
import {
  resolveGameControls,
  useRetroKeybindings,
  type ControlButtonKey,
} from '../../data/gameControls';

export interface RetroGameControlsCardProps {
  game: RetroGameEntry;
  gamepads?: readonly ConnectedGamepadInfo[];
  connectedGamepadCount?: number;
  mode?: 'emulator' | 'guest';
  guestKeyMapOverride?: GuestKeyMap | null;
  liveEmulatorControls?: Partial<Record<ControlButtonKey, string>> | null;
  onOpenRemap?: () => void;
  /** Emulator-only pause controls (never active in guest mode). */
  isEmulatorPaused?: boolean;
  storedPauseBindings?: Readonly<Record<string, GamepadPauseBinding>>;
  captureTargetDeviceKey?: string | null;
  capturePreviewButtons?: readonly number[];
  onStartCapturePauseBinding?: (deviceKey: string) => void;
  onCancelCapturePauseBinding?: () => void;
  onSavePauseBinding?: (id: string, mapping: string, buttons: readonly number[]) => void;
  onClearPauseBinding?: (id: string, mapping: string) => void;
  className?: string;
}

const KeycapBadge: React.FC<{ label: string; wide?: boolean }> = ({ label, wide }) => (
  <kbd
    className={`inline-flex items-center justify-center rounded-md border border-white/15 bg-[#1B1B24] font-mono text-[11px] font-semibold leading-none text-[#F5F3EE] shadow-[0_2px_0_#07070A] select-none shrink-0 ${
      wide || label.length > 2 ? 'min-w-[40px] px-2 h-7' : 'min-w-[28px] px-1.5 h-7'
    }`}
  >
    {label}
  </kbd>
);

const ConsoleButtonTag: React.FC<{
  label: string;
  button: ControlButtonKey;
  accentHex?: string;
}> = ({ label, button, accentHex }) => {
  const isCoinOrStart = button === 'SELECT' || button === 'START';
  return (
    <span
      className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none shrink-0 ${
        isCoinOrStart
          ? 'border-[#D4A853]/35 bg-[#D4A853]/12 text-[#E9CA86]'
          : 'border-white/12 bg-white/[0.04] text-[#D4D0C8]'
      }`}
      style={
        !isCoinOrStart && accentHex
          ? {
              borderColor: `${accentHex}44`,
              color: accentHex,
              backgroundColor: `${accentHex}14`,
            }
          : undefined
      }
      title={`Кнопка консоли: ${label}`}
    >
      {label}
    </span>
  );
};

export const RetroGameControlsCard: React.FC<RetroGameControlsCardProps> = ({
  game,
  gamepads,
  connectedGamepadCount,
  mode = 'emulator',
  guestKeyMapOverride = null,
  liveEmulatorControls = null,
  onOpenRemap,
  isEmulatorPaused = false,
  storedPauseBindings,
  captureTargetDeviceKey = null,
  capturePreviewButtons = [],
  onStartCapturePauseBinding,
  onCancelCapturePauseBinding,
  onSavePauseBinding,
  onClearPauseBinding,
  className = '',
}) => {
  const platformMeta = PLATFORM_META_BY_NAME[game.platform];
  const accentHex = platformMeta?.accentHex ?? '#D4A853';

  const resolved = useMemo(() => resolveGameControls(game), [game]);

  const keyBindings = useRetroKeybindings({
    core: game.core,
    mode,
    guestKeyMapOverride,
    liveEmulatorControls,
  });

  const gamepadCount =
    typeof connectedGamepadCount === 'number'
      ? connectedGamepadCount
      : (gamepads?.length ?? 0);
  const hasGamepad = gamepadCount > 0;
  const gamepadTooltip =
    gamepads && gamepads.length > 0
      ? gamepads.map((p) => `Порт ${p.index + 1}: ${p.id}`).join(', ')
      : 'Геймпад подключён через Gamepad API';

  // Track which connected gamepad is selected for pause binding configuration
  const [selectedPadIndex, setSelectedPadIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!gamepads || gamepads.length === 0) {
      setSelectedPadIndex(null);
      return;
    }
    setSelectedPadIndex((prev) => {
      if (prev !== null && gamepads.some((pad) => pad.index === prev)) {
        return prev;
      }
      return gamepads[0].index;
    });
  }, [gamepads]);

  const activeGamepad = useMemo(() => {
    if (!gamepads || gamepads.length === 0) return null;
    if (selectedPadIndex !== null) {
      const matched = gamepads.find((pad) => pad.index === selectedPadIndex);
      if (matched) return matched;
    }
    return gamepads[0];
  }, [gamepads, selectedPadIndex]);

  const activePauseProfile = useMemo(() => {
    if (mode !== 'emulator' || !activeGamepad) return null;
    return resolveGamepadPauseProfile(
      {
        id: activeGamepad.id,
        mapping: activeGamepad.mapping,
        buttonCount: activeGamepad.buttonCount,
      },
      storedPauseBindings ?? {}
    );
  }, [mode, activeGamepad, storedPauseBindings]);

  const activeDeviceKey = activeGamepad
    ? buildGamepadBindingKey(activeGamepad.id, activeGamepad.mapping)
    : null;
  const isCapturingActivePad = Boolean(
    mode === 'emulator' &&
      captureTargetDeviceKey &&
      activeDeviceKey &&
      captureTargetDeviceKey === activeDeviceKey
  );
  const isAlreadyL3R3 = Boolean(
    activePauseProfile &&
      activePauseProfile.primaryBinding.length === 2 &&
      activePauseProfile.primaryBinding[0] === L3_R3_COMBO[0] &&
      activePauseProfile.primaryBinding[1] === L3_R3_COMBO[1]
  );

  // Determine if directions have game-specific explanations beyond generic arrows
  const genericDirectionSet = new Set(['Вверх', 'Вниз', 'Влево', 'Вправо', 'Вперёд', 'Назад']);
  const hasSpecificDpadActions = useMemo(
    () => resolved.dpad.some((entry) => !genericDirectionSet.has(entry.action)),
    [resolved.dpad]
  );

  const dpadByKey = useMemo(() => {
    const map: Partial<Record<ControlButtonKey, string>> = {};
    for (const entry of resolved.dpad) {
      map[entry.button] = entry.action;
    }
    return map;
  }, [resolved.dpad]);

  const showPauseSection = mode === 'emulator' && Boolean(onStartCapturePauseBinding);

  return (
    <section
      aria-label="Управление в игре"
      className={`rounded-xl border border-white/[0.08] bg-[#141419] px-4 py-3.5 sm:px-5 sm:py-4 ${className}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 min-w-0">
          <Keyboard className="w-4 h-4 text-[#D4A853] shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#F5F3EE] whitespace-nowrap">Управление</h2>
          <span
            className="inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide shrink-0"
            style={{
              borderColor: `${accentHex}45`,
              color: accentHex,
              backgroundColor: `${accentHex}12`,
            }}
          >
            {resolved.platformLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasGamepad && (
            <span
              title={gamepadTooltip}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-300"
            >
              <Gamepad2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Геймпад подключён{gamepadCount > 1 ? ` (${gamepadCount})` : ''}
              </span>
            </span>
          )}

          {onOpenRemap ? (
            <button
              type="button"
              onClick={onOpenRemap}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#0E0E14] px-2.5 py-1 text-[11px] font-medium text-[#D4D0C8] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Изменить клавиши</span>
            </button>
          ) : (
            <span className="text-[11px] text-[#8E8A82]">
              Переназначить клавиши можно в панели эмулятора
            </span>
          )}
        </div>
      </div>

      {/* Main Layout: Compact D-Pad cluster + 2-column Action Buttons list */}
      <div className="mt-3.5 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        {/* Directional / D-Pad Cluster */}
        <div className="md:col-span-4 lg:col-span-3 rounded-lg border border-white/[0.06] bg-[#0D0D12] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
              {resolved.dpadLabel}
            </span>
            <span className="text-[10px] font-mono text-[#68655F]">D-Pad</span>
          </div>

          {/* Visual Cross Keycap Layout */}
          <div className="flex flex-col items-center gap-1 py-1">
            <KeycapBadge label={keyBindings.UP} />
            <div className="flex items-center gap-1">
              <KeycapBadge label={keyBindings.LEFT} />
              <KeycapBadge label={keyBindings.DOWN} />
              <KeycapBadge label={keyBindings.RIGHT} />
            </div>
          </div>

          {hasSpecificDpadActions ? (
            <ul className="space-y-1 border-t border-white/[0.06] pt-2 text-[11px] leading-snug">
              {resolved.dpad.map((entry) => (
                <li key={entry.button} className="flex items-baseline gap-1.5 text-[#D4D0C8]">
                  <span className="font-mono text-[10px] text-[#D4A853] shrink-0 w-4 text-center">
                    {entry.consoleLabel}
                  </span>
                  <span className="text-[#9A968E] truncate" title={entry.action}>
                    {entry.action}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-white/[0.06] pt-2 text-center text-[11px] text-[#9A968E]">
              {dpadByKey.UP && dpadByKey.DOWN
                ? 'Перемещение и выбор в меню'
                : 'Направление движения'}
            </p>
          )}
        </div>

        {/* Action & System Buttons (2-column grid, strictly only buttons relevant to this console) */}
        <div className="md:col-span-8 lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {resolved.actions.map((entry) => {
            const keyLabel = keyBindings[entry.button];
            return (
              <div
                key={entry.button}
                className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#0D0D12] px-2.5 py-2 min-w-0"
              >
                <KeycapBadge label={keyLabel} />
                <ConsoleButtonTag
                  label={entry.consoleLabel}
                  button={entry.button}
                  accentHex={accentHex}
                />
                <span className="text-[#68655F] text-xs select-none shrink-0" aria-hidden="true">
                  —
                </span>
                <span
                  className="text-xs text-[#E8E6E0] leading-snug truncate"
                  title={entry.action}
                >
                  {entry.action}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Emulator Pause via Gamepad (Host / Local Emulator only — never rendered in guest mode) */}
      {showPauseSection && (
        <div className="mt-4 pt-3.5 border-t border-white/[0.07] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isEmulatorPaused ? (
                <Pause className="w-3.5 h-3.5 text-[#D4A853] shrink-0" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 text-[#9A968E] shrink-0" aria-hidden="true" />
              )}
              <h3 className="text-xs font-semibold text-[#F5F3EE]">Пауза эмулятора</h3>
              {isEmulatorPaused && (
                <span className="inline-flex items-center rounded border border-[#D4A853]/40 bg-[#D4A853]/12 px-1.5 py-0.5 text-[10px] font-medium text-[#E9CA86]">
                  На паузе
                </span>
              )}
            </div>

            {gamepads && gamepads.length > 1 && activeGamepad && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <label htmlFor="gamepad-pause-select" className="text-[#8E8A82]">
                  Геймпад:
                </label>
                <select
                  id="gamepad-pause-select"
                  value={activeGamepad.index}
                  onChange={(e) => {
                    onCancelCapturePauseBinding?.();
                    setSelectedPadIndex(Number(e.target.value));
                  }}
                  className="max-w-[220px] rounded-md border border-white/12 bg-[#0D0D12] px-2 py-1 text-[11px] text-[#E8E6E0] focus:border-[#D4A853]/60 focus:outline-none"
                >
                  {gamepads.map((pad) => (
                    <option key={`${pad.index}-${pad.id}`} value={pad.index}>
                      #{pad.index + 1}: {pad.id}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {!activeGamepad || !activePauseProfile ? (
            <p className="rounded-lg border border-white/[0.06] bg-[#0D0D12] px-3 py-2 text-xs text-[#9A968E] leading-relaxed">
              Подключите геймпад, чтобы ставить игру на паузу с контроллера (DualSense — тачпад,
              Xbox Series — Share при поддержке браузером, резерв —{' '}
              <span className="font-mono text-[#D4D0C8]">L3 + R3</span>).
            </p>
          ) : (
            <div className="rounded-lg border border-white/[0.06] bg-[#0D0D12] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-[#9A968E]">Текущая привязка:</span>
                    <kbd className="inline-flex items-center rounded-md border border-[#D4A853]/35 bg-[#1B1B24] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#F5F3EE]">
                      {formatGamepadComboLabel(
                        activePauseProfile.primaryBinding,
                        activePauseProfile.mapping,
                        activePauseProfile.deviceKind
                      )}
                    </kbd>
                    {!activePauseProfile.isCustomBinding &&
                      activePauseProfile.activeTriggers.length > 1 && (
                        <span className="text-[11px] text-[#9A968E]">
                          (резерв:{' '}
                          <span className="font-mono text-[#D4D0C8]">L3 + R3</span>)
                        </span>
                      )}
                    {activePauseProfile.isCustomBinding && (
                      <span className="text-[10px] text-emerald-300/90">своя</span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#7A766F] truncate" title={activeGamepad.id}>
                    {activeGamepad.id} · mapping: {activeGamepad.mapping || 'unknown'} · кнопок:{' '}
                    {activeGamepad.buttonCount}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {isCapturingActivePad ? (
                    <button
                      type="button"
                      onClick={() => onCancelCapturePauseBinding?.()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/12 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20 transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Отмена</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (activeDeviceKey) {
                          onStartCapturePauseBinding?.(activeDeviceKey);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#D4A853]/45 bg-[#D4A853]/14 px-2.5 py-1.5 text-[11px] font-semibold text-[#F5F3EE] hover:bg-[#D4A853]/24 transition-colors cursor-pointer"
                    >
                      <Gamepad2 className="w-3.5 h-3.5 text-[#D4A853] shrink-0" aria-hidden="true" />
                      <span>Назначить кнопку</span>
                    </button>
                  )}

                  {activePauseProfile.supportsStandardL3R3 &&
                    !isAlreadyL3R3 &&
                    onSavePauseBinding &&
                    !isCapturingActivePad && (
                      <button
                        type="button"
                        onClick={() =>
                          onSavePauseBinding(
                            activeGamepad.id,
                            activeGamepad.mapping,
                            L3_R3_COMBO
                          )
                        }
                        className="inline-flex items-center rounded-md border border-white/12 bg-[#16161F] px-2.5 py-1.5 font-mono text-[11px] text-[#D4D0C8] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors cursor-pointer"
                      >
                        L3 + R3
                      </button>
                    )}

                  {activePauseProfile.isCustomBinding &&
                    onClearPauseBinding &&
                    !isCapturingActivePad && (
                      <button
                        type="button"
                        onClick={() =>
                          onClearPauseBinding(activeGamepad.id, activeGamepad.mapping)
                        }
                        title="Вернуть значение по умолчанию"
                        className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#16161F] px-2 py-1.5 text-[11px] text-[#9A968E] hover:border-white/25 hover:text-[#F5F3EE] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Сбросить</span>
                      </button>
                    )}
                </div>
              </div>

              {isCapturingActivePad && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D4A853]/50 bg-[#D4A853]/12 px-3 py-2 text-xs text-[#F5F3EE]"
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#D4A853] animate-pulse shrink-0" />
                    <span>
                      {capturePreviewButtons.length > 0 ? (
                        <>
                          Зажато:{' '}
                          <strong className="font-mono text-[#E9CA86]">
                            {formatGamepadComboLabel(
                              capturePreviewButtons,
                              activePauseProfile.mapping,
                              activePauseProfile.deviceKind
                            )}
                          </strong>{' '}
                          — отпустите кнопки для сохранения
                        </>
                      ) : (
                        'Нажмите кнопку на геймпаде (или удерживайте комбинацию, затем отпустите)'
                      )}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#B8B4AC]">Esc — отмена</span>
                </div>
              )}

              {activePauseProfile.missingExtraButton && (
                <p className="text-[11px] leading-relaxed text-amber-300/90">
                  {MISSING_EXTRA_BUTTON_HINT}
                </p>
              )}

              {activePauseProfile.overlapsWithGameButtons && (
                <p className="text-[11px] leading-relaxed text-[#8E8A82]">
                  Примечание: при назначении стандартных кнопок или комбинаций (например, L3 + R3)
                  нажатие может одновременно обрабатываться самой игрой — изоляция iframe не
                  позволяет полностью перехватить внутренний опрос геймпада в ядре эмулятора.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

