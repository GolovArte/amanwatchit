import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import {
  getEldoriaWorldRegistry,
  upsertEldoriaEntity,
} from '../server/services/idleRpgRegistryService.ts';
import { CHAPTER_07_OBSERVATORY_FINALE } from '../src/idleRpg/newYearQuests/chapter07ObservatoryFinale.ts';
import { RPG_CONSUMABLE_LIST } from '../src/idleRpg/equipment.ts';
import { RPG_QUEST_LIST } from '../src/idleRpg/quests.ts';
import { RPG_ENEMY_LIST, RPG_LOCATION_LIST, RPG_NPC_LIST } from '../src/idleRpg/world.ts';
import type { QuestDefinition, QuestStage } from '../src/types/idleRpg.ts';

function stripQuestSystemFields(quest: QuestDefinition): Record<string, unknown> {
  const stages: Record<string, unknown> = {};
  for (const [stageId, stage] of Object.entries(quest.stages)) {
    const s = stage as QuestStage;
    stages[stageId] = {
      id: s.id,
      title: s.title,
      narrative: s.narrative,
      ...(s.requiredLocationId ? { requiredLocationId: s.requiredLocationId } : {}),
      ...(s.requiredNpcId ? { requiredNpcId: s.requiredNpcId } : {}),
      ...(s.participantNpcIds ? { participantNpcIds: [...s.participantNpcIds] } : {}),
      ...(s.npcMovesOnEnter ? { npcMovesOnEnter: structuredClone(s.npcMovesOnEnter) } : {}),
      ...(s.dialogue ? { dialogue: structuredClone(s.dialogue) } : {}),
      choices: s.choices.map((c) => ({
        id: c.id,
        label: c.label,
        description: c.description,
        ...(c.check ? { check: structuredClone(c.check) } : {}),
        successNextStageId: c.successNextStageId,
        successNarrative: c.successNarrative,
        ...(c.successRewardMultiplier !== undefined
          ? { successRewardMultiplier: c.successRewardMultiplier }
          : {}),
        ...(c.npcMovesOnSuccess ? { npcMovesOnSuccess: structuredClone(c.npcMovesOnSuccess) } : {}),
        ...(c.failureNextStageId !== undefined ? { failureNextStageId: c.failureNextStageId } : {}),
        ...(c.failureNarrative ? { failureNarrative: c.failureNarrative } : {}),
        ...(c.failureHpDamage !== undefined ? { failureHpDamage: c.failureHpDamage } : {}),
        ...(c.failureRewardMultiplier !== undefined
          ? { failureRewardMultiplier: c.failureRewardMultiplier }
          : {}),
        ...(c.npcMovesOnFailure ? { npcMovesOnFailure: structuredClone(c.npcMovesOnFailure) } : {}),
      })),
    };
  }

  return {
    id: quest.id,
    title: quest.title,
    summary: quest.summary,
    npcId: quest.npcId,
    locationId: quest.locationId,
    minLevel: quest.minLevel,
    ...(quest.repeatableDaily ? { repeatableDaily: true } : {}),
    ...(quest.storylineId ? { storylineId: quest.storylineId } : {}),
    ...(quest.storylineStep !== undefined ? { storylineStep: quest.storylineStep } : {}),
    ...(quest.prerequisiteQuestId ? { prerequisiteQuestId: quest.prerequisiteQuestId } : {}),
    ...(quest.grantsTalismanId ? { grantsTalismanId: quest.grantsTalismanId } : {}),
    ...(quest.submitsTalismanId ? { submitsTalismanId: quest.submitsTalismanId } : {}),
    ...(quest.equipsAllTalismansOnAccept ? { equipsAllTalismansOnAccept: true } : {}),
    ...(quest.sealsAllTalismansOnComplete ? { sealsAllTalismansOnComplete: true } : {}),
    ...(quest.introDialogue ? { introDialogue: structuredClone(quest.introDialogue) } : {}),
    ...(quest.npcMovesOnAccept ? { npcMovesOnAccept: structuredClone(quest.npcMovesOnAccept) } : {}),
    ...(quest.npcMovesOnComplete
      ? { npcMovesOnComplete: structuredClone(quest.npcMovesOnComplete) }
      : {}),
    ...(quest.requiredVisitLocationId
      ? { requiredVisitLocationId: quest.requiredVisitLocationId }
      : {}),
    ...(quest.requiredTalkNpcId ? { requiredTalkNpcId: quest.requiredTalkNpcId } : {}),
    ...(quest.requiredKills ? { requiredKills: quest.requiredKills } : {}),
    ...(quest.requiredBattleLocationId
      ? { requiredBattleLocationId: quest.requiredBattleLocationId }
      : {}),
    ...(quest.requiredEnemyId ? { requiredEnemyId: quest.requiredEnemyId } : {}),
    initialStageId: quest.initialStageId,
    stages,
    rewards: structuredClone(quest.rewards),
  };
}

function seedAdminActor(db: AppDatabase): { id: number; username: string } {
  const res = db
    .prepare(
      `INSERT INTO users (username, password_hash, role)
       VALUES ('admin_studio_test', 'hash', 'admin')`
    )
    .run();
  return { id: Number(res.lastInsertRowid), username: 'admin_studio_test' };
}

describe('Eldoria World Registry — сохранение системных полей встроенных сущностей', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('upsertEldoriaEntity сохраняет системные поля newyear_gnomes_07_observatory_finale при отправке формы без них', () => {
    db = createDatabase(':memory:');
    const adminActor = seedAdminActor(db);

    const strippedPayload = stripQuestSystemFields(CHAPTER_07_OBSERVATORY_FINALE);
    strippedPayload.title = 'Новогоднее дело VII (отредактировано)';
    (strippedPayload.rewards as Record<string, unknown>).gold = 777;

    upsertEldoriaEntity(db, 'quest', strippedPayload, adminActor);

    const world = getEldoriaWorldRegistry(db);
    const saved = world.getQuestById('newyear_gnomes_07_observatory_finale');
    expect(saved).toBeDefined();
    expect(world.entityOrigins.quest['newyear_gnomes_07_observatory_finale']).toBe('overridden');

    // Пользовательские правки из формы сохранены
    expect(saved!.title).toBe('Новогоднее дело VII (отредактировано)');
    expect(saved!.rewards.gold).toBe(777);

    // Системные поля квеста, стадий и выборов сохранены
    expect(saved!.skirmishChallenge).toEqual(CHAPTER_07_OBSERVATORY_FINALE.skirmishChallenge);
    expect(saved!.postCompleteHeroReset).toEqual(
      CHAPTER_07_OBSERVATORY_FINALE.postCompleteHeroReset
    );

    const revealStage = saved!.stages['observatory_third_personality_reveal'];
    const bossChoice = revealStage.choices.find((c) => c.id === 'start_aman_boss_skirmish');
    expect(bossChoice?.triggersSkirmishOnSuccess).toBe(true);

    const whiteoutStage = saved!.stages['observatory_second_personality_whiteout'];
    expect(whiteoutStage.requiredSkirmishComplete).toBe(true);
    const whiteoutChoice = whiteoutStage.choices.find((c) => c.id === 'trigger_whiteout_awakening');
    expect(whiteoutChoice?.teleportHeroLocationIdOnSuccess).toBe('oakshield_citadel');

    // Проверяем, что в БД тоже записался полный JSON с системными полями
    const row = db
      .prepare(
        `SELECT payload_json FROM idle_rpg_custom_entities
         WHERE entity_type = 'quest' AND entity_id = 'newyear_gnomes_07_observatory_finale'`
      )
      .get() as { payload_json: string };
    const stored = JSON.parse(row.payload_json) as QuestDefinition;
    expect(stored.skirmishChallenge?.id).toBe('observatory_aman_boss_skirmish');
    expect(stored.postCompleteHeroReset).toEqual(
      CHAPTER_07_OBSERVATORY_FINALE.postCompleteHeroReset
    );
    expect(
      stored.stages['observatory_third_personality_reveal'].choices.find(
        (c) => c.id === 'start_aman_boss_skirmish'
      )?.triggersSkirmishOnSuccess
    ).toBe(true);
    expect(
      stored.stages['observatory_second_personality_whiteout'].requiredSkirmishComplete
    ).toBe(true);
    expect(
      stored.stages['observatory_second_personality_whiteout'].choices.find(
        (c) => c.id === 'trigger_whiteout_awakening'
      )?.teleportHeroLocationIdOnSuccess
    ).toBe('oakshield_citadel');
  });

  it('getEldoriaWorldRegistry восстанавливает системные поля для старых оверрайдов квестов, уже лежащих в idle_rpg_custom_entities', () => {
    db = createDatabase(':memory:');
    const adminActor = seedAdminActor(db);

    const legacyCh7 = stripQuestSystemFields(CHAPTER_07_OBSERVATORY_FINALE);
    legacyCh7.summary = 'Старый оверрайд из БД без системных полей';

    const ch3BuiltIn = RPG_QUEST_LIST.find((q) => q.id === 'newyear_gnomes_03_stage_two_secret')!;
    const legacyCh3 = stripQuestSystemFields(ch3BuiltIn);

    const ch2BuiltIn = RPG_QUEST_LIST.find((q) => q.id === 'newyear_gnomes_02_zark_ambush')!;
    const legacyCh2 = stripQuestSystemFields(ch2BuiltIn);

    const insertStmt = db.prepare(
      `INSERT INTO idle_rpg_custom_entities (
         entity_type, entity_id, payload_json, is_deleted, updated_by_user_id, updated_by_username
       ) VALUES ('quest', ?, ?, 0, ?, ?)`
    );
    insertStmt.run(
      'newyear_gnomes_07_observatory_finale',
      JSON.stringify(legacyCh7),
      adminActor.id,
      adminActor.username
    );
    insertStmt.run(
      'newyear_gnomes_03_stage_two_secret',
      JSON.stringify(legacyCh3),
      adminActor.id,
      adminActor.username
    );
    insertStmt.run(
      'newyear_gnomes_02_zark_ambush',
      JSON.stringify(legacyCh2),
      adminActor.id,
      adminActor.username
    );

    const world = getEldoriaWorldRegistry(db);

    const ch7 = world.getQuestById('newyear_gnomes_07_observatory_finale')!;
    expect(ch7.summary).toBe('Старый оверрайд из БД без системных полей');
    expect(ch7.skirmishChallenge).toEqual(CHAPTER_07_OBSERVATORY_FINALE.skirmishChallenge);
    expect(
      ch7.stages['observatory_third_personality_reveal'].choices.find(
        (c) => c.id === 'start_aman_boss_skirmish'
      )?.triggersSkirmishOnSuccess
    ).toBe(true);
    expect(ch7.stages['observatory_second_personality_whiteout'].requiredSkirmishComplete).toBe(
      true
    );
    expect(
      ch7.stages['observatory_second_personality_whiteout'].choices.find(
        (c) => c.id === 'trigger_whiteout_awakening'
      )?.teleportHeroLocationIdOnSuccess
    ).toBe('oakshield_citadel');
    expect(ch7.postCompleteHeroReset).toEqual(CHAPTER_07_OBSERVATORY_FINALE.postCompleteHeroReset);

    const ch3 = world.getQuestById('newyear_gnomes_03_stage_two_secret')!;
    expect(ch3.autoAcceptNextQuestId).toBe(ch3BuiltIn.autoAcceptNextQuestId);
    const restedStage = Object.values(ch3.stages).find((s) => s.requiredFatigueZero);
    expect(restedStage?.requiredFatigueZero).toBe(true);

    const ch2 = world.getQuestById('newyear_gnomes_02_zark_ambush')!;
    expect(ch2.autoRecruitNpcIdsOnComplete).toEqual(ch2BuiltIn.autoRecruitNpcIdsOnComplete);
    expect(ch2.autoAcceptNextQuestId).toBe(ch2BuiltIn.autoAcceptNextQuestId);
  });

  it('сохраняет системные поля встроенных локаций, NPC, врагов и расходников и не ломает кастомные квесты', () => {
    db = createDatabase(':memory:');
    const adminActor = seedAdminActor(db);

    // 1. Локация oakshield_sewers без системных полей
    const sewers = RPG_LOCATION_LIST.find((l) => l.id === 'oakshield_sewers')!;
    const strippedSewers = {
      id: sewers.id,
      name: 'Канализация (правки)',
      subtitle: sewers.subtitle,
      description: sewers.description,
      type: sewers.type,
      locationKind: sewers.locationKind,
      mapPosition: sewers.mapPosition,
      connectedLocationIds: [...sewers.connectedLocationIds],
      recommendedLevel: sewers.recommendedLevel,
      minLevel: sewers.minLevel,
      backdropUrl: sewers.backdropUrl,
      accentHex: sewers.accentHex,
      enemyIds: [...sewers.enemyIds],
      npcIds: [...sewers.npcIds],
      zones: sewers.zones?.map((z) => ({
        id: z.id,
        name: z.name,
        subtitle: z.subtitle,
        focusX: z.focusX,
        focusY: z.focusY,
        zoom: z.zoom,
        ...(z.backdropUrl ? { backdropUrl: z.backdropUrl } : {}),
        hotspot: z.hotspot,
        npcIds: [...z.npcIds],
      })),
    };
    upsertEldoriaEntity(db, 'location', strippedSewers, adminActor);

    // 1b. Локация player_castle без системных полей (requiresCastleVisited, isPrivateHome, walkableBounds)
    const castleLoc = RPG_LOCATION_LIST.find((l) => l.id === 'player_castle')!;
    const strippedCastle = {
      id: castleLoc.id,
      name: 'Замок игрока (правки)',
      subtitle: castleLoc.subtitle,
      description: castleLoc.description,
      type: castleLoc.type,
      locationKind: castleLoc.locationKind,
      mapPosition: castleLoc.mapPosition,
      connectedLocationIds: [...castleLoc.connectedLocationIds],
      recommendedLevel: castleLoc.recommendedLevel,
      minLevel: castleLoc.minLevel,
      backdropUrl: castleLoc.backdropUrl,
      accentHex: castleLoc.accentHex,
      enemyIds: [...castleLoc.enemyIds],
      npcIds: [...castleLoc.npcIds],
    };
    upsertEldoriaEntity(db, 'location', strippedCastle, adminActor);

    // 2. NPC с recruitUnlockQuestId
    const iris = RPG_NPC_LIST.find((n) => n.id === 'detective_iris')!;
    const { recruitUnlockQuestId: _omitRecruit, ...strippedIris } = iris;
    upsertEldoriaEntity(db, 'npc', { ...strippedIris, greeting: 'Новое приветствие' }, adminActor);

    // 3. Враг-босс без skirmishSkillCount
    const amanBoss = RPG_ENEMY_LIST.find((e) => e.id === 'aman_third_personality_boss')!;
    const { skirmishSkillCount: _omitSkills, ...strippedBoss } = amanBoss;
    upsertEldoriaEntity(db, 'enemy', { ...strippedBoss, maxHp: 600 }, adminActor);

    // 4. Расходник с cleansesDebuffs / skirmishBuffId / skirmishBuffTurns
    const draught = RPG_CONSUMABLE_LIST.find((c) => c.id === 'warriors_draught')!;
    const {
      cleansesDebuffs: _omitCleanse,
      skirmishBuffId: _omitBuff,
      skirmishBuffTurns: _omitTurns,
      ...strippedDraught
    } = draught;
    upsertEldoriaEntity(db, 'consumable', { ...strippedDraught, buyGold: 60 }, adminActor);

    // 5. Кастомный квест работает без изменений
    upsertEldoriaEntity(
      db,
      'quest',
      {
        id: 'custom_test_quest',
        title: 'Кастомный квест',
        summary: 'Проверка кастомного квеста',
        npcId: 'commander_roland',
        locationId: 'oakshield_citadel',
        minLevel: 1,
        initialStageId: 'start_stage',
        stages: {
          start_stage: {
            id: 'start_stage',
            title: 'Начало',
            narrative: 'Тестовый текст',
            choices: [
              {
                id: 'finish',
                label: 'Завершить',
                description: 'Завершить квест',
                successNextStageId: null,
                successNarrative: 'Готово!',
              },
            ],
          },
        },
        rewards: { xp: 50, gold: 25, siteCoins: 0 },
      },
      adminActor
    );

    const world = getEldoriaWorldRegistry(db);

    const savedSewers = world.getLocationByIdStrict('oakshield_sewers')!;
    expect(savedSewers.name).toBe('Канализация (правки)');
    expect(savedSewers.arenaBiome).toBe('dungeon');
    expect(savedSewers.requiredCompletedQuestId).toBe(sewers.requiredCompletedQuestId);
    expect(savedSewers.raidRequiredCompletedQuestId).toBe(sewers.raidRequiredCompletedQuestId);
    expect(savedSewers.overviewPortals).toEqual(sewers.overviewPortals);
    const obsZone = savedSewers.zones?.find((z) => z.id === 'spooky_castle_observatory');
    expect(obsZone?.parentZoneId).toBe('spooky_castle_mirrored_den');
    expect(obsZone?.parentDoorPosition).toEqual({ x: 84, y: 50 });
    expect(obsZone?.requiredCompletedQuestId).toBe('newyear_gnomes_06_spooky_castle');

    const savedCastle = world.getLocationByIdStrict('player_castle')!;
    expect(savedCastle.name).toBe('Замок игрока (правки)');
    expect(savedCastle.isPrivateHome).toBe(castleLoc.isPrivateHome);
    expect(savedCastle.requiresCastleVisited).toBe(castleLoc.requiresCastleVisited);
    expect(savedCastle.requiredCompletedQuestId).toBe(castleLoc.requiredCompletedQuestId);
    expect(savedCastle.walkableBounds).toEqual(castleLoc.walkableBounds);

    const savedIris = world.npcMap['detective_iris'];
    expect(savedIris.greeting).toBe('Новое приветствие');
    expect(savedIris.recruitUnlockQuestId).toBe(iris.recruitUnlockQuestId);

    const savedBoss = world.enemyMap['aman_third_personality_boss'];
    expect(savedBoss.maxHp).toBe(600);
    expect(savedBoss.skirmishSkillCount).toBe(4);

    const savedDraught = world.getConsumableById('warriors_draught')!;
    expect(savedDraught.buyGold).toBe(60);
    expect(savedDraught.cleansesDebuffs).toBe(true);
    expect(savedDraught.skirmishBuffId).toBe('empowered');
    expect(savedDraught.skirmishBuffTurns).toBe(3);

    const customQuest = world.getQuestById('custom_test_quest')!;
    expect(world.entityOrigins.quest['custom_test_quest']).toBe('custom');
    expect(customQuest.skirmishChallenge).toBeUndefined();
    expect(customQuest.postCompleteHeroReset).toBeUndefined();
  });
});
