import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import {
  acceptQuest,
  actCastleBlackjackHand,
  buyNpcShopItem,
  completeQuestSkirmish,
  createIdleRpgCharacter,
  dealCastleBlackjackHand,
  dismissCompanion,
  enterBattleArena,
  equipRpgItem,
  getCastleBlackjackState,
  getCastleDicePokerState,
  getCastleSlotsState,
  getIdleRpgFatigueSettings,
  getIdleRpgSiteCoinsLimitSettings,
  getIdleRpgState,
  getTavernPatrons,
  IDLE_RPG_TICK_INTERVAL_MS,
  leaveBattleArena,
  listIdleRpgQuestRewardsForAdmin,
  recruitCompanion,
  rerollCastleDicePokerRound,
  resetIdleRpgQuestRewardsForAdmin,
  resolveQuestChoice,
  restAtPeacefulLocation,
  sellRpgItem,
  spinCastleSlots,
  startCastleDicePokerRound,
  startCastleRoomConstruction,
  startQuestSkirmish,
  syncCastleConstruction,
  talkToNpc,
  tickIdleRpg,
  travelToLocation,
  unequipRpgSlot,
  updateIdleRpgFatigueSettings,
  updateIdleRpgQuestRewardsForAdmin,
  updateIdleRpgSiteCoinsLimitSettings,
  wakeUpFromSleep,
} from '../server/services/idleRpgService.ts';
import { NEW_YEAR_GNOME_QUESTS } from '../src/idleRpg/newYearGnomeQuests.ts';
import { RPG_BATTLE_ARENAS } from '../src/idleRpg/battleArenas.ts';
import { getBackstoriesForClass } from '../src/idleRpg/characterCreation.ts';
import { getQuestById, getQuestPrerequisiteIds } from '../src/idleRpg/quests.ts';
import { RPG_NPC_MAP } from '../src/idleRpg/world.ts';
import {
  compareDicePokerHands,
  evaluateDicePokerHand,
} from '../src/idleRpg/castleDicePoker.ts';

function seedTestUser(db: AppDatabase, username: string): number {
  const res = db
    .prepare(
      `INSERT INTO users (username, password_hash, role)
       VALUES (?, 'test_hash', 'user')`
    )
    .run(username);
  return Number(res.lastInsertRowid);
}

function markQuestCompleted(db: AppDatabase, userId: number, questId: string): void {
  db.prepare(
    `INSERT INTO idle_rpg_quests (user_id, quest_id, status, stage_id, kills_done, progress_json)
     VALUES (?, ?, 'completed', 'done', 0, '{}')
     ON CONFLICT(user_id, quest_id) DO UPDATE SET status = 'completed'`
  ).run(userId, questId);
}

describe('Idle RPG — Многоэтапная проверка после декомпозиции', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('Этап 1 (Новый игрок): создание героя, пустой отряд, блокировка ранних локаций и экипировка', () => {
    db = createDatabase(':memory:');
    const userId = seedTestUser(db, 'stage1_hero');
    const now = Date.now();

    const preState = getIdleRpgState(db, userId, now);
    expect(preState.hero.character_created).toBe(false);
    expect(preState.companions).toHaveLength(0);

    const created = createIdleRpgCharacter(
      db,
      userId,
      {
        character_name: 'Арен',
        gender: 'male',
        starting_class: 'warrior',
        backstory_id: getBackstoriesForClass('warrior')[0].id,
      },
      now
    );

    expect(created.hero.character_created).toBe(true);
    expect(created.hero.level).toBe(1);
    expect(created.companions).toHaveLength(0);

    // Нельзя нанять Айрис и Маню до прохождения глав 1 и 2
    expect(() => recruitCompanion(db!, userId, 'detective_iris', now)).toThrow();
    expect(() => recruitCompanion(db!, userId, 'manya', now)).toThrow();

    // Нельзя попасть в замок и Верхний квартал раньше финала новогоднего сюжета
    expect(() => travelToLocation(db!, userId, 'player_castle', now)).toThrow();
    expect(() => travelToLocation(db!, userId, 'oakshield_upper_district', now)).toThrow();

    // Экипировка / снятие / покупка / продажа / сон и пробуждение
    const weapon = created.inventory.find((i) => i.equipped_slot === 'weapon');
    expect(weapon).toBeDefined();
    const afterUnequip = unequipRpgSlot(db, userId, 'weapon', now + 1000);
    expect(afterUnequip.inventory.find((i) => i.equipped_slot === 'weapon')).toBeUndefined();

    const afterEquip = equipRpgItem(db, userId, weapon!.instance_id, now + 2000);
    expect(afterEquip.inventory.find((i) => i.equipped_slot === 'weapon')?.instance_id).toBe(
      weapon!.instance_id
    );

    // Покупка расходника у тавернщика Брама и продажа
    const bramItemId = RPG_NPC_MAP['innkeeper_bram'].shopConsumableIds![0];
    const afterBuy = buyNpcShopItem(db, userId, 'innkeeper_bram', bramItemId, now + 3000);
    const boughtBread = afterBuy.inventory.find((i) => i.template_id === bramItemId);
    expect(boughtBread).toBeDefined();
    const afterSell = sellRpgItem(db, userId, boughtBread!.instance_id, now + 4000);
    expect(afterSell.inventory.find((i) => i.instance_id === boughtBread!.instance_id)).toBeUndefined();

    // Накопим немного усталости, уснём и проснёмся
    db.prepare(`UPDATE idle_rpg_heroes SET fatigue = 40, hp = 50 WHERE user_id = ?`).run(userId);
    const sleeping = restAtPeacefulLocation(db, userId, now + 5000);
    expect(sleeping.hero.is_sleeping).toBe(true);
    const awake = wakeUpFromSleep(db, userId, now + 60_000);
    expect(awake.hero.is_sleeping).toBe(false);
  });

  it('Этап 2 (Середина игры): боевая арена со случайным фоном, тики боя и обучающая стычка Aman', () => {
    db = createDatabase(':memory:');
    const userId = seedTestUser(db, 'stage2_hero');
    let now = Date.now();

    createIdleRpgCharacter(
      db,
      userId,
      {
        character_name: 'Лира',
        gender: 'female',
        starting_class: 'mage',
        backstory_id: getBackstoriesForClass('mage')[0].id,
      },
      now
    );

    // Пререквизиты для обучающей стычки Aman
    const tutQuest = getQuestById('aman_skirmish_tutorial')!;
    for (const prereqId of getQuestPrerequisiteIds(tutQuest)) {
      markQuestCompleted(db, userId, prereqId);
    }
    db.prepare(`UPDATE idle_rpg_heroes SET level = 5 WHERE user_id = ?`).run(userId);

    // Обучающий квест стычки у Aman
    now += 1000;
    const accepted = acceptQuest(db, userId, 'aman_skirmish_tutorial', now);
    expect(accepted.active_quests.some((q) => q.quest_id === 'aman_skirmish_tutorial')).toBe(true);

    now += 1000;
    let tutState = accepted;
    for (let step = 0; step < 10; step++) {
      const aq = tutState.active_quests.find((q) => q.quest_id === 'aman_skirmish_tutorial');
      if (!aq) break;
      const stage = tutQuest.stages[aq.stage_id];
      const choice = stage.choices[0];
      const res = resolveQuestChoice(db, userId, 'aman_skirmish_tutorial', choice.id, (now += 1000));
      tutState = res.state;
      if (choice.triggersSkirmishOnSuccess && res.skirmish_session_token) {
        // Стадия не должна перескакивать до подтверждённой победы
        const pendingAq = tutState.active_quests.find(
          (q) => q.quest_id === 'aman_skirmish_tutorial'
        );
        expect(pendingAq?.stage_id).toBe(stage.id);
        expect(pendingAq?.skirmish_completed).toBe(false);

        tutState = completeQuestSkirmish(
          db,
          userId,
          'aman_skirmish_tutorial',
          res.skirmish_session_token,
          (now += 5000)
        );
      }
      if (tutState.completed_quest_ids.includes('aman_skirmish_tutorial')) break;
    }
    expect(tutState.completed_quest_ids).toContain('aman_skirmish_tutorial');

    // Переход в Шепчущую Рощу и вход на боевую арену
    now += 1000;
    travelToLocation(db, userId, 'whispering_grove', now);
    const arenaState = enterBattleArena(db, userId, undefined, now + 1000);
    expect(arenaState.hero.in_battle_arena).toBe(true);
    expect(arenaState.hero.location_arena_id).toBeTruthy();
    expect(RPG_BATTLE_ARENAS.some((a) => a.id === arenaState.hero.location_arena_id)).toBe(true);
    expect(arenaState.active_combat).not.toBeNull();

    // Прогоняем 10 тиков боя — должны быть раунды и победы
    const ticked = tickIdleRpg(db, userId, now + 1000 + IDLE_RPG_TICK_INTERVAL_MS * 10);
    expect(ticked.idle_report?.ticks_processed).toBeGreaterThanOrEqual(5);
    expect(ticked.hero.battles_won).toBeGreaterThanOrEqual(1);

    const exited = leaveBattleArena(db, userId, now + 1000 + IDLE_RPG_TICK_INTERVAL_MS * 11);
    expect(exited.hero.in_battle_arena).toBe(false);
    expect(exited.active_combat).toBeNull();
  });

  it('Этап 3 (Новогодний сюжет 1–7): целостность 7 глав, найм Айрис/Мани, блокировка и открытие рейда в канализации', () => {
    // Проверяем целостность 7 глав из разбитых файлов
    expect(NEW_YEAR_GNOME_QUESTS).toHaveLength(7);
    expect(NEW_YEAR_GNOME_QUESTS.map((q) => q.id)).toEqual([
      'newyear_gnomes_01_silk_case',
      'newyear_gnomes_02_zark_ambush',
      'newyear_gnomes_03_stage_two_secret',
      'newyear_gnomes_04_grove_burrow',
      'newyear_gnomes_05_sewer_valmont',
      'newyear_gnomes_06_spooky_castle',
      'newyear_gnomes_07_observatory_finale',
    ]);

    db = createDatabase(':memory:');
    const userId = seedTestUser(db, 'stage3_hero');
    let now = Date.now();

    createIdleRpgCharacter(
      db,
      userId,
      {
        character_name: 'Кай',
        gender: 'male',
        starting_class: 'ranger',
        backstory_id: getBackstoriesForClass('ranger')[0].id,
      },
      now
    );

    // Повышаем уровень, отмечаем главы 1–6 завершёнными
    db.prepare(`UPDATE idle_rpg_heroes SET level = 10 WHERE user_id = ?`).run(userId);
    markQuestCompleted(db, userId, 'aman_skirmish_tutorial');
    markQuestCompleted(db, userId, 'newyear_gnomes_01_silk_case');
    markQuestCompleted(db, userId, 'newyear_gnomes_02_zark_ambush');

    // После глав 1 и 2 Айрис и Маня доступны для найма и роспуска
    const withIris = recruitCompanion(db, userId, 'detective_iris', (now += 1000));
    expect(withIris.companions.some((c) => c.npc_id === 'detective_iris')).toBe(true);
    const withManya = recruitCompanion(db, userId, 'manya', (now += 1000));
    expect(withManya.companions.some((c) => c.npc_id === 'manya')).toBe(true);
    const withoutManya = dismissCompanion(db, userId, 'manya', (now += 1000));
    expect(withoutManya.companions.some((c) => c.npc_id === 'manya')).toBe(false);

    // Пока глава 7 не завершена, рейд в канализацию закрыт
    markQuestCompleted(db, userId, 'newyear_gnomes_03_stage_two_secret');
    markQuestCompleted(db, userId, 'newyear_gnomes_04_grove_burrow');
    markQuestCompleted(db, userId, 'newyear_gnomes_05_sewer_valmont');
    markQuestCompleted(db, userId, 'newyear_gnomes_06_spooky_castle');

    travelToLocation(db, userId, 'oakshield_sewers', (now += 1000));
    expect(() => enterBattleArena(db!, userId, undefined, (now += 1000))).toThrow(/новогодн/i);

    // Проходим финал главы 7 (`newyear_gnomes_07_observatory_finale`)
    // Авто-принятие главы 7 срабатывает при чтении состояния после главы 6
    const stateBeforeFinale = getIdleRpgState(db, userId, (now += 1000));
    expect(
      stateBeforeFinale.active_quests.some(
        (q) => q.quest_id === 'newyear_gnomes_07_observatory_finale'
      )
    ).toBe(true);

    // Нельзя завершить стычку с Аманом до нужного этапа и без токена
    expect(() =>
      completeQuestSkirmish(
        db!,
        userId,
        'newyear_gnomes_07_observatory_finale',
        'fake-token',
        (now += 1000)
      )
    ).toThrow(/этап/i);

    // Проходим все этапы главы 7 динамически до финала
    const finaleQuest = NEW_YEAR_GNOME_QUESTS[6];
    let curState = stateBeforeFinale;
    let bossSkirmishVerified = false;
    for (let step = 0; step < 10; step++) {
      const aq = curState.active_quests.find(
        (q) => q.quest_id === 'newyear_gnomes_07_observatory_finale'
      );
      if (!aq) break;
      const stage = finaleQuest.stages[aq.stage_id];
      if (stage.requiredLocationId && curState.hero.location_id !== stage.requiredLocationId) {
        curState = travelToLocation(db, userId, stage.requiredLocationId, (now += 1000));
      }
      if (stage.requiredSkirmishComplete && !aq.skirmish_completed) {
        const started = startQuestSkirmish(
          db,
          userId,
          'newyear_gnomes_07_observatory_finale',
          (now += 1000)
        );
        expect(started.skirmish_session_token).toBeTruthy();
        curState = completeQuestSkirmish(
          db,
          userId,
          'newyear_gnomes_07_observatory_finale',
          started.skirmish_session_token,
          (now += 5000)
        );
      }
      const nextChoice = stage.choices[0];
      const res = resolveQuestChoice(
        db,
        userId,
        'newyear_gnomes_07_observatory_finale',
        nextChoice.id,
        (now += 1000)
      );
      curState = res.state;
      if (nextChoice.id === 'start_aman_boss_skirmish') {
        expect(res.skirmish_session_token).toBeTruthy();
        // Стадия не должна перескочить на послебоевую до подтверждённой победы
        const pendingBoss = curState.active_quests.find(
          (q) => q.quest_id === 'newyear_gnomes_07_observatory_finale'
        );
        expect(pendingBoss?.stage_id).toBe('observatory_third_personality_reveal');
        expect(pendingBoss?.skirmish_completed).toBe(false);

        // Неверный токен отклоняется
        expect(() =>
          completeQuestSkirmish(
            db!,
            userId,
            'newyear_gnomes_07_observatory_finale',
            'wrong-token',
            now + 5000
          )
        ).toThrow(/токен/i);

        // Слишком быстрое завершение отклоняется
        expect(() =>
          completeQuestSkirmish(
            db!,
            userId,
            'newyear_gnomes_07_observatory_finale',
            res.skirmish_session_token,
            now + 500
          )
        ).toThrow(/быстро/i);

        // Корректная победа засчитывается и переводит на стадию Второй личности
        curState = completeQuestSkirmish(
          db,
          userId,
          'newyear_gnomes_07_observatory_finale',
          res.skirmish_session_token,
          (now += 5000)
        );
        const afterBoss = curState.active_quests.find(
          (q) => q.quest_id === 'newyear_gnomes_07_observatory_finale'
        );
        expect(afterBoss?.stage_id).toBe('observatory_second_personality_whiteout');
        expect(afterBoss?.skirmish_completed).toBe(true);
        bossSkirmishVerified = true;
      }
      if (curState.completed_quest_ids.includes('newyear_gnomes_07_observatory_finale')) break;
    }
    expect(bossSkirmishVerified).toBe(true);

    expect(curState.completed_quest_ids).toContain('newyear_gnomes_07_observatory_finale');
    expect(curState.hero.level).toBe(12);
    expect(curState.hero.gold).toBe(5000);

    // После главы 7 открывается рейд в канализацию!
    travelToLocation(db, userId, 'oakshield_sewers', (now += 1000));
    const sewerRaid = enterBattleArena(db, userId, undefined, (now += 1000));
    expect(sewerRaid.hero.in_battle_arena).toBe(true);
    expect(RPG_BATTLE_ARENAS.some((a) => a.id === sewerRaid.hero.location_arena_id)).toBe(true);
    leaveBattleArena(db, userId, (now += 1000));
  });

  it('Этап 4 (Пост-финал): Замок, Командная комната, строительство, блэкджек, таверна и админ-настройки', () => {
    db = createDatabase(':memory:');
    const userId = seedTestUser(db, 'stage4_lord');
    const otherUserId = seedTestUser(db, 'tavern_guest');
    let now = Date.now();

    createIdleRpgCharacter(
      db,
      userId,
      {
        character_name: 'Вальд',
        gender: 'male',
        starting_class: 'warrior',
        backstory_id: getBackstoriesForClass('warrior')[0].id,
      },
      now
    );
    createIdleRpgCharacter(
      db,
      otherUserId,
      {
        character_name: 'Сера',
        gender: 'female',
        starting_class: 'mage',
        backstory_id: getBackstoriesForClass('mage')[0].id,
      },
      now
    );

    // Открываем пост-финал
    db.prepare(`UPDATE idle_rpg_heroes SET level = 12, gold = 5000 WHERE user_id = ?`).run(userId);
    markQuestCompleted(db, userId, 'newyear_gnomes_07_observatory_finale');

    // Переходим в Замок игрока — проверяем Командную комнату (изначально открыта)
    const castleState = travelToLocation(db, userId, 'player_castle', (now += 1000));
    expect(castleState.hero.location_id).toBe('player_castle');
    expect(castleState.castle.unlocked_room_ids).toContain('castle_command_room');

    // Пополняем материалы и запускаем строительство комнаты замка, затем синхронизируем завершение
    db.prepare(
      `UPDATE idle_rpg_castle_materials SET wood = 100, metal = 100, stone = 100, luxury = 100 WHERE user_id = ?`
    ).run(userId);
    const nextBuildable = castleState.castle.rooms.find(
      (r) => r.status === 'available'
    );
    expect(nextBuildable).toBeDefined();
    const building = startCastleRoomConstruction(db, userId, nextBuildable!.room_id, (now += 1000));
    expect(building.castle.active_build?.room_id).toBe(nextBuildable!.room_id);

    const synced = syncCastleConstruction(
      db,
      userId,
      (building.castle.active_build?.completes_at_ms ?? now) + 5000
    );
    expect(synced.castle.built_room_ids).toContain(nextBuildable!.room_id);
    expect(synced.castle.active_build).toBeNull();

    // Блэкджек в замке
    const bjInit = getCastleBlackjackState(db, userId, (now += 1000));
    expect(bjInit.hand.status).toBe('idle');
    const bjDeal = dealCastleBlackjackHand(db, userId, 100, (now += 1000));
    expect(bjDeal.hand.player_cards.length).toBe(2);
    if (bjDeal.hand.status === 'player_turn') {
      const bjStand = actCastleBlackjackHand(db, userId, 'stand', (now += 1000));
      expect(bjStand.hand.status).toBe('resolved');
    }

    // Фэнтези-слоты (Рунический автомат) в замке
    const slotsInit = getCastleSlotsState(db, userId, (now += 1000));
    expect(slotsInit.spin.reels).toHaveLength(3);
    const goldBeforeSpin = slotsInit.state.hero.gold;
    const slotSpin = spinCastleSlots(db, userId, 50, (now += 1000));
    expect(slotSpin.spin.reels).toHaveLength(3);
    expect(slotSpin.spin.bet).toBe(50);
    expect(slotSpin.spin.spins_played).toBe(1);
    expect(slotSpin.state.hero.gold).toBe(goldBeforeSpin + slotSpin.spin.net_delta);
    expect(() => spinCastleSlots(db!, userId, 5, (now += 1000))).toThrow();

    // Покер на костях (5 костей, 2 броска с выбором переброса)
    expect(
      compareDicePokerHands(
        evaluateDicePokerHand([6, 6, 6, 6, 6]),
        evaluateDicePokerHand([5, 5, 5, 5, 6])
      )
    ).toBeGreaterThan(0);
    expect(
      compareDicePokerHands(
        evaluateDicePokerHand([2, 3, 4, 5, 6]),
        evaluateDicePokerHand([1, 2, 3, 4, 5])
      )
    ).toBeGreaterThan(0);
    expect(evaluateDicePokerHand([4, 4, 4, 2, 2]).rank).toBe('full_house');

    const diceInit = getCastleDicePokerState(db, userId, (now += 1000));
    expect(diceInit.round.phase).toBe('idle');
    const goldBeforeDice = diceInit.state.hero.gold;
    const diceRoll1 = startCastleDicePokerRound(db, userId, 100, (now += 1000));
    expect(diceRoll1.round.phase).toBe('player_reroll');
    expect(diceRoll1.round.player_dice).toHaveLength(5);
    expect(diceRoll1.round.snezhok_dice).toHaveLength(5);
    expect(diceRoll1.state.hero.gold).toBe(goldBeforeDice - 100);
    const keptDie0 = diceRoll1.round.player_dice[0];
    const keptDie4 = diceRoll1.round.player_dice[4];

    const diceFinal = rerollCastleDicePokerRound(db, userId, [1, 2, 3], (now += 1000));
    expect(diceFinal.round.phase).toBe('resolved');
    expect(diceFinal.round.player_dice[0]).toBe(keptDie0);
    expect(diceFinal.round.player_dice[4]).toBe(keptDie4);
    expect(diceFinal.round.player_rerolled_indices).toEqual([1, 2, 3]);
    expect(diceFinal.round.rounds_played).toBe(1);
    expect(diceFinal.state.hero.gold).toBe(goldBeforeDice + diceFinal.round.net_delta);

    // Верхний квартал и разговор с NPC + гости таверны
    const upper = travelToLocation(db, userId, 'oakshield_upper_district', (now += 1000));
    expect(upper.hero.location_id).toBe('oakshield_upper_district');
    travelToLocation(db, userId, 'oakshield_citadel', (now += 1000));
    const talked = talkToNpc(db, userId, 'innkeeper_bram', false, (now += 1000));
    expect(talked.hero.location_id).toBe('oakshield_citadel');

    const patrons = getTavernPatrons(db, userId);
    expect(patrons.patrons.length).toBeGreaterThanOrEqual(1);

    // Админ-настройки усталости, дневного лимита е-баллов и наград квестов
    const adminActor = { id: userId, username: 'admin_tester' };
    const currentFatigue = getIdleRpgFatigueSettings(db);
    const fatUpdated = updateIdleRpgFatigueSettings(
      db,
      { ...currentFatigue, battle_cost: 7 },
      adminActor
    );
    expect(fatUpdated.battle_cost).toBe(7);
    expect(getIdleRpgFatigueSettings(db).battle_cost).toBe(7);

    const limitUpdated = updateIdleRpgSiteCoinsLimitSettings(db, { daily_limit: 55 }, adminActor);
    expect(limitUpdated.daily_limit).toBe(55);
    expect(getIdleRpgSiteCoinsLimitSettings(db).daily_limit).toBe(55);

    const rewardsList = listIdleRpgQuestRewardsForAdmin(db);
    expect(rewardsList.site_coins_limit_settings.daily_limit).toBe(55);
    const updatedReward = updateIdleRpgQuestRewardsForAdmin(
      db,
      'aman_skirmish_tutorial',
      { site_coins: 12, site_inventory_item_id: null },
      adminActor
    );
    expect(updatedReward.site_coins).toBe(12);
    expect(updatedReward.is_customized).toBe(true);
    const resetReward = resetIdleRpgQuestRewardsForAdmin(db, 'aman_skirmish_tutorial');
    expect(resetReward.is_customized).toBe(false);
  });
});
