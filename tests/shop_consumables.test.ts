import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { SUBWAY_DINO_COLOR_OPTIONS } from '../src/types/shop.ts';

process.env.NODE_ENV = 'test';

describe('Оформление магазина: скин Нянкэт и перекраски Сабвей Дино', () => {
  it('автоматически добавляет 2 предмета оформления, оставляет их в инвентаре и позволяет включать, отключать и переключать', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);

    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'shop_admin', password: 'password123' })
      .expect(201);

    const playerAgent = request.agent(app);
    await playerAgent
      .post('/api/v1/auth/register')
      .send({ username: 'dino_fan', password: 'password123', accepted_terms: true })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const playerRow = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get('dino_fan') as { id: number };
    db.prepare('UPDATE users SET coins_balance = 500 WHERE id = ?').run(playerRow.id);

    // 1. Встроенные предметы оформления присутствуют в каталоге магазина в категории cosmetic
    const catalogRes = await playerAgent.get('/api/v1/shop/items').expect(200);
    const nyanItem = catalogRes.body.find((i: { id: string }) => i.id === 'dino_nyan_cat');
    const emeraldDyeItem = catalogRes.body.find(
      (i: { id: string }) => i.id === 'subway_dino_dye_emerald'
    );

    expect(nyanItem).toBeDefined();
    expect(nyanItem.category).toBe('cosmetic');
    expect(nyanItem.usable).toBe(true);
    expect(nyanItem.effect_type).toBe('cosmetic_dino_nyan_cat');

    expect(emeraldDyeItem).toBeDefined();
    expect(emeraldDyeItem.category).toBe('cosmetic');
    expect(emeraldDyeItem.usable).toBe(true);
    expect(emeraldDyeItem.effect_type).toBe('cosmetic_subway_dino_color');
    expect(emeraldDyeItem.effect_payload).toEqual({ color_key: 'emerald' });

    // Изначально косметика стандартная
    const initialCosmetics = await playerAgent.get('/api/v1/shop/cosmetics').expect(200);
    expect(initialCosmetics.body).toEqual({
      dino_skin: 'default',
      subway_dino_color: 'default',
    });

    // 2. Игрок покупает 1 штуку скина Нянкэт: включение и отключение не тратят предмет
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: 'dino_nyan_cat', quantity: 1 })
      .expect(201);

    const enableNyanRes = await playerAgent
      .post('/api/v1/shop/inventory/dino_nyan_cat/use')
      .send({})
      .expect(200);
    expect(enableNyanRes.body.remaining_quantity).toBe(1);
    expect(enableNyanRes.body.effect_result).toEqual({ dino_skin: 'nyan_cat', active: true });

    const afterEnableNyan = await playerAgent.get('/api/v1/shop/cosmetics').expect(200);
    expect(afterEnableNyan.body).toEqual({
      dino_skin: 'nyan_cat',
      subway_dino_color: 'default',
    });

    // Повторное нажатие отключает скин, оставляя его в инвентаре
    const disableNyanRes = await playerAgent
      .post('/api/v1/shop/inventory/dino_nyan_cat/use')
      .send({})
      .expect(200);
    expect(disableNyanRes.body.remaining_quantity).toBe(1);
    expect(disableNyanRes.body.effect_result).toEqual({ dino_skin: 'default', active: false });

    const afterDisableNyan = await playerAgent.get('/api/v1/shop/cosmetics').expect(200);
    expect(afterDisableNyan.body).toEqual({
      dino_skin: 'default',
      subway_dino_color: 'default',
    });

    // Третье нажатие снова включает скин
    const reenableNyanRes = await playerAgent
      .post('/api/v1/shop/inventory/dino_nyan_cat/use')
      .send({})
      .expect(200);
    expect(reenableNyanRes.body.remaining_quantity).toBe(1);
    expect(reenableNyanRes.body.effect_result).toEqual({ dino_skin: 'nyan_cat', active: true });

    // 3. Игрок покупает и включает встроенную изумрудную краску — она остаётся в инвентаре
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: 'subway_dino_dye_emerald', quantity: 1 })
      .expect(201);

    const enableEmeraldRes = await playerAgent
      .post('/api/v1/shop/inventory/subway_dino_dye_emerald/use')
      .send({})
      .expect(200);
    expect(enableEmeraldRes.body.remaining_quantity).toBe(1);
    expect(enableEmeraldRes.body.effect_result).toEqual({
      subway_dino_color: 'emerald',
      active: true,
    });

    const afterEmeraldCosmetics = await playerAgent.get('/api/v1/shop/cosmetics').expect(200);
    expect(afterEmeraldCosmetics.body).toEqual({
      dino_skin: 'nyan_cat',
      subway_dino_color: 'emerald',
    });

    // 4. Админ может создать новую краску только в категории cosmetic
    expect(SUBWAY_DINO_COLOR_OPTIONS.length).toBeGreaterThanOrEqual(6);

    // Невалидная категория для косметического эффекта (pepega / consumable) -> 400
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        name: 'Неверный цвет пепеги',
        category: 'pepega',
        price: 15,
        effect_type: 'cosmetic_subway_dino_color',
        effect_payload: { color_key: 'amethyst' },
      })
      .expect(400);

    await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        name: 'Неверный цвет расходника',
        category: 'consumable',
        price: 15,
        effect_type: 'cosmetic_subway_dino_color',
        effect_payload: { color_key: 'amethyst' },
      })
      .expect(400);

    // Невалидный ключ цвета -> 400
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        name: 'Несуществующий цвет',
        category: 'cosmetic',
        price: 15,
        effect_type: 'cosmetic_subway_dino_color',
        effect_payload: { color_key: 'neon_rainbow_invalid' },
      })
      .expect(400);

    // Валидное создание аметистовой краски админом в категории cosmetic
    const createdAmethyst = await adminAgent
      .post('/api/v1/admin/shop/items')
      .send({
        id: 'subway_dino_dye_amethyst',
        name: 'Краска «Аметистовый дино»',
        category: 'cosmetic',
        icon_key: 'consumable_dino_dye_amethyst',
        price: 30,
        effect_type: 'cosmetic_subway_dino_color',
        effect_payload: { color_key: 'amethyst' },
      })
      .expect(201);

    expect(createdAmethyst.body.category).toBe('cosmetic');
    expect(createdAmethyst.body.usable).toBe(true);
    expect(createdAmethyst.body.effect_payload).toEqual({ color_key: 'amethyst' });

    // Игрок покупает аметистовую краску и свободно переключается между цветами без расходования
    await playerAgent
      .post('/api/v1/shop/purchase')
      .send({ item_id: 'subway_dino_dye_amethyst', quantity: 1 })
      .expect(201);

    const switchToAmethystRes = await playerAgent
      .post('/api/v1/shop/inventory/subway_dino_dye_amethyst/use')
      .send({})
      .expect(200);
    expect(switchToAmethystRes.body.remaining_quantity).toBe(1);
    expect(switchToAmethystRes.body.effect_result).toEqual({
      subway_dino_color: 'amethyst',
      active: true,
    });

    // Повторное нажатие на аметистовый отключает его (возвращает стандартный цвет)
    const disableAmethystRes = await playerAgent
      .post('/api/v1/shop/inventory/subway_dino_dye_amethyst/use')
      .send({})
      .expect(200);
    expect(disableAmethystRes.body.remaining_quantity).toBe(1);
    expect(disableAmethystRes.body.effect_result).toEqual({
      subway_dino_color: 'default',
      active: false,
    });

    // Снова переключаемся обратно на изумрудный — обе краски всё ещё в инвентаре
    const backToEmeraldRes = await playerAgent
      .post('/api/v1/shop/inventory/subway_dino_dye_emerald/use')
      .send({})
      .expect(200);
    expect(backToEmeraldRes.body.remaining_quantity).toBe(1);
    expect(backToEmeraldRes.body.effect_result).toEqual({
      subway_dino_color: 'emerald',
      active: true,
    });

    // Если игрок продаёт последнюю копию активной краски, цвет автоматически сбрасывается на стандартный
    await playerAgent
      .post('/api/v1/shop/inventory/subway_dino_dye_emerald/sell')
      .send({ quantity: 1 })
      .expect(200);

    const afterSellCosmetics = await playerAgent.get('/api/v1/shop/cosmetics').expect(200);
    expect(afterSellCosmetics.body).toEqual({
      dino_skin: 'nyan_cat',
      subway_dino_color: 'default',
    });

    // Редактирование админом цвета существующего оформления сохраняет usable=true
    const patchedItem = await adminAgent
      .patch('/api/v1/admin/shop/items/subway_dino_dye_amethyst')
      .send({
        effect_type: 'cosmetic_subway_dino_color',
        effect_payload: { color_key: 'cobalt' },
      })
      .expect(200);
    expect(patchedItem.body.usable).toBe(true);
    expect(patchedItem.body.effect_payload).toEqual({ color_key: 'cobalt' });

    db.close();
  });
});
