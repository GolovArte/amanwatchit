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
  useRpgConsumable,
  wakeUpFromSleep,
} from '../server/services/idleRpgService.ts';
import { NEW_YEAR_GNOME_QUESTS } from '../src/idleRpg/newYearGnomeQuests.ts';
import { RPG_BATTLE_ARENAS } from '../src/idleRpg/battleArenas.ts';
import { getBackstoriesForClass } from '../src/idleRpg/characterCreation.ts';
import { getQuestById, getQuestPrerequisiteIds } from '../src/idleRpg/quests.ts';
import { RPG_ENEMY_MAP, RPG_NPC_MAP } from '../src/idleRpg/world.ts';
import {
  chooseSnezhokDiceRerollIndices,
  compareDicePokerHands,
  evaluateDicePokerHand,
} from '../src/idleRpg/castleDicePoker.ts';

function buildValidSkirmishSummary(questId: string) {
  const quest = getQuestById(questId)!;
  const waves = quest.skirmishChallenge?.waveEnemyIds ?? [];
  let enemiesDefeated = 0;
  let totalEnemyHp = 0;
  for (const wave of waves) {
    const capped = wave.slice(0, 4);
    enemiesDefeated += capped.length;
    for (const enemyId of capped) {
      totalEnemyHp += Math.max(1, Math.round(RPG_ENEMY_MAP[enemyId]?.maxHp ?? 40));
    }
  }
  return {
    rounds_cleared: Math.max(1, waves.length),
    enemies_defeated: Math.max(1, enemiesDefeated),
    total_damage_dealt: Math.max(1, totalEnemyHp),
    turns_played: Math.max(2, waves.length * 2),
    minDurationMs: Math.max(4000, Math.max(1, waves.length) * 4000),
  };
}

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

        const tutSummary = buildValidSkirmishSummary('aman_skirmish_tutorial');
        tutState = completeQuestSkirmish(
          db,
          userId,
          'aman_skirmish_tutorial',
          res.skirmish_session_token,
          tutSummary,
          (now += tutSummary.minDurationMs + 1000)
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
    const finaleSummary = buildValidSkirmishSummary('newyear_gnomes_07_observatory_finale');
    expect(() =>
      completeQuestSkirmish(
        db!,
        userId,
        'newyear_gnomes_07_observatory_finale',
        'fake-token',
        finaleSummary,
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
          finaleSummary,
          (now += finaleSummary.minDurationMs + 1000)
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
            finaleSummary,
            now + finaleSummary.minDurationMs + 1000
          )
        ).toThrow(/токен/i);

        // Слишком быстрое завершение отклоняется (включая многоволновой минимум)
        expect(() =>
          completeQuestSkirmish(
            db!,
            userId,
            'newyear_gnomes_07_observatory_finale',
            res.skirmish_session_token,
            finaleSummary,
            now + 500
          )
        ).toThrow(/быстро/i);

        // Поддельная боевая сводка (заниженный урон) отклоняется
        expect(() =>
          completeQuestSkirmish(
            db!,
            userId,
            'newyear_gnomes_07_observatory_finale',
            res.skirmish_session_token,
            { ...finaleSummary, total_damage_dealt: 5 },
            now + finaleSummary.minDurationMs + 1000
          )
        ).toThrow(/урон|сводк/i);

        // Корректная победа засчитывается и переводит на стадию Второй личности
        curState = completeQuestSkirmish(
          db,
          userId,
          'newyear_gnomes_07_observatory_finale',
          res.skirmish_session_token,
          finaleSummary,
          (now += finaleSummary.minDurationMs + 1000)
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

  it('Защита до создания персонажа, запрет снятия усталости экипировкой, валидация расходников и sync requiredFatigueZero', () => {
    db = createDatabase(':memory:');
    const userId = seedTestUser(db, 'guard_tester');
    let now = Date.now();

    // До создания героя тики не начисляются и игровые действия отклоняются
    const preTick = tickIdleRpg(db, userId, now + IDLE_RPG_TICK_INTERVAL_MS * 10);
    expect(preTick.hero.character_created).toBe(false);
    expect(preTick.idle_report).toBeNull();
    expect(() => travelToLocation(db!, userId, 'whispering_grove', now)).toThrow(/персонаж/i);
    expect(() => acceptQuest(db!, userId, 'aman_skirmish_tutorial', now)).toThrow(/персонаж/i);

    createIdleRpgCharacter(
      db,
      userId,
      {
        character_name: 'Стойкий',
        gender: 'male',
        starting_class: 'warrior',
        backstory_id: getBackstoriesForClass('warrior')[0].id,
      },
      now
    );

    // 1. Снятие предмета с бонусом +maxFatigue НЕ снижает накопленную fatigue
    db.prepare(
      `INSERT INTO idle_rpg_inventory (user_id, template_id, equipped_slot)
       VALUES (?, 'amber_charm', 'accessory')`
    ).run(userId);
    const stateWithCloak = getIdleRpgState(db, userId, (now += 1000));
    const boostedMaxFatigue = stateWithCloak.hero.max_fatigue;
    expect(boostedMaxFatigue).toBeGreaterThan(100);

    db.prepare(`UPDATE idle_rpg_heroes SET fatigue = ? WHERE user_id = ?`).run(
      boostedMaxFatigue - 2,
      userId
    );
    const afterStrip = unequipRpgSlot(db, userId, 'accessory', (now += 1000));
    expect(afterStrip.hero.fatigue).toBe(boostedMaxFatigue - 2);
    expect(afterStrip.hero.is_exhausted).toBe(true);

    // 2. useRpgConsumable проверяет валидность ДО удаления предмета из инвентаря
    const stewInstanceId = 'test_stew_inst_1';
    db.prepare(
      `INSERT INTO idle_rpg_inventory (instance_id, user_id, template_id, equipped_slot)
       VALUES (?, ?, 'travellers_bread', NULL)`
    ).run(stewInstanceId, userId);
    expect(() =>
      useRpgConsumable(db!, userId, stewInstanceId, (now += 1000), 'non_existent_npc')
    ).toThrow(/отряд|спутник/i);
    const stillThere = db
      .prepare('SELECT instance_id FROM idle_rpg_inventory WHERE instance_id = ?')
      .get(stewInstanceId);
    expect(stillThere).toBeDefined();

    // 3. requiredFatigueZero синхронизируется в БД при снятии усталости расходником и при полном пробуждении
    db.prepare(
      `INSERT INTO idle_rpg_quests (user_id, quest_id, status, stage_id, kills_done, progress_json)
       VALUES (?, 'newyear_gnomes_03_stage_two_secret', 'active', 'manya_stage_two_reveal', 0, '{}')`
    ).run(userId);
    db.prepare(`UPDATE idle_rpg_heroes SET fatigue = 10 WHERE user_id = ?`).run(userId);
    const restedByItem = useRpgConsumable(db, userId, stewInstanceId, (now += 1000));
    expect(restedByItem.hero.fatigue).toBe(0);
    const qAfterItem = restedByItem.active_quests.find(
      (q) => q.quest_id === 'newyear_gnomes_03_stage_two_secret'
    );
    expect(qAfterItem?.rested_to_zero).toBe(true);
    const itemProgRow = db
      .prepare(
        `SELECT progress_json FROM idle_rpg_quests WHERE user_id = ? AND quest_id = 'newyear_gnomes_03_stage_two_secret'`
      )
      .get(userId) as { progress_json: string };
    expect(JSON.parse(itemProgRow.progress_json).rested_to_zero).toBe(true);

    // Повторяем проверку для сна (завершение сна до 0 усталости)
    db.prepare(
      `UPDATE idle_rpg_quests SET progress_json = '{}' WHERE user_id = ? AND quest_id = 'newyear_gnomes_03_stage_two_secret'`
    ).run(userId);
    db.prepare(`UPDATE idle_rpg_heroes SET fatigue = 50 WHERE user_id = ?`).run(userId);
    const sleepStarted = restAtPeacefulLocation(db, userId, (now += 1000));
    const sleepEndMs = sleepStarted.hero.sleep_ends_at_ms ?? now + 10 * 60 * 60 * 1000;
    const awakeZero = tickIdleRpg(db, userId, sleepEndMs + 5_000);
    expect(awakeZero.hero.is_sleeping).toBe(false);
    expect(awakeZero.hero.fatigue).toBe(0);
    const qAfterSleep = awakeZero.active_quests.find(
      (q) => q.quest_id === 'newyear_gnomes_03_stage_two_secret'
    );
    expect(qAfterSleep?.rested_to_zero).toBe(true);
    const sleepProgRow = db
      .prepare(
        `SELECT progress_json FROM idle_rpg_quests WHERE user_id = ? AND quest_id = 'newyear_gnomes_03_stage_two_secret'`
      )
      .get(userId) as { progress_json: string };
    expect(JSON.parse(sleepProgRow.progress_json).rested_to_zero).toBe(true);
  });

  it('Замок: персистентность сессий Блэкджека/Покера в SQLite, перетасовка шуза <130 карт и честный RTP Покера на костях (<98%)', () => {
    db = createDatabase(':memory:');
    const userId = seedTestUser(db, 'casino_math_lord');
    let now = Date.now();

    createIdleRpgCharacter(
      db,
      userId,
      {
        character_name: 'Крупье',
        gender: 'male',
        starting_class: 'warrior',
        backstory_id: getBackstoriesForClass('warrior')[0].id,
      },
      now
    );
    db.prepare(`UPDATE idle_rpg_heroes SET level = 12, gold = 50000 WHERE user_id = ?`).run(userId);
    markQuestCompleted(db, userId, 'newyear_gnomes_07_observatory_finale');
    travelToLocation(db, userId, 'player_castle', (now += 1000));

    // 1. Активная раздача Блэкджека сохраняется в SQLite idle_rpg_castle_sessions
    const dealt = dealCastleBlackjackHand(db, userId, 100, (now += 1000));
    const bjRow = db
      .prepare(
        `SELECT state_json FROM idle_rpg_castle_sessions WHERE user_id = ? AND game_type = 'blackjack'`
      )
      .get(userId) as { state_json: string } | undefined;
    expect(bjRow).toBeDefined();
    const savedBj = JSON.parse(bjRow!.state_json) as { shoe: unknown[]; status: string };
    expect(savedBj.shoe.length).toBeGreaterThanOrEqual(130);

    // Если раздача активна — доигрываем, затем уменьшаем шуз до 125 карт и проверяем перетасовку при новой сдаче
    if (dealt.hand.status === 'player_turn') {
      actCastleBlackjackHand(db, userId, 'stand', (now += 1000));
    }
    const rowAfterStand = db
      .prepare(
        `SELECT state_json FROM idle_rpg_castle_sessions WHERE user_id = ? AND game_type = 'blackjack'`
      )
      .get(userId) as { state_json: string };
    const lowShoeState = JSON.parse(rowAfterStand.state_json) as { shoe: unknown[] };
    lowShoeState.shoe = lowShoeState.shoe.slice(0, 125);
    db.prepare(
      `UPDATE idle_rpg_castle_sessions SET state_json = ? WHERE user_id = ? AND game_type = 'blackjack'`
    ).run(JSON.stringify(lowShoeState), userId);

    dealCastleBlackjackHand(db, userId, 100, (now += 1000));
    const reshuffledRow = db
      .prepare(
        `SELECT state_json FROM idle_rpg_castle_sessions WHERE user_id = ? AND game_type = 'blackjack'`
      )
      .get(userId) as { state_json: string };
    const reshuffledState = JSON.parse(reshuffledRow.state_json) as { shoe: unknown[] };
    expect(reshuffledState.shoe.length).toBeGreaterThan(250);

    // 2. Активный раунд Покера на костях сохраняется в SQLite
    const diceStart = startCastleDicePokerRound(db, userId, 100, (now += 1000));
    const diceRow = db
      .prepare(
        `SELECT state_json FROM idle_rpg_castle_sessions WHERE user_id = ? AND game_type = 'dice_poker'`
      )
      .get(userId) as { state_json: string } | undefined;
    expect(diceRow).toBeDefined();
    const reloadedDice = getCastleDicePokerState(db, userId, (now += 1000));
    expect(reloadedDice.round.phase).toBe('player_reroll');
    expect(reloadedDice.round.player_dice).toEqual(diceStart.round.player_dice);

    // 3. Монте-Карло проверка RTP Покера на костях (детерминированный PRNG, 20 000 раундов)
    let seed = 0x51a7c3d9;
    const randDie = (): 1 | 2 | 3 | 4 | 5 | 6 => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return ((seed % 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6;
    };
    const rounds = 20_000;
    let totalReturn = 0;
    for (let i = 0; i < rounds; i++) {
      const playerDice = [randDie(), randDie(), randDie(), randDie(), randDie()];
      const snezhokDice = [randDie(), randDie(), randDie(), randDie(), randDie()];

      // Игрок играет по сильной стратегии: держит стриты/фулл-хаусы/каре/покер, перебрасывает неигровые кости на парах и тройках
      const pInitial = evaluateDicePokerHand(playerDice);
      if (
        pInitial.rank === 'four_of_a_kind' ||
        pInitial.rank === 'three_of_a_kind' ||
        pInitial.rank === 'two_pairs' ||
        pInitial.rank === 'one_pair'
      ) {
        const keep = new Set(pInitial.scoring_indices);
        for (let idx = 0; idx < 5; idx++) {
          if (!keep.has(idx)) playerDice[idx] = randDie();
        }
      } else if (pInitial.rank === 'high_card') {
        for (let idx = 0; idx < 5; idx++) playerDice[idx] = randDie();
      }
      const playerHand = evaluateDicePokerHand(playerDice);

      const sReroll = chooseSnezhokDiceRerollIndices(snezhokDice, playerHand);
      for (const idx of sReroll) snezhokDice[idx] = randDie();
      const snezhokHand = evaluateDicePokerHand(snezhokDice);

      const cmp = compareDicePokerHands(playerHand, snezhokHand);
      if (cmp > 0) {
        if (playerHand.rank === 'five_of_a_kind') totalReturn += 2.4;
        else if (playerHand.rank === 'four_of_a_kind') totalReturn += 2.1;
        else totalReturn += 1.85;
      } else if (cmp === 0) {
        totalReturn += 1.0;
      }
    }
    const rtp = totalReturn / rounds;
    expect(rtp).toBeGreaterThanOrEqual(0.92);
    expect(rtp).toBeLessThan(0.98);
  });
});
