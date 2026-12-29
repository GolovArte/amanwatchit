import type React from 'react';
import type {
  MiniGameConfigDTO,
  MiniGameRunResultDTO,
  MiniGameRunTelemetry,
  MiniGameUserProgressDTO,
  UserMiniGameCosmeticsDTO,
} from '../../types';
import { DinoRunnerGame } from './games/DinoRunnerGame';
import { StackTowerGame } from './games/StackTowerGame';
import { ZumaGame } from './games/ZumaGame';
import { TetrisGame } from './games/TetrisGame';
import { SubwayDinoGame } from './games/SubwayDinoGame';
import { Doom1993Game } from './games/Doom1993Game';
import { MinesweeperGame } from './games/MinesweeperGame';
import { FlappyDinoGame } from './games/FlappyDinoGame';
import { DinoSolitaireGame } from './games/DinoSolitaireGame';
import { DinoMemoryGame } from './games/DinoMemoryGame';
import { Sector13Match3Game } from './games/Sector13Match3Game';
// Archived: preserved in files for easy restoration (also remove `archived: true` in src/types/minigames.ts)
// import { DinoArkanoidGame } from './games/DinoArkanoidGame';

export type SessionTokenResult =
  | { ok: true; token: string }
  | { ok: false; error: unknown };

export function captureSessionPromise(
  promise: Promise<string>
): Promise<SessionTokenResult> {
  return promise.then(
    (token) => ({ ok: true as const, token }),
    (error) => ({ ok: false as const, error })
  );
}

export async function resolveSessionToken(
  pending: Promise<SessionTokenResult> | null
): Promise<string> {
  if (!pending) {
    throw new Error('Игровая сессия не была запущена. Начните новую партию.');
  }
  const result = await pending;
  if (!result.ok) throw result.error;
  return result.token;
}

export interface MiniGameComponentProps {
  config: MiniGameConfigDTO;
  progress: MiniGameUserProgressDTO;
  cosmetics?: UserMiniGameCosmeticsDTO;
  onStartSession: () => Promise<string>;
  onCancelSession?: () => void;
  onReportProgress?: (score: number, eventsCount?: number) => void;
  onSubmitRun: (payload: {
    session_token: string;
    score: number;
    duration_ms: number;
    telemetry?: MiniGameRunTelemetry;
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
  tetris: {
    id: 'tetris',
    component: TetrisGame,
  },
  subway: {
    id: 'subway',
    component: SubwayDinoGame,
  },
  doom: {
    id: 'doom',
    component: Doom1993Game,
  },
  minesweeper: {
    id: 'minesweeper',
    component: MinesweeperGame,
  },
  flappy_dino: {
    id: 'flappy_dino',
    component: FlappyDinoGame,
  },
  solitaire: {
    id: 'solitaire',
    component: DinoSolitaireGame,
  },
  dino_memory: {
    id: 'dino_memory',
    component: DinoMemoryGame,
  },
  sector13_match3: {
    id: 'sector13_match3',
    component: Sector13Match3Game,
  },
  // Archived (keep file intact for easy restore):
  // dino_arkanoid: {
  //   id: 'dino_arkanoid',
  //   component: DinoArkanoidGame,
  // },
};

export function getMiniGamePlugin(gameId: string): MiniGamePlugin | undefined {
  return MINI_GAME_REGISTRY[gameId];
}
