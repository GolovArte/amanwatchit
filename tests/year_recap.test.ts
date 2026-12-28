import request from 'supertest';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';

process.env.NODE_ENV = 'test';

async function setupYearRecapContext() {
  const db = createDatabase(':memory:');
  const app = createApiApp(db);

  const adminAgent = request.agent(app);
  await adminAgent
    .post('/api/v1/auth/setup-admin')
    .send({ username: 'recap_admin', password: 'password123' })
    .expect(201);

  const aliceAgent = request.agent(app);
  await aliceAgent
    .post('/api/v1/auth/register')
    .send({ username: 'alice_recap', password: 'password123', accepted_terms: true })
    .expect(201);
  await aliceAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

  const bobAgent = request.agent(app);
  await bobAgent
    .post('/api/v1/auth/register')
    .send({ username: 'bob_recap', password: 'password123', accepted_terms: true })
    .expect(201);
  await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

  // Seed one club title in titles + catalog_items
  const titleInsert = db
    .prepare(
      `INSERT INTO titles (media_type, name, original_name, poster_url, release_date)
       VALUES ('movie', 'Интерстеллар', 'Interstellar', 'https://example.com/interstellar.jpg', '2014-11-05')`
    )
    .run();
  const clubTitleId = Number(titleInsert.lastInsertRowid);

  const adminUser = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get('recap_admin') as { id: number };

  db.prepare(
    `INSERT INTO catalog_items (title_id, category, coins_total, status, added_by_user_id)
     VALUES (?, 'movie', 100, 'active', ?)`
  ).run(clubTitleId, adminUser.id);

  return { db, app, adminAgent, aliceAgent, bobAgent, clubTitleId };
}

describe('Club Year in Review ("Итоги года")', () => {
  it('enforces Secret Collection server-side, supports Top-5 CRUD/swap, Club Summary Borda scoring, archive years, and WebP cover uploads', async () => {
    const { adminAgent, aliceAgent, bobAgent, clubTitleId } = await setupYearRecapContext();

    // 1. Auto-bootstraps current year in locked Secret Collection mode
    const initialOverview = await aliceAgent.get('/api/v1/year-recap').expect(200);
    const currentYear = initialOverview.body.selected_year.year as number;
    expect(initialOverview.body.selected_year.is_revealed).toBe(false);
    expect(initialOverview.body.can_view_others).toBe(false);
    expect(initialOverview.body.member_entries).toBeNull();
    expect(initialOverview.body.club_summary).toBeNull();

    // 2. Club search returns seeded club title
    const searchRes = await aliceAgent
      .get('/api/v1/year-recap/search?category=movie&q=Интер')
      .expect(200);
    expect(searchRes.body.length).toBeGreaterThanOrEqual(1);
    expect(searchRes.body[0].club_title_id).toBe(clubTitleId);

    // 3. Alice adds club-linked #1 movie and custom #2 movie, plus reading & game entries
    await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'movie',
        rank: 1,
        club_title_id: clubTitleId,
        title_name: 'Интерстеллар',
        note: 'Пересмотрела в этом году и снова до мурашек!',
      })
      .expect(200);

    await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'movie',
        rank: 2,
        title_name: 'Дюна: Часть вторая',
        release_year: 2024,
        cover_url: 'https://example.com/dune2.jpg',
        note: 'Звук и масштаб невероятные.',
      })
      .expect(200);

    await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'reading',
        rank: 1,
        title_name: 'Берсерк',
        release_year: 1989,
      })
      .expect(200);

    // Reject duplicate title in the same category (by club_title_id and by normalized name)
    await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'movie',
        rank: 3,
        club_title_id: clubTitleId,
        title_name: 'Интерстеллар',
      })
      .expect(409);

    await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'movie',
        rank: 4,
        title_name: '  дюна часть вторая  ',
      })
      .expect(409);

    // Updating the same rank with the same title still succeeds
    await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'movie',
        rank: 1,
        club_title_id: clubTitleId,
        title_name: 'Интерстеллар',
        note: 'Обновлённая заметка',
      })
      .expect(200);

    // Reject unsafe cover URL protocols
    await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'game',
        rank: 1,
        title_name: 'Elden Ring',
        cover_url: 'javascript:alert(1)',
      })
      .expect(400);

    // Upload real PNG cover -> re-encoded to WebP and served back safely
    const tinyPng = await sharp({
      create: {
        width: 32,
        height: 48,
        channels: 3,
        background: { r: 180, g: 40, b: 60 },
      },
    })
      .png()
      .toBuffer();

    const uploadRes = await aliceAgent
      .post('/api/v1/year-recap/images')
      .set('Content-Type', 'image/png')
      .send(tinyPng)
      .expect(201);
    expect(uploadRes.body.url).toMatch(/^\/api\/v1\/year-recap\/images\/[a-f0-9]{64}$/);
    expect(uploadRes.body.content_type).toBe('image/webp');

    const imgGet = await aliceAgent.get(uploadRes.body.url).expect(200);
    expect(imgGet.headers['content-type']).toBe('image/webp');

    // Swap Alice's rank #1 and #2 in movie
    const swapRes = await aliceAgent
      .post('/api/v1/year-recap/swap')
      .send({ year: currentYear, category: 'movie', from_rank: 1, to_rank: 2 })
      .expect(200);
    expect(swapRes.body.find((e: { rank: number }) => e.rank === 1).title_name).toBe(
      'Дюна: Часть вторая'
    );
    expect(swapRes.body.find((e: { rank: number }) => e.rank === 2).title_name).toBe(
      'Интерстеллар'
    );

    // 4. Bob adds his own manual "интерстеллар" (should merge with Alice's club-linked one in Club Summary!)
    await bobAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'movie',
        rank: 1,
        title_name: 'интерстеллар',
        note: 'Классика космоса',
      })
      .expect(200);

    // 5. While locked, Bob sees Alice's progress count (3/25) but ZERO titles or summary
    const bobLocked = await bobAgent.get(`/api/v1/year-recap?year=${currentYear}`).expect(200);
    expect(bobLocked.body.can_view_others).toBe(false);
    expect(bobLocked.body.member_entries).toBeNull();
    expect(bobLocked.body.club_summary).toBeNull();
    expect(bobLocked.body.my_entries).toHaveLength(1);
    const aliceProgress = bobLocked.body.members.find(
      (m: { username: string }) => m.username === 'alice_recap'
    );
    expect(aliceProgress.total_filled).toBe(3);

    // Non-admin cannot unlock
    await bobAgent
      .patch(`/api/v1/admin/year-recap/years/${currentYear}/reveal`)
      .send({ is_revealed: true })
      .expect(403);

    // 6. Admin unlocks the year -> everyone sees member entries + merged Club Summary
    const revealRes = await adminAgent
      .patch(`/api/v1/admin/year-recap/years/${currentYear}/reveal`)
      .send({ is_revealed: true })
      .expect(200);
    expect(revealRes.body.is_revealed).toBe(true);

    const bobUnlocked = await bobAgent.get(`/api/v1/year-recap?year=${currentYear}`).expect(200);
    expect(bobUnlocked.body.can_view_others).toBe(true);
    expect(bobUnlocked.body.member_entries).not.toBeNull();
    expect(bobUnlocked.body.club_summary).not.toBeNull();

    // Interstellar got #2 from Alice (4 pts) + #1 from Bob (5 pts) = 9 pts, 2 mentions!
    const topMovie = bobUnlocked.body.club_summary.by_category.movie[0];
    expect(topMovie.title_name.toLowerCase()).toBe('интерстеллар');
    expect(topMovie.points).toBe(9);
    expect(topMovie.mentions).toBe(2);
    expect(topMovie.picks).toHaveLength(2);

    // 7. Admin creates an archived/past year (2024) — isolated from currentYear
    const archiveYear = currentYear - 1;
    await adminAgent
      .post('/api/v1/admin/year-recap/years')
      .send({ year: archiveYear })
      .expect(201);

    const archiveOverview = await aliceAgent
      .get(`/api/v1/year-recap?year=${archiveYear}`)
      .expect(200);
    expect(archiveOverview.body.selected_year.year).toBe(archiveYear);
    expect(archiveOverview.body.selected_year.is_revealed).toBe(false);
    expect(archiveOverview.body.my_entries).toHaveLength(0);
    expect(archiveOverview.body.available_years.map((y: { year: number }) => y.year)).toContain(
      archiveYear
    );
  });

  it('searches external metadata DBs, saves missing titles into titles table, and adds to watched_entries when checked', async () => {
    const db = createDatabase(':memory:');
    const mockTmdbClient = {
      isConfigured: () => true,
      async searchMulti(q: string) {
        if (!q.toLowerCase().includes('бегущий')) return [];
        return [
          {
            tmdb_id: 335984,
            media_type: 'movie' as const,
            name: 'Бегущий по лезвию 2049',
            original_name: 'Blade Runner 2049',
            overview: 'Продолжение классического сай-фая.',
            poster_url: '/img/tmdb/w500/br2049.jpg',
            backdrop_url: null,
            release_date: '2017-10-04',
            tmdb_rating: 8.0,
            genre_ids: [878, 18],
            genres: ['Фантастика', 'Драма'],
          },
        ];
      },
      async fetchTitleDetails(tmdbId: number, mediaType: 'movie' | 'tv') {
        return {
          tmdb_id: tmdbId,
          media_type: mediaType,
          name: 'Бегущий по лезвию 2049',
          original_name: 'Blade Runner 2049',
          overview: 'Продолжение классического сай-фая.',
          poster_url: '/img/tmdb/w500/br2049.jpg',
          backdrop_url: null,
          release_date: '2017-10-04',
          tmdb_rating: 8.0,
          imdb_id: 'tt1856101',
          genres: ['Фантастика', 'Драма'],
          raw_payload: {},
        };
      },
    };

    const app = createApiApp(db, { tmdbClient: mockTmdbClient as never });

    const aliceAgent = request.agent(app);
    await aliceAgent
      .post('/api/v1/auth/register')
      .send({ username: 'alice_ext', password: 'password123', accepted_terms: true })
      .expect(201);
    await aliceAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const overview = await aliceAgent.get('/api/v1/year-recap').expect(200);
    const currentYear = overview.body.selected_year.year as number;

    // Search hits mock TMDB since title is NOT in club DB yet
    const searchRes = await aliceAgent
      .get('/api/v1/year-recap/search?category=movie&q=Бегущий')
      .expect(200);
    const externalHit = searchRes.body.find((item: { tmdb_id?: number }) => item.tmdb_id === 335984);
    expect(externalHit).toBeDefined();
    expect(externalHit.source).toBe('tmdb');
    expect(externalHit.club_title_id).toBeNull();
    expect(externalHit.is_watched).toBe(false);

    // Save with tmdb_id + proxy cover_url + add_to_watched: true + rating 10
    const saveRes = await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'movie',
        rank: 1,
        tmdb_id: 335984,
        tmdb_media_type: 'movie',
        title_name: 'Бегущий по лезвию 2049',
        cover_url: '/img/tmdb/w500/br2049.jpg',
        note: 'Атмосфернейший фильм',
        add_to_watched: true,
        watched_rating: 10,
      })
      .expect(200);

    expect(saveRes.body.club_title_id).toBeGreaterThan(0);
    expect(saveRes.body.added_to_watched).toBe(true);

    const savedTitle = db
      .prepare('SELECT id, tmdb_id, name FROM titles WHERE tmdb_id = ?')
      .get(335984) as { id: number; tmdb_id: number; name: string } | undefined;
    expect(savedTitle?.name).toBe('Бегущий по лезвию 2049');

    const watchedRow = db
      .prepare('SELECT title_id, watch_status, rating, notes FROM watched_entries WHERE title_id = ?')
      .get(savedTitle!.id) as
      | { title_id: number; watch_status: string; rating: number; notes: string }
      | undefined;
    expect(watchedRow?.watch_status).toBe('watched');
    expect(watchedRow?.rating).toBe(10);
    expect(watchedRow?.notes).toBe('Атмосфернейший фильм');

    // After marking watched, both overview.my_entries and search report is_watched: true
    const afterOverview = await aliceAgent
      .get(`/api/v1/year-recap?year=${currentYear}`)
      .expect(200);
    expect(afterOverview.body.my_entries[0].is_watched).toBe(true);

    const afterSearchRes = await aliceAgent
      .get('/api/v1/year-recap/search?category=movie&q=Бегущий')
      .expect(200);
    const afterHit = afterSearchRes.body.find(
      (item: { club_title_id?: number | null }) => item.club_title_id === savedTitle!.id
    );
    expect(afterHit).toBeDefined();
    expect(afterHit.is_watched).toBe(true);

    // A plan_to_watch entry should still have is_watched: false
    const aliceUser = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get('alice_ext') as { id: number };
    const planTitleId = Number(
      db
        .prepare(
          `INSERT INTO titles (media_type, name, release_date)
           VALUES ('movie', 'Начало', '2010-07-16')`
        )
        .run().lastInsertRowid
    );
    db.prepare(
      `INSERT INTO watched_entries (title_id, category, watch_status, watched_date, added_by_user_id)
       VALUES (?, 'movie', 'plan_to_watch', '2026-12-27', ?)`
    ).run(planTitleId, aliceUser.id);

    const planSearchRes = await aliceAgent
      .get('/api/v1/year-recap/search?category=movie&q=Начало')
      .expect(200);
    const planHit = planSearchRes.body.find(
      (item: { club_title_id?: number | null }) => item.club_title_id === planTitleId
    );
    expect(planHit).toBeDefined();
    expect(planHit.is_watched).toBe(false);
  });

  it('keeps year recap API routes enabled and auth-protected when NODE_ENV is production', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await request(app).get('/api/v1/year-recap').expect(401);
      await request(app).get('/api/v1/year-recap/search?category=movie&q=test').expect(401);
      await request(app).put('/api/v1/year-recap/entry').send({}).expect(401);
      await request(app).delete('/api/v1/year-recap/entry').expect(401);
      await request(app).post('/api/v1/year-recap/swap').send({}).expect(401);
      await request(app).post('/api/v1/year-recap/images').expect(401);
      await request(app).get('/api/v1/year-recap/images/abc').expect(401);
      await request(app).post('/api/v1/admin/year-recap/years').send({ year: 2026 }).expect(401);
      await request(app).patch('/api/v1/admin/year-recap/years/2026/reveal').send({ is_revealed: true }).expect(401);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('strictly isolates search and saves by category database and returns up to 50 search results', async () => {
    const db = createDatabase(':memory:');
    const calls = {
      tmdbMovies: 0,
      tmdbTv: 0,
      tmdbMulti: 0,
      igdb: 0,
      mangadex: 0,
      comicvine: 0,
    };

    const mockTmdbClient = {
      isConfigured: () => true,
      async searchMovies(q: string) {
        calls.tmdbMovies += 1;
        return Array.from({ length: 55 }, (_, i) => ({
          tmdb_id: 10_000 + i,
          media_type: 'movie' as const,
          name: `${q} Фильм ${i + 1}`,
          original_name: `${q} Movie ${i + 1}`,
          overview: null,
          poster_url: null,
          backdrop_url: null,
          release_date: '2024-01-01',
          tmdb_rating: 8.0,
          genre_ids: [18],
          genres: ['Драма'],
        }));
      },
      async searchTv(q: string) {
        calls.tmdbTv += 1;
        return [
          {
            tmdb_id: 20_001,
            media_type: 'tv' as const,
            name: `${q} Сериал`,
            original_name: `${q} Series`,
            overview: null,
            poster_url: null,
            backdrop_url: null,
            release_date: '2024-02-01',
            tmdb_rating: 8.5,
            genre_ids: [18],
            genres: ['Драма'],
          },
        ];
      },
      async searchMulti(q: string) {
        calls.tmdbMulti += 1;
        return [
          {
            tmdb_id: 30_001,
            media_type: 'movie' as const,
            name: `${q} Мультфильм`,
            original_name: `${q} Cartoon`,
            overview: null,
            poster_url: null,
            backdrop_url: null,
            release_date: '2024-03-01',
            tmdb_rating: 8.2,
            genre_ids: [16],
            genres: ['Мультфильм'],
          },
          {
            tmdb_id: 30_002,
            media_type: 'movie' as const,
            name: `${q} Не-мультфильм`,
            original_name: `${q} Live Action`,
            overview: null,
            poster_url: null,
            backdrop_url: null,
            release_date: '2024-03-01',
            tmdb_rating: 7.0,
            genre_ids: [28],
            genres: ['Боевик'],
          },
        ];
      },
      async fetchTitleDetails(tmdbId: number, mediaType: 'movie' | 'tv') {
        return {
          tmdb_id: tmdbId,
          media_type: mediaType,
          name: `TMDB #${tmdbId}`,
          original_name: null,
          overview: null,
          poster_url: null,
          backdrop_url: null,
          release_date: '2024-01-01',
          tmdb_rating: 8.0,
          imdb_id: null,
          genres: ['Драма'],
          raw_payload: {},
        };
      },
    };

    const mockIgdbClient = {
      isConfigured: () => true,
      async searchGames(q: string) {
        calls.igdb += 1;
        return Array.from({ length: 55 }, (_, i) => ({
          igdb_id: 40_000 + i,
          media_type: 'game' as const,
          name: `${q} Игра ${i + 1}`,
          original_name: null,
          overview: null,
          poster_url: null,
          backdrop_url: null,
          release_date: '2024-05-01',
          igdb_rating: 9.0,
          genres: ['RPG'],
          platforms: ['PC'],
          igdb_url: null,
          steam_url: null,
        }));
      },
      async fetchGameDetails(igdbId: number) {
        return {
          igdb_id: igdbId,
          media_type: 'game' as const,
          name: `IGDB #${igdbId}`,
          original_name: null,
          overview: null,
          poster_url: null,
          backdrop_url: null,
          release_date: '2024-05-01',
          igdb_rating: 9.0,
          genres: ['RPG'],
          platforms: ['PC'],
          igdb_url: null,
          steam_url: null,
        };
      },
    };

    const mockMangaDexClient = {
      isConfigured: () => true,
      async searchManga(q: string) {
        calls.mangadex += 1;
        return Array.from({ length: 30 }, (_, i) => ({
          mangadex_id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
          media_type: 'manga' as const,
          name: `${q} Манга ${i + 1}`,
          original_name: null,
          overview: null,
          poster_url: null,
          backdrop_url: null,
          release_date: '2024-01-01',
          genres: ['Экшен'],
          authors: [],
          publication_status: 'Выходит',
          content_rating: 'safe',
          last_volume: null,
          last_chapter: null,
          mangadex_url: 'https://mangadex.org/title/00000000-0000-4000-8000-000000000001',
        }));
      },
    };

    const mockComicVineClient = {
      isConfigured: () => true,
      async searchVolumes(q: string) {
        calls.comicvine += 1;
        return Array.from({ length: 30 }, (_, i) => ({
          comicvine_id: 50_000 + i,
          media_type: 'comic' as const,
          name: `${q} Комикс ${i + 1}`,
          original_name: null,
          overview: null,
          poster_url: null,
          backdrop_url: null,
          release_date: '2024-01-01',
          publisher: 'DC',
          total_issues: 12,
          comicvine_url: null,
        }));
      },
    };

    const app = createApiApp(db, {
      tmdbClient: mockTmdbClient as never,
      igdbClient: mockIgdbClient as never,
      mangadexClient: mockMangaDexClient as never,
      comicvineClient: mockComicVineClient as never,
    });

    const userAgent = request.agent(app);
    await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'db_strict_user', password: 'password123', accepted_terms: true })
      .expect(201);
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // Seed local club titles with the SAME shared keyword ("Ведьмак") across ALL databases
    db.prepare(
      `INSERT INTO titles (tmdb_id, media_type, name, genres) VALUES (101, 'movie', 'Ведьмак: Клубный фильм', '["Фэнтези"]')`
    ).run();
    db.prepare(
      `INSERT INTO titles (tmdb_id, media_type, name, genres) VALUES (102, 'tv', 'Ведьмак: Клубный сериал', '["Фэнтези"]')`
    ).run();
    db.prepare(
      `INSERT INTO titles (tmdb_id, media_type, name, genres) VALUES (103, 'movie', 'Ведьмак: Клубный мультфильм', '["Мультфильм"]')`
    ).run();
    db.prepare(
      `INSERT INTO titles (igdb_id, media_type, name, genres) VALUES (201, 'game', 'Ведьмак 3: Дикая Охота', '["RPG"]')`
    ).run();
    db.prepare(
      `INSERT INTO titles (mangadex_id, media_type, name, genres) VALUES ('11111111-1111-4111-8111-111111111111', 'manga', 'Ведьмак: Манга', '["Фэнтези"]')`
    ).run();
    db.prepare(
      `INSERT INTO titles (comicvine_id, media_type, name, genres) VALUES (301, 'comic', 'Ведьмак: Комикс', '["Фэнтези"]')`
    ).run();

    const overview = await userAgent.get('/api/v1/year-recap').expect(200);
    const currentYear = overview.body.selected_year.year as number;

    // 1. Game search must ONLY hit IGDB + local game titles, return 50 results, and contain ZERO TMDB/MangaDex/ComicVine items
    const gameRes = await userAgent
      .get('/api/v1/year-recap/search?category=game&q=Ведьмак')
      .expect(200);
    expect(gameRes.body.length).toBe(50);
    expect(calls.igdb).toBe(1);
    expect(calls.tmdbMovies + calls.tmdbTv + calls.tmdbMulti + calls.mangadex + calls.comicvine).toBe(0);
    expect(gameRes.body[0].title_name).toBe('Ведьмак 3: Дикая Охота');
    for (const item of gameRes.body) {
      expect(item.tmdb_id ?? null).toBeNull();
      expect(item.mangadex_id ?? null).toBeNull();
      expect(item.comicvine_id ?? null).toBeNull();
      expect(['watched', 'catalog', 'title', 'igdb']).toContain(item.source);
    }

    // 2. Movie search must ONLY hit TMDB searchMovies + local movie titles, return 50 results, and exclude TV/games/manga/comics
    const movieRes = await userAgent
      .get('/api/v1/year-recap/search?category=movie&q=Ведьмак')
      .expect(200);
    expect(movieRes.body.length).toBe(50);
    expect(calls.tmdbMovies).toBe(1);
    expect(calls.igdb).toBe(1);
    expect(movieRes.body.some((x: { title_name: string }) => x.title_name.includes('Клубный сериал'))).toBe(false);
    expect(movieRes.body.some((x: { title_name: string }) => x.title_name.includes('Дикая Охота'))).toBe(false);
    for (const item of movieRes.body) {
      expect(item.igdb_id ?? null).toBeNull();
      expect(item.mangadex_id ?? null).toBeNull();
      expect(item.comicvine_id ?? null).toBeNull();
      if (item.source === 'tmdb') {
        expect(item.tmdb_media_type).toBe('movie');
      }
    }

    // 3. Series search must ONLY hit TMDB searchTv + local TV titles
    const seriesRes = await userAgent
      .get('/api/v1/year-recap/search?category=series&q=Ведьмак')
      .expect(200);
    expect(calls.tmdbTv).toBe(1);
    expect(seriesRes.body.some((x: { title_name: string }) => x.title_name === 'Ведьмак: Клубный сериал')).toBe(true);
    expect(seriesRes.body.some((x: { title_name: string }) => x.title_name === 'Ведьмак: Клубный фильм')).toBe(false);
    expect(seriesRes.body.some((x: { title_name: string }) => x.title_name === 'Ведьмак 3: Дикая Охота')).toBe(false);

    // 4. Cartoon search must ONLY hit TMDB searchMulti + local animated titles (excluding live-action & games)
    const cartoonRes = await userAgent
      .get('/api/v1/year-recap/search?category=cartoon&q=Ведьмак')
      .expect(200);
    expect(calls.tmdbMulti).toBe(1);
    expect(cartoonRes.body.some((x: { title_name: string }) => x.title_name === 'Ведьмак: Клубный мультфильм')).toBe(true);
    expect(cartoonRes.body.some((x: { title_name: string }) => x.title_name === 'Ведьмак Мультфильм')).toBe(true);
    expect(cartoonRes.body.some((x: { title_name: string }) => x.title_name === 'Ведьмак Не-мультфильм')).toBe(false);
    expect(cartoonRes.body.some((x: { title_name: string }) => x.title_name === 'Ведьмак 3: Дикая Охота')).toBe(false);

    // 5. Reading search must ONLY hit MangaDex + ComicVine + local manga/comics, interleaved up to 50 total
    const readingRes = await userAgent
      .get('/api/v1/year-recap/search?category=reading&q=Ведьмак')
      .expect(200);
    expect(readingRes.body.length).toBe(50);
    expect(calls.mangadex).toBe(1);
    expect(calls.comicvine).toBe(1);
    expect(readingRes.body.some((x: { source: string }) => x.source === 'mangadex')).toBe(true);
    expect(readingRes.body.some((x: { source: string }) => x.source === 'comicvine')).toBe(true);
    for (const item of readingRes.body) {
      expect(item.tmdb_id ?? null).toBeNull();
      expect(item.igdb_id ?? null).toBeNull();
      expect(['watched', 'catalog', 'title', 'mangadex', 'comicvine']).toContain(item.source);
    }

    // 6. Reject saving mismatched external DB ID into wrong category
    await userAgent
      .put('/api/v1/year-recap/entry')
      .send({ year: currentYear, category: 'movie', rank: 1, igdb_id: 40_000, title_name: 'Игра' })
      .expect(400);
    await userAgent
      .put('/api/v1/year-recap/entry')
      .send({ year: currentYear, category: 'game', rank: 1, tmdb_id: 10_000, title_name: 'Фильм' })
      .expect(400);
    await userAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: currentYear,
        category: 'movie',
        rank: 1,
        mangadex_id: '00000000-0000-4000-8000-000000000001',
        title_name: 'Манга',
      })
      .expect(400);
  });
});
