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
    await aliceAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    await bobAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'Bob', password: 'password123' })
      .expect(201);
    await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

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
        rating: 9,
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

  it('сортирует тайтлы в коллекции по дате выхода, запрещает добавлять тайтл во вторую коллекцию и позволяет менять дату просмотра в отзыве', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const aliceAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    await aliceAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'Alice', password: 'password123' })
      .expect(201);
    await aliceAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // Seed 3 titles with explicit release_date values out of order + 1 undated title
    const insertTitle = db.prepare(
      `INSERT INTO titles (tmdb_id, media_type, name, release_date, overview)
       VALUES (?, 'movie', ?, ?, '')`
    );
    const t2004 = Number(insertTitle.run(90001, 'Часть 3 (2004)', '2004-05-31').lastInsertRowid);
    const t2001 = Number(insertTitle.run(90002, 'Часть 1 (2001)', '2001-11-16').lastInsertRowid);
    const t2002 = Number(insertTitle.run(90003, 'Часть 2 (2002)', '2002-11-15').lastInsertRowid);
    const tUndated = Number(insertTitle.run(90004, 'Бонус без даты', null).lastInsertRowid);
    const tFree = Number(insertTitle.run(90005, 'Свободный фильм', '2010-07-16').lastInsertRowid);

    const e2004 = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title_id: t2004, category: 'movie', watch_status: 'watched', watched_date: '2025-05', rating: 8 })
      .expect(201);
    const e2001 = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title_id: t2001, category: 'movie', watch_status: 'watched', watched_date: '2025-05', rating: 8 })
      .expect(201);
    const e2002 = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title_id: t2002, category: 'movie', watch_status: 'watched', watched_date: '2025-05', rating: 8 })
      .expect(201);
    const eUndated = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title_id: tUndated, category: 'movie', watch_status: 'watched', watched_date: '2025-05', rating: 8 })
      .expect(201);
    const eFree = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title_id: tFree, category: 'movie', watch_status: 'watched', watched_date: '2025-05', rating: 8 })
      .expect(201);

    // Create collection with intentionally scrambled entry_ids (default sort_order: release_asc)
    const colA = await aliceAgent
      .post('/api/v1/watched/collections')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Трилогия',
        media_domain: 'video',
        entry_ids: [eUndated.body.id, e2004.body.id, e2002.body.id, e2001.body.id],
      })
      .expect(201);

    // Must be sorted chronologically by release_date ascending, with undated entries last
    expect(colA.body.sort_order).toBe('release_asc');
    expect(colA.body.entry_ids).toEqual([
      e2001.body.id,
      e2002.body.id,
      e2004.body.id,
      eUndated.body.id,
    ]);

    // Switching sort_order to 'release_desc' puts newest releases first while keeping undated last
    const colADesc = await aliceAgent
      .patch(`/api/v1/watched/collections/${colA.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        sort_order: 'release_desc',
      })
      .expect(200);
    expect(colADesc.body.sort_order).toBe('release_desc');
    expect(colADesc.body.entry_ids).toEqual([
      e2004.body.id,
      e2002.body.id,
      e2001.body.id,
      eUndated.body.id,
    ]);

    // Switch back to release_asc before testing single-collection enforcement
    await aliceAgent
      .patch(`/api/v1/watched/collections/${colA.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        sort_order: 'release_asc',
      })
      .expect(200);

    // Attempting to create a second collection containing an entry already in colA must fail with 400
    const dupCreateRes = await aliceAgent
      .post('/api/v1/watched/collections')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Дубликат',
        media_domain: 'video',
        entry_ids: [e2001.body.id, eFree.body.id],
      })
      .expect(400);
    expect(dupCreateRes.body.detail).toContain('Трилогия');

    // Create a valid second collection with sort_order: 'release_desc' directly
    const colB = await aliceAgent
      .post('/api/v1/watched/collections')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Другая коллекция',
        media_domain: 'video',
        sort_order: 'release_desc',
        entry_ids: [eFree.body.id],
      })
      .expect(201);
    expect(colB.body.sort_order).toBe('release_desc');

    // Attempting to PATCH colB to steal an entry from colA must also fail with 400
    await aliceAgent
      .patch(`/api/v1/watched/collections/${colB.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        entry_ids: [eFree.body.id, e2002.body.id],
      })
      .expect(400);

    // Updating colA itself with its own entries still succeeds
    await aliceAgent
      .patch(`/api/v1/watched/collections/${colA.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        entry_ids: [e2004.body.id, e2001.body.id],
      })
      .expect(200);

    // Now that e2002 was removed from colA, it CAN be added to colB (and sorted newest-first per colB.sort_order)
    const updatedColB = await aliceAgent
      .patch(`/api/v1/watched/collections/${colB.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        entry_ids: [e2002.body.id, eFree.body.id],
      })
      .expect(200);
    expect(updatedColB.body.entry_ids).toEqual([eFree.body.id, e2002.body.id]);

    // Updating a review allows changing watched_date (both full date and month-only)
    const editedFullDate = await aliceAgent
      .patch(`/api/v1/watched/${e2001.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        notes: 'Пересмотрел на выходных, отличное начало серии!',
        rating: 10,
        watched_date: '2024-12-25',
      })
      .expect(200);
    expect(editedFullDate.body.watched_date).toBe('2024-12-25');
    expect(editedFullDate.body.rating).toBe(10);

    const editedMonthOnly = await aliceAgent
      .patch(`/api/v1/watched/${e2001.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        notes: 'Уточнил дату до месяца.',
        rating: 9,
        watched_date: '2024-11',
      })
      .expect(200);
    expect(editedMonthOnly.body.watched_date).toBe('2024-11');
  });
});
