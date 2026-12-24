import { describe, expect, it } from 'vitest';
import { createDatabase } from '../server/db/database.ts';
import {
  createWatchRecommendation,
  deleteWatchRecommendation,
  fetchYouTubePreview,
  listWatchRecommendations,
  normalizeSafeHttpUrl,
  parseYouTubeTarget,
  toggleWatchRecommendationLike,
  updateWatchRecommendation,
} from '../server/services/watchRecommendationsService.ts';

describe('Вкладка «Че ещё взглянуть»: YouTube-парсинг, безопасность и CRUD', () => {
  it('корректно разбирает все форматы ссылок YouTube и стриминговых платформ', () => {
    const watch = parseYouTubeTarget('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s');
    expect(watch.isYouTube).toBe(true);
    expect(watch.videoId).toBe('dQw4w9WgXcQ');
    expect(watch.canonicalUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

    const short = parseYouTubeTarget('https://youtu.be/dQw4w9WgXcQ?si=abc');
    expect(short.isYouTube).toBe(true);
    expect(short.videoId).toBe('dQw4w9WgXcQ');

    const shorts = parseYouTubeTarget('https://youtube.com/shorts/dQw4w9WgXcQ');
    expect(shorts.isYouTube).toBe(true);
    expect(shorts.videoId).toBe('dQw4w9WgXcQ');

    const live = parseYouTubeTarget('https://www.youtube.com/live/dQw4w9WgXcQ');
    expect(live.isYouTube).toBe(true);
    expect(live.videoId).toBe('dQw4w9WgXcQ');
    expect(live.isLivePath).toBe(true);

    const channel = parseYouTubeTarget('https://www.youtube.com/@UtopiaShow/');
    expect(channel.isYouTube).toBe(true);
    expect(channel.videoId).toBeNull();
    expect(channel.channelPath).toBe('/@UtopiaShow');

    const twitch = parseYouTubeTarget('https://twitch.tv/bratishkinoff');
    expect(twitch.isYouTube).toBe(false);
    expect(twitch.isStreamHost).toBe(true);
    expect(twitch.streamHandle).toBe('bratishkinoff');
  });

  it('отклоняет небезопасные схемы ссылок и не делает сетевых запросов к посторонним хостам', async () => {
    expect(() => normalizeSafeHttpUrl('javascript:alert(1)')).toThrow();
    expect(() => normalizeSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toThrow();
    expect(() => normalizeSafeHttpUrl('file:///etc/passwd')).toThrow();

    // Non-YouTube host returns immediately without fetching internal URLs
    const preview = await fetchYouTubePreview('https://example.com/cool-podcast');
    expect(preview.is_youtube).toBe(false);
    expect(preview.suggested_kind).toBe('other');
    expect(preview.youtube_video_id).toBeNull();
  });

  it('поддерживает создание, редактирование с проверкой прав, лайки и удаление рекомендаций', async () => {
    const db = createDatabase(':memory:');
    db.prepare(
      "INSERT INTO users (username, password_hash, role) VALUES ('alice', 'hash1', 'user'), ('bob', 'hash2', 'user'), ('admin', 'hash3', 'admin')"
    ).run();

    const alice = db.prepare("SELECT id FROM users WHERE username = 'alice'").get() as { id: number };
    const bob = db.prepare("SELECT id FROM users WHERE username = 'bob'").get() as { id: number };
    const admin = db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as { id: number };

    const created = await createWatchRecommendation(db, alice.id, {
      url: 'https://twitch.tv/some_streamer',
      kind: 'stream',
      title: 'Вечерний стрим по ретро-играм',
      channel_name: 'some_streamer',
      comment: 'Очень уютный эфир по выходным',
    });

    expect(created.id).toBeGreaterThan(0);
    expect(created.kind).toBe('stream');
    expect(created.added_by_username).toBe('alice');
    expect(created.likes_count).toBe(0);
    expect(created.liked_by_me).toBe(false);

    // Bob can like Alice's recommendation, but cannot edit or delete it
    const liked = toggleWatchRecommendationLike(db, created.id, bob.id);
    expect(liked.likes_count).toBe(1);
    expect(liked.liked_by_me).toBe(true);

    expect(() =>
      updateWatchRecommendation(db, created.id, bob.id, 'user', { title: 'Взломано' })
    ).toThrow();
    expect(() => deleteWatchRecommendation(db, created.id, bob.id, 'user')).toThrow();

    // Alice can update her own recommendation
    const updated = updateWatchRecommendation(db, created.id, alice.id, 'user', {
      comment: 'Обновлённый комментарий',
    });
    expect(updated.comment).toBe('Обновлённый комментарий');

    // Admin can delete any recommendation
    const deleted = deleteWatchRecommendation(db, created.id, admin.id, 'admin');
    expect(deleted.ok).toBe(true);
    expect(listWatchRecommendations(db, alice.id)).toHaveLength(0);

    db.close();
  });
});
