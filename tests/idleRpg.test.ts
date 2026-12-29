import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';
import {
  IDLE_RPG_SITE_COINS_DAILY_LIMIT,
  IDLE_RPG_TICK_INTERVAL_MS,
  getCastleSlotsState,
  resolveQuestChoice,
  spinCastleSlots,
  startCastleDicePokerRound,
  unequipCompanionSlot,
} from '../server/services/idleRpgService.ts';
import {
  deleteOrResetEldoriaEntity,
  getEldoriaWorldRegistry,
  upsertEldoriaEntity,
} from '../server/services/idleRpgRegistryService.ts';
import { computeHeroStats, resolveCharacterClass } from '../src/idleRpg/classes.ts';
import { getBackstoriesForClass } from '../src/idleRpg/characterCreation.ts';
import { getEquipmentById } from '../src/idleRpg/equipment.ts';
import { TALISMAN_STORY_QUESTS } from '../src/idleRpg/quests.ts';
import { RPG_TALISMAN_IDS } from '../src/idleRpg/talismans.ts';
import { RPG_LOCATION_LIST, RPG_LOCATION_MAP, RPG_NPC_LIST } from '../src/idleRpg/world.ts';
import type { EquipmentTemplate } from '../src/types/idleRpg.ts';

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

function pickGear(...ids: string[]): EquipmentTemplate[] {
  return ids.map((id) => {
    const tpl = getEquipmentById(id);
    if (!tpl) throw new Error(`Missing test gear template: ${id}`);
    return tpl;
  });
}

async function createAuthedUser(
  app: ReturnType<typeof createApiApp>,
  username: string,
  password = 'StrongPassword123!'
) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username, password })
    .expect(201);
  await agent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
  const userId = (res.body.id ?? res.body.user?.id) as number;
  return { agent, userId };
}

async function createHeroCharacter(
  agent: ReturnType<typeof request.agent>,
  characterName = 'Авантюрист',
  startingClass: 'warrior' | 'rogue' | 'mage' = 'warrior',
  backstoryId = 'warrior_citadel_oath'
) {
  await agent
    .post('/api/v1/idle-rpg/character')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({
      character_name: characterName,
      gender: 'male',
      starting_class: startingClass,
      backstory_id: backstoryId,
    })
    .expect(201);
}

describe('Хроники Элдории (Pixel Fantasy Idle RPG)', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('динамически определяет класс персонажа и всех NPC исключительно по надетому снаряжению', () => {
    expect(resolveCharacterClass([]).id).toBe('wanderer');
    expect(resolveCharacterClass(pickGear('rusty_shortsword', 'wooden_buckler')).id).toBe('warrior');
    expect(resolveCharacterClass(pickGear('iron_greataxe', 'wolfskin_cuirass')).id).toBe('barbarian');
    expect(resolveCharacterClass(pickGear('oak_runestaff', 'astral_robe')).id).toBe('mage');
    expect(resolveCharacterClass(pickGear('hunters_longbow', 'scout_hood')).id).toBe('ranger');
    expect(resolveCharacterClass(pickGear('shadow_daggers', 'nightshade_cloak')).id).toBe('rogue');
    expect(
      resolveCharacterClass(pickGear('silver_longsword', 'aegis_of_dawn', 'sun_sigil_ring')).id
    ).toBe('paladin');
    expect(resolveCharacterClass(pickGear('marsh_bone_staff', 'tome_of_ashes')).id).toBe('necromancer');

    // Verify class passives modify computed hero stats
    const baseWarrior = computeHeroStats(3, pickGear('rusty_shortsword', 'wooden_buckler'));
    const baseBarbarian = computeHeroStats(3, pickGear('iron_greataxe', 'wolfskin_cuirass'));
    expect(baseWarrior.classInfo.id).toBe('warrior');
    expect(baseBarbarian.classInfo.id).toBe('barbarian');
    expect(baseBarbarian.stats.damage).toBeGreaterThan(baseWarrior.stats.damage);

    // Every world NPC derives an explicit RPG class from their equipped gear
    const npcClasses = Object.fromEntries(
      RPG_NPC_LIST.map((npc) => [npc.id, resolveCharacterClass(pickGear(...npc.equippedIds)).id])
    );
    expect(npcClasses.commander_roland).toBe('paladin');
    expect(npcClasses.blacksmith_torin).toBe('warrior');
    expect(npcClasses.herbalist_mira).toBe('mage');
    expect(npcClasses.ranger_lyra).toBe('ranger');
    expect(npcClasses.archmage_vane).toBe('necromancer');
  });

  it('содержит корректные координаты интерактивной карты, маркеры городов/локаций/подземелий и связные маршруты', () => {
    const kinds = new Set(RPG_LOCATION_LIST.map((loc) => loc.locationKind));
    expect(kinds.has('town')).toBe(true);
    expect(kinds.has('wilds')).toBe(true);
    expect(kinds.has('dungeon')).toBe(true);

    for (const loc of RPG_LOCATION_LIST) {
      expect(loc.mapPosition.x).toBeGreaterThan(0);
      expect(loc.mapPosition.x).toBeLessThan(100);
      expect(loc.mapPosition.y).toBeGreaterThan(0);
      expect(loc.mapPosition.y).toBeLessThan(100);
      expect(loc.connectedLocationIds.length).toBeGreaterThan(0);
      for (const targetId of loc.connectedLocationIds) {
        expect(RPG_LOCATION_MAP[targetId]).toBeDefined();
      }
    }
  });

  it('требует авторизацию, создаёт героя с раздельным игровым инвентарём и меняет класс при смене снаряжения', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    // Unauthenticated requests must be rejected
    await request(app).get('/api/v1/idle-rpg/state').expect(401);
    await request(app)
      .post('/api/v1/idle-rpg/tick')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(401);

    const { agent: heroAgent } = await createAuthedUser(app, 'rpg_hero');
    const { agent: otherAgent } = await createAuthedUser(app, 'rpg_other');

    const initialRes = await heroAgent.get('/api/v1/idle-rpg/state').expect(200);
    expect(initialRes.body.hero).toMatchObject({
      level: 1,
      location_id: 'oakshield_citadel',
      class_id: 'warrior',
      gold: 45,
    });
    expect(initialRes.body.inventory).toHaveLength(6);

    // Separate in-game RPG inventory must NOT leak into the site inventory
    const siteInv = await heroAgent.get('/api/v1/shop/inventory').expect(200);
    expect(siteInv.body).toEqual([]);

    // Create characters before calling protected equip/sell actions
    await createHeroCharacter(heroAgent, 'Рыцарь');
    await createHeroCharacter(otherAgent, 'Чужак');

    const createdRes = await heroAgent.get('/api/v1/idle-rpg/state').expect(200);
    // Equip starter greataxe -> class immediately switches to Barbarian
    const axeItem = createdRes.body.inventory.find(
      (i: { template_id: string }) => i.template_id === 'iron_greataxe'
    );
    expect(axeItem).toBeDefined();

    // Another user cannot equip or sell heroAgent's RPG item
    await otherAgent
      .post('/api/v1/idle-rpg/equip')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ instance_id: axeItem.instance_id })
      .expect(404);
    await otherAgent
      .post('/api/v1/idle-rpg/sell')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ instance_id: axeItem.instance_id })
      .expect(404);

    // Unequip buckler + equip greataxe -> Barbarian
    await heroAgent
      .post('/api/v1/idle-rpg/unequip')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ slot: 'offhand' })
      .expect(200);

    const barbRes = await heroAgent
      .post('/api/v1/idle-rpg/equip')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ instance_id: axeItem.instance_id })
      .expect(200);
    expect(barbRes.body.hero.class_id).toBe('barbarian');

    // Selling an equipped item must fail
    await heroAgent
      .post('/api/v1/idle-rpg/sell')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ instance_id: axeItem.instance_id })
      .expect(400);

    // Equip oak_runestaff -> class switches to Mage
    const staffItem = barbRes.body.inventory.find(
      (i: { template_id: string }) => i.template_id === 'oak_runestaff'
    );
    const mageRes = await heroAgent
      .post('/api/v1/idle-rpg/equip')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ instance_id: staffItem.instance_id })
      .expect(200);
    expect(mageRes.body.hero.class_id).toBe('mage');

    // Sell now-unequipped iron_greataxe -> gains RPG gold
    const goldBeforeSell = mageRes.body.hero.gold as number;
    const afterSell = await heroAgent
      .post('/api/v1/idle-rpg/sell')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ instance_id: axeItem.instance_id })
      .expect(200);
    expect(afterSell.body.hero.gold).toBeGreaterThan(goldBeforeSell);
    expect(afterSell.body.inventory).toHaveLength(5);

    // Buy scout_hood from Artisan Freya in oakshield_citadel
    const scoutHoodPrice = getEquipmentById('scout_hood')!.buyGold!;
    const goldBeforeBuy = afterSell.body.hero.gold as number;
    const afterBuy = await heroAgent
      .post('/api/v1/idle-rpg/shop/buy')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ npc_id: 'artisan_freya', template_id: 'scout_hood' })
      .expect(200);
    expect(afterBuy.body.hero.gold).toBe(goldBeforeBuy - scoutHoodPrice);
    expect(
      afterBuy.body.inventory.some((i: { template_id: string }) => i.template_id === 'scout_hood')
    ).toBe(true);
  });

  it('симулирует автобой в локациях, выполняет ветвящийся квест с проверкой и выдаёт реальные е-баллы и трофей в инвентарь сайта', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { agent, userId } = await createAuthedUser(app, 'quest_adventurer');
    await createHeroCharacter(agent, 'Гаррет', 'warrior', 'warrior_citadel_oath');

    const initState = await agent.get('/api/v1/idle-rpg/state').expect(200);
    const startingSiteCoins = initState.body.hero.coins_balance as number;

    // Quest relics are hidden from direct storefront purchase
    const shopItems = await agent.get('/api/v1/shop/items').expect(200);
    expect(
      shopItems.body.find((i: { id: string }) => i.id === 'idle_relic_iron_emblem')
    ).toBeUndefined();

    // Accept «Пропавший караван в роще» from Commander Roland in oakshield_citadel
    const accepted = await agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'missing_grove_caravan' })
      .expect(200);
    expect(accepted.body.active_quests).toHaveLength(1);
    expect(accepted.body.active_quests[0]).toMatchObject({
      quest_id: 'missing_grove_caravan',
      stage_id: 'ambush_camp',
      kills_done: 0,
      kills_required: 2,
    });

    // Attempting to choose before completing required kills fails with 400
    await agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'missing_grove_caravan', choice_id: 'charge_front' })
      .expect(400);

    // Travel to hostile Whispering Grove and explicitly enter the battle arena
    await agent
      .post('/api/v1/idle-rpg/travel')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ location_id: 'whispering_grove' })
      .expect(200);
    await agent
      .post('/api/v1/idle-rpg/combat/enter')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    // Simulate 24 offline idle ticks so hero finishes at least 2 multi-tick battles (2-8 ticks each)
    db.prepare('UPDATE idle_rpg_heroes SET last_tick_at_ms = ? WHERE user_id = ?').run(
      Date.now() - IDLE_RPG_TICK_INTERVAL_MS * 24,
      userId
    );

    const afterTick = await agent
      .post('/api/v1/idle-rpg/tick')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    expect(afterTick.body.idle_report.ticks_processed).toBeGreaterThanOrEqual(1);
    expect(afterTick.body.hero.battles_won).toBeGreaterThanOrEqual(2);

    // Ensure kills_done reached requiredKills (2)
    const activeAfterCombat = afterTick.body.active_quests.find(
      (q: { quest_id: string }) => q.quest_id === 'missing_grove_caravan'
    );
    expect(activeAfterCombat.kills_done).toBeGreaterThanOrEqual(2);

    // Return to Commander Roland in Oakshield Citadel to resolve the quest dialogue choices
    await agent
      .post('/api/v1/idle-rpg/travel')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ location_id: 'oakshield_citadel' })
      .expect(200);

    // Stage 1: Resolve stat-check choice (d20 + strength + warrior class bonus)
    const stage1 = await agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'missing_grove_caravan', choice_id: 'charge_front' })
      .expect(200);

    expect(stage1.body.completion).toBeNull();
    expect(stage1.body.outcome).toMatchObject({
      stat: 'strength',
      dc: 18,
      class_bonus: 4,
    });
    expect(stage1.body.outcome.roll).toBeGreaterThanOrEqual(1);
    expect(stage1.body.outcome.roll).toBeLessThanOrEqual(20);
    expect(stage1.body.state.active_quests[0].stage_id).toBe('vault_chest');

    // Stage 2: Complete quest and claim dual RPG + Site rewards!
    const stage2 = await agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'missing_grove_caravan', choice_id: 'return_sealed' })
      .expect(200);

    expect(stage2.body.completion).toMatchObject({
      quest_id: 'missing_grove_caravan',
      site_coins_awarded: 6,
      site_coins_capped: false,
      site_item_awarded: {
        item_id: 'idle_relic_iron_emblem',
        name: 'Печать Стража Цитадели',
        quantity: 1,
      },
    });
    expect(stage2.body.completion.rpg_items_awarded).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'hunters_longbow' })])
    );
    expect(stage2.body.state.completed_quest_ids).toContain('missing_grove_caravan');
    expect(stage2.body.state.hero.coins_balance).toBe(startingSiteCoins + 6);
    expect(stage2.body.state.hero.site_coins_earned_today).toBe(6);

    // Verify site transaction ledger records real е-баллы from Idle RPG
    const txRes = await agent.get('/api/v1/me/transactions').expect(200);
    expect(txRes.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: 'minigame_reward',
          related_game_id: 'idle_rpg',
          related_game_title: 'Хроники Элдории (Idle RPG)',
          amount: 6,
        }),
      ])
    );

    // Verify trophy relic arrived in real site inventory and can be mounted on the Den wall!
    const siteInventory = await agent.get('/api/v1/shop/inventory').expect(200);
    expect(siteInventory.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          item_id: 'idle_relic_iron_emblem',
          quantity: 1,
        }),
      ])
    );

    const wallRes = await agent
      .post('/api/v1/den/wall')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'idle_relic_iron_emblem', x_percent: 50, y_percent: 45, width_percent: 25 })
      .expect(201);
    expect(wallRes.body.placements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ item_id: 'idle_relic_iron_emblem' }),
      ])
    );

    // Cannot accept already completed non-repeatable story quest again
    await agent
      .post('/api/v1/idle-rpg/travel')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ location_id: 'oakshield_citadel' })
      .expect(200);
    await agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'missing_grove_caravan' })
      .expect(409);

    // Rest in peaceful citadel starts sleep, and waking after sleep completes restores full HP
    db.prepare('UPDATE idle_rpg_heroes SET hp = 10 WHERE user_id = ?').run(userId);
    const restRes = await agent
      .post('/api/v1/idle-rpg/rest')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(restRes.body.hero.is_sleeping).toBe(true);
    expect(restRes.body.hero.hp).toBeLessThan(restRes.body.hero.max_hp);

    db.prepare('UPDATE idle_rpg_heroes SET sleep_ends_at_ms = ? WHERE user_id = ?').run(
      Date.now() - 1000,
      userId
    );
    const wakeRes = await agent
      .post('/api/v1/idle-rpg/wake')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(wakeRes.body.hero.is_sleeping).toBe(false);
    expect(wakeRes.body.hero.hp).toBe(wakeRes.body.hero.max_hp);
  });

  it('строго соблюдает дневной лимит начисления е-баллов за квесты', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { agent, userId } = await createAuthedUser(app, 'cap_tester');
    await createHeroCharacter(agent, 'Лимитер');

    await agent.get('/api/v1/idle-rpg/state').expect(200);

    // Pre-fill today's RPG coin rewards near daily cap (28 of 30)
    const todayKey = new Date().toISOString().slice(0, 10);
    db.prepare(
      `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
       VALUES (?, ?, 'minigame_reward', 'idle_rpg', ?)`
    ).run(userId, IDLE_RPG_SITE_COINS_DAILY_LIMIT - 2, todayKey);

    await agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'miras_forgotten_grimoire' })
      .expect(200);

    // Mark required kill done directly for fast cap test
    db.prepare(
      `UPDATE idle_rpg_quests SET kills_done = 1 WHERE user_id = ? AND quest_id = 'miras_forgotten_grimoire'`
    ).run(userId);

    const complete = await agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'miras_forgotten_grimoire', choice_id: 'collect_amber_spores' })
      .expect(200);

    // Quest normally awards 5 е-баллы, but only 2 left under daily cap
    expect(complete.body.completion.site_coins_awarded).toBe(2);
    expect(complete.body.completion.site_coins_capped).toBe(true);
    expect(complete.body.completion.site_item_awarded?.item_id).toBe('idle_relic_forest_amber');
    expect(complete.body.state.hero.site_coins_earned_today).toBe(IDLE_RPG_SITE_COINS_DAILY_LIMIT);
  });

  it('показывает создание персонажа при первом входе, валидирует поля, выдаёт классовые предыстории с учётом пола и запрещает повторное создание', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    // Unauthenticated character creation must fail
    await request(app)
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Селена',
        gender: 'female',
        starting_class: 'rogue',
        backstory_id: 'rogue_silver_tongue',
      })
      .expect(401);

    const { agent } = await createAuthedUser(app, 'fresh_hero');

    // First entry returns character_created = false
    const firstState = await agent.get('/api/v1/idle-rpg/state').expect(200);
    expect(firstState.body.hero.character_created).toBe(false);

    // Reject invalid payloads (short name, HTML/script chars, invalid gender, invalid/prototype class & backstory, cross-class backstory)
    await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'А',
        gender: 'female',
        starting_class: 'rogue',
        backstory_id: 'rogue_silver_tongue',
      })
      .expect(400);

    await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: '<script>alert(1)</script>',
        gender: 'female',
        starting_class: 'rogue',
        backstory_id: 'rogue_silver_tongue',
      })
      .expect(400);

    await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Селена',
        gender: 'dragon',
        starting_class: 'rogue',
        backstory_id: 'rogue_silver_tongue',
      })
      .expect(400);

    await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Селена',
        gender: 'female',
        starting_class: 'toString',
        backstory_id: 'rogue_silver_tongue',
      })
      .expect(400);

    await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Селена',
        gender: 'female',
        starting_class: 'rogue',
        backstory_id: 'constructor',
      })
      .expect(400);

    // Cross-class backstory pairing must be rejected with 400
    await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Селена',
        gender: 'female',
        starting_class: 'rogue',
        backstory_id: 'warrior_citadel_oath',
      })
      .expect(400);

    // Valid creation: female Rogue with rogue_silver_tongue (+3 charisma, +1 agility, +20 starting gold, female copy)
    const created = await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: '  Селена  Вейл ',
        gender: 'female',
        starting_class: 'rogue',
        backstory_id: 'rogue_silver_tongue',
      })
      .expect(201);

    expect(created.body.hero).toMatchObject({
      character_created: true,
      character_name: 'Селена Вейл',
      gender: 'female',
      class_id: 'rogue',
      backstory_id: 'rogue_silver_tongue',
      gold: 65, // 45 base + 20 rogue_silver_tongue bonus
    });
    expect(created.body.hero.backstory_info.name).toBe('Искусная интриганка');
    expect(created.body.hero.stats.charisma).toBeGreaterThanOrEqual(8);
    expect(
      created.body.inventory.some(
        (i: { template_id: string; equipped_slot: string | null }) =>
          i.template_id === 'worn_daggers' && i.equipped_slot === 'weapon'
      )
    ).toBe(true);

    // Second creation attempt must be blocked with 409 Conflict
    await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Другое Имя',
        gender: 'male',
        starting_class: 'mage',
        backstory_id: 'mage_rune_tower',
      })
      .expect(409);

    // Verify all 6 starter classes have 3 unique backstories, distinct male/female copy, and derive their exact class
    for (const starter of ['warrior', 'barbarian', 'mage', 'ranger', 'rogue', 'wanderer'] as const) {
      const maleStories = getBackstoriesForClass(starter, 'male');
      const femaleStories = getBackstoriesForClass(starter, 'female');
      expect(maleStories).toHaveLength(3);
      expect(femaleStories).toHaveLength(3);
      expect(maleStories[0].name).not.toBe(femaleStories[0].name);

      const { agent: clsAgent } = await createAuthedUser(app, `starter_${starter}`);
      const res = await clsAgent
        .post('/api/v1/idle-rpg/character')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          character_name: `Герой ${starter}`,
          gender: 'male',
          starting_class: starter,
          backstory_id: maleStories[0].id,
        })
        .expect(201);
      expect(res.body.hero.class_id).toBe(starter);
      expect(res.body.hero.backstory_info.name).toBe(maleStories[0].name);
    }
  });

  it('возвращает созданного героя Элдории в состоянии Берлоги владельца и при визите других игроков', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const { agent: ownerAgent, userId: ownerId } = await createAuthedUser(app, 'den_hero_owner');
    const { agent: guestAgent } = await createAuthedUser(app, 'den_hero_guest');

    // Before character creation, Den returns rpg_hero: null
    const denBefore = await ownerAgent.get('/api/v1/den').expect(200);
    expect(denBefore.body.rpg_hero).toBeNull();

    // Create female Mage hero
    await ownerAgent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Аурелия',
        gender: 'female',
        starting_class: 'mage',
        backstory_id: 'mage_rune_tower',
      })
      .expect(201);

    // Own Den now exposes the created hero with class & gender
    const denAfter = await ownerAgent.get('/api/v1/den').expect(200);
    expect(denAfter.body.rpg_hero).toMatchObject({
      character_name: 'Аурелия',
      gender: 'female',
      class_id: 'mage',
      class_name: 'Маг',
      level: 1,
    });

    // Visiting player also sees the Den owner's created hero
    const guestView = await guestAgent.get(`/api/v1/den/players/${ownerId}`).expect(200);
    expect(guestView.body.rpg_hero).toMatchObject({
      character_name: 'Аурелия',
      gender: 'female',
      class_id: 'mage',
      level: 1,
    });

    // Unequipping weapon, offhand, and armor switches derived class to wanderer in Den immediately
    await ownerAgent
      .post('/api/v1/idle-rpg/unequip')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ slot: 'weapon' })
      .expect(200);
    await ownerAgent
      .post('/api/v1/idle-rpg/unequip')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ slot: 'offhand' })
      .expect(200);
    await ownerAgent
      .post('/api/v1/idle-rpg/unequip')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ slot: 'armor' })
      .expect(200);

    const denWanderer = await ownerAgent.get('/api/v1/den').expect(200);
    expect(denWanderer.body.rpg_hero.class_id).toBe('wanderer');
  });

  it('проводит битвы длительностью 2–8 тиков, пишет урон каждого тика в журнал и накладывает баффы и дебаффы', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const { agent, userId } = await createAuthedUser(app, 'duelist_tester');
    await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Торвальд',
        gender: 'male',
        starting_class: 'warrior',
        backstory_id: 'warrior_citadel_oath',
      })
      .expect(201);

    await agent
      .post('/api/v1/idle-rpg/travel')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ location_id: 'whispering_grove' })
      .expect(200);
    await agent
      .post('/api/v1/idle-rpg/combat/enter')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    // Tick 1: battle must start and NOT end on tick 1 (minimum 2 ticks)
    db.prepare('UPDATE idle_rpg_heroes SET last_tick_at_ms = ? WHERE user_id = ?').run(
      Date.now() - IDLE_RPG_TICK_INTERVAL_MS,
      userId
    );
    const tick1 = await agent
      .post('/api/v1/idle-rpg/tick')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    expect(tick1.body.active_combat).not.toBeNull();
    expect(tick1.body.active_combat.round).toBe(1);
    expect(tick1.body.active_combat.enemy_hp).toBeGreaterThan(0);
    expect(tick1.body.active_combat.enemy_hp).toBeLessThan(tick1.body.active_combat.enemy_max_hp);
    expect(tick1.body.recent_log[0].text).toContain('[Тик 1 ·');
    expect(tick1.body.recent_log[0].text).toContain('урона');

    // Advance tick-by-tick until the first encounter resolves (must finish within 2..8 ticks)
    let ticksInFirstBattle = 1;
    let lastState = tick1.body;
    while (lastState.active_combat !== null && ticksInFirstBattle < 10) {
      db.prepare('UPDATE idle_rpg_heroes SET last_tick_at_ms = ? WHERE user_id = ?').run(
        Date.now() - IDLE_RPG_TICK_INTERVAL_MS,
        userId
      );
      const res = await agent
        .post('/api/v1/idle-rpg/tick')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({})
        .expect(200);
      lastState = res.body;
      ticksInFirstBattle += 1;
    }

    expect(ticksInFirstBattle).toBeGreaterThanOrEqual(2);
    expect(ticksInFirstBattle).toBeLessThanOrEqual(8);
    expect(lastState.active_combat).toBeNull();
    expect(
      lastState.recent_log.some((entry: { text: string }) => /Победа над .* за [2-8] тик/.test(entry.text)) ||
        lastState.hero.location_id === 'oakshield_citadel'
    ).toBe(true);

    // Run 30 more ticks across encounters and confirm buffs/debuffs trigger in combat logs
    if (lastState.hero.location_id !== 'whispering_grove') {
      await agent
        .post('/api/v1/idle-rpg/rest')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({})
        .expect(200);
      await agent
        .post('/api/v1/idle-rpg/travel')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ location_id: 'whispering_grove' })
        .expect(200);
    }
    await agent
      .post('/api/v1/idle-rpg/combat/enter')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    db.prepare('UPDATE idle_rpg_heroes SET last_tick_at_ms = ? WHERE user_id = ?').run(
      Date.now() - IDLE_RPG_TICK_INTERVAL_MS * 30,
      userId
    );
    const afterBurst = await agent
      .post('/api/v1/idle-rpg/tick')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    const hasEffectLog = afterBurst.body.recent_log.some(
      (entry: { kind: string; text: string }) =>
        entry.kind === 'buff' ||
        entry.kind === 'debuff' ||
        /бафф|дебафф|Кровотечение|Пробитая броня|Ошеломление/.test(entry.text)
    );
    expect(hasEffectLog).toBe(true);
  });

  it('реализует комедийную ветку из 25 квестов на 12 печатей, выдаёт сильные баффы, сдачу в хранилище и финал со всеми 12 печатями против дракона', async () => {
    // 1. Static storyline integrity checks
    expect(TALISMAN_STORY_QUESTS).toHaveLength(25);
    const grantedIds = new Set(
      TALISMAN_STORY_QUESTS.map((q) => q.grantsTalismanId).filter(Boolean)
    );
    const submittedIds = new Set(
      TALISMAN_STORY_QUESTS.map((q) => q.submitsTalismanId).filter(Boolean)
    );
    expect(grantedIds.size).toBe(12);
    expect(submittedIds.size).toBe(12);
    for (const tid of RPG_TALISMAN_IDS) {
      expect(grantedIds.has(tid)).toBe(true);
      expect(submittedIds.has(tid)).toBe(true);
    }

    // All 10 previously unused town NPCs participate in giving storyline quests
    const storyNpcIds = new Set(TALISMAN_STORY_QUESTS.map((q) => q.npcId));
    for (const expectedNpc of [
      'mayor_aldrick',
      'artisan_freya',
      'shopkeeper_marta',
      'bard_lucian',
      'innkeeper_bram',
      'informant_silas',
      'priestess_eliara',
      'jeweler_corvus',
      'peddler_zark',
      'chronicler_eldrin',
    ]) {
      expect(storyNpcIds.has(expectedNpc)).toBe(true);
    }

    // Every chapter has dialogues and zero direct mentions of Jackie Chan / cartoon title
    const serializedStory = JSON.stringify(TALISMAN_STORY_QUESTS);
    expect(serializedStory).not.toMatch(/джеки|jackie|шендю|shendu|мультик/i);
    for (const q of TALISMAN_STORY_QUESTS) {
      const stages = Object.values(q.stages);
      expect(stages.some((st) => (st.dialogue?.length ?? 0) >= 2)).toBe(true);
    }

    // 2. End-to-end API flow: Chapter 1 -> buff -> Chapter 2 -> vault -> Chapter 3 -> Chapter 25 finale
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { agent, userId } = await createAuthedUser(app, 'seal_hunter');

    const created = await agent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Артур',
        gender: 'male',
        starting_class: 'rogue',
        backstory_id: 'rogue_silver_tongue',
      })
      .expect(201);

    const baseDamage = created.body.hero.stats.damage as number;
    const baseAgility = created.body.hero.stats.agility as number;
    const baseCrit = created.body.hero.stats.critChance as number;
    expect(created.body.hero.held_talisman_ids).toEqual([]);
    expect(created.body.hero.vaulted_talisman_ids).toEqual([]);

    // Cannot skip ahead to Chapter 2 before finishing Chapter 1
    await agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_02_rooster_deliver' })
      .expect(400);

    // Accept & complete Chapter 1 (Rooster Seal from Mayor Aldrick)
    await agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_01_rooster_find' })
      .expect(200);

    const ch1Done = await agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_01_rooster_find', choice_id: 'rooster_grab_safe' })
      .expect(200);

    expect(ch1Done.body.completion.talisman_granted).toBe('rooster');
    expect(ch1Done.body.state.hero.held_talisman_ids).toEqual(['rooster']);
    expect(ch1Done.body.state.hero.stats.damage).toBe(baseDamage + 12);
    expect(ch1Done.body.state.hero.stats.agility).toBe(baseAgility + 10);
    expect(ch1Done.body.state.hero.stats.critChance).toBe(baseCrit + 12);

    // Accept Chapter 2 (test & vault Rooster Seal), mark 1 grove kill done, complete
    await agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_02_rooster_deliver' })
      .expect(200);

    db.prepare(
      `UPDATE idle_rpg_quests SET kills_done = 1 WHERE user_id = ? AND quest_id = 'talisman_02_rooster_deliver'`
    ).run(userId);

    const ch2Done = await agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_02_rooster_deliver', choice_id: 'rooster_lock_vault' })
      .expect(200);

    expect(ch2Done.body.completion.talisman_submitted).toBe('rooster');
    expect(ch2Done.body.state.hero.held_talisman_ids).toEqual([]);
    expect(ch2Done.body.state.hero.vaulted_talisman_ids).toEqual(['rooster']);

    // Chapter 3 (Ox Seal from Artisan Freya) is now unlocked!
    const ch3Accept = await agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_03_ox_find' })
      .expect(200);
    expect(
      ch3Accept.body.active_quests.some(
        (q: { quest_id: string }) => q.quest_id === 'talisman_03_ox_find'
      )
    ).toBe(true);

    // Simulate reaching Chapter 25 finale: level 5, Chapter 24 completed, in crossroads_sanctuary
    db.prepare(
      `UPDATE idle_rpg_heroes
       SET level = 5, location_id = 'crossroads_sanctuary', vaulted_talismans_json = ?
       WHERE user_id = ?`
    ).run(JSON.stringify(RPG_TALISMAN_IDS), userId);
    db.prepare(
      `INSERT OR REPLACE INTO idle_rpg_quests (user_id, quest_id, status, stage_id, kills_done)
       VALUES (?, 'talisman_24_tiger_deliver', 'completed', 'tiger_vault', 1)`
    ).run(userId);

    const beforeFinale = await agent.get('/api/v1/idle-rpg/state').expect(200);
    const preFinaleDmg = beforeFinale.body.hero.stats.damage as number;
    const preFinaleHp = beforeFinale.body.hero.max_hp as number;

    // Accepting Chapter 25 equips ALL 12 talismans at once!
    const finaleAccepted = await agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_25_dragon_finale' })
      .expect(200);

    expect(finaleAccepted.body.hero.held_talisman_ids).toHaveLength(12);
    expect(finaleAccepted.body.hero.stats.damage).toBeGreaterThan(preFinaleDmg + 100);
    expect(finaleAccepted.body.hero.max_hp).toBeGreaterThan(preFinaleHp + 250);
    expect(finaleAccepted.body.hero.hp).toBe(finaleAccepted.body.hero.max_hp);

    // Move hero to Ashen Citadel Peak (where Eldrin relocated on accept), complete required kills & resolve 2-act dragon battle
    db.prepare(`UPDATE idle_rpg_heroes SET location_id = 'ashen_citadel_peak' WHERE user_id = ?`).run(
      userId
    );
    db.prepare(
      `UPDATE idle_rpg_quests SET kills_done = 2 WHERE user_id = ? AND quest_id = 'talisman_25_dragon_finale'`
    ).run(userId);

    const act1 = await agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_25_dragon_finale', choice_id: 'finale_combo_invisible_beams' })
      .expect(200);
    expect(act1.body.completion).toBeNull();
    expect(
      act1.body.state.active_quests.find(
        (q: { quest_id: string }) => q.quest_id === 'talisman_25_dragon_finale'
      )?.stage_id
    ).toBe('finale_clash');

    const act2 = await agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_25_dragon_finale', choice_id: 'finale_seal_dragon' })
      .expect(200);

    expect(act2.body.completion).toMatchObject({
      quest_id: 'talisman_25_dragon_finale',
      site_item_awarded: {
        item_id: 'idle_relic_dragon_scale',
      },
    });
    expect(act2.body.completion.rpg_items_awarded).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'obsidian_sunblade' })])
    );
    expect(act2.body.state.hero.held_talisman_ids).toEqual([]);
    expect(act2.body.state.hero.vaulted_talisman_ids).toHaveLength(12);
  });

  it('позволяет админу настраивать е-баллы и предметы с флагом «Награда в Элдории» для квестов и строго блокирует обычные предметы', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const { agent: adminAgent, userId: adminId } = await createAuthedUser(app, 'eldoria_admin');
    db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(adminId);
    const { agent: playerAgent } = await createAuthedUser(app, 'eldoria_player');
    await createHeroCharacter(playerAgent, 'Элдорец');

    // Non-admin must receive 403 on all admin Eldoria quest endpoints
    await playerAgent.get('/api/v1/admin/idle-rpg/quests').expect(403);
    await playerAgent
      .patch('/api/v1/admin/idle-rpg/quests/talisman_01_rooster_find/rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ site_coins: 10, site_inventory_item_id: null })
      .expect(403);
    await playerAgent
      .delete('/api/v1/admin/idle-rpg/quests/talisman_01_rooster_find/rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(403);

    // Admin creates one regular shop item (eldoria_reward = false) and one Eldoria reward item (eldoria_reward = true)
    const regularItemRes = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'shop_regular_mug',
        name: 'Обычная кружка клуба',
        description: 'Не отмечена как награда в Элдории',
        category: 'collectible',
        price: 50,
        sell_price: 25,
        eldoria_reward: false,
      })
      .expect(201);
    expect(regularItemRes.body.eldoria_reward).toBe(false);

    const eldoriaItemRes = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'eldoria_golden_feather',
        name: 'Золотое Перо Петуха',
        description: 'Особый сувенир за подвиги в Элдории',
        category: 'collectible',
        price: 100,
        sell_price: 50,
        is_active: false,
        eldoria_reward: true,
      })
      .expect(201);
    expect(eldoriaItemRes.body.eldoria_reward).toBe(true);

    // Eligible items list MUST include eldoria_golden_feather & built-in relics, and MUST exclude shop_regular_mug
    const listRes = await adminAgent.get('/api/v1/admin/idle-rpg/quests').expect(200);
    const eligibleIds = (listRes.body.eligible_items as Array<{ id: string }>).map((i) => i.id);
    expect(eligibleIds).toContain('eldoria_golden_feather');
    expect(eligibleIds).toContain('idle_relic_iron_emblem');
    expect(eligibleIds).not.toContain('shop_regular_mug');

    // Assigning a non-eldoria_reward item must be rejected with 400
    await adminAgent
      .patch('/api/v1/admin/idle-rpg/quests/talisman_01_rooster_find/rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ site_coins: 12, site_inventory_item_id: 'shop_regular_mug' })
      .expect(400);

    // Assigning an eligible eldoria_reward item and custom site_coins succeeds
    const updatedQuestRes = await adminAgent
      .patch('/api/v1/admin/idle-rpg/quests/talisman_01_rooster_find/rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ site_coins: 12, site_inventory_item_id: 'eldoria_golden_feather' })
      .expect(200);
    expect(updatedQuestRes.body).toMatchObject({
      quest_id: 'talisman_01_rooster_find',
      site_coins: 12,
      site_inventory_item_id: 'eldoria_golden_feather',
      site_inventory_item_name: 'Золотое Перо Петуха',
      site_inventory_item_eligible: true,
      is_customized: true,
    });

    // Player sees dynamic quest_rewards in Idle RPG state
    const playerState = await playerAgent.get('/api/v1/idle-rpg/state').expect(200);
    expect(playerState.body.quest_rewards.talisman_01_rooster_find).toEqual({
      site_coins: 12,
      site_inventory_item_id: 'eldoria_golden_feather',
      site_inventory_item_name: 'Золотое Перо Петуха',
    });

    // Completing the quest awards the overridden 12 е-баллы and the configured site inventory item
    await playerAgent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_01_rooster_find' })
      .expect(200);

    const completeRes = await playerAgent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_01_rooster_find', choice_id: 'rooster_grab_safe' })
      .expect(200);

    expect(completeRes.body.completion).toMatchObject({
      quest_id: 'talisman_01_rooster_find',
      site_coins_awarded: 12,
      site_item_awarded: {
        item_id: 'eldoria_golden_feather',
        name: 'Золотое Перо Петуха',
        quantity: 1,
      },
    });

    const siteInv = await playerAgent.get('/api/v1/shop/inventory').expect(200);
    expect(siteInv.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          item_id: 'eldoria_golden_feather',
          quantity: 1,
        }),
      ])
    );

    // Turning OFF eldoria_reward on the item immediately blocks it from being granted to another player
    await adminAgent
      .patch('/api/v1/admin/shop/items/eldoria_golden_feather')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ eldoria_reward: false })
      .expect(200);

    const { agent: player2Agent } = await createAuthedUser(app, 'eldoria_player_2');
    await createHeroCharacter(player2Agent, 'Второй');
    const p2State = await player2Agent.get('/api/v1/idle-rpg/state').expect(200);
    expect(p2State.body.quest_rewards.talisman_01_rooster_find).toEqual({
      site_coins: 12,
      site_inventory_item_id: null,
      site_inventory_item_name: null,
    });

    await player2Agent
      .post('/api/v1/idle-rpg/quests/accept')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_01_rooster_find' })
      .expect(200);

    const p2Complete = await player2Agent
      .post('/api/v1/idle-rpg/quests/choose')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quest_id: 'talisman_01_rooster_find', choice_id: 'rooster_grab_safe' })
      .expect(200);
    expect(p2Complete.body.completion.site_coins_awarded).toBe(12);
    expect(p2Complete.body.completion.site_item_awarded).toBeNull();

    // Resetting quest reward restores defaults cleanly
    const resetRes = await adminAgent
      .delete('/api/v1/admin/idle-rpg/quests/talisman_01_rooster_find/rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);
    expect(resetRes.body.is_customized).toBe(false);
    expect(resetRes.body.site_coins).toBe(resetRes.body.default_site_coins);
  });

  it('кэширует getEldoriaWorldRegistry и сбрасывает кэш при изменении/сбросе сущностей (#51)', async () => {
    const testDb = createDatabase(':memory:');
    db = testDb;
    const app = createApiApp(testDb, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { userId } = await createAuthedUser(app, 'cache_admin_user');
    const first = getEldoriaWorldRegistry(testDb);
    const second = getEldoriaWorldRegistry(testDb);
    expect(second).toBe(first);

    upsertEldoriaEntity(
      testDb,
      'npc',
      {
        id: 'cache_test_npc',
        name: 'Тестовый Страж Кэша',
        roleTitle: 'Хранитель',
        locationId: 'crossroads_sanctuary',
        greeting: 'Привет!',
      },
      { id: userId, username: 'cache_admin_user' }
    );
    const afterUpsert = getEldoriaWorldRegistry(testDb);
    expect(afterUpsert).not.toBe(first);
    expect(afterUpsert.npcMap['cache_test_npc']?.name).toBe('Тестовый Страж Кэша');

    deleteOrResetEldoriaEntity(testDb, 'npc', 'cache_test_npc');
    const afterDelete = getEldoriaWorldRegistry(testDb);
    expect(afterDelete).not.toBe(afterUpsert);
    expect(afterDelete.npcMap['cache_test_npc']).toBeUndefined();
  });

  it('блокирует снятие вещи компаньона при истощении, блокирует замковые игры в бою и хранит слоты в SQLite (#54)', async () => {
    const testDb = createDatabase(':memory:');
    db = testDb;
    const app = createApiApp(testDb, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { agent, userId } = await createAuthedUser(app, 'castle_guards_hero');
    await createHeroCharacter(agent, 'Гвардеец');

    // Equip companion item and exhaust hero (100% fatigue) -> unequipCompanionSlot must throw 400
    testDb
      .prepare(
        `INSERT INTO idle_rpg_companions (user_id, npc_id, slot_index, hp)
         VALUES (?, 'manya', 0, 100)`
      )
      .run(userId);
    testDb
      .prepare(
        `INSERT INTO idle_rpg_inventory (user_id, template_id, equipped_slot, companion_npc_id)
         VALUES (?, 'iron_shortsword', 'weapon', 'manya')`
      )
      .run(userId);
    testDb.prepare(`UPDATE idle_rpg_heroes SET fatigue = 1000 WHERE user_id = ?`).run(userId);

    expect(() => unequipCompanionSlot(testDb, userId, 'manya', 'weapon')).toThrow(/устал/i);

    // Move hero into unlocked player_castle with gold and active combat
    testDb
      .prepare(
        `UPDATE idle_rpg_heroes
         SET fatigue = 0,
             gold = 500,
             location_id = 'player_castle',
             castle_visited = 1,
             active_combat_json = '{"enemy_id":"slime","enemy_hp":10}'
         WHERE user_id = ?`
      )
      .run(userId);

    expect(() => spinCastleSlots(testDb, userId, 10)).toThrow(/боя/i);
    expect(() => startCastleDicePokerRound(testDb, userId, 10)).toThrow(/боя/i);

    // Clear combat -> spin Runic Slots and verify persistence in idle_rpg_castle_sessions
    testDb.prepare(`UPDATE idle_rpg_heroes SET active_combat_json = NULL WHERE user_id = ?`).run(
      userId
    );
    const spinResult = spinCastleSlots(testDb, userId, 10);
    expect(spinResult.spin.spins_played).toBe(1);

    const dbSession = testDb
      .prepare(
        `SELECT state_json FROM idle_rpg_castle_sessions
         WHERE user_id = ? AND game_type = 'slots'`
      )
      .get(userId) as { state_json: string } | undefined;
    expect(dbSession).toBeDefined();

    const restored = getCastleSlotsState(testDb, userId);
    expect(restored.spin.spins_played).toBe(1);
    expect(restored.spin.bet).toBe(10);
  });

  it('синхронизирует castle_visited = 1 при телепорте героя в player_castle через выбор квеста (#56)', async () => {
    const testDb = createDatabase(':memory:');
    db = testDb;
    const app = createApiApp(testDb, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { agent, userId } = await createAuthedUser(app, 'castle_teleport_hero');
    await createHeroCharacter(agent, 'Телепортер');

    upsertEldoriaEntity(
      testDb,
      'quest',
      {
        id: 'test_castle_tp_quest',
        title: 'Путь в Замок',
        summary: 'Тестовый телепорт в замок игрока.',
        npcId: 'elder_eldrin',
        locationId: 'crossroads_sanctuary',
        minLevel: 1,
        requiredKills: 0,
        initialStageId: 'start',
        stages: {
          start: {
            id: 'start',
            title: 'Портал',
            narrative: 'Отправиться в замок?',
            choices: [
              {
                id: 'go_castle',
                label: 'В замок',
                description: 'Шагнуть в портал замка',
                successNarrative: 'Вы в замке.',
                successNextStageId: 'arrived',
                teleportHeroLocationIdOnSuccess: 'player_castle',
              },
            ],
          },
          arrived: {
            id: 'arrived',
            title: 'Замок',
            narrative: 'Вы прибыли в замок.',
            choices: [
              {
                id: 'finish',
                label: 'Завершить',
                description: 'Завершить визит',
                successNarrative: 'Готово.',
                successNextStageId: null,
              },
            ],
          },
        },
        rewards: { xp: 10, gold: 10, siteCoins: 0 },
      },
      { id: userId, username: 'castle_teleport_hero' }
    );

    testDb
      .prepare(`UPDATE idle_rpg_heroes SET location_id = 'crossroads_sanctuary' WHERE user_id = ?`)
      .run(userId);
    testDb
      .prepare(
        `INSERT INTO idle_rpg_quests (user_id, quest_id, status, stage_id, kills_done)
         VALUES (?, 'test_castle_tp_quest', 'active', 'start', 0)`
      )
      .run(userId);

    const res = resolveQuestChoice(testDb, userId, 'test_castle_tp_quest', 'go_castle');
    expect(res.state.hero.location_id).toBe('player_castle');
    expect(res.state.hero.castle_visited).toBe(true);

    const row = testDb
      .prepare('SELECT location_id, castle_visited FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as { location_id: string; castle_visited: number };
    expect(row).toEqual({ location_id: 'player_castle', castle_visited: 1 });
  });
});




