import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { resetMiniGameRateLimitsForDb } from '../server/services/minigameService.ts';
import { SECTOR13_TOTEM_IDS, type Sector13BonusId } from '../src/types/minigames.ts';
import { GEM_COLORS, SECTOR13_GATES, type GemColorId } from '../src/features/minigames/games/sector13/sector13Data.ts';
import {
  BOARD_SIZE,
  BOMB_BLAST_RADIUS,
  activateTotemOnBoard,
  allocTileId,
  applyGravityAndRefill,
  createEndlessBoard,
  createGateBoard,
  findMatches,
  findValidMoves,
  resolveMatchesOnBoard,
  shuffleBoard,
  type BoardGrid,
  type TileSpecial,
} from '../src/features/minigames/games/sector13/sector13Engine.ts';

process.env.NODE_ENV = 'test';

const DEFAULT_BONUSES: Record<Sector13BonusId, number> = {
  hourglass: 1,
  bomb_mastery: 1,
  lightning_mastery: 1,
  reshuffle_magnet: 1,
};

/**
 * Helper to create a deterministic 8x8 board filled with a non-matching checkerboard
 * pattern of colors, then override specific coordinates for exact Match-3 tests.
 */
function makeEmptyPatternBoard(): BoardGrid {
  const board: BoardGrid = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      // Shift by 2 per row so neither horizontal nor vertical 3-in-a-row exists
      const color = GEM_COLORS[(r * 2 + c) % GEM_COLORS.length];
      row.push({
        row: r,
        col: c,
        playable: true,
        stoneHp: 0,
        locked: false,
        iceHp: 0,
        tile: {
          id: allocTileId(),
          color,
          special: 'none' as TileSpecial,
          hasCrystal: false,
          yOffset: 0,
          spawnScale: 1,
        },
      });
    }
    board.push(row);
  }
  return board;
}

function setTile(
  board: BoardGrid,
  row: number,
  col: number,
  color: GemColorId,
  special: TileSpecial = 'none',
  hasCrystal = false
) {
  board[row][col].tile = {
    id: allocTileId(),
    color,
    special,
    hasCrystal,
    yOffset: 0,
    spawnScale: 1,
  };
}

describe('Sector 13 Match-3 Engine (Montezuma 2 × Jackie Chan Adventures)', () => {
  it('spawns a Bomb on match-4 and detonates radius-4 blast when matched in 3+', () => {
    const board = makeEmptyPatternBoard();
    // Place 4 red gems horizontally at row 4, cols 2..5
    setTile(board, 4, 2, 'red');
    setTile(board, 4, 3, 'red');
    setTile(board, 4, 4, 'red');
    setTile(board, 4, 5, 'red');

    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0].shape).toBe('line4');
    expect(groups[0].spawnSpecial).toBe('bomb');

    // Resolve with preferred anchor at (4,4)
    const step1 = resolveMatchesOnBoard(board, [{ row: 4, col: 4 }], DEFAULT_BONUSES, 1);
    expect(step1.hadMatches).toBe(true);
    expect(board[4][4].tile).not.toBeNull();
    expect(board[4][4].tile?.special).toBe('bomb');
    expect(board[4][4].tile?.color).toBe('red');

    // Now prepare a fresh board with a red bomb at center (4,4) matched with (4,3) and (4,5)
    const bombBoard = makeEmptyPatternBoard();
    setTile(bombBoard, 4, 3, 'red');
    setTile(bombBoard, 4, 4, 'red', 'bomb');
    setTile(bombBoard, 4, 5, 'red');

    const blast = resolveMatchesOnBoard(bombBoard, [], DEFAULT_BONUSES, 1);
    expect(blast.triggeredBomb).toBe(true);
    expect(blast.explosions).toHaveLength(1);
    expect(blast.explosions[0].radius).toBe(BOMB_BLAST_RADIUS);
    expect(BOMB_BLAST_RADIUS).toBe(4);

    // Distance 4 cell: (0,4) -> |0-4|+|4-4| = 4 MUST be cleared
    expect(bombBoard[0][4].tile).toBeNull();
    // Distance 4 cell: (4,0) -> |4-4|+|0-4| = 4 MUST be cleared
    expect(bombBoard[4][0].tile).toBeNull();
    // Distance 5 cell: (0,3) -> |0-4|+|3-4| = 5 MUST remain intact
    expect(bombBoard[0][3].tile).not.toBeNull();
  });

  it('spawns Lightning on straight match-5 and clears all tiles of that color on trigger', () => {
    const board = makeEmptyPatternBoard();
    for (let c = 1; c <= 5; c += 1) {
      setTile(board, 2, c, 'sapphire');
    }

    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0].shape).toBe('line5');
    expect(groups[0].spawnSpecial).toBe('lightning');

    resolveMatchesOnBoard(board, [{ row: 2, col: 3 }], DEFAULT_BONUSES, 1);
    expect(board[2][3].tile?.special).toBe('lightning');
    expect(board[2][3].tile?.color).toBe('sapphire');

    // Trigger sapphire lightning in a 3-match and verify ALL sapphire tiles on board vanish
    const lightningBoard = makeEmptyPatternBoard();
    setTile(lightningBoard, 2, 2, 'sapphire');
    setTile(lightningBoard, 2, 3, 'sapphire', 'lightning');
    setTile(lightningBoard, 2, 4, 'sapphire');
    // Scatter extra sapphire tiles in far corners
    setTile(lightningBoard, 7, 7, 'sapphire', 'none', true);
    setTile(lightningBoard, 0, 7, 'sapphire');

    const res = resolveMatchesOnBoard(lightningBoard, [], DEFAULT_BONUSES, 1);
    expect(res.triggeredLightning).toBe(true);
    expect(res.lightningArcs.length).toBeGreaterThanOrEqual(4);
    expect(res.crystalsCollected).toBeGreaterThanOrEqual(1);

    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        expect(lightningBoard[r][c].tile?.color).not.toBe('sapphire');
      }
    }
  });

  it('spawns Cross-Ray on L/T match-5 and clears entire row and column when triggered', () => {
    const board = makeEmptyPatternBoard();
    // L-shape of gold at (3,3) going right and down
    setTile(board, 3, 3, 'gold');
    setTile(board, 3, 4, 'gold');
    setTile(board, 3, 5, 'gold');
    setTile(board, 4, 3, 'gold');
    setTile(board, 5, 3, 'gold');

    const groups = findMatches(board);
    expect(groups).toHaveLength(1);
    expect(groups[0].shape).toBe('crossLT');
    expect(groups[0].spawnSpecial).toBe('cross');

    resolveMatchesOnBoard(board, [{ row: 3, col: 3 }], DEFAULT_BONUSES, 1);
    expect(board[3][3].tile?.special).toBe('cross');

    // Trigger Cross-Ray at (3,3)
    const crossBoard = makeEmptyPatternBoard();
    setTile(crossBoard, 3, 2, 'gold');
    setTile(crossBoard, 3, 3, 'gold', 'cross');
    setTile(crossBoard, 3, 4, 'gold');

    const res = resolveMatchesOnBoard(crossBoard, [], DEFAULT_BONUSES, 1);
    expect(res.triggeredCross).toBe(true);
    for (let i = 0; i < BOARD_SIZE; i += 1) {
      expect(crossBoard[3][i].tile).toBeNull();
      expect(crossBoard[i][3].tile).toBeNull();
    }
  });

  it('adds scaled time when an Hourglass tile is matched', () => {
    const board = makeEmptyPatternBoard();
    setTile(board, 1, 1, 'emerald');
    setTile(board, 1, 2, 'emerald', 'hourglass');
    setTile(board, 1, 3, 'emerald');

    const res = resolveMatchesOnBoard(
      board,
      [],
      { ...DEFAULT_BONUSES, hourglass: 3 },
      1
    );
    expect(res.triggeredHourglass).toBe(true);
    expect(res.timeAddedSec).toBe(12);
  });

  it('activates all 8 Demon Spirit Totems safely and refills boards with valid moves', () => {
    for (const totemId of SECTOR13_TOTEM_IDS) {
      const board = createGateBoard(SECTOR13_GATES[2], DEFAULT_BONUSES);
      const res = activateTotemOnBoard(board, totemId, 2, 2);
      expect(res.totemId).toBe(totemId);
      expect(res.scoreDelta).toBeGreaterThan(0);

      applyGravityAndRefill(board, 6, 10, DEFAULT_BONUSES);
      for (let r = 0; r < BOARD_SIZE; r += 1) {
        for (let c = 0; c < BOARD_SIZE; c += 1) {
          const cell = board[r][c];
          if (cell.playable && cell.stoneHp === 0) {
            expect(cell.tile).not.toBeNull();
          }
        }
      }
    }

    const endless = createEndlessBoard(3, DEFAULT_BONUSES);
    shuffleBoard(endless, 2, Math.random, true);
    expect(findValidMoves(endless).length).toBeGreaterThan(0);
  });
});

describe('Sector 13 Match-3 Server Persistence & Auth API', () => {
  it('enforces authentication, gate unlock progression, star upgrade budget, totem equipping, and e-ball rewards', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);

    // 1. Unauthenticated requests must be rejected with 401
    const unauthRes = await request(app).get('/api/v1/minigames/sector13/campaign');
    expect(unauthRes.status).toBe(401);

    // 2. Register a player
    const agent = request.agent(app);
    const reg = await agent
      .post('/api/v1/auth/register')
      .send({ username: 'aman_player', password: 'password123' });
    await agent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(reg.status).toBe(201);

    // 3. Initial campaign state: Gate 1 unlocked, po_kong lvl 1 equipped
    const initRes = await agent.get('/api/v1/minigames/sector13/campaign');
    expect(initRes.status).toBe(200);
    expect(initRes.body.unlocked_gate).toBe(1);
    expect(initRes.body.totem_levels.po_kong).toBe(1);
    expect(initRes.body.totem_levels.xiao_fung).toBe(0);
    expect(initRes.body.equipped_totems).toEqual(['po_kong']);
    expect(initRes.body.available_stars).toBe(0);

    const makeVerifiedSession = async (
      targetScore: number,
      elapsedMs = 45_000
    ): Promise<string> => {
      resetMiniGameRateLimitsForDb(db);
      const sRes = await agent.post('/api/v1/minigames/sector13_match3/sessions').send({});
      expect(sRes.status).toBe(201);
      const token = sRes.body.session_token as string;
      const startedAt = Date.now() - elapsedMs;
      db.prepare('UPDATE minigame_sessions SET started_at_ms = ? WHERE token = ?').run(
        startedAt,
        token
      );
      const row = db
        .prepare('SELECT user_id FROM minigame_sessions WHERE token = ?')
        .get(token) as { user_id: number };
      const steps = [
        [Math.floor(elapsedMs * 0.25), Math.floor(targetScore * 0.3)],
        [Math.floor(elapsedMs * 0.55), Math.floor(targetScore * 0.62)],
        [Math.floor(elapsedMs * 0.85), Math.floor(targetScore * 0.88)],
      ] as const;
      for (const [offsetMs, cpScore] of steps) {
        db.prepare(
          `INSERT INTO minigame_session_checkpoints (session_token, user_id, game_id, score, events_count, received_at_ms)
           VALUES (?, ?, 'sector13_match3', ?, ?, ?)`
        ).run(token, row.user_id, cpScore, 10, startedAt + offsetMs);
      }
      return token;
    };

    // 4. Attempting to submit victory for locked Gate 2 must fail (403)
    const lockedToken = await makeVerifiedSession(18000, 45_000);
    const lockedRes = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      gate_id: 2,
      victory: true,
      stars: 3,
      score: 18000,
      session_token: lockedToken,
    });
    expect(lockedRes.status).toBe(403);

    // 5. Completing Gate 1 with a verified session unlocks Gate 2 + xiao_fung totem + grants 3 Spirit Stars
    const gate1Token = await makeVerifiedSession(14500, 45_000);
    const winGate1 = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      gate_id: 1,
      victory: true,
      stars: 3,
      score: 14500,
      session_token: gate1Token,
    });
    expect(winGate1.status).toBe(200);
    expect(winGate1.body.unlocked_gate).toBe(2);
    expect(winGate1.body.totem_levels.xiao_fung).toBe(1);
    expect(winGate1.body.available_stars).toBe(3);
    expect(winGate1.body.gates['1'].stars).toBe(3);

    // Replaying the same session token must fail (409)
    const replayGate1 = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      gate_id: 1,
      victory: true,
      stars: 3,
      score: 14500,
      session_token: gate1Token,
    });
    expect(replayGate1.status).toBe(409);

    // 6. Equip both unlocked totems (po_kong + xiao_fung)
    const equipRes = await agent.put('/api/v1/minigames/sector13/equip-totems').send({
      totem_ids: ['po_kong', 'xiao_fung'],
    });
    expect(equipRes.status).toBe(200);
    expect(equipRes.body.equipped_totems).toEqual(['po_kong', 'xiao_fung']);

    // Equipping a locked totem (shendu) must fail (400)
    const badEquip = await agent.put('/api/v1/minigames/sector13/equip-totems').send({
      totem_ids: ['po_kong', 'shendu'],
    });
    expect(badEquip.status).toBe(400);

    // 7. Upgrade hourglass bonus (costs 2 stars -> leaves 1 star)
    const upgRes = await agent.post('/api/v1/minigames/sector13/upgrade').send({
      kind: 'bonus',
      id: 'hourglass',
    });
    expect(upgRes.status).toBe(200);
    expect(upgRes.body.bonus_levels.hourglass).toBe(2);
    expect(upgRes.body.available_stars).toBe(1);

    // Trying to upgrade again with insufficient stars (needs 3, has 1) must fail (400)
    const badUpg = await agent.post('/api/v1/minigames/sector13/upgrade').send({
      kind: 'bonus',
      id: 'hourglass',
    });
    expect(badUpg.status).toBe(400);

    // 8. Record Endless Mode best wave & score with verified session
    const endlessToken = await makeVerifiedSession(21500, 60_000);
    const endlessRes = await agent.post('/api/v1/minigames/sector13/endless-result').send({
      wave: 4,
      score: 21500,
      session_token: endlessToken,
    });
    expect(endlessRes.status).toBe(200);
    expect(endlessRes.body.endless_best_wave).toBe(4);
    expect(endlessRes.body.endless_best_score).toBe(21500);

    // 9. Standard club mini-game session + е-баллы run reward for sector13_match3
    const s13Token = await makeVerifiedSession(6000, 45_000);
    const runRes = await agent.post('/api/v1/minigames/sector13_match3/runs').send({
      session_token: s13Token,
      score: 6000,
      duration_ms: 45000,
    });
    expect(runRes.status).toBe(201);
    expect(runRes.body.coins_awarded).toBe(5);
    expect(runRes.body.best_score).toBe(6000);

    // 10. Anti-cheat: mismatched score against already-submitted run is rejected (400)
    const mismatchGate = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      gate_id: 2,
      victory: true,
      stars: 3,
      score: 18000,
      session_token: s13Token,
    });
    expect(mismatchGate.status).toBe(400);

    // 11. Anti-cheat: server derives star count strictly from score, ignoring forged client stars
    const lowScoreGate2 = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      gate_id: 2,
      victory: true,
      stars: 3, // client tries to forge 3 stars for a 6000 score (Gate 2 star2Score = 9500)
      score: 6000,
      session_token: s13Token,
    });
    expect(lowScoreGate2.status).toBe(200);
    expect(lowScoreGate2.body.gates['2'].stars).toBe(1);

    // 12. Anti-cheat: missing session_token and impossibly fast victories are rejected
    const missingTokenRes = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      gate_id: 1,
      victory: true,
      stars: 3,
      score: 15000,
    });
    expect(missingTokenRes.status).toBe(400);

    const tooFastToken = await makeVerifiedSession(14000, 3_000);
    const tooFastRes = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      gate_id: 1,
      victory: true,
      stars: 3,
      score: 14000,
      session_token: tooFastToken,
    });
    expect(tooFastRes.status).toBe(400);
  });

  it('requires one-time news post agreement acceptance and disables premium_active by default for new premium accounts', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);

    const adminAgent = request.agent(app);
    const adminReg = await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'news_boss', password: 'password123' })
      .expect(201);
    expect(adminReg.body.news_post_terms_accepted).toBe(false);

    const premAgent = request.agent(app);
    const premReg = await premAgent
      .post('/api/v1/auth/register-premium')
      .send({ username: 'fresh_vip', password: 'password123' })
      .expect(201);
    await premAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(premReg.body.role).toBe('premium');
    expect(premReg.body.premium_active).toBe(false);
    expect(premReg.body.news_post_terms_accepted).toBe(false);

    // Accepting the humorous news post agreement persists on the server
    const unauthAccept = await request(app).post('/api/v1/me/accept-news-terms');
    expect(unauthAccept.status).toBe(401);

    const acceptedRes = await premAgent.post('/api/v1/me/accept-news-terms').expect(200);
    expect(acceptedRes.body.news_post_terms_accepted).toBe(true);

    const meAfter = await premAgent.get('/api/v1/me').expect(200);
    expect(meAfter.body.news_post_terms_accepted).toBe(true);
  });
});
