import { describe, expect, it } from 'vitest';
import {
  computeMascotCharacterVisibility,
  isMascotPresenceMode,
} from '../src/features/mascot/useMascotEnabled';
import { MASCOT_SIT_SEAT_DROP_RATIO } from '../src/features/mascot/mascotTypes';
import {
  computeDenMascotSizePx,
  computeDenPaintingPerchAnchor,
  computeDenSnezhokMantelAnchor,
  computeDenUgolyokFireplaceAnchor,
  pickGuestInspectionLines,
  pickNextDenPaintingId,
  pickProfileClickLine,
  pickProfilePresenceReaction,
  pickProfileThemeReaction,
  pickRandomLine,
} from '../src/features/den/denMascotLogic';

describe('Mascot presence mode visibility', () => {
  it('validates stored presence modes strictly', () => {
    expect(isMascotPresenceMode('both')).toBe(true);
    expect(isMascotPresenceMode('snezhok')).toBe(true);
    expect(isMascotPresenceMode('ugolyok')).toBe(true);
    expect(isMascotPresenceMode('hidden')).toBe(true);
    expect(isMascotPresenceMode('invalid')).toBe(false);
    expect(isMascotPresenceMode(null)).toBe(false);
  });

  it('computes per-character visibility across all modes and respects global admin override', () => {
    expect(computeMascotCharacterVisibility(true, 'both')).toEqual({
      enabled: true,
      snezhokEnabled: true,
      ugolyokEnabled: true,
    });
    expect(computeMascotCharacterVisibility(true, 'snezhok')).toEqual({
      enabled: true,
      snezhokEnabled: true,
      ugolyokEnabled: false,
    });
    expect(computeMascotCharacterVisibility(true, 'ugolyok')).toEqual({
      enabled: true,
      snezhokEnabled: false,
      ugolyokEnabled: true,
    });
    expect(computeMascotCharacterVisibility(true, 'hidden')).toEqual({
      enabled: false,
      snezhokEnabled: false,
      ugolyokEnabled: false,
    });
    expect(computeMascotCharacterVisibility(false, 'both')).toEqual({
      enabled: false,
      snezhokEnabled: false,
      ugolyokEnabled: false,
    });
  });
});

describe('Den mascot geometry & anchor helpers', () => {
  it('scales sprite size proportionally and clamps within [58, 108]', () => {
    expect(computeDenMascotSizePx(0)).toBe(88);
    expect(computeDenMascotSizePx(400)).toBe(58);
    expect(computeDenMascotSizePx(900)).toBe(86);
    expect(computeDenMascotSizePx(1600)).toBe(108);
  });

  it('places Ugolyok and Snezhok side-by-side on the mantelpiece ledge above the fireplace', () => {
    const stageW = 1000;
    const stageH = 900;
    const baseRoomHeightPct = 60;
    const spriteSize = 90;

    const ugolyok = computeDenUgolyokFireplaceAnchor(stageW, stageH, baseRoomHeightPct, spriteSize);
    const snezhok = computeDenSnezhokMantelAnchor(stageW, stageH, baseRoomHeightPct, spriteSize);

    const expectedSeatY = stageH - 540 + 540 * 0.535;
    const expectedY = Math.round(expectedSeatY + spriteSize * MASCOT_SIT_SEAT_DROP_RATIO);

    expect(ugolyok.y).toBe(expectedY);
    expect(snezhok.y).toBe(expectedY);
    expect(snezhok.x).toBeLessThan(ugolyok.x);
    expect(ugolyok.facingLeft).toBe(true);
    expect(snezhok.facingLeft).toBe(false);
  });

  it('anchors Snezhok flush on top of a framed painting and clamps inside stage bounds', () => {
    const stageRect = { left: 100, top: 50, width: 1000, height: 600 };
    const paintingRect = { left: 300, top: 200, width: 200, height: 140 };
    const spriteSize = 90;

    const rightPerch = computeDenPaintingPerchAnchor(paintingRect, stageRect, spriteSize, 'right');
    expect(rightPerch.x).toBe(Math.round(200 + 200 * 0.76));
    expect(rightPerch.y).toBe(150 + 6 + Math.round(spriteSize * MASCOT_SIT_SEAT_DROP_RATIO));
    expect(rightPerch.facingLeft).toBe(false);

    const leftEdgePainting = { left: 95, top: 52, width: 60, height: 80 };
    const clamped = computeDenPaintingPerchAnchor(leftEdgePainting, stageRect, spriteSize, 'left');
    expect(clamped.x).toBeGreaterThanOrEqual(Math.round(spriteSize * 0.42));
    expect(clamped.y).toBeGreaterThanOrEqual(Math.round(spriteSize * 0.85));
    expect(clamped.facingLeft).toBe(true);
  });

  it('selects another painting when hopping or escaping a dragged/removed painting', () => {
    expect(pickNextDenPaintingId([], null)).toBeNull();
    expect(pickNextDenPaintingId([10], 10, 10)).toBeNull();
    expect(pickNextDenPaintingId([10, 20], 10, 10, 0.2)).toBe(20);
    expect(pickNextDenPaintingId([10, 20, 30], 20, null, 0.0)).toBe(10);
    expect(pickNextDenPaintingId([10, 20, 30], 20, null, 0.9)).toBe(30);
  });

  it('avoids repeating the immediately previous line when pool has multiple items', () => {
    const lines = ['first', 'second'];
    expect(pickRandomLine(lines, 'first', 0)).toBe('second');
    expect(pickRandomLine(lines, 'second', 0.9)).toBe('first');
    expect(pickRandomLine(['only'], 'only', 0)).toBe('only');
  });
});

describe('Den guest inspection & Profile mascot quips', () => {
  it('tailors guest inspection lines to empty walls, custom art, and collection size comparisons', () => {
    const empty = pickGuestInspectionLines('Alex', 0, 3, 0, 0);
    expect(empty.snezhok).toContain('Alex');
    expect(empty.snezhok).toContain('пустая');

    const custom = pickGuestInspectionLines('Mira', 3, 1, 2, 1);
    expect(custom.snezhok).toContain('свои картины');
    expect(custom.ugolyok).toContain('золото');

    const bigger = pickGuestInspectionLines('Bob', 5, 2, 0, 0);
    expect(bigger.snezhok).toContain('5');
    expect(bigger.ugolyok).toContain('Солидная');

    const smaller = pickGuestInspectionLines('Kai', 1, 4, 0, 0);
    expect(smaller.snezhok).toContain('больше');

    const equal = pickGuestInspectionLines('Lin', 2, 2, 0, 0);
    expect(equal.snezhok).toContain('Ровно столько же');
  });

  it('generates contextual Profile reactions for theme toggle, presence changes, and clicks', () => {
    const nyOn = pickProfileThemeReaction(true);
    const nyOff = pickProfileThemeReaction(false);
    expect(nyOn.snezhok).not.toBe(nyOff.snezhok);
    expect(nyOn.ugolyok).not.toBe(nyOff.ugolyok);

    expect(pickProfilePresenceReaction('both')?.who).toBe('snezhok');
    expect(pickProfilePresenceReaction('snezhok')?.who).toBe('snezhok');
    expect(pickProfilePresenceReaction('ugolyok')?.who).toBe('ugolyok');
    expect(pickProfilePresenceReaction('hidden')).toBeNull();

    const clickSnezhok = pickProfileClickLine('snezhok', {
      coinsBalance: 1500,
      betsCount: 4,
      hasNyBadge: true,
      isPremium: false,
      newYearEnabled: true,
    });
    expect(clickSnezhok.length).toBeGreaterThan(10);

    const clickUgolyok = pickProfileClickLine('ugolyok', {
      coinsBalance: 20,
      betsCount: 0,
      hasNyBadge: false,
      isPremium: true,
      newYearEnabled: false,
    });
    expect(clickUgolyok.length).toBeGreaterThan(10);
  });
});
