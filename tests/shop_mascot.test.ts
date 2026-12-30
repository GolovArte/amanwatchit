import { describe, expect, it } from 'vitest';
import {
  computeShopCardPerchAnchor,
  isHighlightedShopItem,
  pickCraftReactionLines,
  pickInventorySelectLine,
  pickNextShopCardId,
  pickPurchaseCelebrationLines,
  pickPurchaseModalLines,
  pickSellModalLines,
  pickSellReactionLines,
  pickShopClickLine,
  pickShopHoverWhisper,
  pickTradeNotaryLines,
  type ShopItemSummaryForMascot,
  type ShopMascotTab,
} from '../src/features/shop/shopMascotLogic';
import { MASCOT_SIT_SEAT_DROP_RATIO } from '../src/features/mascot/mascotTypes';

const BASE_ITEM: ShopItemSummaryForMascot = {
  id: 'item-1',
  name: 'Золотой кубок',
  price: 100,
  category: 'collectible',
  daily_passive_bonus: 0,
  wall_mountable: false,
  max_per_user: null,
  stock_remaining: null,
  stackable: true,
  max_reached: false,
  stock_sold_out: false,
};

describe('shopMascotLogic', () => {
  describe('isHighlightedShopItem', () => {
    it('flags passive income, low stock, unique, and high-price items', () => {
      expect(isHighlightedShopItem({ ...BASE_ITEM, daily_passive_bonus: 5 })).toBe(true);
      expect(isHighlightedShopItem({ ...BASE_ITEM, stock_remaining: 3 })).toBe(true);
      expect(isHighlightedShopItem({ ...BASE_ITEM, stock_remaining: 5 })).toBe(true);
      expect(isHighlightedShopItem({ ...BASE_ITEM, stock_remaining: 6 })).toBe(false);
      expect(isHighlightedShopItem({ ...BASE_ITEM, max_per_user: 1 })).toBe(true);
      expect(isHighlightedShopItem({ ...BASE_ITEM, price: 200 })).toBe(true);
      expect(isHighlightedShopItem({ ...BASE_ITEM, price: 199 })).toBe(false);
    });

    it('excludes sold-out or max-reached items even if otherwise rare', () => {
      expect(
        isHighlightedShopItem({
          ...BASE_ITEM,
          daily_passive_bonus: 25,
          stock_sold_out: true,
        })
      ).toBe(false);
      expect(
        isHighlightedShopItem({
          ...BASE_ITEM,
          price: 500,
          max_reached: true,
        })
      ).toBe(false);
    });
  });

  describe('computeShopCardPerchAnchor', () => {
    const container = { left: 100, top: 200, width: 800, height: 600 };

    it('anchors on right/left top edges with seat drop and facing direction', () => {
      const card = { left: 260, top: 320, width: 240, height: 300 };
      const rightAnchor = computeShopCardPerchAnchor(card, container, 64, 'right');
      expect(rightAnchor).toEqual({
        x: Math.round(160 + 240 * 0.75),
        y: Math.round(120 + Math.round(64 * MASCOT_SIT_SEAT_DROP_RATIO)),
        facingLeft: false,
      });

      const leftAnchor = computeShopCardPerchAnchor(card, container, 64, 'left');
      expect(leftAnchor).toEqual({
        x: Math.round(160 + 240 * 0.25),
        y: Math.round(120 + Math.round(64 * MASCOT_SIT_SEAT_DROP_RATIO)),
        facingLeft: true,
      });
    });

    it('clamps horizontal padding and minimum top offset near container edges', () => {
      const nearTopLeft = { left: 95, top: 195, width: 40, height: 100 };
      const anchor = computeShopCardPerchAnchor(nearTopLeft, container, 70, 'left');
      const expectedPadX = Math.max(26, 70 * 0.42);
      expect(anchor.x).toBe(Math.round(expectedPadX));
      expect(anchor.y).toBe(Math.round(70 * 0.65));

      const nearRight = { left: 880, top: 400, width: 80, height: 100 };
      const rightEdge = computeShopCardPerchAnchor(nearRight, container, 70, 'right');
      expect(rightEdge.x).toBe(Math.round(container.width - expectedPadX));
    });
  });

  describe('pickNextShopCardId', () => {
    it('returns null for empty list and handles single item', () => {
      expect(pickNextShopCardId([], null)).toBeNull();
      expect(pickNextShopCardId(['a'], 'a', [], 0.5)).toBe('a');
    });

    it('prefers highlighted items when random01 < 0.65 and avoids repeating currentId', () => {
      const all = ['a', 'b', 'c', 'd'];
      const highlighted = ['a', 'c'];
      expect(pickNextShopCardId(all, 'a', highlighted, 0.2)).toBe('c');
      expect(pickNextShopCardId(all, 'b', highlighted, 0.1)).toBe('a');
      expect(pickNextShopCardId(all, 'b', highlighted, 0.5)).toBe('c');
    });

    it('picks from all other items when random01 >= 0.65', () => {
      const all = ['a', 'b', 'c'];
      const picked = pickNextShopCardId(all, 'b', ['a'], 0.9);
      expect(picked).toBe('c');
      expect(picked).not.toBe('b');
    });
  });

  describe('pickShopHoverWhisper', () => {
    it('warns via Ugolyok when sold out or max reached', () => {
      const soldOut = pickShopHoverWhisper({ ...BASE_ITEM, stock_sold_out: true }, 999);
      expect(soldOut?.who).toBe('ugolyok');
      expect(soldOut?.mood).toBe('warn');

      const maxReached = pickShopHoverWhisper({ ...BASE_ITEM, max_reached: true }, 999);
      expect(maxReached?.who).toBe('ugolyok');
      expect(maxReached?.mood).toBe('warn');
      expect(maxReached?.text).toContain('Лимит');
    });

    it('warns with exact shortage via Ugolyok when balance is insufficient', () => {
      const res = pickShopHoverWhisper({ ...BASE_ITEM, price: 250 }, 100);
      expect(res?.who).toBe('ugolyok');
      expect(res?.mood).toBe('warn');
      expect(res?.text).toContain('150');
    });

    it('praises passive income via Ugolyok', () => {
      const res = pickShopHoverWhisper({ ...BASE_ITEM, daily_passive_bonus: 12 }, 500);
      expect(res?.who).toBe('ugolyok');
      expect(res?.mood).toBe('approve');
      expect(res?.text).toContain('+12');
    });

    it('cheers cosmetics, wall-mountable items, and low-stock items via Snezhok', () => {
      const cosmetic = pickShopHoverWhisper(
        { ...BASE_ITEM, category: 'cosmetic', name: 'Огненная рамка' },
        500
      );
      expect(cosmetic?.who).toBe('snezhok');
      expect(cosmetic?.mood).toBe('cheer');
      expect(cosmetic?.text).toContain('Огненная рамка');

      const wall = pickShopHoverWhisper(
        { ...BASE_ITEM, category: 'consumable', wall_mountable: true },
        500
      );
      expect(wall?.who).toBe('snezhok');
      expect(wall?.text).toContain('Берлог');

      const rare = pickShopHoverWhisper(
        { ...BASE_ITEM, category: 'consumable', stock_remaining: 2 },
        500
      );
      expect(rare?.who).toBe('snezhok');
      expect(rare?.text).toContain('2');
    });

    it('approves collectibles via Ugolyok and returns null for plain consumables', () => {
      const coll = pickShopHoverWhisper(BASE_ITEM, 500);
      expect(coll?.who).toBe('ugolyok');
      expect(coll?.mood).toBe('approve');

      const plain = pickShopHoverWhisper({ ...BASE_ITEM, category: 'consumable' }, 500);
      expect(plain).toBeNull();
    });
  });

  describe('contextual quip generators', () => {
    it('generates purchase celebration lines for passive, expensive, and normal items', () => {
      const passive = pickPurchaseCelebrationLines('Фонтан', 150, 8);
      expect(passive.ugolyok).toContain('+8');
      expect(passive.snezhok).toContain('Фонтан');

      const big = pickPurchaseCelebrationLines('Корона', 500, 0);
      expect(big.ugolyok).toContain('500');

      const normal = pickPurchaseCelebrationLines('Значок', 50, 0);
      expect(normal.ugolyok).toContain('Значок');
      expect(normal.snezhok).toContain('Значок');
    });

    it('generates sell reaction and modal lines', () => {
      const soldMulti = pickSellReactionLines('Монета', 3, 90);
      expect(soldMulti.snezhok).toContain('×3');
      expect(soldMulti.ugolyok).toContain('+90');

      const modal = pickSellModalLines('Клинок', 120);
      expect(modal.snezhok).toContain('Клинок');
      expect(modal.ugolyok).toContain('+120');
    });

    it('generates purchase modal lines for affordable and unaffordable states', () => {
      const ok = pickPurchaseModalLines('Плащ', 80, true);
      expect(ok.snezhok).toContain('Плащ');
      expect(ok.ugolyok).toContain('80');

      const broke = pickPurchaseModalLines('Плащ', 800, false);
      expect(broke.snezhok).toContain('не хватает');
      expect(broke.ugolyok).toContain('замке');
    });

    it('generates inventory inspection lines for other users and own categories', () => {
      expect(pickInventorySelectLine('Трофей', 'collectible', 0, true, 'alex')).toContain('alex');
      expect(pickInventorySelectLine('Монетница', 'collectible', 10, false)).toContain('+10');
      expect(pickInventorySelectLine('Скин', 'cosmetic', 0, false)).toContain('мини-игр');
      expect(pickInventorySelectLine('Статуэтка', 'collectible', 0, false)).toContain('крафта');
      expect(pickInventorySelectLine('Зелье', 'consumable', 0, false)).toContain('Зелье');
    });

    it('generates craft lines across all bench and ceremony states', () => {
      const states = [
        'idle',
        'material_added',
        'recipe_ready',
        'no_match',
        'ceremony_flying',
        'ceremony_reveal',
      ] as const;
      for (const state of states) {
        const res = pickCraftReactionLines(state, 'Амулет');
        expect(res.snezhok.length).toBeGreaterThan(5);
        expect(res.ugolyok.length).toBeGreaterThan(5);
      }
      expect(pickCraftReactionLines('recipe_ready', 'Амулет').ugolyok).toContain('Амулет');
      expect(pickCraftReactionLines('ceremony_reveal', 'Амулет').snezhok).toContain('Амулет');
    });

    it('generates trade notary lines across all trade states', () => {
      expect(
        pickTradeNotaryLines('created', { partner: 'katya', isGift: true }).snezhok
      ).toContain('подарок');
      expect(
        pickTradeNotaryLines('created', { partner: 'katya', isGift: false }).ugolyok
      ).toContain('katya');
      expect(pickTradeNotaryLines('accepted', { partner: 'ivan' }).snezhok).toContain('ivan');
      expect(pickTradeNotaryLines('rejected').ugolyok.length).toBeGreaterThan(5);
      expect(pickTradeNotaryLines('cancelled').snezhok.length).toBeGreaterThan(5);
      expect(pickTradeNotaryLines('idle_incoming', { count: 4 }).snezhok).toContain('4');
      expect(pickTradeNotaryLines('idle_outgoing').ugolyok.length).toBeGreaterThan(5);
      expect(pickTradeNotaryLines('idle_empty').snezhok.length).toBeGreaterThan(5);
    });

    it('returns non-empty click quips for both characters on every shop tab', () => {
      const tabs: ShopMascotTab[] = ['shop', 'inventory', 'crafts', 'trades', 'admin'];
      for (const tab of tabs) {
        expect(pickShopClickLine('ugolyok', tab).length).toBeGreaterThan(5);
        expect(pickShopClickLine('snezhok', tab).length).toBeGreaterThan(5);
      }
    });
  });
});
