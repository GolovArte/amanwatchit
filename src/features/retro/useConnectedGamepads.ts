import { useEffect, useState } from 'react';

export interface ConnectedGamepadInfo {
  index: number;
  id: string;
  mapping: string;
  buttonCount: number;
}

function readConnectedGamepads(): ConnectedGamepadInfo[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  try {
    const raw = navigator.getGamepads();
    const list: ConnectedGamepadInfo[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const pad = raw[i];
      if (pad && pad.connected) {
        list.push({
          index: pad.index,
          id: pad.id || `Геймпад #${pad.index + 1}`,
          mapping: pad.mapping || '',
          buttonCount: pad.buttons ? pad.buttons.length : 0,
        });
      }
    }
    return list;
  } catch {
    return [];
  }
}

/**
 * Tracks connected game controllers via the browser Gamepad API.
 */
export function useConnectedGamepads(): ConnectedGamepadInfo[] {
  const [gamepads, setGamepads] = useState<ConnectedGamepadInfo[]>(() => readConnectedGamepads());

  useEffect(() => {
    const sync = () => setGamepads(readConnectedGamepads());
    sync();
    window.addEventListener('gamepadconnected', sync);
    window.addEventListener('gamepaddisconnected', sync);
    return () => {
      window.removeEventListener('gamepadconnected', sync);
      window.removeEventListener('gamepaddisconnected', sync);
    };
  }, []);

  return gamepads;
}
