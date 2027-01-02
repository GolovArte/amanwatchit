import type { EmulatorCore, RetroGameEntry } from './emulatorConfig';
import type { ConnectedGamepadInfo } from './useConnectedGamepads';
import {
  EXTRA_BUTTON_CANDIDATE_INDEX,
  L3_R3_COMBO,
  MISSING_EXTRA_BUTTON_HINT,
  detectGamepadDeviceKind,
  formatGamepadComboLabel,
  isGamepadButtonPressed,
  resolveGamepadPauseProfile,
  type GamepadLike,
  type GamepadPauseBinding,
} from './gamepadPause';
import { STANDARD_GAMEPAD_TO_RETROPAD } from './webrtcConfig';
import {
  RETROPAD_INDEX_TO_BUTTON_KEY,
  VALID_CONTROL_BUTTON_SET,
  resolveGameControls,
  type ControlButtonKey,
  type ResolvedControlEntry,
  type ResolvedGameControls,
} from '../../data/gameControls';

export type ControllerVisualKind = 'dualsense' | 'xbox-series';

/**
 * Stable, typed physical element identifiers shared across SVG geometry,
 * mapping logic, callout placement, and live pressed-state highlights.
 * Notice `left_stick_move` / `right_stick_move` are strictly distinct from
 * `left_stick_press` (L3) / `right_stick_press` (R3).
 */
export type ControllerElementId =
  | 'dpad'
  | 'dpad_up'
  | 'dpad_down'
  | 'dpad_left'
  | 'dpad_right'
  | 'left_stick_move'
  | 'left_stick_press'
  | 'right_stick_move'
  | 'right_stick_press'
  | 'face_bottom'
  | 'face_right'
  | 'face_left'
  | 'face_top'
  | 'bumper_l'
  | 'bumper_r'
  | 'trigger_l'
  | 'trigger_r'
  | 'center_left'
  | 'center_right'
  | 'touchpad'
  | 'share'
  | 'home';

export type GamepadMappingSource = 'live' | 'saved' | 'default' | 'guest-standard';

export const EJS_GAMEPAD_STORAGE_PREFIX = 'gameflix_ejs_gamepad_v1:';

export interface PhysicalButtonMeta {
  id: ControllerElementId;
  shortLabel: string;
  fullLabel: string;
  /** Distinct visual badge accent hex for matching controller highlight + mobile list marker. */
  accentHex: string;
  /** Side of the desktop callout layout where this element naturally anchors. */
  side: 'left' | 'right';
  /** Vertical sort weight within its column (top-to-bottom matches controller geometry). */
  order: number;
}

const DUALSENSE_BUTTON_META: Readonly<Record<ControllerElementId, PhysicalButtonMeta>> = {
  trigger_l: { id: 'trigger_l', shortLabel: 'L2', fullLabel: 'L2 (триггер)', accentHex: '#94A3B8', side: 'left', order: 10 },
  bumper_l: { id: 'bumper_l', shortLabel: 'L1', fullLabel: 'L1 (бампер)', accentHex: '#CBD5E1', side: 'left', order: 20 },
  center_left: { id: 'center_left', shortLabel: 'Create', fullLabel: 'Create (левая)', accentHex: '#D4A853', side: 'left', order: 30 },
  dpad: { id: 'dpad', shortLabel: 'D-Pad', fullLabel: 'Крестовина', accentHex: '#E2E8F0', side: 'left', order: 40 },
  dpad_up: { id: 'dpad_up', shortLabel: '↑', fullLabel: 'Крестовина ↑', accentHex: '#E2E8F0', side: 'left', order: 41 },
  dpad_down: { id: 'dpad_down', shortLabel: '↓', fullLabel: 'Крестовина ↓', accentHex: '#E2E8F0', side: 'left', order: 42 },
  dpad_left: { id: 'dpad_left', shortLabel: '←', fullLabel: 'Крестовина ←', accentHex: '#E2E8F0', side: 'left', order: 43 },
  dpad_right: { id: 'dpad_right', shortLabel: '→', fullLabel: 'Крестовина →', accentHex: '#E2E8F0', side: 'left', order: 44 },
  left_stick_move: { id: 'left_stick_move', shortLabel: 'L-Стик', fullLabel: 'Левый стик (движение)', accentHex: '#A5B4FC', side: 'left', order: 55 },
  left_stick_press: { id: 'left_stick_press', shortLabel: 'L3', fullLabel: 'Нажатие L3', accentHex: '#38BDF8', side: 'left', order: 65 },
  touchpad: { id: 'touchpad', shortLabel: 'Тачпад', fullLabel: 'Нажатие тачпада', accentHex: '#38BDF8', side: 'left', order: 25 },
  home: { id: 'home', shortLabel: 'PS', fullLabel: 'Кнопка PS', accentHex: '#94A3B8', side: 'left', order: 70 },

  trigger_r: { id: 'trigger_r', shortLabel: 'R2', fullLabel: 'R2 (триггер)', accentHex: '#94A3B8', side: 'right', order: 10 },
  bumper_r: { id: 'bumper_r', shortLabel: 'R1', fullLabel: 'R1 (бампер)', accentHex: '#CBD5E1', side: 'right', order: 20 },
  center_right: { id: 'center_right', shortLabel: 'Options', fullLabel: 'Options (правая)', accentHex: '#D4A853', side: 'right', order: 30 },
  face_top: { id: 'face_top', shortLabel: '△', fullLabel: 'Треугольник (△)', accentHex: '#34D399', side: 'right', order: 40 },
  face_right: { id: 'face_right', shortLabel: '○', fullLabel: 'Круг (○)', accentHex: '#FB7185', side: 'right', order: 50 },
  face_left: { id: 'face_left', shortLabel: '□', fullLabel: 'Квадрат (□)', accentHex: '#C084FC', side: 'right', order: 60 },
  face_bottom: { id: 'face_bottom', shortLabel: '×', fullLabel: 'Крест (×)', accentHex: '#60A5FA', side: 'right', order: 70 },
  right_stick_move: { id: 'right_stick_move', shortLabel: 'R-Стик', fullLabel: 'Правый стик (движение)', accentHex: '#A5B4FC', side: 'right', order: 80 },
  right_stick_press: { id: 'right_stick_press', shortLabel: 'R3', fullLabel: 'Нажатие R3', accentHex: '#38BDF8', side: 'right', order: 85 },
  share: { id: 'share', shortLabel: 'Share', fullLabel: 'Share', accentHex: '#38BDF8', side: 'right', order: 90 },
};

const XBOX_SERIES_BUTTON_META: Readonly<Record<ControllerElementId, PhysicalButtonMeta>> = {
  trigger_l: { id: 'trigger_l', shortLabel: 'LT', fullLabel: 'LT (триггер)', accentHex: '#94A3B8', side: 'left', order: 10 },
  bumper_l: { id: 'bumper_l', shortLabel: 'LB', fullLabel: 'LB (бампер)', accentHex: '#CBD5E1', side: 'left', order: 20 },
  center_left: { id: 'center_left', shortLabel: 'View', fullLabel: 'View (левая)', accentHex: '#D4A853', side: 'left', order: 30 },
  left_stick_move: { id: 'left_stick_move', shortLabel: 'L-Стик', fullLabel: 'Левый стик (движение)', accentHex: '#A5B4FC', side: 'left', order: 40 },
  left_stick_press: { id: 'left_stick_press', shortLabel: 'L3 (LS)', fullLabel: 'Нажатие LS (L3)', accentHex: '#38BDF8', side: 'left', order: 45 },
  dpad: { id: 'dpad', shortLabel: 'D-Pad', fullLabel: 'Крестовина', accentHex: '#E2E8F0', side: 'left', order: 60 },
  dpad_up: { id: 'dpad_up', shortLabel: '↑', fullLabel: 'Крестовина ↑', accentHex: '#E2E8F0', side: 'left', order: 61 },
  dpad_down: { id: 'dpad_down', shortLabel: '↓', fullLabel: 'Крестовина ↓', accentHex: '#E2E8F0', side: 'left', order: 62 },
  dpad_left: { id: 'dpad_left', shortLabel: '←', fullLabel: 'Крестовина ←', accentHex: '#E2E8F0', side: 'left', order: 63 },
  dpad_right: { id: 'dpad_right', shortLabel: '→', fullLabel: 'Крестовина →', accentHex: '#E2E8F0', side: 'left', order: 64 },
  share: { id: 'share', shortLabel: 'Share', fullLabel: 'Кнопка Share', accentHex: '#38BDF8', side: 'left', order: 75 },
  home: { id: 'home', shortLabel: 'Xbox', fullLabel: 'Кнопка Xbox', accentHex: '#4ADE80', side: 'left', order: 80 },
  touchpad: { id: 'touchpad', shortLabel: 'Тачпад', fullLabel: 'Тачпад', accentHex: '#38BDF8', side: 'left', order: 85 },

  trigger_r: { id: 'trigger_r', shortLabel: 'RT', fullLabel: 'RT (триггер)', accentHex: '#94A3B8', side: 'right', order: 10 },
  bumper_r: { id: 'bumper_r', shortLabel: 'RB', fullLabel: 'RB (бампер)', accentHex: '#CBD5E1', side: 'right', order: 20 },
  center_right: { id: 'center_right', shortLabel: 'Menu', fullLabel: 'Menu (правая)', accentHex: '#D4A853', side: 'right', order: 30 },
  face_top: { id: 'face_top', shortLabel: 'Y', fullLabel: 'Кнопка Y', accentHex: '#FBBF24', side: 'right', order: 40 },
  face_right: { id: 'face_right', shortLabel: 'B', fullLabel: 'Кнопка B', accentHex: '#F87171', side: 'right', order: 50 },
  face_left: { id: 'face_left', shortLabel: 'X', fullLabel: 'Кнопка X', accentHex: '#60A5FA', side: 'right', order: 60 },
  face_bottom: { id: 'face_bottom', shortLabel: 'A', fullLabel: 'Кнопка A', accentHex: '#4ADE80', side: 'right', order: 70 },
  right_stick_move: { id: 'right_stick_move', shortLabel: 'R-Стик', fullLabel: 'Правый стик (движение)', accentHex: '#A5B4FC', side: 'right', order: 80 },
  right_stick_press: { id: 'right_stick_press', shortLabel: 'R3 (RS)', fullLabel: 'Нажатие RS (R3)', accentHex: '#38BDF8', side: 'right', order: 85 },
};

export function getPhysicalButtonMeta(
  elementId: ControllerElementId,
  variant: ControllerVisualKind
): PhysicalButtonMeta {
  return variant === 'dualsense'
    ? DUALSENSE_BUTTON_META[elementId]
    : XBOX_SERIES_BUTTON_META[elementId];
}

/**
 * Verified EmulatorJS 4.2.3 standard gamepad mapping (`defaultControllers[0][idx].value2`).
 * Notice how logical RetroPad `B` (0) defaults to `BUTTON_2` (right face: ○ / B)
 * and logical RetroPad `A` (8) defaults to `BUTTON_1` (bottom face: × / A).
 */
export const EMULATORJS_DEFAULT_GAMEPAD_TOKENS: Readonly<Record<ControlButtonKey, string>> = {
  B: 'BUTTON_2',
  Y: 'BUTTON_4',
  SELECT: 'SELECT',
  START: 'START',
  UP: 'DPAD_UP',
  DOWN: 'DPAD_DOWN',
  LEFT: 'DPAD_LEFT',
  RIGHT: 'DPAD_RIGHT',
  A: 'BUTTON_1',
  X: 'BUTTON_3',
  L: 'LEFT_TOP_SHOULDER',
  R: 'RIGHT_TOP_SHOULDER',
  L2: 'LEFT_BOTTOM_SHOULDER',
  R2: 'RIGHT_BOTTOM_SHOULDER',
};

/**
 * Guest WebRTC mode standard mapping derived directly from `STANDARD_GAMEPAD_TO_RETROPAD`
 * in `webrtcConfig.ts` (single source of truth for guest gamepad input).
 */
export function buildGuestStandardGamepadTokens(): Record<ControlButtonKey, string> {
  const out: Record<ControlButtonKey, string> = { ...EMULATORJS_DEFAULT_GAMEPAD_TOKENS };
  for (const [w3cIdx, retroIdx] of STANDARD_GAMEPAD_TO_RETROPAD) {
    const key = RETROPAD_INDEX_TO_BUTTON_KEY[retroIdx];
    if (key) {
      out[key] = String(w3cIdx);
    }
  }
  return out;
}

const W3C_INDEX_TO_ELEMENT: Readonly<Record<number, ControllerElementId>> = {
  0: 'face_bottom',
  1: 'face_right',
  2: 'face_left',
  3: 'face_top',
  4: 'bumper_l',
  5: 'bumper_r',
  6: 'trigger_l',
  7: 'trigger_r',
  8: 'center_left',
  9: 'center_right',
  10: 'left_stick_press',
  11: 'right_stick_press',
  12: 'dpad_up',
  13: 'dpad_down',
  14: 'dpad_left',
  15: 'dpad_right',
  16: 'home',
};

const EJS_TOKEN_TO_ELEMENT: Readonly<Record<string, ControllerElementId>> = {
  BUTTON_1: 'face_bottom',
  BUTTON_2: 'face_right',
  BUTTON_3: 'face_left',
  BUTTON_4: 'face_top',
  LEFT_TOP_SHOULDER: 'bumper_l',
  RIGHT_TOP_SHOULDER: 'bumper_r',
  LEFT_BOTTOM_SHOULDER: 'trigger_l',
  RIGHT_BOTTOM_SHOULDER: 'trigger_r',
  SELECT: 'center_left',
  START: 'center_right',
  LEFT_STICK: 'left_stick_press',
  RIGHT_STICK: 'right_stick_press',
  DPAD_UP: 'dpad_up',
  DPAD_DOWN: 'dpad_down',
  DPAD_LEFT: 'dpad_left',
  DPAD_RIGHT: 'dpad_right',
};

/**
 * Maps a W3C Standard Gamepad button index to a physical SVG element ID.
 * Index 17 is NEVER assumed universally: it resolves to `touchpad` or `share`
 * ONLY when `allowExtraButton17` is explicitly true for a recognized controller.
 */
export function mapW3cButtonIndexToElement(
  index: number,
  variant: ControllerVisualKind,
  allowExtraButton17 = false
): ControllerElementId | null {
  if (index in W3C_INDEX_TO_ELEMENT) {
    return W3C_INDEX_TO_ELEMENT[index];
  }
  if (index === EXTRA_BUTTON_CANDIDATE_INDEX && allowExtraButton17) {
    return variant === 'dualsense' ? 'touchpad' : 'share';
  }
  return null;
}

/**
 * Converts any EmulatorJS `value2` token or numeric W3C button index into a
 * physical `ControllerElementId`, distinguishing analog stick movement from L3/R3 clicks.
 */
export function parseGamepadBindingTokenToElement(
  rawToken: unknown,
  variant: ControllerVisualKind,
  allowExtraButton17 = false
): ControllerElementId | null {
  if (rawToken === null || rawToken === undefined) return null;

  if (typeof rawToken === 'number' && Number.isInteger(rawToken)) {
    return mapW3cButtonIndexToElement(rawToken, variant, allowExtraButton17);
  }

  if (typeof rawToken !== 'string') return null;
  const normalized = rawToken.trim().toUpperCase();
  if (!normalized) return null;

  if (/^\d+$/.test(normalized)) {
    return mapW3cButtonIndexToElement(Number(normalized), variant, allowExtraButton17);
  }

  if (normalized in EJS_TOKEN_TO_ELEMENT) {
    return EJS_TOKEN_TO_ELEMENT[normalized];
  }

  if (normalized.startsWith('LEFT_STICK_X') || normalized.startsWith('LEFT_STICK_Y')) {
    return 'left_stick_move';
  }
  if (normalized.startsWith('RIGHT_STICK_X') || normalized.startsWith('RIGHT_STICK_Y')) {
    return 'right_stick_move';
  }

  const gamepadNumMatch = /^GAMEPAD_(\d+)$/.exec(normalized);
  if (gamepadNumMatch) {
    return mapW3cButtonIndexToElement(Number(gamepadNumMatch[1]), variant, allowExtraButton17);
  }

  return null;
}

function applyGamepadTokenObject(
  target: Record<ControlButtonKey, string>,
  rawObj: unknown
): boolean {
  if (!rawObj || typeof rawObj !== 'object') return false;
  const record = rawObj as Record<string, unknown>;
  let appliedAny = false;

  for (const [k, rawVal] of Object.entries(record)) {
    let btnKey: ControlButtonKey | undefined;
    const upper = k.toUpperCase();
    if (VALID_CONTROL_BUTTON_SET.has(upper)) {
      btnKey = upper as ControlButtonKey;
    } else if (/^\d+$/.test(k)) {
      btnKey = RETROPAD_INDEX_TO_BUTTON_KEY[Number(k)];
    }
    if (!btnKey) continue;

    let token: unknown = rawVal;
    if (rawVal && typeof rawVal === 'object' && 'value2' in (rawVal as Record<string, unknown>)) {
      token = (rawVal as Record<string, unknown>).value2;
    }
    if (token !== undefined && token !== null && String(token).trim() !== '') {
      target[btnKey] = String(token).trim();
      appliedAny = true;
    }
  }
  return appliedAny;
}

function tryReadNativeEjsGamepadStorage(
  core: string | undefined,
  target: Record<ControlButtonKey, string>
): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  const candidateKeys: string[] = [];
  if (core) {
    candidateKeys.push(
      `ejs-${core}-settings`,
      `ejs_${core}_settings`,
      `ejs-${core}-controls`,
      `ejs_${core}_controls`
    );
  }
  candidateKeys.push('ejs-settings', 'ejs_settings', 'ejs-controls', 'ejs_control_settings');

  for (const key of candidateKeys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') continue;
      const controlRoot =
        (parsed.controlSettings as Record<string, unknown> | undefined) ??
        (parsed.controls as Record<string, unknown> | undefined) ??
        parsed;
      const player0 =
        (Array.isArray(controlRoot)
          ? controlRoot[0]
          : (controlRoot as Record<string, unknown>)[0]) ??
        (controlRoot as Record<string, unknown>)['0'] ??
        controlRoot;
      if (applyGamepadTokenObject(target, player0)) {
        return true;
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return false;
}

export interface ReadGamepadBindingsResult {
  tokens: Record<ControlButtonKey, string>;
  source: GamepadMappingSource;
}

/**
 * Reads the current logical-button → physical-gamepad mapping for either
 * EmulatorJS host mode or WebRTC guest mode.
 */
export function readCurrentGamepadBindings(options?: {
  core?: EmulatorCore | string;
  mode?: 'emulator' | 'guest';
  liveEmulatorGamepadControls?: Partial<Record<string, string | number>> | null;
}): ReadGamepadBindingsResult {
  const mode = options?.mode ?? 'emulator';

  if (mode === 'guest') {
    return {
      tokens: buildGuestStandardGamepadTokens(),
      source: 'guest-standard',
    };
  }

  const tokens: Record<ControlButtonKey, string> = { ...EMULATORJS_DEFAULT_GAMEPAD_TOKENS };
  let source: GamepadMappingSource = 'default';

  if (typeof window !== 'undefined' && window.localStorage) {
    const coreKey = options?.core ? `${EJS_GAMEPAD_STORAGE_PREFIX}${options.core}` : null;
    const syncedKeys = [coreKey, `${EJS_GAMEPAD_STORAGE_PREFIX}default`].filter(
      (k): k is string => Boolean(k)
    );
    let loadedSynced = false;
    for (const sk of syncedKeys) {
      try {
        const raw = window.localStorage.getItem(sk);
        if (!raw) continue;
        if (applyGamepadTokenObject(tokens, JSON.parse(raw))) {
          loadedSynced = true;
          source = 'saved';
          break;
        }
      } catch {
        // ignore invalid snapshot
      }
    }
    if (!loadedSynced && tryReadNativeEjsGamepadStorage(options?.core, tokens)) {
      source = 'saved';
    }
  }

  if (options?.liveEmulatorGamepadControls) {
    if (applyGamepadTokenObject(tokens, options.liveEmulatorGamepadControls)) {
      source = 'live';
    }
  }

  return { tokens, source };
}

/**
 * Formats an honest source-console button label when a game does NOT provide
 * an individual custom action description (never invents «Удар» / «Прыжок»).
 */
export function formatSourceConsoleButtonOnly(
  entry: Pick<ResolvedControlEntry, 'consoleLabel' | 'button'>,
  platformLabel: string
): string {
  const raw = entry.consoleLabel.trim();
  const namedButtons = new Set([
    'Start',
    'Select',
    'Coin',
    'L1',
    'R1',
    'L2',
    'R2',
    'LP',
    'MP',
    'HP',
    'LK',
    'MK',
    'HK',
    'C↑/↓',
    'C←/→',
  ]);
  if (namedButtons.has(raw)) {
    return `${raw} (${platformLabel})`;
  }
  return `Кнопка ${raw} (${platformLabel})`;
}

export interface ControllerDiagramCallout {
  id: string;
  elementId: ControllerElementId;
  /** All SVG element IDs highlighted when hovering/focusing this callout (e.g. D-Pad sub-arms). */
  highlightElementIds: ControllerElementId[];
  physicalLabel: string;
  physicalFullLabel: string;
  accentHex: string;
  side: 'left' | 'right';
  order: number;
  /** Source console button label(s), e.g. "B", "✕", "Coin", "D-Pad". */
  consoleLabels: string[];
  /** Logical RetroPad button key(s), e.g. ["B"], ["UP","DOWN","LEFT","RIGHT"]. */
  logicalButtons: ControlButtonKey[];
  /** Primary displayed action text (or source console button name if game has no custom controls). */
  actionText: string;
  /** Optional directional breakdown for D-Pad when the game has per-direction actions. */
  subLines?: { direction: string; text: string }[];
  isCustomAction: boolean;
  isSystemButton: boolean;
}

export type PauseCalloutStatus =
  | 'configured'
  | 'default-fallback'
  | 'unassigned'
  | 'guest-managed';

export interface PauseDiagramCallout {
  status: PauseCalloutStatus;
  title: string;
  /** Human-readable pause action caption (e.g. «Нажатие тачпада — пауза / продолжить»). */
  description: string;
  /** Physical button/combo badge text (e.g. «Тачпад», «L3 + R3», «Share», «Не назначена»). */
  bindingBadge: string;
  /** Physical SVG elements to highlight on the diagram for emulator pause. */
  highlightedElements: ControllerElementId[];
  /** True when the displayed pause binding is verified against a connected gamepad or explicit user save. */
  isConfirmedOnDevice: boolean;
  /** True when DualSense/Xbox Series extra button is NOT exposed by the browser/OS. */
  missingExtraButton: boolean;
  missingExtraHint?: string;
  /** Connected gamepad deviceKey to pass directly into pause binding capture. */
  captureDeviceKey?: string;
}

export interface ResolvedControllerDiagramModel {
  variant: ControllerVisualKind;
  platformLabel: string;
  hasCustomGameDescriptions: boolean;
  mappingSource: GamepadMappingSource;
  connectedMatchingGamepad: ConnectedGamepadInfo | null;
  sourceNotice: string;
  callouts: ControllerDiagramCallout[];
  leftCallouts: ControllerDiagramCallout[];
  rightCallouts: ControllerDiagramCallout[];
  pauseCallout: PauseDiagramCallout;
}

const DPAD_ELEMENT_SET = new Set<ControllerElementId>([
  'dpad',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
]);

const GENERIC_DPAD_TEXTS = new Set(['Вверх', 'Вниз', 'Влево', 'Вправо', 'Вперёд', 'Назад']);

/**
 * Resolves the «Пауза эмулятора» callout for the selected controller tab using
 * the single shared `gamepadPause` source of truth (never creates a second handler).
 */
export function resolvePauseDiagramCallout(params: {
  variant: ControllerVisualKind;
  mode: 'emulator' | 'guest';
  gamepads: readonly ConnectedGamepadInfo[];
  storedPauseBindings: Readonly<Record<string, GamepadPauseBinding>>;
}): PauseDiagramCallout {
  const { variant, mode, gamepads, storedPauseBindings } = params;

  if (mode === 'guest') {
    return {
      status: 'guest-managed',
      title: 'Пауза эмулятора',
      description: 'Паузой игры управляет хост',
      bindingBadge: 'Хост',
      highlightedElements: [],
      isConfirmedOnDevice: true,
      missingExtraButton: false,
    };
  }

  // 1. Prefer a connected gamepad matching the selected tab (DualSense or Xbox Series)
  const matchingConnected =
    gamepads.find((pad) => detectGamepadDeviceKind(pad.id) === variant) ?? null;

  if (matchingConnected) {
    const profile = resolveGamepadPauseProfile(
      {
        id: matchingConnected.id,
        mapping: matchingConnected.mapping,
        buttonCount: matchingConnected.buttonCount,
      },
      storedPauseBindings
    );

    const binding = profile.primaryBinding;
    if (binding.length === 0) {
      return {
        status: 'unassigned',
        title: 'Пауза эмулятора',
        description: 'Пауза не назначена',
        bindingBadge: 'Не назначена',
        highlightedElements: [],
        isConfirmedOnDevice: true,
        missingExtraButton: profile.missingExtraButton,
        missingExtraHint: profile.missingExtraButton ? MISSING_EXTRA_BUTTON_HINT : undefined,
        captureDeviceKey: profile.deviceKey,
      };
    }

    // Xbox Series Share rule: highlight Share ONLY if browser exposes button 17 AND user explicitly assigned it
    if (variant === 'xbox-series' && binding.includes(EXTRA_BUTTON_CANDIDATE_INDEX)) {
      const shareExplicitlyAssigned = profile.isCustomBinding && profile.hasExtraButtonCandidate;
      if (!shareExplicitlyAssigned) {
        if (profile.supportsStandardL3R3) {
          return {
            status: 'default-fallback',
            title: 'Пауза эмулятора',
            description: 'Нажать оба стика — пауза / продолжить',
            bindingBadge: 'L3 + R3',
            highlightedElements: ['left_stick_press', 'right_stick_press'],
            isConfirmedOnDevice: true,
            missingExtraButton: profile.missingExtraButton,
            missingExtraHint: profile.missingExtraButton ? MISSING_EXTRA_BUTTON_HINT : undefined,
            captureDeviceKey: profile.deviceKey,
          };
        }
        return {
          status: 'unassigned',
          title: 'Пауза эмулятора',
          description: 'Пауза не назначена',
          bindingBadge: 'Не назначена',
          highlightedElements: [],
          isConfirmedOnDevice: true,
          missingExtraButton: true,
          missingExtraHint: MISSING_EXTRA_BUTTON_HINT,
          captureDeviceKey: profile.deviceKey,
        };
      }
      return {
        status: 'configured',
        title: 'Пауза эмулятора',
        description:
          binding.length === 1
            ? 'Кнопка Share — пауза / продолжить'
            : `${formatGamepadComboLabel(binding, profile.mapping, variant)} — пауза / продолжить`,
        bindingBadge:
          binding.length === 1
            ? 'Share'
            : formatGamepadComboLabel(binding, profile.mapping, variant),
        highlightedElements: binding
          .map((idx) => mapW3cButtonIndexToElement(idx, variant, true))
          .filter((id): id is ControllerElementId => Boolean(id)),
        isConfirmedOnDevice: true,
        missingExtraButton: false,
        captureDeviceKey: profile.deviceKey,
      };
    }

    // DualSense Touchpad rule: highlight touchpad ONLY if actually configured & available
    if (variant === 'dualsense' && binding.includes(EXTRA_BUTTON_CANDIDATE_INDEX)) {
      const allowTouchpad = profile.hasExtraButtonCandidate || profile.isCustomBinding;
      if (allowTouchpad) {
        return {
          status: 'configured',
          title: 'Пауза эмулятора',
          description:
            binding.length === 1
              ? 'Нажатие тачпада — пауза / продолжить'
              : `${formatGamepadComboLabel(binding, profile.mapping, variant)} — пауза / продолжить`,
          bindingBadge:
            binding.length === 1
              ? 'Тачпад'
              : formatGamepadComboLabel(binding, profile.mapping, variant),
          highlightedElements: binding
            .map((idx) => mapW3cButtonIndexToElement(idx, variant, true))
            .filter((id): id is ControllerElementId => Boolean(id)),
          isConfirmedOnDevice: true,
          missingExtraButton: profile.missingExtraButton,
          missingExtraHint: profile.missingExtraButton ? MISSING_EXTRA_BUTTON_HINT : undefined,
          captureDeviceKey: profile.deviceKey,
        };
      }
    }

    // L3 + R3 combination
    if (
      binding.length === 2 &&
      binding[0] === L3_R3_COMBO[0] &&
      binding[1] === L3_R3_COMBO[1]
    ) {
      return {
        status: profile.isCustomBinding ? 'configured' : 'default-fallback',
        title: 'Пауза эмулятора',
        description: 'Нажать оба стика — пауза / продолжить',
        bindingBadge: 'L3 + R3',
        highlightedElements: ['left_stick_press', 'right_stick_press'],
        isConfirmedOnDevice: true,
        missingExtraButton: profile.missingExtraButton,
        missingExtraHint: profile.missingExtraButton ? MISSING_EXTRA_BUTTON_HINT : undefined,
        captureDeviceKey: profile.deviceKey,
      };
    }

    // Any other user-assigned button or combination
    const elements = binding
      .map((idx) => mapW3cButtonIndexToElement(idx, variant, profile.hasExtraButtonCandidate))
      .filter((id): id is ControllerElementId => Boolean(id));
    const comboLabel = formatGamepadComboLabel(binding, profile.mapping, variant);
    return {
      status: 'configured',
      title: 'Пауза эмулятора',
      description: `${comboLabel} — пауза / продолжить`,
      bindingBadge: comboLabel,
      highlightedElements: elements,
      isConfirmedOnDevice: true,
      missingExtraButton: profile.missingExtraButton,
      missingExtraHint: profile.missingExtraButton ? MISSING_EXTRA_BUTTON_HINT : undefined,
      captureDeviceKey: profile.deviceKey,
    };
  }

  // 2. Controller of this tab is NOT currently connected: look for a saved user binding for this controller kind
  const savedEntry = Object.entries(storedPauseBindings)
    .filter(([deviceKey, binding]) => {
      if (!binding || binding.buttons.length === 0) return false;
      const rawId = deviceKey.includes('::') ? deviceKey.split('::').slice(1).join('::') : deviceKey;
      return detectGamepadDeviceKind(rawId) === variant;
    })
    .sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0))[0];

  if (savedEntry) {
    const [savedKey, savedBinding] = savedEntry;
    const savedMapping = savedKey.includes('::') ? savedKey.split('::')[0] : 'standard';
    const buttons = savedBinding.buttons;

    if (
      buttons.length === 2 &&
      buttons[0] === L3_R3_COMBO[0] &&
      buttons[1] === L3_R3_COMBO[1]
    ) {
      return {
        status: 'configured',
        title: 'Пауза эмулятора',
        description: 'Нажать оба стика — пауза / продолжить',
        bindingBadge: 'L3 + R3',
        highlightedElements: ['left_stick_press', 'right_stick_press'],
        isConfirmedOnDevice: false,
        missingExtraButton: false,
      };
    }

    if (variant === 'dualsense' && buttons.length === 1 && buttons[0] === EXTRA_BUTTON_CANDIDATE_INDEX) {
      return {
        status: 'configured',
        title: 'Пауза эмулятора',
        description: 'Нажатие тачпада — пауза / продолжить',
        bindingBadge: 'Тачпад',
        highlightedElements: ['touchpad'],
        isConfirmedOnDevice: false,
        missingExtraButton: false,
      };
    }

    // For Xbox Series when disconnected, never highlight Share unless browser is actually confirming it
    if (variant === 'xbox-series' && buttons.includes(EXTRA_BUTTON_CANDIDATE_INDEX)) {
      const comboLabel = formatGamepadComboLabel(buttons, savedMapping, variant);
      return {
        status: 'configured',
        title: 'Пауза эмулятора',
        description: `${comboLabel} — пауза / продолжить (проверьте поддержку браузером при подключении)`,
        bindingBadge: comboLabel,
        highlightedElements: buttons
          .map((idx) => mapW3cButtonIndexToElement(idx, variant, false))
          .filter((id): id is ControllerElementId => Boolean(id)),
        isConfirmedOnDevice: false,
        missingExtraButton: false,
      };
    }

    const comboLabel = formatGamepadComboLabel(buttons, savedMapping, variant);
    return {
      status: 'configured',
      title: 'Пауза эмулятора',
      description: `${comboLabel} — пауза / продолжить`,
      bindingBadge: comboLabel,
      highlightedElements: buttons
        .map((idx) => mapW3cButtonIndexToElement(idx, variant, false))
        .filter((id): id is ControllerElementId => Boolean(id)),
      isConfirmedOnDevice: false,
      missingExtraButton: false,
    };
  }

  // 3. No matching controller connected and no saved binding: show explicit standard fallback (L3 + R3),
  // NEVER pretending Touchpad or Share is confirmed without a connected device or explicit save.
  return {
    status: 'default-fallback',
    title: 'Пауза эмулятора',
    description: 'Нажать оба стика — пауза / продолжить',
    bindingBadge: 'L3 + R3',
    highlightedElements: ['left_stick_press', 'right_stick_press'],
    isConfirmedOnDevice: false,
    missingExtraButton: false,
  };
}

/**
 * Full single-source-of-truth pipeline:
 * Game Action -> Logical RetroPad Button -> Actual Gamepad Binding -> Physical SVG Element.
 */
export function buildControllerDiagramModel(params: {
  game: Pick<RetroGameEntry, 'id' | 'platform' | 'core' | 'romSet' | 'romPath' | 'controls'>;
  variant: ControllerVisualKind;
  mode: 'emulator' | 'guest';
  gamepads: readonly ConnectedGamepadInfo[];
  storedPauseBindings: Readonly<Record<string, GamepadPauseBinding>>;
  liveEmulatorGamepadControls?: Partial<Record<string, string | number>> | null;
  resolvedControlsOverride?: ResolvedGameControls;
}): ResolvedControllerDiagramModel {
  const {
    game,
    variant,
    mode,
    gamepads,
    storedPauseBindings,
    liveEmulatorGamepadControls = null,
    resolvedControlsOverride,
  } = params;

  const resolved = resolvedControlsOverride ?? resolveGameControls(game);
  const { tokens, source: mappingSource } = readCurrentGamepadBindings({
    core: game.core,
    mode,
    liveEmulatorGamepadControls,
  });

  const matchingConnected =
    gamepads.find((pad) => detectGamepadDeviceKind(pad.id) === variant) ?? null;
  const allowExtra17 = Boolean(
    matchingConnected &&
      matchingConnected.mapping === 'standard' &&
      matchingConnected.buttonCount > EXTRA_BUTTON_CANDIDATE_INDEX
  );

  const groupedByElement = new Map<
    ControllerElementId,
    {
      entries: ResolvedControlEntry[];
      highlightSet: Set<ControllerElementId>;
    }
  >();

  const attachEntry = (el: ControllerElementId, entry: ResolvedControlEntry) => {
    const bucketId: ControllerElementId = DPAD_ELEMENT_SET.has(el) ? 'dpad' : el;
    let group = groupedByElement.get(bucketId);
    if (!group) {
      group = {
        entries: [],
        highlightSet: new Set<ControllerElementId>([bucketId]),
      };
      groupedByElement.set(bucketId, group);
    }
    group.entries.push(entry);
    group.highlightSet.add(el);
    if (bucketId === 'dpad') {
      group.highlightSet.add('dpad');
      group.highlightSet.add('dpad_up');
      group.highlightSet.add('dpad_down');
      group.highlightSet.add('dpad_left');
      group.highlightSet.add('dpad_right');
    }
  };

  // 1. Map directional (D-Pad) entries
  for (const dpadEntry of resolved.dpad) {
    const token = tokens[dpadEntry.button];
    const element = parseGamepadBindingTokenToElement(token, variant, allowExtra17) ?? 'dpad';
    attachEntry(element, dpadEntry);
  }

  // 2. Map action & system buttons (strictly only buttons used by this game/console)
  for (const actionEntry of resolved.actions) {
    const token = tokens[actionEntry.button];
    const element = parseGamepadBindingTokenToElement(token, variant, allowExtra17);
    if (!element) continue;
    attachEntry(element, actionEntry);
  }

  // 3. Analog stick movement: only include when genuinely bound to gameplay
  //    (N64 primary analog stick or Guest mode where Left Stick mirrors D-Pad).
  const hasAnalogStickGameplay =
    !groupedByElement.has('left_stick_move') &&
    (resolved.platformKey === 'n64' || mode === 'guest');

  const callouts: ControllerDiagramCallout[] = [];

  for (const [elementId, group] of groupedByElement.entries()) {
    const meta = getPhysicalButtonMeta(elementId, variant);
    const allDpad = group.entries.every((e) => e.isDpad);

    if (allDpad) {
      const hasCustomDpad = group.entries.some((e) => e.isCustomAction);
      const hasSpecificDpadActions =
        hasCustomDpad && group.entries.some((e) => !GENERIC_DPAD_TEXTS.has(e.action));

      const subLines = hasSpecificDpadActions
        ? group.entries.map((e) => ({
            direction: e.consoleLabel,
            text: e.isCustomAction ? e.action : e.consoleLabel,
          }))
        : undefined;

      callouts.push({
        id: `callout-${elementId}`,
        elementId,
        highlightElementIds: Array.from(group.highlightSet),
        physicalLabel: meta.shortLabel,
        physicalFullLabel: meta.fullLabel,
        accentHex: meta.accentHex,
        side: meta.side,
        order: meta.order,
        consoleLabels: [resolved.dpadLabel],
        logicalButtons: group.entries.map((e) => e.button),
        actionText: hasSpecificDpadActions ? 'Направления и приёмы' : resolved.dpadLabel,
        subLines,
        isCustomAction: hasCustomDpad,
        isSystemButton: false,
      });
      continue;
    }

    const actionTexts: string[] = [];
    const consoleLabels: string[] = [];
    for (const entry of group.entries) {
      consoleLabels.push(entry.consoleLabel);
      // Requirement 3: if game has no individual description for this button,
      // show the source console's button name — never invent «Удар» / «Прыжок».
      const text = entry.isCustomAction
        ? entry.action
        : formatSourceConsoleButtonOnly(entry, resolved.platformLabel);
      if (!actionTexts.includes(text)) {
        actionTexts.push(text);
      }
    }

    const isSystemButton = group.entries.every(
      (e) => e.button === 'START' || e.button === 'SELECT'
    );

    callouts.push({
      id: `callout-${elementId}`,
      elementId,
      highlightElementIds: Array.from(group.highlightSet),
      physicalLabel: meta.shortLabel,
      physicalFullLabel: meta.fullLabel,
      accentHex: meta.accentHex,
      side: meta.side,
      order: meta.order,
      consoleLabels,
      logicalButtons: group.entries.map((e) => e.button),
      actionText: actionTexts.join(' / '),
      isCustomAction: group.entries.some((e) => e.isCustomAction),
      isSystemButton,
    });
  }

  if (hasAnalogStickGameplay) {
    const meta = getPhysicalButtonMeta('left_stick_move', variant);
    callouts.push({
      id: 'callout-left_stick_move',
      elementId: 'left_stick_move',
      highlightElementIds: ['left_stick_move'],
      physicalLabel: meta.shortLabel,
      physicalFullLabel: meta.fullLabel,
      accentHex: meta.accentHex,
      side: meta.side,
      order: meta.order,
      consoleLabels: [resolved.platformKey === 'n64' ? 'Стик N64' : 'D-Pad'],
      logicalButtons: ['UP', 'DOWN', 'LEFT', 'RIGHT'],
      actionText:
        resolved.platformKey === 'n64'
          ? 'Движение (аналоговый стик)'
          : 'Дублирует крестовину (движение)',
      isCustomAction: false,
      isSystemButton: false,
    });
  }

  callouts.sort((a, b) => a.order - b.order);

  const leftCallouts = callouts.filter((c) => c.side === 'left');
  const rightCallouts = callouts.filter((c) => c.side === 'right');

  const pauseCallout = resolvePauseDiagramCallout({
    variant,
    mode,
    gamepads,
    storedPauseBindings,
  });

  const controllerName = variant === 'dualsense' ? 'DualSense' : 'Xbox Series';
  let sourceNotice: string;
  if (mode === 'guest') {
    sourceNotice = matchingConnected
      ? `Подключён ${controllerName} · схема отправки игрового ввода гостя`
      : `Геймпад ${controllerName} не подключён · показана стандартная схема отправки ввода гостя`;
  } else if (matchingConnected) {
    sourceNotice =
      mappingSource === 'live'
        ? `Подключён ${controllerName} · синхронизировано с текущими привязками эмулятора`
        : mappingSource === 'saved'
          ? `Подключён ${controllerName} · показана сохранённая раскладка эмулятора`
          : `Подключён ${controllerName} · стандартная раскладка EmulatorJS`;
  } else if (mappingSource === 'live' || mappingSource === 'saved') {
    sourceNotice = `Геймпад ${controllerName} не подключён · показана сохранённая раскладка эмулятора`;
  } else {
    sourceNotice = `Геймпад ${controllerName} не подключён · показана стандартная схема проекта (ориентировочно)`;
  }

  return {
    variant,
    platformLabel: resolved.platformLabel,
    hasCustomGameDescriptions: resolved.hasCustomDescriptions,
    mappingSource,
    connectedMatchingGamepad: matchingConnected,
    sourceNotice,
    callouts,
    leftCallouts,
    rightCallouts,
    pauseCallout,
  };
}

export interface GamepadWithAxesLike extends GamepadLike {
  axes?: readonly number[];
}

/**
 * Pure helper invoked inside an EXISTING single Gamepad API RAF loop
 * (never starts its own loop) to extract currently pressed physical SVG elements
 * for real-time highlight feedback.
 */
export function extractPressedControllerElements(
  gamepads: readonly (GamepadWithAxesLike | null | undefined)[],
  variant: ControllerVisualKind
): ControllerElementId[] {
  const pressed = new Set<ControllerElementId>();

  for (let i = 0; i < gamepads.length; i += 1) {
    const pad = gamepads[i];
    if (!pad || !pad.connected) continue;

    const kind = detectGamepadDeviceKind(pad.id);
    const allowExtra17 =
      pad.mapping === 'standard' &&
      pad.buttons.length > EXTRA_BUTTON_CANDIDATE_INDEX &&
      kind === variant;

    for (let b = 0; b < pad.buttons.length; b += 1) {
      if (!isGamepadButtonPressed(pad.buttons[b])) continue;
      const el = mapW3cButtonIndexToElement(b, variant, allowExtra17);
      if (el) {
        pressed.add(el);
        if (
          el === 'dpad_up' ||
          el === 'dpad_down' ||
          el === 'dpad_left' ||
          el === 'dpad_right'
        ) {
          pressed.add('dpad');
        }
      }
    }

    // Analog stick deflection (distinct from L3/R3 stick press!)
    if (pad.axes && pad.axes.length >= 2) {
      const lx = pad.axes[0] ?? 0;
      const ly = pad.axes[1] ?? 0;
      if (Math.hypot(lx, ly) > 0.45) {
        pressed.add('left_stick_move');
      }
    }
    if (pad.axes && pad.axes.length >= 4) {
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      if (Math.hypot(rx, ry) > 0.45) {
        pressed.add('right_stick_move');
      }
    }
  }

  return Array.from(pressed).sort();
}
