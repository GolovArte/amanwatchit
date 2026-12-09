import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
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

describe('Коллекции на странице Просмотр (Watched Collections)', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('создаёт коллекцию, обновляет отзыв/оценку/состав, изолирует домены и безопасно удаляет без потери тайтлов', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const aliceAgent = request.agent(app);
    const bobAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    const aliceUser = await aliceAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'Alice', password: 'password123' })
      .expect(201);

    await bobAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'Bob', password: 'password123' })
      .expect(201);

    // Alice adds 3 movies and 1 game
    const hp1 = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Гарри Поттер и философский камень',
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2025-01',
        rating: 9,
      })
      .expect(201);

    const hp2 = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Гарри Поттер и Тайная комната',
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2025-02',
        rating: 8,
      })
      .expect(201);

    const hp3 = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Гарри Поттер и узник Азкабана',
        category: 'movie',
        watch_status: 'plan_to_watch',
        watched_date: '2025-03',
      })
      .expect(201);

    const hp4 = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Гарри Поттер и Кубок огня',
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2025-04',
        rating: 9,
      })
      .expect(201);

    const game1 = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'The Witcher 3',
        category: 'game',
        media_type: 'game',
        watch_status: 'watched',
        watched_date: '2025-03',
        rating: 10,
      })
      .expect(201);

    // Bob adds a movie
    const bobMovie = await bobAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Властелин колец',
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2025-01',
      })
      .expect(201);

    // Rejects adding entries from non-watched categories (plan_to_watch / watching)
    await aliceAgent
      .post('/api/v1/watched/collections')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'С запланированным',
        media_domain: 'video',
        entry_ids: [hp1.body.id, hp3.body.id],
      })
      .expect(400);

    // Rejects mixing video and game entries in one collection
    await aliceAgent
      .post('/api/v1/watched/collections')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Смешанная коллекция',
        media_domain: 'video',
        entry_ids: [hp1.body.id, game1.body.id],
      })
      .expect(400);

    // Rejects adding another user's watched entry
    await aliceAgent
      .post('/api/v1/watched/collections')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Чужой тайтл',
        media_domain: 'video',
        entry_ids: [bobMovie.body.id],
      })
      .expect(403);

    // Alice creates Harry Potter collection with review and rating
    const createdRes = await aliceAgent
      .post('/api/v1/watched/collections')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Гарри Поттер',
        media_domain: 'video',
        rating: 10,
        notes: 'Любимая новогодняя серия для пересмотра всей компанией.',
        entry_ids: [hp1.body.id, hp2.body.id],
      })
      .expect(201);

    const collectionId: number = createdRes.body.id;
    expect(createdRes.body.name).toBe('Гарри Поттер');
    expect(createdRes.body.user_id).toBe(aliceUser.body.id);
    expect(createdRes.body.username).toBe('Alice');
    expect(createdRes.body.rating).toBe(10);
    expect(createdRes.body.notes).toBe('Любимая новогодняя серия для пересмотра всей компанией.');
    expect(createdRes.body.entry_ids).toEqual([hp1.body.id, hp2.body.id]);

    // List collections filtered by media_domain
    const videoCols = await bobAgent
      .get('/api/v1/watched/collections?media_domain=video')
      .expect(200);
    expect(videoCols.body).toHaveLength(1);
    expect(videoCols.body[0].id).toBe(collectionId);

    const gameCols = await bobAgent
      .get('/api/v1/watched/collections?media_domain=game')
      .expect(200);
    expect(gameCols.body).toHaveLength(0);

    // Bob cannot edit or delete Alice's collection
    await bobAgent
      .patch(`/api/v1/watched/collections/${collectionId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ notes: 'Хак' })
      .expect(403);

    await bobAgent
      .delete(`/api/v1/watched/collections/${collectionId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send()
      .expect(403);

    // Alice updates collection note, rating, and adds hp4 (watched)
    const updatedRes = await aliceAgent
      .patch(`/api/v1/watched/collections/${collectionId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Сага о Гарри Поттере',
        rating: 9,
        notes: 'Отличная серия — все части пересмотрены!',
        entry_ids: [hp1.body.id, hp2.body.id, hp4.body.id],
      })
      .expect(200);

    expect(updatedRes.body.name).toBe('Сага о Гарри Поттере');
    expect(updatedRes.body.rating).toBe(9);
    expect(updatedRes.body.notes).toBe('Отличная серия — все части пересмотрены!');
    expect(updatedRes.body.entry_ids).toEqual([hp1.body.id, hp2.body.id, hp4.body.id]);

    // Moving hp4 out of 'watched' (e.g., to 'watching') automatically unlinks it from the collection
    await aliceAgent
      .patch(`/api/v1/watched/${hp4.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ watch_status: 'watching' })
      .expect(200);

    const afterStatusMove = await aliceAgent
      .get('/api/v1/watched/collections?media_domain=video')
      .expect(200);
    expect(afterStatusMove.body[0].entry_ids).toEqual([hp1.body.id, hp2.body.id]);

    // Deleting the collection preserves all underlying watched entries
    await aliceAgent
      .delete(`/api/v1/watched/collections/${collectionId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);

    const colsAfterDelete = await aliceAgent
      .get('/api/v1/watched/collections?media_domain=video')
      .expect(200);
    expect(colsAfterDelete.body).toHaveLength(0);

    const watchedAfterDelete = await aliceAgent
      .get(`/api/v1/watched?user_id=${aliceUser.body.id}`)
      .expect(200);
    const remainingIds = watchedAfterDelete.body.map((e: { id: number }) => e.id);
    expect(remainingIds).toContain(hp1.body.id);
    expect(remainingIds).toContain(hp2.body.id);
    expect(remainingIds).toContain(game1.body.id);
  });
});
