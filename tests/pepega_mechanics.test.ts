import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { calculateInventoryPassiveBonus } from '../server/services/shopPassiveIncome.ts';
import { grantInventoryPassiveBonusToAllActiveUsers } from '../server/services/shopService.ts';

process.env.NODE_ENV = 'test';

describe('Категория «Пепега» и механики пассивного дохода для пепег', () => {
  it('прибавляет настраиваемый процент от общего дохода пепег и не затрагивает предметы других категорий', () => {
    // 2 обычные пепеги (+10 Е/д каждая = 20 Е/д) + 1 процентная пепега (+25%, 0 базовых Е/д)
    // + 5 значков (collectible, +10 Е/д = 50 Е/д)
    // Процентный бонус: 25% от 20 Е/д = +5 Е/д -> доход пепег = 25 Е/д.
    // Значки не учитываются в базе процентов: +50 Е/д. Итого = 75 Е/д.
    const withSinglePercent = calculateInventoryPassiveBonus([
      {
        item_id: 'pepega',
        item_name: 'Пепега',
        category: 'pepega',
        quantity: 2,
        daily_passive_bonus: 10,
        effect_type: 'none',
        effect_payload: {},
      },
      {
        item_id: 'pepega_pct',
        item_name: 'Процентная Пепега',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 0,
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 25 },
      },
      {
        item_id: 'badge',
        item_name: 'Значок',
        category: 'collectible',
        quantity: 5,
        daily_passive_bonus: 10,
        effect_type: 'none',
        effect_payload: {},
      },
    ]);
    expect(withSinglePercent.total_inventory_items).toBe(8);
    expect(withSinglePercent.total_pepega_items).toBe(3);
    expect(withSinglePercent.global_percent_bonus).toBe(25);
    expect(withSinglePercent.total_daily_bonus).toBe(75);
    expect(withSinglePercent.breakdown.reduce((acc, r) => acc + r.subtotal, 0)).toBe(75);

    // Суммирование процентов при нескольких штуках и разных процентных пепегах:
    // База пепег = 40 Е/д; 2× (+10%) + 1× (+12.5%) = +32.5% -> 40 * 0.325 = +13 Е/д -> 53 Е/д.
    const stackedPercent = calculateInventoryPassiveBonus([
      {
        item_id: 'pepega',
        item_name: 'Пепега',
        category: 'pepega',
        quantity: 4,
        daily_passive_bonus: 10,
        effect_type: 'none',
        effect_payload: {},
      },
      {
        item_id: 'pepega_pct_a',
        item_name: 'Малый Процент',
        category: 'pepega',
        quantity: 2,
        daily_passive_bonus: 0,
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 10 },
      },
      {
        item_id: 'pepega_pct_b',
        item_name: 'Дробный Процент',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 0,
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 12.5 },
      },
    ]);
    expect(stackedPercent.global_percent_bonus).toBe(32.5);
    expect(stackedPercent.total_daily_bonus).toBe(53);
    expect(stackedPercent.breakdown.reduce((acc, r) => acc + r.subtotal, 0)).toBe(53);
  });

  it('прибавляет +1 Е/день только за пепеги категории «Пепега», включая саму себя', () => {
    const solo = calculateInventoryPassiveBonus([
      {
        item_id: 'pepega_plus',
        item_name: 'Счётная Пепега',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 0,
        effect_type: 'passive_add_per_total_item',
        effect_payload: {},
      },
      {
        item_id: 'hat',
        item_name: 'Косметическая шляпа',
        category: 'cosmetic',
        quantity: 4,
        daily_passive_bonus: 0,
        effect_type: 'none',
        effect_payload: {},
      },
    ]);
    expect(solo.total_pepega_items).toBe(1);
    expect(solo.total_daily_bonus).toBe(1);

    const withOthers = calculateInventoryPassiveBonus([
      {
        item_id: 'pepega',
        item_name: 'Пепега',
        category: 'pepega',
        quantity: 3,
        daily_passive_bonus: 2,
        effect_type: 'none',
        effect_payload: {},
      },
      {
        item_id: 'pepega_plus',
        item_name: 'Счётная Пепега',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 0,
        effect_type: 'passive_add_per_total_item',
        effect_payload: {},
      },
      {
        item_id: 'badge',
        item_name: 'Значок',
        category: 'collectible',
        quantity: 5,
        daily_passive_bonus: 1,
        effect_type: 'none',
        effect_payload: {},
      },
    ]);
    // 3 обычных пепеги (6) + 1 счётная за 4 пепеги (4) + 5 значков (5) = 15 Е/д
    expect(withOthers.total_pepega_items).toBe(4);
    expect(withOthers.total_daily_bonus).toBe(15);
  });

  it('повторяет совокупный доход и удваивает ×2 только пепег категории «Пепега» (включая защиту от циклов)', () => {
    const combined = calculateInventoryPassiveBonus([
      {
        item_id: 'pepega_gold',
        item_name: 'Золотая Пепега',
        category: 'pepega',
        quantity: 3,
        daily_passive_bonus: 5,
        effect_type: 'none',
        effect_payload: {},
      },
      {
        item_id: 'pepega_double_gold',
        item_name: 'Удвоитель Золотой',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 0,
        effect_type: 'passive_double_item_income',
        effect_payload: { target_item_id: 'pepega_gold' },
      },
      {
        item_id: 'pepega_copy_gold',
        item_name: 'Зеркальная Пепега',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 0,
        effect_type: 'passive_copy_item_income',
        effect_payload: { target_item_id: 'pepega_gold' },
      },
      // Предмет другой категории игнорируется даже при принудительной ссылке
      {
        item_id: 'non_pepega_target',
        item_name: 'Коллекционный кубок',
        category: 'collectible',
        quantity: 2,
        daily_passive_bonus: 10,
        effect_type: 'none',
        effect_payload: {},
      },
      {
        item_id: 'pepega_copy_non_pepega',
        item_name: 'Сломанная копия',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 0,
        effect_type: 'passive_copy_item_income',
        effect_payload: { target_item_id: 'non_pepega_target' },
      },
    ]);

    // 30 (Золотая с ×2) + 30 (Зеркальная) + 20 (кубки, не скопированы) = 80 Е/д
    expect(combined.total_daily_bonus).toBe(80);
    const sumBreakdown = combined.breakdown.reduce((acc, row) => acc + row.subtotal, 0);
    expect(sumBreakdown).toBe(80);

    // Защита от циклического копирования (A копирует B, B копирует A)
    const cyclic = calculateInventoryPassiveBonus([
      {
        item_id: 'copy_a',
        item_name: 'Копия A',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 2,
        effect_type: 'passive_copy_item_income',
        effect_payload: { target_item_id: 'copy_b' },
      },
      {
        item_id: 'copy_b',
        item_name: 'Копия B',
        category: 'pepega',
        quantity: 1,
        daily_passive_bonus: 3,
        effect_type: 'passive_copy_item_income',
        effect_payload: { target_item_id: 'copy_a' },
      },
    ]);
    expect(Number.isFinite(cyclic.total_daily_bonus)).toBe(true);
    expect(cyclic.total_daily_bonus).toBeGreaterThanOrEqual(5);
  });

  it('ограничивает механики категорией «Пепега», валидирует проценты в админском API и точно начисляет доход', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);

    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'pepega_admin', password: 'password123' })
      .expect(201);

    const playerAgent = request.agent(app);
    await playerAgent
      .post('/api/v1/auth/register')
      .send({ username: 'pepega_player', password: 'password123', accepted_terms: true })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const playerRow = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get('pepega_player') as { id: number };
    db.prepare('UPDATE users SET coins_balance = 5000 WHERE id = ?').run(playerRow.id);

    // Встроенная Пепега имеет категорию 'pepega'
    const adminList = await adminAgent.get('/api/v1/admin/shop/items').expect(200);
    const builtinPepega = adminList.body.find((it: { id: string }) => it.id === 'pepega');
    expect(builtinPepega?.category).toBe('pepega');

    // Обычный коллекционный предмет (не пепега)
    const badgeItem = await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        id: 'club_badge',
        name: 'Клубный значок',
        category: 'collectible',
        price: 15,
        daily_passive_bonus: 10,
      })
      .expect(201);

    // Нельзя назначить процентную механику предмету другой категории
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        name: 'Неверный значок',
        category: 'collectible',
        price: 10,
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 20 },
      })
      .expect(400);

    // Нельзя задать некорректные проценты (0, отрицательные, >1000, пустые)
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        name: 'Нулевой процент',
        category: 'pepega',
        price: 10,
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 0 },
      })
      .expect(400);

    await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        name: 'Слишком большой процент',
        category: 'pepega',
        price: 10,
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 1500 },
      })
      .expect(400);

    // Нельзя выбрать целью предмет не из категории «Пепега»
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        name: 'Копия значка',
        category: 'pepega',
        price: 10,
        effect_type: 'passive_copy_item_income',
        effect_payload: { target_item_id: badgeItem.body.id },
      })
      .expect(400);

    await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        name: 'Удвоитель значка',
        category: 'pepega',
        price: 10,
        effect_type: 'passive_double_item_income',
        effect_payload: { target_item_id: badgeItem.body.id },
      })
      .expect(400);

    // Создаём пепеги с механиками в категории 'pepega'
    const goldItem = await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        id: 'gold_pepega',
        name: 'Золотая Пепега',
        category: 'pepega',
        price: 20,
        daily_passive_bonus: 5,
        effect_type: 'none',
      })
      .expect(201);

    const addPerItem = await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        id: 'counter_pepega',
        name: 'Счётная Пепега',
        category: 'pepega',
        price: 30,
        daily_passive_bonus: 0,
        effect_type: 'passive_add_per_total_item',
      })
      .expect(201);

    const copyGold = await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        id: 'mirror_pepega',
        name: 'Зеркальная Пепега',
        category: 'pepega',
        price: 40,
        daily_passive_bonus: 0,
        effect_type: 'passive_copy_item_income',
        effect_payload: { target_item_id: goldItem.body.id },
      })
      .expect(201);
    expect(copyGold.body.effect_target_item_name).toBe('Золотая Пепега');

    const doubleGold = await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        id: 'double_pepega',
        name: 'Удвоитель Золотой',
        category: 'pepega',
        price: 50,
        daily_passive_bonus: 0,
        effect_type: 'passive_double_item_income',
        effect_payload: { target_item_id: goldItem.body.id },
      })
      .expect(201);

    const percentPepega = await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        id: 'percent_pepega',
        name: 'Процентная Пепега',
        category: 'pepega',
        price: 100,
        daily_passive_bonus: 0,
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 25 },
      })
      .expect(201);
    expect(percentPepega.body.effect_payload).toEqual({ percent: 25 });

    // Админ может изменить проценты на лету через PATCH
    const updatedPercent = await adminAgent
      .patch(`/api/v1/admin/shop/items/${percentPepega.body.id}`)
      .send({
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 50 },
      })
      .expect(200);
    expect(updatedPercent.body.effect_payload).toEqual({ percent: 50 });

    // Смена категории у пепеги на не-пепегу сбрасывает механику на 'none'
    const tempPepega = await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        id: 'temp_pepega',
        name: 'Временная Пепега',
        category: 'pepega',
        price: 10,
        effect_type: 'passive_percent_total_income',
        effect_payload: { percent: 15 },
      })
      .expect(201);
    const demoted = await adminAgent
      .patch(`/api/v1/admin/shop/items/${tempPepega.body.id}`)
      .send({ category: 'cosmetic' })
      .expect(200);
    expect(demoted.body.category).toBe('cosmetic');
    expect(demoted.body.effect_type).toBe('none');

    // Игрок покупает 1× Счётную Пепегу -> автоначисление работает даже с daily_passive_bonus = 0 (при наличии захода вчера)
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: addPerItem.body.id, quantity: 1 })
      .expect(201);
    const yesterdayUtc = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    db.prepare(
      `INSERT OR IGNORE INTO user_daily_visits (user_id, date_key, first_seen_at, last_seen_at, hits_count)
       VALUES (?, '2026-12-10', '2026-12-10 12:00:00', '2026-12-10 12:00:00', 1),
              (?, ?, '2026-01-01 12:00:00', '2026-01-01 12:00:00', 1)`
    ).run(playerRow.id, playerRow.id, yesterdayUtc);
    const autoGrant = grantInventoryPassiveBonusToAllActiveUsers(db, '2026-12-11');
    expect(autoGrant.grantedCount).toBe(1);

    // Игрок докупает 2× Золотая, 1× Удвоитель, 1× Зеркальная, 1× Процентная (+50%) + 3× Клубный значок (collectible, +10 Е каждый = 30 Е)
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: goldItem.body.id, quantity: 2 })
      .expect(201);
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: doubleGold.body.id, quantity: 1 })
      .expect(201);
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: copyGold.body.id, quantity: 1 })
      .expect(201);
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: percentPepega.body.id, quantity: 1 })
      .expect(201);
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: badgeItem.body.id, quantity: 3 })
      .expect(201);

    // Ожидаемый расчёт:
    // Пепег = 6 (1 счётная + 2 золотые + 1 удвоитель + 1 зеркальная + 1 процентная)
    // Не-пепег = 3 (значки -> 3 * 10 = 30 Е, не затрагиваются механиками пепег)
    // Доход пепег до процентной прибавки: 20 (Золотая×2) + 20 (Зеркальная) + 6 (Счётная) = 46 Е
    // Прибавка +50% от 46 Е = +23 Е -> доход пепег = 69 Е
    // Плюс значки: 69 + 30 = 99 Е!
    const statusRes = await playerAgent.get('/api/v1/shop/inventory/passive-bonus').expect(200);
    expect(statusRes.body.total_inventory_items).toBe(9);
    expect(statusRes.body.total_pepega_items).toBe(6);
    expect(statusRes.body.global_percent_bonus).toBe(50);
    expect(statusRes.body.total_daily_bonus).toBe(99);

    const claimRes = await playerAgent
      .post('/api/v1/shop/inventory/claim-passive-bonus')
      .expect(200);
    expect(claimRes.body.granted).toBe(true);
    expect(claimRes.body.amount).toBe(99);

    // Другой пользователь (админ) может посмотреть список инвентарей и подробный инвентарь игрока с его пассивным доходом
    const usersListRes = await adminAgent.get('/api/v1/shop/inventory/users').expect(200);
    const playerSummary = usersListRes.body.find((u: { id: number }) => u.id === playerRow.id);
    expect(playerSummary).toMatchObject({
      id: playerRow.id,
      username: 'pepega_player',
      total_items_count: 9,
      total_daily_bonus: 99,
    });

    const overviewRes = await adminAgent
      .get(`/api/v1/shop/inventory/users/${playerRow.id}`)
      .expect(200);
    expect(overviewRes.body.user.username).toBe('pepega_player');
    expect(overviewRes.body.items.length).toBe(6);
    expect(overviewRes.body.passive_bonus.total_daily_bonus).toBe(99);
    expect(overviewRes.body.passive_bonus.global_percent_bonus).toBe(50);
    expect(overviewRes.body.passive_bonus.claimed_today).toBe(true);
    expect(overviewRes.body.passive_bonus.claimed_amount_today).toBe(99);

    // Несуществующий пользователь возвращает 404
    await adminAgent.get('/api/v1/shop/inventory/users/999999').expect(404);
  });
});
