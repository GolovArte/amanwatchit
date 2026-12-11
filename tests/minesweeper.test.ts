import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import {
  MINESWEEPER_DIFFICULTIES,
  chordCellAt,
  countBoardStats,
  createEmptyBoard,
  placeMinesOnBoard,
  revealCellsAt,
  toggleFlagAt,
} from '../src/features/minigames/games/minesweeper/engine.ts';

process.env.NODE_ENV = 'test';

describe('Мини-игра «Дино-Сапёр»', () => {
  it('гарантирует безопасную зону 3×3 при первом клике и точное число мин', () => {
    const cfg = MINESWEEPER_DIFFICULTIES.intermediate;
    const empty = createEmptyBoard(cfg.rows, cfg.cols);
    const board = placeMinesOnBoard(empty, cfg.mines, 8, 8);

    const stats = countBoardStats(board);
    expect(stats.minesCount).toBe(cfg.mines);

    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        expect(board[8 + dr][8 + dc].isMine).toBe(false);
      }
    }
    expect(board[8][8].adjacentMines).toBe(0);

    const opening = revealCellsAt(board, [[8, 8]], cfg);
    expect(opening.hitMine).toBe(false);
    expect(opening.newlyRevealedCount).toBeGreaterThanOrEqual(9);
  });

  it('корректно выполняет быстрое раскрытие (аккорд), победу и подрыв с пометкой неверных флагов', () => {
    const cfg = MINESWEEPER_DIFFICULTIES.beginner;
    // Build deterministic 3×3 board with 1 mine at (0, 0)
    const board = createEmptyBoard(3, 3);
    board[0][0].isMine = true;
    board[0][1].adjacentMines = 1;
    board[1][0].adjacentMines = 1;
    board[1][1].adjacentMines = 1;

    // Reveal (1, 1) -> adjacentMines = 1
    const step1 = revealCellsAt(board, [[1, 1]], cfg);
    expect(step1.hitMine).toBe(false);
    expect(step1.board[1][1].isRevealed).toBe(true);
    expect(step1.won).toBe(false);

    // Chord before placing flag should return null
    expect(chordCellAt(step1.board, 1, 1, cfg)).toBeNull();

    // Flag the mine at (0, 0), then chord (1, 1) -> clears remaining 7 safe cells and wins!
    const flagged = toggleFlagAt(step1.board, 0, 0);
    const winStep = chordCellAt(flagged, 1, 1, cfg);
    expect(winStep).not.toBeNull();
    expect(winStep!.hitMine).toBe(false);
    expect(winStep!.won).toBe(true);
    expect(winStep!.board[0][0].isFlagged).toBe(true);

    // Wrong flag + hitting mine marks exploded mine and wrong flag
    const wrongFlagged = toggleFlagAt(board, 2, 2);
    const lossStep = revealCellsAt(wrongFlagged, [[0, 0]], cfg);
    expect(lossStep.hitMine).toBe(true);
    expect(lossStep.board[0][0].isExploded).toBe(true);
    expect(lossStep.board[2][2].isWrongFlag).toBe(true);
  });

  it('доступна в API /api/v1/minigames с флагом desktop_only и начисляет е-баллы за партию', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);
    const agent = request.agent(app);

    await agent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'ms_admin', password: 'password123' })
      .expect(201);

    const listRes = await agent.get('/api/v1/minigames').expect(200);
    const msEntry = (listRes.body as Array<{ config: { game_id: string; desktop_only?: boolean } }>).find(
      (g) => g.config.game_id === 'minesweeper'
    );
    expect(msEntry).toBeDefined();
    expect(msEntry!.config.desktop_only).toBe(true);

    const sessionRes = await agent.post('/api/v1/minigames/minesweeper/sessions').expect(201);
    const token = sessionRes.body.session_token as string;
    expect(token).toBeTruthy();

    const runRes = await agent
      .post('/api/v1/minigames/minesweeper/runs')
      .send({ session_token: token, score: 360, duration_ms: 25000 })
      .expect(201);

    expect(runRes.body.game_id).toBe('minesweeper');
    expect(runRes.body.score).toBe(360);
    expect(runRes.body.coins_awarded).toBe(3); // 360 / 120 = 3 coins
  });
});
