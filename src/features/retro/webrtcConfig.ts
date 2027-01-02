export interface RetroRoomSlotDTO {
  slotIndex: number;
  occupied: boolean;
  role: 'host' | 'guest';
  username: string | null;
  userId: number | null;
}

export interface RetroRoomDTO {
  roomId: string;
  gameId: string;
  gameTitle: string;
  platform: string;
  hostName: string;
  hostUserId: number;
  maxPlayers: number;
  occupiedCount: number;
  slots: RetroRoomSlotDTO[];
  createdAt: string;
}

export interface SdpPayload {
  type: RTCSdpType;
  sdp: string;
}

export type RoomsServerMessage =
  | { type: 'rooms-updated'; rooms: RetroRoomDTO[] }
  | { type: 'room-created'; room: RetroRoomDTO }
  | { type: 'room-joined'; room: RetroRoomDTO; slotIndex: number }
  | {
      type: 'join-room';
      roomId: string;
      slotIndex: number;
      guestName: string;
      guestUserId: number;
    }
  | {
      type: 'guest-ready';
      roomId: string;
      slotIndex: number;
      guestName?: string;
    }
  | {
      type: 'leave-room';
      roomId: string;
      slotIndex: number;
      guestName: string;
    }
  | { type: 'room-closed'; roomId: string; reason: string }
  | { type: 'offer'; roomId: string; slotIndex: number; sdp: SdpPayload }
  | { type: 'answer'; roomId: string; slotIndex: number; sdp: SdpPayload }
  | {
      type: 'ice-candidate';
      roomId: string;
      slotIndex: number;
      from: 'host' | 'guest';
      candidate: RTCIceCandidateInit;
    }
  | { type: 'room-error'; code: string; message: string };

export const DEFAULT_STUN_SERVER = 'stun:stun.l.google.com:19302';

/**
 * Returns WebRTC ICE server list:
 * - Always includes public STUN `stun:stun.l.google.com:19302`
 * - Optionally appends TURN server(s) configured via `VITE_TURN_URL` (supports comma-separated
 *   list, e.g. `turn:host:3478?transport=udp,turns:host:5349?transport=tcp`), `VITE_TURN_USER`, `VITE_TURN_PASS`
 */
export function getRtcIceServers(envOverride?: Record<string, string | undefined>): RTCIceServer[] {
  const env =
    envOverride ??
    ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {});

  const servers: RTCIceServer[] = [{ urls: DEFAULT_STUN_SERVER }];

  const rawTurnUrl = typeof env.VITE_TURN_URL === 'string' ? env.VITE_TURN_URL : '';
  const turnUrls = rawTurnUrl
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  if (turnUrls.length > 0) {
    const turnUser = typeof env.VITE_TURN_USER === 'string' ? env.VITE_TURN_USER.trim() : '';
    const turnPass = typeof env.VITE_TURN_PASS === 'string' ? env.VITE_TURN_PASS.trim() : '';
    const turnEntry: RTCIceServer = {
      urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
    };
    if (turnUser) turnEntry.username = turnUser;
    if (turnPass) turnEntry.credential = turnPass;
    servers.push(turnEntry);
  }

  return servers;
}

export function buildRoomsWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:3000/ws/rooms';
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/rooms`;
}

export function buildRoomInviteUrl(roomId: string): string {
  if (typeof window === 'undefined') return `/retro?room=${encodeURIComponent(roomId)}`;
  const url = new URL('/retro', window.location.origin);
  url.searchParams.set('room', roomId);
  return url.toString();
}

export interface RetroPadButtonDef {
  /** Standard EmulatorJS / RetroArch RetroPad index passed to gameManager.simulateInput(slot, index, value). */
  index: number;
  id: string;
  label: string;
  shortLabel: string;
  group: 'dpad' | 'face' | 'shoulder' | 'system';
  defaultCode: string;
}

export const RETROPAD_BUTTONS: readonly RetroPadButtonDef[] = [
  { index: 4, id: 'up', label: 'Вверх (D-Pad)', shortLabel: '↑', group: 'dpad', defaultCode: 'ArrowUp' },
  { index: 5, id: 'down', label: 'Вниз (D-Pad)', shortLabel: '↓', group: 'dpad', defaultCode: 'ArrowDown' },
  { index: 6, id: 'left', label: 'Влево (D-Pad)', shortLabel: '←', group: 'dpad', defaultCode: 'ArrowLeft' },
  { index: 7, id: 'right', label: 'Вправо (D-Pad)', shortLabel: '→', group: 'dpad', defaultCode: 'ArrowRight' },
  { index: 0, id: 'b', label: 'Кнопка B (низ)', shortLabel: 'B', group: 'face', defaultCode: 'KeyZ' },
  { index: 8, id: 'a', label: 'Кнопка A (право)', shortLabel: 'A', group: 'face', defaultCode: 'KeyX' },
  { index: 1, id: 'y', label: 'Кнопка Y (лево)', shortLabel: 'Y', group: 'face', defaultCode: 'KeyA' },
  { index: 9, id: 'x', label: 'Кнопка X (верх)', shortLabel: 'X', group: 'face', defaultCode: 'KeyS' },
  { index: 10, id: 'l', label: 'L / L1', shortLabel: 'L', group: 'shoulder', defaultCode: 'KeyQ' },
  { index: 11, id: 'r', label: 'R / R1', shortLabel: 'R', group: 'shoulder', defaultCode: 'KeyE' },
  { index: 12, id: 'l2', label: 'L2', shortLabel: 'L2', group: 'shoulder', defaultCode: 'Digit1' },
  { index: 13, id: 'r2', label: 'R2', shortLabel: 'R2', group: 'shoulder', defaultCode: 'Digit3' },
  { index: 3, id: 'start', label: 'Start', shortLabel: 'START', group: 'system', defaultCode: 'Enter' },
  { index: 2, id: 'select', label: 'Select / Coin', shortLabel: 'SELECT', group: 'system', defaultCode: 'ShiftRight' },
] as const;

export type GuestKeyMap = Record<number, string>;

export const GUEST_KEYMAP_STORAGE_KEY = 'gameflix_guest_keymap_v1';

export function getDefaultGuestKeyMap(): GuestKeyMap {
  const map: GuestKeyMap = {};
  for (const btn of RETROPAD_BUTTONS) {
    map[btn.index] = btn.defaultCode;
  }
  return map;
}

export function loadGuestKeyMap(): GuestKeyMap {
  const defaults = getDefaultGuestKeyMap();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(GUEST_KEYMAP_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return defaults;
    const merged: GuestKeyMap = { ...defaults };
    for (const btn of RETROPAD_BUTTONS) {
      const value = parsed[String(btn.index)];
      if (typeof value === 'string' && value.trim().length > 0 && value.length <= 32) {
        merged[btn.index] = value.trim();
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveGuestKeyMap(map: GuestKeyMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_KEYMAP_STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent('gameflix:controls-updated'));
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function formatKeyboardCodeLabel(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const aliases: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Enter: 'Enter',
    Space: 'Пробел',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    Backspace: 'Backspace',
    Tab: 'Tab',
  };
  return aliases[code] ?? code;
}

/**
 * Maps Standard Gamepad API button indices (W3C standard mapping) to EmulatorJS RetroPad indices.
 * W3C Standard:
 *  0=Bottom(A/Cross) -> RetroPad B(0)
 *  1=Right(B/Circle) -> RetroPad A(8)
 *  2=Left(X/Square)  -> RetroPad Y(1)
 *  3=Top(Y/Triangle) -> RetroPad X(9)
 *  4=L1 -> 10, 5=R1 -> 11, 6=L2 -> 12, 7=R2 -> 13
 *  8=Select/Back -> 2, 9=Start -> 3
 *  10=L3 -> 14, 11=R3 -> 15
 *  12=Up -> 4, 13=Down -> 5, 14=Left -> 6, 15=Right -> 7
 */
export const STANDARD_GAMEPAD_TO_RETROPAD: readonly [number, number][] = [
  [0, 0],
  [1, 8],
  [2, 1],
  [3, 9],
  [4, 10],
  [5, 11],
  [6, 12],
  [7, 13],
  [8, 2],
  [9, 3],
  [10, 14],
  [11, 15],
  [12, 4],
  [13, 5],
  [14, 6],
  [15, 7],
] as const;

export const ANALOG_STICK_CORES = new Set<string>(['n64', 'psx', 'segaSaturn']);
export const ANALOG_STICK_DEADZONE = 0.15;
export const ANALOG_STICK_MAX_VALUE = 32767;

export function supportsAnalogSticks(core: string): boolean {
  return ANALOG_STICK_CORES.has(core);
}

/**
 * Maps a raw Gamepad API axis (-1..1) into EmulatorJS RetroPad analog half-axis values (0..32767)
 * with deadzone clamping.
 */
export function encodeAnalogStickAxis(
  rawAxis: number,
  deadzone: number = ANALOG_STICK_DEADZONE
): { negative: number; positive: number } {
  if (!Number.isFinite(rawAxis)) {
    return { negative: 0, positive: 0 };
  }
  const absVal = Math.abs(rawAxis);
  if (absVal <= deadzone) {
    return { negative: 0, positive: 0 };
  }
  const clamped = Math.min(1, (absVal - deadzone) / Math.max(0.01, 1 - deadzone));
  const scaled = Math.round(clamped * ANALOG_STICK_MAX_VALUE);
  return rawAxis < 0 ? { negative: scaled, positive: 0 } : { negative: 0, positive: scaled };
}

