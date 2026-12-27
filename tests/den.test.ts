import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, runMigrations, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';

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

async function setupUserAndAdmin(app: ReturnType<typeof createApiApp>) {
  const adminAgent = request.agent(app);
  const userAgent = request.agent(app);

  await adminAgent
    .post('/api/v1/auth/setup-admin')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'den_admin', password: 'StrongPassword123!' })
    .expect(201);

  const userReg = await userAgent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'den_owner', password: 'OwnerPassword123!' })
    .expect(201);
  await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

  const userId = (userReg.body.id ?? userReg.body.user?.id) as number;
  expect(typeof userId).toBe('number');

  return { adminAgent, userAgent, userId };
}

describe('Берлога (Den) и настройка коллекционных картин на стену', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  function createTestApp() {
    db = createDatabase(':memory:');
    runMigrations(db);
    return createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
  }

  it('allows admin to enable wall_mountable only on collectibles and resets it if category changes', async () => {
    const app = createTestApp();
    const { adminAgent } = await setupUserAndAdmin(app);

    const createCollectible = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'poster_dino_panorama',
        name: 'Панорама мезозоя',
        category: 'collectible',
        price: 15,
        sellable: true,
        sell_price: 7,
        wall_mountable: true,
      })
      .expect(201);

    expect(createCollectible.body.wall_mountable).toBe(true);

    // Non-collectible item ignores wall_mountable=true
    const createPepega = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'pepega_not_wall',
        name: 'Обычная пепега',
        category: 'pepega',
        price: 10,
        wall_mountable: true,
      })
      .expect(201);

    expect(createPepega.body.wall_mountable).toBe(false);

    // Switching collectible to another category resets wall_mountable to false
    const changedCategory = await adminAgent
      .patch('/api/v1/admin/shop/items/poster_dino_panorama')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ category: 'boost' })
      .expect(200);

    expect(changedCategory.body.wall_mountable).toBe(false);

    // Switching back and enabling works
    const restored = await adminAgent
      .patch('/api/v1/admin/shop/items/poster_dino_panorama')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ category: 'collectible', wall_mountable: true })
      .expect(200);

    expect(restored.body.wall_mountable).toBe(true);
  });

  it('supports hanging, moving, resizing, framing, removing, and auto-pruning sold wall collectibles', async () => {
    const app = createTestApp();
    const { adminAgent, userAgent, userId } = await setupUserAndAdmin(app);

    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: userId, amount: 200 })
      .expect(201);

    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'art_portrait_tall',
        name: 'Вертикальный портрет Ти-Рекса',
        category: 'collectible',
        price: 20,
        sellable: true,
        sell_price: 10,
        wall_mountable: true,
      })
      .expect(201);

    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'collectible_statue',
        name: 'Статуэтка (не для стены)',
        category: 'collectible',
        price: 10,
        wall_mountable: false,
      })
      .expect(201);

    // Buy 2 copies of the mountable art and 1 copy of the non-mountable collectible
    await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'art_portrait_tall', quantity: 2 })
      .expect(201);

    await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'collectible_statue', quantity: 1 })
      .expect(201);

    // Non-mountable collectible cannot be hung
    await userAgent
      .post('/api/v1/den/wall')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'collectible_statue' })
      .expect(400);

    // Initial den state lists only wall_mountable owned items
    const initialDen = await userAgent.get('/api/v1/den').expect(200);
    expect(initialDen.body.placements).toHaveLength(0);
    expect(initialDen.body.available_items).toHaveLength(1);
    expect(initialDen.body.available_items[0].item_id).toBe('art_portrait_tall');
    expect(initialDen.body.available_items[0].owned_quantity).toBe(2);

    // Hang first copy
    const hung1 = await userAgent
      .post('/api/v1/den/wall')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        item_id: 'art_portrait_tall',
        x_percent: 32.5,
        y_percent: 45,
        width_percent: 28,
        frame_style: 'wood',
      })
      .expect(201);

    expect(hung1.body.placements).toHaveLength(1);
    const firstId = hung1.body.placements[0].id as number;
    expect(hung1.body.placements[0].frame_style).toBe('wood');
    expect(hung1.body.placements[0].width_percent).toBe(28);

    // Hang second copy
    const hung2 = await userAgent
      .post('/api/v1/den/wall')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'art_portrait_tall', frame_style: 'none' })
      .expect(201);
    expect(hung2.body.placements).toHaveLength(2);

    // Third copy rejected because user only owns 2
    await userAgent
      .post('/api/v1/den/wall')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'art_portrait_tall' })
      .expect(400);

    // Move, resize, reframe, and raise z-index of first picture
    const updated = await userAgent
      .patch(`/api/v1/den/wall/${firstId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        x_percent: 64.25,
        y_percent: 52.5,
        width_percent: 40,
        frame_style: 'gold',
        bring_to_front: true,
      })
      .expect(200);

    const movedPlacement = updated.body.placements.find(
      (p: { id: number }) => p.id === firstId
    );
    expect(movedPlacement.x_percent).toBe(64.25);
    expect(movedPlacement.y_percent).toBe(52.5);
    expect(movedPlacement.width_percent).toBe(40);
    expect(movedPlacement.frame_style).toBe('gold');
    expect(movedPlacement.z_index).toBeGreaterThan(1);

    // Selling 1 copy automatically prunes wall placements down to 1 on next GET /den
    await userAgent
      .post('/api/v1/shop/inventory/art_portrait_tall/sell')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quantity: 1 })
      .expect(200);

    const afterSell = await userAgent.get('/api/v1/den').expect(200);
    expect(afterSell.body.placements).toHaveLength(1);
    expect(afterSell.body.available_items[0].owned_quantity).toBe(1);
    expect(afterSell.body.available_items[0].placed_count).toBe(1);

    // Delete remaining placement
    const remainingId = afterSell.body.placements[0].id as number;
    const afterDelete = await userAgent
      .delete(`/api/v1/den/wall/${remainingId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);
    expect(afterDelete.body.placements).toHaveLength(0);
  });

  it('allows authenticated users to list players and visit another player den in read-only mode without exposing private inventory', async () => {
    const app = createTestApp();
    const { adminAgent, userAgent, userId } = await setupUserAndAdmin(app);

    const visitorAgent = request.agent(app);
    await visitorAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'den_visitor', password: 'VisitorPassword123!' })
      .expect(201);
    await visitorAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: userId, amount: 100 })
      .expect(201);

    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'castle_banner_art',
        name: 'Знамя замка',
        category: 'collectible',
        price: 15,
        wall_mountable: true,
      })
      .expect(201);

    await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'castle_banner_art', quantity: 2 })
      .expect(201);

    const hung = await userAgent
      .post('/api/v1/den/wall')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'castle_banner_art', x_percent: 45, y_percent: 50, frame_style: 'gold' })
      .expect(201);
    const ownerPlacementId = hung.body.placements[0].id as number;

    // Visitor lists available Den players (self first, then players with pictures)
    const playersRes = await visitorAgent.get('/api/v1/den/players').expect(200);
    expect(playersRes.body[0].username).toBe('den_visitor');
    expect(playersRes.body[0].is_current_user).toBe(true);
    const ownerEntry = playersRes.body.find((p: { id: number }) => p.id === userId);
    expect(ownerEntry).toBeDefined();
    expect(ownerEntry.username).toBe('den_owner');
    expect(ownerEntry.placed_count).toBe(1);
    expect(ownerEntry.is_current_user).toBe(false);

    // Visitor views den_owner's room: sees hung paintings, but NOT unhung private inventory
    const visitRes = await visitorAgent.get(`/api/v1/den/players/${userId}`).expect(200);
    expect(visitRes.body.owner).toEqual({ id: userId, username: 'den_owner' });
    expect(visitRes.body.is_owner).toBe(false);
    expect(visitRes.body.placements).toHaveLength(1);
    expect(visitRes.body.placements[0].item_id).toBe('castle_banner_art');
    expect(visitRes.body.available_items).toEqual([]);

    // Visitor cannot modify or delete owner's placement
    await visitorAgent
      .patch(`/api/v1/den/wall/${ownerPlacementId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ x_percent: 10 })
      .expect(404);

    await visitorAgent
      .delete(`/api/v1/den/wall/${ownerPlacementId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(404);

    // Non-existent player returns 404
    await visitorAgent.get('/api/v1/den/players/999999').expect(404);
  });

  it('resolves hero class on /api/v1/den and /api/v1/den/players/:userId ignoring companion equipment', async () => {
    const app = createTestApp();
    const { userAgent, userId } = await setupUserAndAdmin(app);

    const visitorAgent = request.agent(app);
    await visitorAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'den_class_visitor', password: 'VisitorPassword123!' })
      .expect(201);
    await visitorAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    await userAgent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Мрачный Маг',
        gender: 'male',
        starting_class: 'mage',
        backstory_id: 'mage_rune_tower',
      })
      .expect(201);

    // Clear starter equipped items and equip hero with necromancer gear
    db!.prepare('DELETE FROM idle_rpg_inventory WHERE user_id = ?').run(userId);
    const insertItem = db!.prepare(
      `INSERT INTO idle_rpg_inventory (instance_id, user_id, template_id, equipped_slot, companion_npc_id)
       VALUES (?, ?, ?, ?, ?)`
    );

    insertItem.run('hero_weapon_necro', userId, 'marsh_bone_staff', 'weapon', null);
    insertItem.run('hero_offhand_necro', userId, 'tome_of_ashes', 'offhand', null);
    insertItem.run('hero_armor_necro', userId, 'ashen_archmage_vestments', 'armor', null);
    insertItem.run('hero_helm_necro', userId, 'runic_circlet', 'helm', null);

    // Equip companion with full barbarian gear (must NOT pollute hero's class)
    insertItem.run('comp_weapon_barb', userId, 'volcanic_greataxe', 'weapon', 'manya');
    insertItem.run('comp_armor_barb', userId, 'ironhide_berserker_harness', 'armor', 'manya');
    insertItem.run('comp_helm_barb', userId, 'horned_warhelm', 'helm', 'manya');

    const rpgStateRes = await userAgent.get('/api/v1/idle-rpg/state').expect(200);
    const expectedClassId = rpgStateRes.body.hero.class_id as string;
    expect(expectedClassId).toBe('necromancer');

    const ownDenRes = await userAgent.get('/api/v1/den').expect(200);
    expect(ownDenRes.body.rpg_hero).not.toBeNull();
    expect(ownDenRes.body.rpg_hero.class_id).toBe(expectedClassId);
    expect(ownDenRes.body.rpg_hero.class_name).toBe('Некромант');

    const visitDenRes = await visitorAgent.get(`/api/v1/den/players/${userId}`).expect(200);
    expect(visitDenRes.body.rpg_hero).not.toBeNull();
    expect(visitDenRes.body.rpg_hero.class_id).toBe(expectedClassId);
    expect(visitDenRes.body.rpg_hero.class_name).toBe('Некромант');
  });
});

