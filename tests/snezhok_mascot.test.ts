import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';
import {
  MASCOT_ANIMATION_FPS,
  MASCOT_BUTTON_PRESS_VARIANTS,
  MASCOT_ROPE_LEAN_PALM_OFFSET_X_RATIO,
  MASCOT_SIT_SEAT_DROP_RATIO,
  MASCOT_SPEED_SCALE,
  MASCOT_SPRITE_URLS,
  NEWS_MASCOT_TIMINGS_MS,
  computeAuctionRopeGeometry,
  computeCardSeatedCoords,
  computeNewsMascotGutterX,
  computeParabolicArcPoint,
  computeRopeDescentPoint,
  computeRunFrameIndex,
  getCardSeatFacingLeft,
  getMascotDisplaySizePx,
  getMultiplierReactionKind,
  getNewsMascotDisplaySizePx,
  pickCardEdgeSeatRatio,
  pickLastCatalogCardAnchor,
  pickNextButtonPressVariant,
  pickNextVisibleCardAnchor,
  quantizeMsTo24Fps,
  scaleMascotDurationMs,
  type VisibleCardCandidate,
} from '../src/features/mascot/mascotTypes.ts';
import {
  sampleMascotAnimFrame,
  sampleNewsMascotFrame,
} from '../src/features/mascot/mascotAnimator.ts';
import type { LuckyMultiplier } from '../src/types/index.ts';

function createStubTmdbClient(): TmdbClient {
  return {
    isConfigured: () => false,
    searchMulti: async () => [],
    fetchTitleDetails: async () => {
      throw new Error('TMDB not configured in test');
    },
  } as unknown as TmdbClient;
}

function createStubIgdbClient(): IgdbClient {
  return {
    isConfigured: () => false,
    searchGames: async () => [],
    fetchGameDetails: async () => {
      throw new Error('IGDB not configured in test');
    },
  } as unknown as IgdbClient;
}

describe('Маскот Снежок: 24 FPS покадровая анимация, посадка на карточке, руки и рулетка', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('использует только собственные кадры маскота (без ассетов Элдории) и замедление на 50% при 24 FPS', () => {
    expect(MASCOT_ANIMATION_FPS).toBe(24);
    expect(MASCOT_SPEED_SCALE).toBe(0.5);
    expect(scaleMascotDurationMs(460)).toBe(920);
    expect(scaleMascotDurationMs(215)).toBe(430);

    const urls = Object.values(MASCOT_SPRITE_URLS);
    expect(urls.length).toBeGreaterThanOrEqual(17);
    for (const url of urls) {
      expect(url.startsWith('/assets/mascot/')).toBe(true);
      expect(url.includes('/assets/npcs/')).toBe(false);
    }

    expect(quantizeMsTo24Fps(0)).toBe(0);
    expect(quantizeMsTo24Fps(41)).toBe(0);
    expect(quantizeMsTo24Fps(42)).toBeCloseTo(1000 / 24, 3);
    expect(quantizeMsTo24Fps(1000)).toBeCloseTo(1000, 3);
  });

  it('сажает Снежок вплотную на верхний край карточки и разворачивает направо справа / налево слева', () => {
    const cardRect = { left: 100, right: 360, top: 200, width: 260 };
    const spriteSizePx = 92;

    const rightRatio = pickCardEdgeSeatRatio('right', 0.5);
    expect(rightRatio).toBeGreaterThanOrEqual(0.75);
    expect(getCardSeatFacingLeft(rightRatio)).toBe(false);

    const rightSeated = computeCardSeatedCoords(cardRect, rightRatio, spriteSizePx);
    expect(rightSeated.facingLeft).toBe(false);
    expect(rightSeated.x).toBeGreaterThan(cardRect.left + cardRect.width * 0.65);
    expect(rightSeated.y).toBe(cardRect.top + Math.round(spriteSizePx * MASCOT_SIT_SEAT_DROP_RATIO));

    const leftRatio = pickCardEdgeSeatRatio('left', 0.5);
    expect(leftRatio).toBeLessThanOrEqual(0.25);
    expect(getCardSeatFacingLeft(leftRatio)).toBe(true);

    const leftSeated = computeCardSeatedCoords(cardRect, leftRatio, spriteSizePx);
    expect(leftSeated.facingLeft).toBe(true);
    expect(leftSeated.x).toBeLessThan(cardRect.left + cardRect.width * 0.35);
    expect(leftSeated.y).toBe(cardRect.top + Math.round(spriteSizePx * MASCOT_SIT_SEAT_DROP_RATIO));
  });

  it('чередует 4 вариации нажатия кнопок (включая 3 ручные) и увеличивает Снежок во время рулетки в 2+ раза', () => {
    for (const prev of MASCOT_BUTTON_PRESS_VARIANTS) {
      const next = pickNextButtonPressVariant(prev, 0.3);
      expect(next).not.toBe(prev);
      expect(MASCOT_BUTTON_PRESS_VARIANTS).toContain(next);
    }

    // Verify desktop & mobile roulette hero enlargement (>= 2x card size)
    const cardDesktop = getMascotDisplaySizePx('perched_card', null, true);
    const rouletteDesktop = getMascotDisplaySizePx('roulette_run', null, true);
    const signDesktop = getMascotDisplaySizePx('roulette_outcome', 'sign_4', true);
    expect(rouletteDesktop).toBeGreaterThanOrEqual(cardDesktop * 2);
    expect(signDesktop).toBeGreaterThan(rouletteDesktop);

    const cardMobile = getMascotDisplaySizePx('perched_card', null, false);
    const rouletteMobile = getMascotDisplaySizePx('roulette_run', null, false);
    expect(rouletteMobile).toBeGreaterThanOrEqual(cardMobile * 1.9);
  });

  it('генерирует плавные покадровые состояния 24 FPS для сидения, нажатий руками и всех реакций рулетки', () => {
    const baseInput = {
      steppedNowMs: (10 * 1000) / 24,
      isJumping: false,
      jumpProgress: 0,
      jumpTiltDeg: 0,
      buttonPressVariant: 'double_hand' as const,
      stompHoldProgress: -1,
      clickBounceProgress: -1,
      luckyPerkProgress: -1,
      stridePhase: 0,
      rouletteSpeed: 0,
      outcomeKind: null,
      outcomeElapsedMs: 0,
      reducedMotion: false,
    };

    const sitOpen = sampleMascotAnimFrame({ ...baseInput, phase: 'perched_card' });
    const sitWink = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'perched_card',
      steppedNowMs: (64 * 1000) / 24,
    });
    expect(sitOpen.pose).toBe('sit_b');
    expect(sitWink.pose).toBe('sit_a');
    expect(sitOpen.seatAnchorRatio).toBe(0.64);
    expect(sitOpen.sitLegSwingDeg).not.toBe(0);

    // Varied hand button-press animations
    const twoHand = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'button_press',
      buttonPressVariant: 'double_hand',
      stompHoldProgress: 0.5,
    });
    const oneHand = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'button_press',
      buttonPressVariant: 'one_hand',
      stompHoldProgress: 0.5,
    });
    const fistBonk = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'button_press',
      buttonPressVariant: 'fist_bonk',
      stompHoldProgress: 0.45,
    });
    expect(twoHand.pose).toBe('press_double_hand');
    expect(oneHand.pose).toBe('press_one_hand');
    expect(fistBonk.pose).toBe('press_fist_bonk');

    // Pitfall x0 drops deep into the enlarged pit after hang-time
    const pitFall = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'roulette_outcome',
      outcomeKind: 'pitfall_0',
      outcomeElapsedMs: 1400,
    });
    expect(pitFall.pose).toBe('fall_panic');
    expect(pitFall.bodyOffsetY).toBeGreaterThan(150);

    // Jackpot x4 cheer alternates sign_a <-> sign_b
    const signGround = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'roulette_outcome',
      steppedNowMs: (2 * 1000) / 24,
      outcomeKind: 'sign_4',
      outcomeElapsedMs: 600,
    });
    const signHop = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'roulette_outcome',
      steppedNowMs: (12 * 1000) / 24,
      outcomeKind: 'sign_4',
      outcomeElapsedMs: 1000,
    });
    expect(signGround.pose).toBe('sign_a');
    expect(signHop.pose).toBe('sign_b');
  });

  it('рассчитывает параболическую дугу, выбор карточек, 7 множителей и кадры бега', () => {
    const start = computeParabolicArcPoint(100, 300, 400, 260, 0, 80);
    const mid = computeParabolicArcPoint(100, 300, 400, 260, 0.5, 80);
    const end = computeParabolicArcPoint(100, 300, 400, 260, 1, 80);
    expect(start.x).toBeCloseTo(100, 3);
    expect(end.x).toBeCloseTo(400, 3);
    expect(mid.y).toBeLessThanOrEqual(200);

    const cards: VisibleCardCandidate[] = [
      { id: 'card-a', top: 140, bottom: 420, left: 20, right: 260, width: 240, height: 280 },
      { id: 'card-b', top: 140, bottom: 420, left: 280, right: 520, width: 240, height: 280 },
    ];
    expect(pickNextVisibleCardAnchor(cards, 1280, 800, 'card-a', true)?.id).toBe('card-b');

    const expected: Record<LuckyMultiplier, string> = {
      0: 'pitfall_0',
      0.5: 'stumble_05',
      0.75: 'slip_075',
      1: 'calm_1',
      2: 'hop_2',
      3: 'sign_3',
      4: 'sign_4',
    };
    for (const [multStr, reaction] of Object.entries(expected)) {
      expect(getMultiplierReactionKind(Number(multStr) as LuckyMultiplier)).toBe(reaction);
    }

    expect(computeRunFrameIndex(0)).toBe(0);
    expect(computeRunFrameIndex(3.1)).toBe(3);
    expect(computeRunFrameIndex(4.0)).toBe(0);
  });

  it('управляет глобальными переключателями маскота для ПК и телефонов только от имени администратора', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'mascot_admin', password: 'StrongPassword123!' })
      .expect(201);

    await userAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'mascot_user', password: 'ReaderPassword123!' })
      .expect(201);
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const initialRes = await userAgent.get('/api/v1/settings/appearance').expect(200);
    expect(initialRes.body.mascot_desktop_enabled).toBe(true);
    expect(initialRes.body.mascot_mobile_enabled).toBe(true);

    await userAgent
      .patch('/api/v1/settings/appearance')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ mascot_mobile_enabled: false })
      .expect(403);

    const mobileOffRes = await adminAgent
      .patch('/api/v1/settings/appearance')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ mascot_mobile_enabled: false })
      .expect(200);
    expect(mobileOffRes.body.mascot_desktop_enabled).toBe(true);
    expect(mobileOffRes.body.mascot_mobile_enabled).toBe(false);
  });

  it('рассчитывает середину правого отступа и 4-актную 24 FPS анимацию Снежка на ленте новостей', () => {
    // Size parity with Lucky Roulette run
    expect(getNewsMascotDisplaySizePx(true)).toBe(getMascotDisplaySizePx('roulette_run', null, true));
    expect(getNewsMascotDisplaySizePx(false)).toBe(getMascotDisplaySizePx('roulette_run', null, false));

    // Exact midpoint between posts right edge (1104) and screen right edge (1440) -> 1272
    const desktopStopX = computeNewsMascotGutterX(1104, 1440, 184);
    expect(desktopStopX).toBe(1272);

    // Narrow mobile screen clamps cleanly inside viewport right edge without clipping off-screen
    const mobileStopX = computeNewsMascotGutterX(374, 390, 138);
    expect(mobileStopX).toBeLessThan(390);
    expect(mobileStopX).toBeGreaterThan(200);

    // Act 1: Walk in right-to-left with broom
    const walkStart = sampleNewsMascotFrame(200, false);
    expect(walkStart.phase).toBe('walk_in');
    expect(walkStart.walkProgress).toBeGreaterThan(0);
    expect(walkStart.walkProgress).toBeLessThan(1);
    expect(['broom_walk_1', 'broom_walk_2', 'broom_walk_3']).toContain(walkStart.frame.pose);

    // Act 2: Sweeping dust (forward stroke emits dust trigger, backswing resets trigger)
    const sweepPush = sampleNewsMascotFrame(NEWS_MASCOT_TIMINGS_MS.walkInMs + 220, false);
    expect(sweepPush.phase).toBe('sweeping');
    expect(sweepPush.walkProgress).toBe(1);
    expect(sweepPush.frame.pose).toBe('sweep_1');
    expect(sweepPush.sweepStrokeIndex).toBe(0);

    const sweepBack = sampleNewsMascotFrame(NEWS_MASCOT_TIMINGS_MS.walkInMs + 600, false);
    expect(sweepBack.phase).toBe('sweeping');
    expect(sweepBack.frame.pose).toBe('sweep_2');
    expect(sweepBack.sweepStrokeIndex).toBe(-1);

    // Act 3: Stops sweeping and raises head toward post
    const noticeMs = NEWS_MASCOT_TIMINGS_MS.walkInMs + NEWS_MASCOT_TIMINGS_MS.sweepDurationMs + 350;
    const noticeSample = sampleNewsMascotFrame(noticeMs, false);
    expect(noticeSample.phase).toBe('notice_turn');
    expect(noticeSample.frame.pose).toBe('gaze_normal');

    // Act 4: Wide-eyed amazed shock pop -> holds staring at post indefinitely
    const shockStartMs =
      NEWS_MASCOT_TIMINGS_MS.walkInMs +
      NEWS_MASCOT_TIMINGS_MS.sweepDurationMs +
      NEWS_MASCOT_TIMINGS_MS.noticeTurnMs +
      160;
    const shockPop = sampleNewsMascotFrame(shockStartMs, false);
    expect(shockPop.phase).toBe('amazed_stare');
    expect(shockPop.shockPopActive).toBe(true);
    expect(shockPop.frame.pose).toBe('gaze_shock');

    const longStare = sampleNewsMascotFrame(60_000, false);
    expect(longStare.phase).toBe('amazed_stare');
    expect(longStare.shockPopActive).toBe(false);
    expect(longStare.frame.pose).toBe('gaze_shock');
    expect(longStare.walkProgress).toBe(1);
  });

  it('спускает Снежок по верёвке с самого последнего тайтла к области выше кнопки «Запустить» и опирает её правой рукой на верёвку', () => {
    const cards: VisibleCardCandidate[] = [
      { id: 'row1-left', top: 100, bottom: 320, left: 40, right: 300, width: 260, height: 220 },
      { id: 'row1-right', top: 100, bottom: 320, left: 320, right: 580, width: 260, height: 220 },
      { id: 'row2-left', top: 340, bottom: 560, left: 40, right: 300, width: 260, height: 220 },
      { id: 'row2-last', top: 340, bottom: 560, left: 320, right: 580, width: 260, height: 220 },
    ];
    const lastCard = pickLastCatalogCardAnchor(cards);
    expect(lastCard?.id).toBe('row2-last');

    const launchBtn = { left: 420, right: 610, top: 760, bottom: 804, width: 190 };
    const geom = computeAuctionRopeGeometry(lastCard!, launchBtn, 1280, 92, true);

    // Rope starts cleanly on the bottom border of the very last catalog card
    expect(geom.ropeTopY).toBe(lastCard!.bottom - 1);
    expect(geom.ropeTopX).toBeGreaterThanOrEqual(lastCard!.left);
    expect(geom.ropeTopX).toBeLessThanOrEqual(lastCard!.right);

    // Snezhok stands to the RIGHT of the "Запустить" button, resting her outstretched RIGHT palm onto its top-right edge!
    expect(geom.leanX).toBe(launchBtn.right + Math.round(92 * MASCOT_ROPE_LEAN_PALM_OFFSET_X_RATIO));
    expect(geom.palmContactX).toBeCloseTo(launchBtn.right, 0);
    expect(geom.palmContactY).toBeCloseTo(launchBtn.top + 2, 0);
    // Rope hangs down into the area above the button during descent
    expect(geom.ropeBottomY).toBeLessThan(launchBtn.top);
    expect(geom.descentEndY).toBeLessThan(launchBtn.top);

    // Smooth rope descent starts near top card & glides down to descentEnd above the button
    const startPt = computeRopeDescentPoint(
      geom.ropeTopX,
      geom.ropeTopY,
      geom.descentEndX,
      geom.descentEndY,
      0,
      92
    );
    const midPt = computeRopeDescentPoint(
      geom.ropeTopX,
      geom.ropeTopY,
      geom.descentEndX,
      geom.descentEndY,
      0.5,
      92
    );
    const endPt = computeRopeDescentPoint(
      geom.ropeTopX,
      geom.ropeTopY,
      geom.descentEndX,
      geom.descentEndY,
      1,
      92
    );
    expect(midPt.y).toBeGreaterThan(startPt.y);
    expect(endPt.y).toBeCloseTo(geom.descentEndY, 2);
    expect(endPt.x).toBeCloseTo(geom.descentEndX, 2);

    // Animator samples crisp 24 FPS rappelling & right-hand rope leaning frames
    const baseInput = {
      steppedNowMs: (10 * 1000) / 24,
      isJumping: false,
      jumpProgress: 0,
      jumpTiltDeg: 0,
      buttonPressVariant: 'double_hand' as const,
      stompHoldProgress: -1,
      clickBounceProgress: -1,
      luckyPerkProgress: -1,
      stridePhase: 0,
      rouletteSpeed: 0,
      outcomeKind: null,
      outcomeElapsedMs: 0,
      reducedMotion: false,
    };

    const descendFrame = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'rope_descend',
      ropeDescentProgress: 0.45,
      ropeTiltDeg: 2.5,
    });
    expect(descendFrame.pose).toBe('press_double_hand');

    const leanOpen = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'auction_rope_lean',
    });
    const leanWink = sampleMascotAnimFrame({
      ...baseInput,
      phase: 'auction_rope_lean',
      steppedNowMs: (72 * 1000) / 24,
    });
    expect(leanOpen.pose).toBe('lean_b');
    expect(leanWink.pose).toBe('lean_a');
    expect(leanOpen.bodyRotateDeg).toBeLessThan(0);
  });
});

