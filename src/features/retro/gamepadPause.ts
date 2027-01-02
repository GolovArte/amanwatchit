export type GamepadDeviceKind = 'dualsense' | 'xbox-series' | 'generic';

export interface GamepadPauseBinding {
  /** Sorted, deduplicated Gamepad API button indices (e.g. [17] or [10, 11]). */
  buttons: number[];
  /** Whether explicitly assigned by the user or resolved from safe defaults. */
  source: 'user' | 'default';
  updatedAt: number;
}

export interface GamepadLikeButton {
  pressed: boolean;
  value?: number;
}

export interface GamepadLike {
  index: number;
  id: string;
  connected: boolean;
  mapping: string;
  buttons: readonly (GamepadLikeButton | null | undefined)[];
  timestamp?: number;
}

/**
 * Selects the freshest connected gamepad snapshot per slot between the parent
 * window and a same-origin emulator iframe. Accounts for each window's
 * `performance.timeOrigin` so `pad.timestamp` comparisons remain accurate even
 * when the iframe booted after the parent page.
 */
export function selectFreshestGamepadSnapshot<T extends GamepadLike>(
  parentPads: readonly (T | null | undefined)[],
  iframePads: readonly (T | null | undefined)[],
  options?: {
    parentTimeOrigin?: number;
    iframeTimeOrigin?: number;
  }
): Array<T | null> {
  const parentOrigin =
    typeof options?.parentTimeOrigin === 'number' && Number.isFinite(options.parentTimeOrigin)
      ? options.parentTimeOrigin
      : 0;
  const iframeOrigin =
    typeof options?.iframeTimeOrigin === 'number' && Number.isFinite(options.iframeTimeOrigin)
      ? options.iframeTimeOrigin
      : 0;

  const maxLen = Math.max(parentPads.length, iframePads.length);
  const merged: Array<T | null> = [];

  for (let i = 0; i < maxLen; i += 1) {
    const pPad = parentPads[i] ?? null;
    const iPad = iframePads[i] ?? null;
    const pConnected = Boolean(pPad && pPad.connected);
    const iConnected = Boolean(iPad && iPad.connected);

    if (pConnected && !iConnected) {
      merged.push(pPad);
      continue;
    }
    if (iConnected && !pConnected) {
      merged.push(iPad);
      continue;
    }
    if (!pConnected && !iConnected) {
      merged.push(null);
      continue;
    }

    // Both windows see a connected gamepad at slot `i`: pick whichever has the fresher timestamp.
    const pRawTs = typeof pPad?.timestamp === 'number' && Number.isFinite(pPad.timestamp) ? pPad.timestamp : 0;
    const iRawTs = typeof iPad?.timestamp === 'number' && Number.isFinite(iPad.timestamp) ? iPad.timestamp : 0;
    const pAbsTs = pRawTs > 0 ? parentOrigin + pRawTs : 0;
    const iAbsTs = iRawTs > 0 ? iframeOrigin + iRawTs : 0;

    merged.push(iAbsTs > pAbsTs ? iPad : pPad);
  }

  return merged;
}

export interface ResolvedGamepadPauseProfile {
  deviceKey: string;
  deviceKind: GamepadDeviceKind;
  mapping: string;
  buttonCount: number;
  /** Whether browser/OS exposes an index-17 extra button candidate on this gamepad. */
  hasExtraButtonCandidate: boolean;
  /** Whether an extra button (DualSense Touchpad / Xbox Share) is NOT exposed by browser/OS. */
  missingExtraButton: boolean;
  /** Primary displayed binding (either user-saved or safe default). */
  primaryBinding: number[];
  /**
   * All active button combinations watched for pause toggling.
   * When using an automatic DualSense/Xbox Series candidate [17], fallback [10, 11] (L3 + R3)
   * stays active alongside it so pause works even if index 17 is unwired on a given OS/browser.
   * Once the user saves a custom binding, ONLY that binding is active.
   */
  activeTriggers: number[][];
  isCustomBinding: boolean;
  /** True when L3 + R3 fallback is applicable for this gamepad (`standard` mapping with >= 12 buttons). */
  supportsStandardL3R3: boolean;
  /** True if the active binding overlaps with standard in-game buttons (0..15). */
  overlapsWithGameButtons: boolean;
}

export const GAMEPAD_PAUSE_STORAGE_KEY = 'gameflix_gamepad_pause_bindings_v1';
export const GAMEPAD_PAUSE_UPDATED_EVENT = 'gameflix:gamepad-pause-bindings-updated';

export const L3_R3_COMBO: readonly number[] = [10, 11] as const;
export const EXTRA_BUTTON_CANDIDATE_INDEX = 17;

export const MISSING_EXTRA_BUTTON_HINT =
  'Браузер или ОС не предоставляет эту кнопку. Назначьте другую кнопку или комбинацию';

const STANDARD_BUTTON_LABELS: Readonly<Record<number, string>> = {
  0: 'A / ✕',
  1: 'B / ○',
  2: 'X / □',
  3: 'Y / △',
  4: 'L1 / LB',
  5: 'R1 / RB',
  6: 'L2 / LT',
  7: 'R2 / RT',
  8: 'Select / View',
  9: 'Start / Menu',
  10: 'L3',
  11: 'R3',
  12: 'D-Pad ↑',
  13: 'D-Pad ↓',
  14: 'D-Pad ←',
  15: 'D-Pad →',
  16: 'Home / PS / Xbox',
};

export function normalizeButtonCombo(indices: readonly number[]): number[] {
  const unique = new Set<number>();
  for (const raw of indices) {
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 64) {
      unique.add(raw);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function buildGamepadBindingKey(id: string, mapping: string): string {
  const cleanId = (id || 'unknown-gamepad').trim().replace(/\s+/g, ' ');
  const cleanMapping = (mapping || 'unknown').trim().toLowerCase() || 'unknown';
  return `${cleanMapping}::${cleanId}`;
}

/**
 * Classifies known DualSense and Xbox Series controllers purely from `gamepad.id`
 * without using WebHID or requesting extra permissions.
 */
export function detectGamepadDeviceKind(id: string): GamepadDeviceKind {
  const lower = (id || '').toLowerCase();
  // Sony DualSense (USB/BT VID 054c, PID 0ce6 DualSense / 0df2 DualSense Edge)
  if (
    lower.includes('dualsense') ||
    (lower.includes('054c') && (lower.includes('0ce6') || lower.includes('0df2')))
  ) {
    return 'dualsense';
  }
  // Microsoft Xbox Series X|S controller (VID 045e, PID 0b12 USB / 0b13 BT)
  if (
    lower.includes('xbox series') ||
    (lower.includes('045e') && (lower.includes('0b12') || lower.includes('0b13')))
  ) {
    return 'xbox-series';
  }
  return 'generic';
}

export function formatGamepadButtonLabel(
  index: number,
  mapping: string,
  deviceKind: GamepadDeviceKind
): string {
  if (index === EXTRA_BUTTON_CANDIDATE_INDEX) {
    if (deviceKind === 'dualsense') return 'Тачпад (кн. 17)';
    if (deviceKind === 'xbox-series') return 'Share (кн. 17)';
    return 'Доп. кнопка (17)';
  }
  if (mapping === 'standard' && STANDARD_BUTTON_LABELS[index]) {
    return STANDARD_BUTTON_LABELS[index];
  }
  return `Кнопка ${index}`;
}

export function formatGamepadComboLabel(
  buttons: readonly number[],
  mapping: string,
  deviceKind: GamepadDeviceKind
): string {
  const normalized = normalizeButtonCombo(buttons);
  if (normalized.length === 0) return 'Не назначено';
  return normalized.map((idx) => formatGamepadButtonLabel(idx, mapping, deviceKind)).join(' + ');
}

export function loadStoredGamepadPauseBindings(): Record<string, GamepadPauseBinding> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(GAMEPAD_PAUSE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, GamepadPauseBinding> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Record<string, unknown>;
      if (!Array.isArray(entry.buttons)) continue;
      const normalized = normalizeButtonCombo(entry.buttons as number[]);
      if (normalized.length === 0) continue;
      result[key] = {
        buttons: normalized,
        source: entry.source === 'user' ? 'user' : 'default',
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
      };
    }
    return result;
  } catch {
    return {};
  }
}

function writeStoredGamepadPauseBindings(map: Record<string, GamepadPauseBinding>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(GAMEPAD_PAUSE_STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(GAMEPAD_PAUSE_UPDATED_EVENT));
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function saveGamepadPauseBinding(
  id: string,
  mapping: string,
  buttons: readonly number[]
): GamepadPauseBinding | null {
  const normalized = normalizeButtonCombo(buttons);
  if (normalized.length === 0) return null;
  const key = buildGamepadBindingKey(id, mapping);
  const current = loadStoredGamepadPauseBindings();
  const nextEntry: GamepadPauseBinding = {
    buttons: normalized,
    source: 'user',
    updatedAt: Date.now(),
  };
  current[key] = nextEntry;
  writeStoredGamepadPauseBindings(current);
  return nextEntry;
}

export function clearGamepadPauseBinding(id: string, mapping: string): void {
  const key = buildGamepadBindingKey(id, mapping);
  const current = loadStoredGamepadPauseBindings();
  if (key in current) {
    delete current[key];
    writeStoredGamepadPauseBindings(current);
  }
}

/**
 * Resolves the pause binding profile for a given gamepad:
 * - Uses user-saved binding (keyed by `gamepad.id` + `gamepad.mapping`) if present.
 * - Never auto-assigns index 17 for unknown/generic controllers just because `buttons.length > 17`.
 * - For recognized DualSense / Xbox Series with `standard` mapping and `buttons.length > 17`,
 *   treats index 17 as an extra button candidate while keeping `L3 + R3` ([10, 11]) active as fallback.
 * - For standard mapping without an extra button (or generic controllers), defaults to `L3 + R3` ([10, 11]).
 */
export function resolveGamepadPauseProfile(
  gamepad: Pick<GamepadLike, 'id' | 'mapping'> & { buttonCount: number },
  storedBindings: Readonly<Record<string, GamepadPauseBinding>>
): ResolvedGamepadPauseProfile {
  const deviceKey = buildGamepadBindingKey(gamepad.id, gamepad.mapping);
  const deviceKind = detectGamepadDeviceKind(gamepad.id);
  const isStandard = gamepad.mapping === 'standard';
  const supportsStandardL3R3 = isStandard && gamepad.buttonCount > 11;
  const hasExtraButtonCandidate =
    isStandard && gamepad.buttonCount > EXTRA_BUTTON_CANDIDATE_INDEX;
  const missingExtraButton = !hasExtraButtonCandidate;

  const saved = storedBindings[deviceKey];
  if (saved && saved.buttons.length > 0) {
    const overlapsWithGameButtons = saved.buttons.some((idx) => idx <= 15);
    return {
      deviceKey,
      deviceKind,
      mapping: gamepad.mapping || 'unknown',
      buttonCount: gamepad.buttonCount,
      hasExtraButtonCandidate,
      missingExtraButton,
      primaryBinding: saved.buttons,
      activeTriggers: [saved.buttons],
      isCustomBinding: true,
      supportsStandardL3R3,
      overlapsWithGameButtons,
    };
  }

  // Known DualSense or Xbox Series with index 17 exposed by browser/OS:
  // use index 17 as candidate + L3+R3 as safe fallback in case index 17 is unwired.
  if ((deviceKind === 'dualsense' || deviceKind === 'xbox-series') && hasExtraButtonCandidate) {
    const triggers: number[][] = [[EXTRA_BUTTON_CANDIDATE_INDEX]];
    if (supportsStandardL3R3) {
      triggers.push([...L3_R3_COMBO]);
    }
    return {
      deviceKey,
      deviceKind,
      mapping: gamepad.mapping,
      buttonCount: gamepad.buttonCount,
      hasExtraButtonCandidate,
      missingExtraButton: false,
      primaryBinding: [EXTRA_BUTTON_CANDIDATE_INDEX],
      activeTriggers: triggers,
      isCustomBinding: false,
      supportsStandardL3R3,
      overlapsWithGameButtons: supportsStandardL3R3,
    };
  }

  // Standard mapping fallback: L3 + R3 (never auto-assign unknown button 17 on generic controllers)
  if (supportsStandardL3R3) {
    return {
      deviceKey,
      deviceKind,
      mapping: gamepad.mapping,
      buttonCount: gamepad.buttonCount,
      hasExtraButtonCandidate,
      missingExtraButton,
      primaryBinding: [...L3_R3_COMBO],
      activeTriggers: [[...L3_R3_COMBO]],
      isCustomBinding: false,
      supportsStandardL3R3: true,
      overlapsWithGameButtons: true,
    };
  }

  // Non-standard mapping without a custom binding: user should bind manually
  return {
    deviceKey,
    deviceKind,
    mapping: gamepad.mapping || 'unknown',
    buttonCount: gamepad.buttonCount,
    hasExtraButtonCandidate,
    missingExtraButton: true,
    primaryBinding: [],
    activeTriggers: [],
    isCustomBinding: false,
    supportsStandardL3R3: false,
    overlapsWithGameButtons: false,
  };
}

export function isGamepadButtonPressed(button: GamepadLikeButton | null | undefined): boolean {
  if (!button) return false;
  return Boolean(button.pressed || (typeof button.value === 'number' && button.value > 0.5));
}

interface SlotTriggerState {
  deviceKey: string;
  initialized: boolean;
  /** Latched per trigger key ("10+11") until EVERY button in that trigger is released. */
  latchedByTrigger: Map<string, boolean>;
}

/**
 * Pure, framework-agnostic Gamepad pause rising-edge detector:
 * - Triggers ONLY on false -> true transitions.
 * - Holding a button or combination never repeats.
 * - After a combination triggers, ALL buttons in that combination must be released before re-arming.
 * - Baselines initial state on gamepad connect and after focus return so already-held buttons never fire falsely.
 */
export class GamepadPauseDetector {
  private readonly slots = new Map<number, SlotTriggerState>();

  public markNeedsRebaseline(): void {
    for (const slot of this.slots.values()) {
      slot.initialized = false;
    }
  }

  public reset(): void {
    this.slots.clear();
  }

  public poll(
    gamepads: readonly (GamepadLike | null | undefined)[],
    storedBindings: Readonly<Record<string, GamepadPauseBinding>>
  ): { triggered: boolean; gamepadId?: string; combo?: number[] } {
    const seenIndices = new Set<number>();
    let triggeredResult: { triggered: boolean; gamepadId?: string; combo?: number[] } = {
      triggered: false,
    };

    for (let i = 0; i < gamepads.length; i += 1) {
      const pad = gamepads[i];
      if (!pad || !pad.connected) continue;
      seenIndices.add(pad.index);

      const profile = resolveGamepadPauseProfile(
        {
          id: pad.id,
          mapping: pad.mapping,
          buttonCount: pad.buttons.length,
        },
        storedBindings
      );

      let slot = this.slots.get(pad.index);
      if (!slot || slot.deviceKey !== profile.deviceKey) {
        slot = {
          deviceKey: profile.deviceKey,
          initialized: false,
          latchedByTrigger: new Map<string, boolean>(),
        };
        this.slots.set(pad.index, slot);
      }

      const activeTriggerKeys = new Set<string>();

      for (const combo of profile.activeTriggers) {
        if (combo.length === 0) continue;
        const triggerKey = combo.join('+');
        activeTriggerKeys.add(triggerKey);

        let allPressed = true;
        let anyPressed = false;
        for (const btnIdx of combo) {
          const pressed = isGamepadButtonPressed(pad.buttons[btnIdx]);
          if (pressed) {
            anyPressed = true;
          } else {
            allPressed = false;
          }
        }

        // Baseline read on connect / focus return:
        // if any button of the trigger is already held, latch until all are released.
        if (!slot.initialized) {
          slot.latchedByTrigger.set(triggerKey, anyPressed);
          continue;
        }

        const wasLatched = slot.latchedByTrigger.get(triggerKey) ?? false;

        if (wasLatched) {
          // Stay latched until EVERY button of the combination is released
          if (!anyPressed) {
            slot.latchedByTrigger.set(triggerKey, false);
          }
          continue;
        }

        // Rising edge: false -> true (all buttons of trigger now pressed)
        if (allPressed) {
          slot.latchedByTrigger.set(triggerKey, true);
          if (!triggeredResult.triggered) {
            triggeredResult = {
              triggered: true,
              gamepadId: pad.id,
              combo,
            };
          }
        }
      }

      // Prune stale trigger keys if binding changed
      for (const existingKey of Array.from(slot.latchedByTrigger.keys())) {
        if (!activeTriggerKeys.has(existingKey)) {
          slot.latchedByTrigger.delete(existingKey);
        }
      }

      slot.initialized = true;
    }

    // Drop disconnected gamepad slots so reconnecting later always baselines freshly
    for (const idx of Array.from(this.slots.keys())) {
      if (!seenIndices.has(idx)) {
        this.slots.delete(idx);
      }
    }

    return triggeredResult;
  }
}

/**
 * Helper for interactive "Press button or combination on gamepad" capture mode.
 * Baselines held buttons at start, records newly pressed buttons (up to 3), and
 * completes once all newly pressed buttons are released.
 */
export class GamepadBindingCaptureSession {
  private readonly targetDeviceKey: string;
  private baselineHeld: Set<number> | null = null;
  private peakCaptured = new Set<number>();

  constructor(targetDeviceKey: string) {
    this.targetDeviceKey = targetDeviceKey;
  }

  public poll(gamepads: readonly (GamepadLike | null | undefined)[]): {
    activePreview: number[];
    completedCombo: number[] | null;
  } {
    let targetPad: GamepadLike | null = null;
    for (let i = 0; i < gamepads.length; i += 1) {
      const pad = gamepads[i];
      if (!pad || !pad.connected) continue;
      if (buildGamepadBindingKey(pad.id, pad.mapping) === this.targetDeviceKey) {
        targetPad = pad;
        break;
      }
    }

    if (!targetPad) {
      return {
        activePreview: normalizeButtonCombo(Array.from(this.peakCaptured)),
        completedCombo: null,
      };
    }

    const currentlyPressed = new Set<number>();
    for (let b = 0; b < targetPad.buttons.length; b += 1) {
      if (isGamepadButtonPressed(targetPad.buttons[b])) {
        currentlyPressed.add(b);
      }
    }

    // First poll: baseline already-held buttons so they don't immediately capture
    if (this.baselineHeld === null) {
      this.baselineHeld = new Set(currentlyPressed);
      return { activePreview: [], completedCombo: null };
    }

    // Drop buttons from baseline once released
    for (const baseBtn of Array.from(this.baselineHeld)) {
      if (!currentlyPressed.has(baseBtn)) {
        this.baselineHeld.delete(baseBtn);
      }
    }

    // Record newly pressed buttons (max 3 simultaneous buttons in a combo)
    let anyCapturedStillHeld = false;
    for (const btnIdx of currentlyPressed) {
      if (this.baselineHeld.has(btnIdx)) continue;
      if (this.peakCaptured.size < 3 || this.peakCaptured.has(btnIdx)) {
        this.peakCaptured.add(btnIdx);
      }
      if (this.peakCaptured.has(btnIdx)) {
        anyCapturedStillHeld = true;
      }
    }

    const sortedPreview = normalizeButtonCombo(Array.from(this.peakCaptured));
    if (sortedPreview.length > 0 && !anyCapturedStillHeld) {
      return {
        activePreview: sortedPreview,
        completedCombo: sortedPreview,
      };
    }

    return {
      activePreview: sortedPreview,
      completedCombo: null,
    };
  }
}
