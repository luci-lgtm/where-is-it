import { describe, expect, it, vi } from 'vitest';
import { claude } from './claude.ts';
import type { Send } from '../src/notifications/push.ts';

const TABLES = ['person', 'place', 'product', 'stock_entry', 'tag', 'product_tag', 'shopping_entry', 'setting', 'change', 'sent_notification'];

/** Two litres of milk in the cupboard, which is exactly the minimum, and a stapler in the cabin. */
async function stocked() {
  const send = vi.fn<Send>(async () => 'sent');
  const home = await claude({ send });
  const places = await home.house();
  await home.run(
    { type: 'product.create', name: 'Milk', unit: 'l', is_food: true, minimum: 2000 },
    { type: 'stock.add', product_id: '$0', place_id: places.cupboard, quantity: 2000, expires_on: '2027-01-10' },
  );
  await home.run({ type: 'product.create', name: 'Stapler' });
  const subscribed = await home.app.inject({
    method: 'PUT', url: '/api/push', headers: home.headers,
    payload: { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } },
  });
  expect(subscribed.statusCode).toBe(200);
  const { access_token: token } = await home.connect();
  const milk = home.id('product', 'Milk');
  const entry = home.all('stock_entry')[0].id as number;
  const use = { type: 'use_stock', entry_id: entry, quantity: 1, unit: 'l' };
  const prepare = (...changes: object[]) => home.tool(token, 'prepare_changes', { changes });
  const save = (prepared_id: string) => home.tool(token, 'save_changes', { prepared_id });
  /** Everything stored, and the id counters. */
  const everything = () =>
    JSON.stringify([...TABLES, 'sqlite_sequence'].map((table) => home.db.prepare(`SELECT * FROM ${table}`).all()));
  return { ...home, notify: send, places, token, milk, entry, use, prepare, save, everything };
}

describe('preparing', () => {
  it('saves nothing, uses up no ids and tells nobody', async () => {
    const home = await stocked();
    const live = await home.app.inject({ url: '/api/events', headers: home.headers, payloadAsStream: true });
    let told = '';
    live.stream().on('data', (chunk) => (told += chunk));
    await vi.waitFor(() => expect(told).toContain('revision'));
    const [before, heard] = [home.everything(), told];

    const { error, text } = await home.prepare(
      home.use,
      { type: 'create_product', name: 'Honey', unit: 'pack', is_food: true, tags: ['sweet'] },
      { type: 'add_stock', product_id: '$1', place_id: home.places.cabin, quantity: 1, unit: 'pack' },
      { type: 'delete_product', product_id: home.milk },
    );
    expect(error, text).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(home.everything()).toBe(before);
    expect(home.notify).not.toHaveBeenCalled();
    expect(told).toBe(heard);

    // And saving does tell.
    await home.save((await home.prepare(home.use)).data.prepared_id);
    await vi.waitFor(() => expect(told).not.toBe(heard));
    expect(home.notify).toHaveBeenCalledOnce();
    live.stream().destroy();
    await home.app.close();
  });

  it('shows what the shopping list rules will do', async () => {
    const { prepare, use } = await stocked();
    expect((await prepare(use)).data).toMatchObject({
      preview: [
        'Milk, Floor 1 › Kitchen › Cupboard, expires 2027-01-10: 2 l → 1 l',
        'Automatic: Milk is added to the shopping list, 1 l',
      ],
      notes: [],
      valid_until: '2027-01-01T10:15:00.000Z',
    });
  });
});

describe('saving', () => {
  it('does exactly what the preview said', async () => {
    const home = await stocked();
    const { data } = await home.prepare(home.use);
    const saved = (await home.save(data.prepared_id)).data;
    expect(saved).toEqual({ saved: true, preview: data.preview, history_ids: [home.all('change').at(-1).id] });
    expect(home.all('stock_entry')).toMatchObject([{ id: home.entry, quantity: 1000 }]);
    expect(home.all('shopping_entry')).toMatchObject([{ product_id: home.milk, quantity: 1000, origin: 'automatic' }]);
    expect(home.all('change').at(-1)).toMatchObject({ source: 'claude', action: 'stock.adjust', person_id: 1 });
  });

  type Home = Awaited<ReturnType<typeof stocked>>;
  it.each<[string, (home: Home) => Promise<unknown>, (home: Home) => object, string | null]>([
    ['the same stock', (h) => h.run({ type: 'stock.adjust', entry_id: h.entry, difference: 1000 }), (h) => h.use, '3 l → 2 l'],
    ['the stock, now gone', (h) => h.run({ type: 'stock.remove', entry_id: h.entry }), (h) => h.use, null],
    [
      'the name of the place',
      (h) => h.run({ type: 'place.update', id: h.places.kitchen, name: 'Big kitchen' }),
      (h) => h.use,
      'Floor 1 › Big kitchen › Cupboard',
    ],
    [
      'the shopping entry',
      (h) => h.run({ type: 'shopping.add', product_id: h.milk, quantity: 5000 }),
      (h) => ({ type: 'add_to_shopping_list', product_id: h.milk, quantity: 1, unit: 'l' }),
      'Milk on the shopping list: 5 l → 1 l',
    ],
    [
      'the name, now taken',
      (h) => h.run({ type: 'product.create', name: 'Honey' }),
      () => ({ type: 'create_product', name: 'Honey', unit: 'pack', is_food: true }),
      null,
    ],
  ])('is refused after a change to %s', async (_what, meanwhile, change, now) => {
    const home = await stocked();
    const { data } = await home.prepare(change(home));
    await meanwhile(home);
    const before = home.everything();
    const refused = await home.save(data.prepared_id);
    expect(refused.error).toBe(true);
    expect(refused.data.error.code).toBe('changed_since');
    expect(refused.data.error).not.toHaveProperty('prepared_id');
    if (now) expect(refused.data.error.preview.join()).toContain(now);
    else expect(refused.data.error.preview).toEqual([]);
    expect(home.everything()).toBe(before);
    // It has to be prepared, and asked, again.
    expect((await home.save(data.prepared_id)).data.error.code).toBe('not_prepared');
  });

  it('is not stopped by an unrelated change, even one that takes the next ids', async () => {
    const home = await stocked();
    const { data } = await home.prepare(
      { type: 'create_product', name: 'Honey', unit: 'pack', is_food: true, tags: ['sweet'] },
      { type: 'add_stock', product_id: '$0', place_id: home.places.cabin, quantity: 2, unit: 'pack' },
      { type: 'add_to_shopping_list', product_id: '$0', quantity: 1, unit: 'pack' },
    );
    await home.run(
      { type: 'product.create', name: 'Batteries', tags: ['power'] },
      { type: 'stock.add', product_id: '$0', place_id: home.places.cabin, quantity: 4000 },
      { type: 'shopping.add', product_id: '$0', quantity: 1000 },
    );
    const { error, text } = await home.save(data.prepared_id);
    expect(error, text).toBe(false);
    const honey = home.id('product', 'Honey');
    expect(home.all('stock_entry').at(-1)).toMatchObject({ product_id: honey, quantity: 2000 });
    expect(home.all('shopping_entry').at(-1)).toMatchObject({ product_id: honey, quantity: 1000 });
  });

  it('is not stopped when the item was only put somewhere else last', async () => {
    const home = await stocked();
    const { data } = await home.prepare({ type: 'add_stock', product_id: home.milk, place_id: home.places.cabin, quantity: 1, unit: 'l' });
    await home.run({ type: 'stock.add', product_id: home.milk, place_id: home.places.kitchen, quantity: 1000 });
    expect((await home.save(data.prepared_id)).error).toBe(false);
  });
});
