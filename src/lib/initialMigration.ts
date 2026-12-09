import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';

const MIGRATION_SENTINEL_ID = 'migration_v1';

/**
 * One-time idempotent migration of the Dec 6 club snapshot (users, balances,
 * titles, requests, catalog lots, auctions, bets, transactions, spin winner,
 * and 4 watched entries) into persistent Firestore.
 *
 * Guarded by `club_meta/migration_v1` so it executes at most once and never
 * overwrites subsequent user additions.
 */
export async function ensureInitialClubMigration(
  adminUid: string,
  adminEmail: string
): Promise<boolean> {
  const sentinelRef = doc(db, 'club_meta', MIGRATION_SENTINEL_ID);

  try {
    const existing = await getDoc(sentinelRef);
    if (existing.exists()) {
      return false;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `club_meta/${MIGRATION_SENTINEL_ID}`);
  }

  const ownerForUserId = (userId: number): string => {
    if (userId === 1) return adminUid;
    return `legacy_${userId}`;
  };

  // ── Batch 1: Core entities (admins, club_members, user_private, titles, auctions) ──
  const batch1 = writeBatch(db);

  batch1.set(doc(db, 'admins', adminUid), {
    uid: adminUid,
    createdAt: serverTimestamp(),
  });

  const members = [
    {
      docId: 'member_1',
      id: 1,
      ownerUid: adminUid,
      username: 'admin',
      role: 'admin',
      premium_active: true,
      coins_balance: 84,
      is_active: true,
      last_daily_bonus_date: '2026-12-07',
      created_at: '2026-12-06 13:11:33',
    },
    {
      docId: 'member_2',
      id: 2,
      ownerUid: 'legacy_2',
      username: 'testloh',
      role: 'user',
      premium_active: true,
      coins_balance: 75,
      is_active: true,
      last_daily_bonus_date: '2026-12-07',
      created_at: '2026-12-06 13:36:13',
    },
    {
      docId: 'member_3',
      id: 3,
      ownerUid: 'legacy_3',
      username: 'aman',
      role: 'premium',
      premium_active: true,
      coins_balance: 110,
      is_active: true,
      last_daily_bonus_date: '2026-12-07',
      created_at: '2026-12-06 13:37:05',
    },
  ];

  for (const m of members) {
    const { docId, ...data } = m;
    batch1.set(doc(db, 'club_members', docId), {
      ...data,
      visibility: 'club',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch1.set(doc(db, 'user_private', adminUid), {
    uid: adminUid,
    email: adminEmail,
    memberId: 'member_1',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const titles = [
    {
      docId: 'title_1',
      id: 1,
      tmdb_id: 438631,
      media_type: 'movie',
      name: 'Дюна',
      original_name: 'Dune',
      overview:
        'Наследник знаменитого дома Атрейдесов Пол отправляется вместе с семьей на одну из самых опасных планет во Вселенной — Арракис. Здесь нет ничего, кроме песка, палящего солнца, гигантских чудовищ и основной причины межгалактических конфликтов — невероятно ценного ресурса, который называется меланж. В результате захвата власти Пол вынужден бежать и скрываться, и это становится началом его эпического путешествия. Враждебный мир Арракиса приготовил для него множество тяжелых испытаний, но только тот, кто готов взглянуть в глаза своему страху, достоин стать избранным.',
      why_watch: 'папак',
      poster_url: 'https://image.tmdb.org/t/p/w500/3hbXNclcHaj5KiF6kK41GBMjyFr.jpg',
      backdrop_url: 'https://image.tmdb.org/t/p/w1280/xS0g3s4blsiPmtpjjb7chFjI1ip.jpg',
      release_date: '2021-09-15',
      tmdb_rating: 7.8,
      imdb_id: 'tt1160419',
      genres: ['фантастика', 'приключения'],
      seasons: [],
      created_at: '2026-12-06 13:36:38',
      updated_at: '2026-12-06 13:36:38',
    },
    {
      docId: 'title_2',
      id: 2,
      tmdb_id: 94605,
      media_type: 'tv',
      name: 'Аркейн',
      original_name: 'Arcane',
      overview:
        'В условиях глубоких разногласий между городами-близнецами, Пилтовером и Зауном, две сестры оказываются по разные стороны баррикад в войне технологий и убеждений.',
      why_watch: '1234',
      poster_url: 'https://image.tmdb.org/t/p/w500/hg6Tuh6LZuby6tSdRwsvRAZAJvm.jpg',
      backdrop_url: 'https://image.tmdb.org/t/p/w1280/5cvnxEHT3e39DvT6ARw4GNCFrB0.jpg',
      release_date: '2021-11-06',
      tmdb_rating: 8.7,
      imdb_id: 'tt11126994',
      genres: ['мультфильм', 'Боевик и Приключения', 'НФ и Фэнтези'],
      seasons: [
        { season_number: 1, name: 'Сезон 1', episode_count: 9 },
        { season_number: 2, name: 'Сезон 2', episode_count: 9 },
      ],
      created_at: '2026-12-06 13:37:31',
      updated_at: '2026-12-06 13:37:31',
    },
    {
      docId: 'title_3',
      id: 3,
      tmdb_id: 203701,
      media_type: 'tv',
      name: 'Аркейн: Преодоление разлома',
      original_name: 'Arcane: Bridging the Rift',
      overview:
        'История о том, как появился Аркейн. Узнайте об истоках отношений Riot Games с Fortiche Productions, анимационной студией, стоящей за сериалом, и о том, как они объединились, чтобы оживить мир League of Legends и создать уникальную историю, персонажей и стиль мультсериала.',
      why_watch: '5345345',
      poster_url: 'https://image.tmdb.org/t/p/w500/y3Mn89lOHv2d0gyW0kuPD27ctjB.jpg',
      backdrop_url: 'https://image.tmdb.org/t/p/w1280/qE7pjb1oBsx6hdeImgZ5lKY5PyP.jpg',
      release_date: '2022-08-04',
      tmdb_rating: 7.8,
      imdb_id: 'tt21633224',
      genres: ['документальный'],
      seasons: [{ season_number: 1, name: 'Сезон 1', episode_count: 5 }],
      created_at: '2026-12-06 13:37:42',
      updated_at: '2026-12-06 13:37:42',
    },
    {
      docId: 'title_4',
      id: 4,
      tmdb_id: 335984,
      media_type: 'movie',
      name: 'Бегущий по лезвию 2049',
      original_name: 'Blade Runner 2049',
      overview:
        'Содержимое тайной могилы вызывает интерес промышленного магната, а также офицера Кей из полиции Лос-Анджелеса, который отправляется на поиски пропавшей легенды.',
      why_watch: null,
      poster_url: 'https://image.tmdb.org/t/p/w500/fnIJeT9GZvscKm5PbmAvhTYDsLh.jpg',
      backdrop_url: 'https://image.tmdb.org/t/p/w1280/gNdLJU9TxrpGx4dkZidjys3fyy0.jpg',
      release_date: '2017-10-04',
      tmdb_rating: 7.6,
      imdb_id: 'tt1856101',
      genres: ['фантастика', 'драма'],
      seasons: [],
      created_at: '2026-12-06 14:15:42',
      updated_at: '2026-12-06 14:15:42',
    },
    {
      docId: 'title_5',
      id: 5,
      tmdb_id: null,
      media_type: 'movie',
      name: 'Лезвие',
      original_name: null,
      overview: null,
      why_watch: null,
      poster_url: null,
      backdrop_url: null,
      release_date: null,
      tmdb_rating: null,
      imdb_id: null,
      genres: [],
      seasons: [],
      created_at: '2026-12-06 14:22:29',
      updated_at: '2026-12-06 14:22:29',
    },
    {
      docId: 'title_6',
      id: 6,
      tmdb_id: 693134,
      media_type: 'movie',
      name: 'Дюна: Часть вторая',
      original_name: 'Dune: Part Two',
      overview:
        'Герцог Пол Атрейдес присоединяется к фременам, чтобы стать Муад Дибом, одновременно пытаясь остановить наступление войны.',
      why_watch: null,
      poster_url: 'https://image.tmdb.org/t/p/w500/3aLghRkuJc9cs770fxo4a6YWht3.jpg',
      backdrop_url: 'https://image.tmdb.org/t/p/w1280/eZ239CUp1d6OryZEBPnO2n87gMG.jpg',
      release_date: '2024-02-27',
      tmdb_rating: 8.1,
      imdb_id: 'tt15239678',
      genres: ['фантастика', 'приключения'],
      seasons: [],
      created_at: '2026-12-06 14:43:39',
      updated_at: '2026-12-06 14:43:39',
    },
  ];

  for (const t of titles) {
    const { docId, ...data } = t;
    batch1.set(doc(db, 'titles', docId), {
      ...data,
      ownerUid: adminUid,
      visibility: 'club',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch1.set(doc(db, 'auctions', 'auc_1'), {
    id: 1,
    name: 'Аукцион #1',
    categories: [],
    status: 'completed',
    created_by_admin_id: 1,
    ownerUid: adminUid,
    visibility: 'club',
    created_at: '2026-12-06 13:11:33',
    completed_at: '2026-12-06 13:40:10',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch1.set(doc(db, 'auctions', 'auc_2'), {
    id: 2,
    name: 'Аукцион #2',
    categories: [],
    status: 'draft',
    created_by_admin_id: 1,
    ownerUid: adminUid,
    visibility: 'club',
    created_at: '2026-12-06 13:40:19',
    completed_at: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch1.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'migration_batch_1');
  }

  // ── Batch 2: Dependent records referencing titles (requests, catalog_items, watched_entries) ──
  const batch2 = writeBatch(db);
  const usernameById: Record<number, string> = { 1: 'admin', 2: 'testloh', 3: 'aman' };

  const requests = [
    { id: 1, title_id: 1, proposed_by_user_id: 2, status: 'approved', created_at: '2026-12-06 13:36:38' },
    { id: 2, title_id: 2, proposed_by_user_id: 3, status: 'approved', created_at: '2026-12-06 13:37:31' },
    { id: 3, title_id: 3, proposed_by_user_id: 3, status: 'approved', created_at: '2026-12-06 13:37:42' },
    { id: 4, title_id: 4, proposed_by_user_id: 1, status: 'approved', created_at: '2026-12-06 14:23:01' },
    { id: 5, title_id: 5, proposed_by_user_id: 1, status: 'approved', created_at: '2026-12-06 14:27:36' },
  ];

  for (const r of requests) {
    batch2.set(doc(db, 'title_requests', `req_${r.id}`), {
      id: r.id,
      title_id: r.title_id,
      titleDocId: `title_${r.title_id}`,
      proposed_by_user_id: r.proposed_by_user_id,
      proposed_by_username: usernameById[r.proposed_by_user_id],
      ownerUid: ownerForUserId(r.proposed_by_user_id),
      status: r.status,
      visibility: 'club',
      created_at: r.created_at,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const catalogItems = [
    { id: 1, title_id: 1, category: 'movie', coins_total: 101, status: 'active', added_by_user_id: 2, created_at: '2026-12-06 13:36:38' },
    { id: 2, title_id: 2, category: 'cartoon', coins_total: 0, status: 'archived', added_by_user_id: 3, created_at: '2026-12-06 13:37:31' },
    { id: 3, title_id: 3, category: 'series', coins_total: 35, status: 'active', added_by_user_id: 3, created_at: '2026-12-06 13:37:42' },
    { id: 4, title_id: 4, category: 'movie', coins_total: 0, status: 'active', added_by_user_id: 1, created_at: '2026-12-06 14:23:01' },
    { id: 5, title_id: 5, category: 'movie', coins_total: 25, status: 'active', added_by_user_id: 1, created_at: '2026-12-06 14:27:36' },
  ];

  for (const ci of catalogItems) {
    batch2.set(doc(db, 'catalog_items', `cat_${ci.id}`), {
      id: ci.id,
      title_id: ci.title_id,
      titleDocId: `title_${ci.title_id}`,
      category: ci.category,
      coins_total: ci.coins_total,
      status: ci.status,
      added_by_user_id: ci.added_by_user_id,
      added_by_username: usernameById[ci.added_by_user_id],
      ownerUid: ownerForUserId(ci.added_by_user_id),
      visibility: 'club',
      created_at: ci.created_at,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const watchedEntries = [
    {
      id: 1,
      title_id: 5,
      category: 'movie',
      watch_status: 'watched',
      watched_season: 0,
      watched_episode: 0,
      watched_date: '2026-09-17',
      rating: 8,
      notes: 'ну круто',
      added_by_user_id: 2,
      created_at: '2026-12-06 13:57:55',
    },
    {
      id: 2,
      title_id: 4,
      category: 'movie',
      watch_status: 'watched',
      watched_season: 0,
      watched_episode: 0,
      watched_date: '2026-12-06',
      rating: 9,
      notes: 'лролролро',
      added_by_user_id: 1,
      created_at: '2026-12-06 14:15:42',
    },
    {
      id: 3,
      title_id: 1,
      category: 'movie',
      watch_status: 'watched',
      watched_season: 0,
      watched_episode: 0,
      watched_date: '2026-12-06',
      rating: 3,
      notes: 'рдродр опрон о 5ркр',
      added_by_user_id: 1,
      created_at: '2026-12-06 14:32:01',
    },
    {
      id: 4,
      title_id: 6,
      category: 'movie',
      watch_status: 'watched',
      watched_season: 0,
      watched_episode: 0,
      watched_date: '2026-12-06',
      rating: 3,
      notes: '6547655',
      added_by_user_id: 1,
      created_at: '2026-12-06 14:43:39',
    },
  ];

  for (const w of watchedEntries) {
    batch2.set(doc(db, 'watched_entries', `watched_${w.id}`), {
      id: w.id,
      title_id: w.title_id,
      titleDocId: `title_${w.title_id}`,
      category: w.category,
      watch_status: w.watch_status,
      watched_season: w.watched_season,
      watched_episode: w.watched_episode,
      watched_date: w.watched_date,
      rating: w.rating,
      notes: w.notes,
      added_by_user_id: w.added_by_user_id,
      added_by_username: usernameById[w.added_by_user_id],
      ownerUid: ownerForUserId(w.added_by_user_id),
      visibility: 'club',
      created_at: w.created_at,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch2.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'migration_batch_2');
  }

  // ── Batch 3: Auction lots, bets, coin transactions, spins, and sentinel ──
  const batch3 = writeBatch(db);

  const auctionLots = [
    { id: 1, auction_id: 1, catalog_item_id: 3, coins_total: 0, admin_bonus_weight: 50, is_active: true, created_at: '2026-12-06 13:38:03' },
    { id: 2, auction_id: 1, catalog_item_id: 2, coins_total: 0, admin_bonus_weight: 50, is_active: true, created_at: '2026-12-06 13:39:49' },
    { id: 3, auction_id: 1, catalog_item_id: 1, coins_total: 100, admin_bonus_weight: 0, is_active: true, created_at: '2026-12-06 13:39:52' },
    { id: 4, auction_id: 2, catalog_item_id: 1, coins_total: 101, admin_bonus_weight: 0, is_active: true, created_at: '2026-12-06 13:41:11' },
    { id: 5, auction_id: 2, catalog_item_id: 3, coins_total: 35, admin_bonus_weight: 0, is_active: true, created_at: '2026-12-06 13:41:12' },
    { id: 6, auction_id: 2, catalog_item_id: 4, coins_total: 0, admin_bonus_weight: 0, is_active: true, created_at: '2026-12-06 14:23:17' },
    { id: 7, auction_id: 2, catalog_item_id: 5, coins_total: 25, admin_bonus_weight: 0, is_active: true, created_at: '2026-12-06 14:27:48' },
  ];

  for (const lot of auctionLots) {
    batch3.set(doc(db, 'auctions', `auc_${lot.auction_id}`, 'lots', `lot_${lot.id}`), {
      id: lot.id,
      auction_id: lot.auction_id,
      catalog_item_id: lot.catalog_item_id,
      catalogItemDocId: `cat_${lot.catalog_item_id}`,
      coins_total: lot.coins_total,
      admin_bonus_weight: lot.admin_bonus_weight,
      is_active: lot.is_active,
      ownerUid: adminUid,
      visibility: 'club',
      created_at: lot.created_at,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const titleNameByCatalogId: Record<number, string> = {
    1: 'Дюна',
    2: 'Аркейн',
    3: 'Аркейн: Преодоление разлома',
    4: 'Бегущий по лезвию 2049',
    5: 'Лезвие',
  };

  const bets = [
    { id: 1, auction_id: null, catalog_item_id: 1, lot_id: null, user_id: 3, amount: 100, created_at: '2026-12-06 13:39:55' },
    { id: 2, auction_id: 2, catalog_item_id: 1, lot_id: 4, user_id: 1, amount: 1, created_at: '2026-12-06 13:49:32' },
    { id: 3, auction_id: 2, catalog_item_id: 3, lot_id: 5, user_id: 2, amount: 1, created_at: '2026-12-06 13:51:19' },
    { id: 4, auction_id: 2, catalog_item_id: 3, lot_id: 5, user_id: 2, amount: 24, created_at: '2026-12-06 13:51:25' },
    { id: 5, auction_id: 2, catalog_item_id: 3, lot_id: 5, user_id: 2, amount: 10, created_at: '2026-12-06 13:51:31' },
    { id: 6, auction_id: null, catalog_item_id: 5, lot_id: null, user_id: 1, amount: 25, created_at: '2026-12-06 14:27:45' },
  ];

  for (const b of bets) {
    batch3.set(doc(db, 'lot_bets', `bet_${b.id}`), {
      id: b.id,
      auction_id: b.auction_id,
      catalog_item_id: b.catalog_item_id,
      catalogItemDocId: `cat_${b.catalog_item_id}`,
      lot_id: b.lot_id,
      user_id: b.user_id,
      username: usernameById[b.user_id],
      ownerUid: ownerForUserId(b.user_id),
      amount: b.amount,
      title_name: titleNameByCatalogId[b.catalog_item_id] ?? null,
      visibility: 'club',
      created_at: b.created_at,
      createdAt: serverTimestamp(),
    });
  }

  const transactions = [
    { id: 1, user_id: 1, amount: 100, reason: 'daily_bonus', related_lot_id: null, related_catalog_item_id: null, granted_date: '2026-12-06', created_at: '2026-12-06 13:11:33' },
    { id: 2, user_id: 2, amount: 100, reason: 'daily_bonus', related_lot_id: null, related_catalog_item_id: null, granted_date: '2026-12-06', created_at: '2026-12-06 13:36:13' },
    { id: 3, user_id: 3, amount: 100, reason: 'daily_bonus', related_lot_id: null, related_catalog_item_id: null, granted_date: '2026-12-06', created_at: '2026-12-06 13:37:05' },
    { id: 4, user_id: 3, amount: -100, reason: 'bet', related_lot_id: null, related_catalog_item_id: 1, granted_date: null, created_at: '2026-12-06 13:39:55' },
    { id: 5, user_id: 1, amount: -1, reason: 'bet', related_lot_id: 4, related_catalog_item_id: 1, granted_date: null, created_at: '2026-12-06 13:49:32' },
    { id: 6, user_id: 3, amount: 100, reason: 'admin_grant', related_lot_id: null, related_catalog_item_id: null, granted_date: null, created_at: '2026-12-06 13:49:43' },
    { id: 7, user_id: 2, amount: -1, reason: 'bet', related_lot_id: 5, related_catalog_item_id: 3, granted_date: null, created_at: '2026-12-06 13:51:19' },
    { id: 8, user_id: 2, amount: -24, reason: 'bet', related_lot_id: 5, related_catalog_item_id: 3, granted_date: null, created_at: '2026-12-06 13:51:25' },
    { id: 9, user_id: 2, amount: -10, reason: 'bet', related_lot_id: 5, related_catalog_item_id: 3, granted_date: null, created_at: '2026-12-06 13:51:31' },
    { id: 10, user_id: 1, amount: -25, reason: 'bet', related_lot_id: null, related_catalog_item_id: 5, granted_date: null, created_at: '2026-12-06 14:27:45' },
    { id: 11, user_id: 1, amount: 10, reason: 'daily_bonus', related_lot_id: null, related_catalog_item_id: null, granted_date: '2026-12-07', created_at: '2026-12-07 09:25:19' },
    { id: 12, user_id: 2, amount: 10, reason: 'daily_bonus', related_lot_id: null, related_catalog_item_id: null, granted_date: '2026-12-07', created_at: '2026-12-07 09:25:19' },
    { id: 13, user_id: 3, amount: 10, reason: 'daily_bonus', related_lot_id: null, related_catalog_item_id: null, granted_date: '2026-12-07', created_at: '2026-12-07 09:25:19' },
  ];

  for (const tx of transactions) {
    batch3.set(doc(db, 'coin_transactions', `tx_${tx.id}`), {
      id: tx.id,
      user_id: tx.user_id,
      username: usernameById[tx.user_id],
      ownerUid: ownerForUserId(tx.user_id),
      amount: tx.amount,
      reason: tx.reason,
      related_lot_id: tx.related_lot_id,
      related_catalog_item_id: tx.related_catalog_item_id,
      related_title_name:
        tx.related_catalog_item_id ? titleNameByCatalogId[tx.related_catalog_item_id] ?? null : null,
      granted_date: tx.granted_date,
      created_at: tx.created_at,
      createdAt: serverTimestamp(),
    });
  }

  batch3.set(doc(db, 'spins', 'spin_1'), {
    id: 1,
    auction_id: 1,
    auctionDocId: 'auc_1',
    auction_name: 'Аукцион #1',
    created_by_admin_id: 3,
    created_by_admin_username: 'aman',
    ownerUid: adminUid,
    status: 'completed',
    total_weight: 200,
    seed_hash: 'aa670ae4f39fbd3239c8536a8cd61c86606b150daca63cdb7bd12b159586a796',
    seed: '24d4aa972f491c0808ca640d93f986eab6c574b9def3a039b927495158623374',
    winner_lot_id: 2,
    roll_value: 82,
    target_angle: 120.1885,
    sectors: [
      {
        lot_id: 1,
        catalog_item_id: 3,
        title_id: 3,
        title_name: 'Аркейн: Преодоление разлома',
        poster_url: 'https://image.tmdb.org/t/p/w500/y3Mn89lOHv2d0gyW0kuPD27ctjB.jpg',
        category: 'series',
        coins_total: 0,
        admin_bonus_weight: 50,
        effective_weight: 50,
        probability: 0.25,
        start_angle: 0,
        end_angle: 90,
      },
      {
        lot_id: 2,
        catalog_item_id: 2,
        title_id: 2,
        title_name: 'Аркейн',
        poster_url: 'https://image.tmdb.org/t/p/w500/hg6Tuh6LZuby6tSdRwsvRAZAJvm.jpg',
        category: 'cartoon',
        coins_total: 0,
        admin_bonus_weight: 50,
        effective_weight: 50,
        probability: 0.25,
        start_angle: 90,
        end_angle: 180,
      },
      {
        lot_id: 3,
        catalog_item_id: 1,
        title_id: 1,
        title_name: 'Дюна',
        poster_url: 'https://image.tmdb.org/t/p/w500/3hbXNclcHaj5KiF6kK41GBMjyFr.jpg',
        category: 'movie',
        coins_total: 100,
        admin_bonus_weight: 0,
        effective_weight: 100,
        probability: 0.5,
        start_angle: 180,
        end_angle: 360,
      },
    ],
    winner: {
      lot_id: 2,
      catalog_item_id: 2,
      title_id: 2,
      title_name: 'Аркейн',
      poster_url: 'https://image.tmdb.org/t/p/w500/hg6Tuh6LZuby6tSdRwsvRAZAJvm.jpg',
      category: 'cartoon',
      coins_total: 0,
      admin_bonus_weight: 50,
      effective_weight: 50,
      probability: 0.25,
      start_angle: 90,
      end_angle: 180,
    },
    visibility: 'club',
    created_at: '2026-12-06 13:40:10',
    completed_at: '2026-12-06 13:40:10',
    createdAt: serverTimestamp(),
  });

  batch3.set(sentinelRef, {
    migrated: true,
    migratedByUid: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch3.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'migration_batch_3');
  }

  return true;
}
