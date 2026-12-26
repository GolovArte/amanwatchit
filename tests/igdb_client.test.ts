import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { IgdbClient } from '../server/integrations/igdbClient.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('IgdbClient — автоматическое получение и обновление OAuth-токена', () => {
  it('автоматически получает токен, кэширует его и перевыпускает после истечения срока', async () => {
    let nowMs = 1_700_000_000_000;
    let tokenCounter = 0;
    const oauthCalls: string[] = [];
    const igdbAuthHeaders: string[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://id.twitch.tv/oauth2/token') {
        tokenCounter += 1;
        oauthCalls.push(String(init?.body ?? ''));
        return jsonResponse({
          access_token: `twitch_token_${tokenCounter}`,
          expires_in: 100, // safety margin = min(120, 20) = 20s => effective TTL = 80s
          token_type: 'bearer',
        });
      }

      if (url === 'https://api.igdb.com/v4/games') {
        const headers = new Headers(init?.headers);
        igdbAuthHeaders.push(headers.get('Authorization') ?? '');
        return jsonResponse([
          {
            id: 1942,
            name: 'The Witcher 3: Wild Hunt',
            summary: 'Action RPG',
            first_release_date: 1431993600,
            total_rating: 92.4,
            cover: { image_id: 'co1wyy' },
            screenshots: [{ image_id: 'sc1234' }],
            genres: [{ name: 'Role-playing (RPG)' }],
            platforms: [{ name: 'PC', abbreviation: 'PC' }],
            url: 'https://www.igdb.com/games/the-witcher-3-wild-hunt',
            websites: [{ category: 13, url: 'https://store.steampowered.com/app/292030' }],
          },
        ]);
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    };

    const client = new IgdbClient({
      clientId: 'test_client_id',
      clientSecret: 'test_client_secret',
      fetchFn: mockFetch,
      cacheTtlMs: 0, // disable response cache to exercise token lifecycle on every call
      nowFn: () => nowMs,
    });

    // 1st call: fetches token_1
    const res1 = await client.searchGames('Witcher');
    expect(res1).toHaveLength(1);
    expect(res1[0].igdb_rating).toBe(9.2);
    expect(res1[0].genres).toEqual(['RPG']);
    expect(res1[0].steam_url).toBe('https://store.steampowered.com/app/292030');
    expect(oauthCalls).toHaveLength(1);
    expect(oauthCalls[0]).toContain('client_id=test_client_id');
    expect(oauthCalls[0]).toContain('client_secret=test_client_secret');
    expect(oauthCalls[0]).toContain('grant_type=client_credentials');
    expect(igdbAuthHeaders[0]).toBe('Bearer twitch_token_1');

    // 2nd call within TTL (+50s < 80s): reuses token_1 without OAuth call
    nowMs += 50_000;
    await client.searchGames('Cyberpunk');
    expect(oauthCalls).toHaveLength(1);
    expect(igdbAuthHeaders[1]).toBe('Bearer twitch_token_1');

    // 3rd call after proactive expiry (+40s => +90s >= 80s): automatically fetches & uses token_2
    nowMs += 40_000;
    await client.fetchGameDetails(1942);
    expect(oauthCalls).toHaveLength(2);
    expect(igdbAuthHeaders[2]).toBe('Bearer twitch_token_2');
  });

  it('автоматически обновляет токен и повторяет запрос при получении 401 от IGDB', async () => {
    let tokenCounter = 0;
    let gameAttempts = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://id.twitch.tv/oauth2/token') {
        tokenCounter += 1;
        return jsonResponse({
          access_token: `rotated_token_${tokenCounter}`,
          expires_in: 3600,
          token_type: 'bearer',
        });
      }

      if (url === 'https://api.igdb.com/v4/games') {
        gameAttempts += 1;
        const auth = new Headers(init?.headers).get('Authorization');
        if (auth === 'Bearer rotated_token_1') {
          return jsonResponse({ message: 'Invalid token' }, 401);
        }
        return jsonResponse([{ id: 100, name: 'Hades' }]);
      }

      throw new Error(`Unexpected URL: ${url}`);
    };

    const client = new IgdbClient({
      clientId: 'cid',
      clientSecret: 'csecret',
      fetchFn: mockFetch,
      retryBaseDelayMs: 1,
    });

    const items = await client.searchGames('Hades');
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Hades');
    expect(tokenCounter).toBe(2);
    expect(gameAttempts).toBe(2);
  });

  it('дедуплицирует параллельные запросы на получение токена', async () => {
    let oauthCalls = 0;

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === 'https://id.twitch.tv/oauth2/token') {
        oauthCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse({ access_token: 'shared_token', expires_in: 3600 });
      }
      if (url === 'https://api.igdb.com/v4/games') {
        return jsonResponse([{ id: 1, name: 'Elden Ring' }]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const client = new IgdbClient({
      clientId: 'cid',
      clientSecret: 'csecret',
      fetchFn: mockFetch,
    });

    const [a, b, c] = await Promise.all([
      client.searchGames('Elden'),
      client.searchGames('Ring'),
      client.fetchGameDetails(1),
    ]);

    expect(a[0].name).toBe('Elden Ring');
    expect(b[0].name).toBe('Elden Ring');
    expect(c.name).toBe('Elden Ring');
    expect(oauthCalls).toBe(1);
  });

  it('отдаёт корректные данные через Express proxy /api/v1/metadata/igdb/*', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === 'https://id.twitch.tv/oauth2/token') {
        return jsonResponse({ access_token: 'proxy_token', expires_in: 3600 });
      }
      if (url === 'https://api.igdb.com/v4/games') {
        return jsonResponse([
          {
            id: 777,
            name: 'Disco Elysium',
            websites: [{ category: 1, url: 'javascript:alert(1)' }],
          },
        ]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const db = createDatabase(':memory:');
    const igdbClient = new IgdbClient({
      clientId: 'cid',
      clientSecret: 'csecret',
      fetchFn: mockFetch,
    });
    const app = createApiApp(db, { igdbClient });

    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.igdb_configured).toBe(true);

    const unauthSearch = await request(app).get('/api/v1/metadata/igdb/search?q=Disco');
    expect(unauthSearch.status).toBe(401);

    const agent = request.agent(app);
    const setupRes = await agent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'igdb_admin', password: 'Password123!' });
    expect(setupRes.status).toBe(201);

    const search = await agent.get('/api/v1/metadata/igdb/search?q=Disco');
    expect(search.status).toBe(200);
    expect(search.body.results).toHaveLength(1);
    expect(search.body.results[0].name).toBe('Disco Elysium');
    expect(search.body.results[0].steam_url).toBeNull();
  });
});
