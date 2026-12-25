/**
 * Публичный фасад серверного сервиса Idle RPG (Элдория).
 * Реализация разбита по доменам в `./idleRpg/`:
 * - `settings.ts` — константы, настройки усталости, лимиты е-баллов и расчёт сна
 * - `core.ts` — базовые сущности БД, парсеры, инвентарь, отряд, награды квестов
 * - `npcMobility.ts` — перемещения/маршруты NPC, авто-принятие квестов и гости таверны
 * - `combatEngine.ts` — пошаговый движок боя и расчёт офлайн/онлайн тиков
 * - `castleState.ts` — состояние строительства замка и склада материалов
 * - `stateBuilder.ts` — сборка DTO состояния, создание героя и тик
 * - `heroActions.ts` — перемещения, арена, экипировка, отряд, торговля, отдых
 * - `quests.ts` — принятие квестов, стычки и разрешение выборов/веток
 * - `castle.ts` — блэкджек в замке и запуск/синхронизация строительства комнат
 * - `adminRewards.ts` — админское управление наградами квестов
 */

export {
  DEFAULT_IDLE_RPG_FATIGUE_SETTINGS,
  IDLE_RPG_GAME_ID,
  IDLE_RPG_MAX_BATTLE_TICKS,
  IDLE_RPG_MAX_INVENTORY_SIZE,
  IDLE_RPG_MAX_OFFLINE_TICKS,
  IDLE_RPG_MIN_BATTLE_TICKS,
  IDLE_RPG_SITE_COINS_DAILY_LIMIT,
  IDLE_RPG_TICK_INTERVAL_MS,
  MAX_ADMIN_QUEST_SITE_COINS,
  MAX_SITE_COINS_DAILY_LIMIT,
  getIdleRpgFatigueSettings,
  getIdleRpgSiteCoinsLimitSettings,
  updateIdleRpgFatigueSettings,
  updateIdleRpgSiteCoinsLimitSettings,
} from './idleRpg/settings.ts';

export {
  createIdleRpgCharacter,
  getIdleRpgState,
  tickIdleRpg,
} from './idleRpg/stateBuilder.ts';

export {
  buyNpcShopItem,
  dismissCompanion,
  enterBattleArena,
  equipCompanionItem,
  equipRpgItem,
  leaveBattleArena,
  recruitCompanion,
  relocateNpcForPlayer,
  restAtPeacefulLocation,
  sellRpgItem,
  talkToNpc,
  travelToLocation,
  unequipCompanionSlot,
  unequipRpgSlot,
  useRpgConsumable,
  wakeUpFromSleep,
} from './idleRpg/heroActions.ts';

export {
  acceptQuest,
  completeQuestSkirmish,
  resolveQuestChoice,
  startQuestSkirmish,
} from './idleRpg/quests.ts';

export {
  listIdleRpgQuestRewardsForAdmin,
  resetIdleRpgQuestRewardsForAdmin,
  updateIdleRpgQuestRewardsForAdmin,
} from './idleRpg/adminRewards.ts';

export {
  getIdleRpgPlayerDetailForAdmin,
  listIdleRpgPlayersForAdmin,
} from './idleRpg/adminPlayers.ts';

export { getTavernPatrons } from './idleRpg/npcMobility.ts';

export {
  actCastleBlackjackHand,
  dealCastleBlackjackHand,
  getCastleBlackjackState,
  getCastleDicePokerState,
  getCastleSlotsState,
  rerollCastleDicePokerRound,
  spinCastleSlots,
  startCastleDicePokerRound,
  startCastleRoomConstruction,
  syncCastleConstruction,
} from './idleRpg/castle.ts';
