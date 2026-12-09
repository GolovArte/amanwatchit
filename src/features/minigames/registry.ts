import type React from 'react';
import type {
  MiniGameConfigDTO,
  MiniGameRunResultDTO,
  MiniGameUserProgressDTO,
} from '../../types';
import { DinoRunnerGame } from './games/DinoRunnerGame';
import { StackTowerGame } from './games/StackTowerGame';
import { ZumaGame } from './games/ZumaGame';

export interface MiniGameComponentProps {
  config: MiniGameConfigDTO;
  progress: MiniGameUserProgressDTO;
  onStartSession: () => Promise<string>;
  onSubmitRun: (payload: {
    session_token: string;
    score: number;
    duration_ms: number;
  }) => Promise<MiniGameRunResultDTO>;
}

export interface MiniGamePlugin {
  id: string;
  component: React.ComponentType<MiniGameComponentProps>;
}

/**
 * Frontend registry of playable mini-games.
 * To add a new mini-game later:
 * 1. Add its default metadata to MINI_GAME_CATALOG in `src/types/minigames.ts`.
 * 2. Implement a React component accepting `MiniGameComponentProps`.
 * 3. Register it in MINI_GAME_REGISTRY below.
 * The Earn Coins hub, reward API, leaderboard, and Admin reward settings pick it up automatically.
 */
export const MINI_GAME_REGISTRY: Record<string, MiniGamePlugin> = {
  dino: {
    id: 'dino',
    component: DinoRunnerGame,
  },
  stack: {
    id: 'stack',
    component: StackTowerGame,
  },
  zuma: {
    id: 'zuma',
    component: ZumaGame,
  },
};

export function getMiniGamePlugin(gameId: string): MiniGamePlugin | undefined {
  return MINI_GAME_REGISTRY[gameId];
}
