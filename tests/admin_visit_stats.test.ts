import http from 'http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { RealtimeHub } from '../server/services/realtimeHub.ts';

process.env.NODE_ENV = 'test';

describe('Админская статистика посещений и онлайн', () => {
  it('защищает маршрут правами администратора, считает онлайн по SSE/активности и агрегирует посещения по дням', async () => {
    const db = createDatabase(':memory:');
    const realtimeHub = new RealtimeHub(() => ({
      version: 'test-v1',
      built_at: '2026-12-23T10:00:00.000Z',
    }));
    const app = createApiApp(db, { realtimeHub });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const baseUrl = `http://127.0.0.1:${port}`;

      const adminAgent = request.agent(server);
      await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'stats_admin', password: 'password123' })
        .expect(201);

      const aliceAgent = request.agent(server);
      const aliceReg = await aliceAgent
        .post('/api/v1/auth/register')
        .send({ username: 'stats_alice', password: 'password123', accepted_terms: true })
        .expect(201);
      await aliceAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

      const bobAgent = request.agent(server);
      await bobAgent
        .post('/api/v1/auth/register')
        .send({ username: 'stats_bob', password: 'password123', accepted_terms: true })
        .expect(201);
      await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

      const rawSetCookie = aliceReg.headers['set-cookie'] as string | string[] | undefined;
      const firstCookie = Array.isArray(rawSetCookie) ? rawSetCookie[0] : rawSetCookie;
      const aliceCookie = firstCookie?.split(';')[0] ?? '';

      // Auth protection
      await request(server).get('/api/v1/admin/visit-stats').expect(401);
      await aliceAgent.get('/api/v1/admin/visit-stats').expect(403);

      // Push Bob's last_seen_at into the past so he is offline
      const bobRow = db
        .prepare('SELECT id FROM users WHERE username = ?')
        .get('stats_bob') as { id: number };
      db.prepare("UPDATE users SET last_seen_at = datetime('now', '-2 days') WHERE id = ?").run(
        bobRow.id
      );

      // Connect Alice via SSE to confirm live online status
      const sseConnected = new Promise<void>((resolve, reject) => {
        const req = http.get(
          `${baseUrl}/api/v1/events`,
          { headers: { Cookie: aliceCookie } },
          (res) => {
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              if (chunk.includes('test-v1')) resolve();
            });
          }
        );
        req.on('error', reject);
      });
      await sseConnected;

      const statsRes = await adminAgent.get('/api/v1/admin/visit-stats?days=7').expect(200);
      expect(statsRes.body.days).toBe(7);
      expect(statsRes.body.daily_series).toHaveLength(7);
      expect(statsRes.body.total_users).toBe(3);
      expect(statsRes.body.unique_today).toBe(3);
      expect(statsRes.body.online_count).toBe(2); // admin (recent) + alice (live SSE)
      expect(statsRes.body.online_connections).toBeGreaterThanOrEqual(1);

      const aliceOnline = statsRes.body.online_users.find(
        (u: { username: string }) => u.username === 'stats_alice'
      );
      expect(aliceOnline).toBeDefined();
      expect(aliceOnline.is_live_sse).toBe(true);
      expect(aliceOnline.connections_count).toBe(1);

      const bobRowStats = statsRes.body.users.find(
        (u: { username: string }) => u.username === 'stats_bob'
      );
      expect(bobRowStats).toBeDefined();
      expect(bobRowStats.is_online).toBe(false);
    } finally {
      realtimeHub.closeAll();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
