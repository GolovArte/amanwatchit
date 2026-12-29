import crypto from 'crypto';
import type { AppDatabase } from '../../db/database.ts';
import { AppError } from '../../core/errors.ts';
import {
  CASTLE_MATERIAL_IDS,
  CASTLE_MATERIAL_META,
  formatCastleDurationLabel,
  getCastleRoomBlueprint,
  isCastleBuildableRoomId,
} from '../../../src/idleRpg/castleConstruction.ts';
import {
  RUNIC_SLOT_SYMBOLS,
} from '../../../src/idleRpg/castleSlots.ts';
import {
  chooseSnezhokDiceRerollIndices,
  compareDicePokerHands,
  evaluateDicePokerHand,
} from '../../../src/idleRpg/castleDicePoker.ts';
import type {
  BlackjackCardDTO,
  BlackjackOutcome,
  BlackjackRank,
  BlackjackSuit,
  CastleBlackjackAction,
  CastleBlackjackHandDTO,
  CastleBlackjackResponseDTO,
  CastleDicePokerResponseDTO,
  CastleDicePokerRoundDTO,
  CastleSlotsResponseDTO,
  CastleSlotsSpinDTO,
  DicePokerDieValue,
  DicePokerOutcome,
  DicePokerPhase,
  IdleRpgStateDTO,
  RunicSlotOutcome,
  RunicSlotSymbolId,
} from '../../../src/types/idleRpg.ts';
import type { NyQuestClueDTO } from '../../../src/types/nyQuest.ts';
import { awardEldoriaBigWinClueInTx } from '../nyQuestService.ts';
import { requireCharacterCreated, requireNotSleeping } from './settings.ts';
import {
  type HeroRow,
  parseLog,
  appendLog,
  ensureHeroExists,
} from './core.ts';
import { settleIdleTicksInTx } from './combatEngine.ts';
import {
  getOrCreateCastleMaterialsStock,
  finalizeCompletedCastleRooms,
} from './castleState.ts';
import { buildStateDto } from './stateBuilder.ts';

// ============================================================================
// CASTLE GAMBLING — SERVER-AUTHORITATIVE BLACKJACK VS. CROUPIER "СНЕЖОК"
// ============================================================================

const CASTLE_BLACKJACK_MIN_BET = 10;
const CASTLE_BLACKJACK_MAX_BET = 5000;
const BLACKJACK_SUITS: readonly BlackjackSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const BLACKJACK_RANKS: readonly BlackjackRank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

interface ServerBlackjackSession {
  shoe: BlackjackCardDTO[];
  handId: string | null;
  status: 'idle' | 'player_turn' | 'resolved';
  bet: number;
  playerCards: BlackjackCardDTO[];
  dealerCards: BlackjackCardDTO[];
  outcome: BlackjackOutcome;
  payout: number;
  netDelta: number;
  handsPlayed: number;
  handsWon: number;
  netSessionGold: number;
  cardSeq: number;
}

const CASTLE_BLACKJACK_RESHUFFLE_THRESHOLD = 130;

function buildShuffledBlackjackShoe(decks = 6, startSeq = 1): {
  cards: BlackjackCardDTO[];
  nextSeq: number;
} {
  const cards: BlackjackCardDTO[] = [];
  let seq = startSeq;
  for (let d = 0; d < decks; d += 1) {
    for (const suit of BLACKJACK_SUITS) {
      for (const rank of BLACKJACK_RANKS) {
        cards.push({ id: `bj_${seq}`, suit, rank });
        seq += 1;
      }
    }
  }
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = cards[i];
    cards[i] = cards[j];
    cards[j] = tmp;
  }
  return { cards, nextSeq: seq };
}

function createFreshBlackjackSession(): ServerBlackjackSession {
  const built = buildShuffledBlackjackShoe(6, 1);
  return {
    shoe: built.cards,
    handId: null,
    status: 'idle',
    bet: 0,
    playerCards: [],
    dealerCards: [],
    outcome: null,
    payout: 0,
    netDelta: 0,
    handsPlayed: 0,
    handsWon: 0,
    netSessionGold: 0,
    cardSeq: built.nextSeq,
  };
}

function loadBlackjackSessionInTx(db: AppDatabase, userId: number): ServerBlackjackSession {
  const row = db
    .prepare(
      `SELECT state_json FROM idle_rpg_castle_sessions WHERE user_id = ? AND game_type = 'blackjack'`
    )
    .get(userId) as { state_json: string } | undefined;

  if (row?.state_json) {
    try {
      const parsed = JSON.parse(row.state_json) as Partial<ServerBlackjackSession>;
      if (parsed && Array.isArray(parsed.shoe)) {
        const builtFallback = parsed.shoe.length === 0 ? buildShuffledBlackjackShoe(6, 1) : null;
        return {
          shoe: builtFallback ? builtFallback.cards : parsed.shoe,
          handId: typeof parsed.handId === 'string' ? parsed.handId : null,
          status:
            parsed.status === 'player_turn' || parsed.status === 'resolved' ? parsed.status : 'idle',
          bet: Number.isFinite(parsed.bet) ? Math.max(0, Math.floor(parsed.bet!)) : 0,
          playerCards: Array.isArray(parsed.playerCards) ? parsed.playerCards : [],
          dealerCards: Array.isArray(parsed.dealerCards) ? parsed.dealerCards : [],
          outcome: parsed.outcome ?? null,
          payout: Number.isFinite(parsed.payout) ? Math.max(0, Math.floor(parsed.payout!)) : 0,
          netDelta: Number.isFinite(parsed.netDelta) ? Math.floor(parsed.netDelta!) : 0,
          handsPlayed: Number.isFinite(parsed.handsPlayed) ? Math.max(0, Math.floor(parsed.handsPlayed!)) : 0,
          handsWon: Number.isFinite(parsed.handsWon) ? Math.max(0, Math.floor(parsed.handsWon!)) : 0,
          netSessionGold: Number.isFinite(parsed.netSessionGold) ? Math.floor(parsed.netSessionGold!) : 0,
          cardSeq: Number.isFinite(parsed.cardSeq)
            ? Math.max(1, Math.floor(parsed.cardSeq!))
            : builtFallback?.nextSeq ?? 1,
        };
      }
    } catch {
      // Fallback to fresh session if persisted JSON is malformed
    }
  }
  return createFreshBlackjackSession();
}

function saveBlackjackSessionInTx(
  db: AppDatabase,
  userId: number,
  session: ServerBlackjackSession,
  nowMs: number
): void {
  db.prepare(
    `INSERT INTO idle_rpg_castle_sessions (user_id, game_type, state_json, updated_at)
     VALUES (?, 'blackjack', ?, ?)
     ON CONFLICT(user_id, game_type) DO UPDATE SET
       state_json = excluded.state_json,
       updated_at = excluded.updated_at`
  ).run(userId, JSON.stringify(session), Math.floor(nowMs));
}

function drawShoeCard(session: ServerBlackjackSession): BlackjackCardDTO {
  if (session.shoe.length < CASTLE_BLACKJACK_RESHUFFLE_THRESHOLD) {
    const rebuilt = buildShuffledBlackjackShoe(6, session.cardSeq);
    session.shoe = rebuilt.cards;
    session.cardSeq = rebuilt.nextSeq;
  }
  const card = session.shoe.pop();
  if (!card) {
    const rebuilt = buildShuffledBlackjackShoe(6, session.cardSeq);
    session.shoe = rebuilt.cards;
    session.cardSeq = rebuilt.nextSeq;
    return session.shoe.pop()!;
  }
  return card;
}

function evaluateBlackjackHand(cards: readonly BlackjackCardDTO[]): {
  total: number;
  soft: boolean;
  isNatural: boolean;
} {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 'A') {
      total += 11;
      aces += 1;
    } else if (c.rank === 'K' || c.rank === 'Q' || c.rank === 'J') {
      total += 10;
    } else {
      total += Number(c.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return {
    total,
    soft: aces > 0,
    isNatural: cards.length === 2 && total === 21,
  };
}

function toBlackjackHandDto(
  session: ServerBlackjackSession,
  heroGold: number
): CastleBlackjackHandDTO {
  const playerEval = evaluateBlackjackHand(session.playerCards);
  const hideHoleCard = session.status === 'player_turn' && session.dealerCards.length >= 2;
  const visibleDealerCards: BlackjackCardDTO[] = session.dealerCards.map((card, idx) =>
    hideHoleCard && idx === 1
      ? { id: card.id, suit: 'spades', rank: 'A', hidden: true }
      : { id: card.id, suit: card.suit, rank: card.rank, hidden: false }
  );
  const dealerEval = hideHoleCard
    ? evaluateBlackjackHand(session.dealerCards.slice(0, 1))
    : evaluateBlackjackHand(session.dealerCards);

  const isPlayerTurn = session.status === 'player_turn';
  return {
    hand_id: session.handId,
    status: session.status,
    bet: session.bet,
    player_cards: session.playerCards.map((c) => ({ ...c, hidden: false })),
    dealer_cards: visibleDealerCards,
    player_total: playerEval.total,
    player_soft: playerEval.soft,
    dealer_total: dealerEval.total,
    dealer_soft: dealerEval.soft,
    can_hit: isPlayerTurn && playerEval.total < 21,
    can_stand: isPlayerTurn,
    can_double:
      isPlayerTurn &&
      session.playerCards.length === 2 &&
      session.bet > 0 &&
      heroGold >= session.bet,
    outcome: session.outcome,
    payout: session.payout,
    net_delta: session.netDelta,
    min_bet: CASTLE_BLACKJACK_MIN_BET,
    max_bet: CASTLE_BLACKJACK_MAX_BET,
    hands_played: session.handsPlayed,
    hands_won: session.handsWon,
    net_session_gold: session.netSessionGold,
  };
}

function finalizeBlackjackRoundInTx(
  db: AppDatabase,
  userId: number,
  hero: HeroRow,
  session: ServerBlackjackSession,
  nowMs: number
): { hero: HeroRow; questClueAwarded: NyQuestClueDTO | null } {
  const playerEval = evaluateBlackjackHand(session.playerCards);
  let dealerEval = evaluateBlackjackHand(session.dealerCards);

  // If player hasn't busted and doesn't already have a settled natural blackjack, dealer draws to 17
  if (playerEval.total <= 21 && !(playerEval.isNatural && session.playerCards.length === 2)) {
    while (dealerEval.total < 17) {
      session.dealerCards.push(drawShoeCard(session));
      dealerEval = evaluateBlackjackHand(session.dealerCards);
    }
  }

  let outcome: Exclude<BlackjackOutcome, null>;
  let payout = 0;

  if (playerEval.total > 21) {
    outcome = 'bust';
    payout = 0;
  } else if (playerEval.isNatural && !dealerEval.isNatural) {
    outcome = 'blackjack';
    payout = Math.floor(session.bet * 2.5);
  } else if (dealerEval.isNatural && !playerEval.isNatural) {
    outcome = 'lose';
    payout = 0;
  } else if (dealerEval.total > 21) {
    outcome = 'dealer_bust';
    payout = session.bet * 2;
  } else if (playerEval.total > dealerEval.total) {
    outcome = 'win';
    payout = session.bet * 2;
  } else if (playerEval.total < dealerEval.total) {
    outcome = 'lose';
    payout = 0;
  } else {
    outcome = 'push';
    payout = session.bet;
  }

  const netDelta = payout - session.bet;
  session.status = 'resolved';
  session.outcome = outcome;
  session.payout = payout;
  session.netDelta = netDelta;
  session.handsPlayed += 1;
  if (outcome === 'blackjack' || outcome === 'win' || outcome === 'dealer_bust') {
    session.handsWon += 1;
  }
  session.netSessionGold += netDelta;

  let nextGold = hero.gold;
  const nowIso = new Date(nowMs).toISOString();
  if (payout > 0) {
    nextGold = hero.gold + payout;
    db.prepare(
      `UPDATE idle_rpg_heroes SET gold = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(nextGold, userId);
  }

  let questClueAwarded: NyQuestClueDTO | null = null;
  const isBigBlackjackWin =
    outcome === 'blackjack' ||
    ((outcome === 'win' || outcome === 'dealer_bust') && session.bet >= 50);
  if (isBigBlackjackWin) {
    questClueAwarded = awardEldoriaBigWinClueInTx(
      db,
      userId,
      'eldoria:blackjack',
      'Блэкджек с Угольком в Элдории'
    );
  }

  return {
    hero: {
      ...hero,
      gold: nextGold,
      updated_at: nowIso,
    },
    questClueAwarded,
  };
}

export function getCastleBlackjackState(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): CastleBlackjackResponseDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    const session = loadBlackjackSessionInTx(db, userId);
    return {
      hand: toBlackjackHandDto(session, hero.gold),
      state: buildStateDto(db, hero, nowMs, null),
    };
  });
  return tx.immediate();
}

export function dealCastleBlackjackHand(
  db: AppDatabase,
  userId: number,
  rawBet: unknown,
  nowMs = Date.now()
): CastleBlackjackResponseDTO {
  const bet = typeof rawBet === 'number' ? rawBet : Number(rawBet);
  if (
    !Number.isFinite(bet) ||
    !Number.isInteger(bet) ||
    bet < CASTLE_BLACKJACK_MIN_BET ||
    bet > CASTLE_BLACKJACK_MAX_BET
  ) {
    throw new AppError(
      400,
      `Ставка должна быть целым числом от ${CASTLE_BLACKJACK_MIN_BET} до ${CASTLE_BLACKJACK_MAX_BET} золота.`
    );
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Сыграть в блэкджек можно только в вашем замке.');
    }
    if (hero.active_combat_json) {
      throw new AppError(400, 'Завершите бой, прежде чем садиться за карточный стол.');
    }

    const session = loadBlackjackSessionInTx(db, userId);
    if (session.status === 'player_turn') {
      throw new AppError(400, 'Сначала завершите текущую раздачу.');
    }
    if (hero.gold < bet) {
      throw new AppError(400, 'Недостаточно золота для этой ставки.');
    }

    const nowIso = new Date(nowMs).toISOString();
    let updatedHero: HeroRow = {
      ...hero,
      gold: hero.gold - bet,
      updated_at: nowIso,
    };
    db.prepare(
      `UPDATE idle_rpg_heroes SET gold = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(updatedHero.gold, userId);

    session.handId = `hand_${nowMs}_${crypto.randomInt(100000)}`;
    session.status = 'player_turn';
    session.bet = bet;
    session.outcome = null;
    session.payout = 0;
    session.netDelta = -bet;
    session.playerCards = [drawShoeCard(session), drawShoeCard(session)];
    session.dealerCards = [drawShoeCard(session), drawShoeCard(session)];

    const playerEval = evaluateBlackjackHand(session.playerCards);
    const dealerEval = evaluateBlackjackHand(session.dealerCards);

    // Resolve natural 21 immediately
    let questClueAwarded: NyQuestClueDTO | null = null;
    if (playerEval.isNatural || dealerEval.isNatural) {
      const finalized = finalizeBlackjackRoundInTx(db, userId, updatedHero, session, nowMs);
      updatedHero = finalized.hero;
      questClueAwarded = finalized.questClueAwarded;
    }

    saveBlackjackSessionInTx(db, userId, session, nowMs);

    return {
      hand: toBlackjackHandDto(session, updatedHero.gold),
      state: buildStateDto(db, updatedHero, nowMs, null),
      quest_clue_awarded: questClueAwarded,
    };
  });

  return tx.immediate();
}

export function actCastleBlackjackHand(
  db: AppDatabase,
  userId: number,
  rawAction: unknown,
  nowMs = Date.now()
): CastleBlackjackResponseDTO {
  if (rawAction !== 'hit' && rawAction !== 'stand' && rawAction !== 'double') {
    throw new AppError(400, 'Неизвестное действие за карточным столом.');
  }
  const action: CastleBlackjackAction = rawAction;

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Карточный стол доступен только в вашем замке.');
    }

    const session = loadBlackjackSessionInTx(db, userId);
    if (session.status !== 'player_turn') {
      throw new AppError(400, 'Сейчас нет активной раздачи — сделайте ставку.');
    }

    let updatedHero = hero;
    let questClueAwarded: NyQuestClueDTO | null = null;

    if (action === 'hit') {
      session.playerCards.push(drawShoeCard(session));
      const evalNow = evaluateBlackjackHand(session.playerCards);
      if (evalNow.total >= 21) {
        const finalized = finalizeBlackjackRoundInTx(db, userId, updatedHero, session, nowMs);
        updatedHero = finalized.hero;
        questClueAwarded = finalized.questClueAwarded;
      }
    } else if (action === 'double') {
      if (session.playerCards.length !== 2) {
        throw new AppError(400, 'Удвоить ставку можно только при первых двух картах.');
      }
      if (updatedHero.gold < session.bet) {
        throw new AppError(400, 'Недостаточно золота для удвоения ставки.');
      }
      const extraBet = session.bet;
      updatedHero = {
        ...updatedHero,
        gold: updatedHero.gold - extraBet,
        updated_at: new Date(nowMs).toISOString(),
      };
      db.prepare(
        `UPDATE idle_rpg_heroes SET gold = ?, updated_at = datetime('now') WHERE user_id = ?`
      ).run(updatedHero.gold, userId);
      session.bet += extraBet;
      session.netDelta = -session.bet;
      session.playerCards.push(drawShoeCard(session));
      const finalized = finalizeBlackjackRoundInTx(db, userId, updatedHero, session, nowMs);
      updatedHero = finalized.hero;
      questClueAwarded = finalized.questClueAwarded;
    } else {
      const finalized = finalizeBlackjackRoundInTx(db, userId, updatedHero, session, nowMs);
      updatedHero = finalized.hero;
      questClueAwarded = finalized.questClueAwarded;
    }

    saveBlackjackSessionInTx(db, userId, session, nowMs);

    return {
      hand: toBlackjackHandDto(session, updatedHero.gold),
      state: buildStateDto(db, updatedHero, nowMs, null),
      quest_clue_awarded: questClueAwarded,
    };
  });

  return tx.immediate();
}

// ============================================================================
// CASTLE GAMBLING — DWARVEN RUNIC SLOT MACHINE ("РУНИЧЕСКИЙ АВТОМАТ")
// ============================================================================

const CASTLE_SLOTS_MIN_BET = 10;
const CASTLE_SLOTS_MAX_BET = 1000;

interface ServerSlotsSession {
  spinId: string | null;
  reels: [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId];
  bet: number;
  outcome: RunicSlotOutcome;
  comboLabel: string | null;
  multiplier: number;
  payout: number;
  netDelta: number;
  spinsPlayed: number;
  spinsWon: number;
  biggestWin: number;
  netSessionGold: number;
  updatedAtMs: number;
}

const RUNIC_SLOT_VALID_SYMBOLS = new Set<RunicSlotSymbolId>(
  RUNIC_SLOT_SYMBOLS.map((s) => s.id)
);
const RUNIC_SLOT_TOTAL_WEIGHT = RUNIC_SLOT_SYMBOLS.reduce((sum, s) => sum + s.weight, 0);

function createDefaultSlotsSession(nowMs: number): ServerSlotsSession {
  return {
    spinId: null,
    reels: ['sword', 'chest', 'potion'],
    bet: 0,
    outcome: null,
    comboLabel: null,
    multiplier: 0,
    payout: 0,
    netDelta: 0,
    spinsPlayed: 0,
    spinsWon: 0,
    biggestWin: 0,
    netSessionGold: 0,
    updatedAtMs: nowMs,
  };
}

function loadSlotsSessionInTx(
  db: AppDatabase,
  userId: number,
  nowMs: number
): ServerSlotsSession {
  const row = db
    .prepare(
      `SELECT state_json FROM idle_rpg_castle_sessions WHERE user_id = ? AND game_type = 'slots'`
    )
    .get(userId) as { state_json: string } | undefined;

  if (row?.state_json) {
    try {
      const parsed = JSON.parse(row.state_json) as Partial<ServerSlotsSession>;
      if (parsed && typeof parsed === 'object') {
        const reels: [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId] =
          Array.isArray(parsed.reels) &&
          parsed.reels.length === 3 &&
          parsed.reels.every((sym) => RUNIC_SLOT_VALID_SYMBOLS.has(sym as RunicSlotSymbolId))
            ? (parsed.reels as [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId])
            : ['sword', 'chest', 'potion'];
        return {
          spinId: typeof parsed.spinId === 'string' ? parsed.spinId : null,
          reels,
          bet: Number.isFinite(parsed.bet) ? Math.max(0, Math.floor(parsed.bet!)) : 0,
          outcome: parsed.outcome ?? null,
          comboLabel: typeof parsed.comboLabel === 'string' ? parsed.comboLabel : null,
          multiplier: Number.isFinite(parsed.multiplier) ? Number(parsed.multiplier) : 0,
          payout: Number.isFinite(parsed.payout) ? Math.max(0, Math.floor(parsed.payout!)) : 0,
          netDelta: Number.isFinite(parsed.netDelta) ? Math.floor(parsed.netDelta!) : 0,
          spinsPlayed: Number.isFinite(parsed.spinsPlayed)
            ? Math.max(0, Math.floor(parsed.spinsPlayed!))
            : 0,
          spinsWon: Number.isFinite(parsed.spinsWon)
            ? Math.max(0, Math.floor(parsed.spinsWon!))
            : 0,
          biggestWin: Number.isFinite(parsed.biggestWin)
            ? Math.max(0, Math.floor(parsed.biggestWin!))
            : 0,
          netSessionGold: Number.isFinite(parsed.netSessionGold)
            ? Math.floor(parsed.netSessionGold!)
            : 0,
          updatedAtMs: Number.isFinite(parsed.updatedAtMs) ? Math.floor(parsed.updatedAtMs!) : nowMs,
        };
      }
    } catch {
      // Fallback to default session
    }
  }
  return createDefaultSlotsSession(nowMs);
}

function saveSlotsSessionInTx(
  db: AppDatabase,
  userId: number,
  session: ServerSlotsSession,
  nowMs: number
): void {
  db.prepare(
    `INSERT INTO idle_rpg_castle_sessions (user_id, game_type, state_json, updated_at)
     VALUES (?, 'slots', ?, ?)
     ON CONFLICT(user_id, game_type) DO UPDATE SET
       state_json = excluded.state_json,
       updated_at = excluded.updated_at`
  ).run(userId, JSON.stringify(session), Math.floor(nowMs));
}

function rollRunicSlotSymbol(): RunicSlotSymbolId {
  const roll = crypto.randomInt(RUNIC_SLOT_TOTAL_WEIGHT);
  let cursor = 0;
  for (const sym of RUNIC_SLOT_SYMBOLS) {
    cursor += sym.weight;
    if (roll < cursor) {
      return sym.id;
    }
  }
  return 'sword';
}

function evaluateRunicSlotSpin(
  reels: [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId]
): {
  outcome: Exclude<RunicSlotOutcome, null>;
  comboLabel: string;
  multiplier: number;
} {
  const counts: Record<RunicSlotSymbolId, number> = {
    rune: 0,
    chest: 0,
    potion: 0,
    sword: 0,
    skull: 0,
  };
  for (const sym of reels) {
    counts[sym] += 1;
  }

  if (counts.rune === 3) {
    return { outcome: 'jackpot', comboLabel: 'ДЖЕКПОТ · ТРИ РУНЫ КУЗНИ', multiplier: 35 };
  }
  if (counts.chest === 3) {
    return { outcome: 'jackpot', comboLabel: 'СОКРОВИЩНИЦА · ТРИ СУНДУКА', multiplier: 15 };
  }
  if (counts.potion === 3) {
    return { outcome: 'big_win', comboLabel: 'ЭЛИКСИР УДАЧИ · ТРИ ЗЕЛЬЯ', multiplier: 8 };
  }
  if (counts.sword === 3) {
    return { outcome: 'big_win', comboLabel: 'КЛИНКИ ГНОМОВ · ТРИ МЕЧА', multiplier: 6 };
  }
  if (counts.skull === 3) {
    return { outcome: 'skull_curse', comboLabel: 'ПРОКЛЯТИЕ · ТРИ ЧЕРЕПА', multiplier: 0 };
  }
  if (counts.skull === 2) {
    return { outcome: 'skull_curse', comboLabel: 'СГЛАЗ · ДВА ЧЕРЕПА', multiplier: 0 };
  }

  // A single skull disrupts partial matches
  if (counts.skull === 0) {
    if (counts.rune === 2) {
      return { outcome: 'win', comboLabel: 'Две Руны Кузни', multiplier: 3.5 };
    }
    if (counts.chest === 2) {
      return { outcome: 'win', comboLabel: 'Два Сундука сокровищ', multiplier: 2.5 };
    }
    if (counts.potion === 2) {
      return { outcome: 'small_win', comboLabel: 'Два Эликсира', multiplier: 1.6 };
    }
    if (counts.sword === 2) {
      return { outcome: 'small_win', comboLabel: 'Два Клинка', multiplier: 1.4 };
    }
    if (counts.rune === 1) {
      return { outcome: 'small_win', comboLabel: 'Искра Руны Кузни', multiplier: 1.2 };
    }
  } else {
    return { outcome: 'lose', comboLabel: 'Череп сбил комбинацию', multiplier: 0 };
  }

  return { outcome: 'lose', comboLabel: 'Без совпадений', multiplier: 0 };
}

function toSlotsSpinDto(session: ServerSlotsSession): CastleSlotsSpinDTO {
  return {
    spin_id: session.spinId,
    reels: [...session.reels] as [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId],
    bet: session.bet,
    outcome: session.outcome,
    combo_label: session.comboLabel,
    multiplier: session.multiplier,
    payout: session.payout,
    net_delta: session.netDelta,
    min_bet: CASTLE_SLOTS_MIN_BET,
    max_bet: CASTLE_SLOTS_MAX_BET,
    spins_played: session.spinsPlayed,
    spins_won: session.spinsWon,
    biggest_win: session.biggestWin,
    net_session_gold: session.netSessionGold,
  };
}

export function getCastleSlotsState(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): CastleSlotsResponseDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    const session = loadSlotsSessionInTx(db, userId, nowMs);
    return {
      spin: toSlotsSpinDto(session),
      state: buildStateDto(db, hero, nowMs, null),
    };
  });
  return tx.immediate();
}

export function spinCastleSlots(
  db: AppDatabase,
  userId: number,
  rawBet: unknown,
  nowMs = Date.now()
): CastleSlotsResponseDTO {
  const parsedBet = Number(rawBet);
  if (
    !Number.isInteger(parsedBet) ||
    parsedBet < CASTLE_SLOTS_MIN_BET ||
    parsedBet > CASTLE_SLOTS_MAX_BET
  ) {
    throw new AppError(
      400,
      `Ставка в Руническом автомате должна быть целым числом от ${CASTLE_SLOTS_MIN_BET} до ${CASTLE_SLOTS_MAX_BET} золота.`
    );
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Крутить Рунический автомат можно только в вашем замке.');
    }
    if (hero.active_combat_json) {
      throw new AppError(400, 'Нельзя играть в Рунический автомат во время активного боя.');
    }
    if (hero.gold < parsedBet) {
      throw new AppError(400, 'Недостаточно золота для этой ставки.');
    }

    const nextSession = loadSlotsSessionInTx(db, userId, nowMs);
    const reels: [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId] = [
      rollRunicSlotSymbol(),
      rollRunicSlotSymbol(),
      rollRunicSlotSymbol(),
    ];
    const evalResult = evaluateRunicSlotSpin(reels);
    const payout = Math.round(parsedBet * evalResult.multiplier);
    const netDelta = payout - parsedBet;
    const nextGold = Math.max(0, hero.gold + netDelta);

    nextSession.spinId = `slot_${nowMs}_${crypto.randomInt(1000, 9999)}`;
    nextSession.reels = reels;
    nextSession.bet = parsedBet;
    nextSession.outcome = evalResult.outcome;
    nextSession.comboLabel = evalResult.comboLabel;
    nextSession.multiplier = evalResult.multiplier;
    nextSession.payout = payout;
    nextSession.netDelta = netDelta;
    nextSession.spinsPlayed += 1;
    if (payout > 0) {
      nextSession.spinsWon += 1;
    }
    if (payout > nextSession.biggestWin) {
      nextSession.biggestWin = payout;
    }
    nextSession.netSessionGold += netDelta;
    nextSession.updatedAtMs = nowMs;

    let nextLogsJson = hero.log_json;
    if (evalResult.outcome === 'jackpot') {
      const logs = appendLog(
        parseLog(hero.log_json),
        'loot',
        `Рунический автомат: ${evalResult.comboLabel} (×${evalResult.multiplier})! Выигрыш +${payout} золота.`
      );
      nextLogsJson = JSON.stringify(logs);
    } else if (evalResult.outcome === 'big_win') {
      const logs = appendLog(
        parseLog(hero.log_json),
        'loot',
        `Рунический автомат: ${evalResult.comboLabel} (×${evalResult.multiplier})! Выигрыш +${payout} золота.`
      );
      nextLogsJson = JSON.stringify(logs);
    }

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET gold = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nextGold, nextLogsJson, userId);

    const updatedHero: HeroRow = {
      ...hero,
      gold: nextGold,
      log_json: nextLogsJson,
      updated_at: new Date(nowMs).toISOString(),
    };

    saveSlotsSessionInTx(db, userId, nextSession, nowMs);

    const isBigSlotsWin =
      evalResult.outcome === 'jackpot' ||
      evalResult.outcome === 'big_win' ||
      (evalResult.outcome === 'win' && payout >= 120);
    const questClueAwarded = isBigSlotsWin
      ? awardEldoriaBigWinClueInTx(
          db,
          userId,
          'eldoria:slots',
          'Рунический автомат Уголька в Элдории'
        )
      : null;

    return {
      spin: toSlotsSpinDto(nextSession),
      state: buildStateDto(db, updatedHero, nowMs, null),
      quest_clue_awarded: questClueAwarded,
    };
  });

  return tx.immediate();
}

// ============================================================================
// CASTLE GAMBLING — WITCHER-STYLE DICE POKER ("ПОКЕР НА КОСТЯХ") VS. СНЕЖОК
// ============================================================================

const CASTLE_DICE_POKER_MIN_BET = 10;
const CASTLE_DICE_POKER_MAX_BET = 2000;

interface ServerDicePokerSession {
  roundId: string | null;
  phase: DicePokerPhase;
  bet: number;
  playerDice: DicePokerDieValue[];
  snezhokDice: DicePokerDieValue[];
  playerRerolledIndices: number[];
  snezhokRerolledIndices: number[];
  outcome: DicePokerOutcome;
  multiplier: number;
  payout: number;
  netDelta: number;
  roundsPlayed: number;
  roundsWon: number;
  netSessionGold: number;
}

function createFreshDicePokerSession(): ServerDicePokerSession {
  return {
    roundId: null,
    phase: 'idle',
    bet: 0,
    playerDice: [],
    snezhokDice: [],
    playerRerolledIndices: [],
    snezhokRerolledIndices: [],
    outcome: null,
    multiplier: 0,
    payout: 0,
    netDelta: 0,
    roundsPlayed: 0,
    roundsWon: 0,
    netSessionGold: 0,
  };
}

function loadDicePokerSessionInTx(db: AppDatabase, userId: number): ServerDicePokerSession {
  const row = db
    .prepare(
      `SELECT state_json FROM idle_rpg_castle_sessions WHERE user_id = ? AND game_type = 'dice_poker'`
    )
    .get(userId) as { state_json: string } | undefined;

  if (row?.state_json) {
    try {
      const parsed = JSON.parse(row.state_json) as Partial<ServerDicePokerSession>;
      if (parsed && typeof parsed === 'object') {
        return {
          roundId: typeof parsed.roundId === 'string' ? parsed.roundId : null,
          phase:
            parsed.phase === 'player_reroll' || parsed.phase === 'resolved'
              ? parsed.phase
              : 'idle',
          bet: Number.isFinite(parsed.bet) ? Math.max(0, Math.floor(parsed.bet!)) : 0,
          playerDice: Array.isArray(parsed.playerDice) ? parsed.playerDice : [],
          snezhokDice: Array.isArray(parsed.snezhokDice) ? parsed.snezhokDice : [],
          playerRerolledIndices: Array.isArray(parsed.playerRerolledIndices)
            ? parsed.playerRerolledIndices
            : [],
          snezhokRerolledIndices: Array.isArray(parsed.snezhokRerolledIndices)
            ? parsed.snezhokRerolledIndices
            : [],
          outcome: parsed.outcome ?? null,
          multiplier: Number.isFinite(parsed.multiplier) ? Number(parsed.multiplier) : 0,
          payout: Number.isFinite(parsed.payout) ? Math.max(0, Math.floor(parsed.payout!)) : 0,
          netDelta: Number.isFinite(parsed.netDelta) ? Math.floor(parsed.netDelta!) : 0,
          roundsPlayed: Number.isFinite(parsed.roundsPlayed)
            ? Math.max(0, Math.floor(parsed.roundsPlayed!))
            : 0,
          roundsWon: Number.isFinite(parsed.roundsWon)
            ? Math.max(0, Math.floor(parsed.roundsWon!))
            : 0,
          netSessionGold: Number.isFinite(parsed.netSessionGold)
            ? Math.floor(parsed.netSessionGold!)
            : 0,
        };
      }
    } catch {
      // Fallback to fresh session
    }
  }
  return createFreshDicePokerSession();
}

function saveDicePokerSessionInTx(
  db: AppDatabase,
  userId: number,
  session: ServerDicePokerSession,
  nowMs: number
): void {
  db.prepare(
    `INSERT INTO idle_rpg_castle_sessions (user_id, game_type, state_json, updated_at)
     VALUES (?, 'dice_poker', ?, ?)
     ON CONFLICT(user_id, game_type) DO UPDATE SET
       state_json = excluded.state_json,
       updated_at = excluded.updated_at`
  ).run(userId, JSON.stringify(session), Math.floor(nowMs));
}

function rollSingleDie(): DicePokerDieValue {
  return (1 + crypto.randomInt(6)) as DicePokerDieValue;
}

function rollFiveDice(): DicePokerDieValue[] {
  return [
    rollSingleDie(),
    rollSingleDie(),
    rollSingleDie(),
    rollSingleDie(),
    rollSingleDie(),
  ];
}

function toDicePokerRoundDto(session: ServerDicePokerSession): CastleDicePokerRoundDTO {
  return {
    round_id: session.roundId,
    phase: session.phase,
    bet: session.bet,
    player_dice: [...session.playerDice],
    snezhok_dice: [...session.snezhokDice],
    player_hand:
      session.playerDice.length === 5 ? evaluateDicePokerHand(session.playerDice) : null,
    snezhok_hand:
      session.snezhokDice.length === 5 ? evaluateDicePokerHand(session.snezhokDice) : null,
    player_rerolled_indices: [...session.playerRerolledIndices],
    snezhok_rerolled_indices: [...session.snezhokRerolledIndices],
    outcome: session.outcome,
    multiplier: session.multiplier,
    payout: session.payout,
    net_delta: session.netDelta,
    min_bet: CASTLE_DICE_POKER_MIN_BET,
    max_bet: CASTLE_DICE_POKER_MAX_BET,
    rounds_played: session.roundsPlayed,
    rounds_won: session.roundsWon,
    net_session_gold: session.netSessionGold,
  };
}

export function getCastleDicePokerState(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): CastleDicePokerResponseDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    const session = loadDicePokerSessionInTx(db, userId);
    return {
      round: toDicePokerRoundDto(session),
      state: buildStateDto(db, hero, nowMs, null),
    };
  });
  return tx.immediate();
}

export function startCastleDicePokerRound(
  db: AppDatabase,
  userId: number,
  rawBet: unknown,
  nowMs = Date.now()
): CastleDicePokerResponseDTO {
  const parsedBet = Number(rawBet);
  if (
    !Number.isInteger(parsedBet) ||
    parsedBet < CASTLE_DICE_POKER_MIN_BET ||
    parsedBet > CASTLE_DICE_POKER_MAX_BET
  ) {
    throw new AppError(
      400,
      `Ставка в Покере на костях должна быть целым числом от ${CASTLE_DICE_POKER_MIN_BET} до ${CASTLE_DICE_POKER_MAX_BET} золота.`
    );
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Сыграть в Покер на костях можно только в вашем замке.');
    }
    if (hero.active_combat_json) {
      throw new AppError(400, 'Нельзя играть в Покер на костях во время активного боя.');
    }

    const session = loadDicePokerSessionInTx(db, userId);
    if (session.phase === 'player_reroll') {
      throw new AppError(400, 'Сначала завершите текущий раунд — сделайте второй бросок или оставьте кости.');
    }
    if (hero.gold < parsedBet) {
      throw new AppError(400, 'Недостаточно золота для этой ставки.');
    }

    const nextGold = hero.gold - parsedBet;
    db.prepare(
      `UPDATE idle_rpg_heroes SET gold = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(nextGold, userId);

    const updatedHero: HeroRow = {
      ...hero,
      gold: nextGold,
      updated_at: new Date(nowMs).toISOString(),
    };

    session.roundId = `dice_${nowMs}_${crypto.randomInt(1000, 9999)}`;
    session.phase = 'player_reroll';
    session.bet = parsedBet;
    session.playerDice = rollFiveDice();
    session.snezhokDice = rollFiveDice();
    session.playerRerolledIndices = [0, 1, 2, 3, 4];
    session.snezhokRerolledIndices = [0, 1, 2, 3, 4];
    session.outcome = null;
    session.multiplier = 0;
    session.payout = 0;
    session.netDelta = -parsedBet;

    saveDicePokerSessionInTx(db, userId, session, nowMs);

    return {
      round: toDicePokerRoundDto(session),
      state: buildStateDto(db, updatedHero, nowMs, null),
    };
  });

  return tx.immediate();
}

export function rerollCastleDicePokerRound(
  db: AppDatabase,
  userId: number,
  rawRerollIndices: unknown,
  nowMs = Date.now(),
  rawHost?: unknown
): CastleDicePokerResponseDTO {
  const uniqueIndices = new Set<number>();
  if (Array.isArray(rawRerollIndices)) {
    for (const item of rawRerollIndices) {
      const idx = Number(item);
      if (!Number.isInteger(idx) || idx < 0 || idx > 4) {
        throw new AppError(400, 'Укажите корректные номера костей для переброса (от 0 до 4).');
      }
      uniqueIndices.add(idx);
    }
  } else if (rawRerollIndices !== undefined && rawRerollIndices !== null) {
    throw new AppError(400, 'Некорректный список костей для переброса.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Стол для Покера на костях доступен только в вашем замке.');
    }
    if (hero.active_combat_json) {
      throw new AppError(400, 'Нельзя играть в Покер на костях во время активного боя.');
    }

    const session = loadDicePokerSessionInTx(db, userId);
    if (session.phase !== 'player_reroll' || session.playerDice.length !== 5 || session.snezhokDice.length !== 5) {
      throw new AppError(400, 'Нет активного раунда — сначала сделайте ставку и первый бросок.');
    }

    const playerRerollList = Array.from(uniqueIndices).sort((a, b) => a - b);
    for (const idx of playerRerollList) {
      session.playerDice[idx] = rollSingleDie();
    }

    const playerFinalHand = evaluateDicePokerHand(session.playerDice);
    const snezhokRerollList = chooseSnezhokDiceRerollIndices(session.snezhokDice, playerFinalHand);
    for (const idx of snezhokRerollList) {
      session.snezhokDice[idx] = rollSingleDie();
    }

    const snezhokFinalHand = evaluateDicePokerHand(session.snezhokDice);
    const cmp = compareDicePokerHands(playerFinalHand, snezhokFinalHand);

    let outcome: Exclude<DicePokerOutcome, null>;
    let multiplier = 0;
    if (cmp > 0) {
      if (playerFinalHand.rank === 'five_of_a_kind') {
        outcome = 'poker_win';
        multiplier = 2.4;
      } else if (playerFinalHand.rank === 'four_of_a_kind') {
        outcome = 'quads_win';
        multiplier = 2.1;
      } else {
        outcome = 'win';
        multiplier = 1.85;
      }
    } else if (cmp === 0) {
      outcome = 'draw';
      multiplier = 1;
    } else {
      outcome = 'lose';
      multiplier = 0;
    }

    const payout = Math.round(session.bet * multiplier);
    const netDelta = payout - session.bet;
    const nextGold = hero.gold + payout;

    session.phase = 'resolved';
    session.playerRerolledIndices = playerRerollList;
    session.snezhokRerolledIndices = snezhokRerollList;
    session.outcome = outcome;
    session.multiplier = multiplier;
    session.payout = payout;
    session.netDelta = netDelta;
    session.roundsPlayed += 1;
    if (cmp > 0) {
      session.roundsWon += 1;
    }
    session.netSessionGold += netDelta;

    let nextLogsJson = hero.log_json;
    if (outcome === 'poker_win' || outcome === 'quads_win') {
      const hostLabel =
        rawHost === 'ugolyok'
          ? 'с Угольком'
          : rawHost === 'snezhok'
            ? 'со Снежком'
            : 'в замке';
      const logs = appendLog(
        parseLog(hero.log_json),
        'loot',
        `Покер на костях ${hostLabel}: ${playerFinalHand.label} (×${multiplier})! Выигрыш +${payout} золота.`
      );
      nextLogsJson = JSON.stringify(logs);
    }

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET gold = ?, log_json = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nextGold, nextLogsJson, userId);

    saveDicePokerSessionInTx(db, userId, session, nowMs);

    const updatedHero: HeroRow = {
      ...hero,
      gold: nextGold,
      log_json: nextLogsJson,
      updated_at: new Date(nowMs).toISOString(),
    };

    const isBigDiceWin =
      outcome === 'poker_win' ||
      outcome === 'quads_win' ||
      (outcome === 'win' && payout >= 120);
    const questClueAwarded = isBigDiceWin
      ? awardEldoriaBigWinClueInTx(
          db,
          userId,
          'eldoria:dice_poker',
          'Покер на костях с Угольком в Элдории'
        )
      : null;

    return {
      round: toDicePokerRoundDto(session),
      state: buildStateDto(db, updatedHero, nowMs, null),
      quest_clue_awarded: questClueAwarded,
    };
  });

  return tx.immediate();
}


export function startCastleRoomConstruction(
  db: AppDatabase,
  userId: number,
  rawRoomId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (!isCastleBuildableRoomId(rawRoomId)) {
    throw new AppError(400, 'Неизвестная комната замка для строительства.');
  }
  const blueprint = getCastleRoomBlueprint(rawRoomId);
  if (!blueprint) {
    throw new AppError(400, 'Неизвестная комната замка для строительства.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    if (hero.location_id !== 'player_castle') {
      throw new AppError(400, 'Начинать строительство можно только находясь в своём замке.');
    }

    const justCompleted = finalizeCompletedCastleRooms(db, userId, nowMs);
    let logs = parseLog(hero.log_json);
    for (const doneId of justCompleted) {
      const doneBp = getCastleRoomBlueprint(doneId);
      if (doneBp) {
        logs = appendLog(
          logs,
          'quest',
          `Строительство завершено! Комната «${doneBp.name}» в замке теперь открыта.`
        );
      }
    }

    const materials = getOrCreateCastleMaterialsStock(db, userId);

    const existingRows = db
      .prepare('SELECT room_id, status, completes_at_ms FROM idle_rpg_castle_rooms WHERE user_id = ?')
      .all(userId) as Array<{ room_id: string; status: string; completes_at_ms: number | null }>;

    const targetRow = existingRows.find((r) => r.room_id === blueprint.roomId);
    if (targetRow?.status === 'built') {
      throw new AppError(400, `Комната «${blueprint.name}» уже построена.`);
    }
    if (targetRow?.status === 'building') {
      throw new AppError(400, `Комната «${blueprint.name}» уже строится.`);
    }

    const otherBuilding = existingRows.find((r) => r.status === 'building');
    if (otherBuilding) {
      const otherBp = getCastleRoomBlueprint(otherBuilding.room_id);
      throw new AppError(
        400,
        otherBp
          ? `Сначала дождитесь завершения строительства комнаты «${otherBp.name}».`
          : 'Сейчас в замке уже идёт строительство другой комнаты.'
      );
    }

    if (blueprint.prerequisiteRoomId) {
      const prereqDone = existingRows.some(
        (r) => r.room_id === blueprint.prerequisiteRoomId && r.status === 'built'
      );
      if (!prereqDone) {
        const prereqBp = getCastleRoomBlueprint(blueprint.prerequisiteRoomId);
        throw new AppError(
          400,
          prereqBp
            ? `Сначала необходимо построить комнату «${prereqBp.name}».`
            : 'Не выполнены требования по предыдущей комнате.'
        );
      }
    }

    if (hero.level < blueprint.minHeroLevel) {
      throw new AppError(
        400,
        `Для строительства комнаты «${blueprint.name}» требуется ${blueprint.minHeroLevel}-й уровень героя.`
      );
    }

    if (hero.gold < blueprint.goldCost) {
      throw new AppError(
        400,
        `Недостаточно золота: нужно ${blueprint.goldCost} зол., в наличии ${hero.gold} зол.`
      );
    }

    for (const matId of CASTLE_MATERIAL_IDS) {
      const required = blueprint.materials[matId];
      if (required > 0 && materials[matId] < required) {
        const meta = CASTLE_MATERIAL_META[matId];
        throw new AppError(
          400,
          `Недостаточно ресурса «${meta.name}»: нужно ${required}, на складе замка ${materials[matId]}.`
        );
      }
    }

    const nextGold = hero.gold - blueprint.goldCost;
    const nextWood = materials.wood - blueprint.materials.wood;
    const nextMetal = materials.metal - blueprint.materials.metal;
    const nextStone = materials.stone - blueprint.materials.stone;
    const nextLuxury = materials.luxury - blueprint.materials.luxury;

    db.prepare(
      `UPDATE idle_rpg_castle_materials
       SET wood = ?, metal = ?, stone = ?, luxury = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(nextWood, nextMetal, nextStone, nextLuxury, userId);

    const startedAtMs = nowMs;
    const completesAtMs = nowMs + blueprint.buildDurationSeconds * 1000;

    db.prepare(
      `INSERT INTO idle_rpg_castle_rooms (user_id, room_id, status, started_at_ms, completes_at_ms, built_at, updated_at)
       VALUES (?, ?, 'building', ?, ?, NULL, datetime('now'))
       ON CONFLICT(user_id, room_id) DO UPDATE SET
         status = 'building',
         started_at_ms = excluded.started_at_ms,
         completes_at_ms = excluded.completes_at_ms,
         built_at = NULL,
         updated_at = datetime('now')`
    ).run(userId, blueprint.roomId, startedAtMs, completesAtMs);

    logs = appendLog(
      logs,
      'quest',
      `Начато строительство комнаты «${blueprint.name}» (${formatCastleDurationLabel(blueprint.buildDurationSeconds)}).`
    );

    const updatedHero: HeroRow = {
      ...hero,
      gold: nextGold,
      log_json: JSON.stringify(logs),
      updated_at: new Date(nowMs).toISOString(),
    };

    db.prepare(
      `UPDATE idle_rpg_heroes SET gold = ?, log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(updatedHero.gold, updatedHero.log_json, userId);

    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function syncCastleConstruction(
  db: AppDatabase,
  userId: number,
  nowMs = Date.now()
): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);

    const newlyCompleted = finalizeCompletedCastleRooms(db, userId, nowMs);
    let updatedHero = hero;

    if (newlyCompleted.length > 0) {
      let logs = parseLog(hero.log_json);
      for (const doneId of newlyCompleted) {
        const doneBp = getCastleRoomBlueprint(doneId);
        if (doneBp) {
          logs = appendLog(
            logs,
            'quest',
            `Строительство завершено! Комната «${doneBp.name}» в замке теперь открыта.`
          );
        }
      }
      updatedHero = {
        ...hero,
        log_json: JSON.stringify(logs),
        updated_at: new Date(nowMs).toISOString(),
      };
      db.prepare(
        `UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
      ).run(updatedHero.log_json, userId);
    }

    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}
