import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';

process.env.NODE_ENV = 'test';

describe('Админский просмотр игроков Элдории', () => {
  it('защищает маршруты авторизацией/правами админа и возвращает характеристики, ресурсы, инвентарь и статистику', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);

    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'eldoria_admin', password: 'password123' })
      .expect(201);

    const aliceAgent = request.agent(app);
    await aliceAgent
      .post('/api/v1/auth/register')
      .send({ username: 'alice_hero', password: 'password123', accepted_terms: true })
      .expect(201);
    await aliceAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const bobAgent = request.agent(app);
    await bobAgent
      .post('/api/v1/auth/register')
      .send({ username: 'bob_new', password: 'password123', accepted_terms: true })
      .expect(201);
    await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // Unauthenticated & non-admin blocked
    await request(app).get('/api/v1/admin/idle-rpg/players').expect(401);
    await request(app).get('/api/v1/admin/idle-rpg/players/1').expect(401);
    await aliceAgent.get('/api/v1/admin/idle-rpg/players').expect(403);
    await aliceAgent.get('/api/v1/admin/idle-rpg/players/1').expect(403);

    // Alice creates a hero
    await aliceAgent
      .post('/api/v1/idle-rpg/character')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        character_name: 'Алиса Воитель',
        gender: 'female',
        starting_class: 'warrior',
        backstory_id: 'warrior_citadel_oath',
      })
      .expect(201);

    const aliceRow = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get('alice_hero') as { id: number };
    const bobRow = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get('bob_new') as { id: number };

    // Seed castle materials & stats for Alice
    db.prepare(
      `INSERT OR REPLACE INTO idle_rpg_castle_materials (user_id, wood, metal, stone, luxury)
       VALUES (?, 120, 45, 80, 12)`
    ).run(aliceRow.id);
    db.prepare(
      'UPDATE idle_rpg_heroes SET battles_won = 7, quests_completed_count = 3, gold = 320 WHERE user_id = ?'
    ).run(aliceRow.id);

    // Admin lists players: Alice (with hero) appears before Bob (no hero)
    const listRes = await adminAgent.get('/api/v1/admin/idle-rpg/players').expect(200);
    expect(Array.isArray(listRes.body)).toBe(true);
    const aliceSummary = listRes.body.find((p: { user_id: number }) => p.user_id === aliceRow.id);
    const bobSummary = listRes.body.find((p: { user_id: number }) => p.user_id === bobRow.id);

    expect(aliceSummary.character_created).toBe(true);
    expect(aliceSummary.character_name).toBe('Алиса Воитель');
    expect(aliceSummary.gold).toBe(320);
    expect(aliceSummary.battles_won).toBe(7);
    expect(aliceSummary.quests_completed_count).toBe(3);
    expect(aliceSummary.materials).toEqual({ wood: 120, metal: 45, stone: 80, luxury: 12 });

    expect(bobSummary.character_created).toBe(false);
    expect(bobSummary.materials).toEqual({ wood: 0, metal: 0, stone: 0, luxury: 0 });

    // Admin inspects Alice details
    const detailRes = await adminAgent
      .get(`/api/v1/admin/idle-rpg/players/${aliceRow.id}`)
      .expect(200);
    expect(detailRes.body.user.username).toBe('alice_hero');
    expect(detailRes.body.hero.character_name).toBe('Алиса Воитель');
    expect(detailRes.body.hero.stats.damage).toBeGreaterThan(0);
    expect(detailRes.body.hero.stats.maxHp).toBeGreaterThan(0);
    expect(detailRes.body.castle.materials).toEqual({ wood: 120, metal: 45, stone: 80, luxury: 12 });
    expect(detailRes.body.inventory.length).toBeGreaterThan(0);
    expect(detailRes.body.statistics.battles_won).toBe(7);
    expect(detailRes.body.statistics.quests_completed_count).toBe(3);
    expect(detailRes.body.statistics.total_castle_materials).toBe(257);

    // Inspecting Bob does not create DB rows (read-only)
    const bobDetail = await adminAgent
      .get(`/api/v1/admin/idle-rpg/players/${bobRow.id}`)
      .expect(200);
    expect(bobDetail.body.hero.character_created).toBe(false);
    const bobHeroRow = db
      .prepare('SELECT 1 FROM idle_rpg_heroes WHERE user_id = ?')
      .get(bobRow.id);
    expect(bobHeroRow).toBeUndefined();
    const bobMatRow = db
      .prepare('SELECT 1 FROM idle_rpg_castle_materials WHERE user_id = ?')
      .get(bobRow.id);
    expect(bobMatRow).toBeUndefined();

    // Validation
    await adminAgent.get('/api/v1/admin/idle-rpg/players/invalid').expect(400);
    await adminAgent.get('/api/v1/admin/idle-rpg/players/999999').expect(404);
  });
});
