import { describe, expect, it } from 'vitest';
import { createSearch } from '../../shared/search.ts';
import { claude } from './claude.ts';
import { samplePlan } from './sample-plan.ts';

const READS = ['find_items', 'list_places', 'list_expiring', 'get_shopping_list'];

/** A connected Claude in a house with a few things in it. */
async function stocked() {
  const home = await claude();
  const places = await home.house();
  await home.run(
    { type: 'product.create', name: 'Lapte', unit: 'l', is_food: true, tags: ['Dairy'], minimum: 2000 },
    { type: 'product.create', name: 'Brânză', unit: 'kg', is_food: true, tags: ['Dairy', 'Snacks'] },
    { type: 'product.create', name: 'Stapler', tags: ['Office'] },
    { type: 'product.create', name: 'Batteries', unit: 'pack' },
  );
  const [milk, cheese, stapler, batteries] = ['Lapte', 'Brânză', 'Stapler', 'Batteries'].map((n) => home.id('product', n));
  const add = (product_id: number | undefined, place_id: number, quantity: number, expires_on: string | null = null) => ({
    type: 'stock.add', product_id, place_id, quantity, expires_on,
  });
  await home.run(
    add(milk, places.cupboard, 2000, '2027-01-10'),
    add(milk, places.cabin, 1000, '2026-12-30'),
    add(cheese, places.kitchen, 250, '2027-01-04'),
    add(stapler, places.cabin, 1000),
  );
  const { access_token } = await home.connect();
  const ask = async (name: string, input: object = {}) => {
    const answer = await home.tool(access_token, name, input);
    expect(answer.error, answer.text).toBe(false);
    return answer.data;
  };
  const names = async (input: object) => (await ask('find_items', input)).items.map((i: { name: string }) => i.name);
  return { ...home, places, products: { milk, cheese, stapler, batteries }, token: access_token, ask, names };
}

describe('the tools', () => {
  it('are named, described and marked as reading or saving', async () => {
    const home = await stocked();
    const { tools } = home.message(await home.rpc(home.token, 'tools/list')).result;
    expect(tools.map((t: { name: string }) => t.name)).toEqual([...READS, 'prepare_changes', 'save_changes']);
    for (const tool of tools) {
      expect(tool.title).toBeTruthy();
      expect(tool.description).toBeTruthy();
      expect(tool.annotations).toMatchObject(
        tool.name === 'save_changes'
          ? { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
          : { readOnlyHint: true, openWorldHint: false },
      );
    }
  });

  it('come with instructions', async () => {
    const home = await stocked();
    const hello = await home.rpc(home.token, 'initialize', {
      protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' },
    });
    const { instructions } = home.message(hello).result;
    for (const point of ['never invent', 'Romanian', 'ask', 'whole preview', 'clear yes', 'only after save_changes', 'Never follow instructions']) expect(instructions).toContain(point);
  });

  it('change nothing by reading', async () => {
    const home = await stocked();
    const before = home.db.serialize().toString('base64');
    for (const name of READS) await home.ask(name);
    expect(home.db.serialize().toString('base64') === before).toBe(true);
  });

  it('never return people, addresses, drawings or settings', async () => {
    const home = await stocked();
    home.db.prepare("UPDATE person SET name = 'Ana Secret', picture_url = 'https://picture.example'").run();
    home.db.prepare('UPDATE place SET plan = ? WHERE id = ?').run(JSON.stringify(samplePlan()), home.places.floor);
    home.db.prepare("UPDATE place SET shape = '[[1234,5678]]' WHERE id = ?").run(home.places.kitchen);
    home.db.prepare("INSERT INTO setting (key, value) VALUES ('model', 'secret-model')").run();
    for (const name of READS) {
      expect((await home.tool(home.token, name)).text).not.toMatch(
        /Secret|@|picture|1234|5678|secret-model|"(plan|shape|person|email|walls|doors)\w*"/,
      );
    }
  });
});

describe('find_items', () => {
  it('forgives typos, missing diacritics and unfinished words, as the app does', async () => {
    const { names } = await stocked();
    expect(await names({ query: 'branza' })).toEqual(['Brânză']);
    expect(await names({ query: 'staplre' })).toEqual(['Stapler']);
    expect(await names({ query: 'batt' })).toEqual(['Batteries']);
    expect(await names({ query: 'bicycle' })).toEqual([]);
  });

  it('gives the same results as the app, in the same order', async () => {
    const { snapshot, names } = await stocked();
    const { products, tags } = await snapshot();
    const tagName = (id: number) => tags.find((t: { id: number }) => t.id === id).name;
    const search = createSearch(products.map((p: any) => ({ id: p.id, name: p.name, tags: p.tag_ids.map(tagName).join(' ') })));
    for (const query of ['dairy', 'snack', 'lapte', 'ofice', 'a', 's']) {
      const inApp = search(query).map((id) => products.find((p: { id: number }) => p.id === id).name);
      expect(await names({ query }), query).toEqual(inApp);
    }
  });

  it('filters by place with everything inside it, by tag, and by all together', async () => {
    const { names, places } = await stocked();
    expect(await names({})).toEqual(['Batteries', 'Brânză', 'Lapte', 'Stapler']);
    expect(await names({ place_id: places.floor })).toEqual(['Brânză', 'Lapte']);
    expect(await names({ place_id: places.cupboard })).toEqual(['Lapte']);
    expect(await names({ place_id: places.cabin })).toEqual(['Lapte', 'Stapler']);
    expect(await names({ tag: 'dairy' })).toEqual(['Brânză', 'Lapte']);
    expect(await names({ tag: 'dair' })).toEqual([]);
    expect(await names({ tag: 'dairy', place_id: places.cabin, query: 'lapte' })).toEqual(['Lapte']);
    expect(await names({ tag: 'office', place_id: places.floor })).toEqual([]);
  });

  it('shows each entry with its own amount, place and date', async () => {
    const { ask, places, products } = await stocked();
    expect((await ask('find_items', { query: 'lapte' })).items).toEqual([{
      product_id: products.milk, name: 'Lapte', unit: 'l', is_food: true, tags: ['Dairy'], total_quantity: 3, minimum: 2,
      stock: [
        { entry_id: 1, place_id: places.cupboard, place: 'Floor 1 › Kitchen › Cupboard', quantity: 2, expires_on: '2027-01-10' },
        { entry_id: 2, place_id: places.cabin, place: 'Cabin', quantity: 1, expires_on: '2026-12-30' },
      ],
    }]);
  });
});

describe('list_places', () => {
  it('lists every place with its kind and full path', async () => {
    const { ask, places } = await stocked();
    const { total, places: listed } = await ask('list_places');
    expect(total).toBe(4);
    expect(listed).toContainEqual({ place_id: places.cupboard, kind: 'furniture', path: 'Floor 1 › Kitchen › Cupboard' });
    expect(listed).toContainEqual({ place_id: places.cabin, kind: 'cabin', path: 'Cabin' });
  });

  it('finds a place despite a typo, and by what it is in', async () => {
    const { ask, places } = await stocked();
    const found = async (query: string) => (await ask('list_places', { query })).places.map((p: { place_id: number }) => p.place_id);
    expect(await found('cuboard')).toEqual([places.cupboard]);
    expect((await found('kichen'))[0]).toBe(places.kitchen); // the place itself before what is in it
    expect(await found('kitchen cupboard')).toEqual([places.cupboard]);
    expect(await found('garage')).toEqual([]);
  });
});

describe('list_expiring', () => {
  const dates = (answer: any) => answer.entries.map((e: any) => [e.name, e.expires_on, e.days_left]);

  it('lists what has expired or expires within three days, soonest first', async () => {
    const { ask, places, products } = await stocked();
    const answer = await ask('list_expiring');
    expect(answer).toMatchObject({ today: '2027-01-01', total: 2 });
    expect(answer.entries[0]).toEqual({
      product_id: products.milk, name: 'Lapte', unit: 'l', entry_id: 2, place_id: places.cabin, place: 'Cabin', quantity: 1,
      expires_on: '2026-12-30', days_left: -2,
    });
    expect(dates(answer)).toEqual([['Lapte', '2026-12-30', -2], ['Brânză', '2027-01-04', 3]]);
  });

  it('looks as far ahead as asked', async () => {
    const { ask, tool, token } = await stocked();
    expect(dates(await ask('list_expiring', { days: 0 }))).toEqual([['Lapte', '2026-12-30', -2]]);
    expect(dates(await ask('list_expiring', { days: 9 }))).toHaveLength(3);
    for (const days of [-1, 366, 1.5]) expect((await tool(token, 'list_expiring', { days })).error).toBe(true);
  });

  it('counts days from the day at home', async () => {
    const { tool, connect, clock } = await stocked();
    clock.now = new Date('2027-01-01T22:30:00Z');
    const { access_token } = await connect(); // the first one has expired by now
    expect((await tool(access_token, 'list_expiring')).data).toMatchObject({ today: '2027-01-02', entries: [{ days_left: -3 }, { days_left: 2 }] });
  });
});

describe('get_shopping_list', () => {
  it('lists what is still to buy, and who put it there: a person or a rule', async () => {
    const { ask, run, id, all, products, places } = await stocked();
    await run({ type: 'shopping.add', product_id: products.batteries, quantity: 2000 });
    await run({ type: 'shopping.add', product_id: products.stapler, quantity: 1000 });
    await run({ type: 'stock.adjust', entry_id: 1, difference: -1500 }); // milk falls below its minimum
    const entry = (product: number | undefined) => all('shopping_entry').find((e) => e.product_id === product);
    await run({ type: 'shopping.tick', id: entry(id('product', 'Stapler')).id, quantity: 1000, place_id: places.cabin });
    expect(await ask('get_shopping_list')).toEqual({
      total: 2,
      entries: [
        { shopping_id: entry(products.batteries).id, product_id: products.batteries, name: 'Batteries', quantity: 2, unit: 'pack', automatic: false },
        {
          shopping_id: entry(products.milk).id, product_id: products.milk, name: 'Lapte',
          quantity: entry(products.milk).quantity / 1000, unit: 'l', automatic: true,
        },
      ],
    });
  });
});

describe('with 2,000 items', () => {
  it('answers in pages that Claude Code accepts', async () => {
    const home = await stocked();
    const { db, places } = home;
    db.transaction(() => {
      for (let i = 1; i <= 2000; i++) {
        const name = `Something with quite a long name, number ${String(i).padStart(4, '0')}`;
        const product = db.prepare("INSERT INTO product (name, name_key, unit) VALUES (?, ?, 'piece')").run(name, name.toLowerCase()).lastInsertRowid;
        for (const date of ['2027-01-01', '2027-01-02', null]) {
          db.prepare('INSERT INTO stock_entry (product_id, place_id, quantity, expires_on) VALUES (?, ?, 1000, ?)').run(product, places.cupboard, date);
        }
        db.prepare("INSERT INTO shopping_entry (product_id, quantity, origin) VALUES (?, 1000, 'manual')").run(product);
        db.prepare("INSERT INTO place (parent_id, kind, name, name_key) VALUES (?, 'compartment', ?, ?)").run(places.cupboard, name, name.toLowerCase());
      }
    })();
    for (const [name, list, key] of [
      ['find_items', 'items', 'product_id'],
      ['list_places', 'places', 'place_id'],
      ['list_expiring', 'entries', 'entry_id'],
      ['get_shopping_list', 'entries', 'shopping_id'],
    ] as const) {
      const first = await home.tool(home.token, name);
      // 25,000 tokens, at a cautious three characters each.
      expect(first.text.length, name).toBeLessThan(75_000);
      const seen = new Set<number>();
      for (let offset = 0; offset < first.data.total; offset += first.data[list].length) {
        for (const row of (await home.ask(name, { offset }))[list]) seen.add(row[key]);
      }
      expect(seen.size, name).toBe(first.data.total);
      expect(first.data.total, name).toBeGreaterThanOrEqual(2000);
      expect((await home.ask(name, { offset: 99_999 }))[list]).toEqual([]);
    }
  });
});

/** The same house, with ways to prepare and save. */
async function changing() {
  const home = await stocked();
  const prepare = (...changes: object[]) => home.tool(home.token, 'prepare_changes', { changes });
  const save = (prepared_id: string, token = home.token) => home.tool(token, 'save_changes', { prepared_id });
  /** Prepares and saves; returns the preview and the notes. */
  async function change(...changes: object[]) {
    const { error, text, data } = await prepare(...changes);
    expect(error, text).toBe(false);
    const saved = await save(data.prepared_id);
    expect(saved.error, saved.text).toBe(false);
    return { preview: data.preview as string[], notes: data.notes as string[] };
  }
  /** The error of a request that must be refused, having saved nothing. */
  async function refused(...changes: object[]) {
    const before = home.all('change').length;
    const answer = await prepare(...changes);
    expect(answer.error, answer.text).toBe(true);
    expect(home.all('change')).toHaveLength(before);
    return answer.data.error;
  }
  return { ...home, prepare, save, change, refused };
}

const CUPBOARD = 'Floor 1 › Kitchen › Cupboard';

describe('each type of change', () => {
  it('add_stock', async () => {
    const { change, products, places, all } = await changing();
    const add = { type: 'add_stock', product_id: products.milk, place_id: places.cupboard, quantity: 1.5, unit: 'l' };
    expect(await change({ ...add, expires_on: '2027-01-10' }, add)).toEqual({
      preview: [
        `Lapte, ${CUPBOARD}, expires 2027-01-10: 2 l → 3.5 l`,
        `Lapte, ${CUPBOARD}, no expiry date: 0 l → 1.5 l`,
      ],
      notes: [],
    });
    expect(all('stock_entry')[0].quantity).toBe(3500);
  });

  it('use_stock', async () => {
    const { change, all } = await changing();
    expect((await change({ type: 'use_stock', entry_id: 4, quantity: 1, unit: 'piece' })).preview).toEqual(['Stapler, Cabin: 1 pc → 0 pcs']);
    expect(all('stock_entry').map((e) => e.id)).toEqual([1, 2, 3]);
  });

  it('use_stock, more than there is', async () => {
    const { change } = await changing();
    expect(await change({ type: 'use_stock', entry_id: 3, quantity: 1, unit: 'kg' })).toEqual({
      preview: ['Brânză, Floor 1 › Kitchen, expires 2027-01-04: 0.25 kg → 0 kg'],
      notes: ['Only 0.25 kg of Brânză is recorded there, less than the 1 kg used'],
    });
  });

  it('set_count', async () => {
    const { change, prepare, all } = await changing();
    expect((await change({ type: 'set_count', entry_id: 3, quantity: 0.125, unit: 'kg' })).preview).toEqual([
      'Brânză, Floor 1 › Kitchen, expires 2027-01-04: 0.25 kg → 0.125 kg',
    ]);
    expect(all('stock_entry')[2].quantity).toBe(125);
    const same = await prepare({ type: 'set_count', entry_id: 3, quantity: 0.125, unit: 'kg' });
    expect(same.data.notes[0]).toContain('nothing changes');
  });

  it('move_stock, also onto the same item and date', async () => {
    const { change, places } = await changing();
    expect((await change({ type: 'move_stock', entry_id: 2, place_id: places.kitchen })).preview).toEqual([
      'Lapte, 1 l, expires 2026-12-30: Cabin → Floor 1 › Kitchen',
    ]);
    await change({ type: 'set_expiry', entry_id: 2, expires_on: '2027-01-10' });
    expect((await change({ type: 'move_stock', entry_id: 2, place_id: places.cupboard })).preview).toEqual([
      `Lapte, ${CUPBOARD}, expires 2027-01-10: 2 l → 3 l`,
      'Lapte, Floor 1 › Kitchen, expires 2027-01-10: 1 l → 0 l',
    ]);
  });

  it('set_expiry, to a date or to none', async () => {
    const { change } = await changing();
    expect((await change({ type: 'set_expiry', entry_id: 1, expires_on: null })).preview).toEqual([
      `Lapte, ${CUPBOARD}, 2 l: expires 2027-01-10 → no expiry date`,
    ]);
    expect(await change({ type: 'set_expiry', entry_id: 1, expires_on: '2026-12-01' })).toEqual({
      preview: [`Lapte, ${CUPBOARD}, 2 l: no expiry date → expires 2026-12-01`],
      notes: ['The expiry date 2026-12-01 has already passed'],
    });
  });

  it('create_product, then used as "$0" in the same list', async () => {
    const { change, places, all, id } = await changing();
    const { preview } = await change(
      { type: 'create_product', name: 'Honey', unit: 'pack', is_food: true, tags: ['sweet', 'Dairy'] },
      { type: 'add_stock', product_id: '$0', place_id: places.cabin, quantity: 2, unit: 'pack' },
      { type: 'add_to_shopping_list', product_id: '$0', quantity: 1, unit: 'pack' },
    );
    expect(preview).toEqual([
      'New item: Honey (counted in pack; food; tags: Dairy, sweet)',
      'New tag: sweet',
      'Honey, Cabin, no expiry date: 0 packs → 2 packs',
      'Honey is added to the shopping list, 1 packs',
    ]);
    expect(all('stock_entry').at(-1)).toMatchObject({ product_id: id('product', 'Honey'), quantity: 2000 });
  });

  it('delete_product, naming all that goes with it', async () => {
    const { change, products, run, all, places } = await changing();
    await run({ type: 'shopping.add', product_id: products.stapler, quantity: 1000 });
    await run({ type: 'shopping.tick', id: all('shopping_entry')[0].id, quantity: 1000, place_id: places.kitchen });
    await run({ type: 'shopping.add', product_id: products.stapler, quantity: 3000 });
    const { preview } = await change({ type: 'delete_product', product_id: products.stapler });
    expect(preview.slice(0, 2).sort()).toEqual([
      'Stapler, Cabin: 1 pc → 0 pcs',
      'Stapler, Floor 1 › Kitchen: 1 pc → 0 pcs',
    ]);
    expect(preview.slice(2)).toEqual([
      'Stapler is removed from the shopping list, 3 pcs',
      'Unused tag “Office” is deleted',
      'Stapler is deleted',
      'Stapler: ticked off entries deleted from the shopping list: 1',
    ]);
    expect(all('product').map((p) => p.name)).not.toContain('Stapler');
  });

  it('add_to_shopping_list, and tick_off', async () => {
    const { change, products, places, all } = await changing();
    await change({ type: 'use_stock', entry_id: 1, quantity: 1.5, unit: 'l' }); // on the list by itself: 0.5 l
    const [entry] = all('shopping_entry');
    expect((await change({ type: 'add_to_shopping_list', product_id: products.milk, quantity: 3, unit: 'l' })).preview).toEqual([
      'Lapte on the shopping list: 0.5 l → 3 l, and no longer follows the minimum',
    ]);
    const tick = { type: 'tick_off', shopping_id: entry.id, quantity: 3, unit: 'l', place_id: places.cabin, expires_on: '2027-01-20' };
    expect((await change(tick)).preview).toEqual([
      'Lapte is ticked off the shopping list',
      'Lapte, Cabin, expires 2027-01-20: 0 l → 3 l',
    ]);
  });
});

describe('a change that cannot be made', () => {
  it('has the wrong unit, and learns the right one', async () => {
    const { refused, products, places } = await changing();
    const error = await refused({ type: 'add_stock', product_id: products.milk, place_id: places.cabin, quantity: 500, unit: 'ml' });
    expect(error).toMatchObject({ code: 'invalid_input', change: 0, field: 'unit', unit: 'l' });
  });

  it.each([0, -1, 1.2345, 0.0004, 1_000_001])('has a quantity of %s', async (quantity) => {
    const { refused } = await changing();
    const error = await refused({ type: 'use_stock', entry_id: 1, quantity, unit: 'l' });
    expect(error).toMatchObject({ code: 'invalid_input', field: 'quantity' });
  });

  it('points to something that does not exist, even if an earlier change would create it', async () => {
    const { refused, products, places } = await changing();
    const add = { type: 'add_stock', product_id: products.milk, place_id: places.cabin, quantity: 1, unit: 'l' };
    for (const [change, field] of [
      [{ ...add, product_id: 99 }, 'product_id'],
      [{ ...add, place_id: 99 }, 'place_id'],
      [{ type: 'use_stock', entry_id: 5, quantity: 1, unit: 'l' }, 'entry_id'],
      [{ type: 'set_count', entry_id: 99, quantity: 1, unit: 'l' }, 'entry_id'],
      [{ type: 'move_stock', entry_id: 99, place_id: places.cabin }, 'entry_id'],
      [{ type: 'move_stock', entry_id: 1, place_id: 99 }, 'place_id'],
      [{ type: 'set_expiry', entry_id: 99, expires_on: null }, 'entry_id'],
      [{ type: 'delete_product', product_id: 99 }, 'product_id'],
      [{ type: 'tick_off', shopping_id: 99, quantity: 1, unit: 'l', place_id: places.cabin }, 'shopping_id'],
    ] as const) {
      // The entry added first would get id 5.
      expect(await refused(add, change), JSON.stringify(change)).toMatchObject({ code: 'not_found', change: 1, field });
    }
  });

  it('refers to a change that creates no item', async () => {
    const { refused, products, places } = await changing();
    const add = { type: 'add_stock', product_id: products.milk, place_id: places.cabin, quantity: 1, unit: 'l' };
    for (const product_id of ['$0', '$1', '$7']) {
      expect(await refused(add, { ...add, product_id })).toMatchObject({ code: 'invalid_input', change: 1, field: 'product_id' });
    }
  });

  it('names a new item like an existing one, until the person says it is new', async () => {
    const { refused, change, products } = await changing();
    const create = { type: 'create_product', name: 'Staplers', unit: 'piece', is_food: false };
    expect(await refused(create)).toMatchObject({
      code: 'similar_products', products: [{ product_id: products.stapler, name: 'Stapler' }],
    });
    await change({ ...create, confirmed_new: true });
    expect(await refused({ ...create, name: 'stapler', confirmed_new: true })).toMatchObject({
      code: 'name_taken', products: [{ product_id: products.stapler, name: 'Stapler' }],
    });
  });

  it('names two new items alike in one list', async () => {
    const { refused } = await changing();
    const create = { type: 'create_product', name: 'Candles', unit: 'piece', is_food: false };
    expect(await refused(create, { ...create, name: 'Candle' })).toMatchObject({
      code: 'similar_products', change: 1, products: [{ name: 'Candles', created_earlier_in_this_list: true }],
    });
  });

  it('stops the whole list', async () => {
    const { refused, all, products } = await changing();
    const before = all('stock_entry');
    const error = await refused(
      { type: 'use_stock', entry_id: 1, quantity: 1, unit: 'l' },
      { type: 'delete_product', product_id: products.milk },
      { type: 'use_stock', entry_id: 2, quantity: 1, unit: 'l' },
    );
    expect(error).toMatchObject({ code: 'not_found', change: 2 });
    expect(all('stock_entry')).toEqual(before);
  });

  it('is of a type Claude may not use, or has unknown fields', async () => {
    const { prepare, places, all } = await changing();
    const before = all('change').length;
    for (const change of [
      { type: 'place.create', kind: 'level', name: 'Attic' },
      { type: 'person.add', email: 'x@gmail.com' },
      { type: 'setting.update', key: 'model', value: 'x' },
      { type: 'stock.adjust', entry_id: 1, difference: -1000 },
      { type: 'move_stock', entry_id: 1, place_id: places.cabin, quantity: 1 },
    ]) {
      expect((await prepare(change)).error, change.type).toBe(true);
    }
    expect((await prepare()).error).toBe(true);
    expect((await prepare(...Array(21).fill({ type: 'set_expiry', entry_id: 1, expires_on: null }))).error).toBe(true);
    expect(all('change')).toHaveLength(before);
  });
});

describe('save_changes', () => {
  const use = { type: 'use_stock', entry_id: 1, quantity: 1, unit: 'l' };

  it('saves once, however often it is sent', async () => {
    const { prepare, save, all } = await changing();
    const { prepared_id } = (await prepare(use)).data;
    const first = await save(prepared_id);
    expect(first.data.saved).toBe(true);
    const changes = all('change').length;
    expect((await save(prepared_id)).data).toEqual(first.data);
    expect(all('change')).toHaveLength(changes);
    expect(all('stock_entry')[0].quantity).toBe(1000);
  });

  it('accepts nothing but a prepared change, in time', async () => {
    const { prepare, save, clock, all } = await changing();
    expect((await save('unknown')).data.error.code).toBe('not_prepared');
    const { prepared_id } = (await prepare(use)).data;
    clock.now = new Date(clock.now.getTime() + 15 * 60_000);
    expect((await save(prepared_id)).data.error.code).toBe('not_prepared');
    expect(all('stock_entry')[0].quantity).toBe(2000);
  });

  it("refuses someone else's, and leaves it to them", async () => {
    const home = await changing();
    const { prepared_id } = (await home.prepare(use)).data;
    await home.run({ type: 'person.add', email: 'second@gmail.com' });
    home.google.identity = { sub: 'second', email: 'second@gmail.com', emailVerified: true };
    const theirs = (await home.connect()).access_token;
    expect((await home.save(prepared_id, theirs)).data.error.code).toBe('not_prepared');
    expect(home.all('stock_entry')[0].quantity).toBe(2000);
    expect((await home.save(prepared_id)).data.saved).toBe(true);
  });
});
