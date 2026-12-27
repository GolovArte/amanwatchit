import http from 'http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { RealtimeHub } from '../server/services/realtimeHub.ts';

process.env.NODE_ENV = 'test';

describe('Сброс пароля пользователя администратором', () => {
  it('защищает маршрут, запрещает сброс админа, меняет пароль на хеш и отзывает старые сессии', async () => {
    const db = createDatabase(':memory:');
    const realtimeHub = new RealtimeHub(() => ({
      version: 'test-v1',
      built_at: '2026-12-23T11:00:00.000Z',
    }));
    const app = createApiApp(db, { realtimeHub });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const adminAgent = request.agent(server);
      const adminRes = await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'pw_admin', password: 'adminPassword123' })
        .expect(201);
      const adminId = adminRes.body.id as number;

      const userAgent = request.agent(server);
      const userRes = await userAgent
        .post('/api/v1/auth/register')
        .send({ username: 'pw_alice', password: 'oldPassword123', accepted_terms: true })
        .expect(201);
      await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
      const aliceId = userRes.body.id as number;

      // Auth protection
      await request(server).post(`/api/v1/admin/users/${aliceId}/reset-password`).expect(401);
      await userAgent.post(`/api/v1/admin/users/${aliceId}/reset-password`).expect(403);

      // Cannot reset admin account
      await adminAgent.post(`/api/v1/admin/users/${adminId}/reset-password`).expect(400);

      // Non-existent user
      await adminAgent.post('/api/v1/admin/users/99999/reset-password').expect(404);

      // Custom password validation
      await adminAgent
        .post(`/api/v1/admin/users/${aliceId}/reset-password`)
        .send({ new_password: '123' })
        .expect(400);

      // Auto-generated temporary password reset
      const autoResetRes = await adminAgent
        .post(`/api/v1/admin/users/${aliceId}/reset-password`)
        .send({})
        .expect(200);

      expect(autoResetRes.headers['cache-control']).toBe('no-store');
      expect(autoResetRes.body.temporary_password).toHaveLength(12);
      expect(autoResetRes.body.revoked_sessions).toBe(1);
      expect(autoResetRes.body.user.username).toBe('pw_alice');

      // Stored hash is scrypt-hashed, never plaintext
      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(aliceId) as {
        password_hash: string;
      };
      expect(row.password_hash.startsWith('scrypt$')).toBe(true);
      expect(row.password_hash).not.toContain(autoResetRes.body.temporary_password);

      // Existing user session is revoked
      await userAgent.get('/api/v1/me').expect(401);

      // Old password fails, temporary password works
      await request(server)
        .post('/api/v1/auth/login')
        .send({ username: 'pw_alice', password: 'oldPassword123' })
        .expect(401);

      const tempLoginAgent = request.agent(server);
      await tempLoginAgent
        .post('/api/v1/auth/login')
        .send({ username: 'pw_alice', password: autoResetRes.body.temporary_password })
        .expect(200);

      // Custom password reset revokes the new session too
      const customResetRes = await adminAgent
        .post(`/api/v1/admin/users/${aliceId}/reset-password`)
        .send({ new_password: 'newCustomPass456' })
        .expect(200);

      expect(customResetRes.body.temporary_password).toBe('newCustomPass456');
      expect(customResetRes.body.revoked_sessions).toBe(1);

      await tempLoginAgent.get('/api/v1/me').expect(401);

      await request(server)
        .post('/api/v1/auth/login')
        .send({ username: 'pw_alice', password: 'newCustomPass456' })
        .expect(200);
    } finally {
      realtimeHub.closeAll();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
