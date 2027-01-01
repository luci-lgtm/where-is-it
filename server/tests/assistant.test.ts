import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Proposal } from '../../shared/assistant.ts';
import { missing, proposalActions } from '../../shared/assistant.ts';
import { expiryDate } from '../src/assistant/dates.ts';
import { convert, type Understood } from '../src/assistant/interpret.ts';
import { createModel } from '../src/assistant/model.ts';
import { fakeModel } from './helpers.ts';
import { inventory } from './inventory.ts';

const nothing: Understood = { what: 'put', product: '' };

/** A house whose model always understands these changes. */
async function understanding(...changes: Partial<Understood>[]) {
  const home = await inventory({ model: fakeModel(() => ({ changes: changes.map((c) => ({ ...nothing, ...c })) })) });
  const places = await home.house();
  const post = (path: string, payload: object) =>
    home.app.inject({ method: 'POST', url: `/api/assistant/${path}`, headers: home.headers, payload });
  const interpret = async () => (await post('interpret', { text: 'something' })).json().proposals as Proposal[];
  const confirm = async (proposals: Proposal[]) =>
    home.app.inject({
      method: 'POST', url: '/api/actions', headers: home.headers,
      payload: { source: 'assistant', actions: proposalActions(proposals, await home.snapshot()) },
    });
  const milk = async (place: number, expires_on: string | null = null, quantity = 2000) => {
    if (!home.all('product').length) await home.run({ type: 'product.create', name: 'Milk', unit: 'l', is_food: true });
    await home.run({ type: 'stock.add', product_id: home.id('product', 'Milk'), place_id: place, quantity, expires_on });
  };
  return { ...home, places, post, interpret, confirm, milk };
}

describe('instructions', () => {
  it('write nothing until they are confirmed', async () => {
    const home = await understanding(
      { product: 'Milk', quantity: 2, unit: 'l', place: 'cupboard', is_food: true, expires: { day: 10 } },
      { what: 'to_buy', product: 'milk', quantity: 1, unit: 'l' },
    );
    const before = home.all('change').length;
    const proposals = await home.interpret();
    expect(home.all('change')).toHaveLength(before);
    expect(home.all('product')).toEqual([]);
    expect(proposals[0]).toMatchObject({ kind: 'add', product_id: null, place_id: home.places.cupboard, quantity: 2000, expires_on: '2027-01-10' });

    expect((await home.confirm(proposals)).statusCode).toBe(200);
    // Named twice, created once.
    expect(home.all('product')).toMatchObject([{ name: 'Milk', unit: 'l', is_food: 1 }]);
    expect(home.all('stock_entry')).toMatchObject([{ quantity: 2000, expires_on: '2027-01-10' }]);
    expect(home.all('shopping_entry')).toMatchObject([{ quantity: 1000 }]);
    expect(home.all('change').at(-1)).toMatchObject({ source: 'assistant' });
  });

  it('asks which item when the name is only similar', async () => {
    const home = await understanding({ product: 'Milc', quantity: 1, place: 'Kitchen' });
    await home.milk(home.places.kitchen);
    const [proposal] = await home.interpret();
    expect(proposal).toMatchObject({ product_id: null, product_choices: [home.id('product', 'Milk')] });
    const data = await home.snapshot();
    expect(missing(proposal!, data)).toMatch(/Choose the item/);
    expect(missing({ ...proposal!, is_new: true }, data)).toBeNull();
  });

  it('asks which place when several fit, and says when none does', async () => {
    const home = await understanding(
      { product: 'Salt', place: 'cupboard' },
      { product: 'Salt', place: 'cupboard', place_inside: 'cabin' },
      { product: 'Salt', place: 'attic' },
    );
    await home.run({ type: 'place.create', kind: 'furniture', name: 'Cupboard', parent_id: home.places.cabin });
    const [either, inCabin, unknown] = await home.interpret();
    expect(either).toMatchObject({ place_id: null, place_choices: expect.arrayContaining([home.places.cupboard]) });
    expect(either!.place_choices).toHaveLength(2);
    expect(inCabin!.place_id).not.toBeNull();
    expect(inCabin!.place_id).not.toBe(home.places.cupboard);
    expect(unknown).toMatchObject({ place_id: null, note: 'There is no place called attic.' });
  });

  it('uses, finishes and moves the stock that expires first', async () => {
    const home = await understanding(
      { what: 'used', product: 'milk', quantity: 500, unit: 'ml' },
      { what: 'used_up', product: 'milk' },
      { what: 'moved', product: 'milk', from_place: 'cabin', place: 'cupboard' },
    );
    await home.milk(home.places.cabin, '2027-03-01');
    await home.milk(home.places.kitchen, '2027-01-05');
    const [use, finish, move] = await home.interpret();
    const [cabin, kitchen] = home.all('stock_entry');
    expect(use).toMatchObject({ kind: 'use', entry_id: kitchen.id, quantity: 500 });
    expect(finish).toMatchObject({ kind: 'use', entry_id: kitchen.id, quantity: 2000 });
    expect(move).toMatchObject({ kind: 'move', entry_id: cabin.id, place_id: home.places.cupboard });
    expect((await home.confirm([use!, move!])).statusCode).toBe(200);
    expect(home.all('stock_entry')).toMatchObject([{ place_id: home.places.cupboard }, { quantity: 1500 }]);
  });

  it('sets what was counted, whatever else the note says', async () => {
    const home = await understanding(
      { what: 'left', product: 'milk', quantity: 500, unit: 'ml' },
      { what: 'used', product: 'milk', quantity: 1 },
    );
    await home.milk(home.places.kitchen);
    const proposals = await home.interpret();
    expect(proposals[0]).toMatchObject({ kind: 'set', entry_id: home.all('stock_entry')[0].id, quantity: 500 });
    const saved = await home.confirm(proposals);
    expect(saved.statusCode).toBe(200);
    expect(home.all('stock_entry')).toMatchObject([{ quantity: 500 }]);
    await home.undo(saved.json().changes.at(-1).id);
    expect(home.all('stock_entry')).toMatchObject([{ quantity: 1000 }]);
  });

  it('adds what was counted where there was none, and wants a number', async () => {
    const home = await understanding(
      { what: 'left', product: 'milk', quantity: 3, from_place: 'cabin' },
      { what: 'left', product: 'Salt', quantity: 2, from_place: 'Kitchen' },
      { what: 'left', product: 'milk' },
    );
    await home.milk(home.places.kitchen);
    const [milk, salt, unsaid] = await home.interpret();
    expect(milk).toMatchObject({ kind: 'add', place_id: home.places.cabin, quantity: 3000, entry_id: null });
    expect(salt).toMatchObject({ kind: 'add', product_id: null, place_id: home.places.kitchen, quantity: 2000 });
    expect(missing(unsaid!, await home.snapshot())).toBe('Write a quantity');
  });

  it('deletes only the item named exactly, and can undo it', async () => {
    const home = await understanding(
      { what: 'delete', product: 'milk' },
      { what: 'delete', product: 'Milc' },
      { what: 'delete', product: 'Piano' },
    );
    await home.milk(home.places.kitchen);
    const [exact, similar, unknown] = await home.interpret();
    expect(exact).toMatchObject({ kind: 'delete', product_id: home.id('product', 'Milk') });
    expect(similar).toMatchObject({ product_id: null, product_choices: [exact!.product_id] });
    expect(missing(similar!, await home.snapshot())).toBe('Choose the item');
    expect(unknown).toMatchObject({ product_id: null, note: 'There is no item called Piano.' });
    const saved = await home.confirm([exact!]);
    expect(saved.statusCode).toBe(200);
    expect(home.all('product')).toEqual([]);
    await home.undo(saved.json().changes[0].id);
    expect(home.all('product')).toHaveLength(1);
    expect(home.all('stock_entry')).toMatchObject([{ quantity: 2000 }]);
  });

  it('removes only the stock of the place named when there is more elsewhere', async () => {
    const home = await understanding({ what: 'delete', product: 'milk', from_place: 'cabin' });
    await home.milk(home.places.cabin);
    expect((await home.interpret())[0]).toMatchObject({ kind: 'delete' });
    await home.milk(home.places.kitchen);
    const proposals = await home.interpret();
    expect(proposals[0]).toMatchObject({ kind: 'use', quantity: 2000, note: expect.stringContaining('also kept elsewhere') });
    expect((await home.confirm(proposals)).statusCode).toBe(200);
    expect(home.all('product')).toHaveLength(1);
    expect(home.all('stock_entry')).toMatchObject([{ place_id: home.places.kitchen }]);
  });

  it('never reads taking something off the list as deleting it', async () => {
    const home = await understanding({ what: 'off_list', product: 'milk' });
    await home.milk(home.places.kitchen);
    expect(await home.interpret()).toEqual([]);
  });

  it('ticks off what was bought when it is on the shopping list', async () => {
    const home = await understanding({ what: 'bought', product: 'milk', quantity: 3 });
    await home.milk(home.places.kitchen);
    await home.run({ type: 'shopping.add', product_id: home.id('product', 'Milk'), quantity: 1000 });
    expect((await home.confirm(await home.interpret())).statusCode).toBe(200);
    expect(home.all('shopping_entry')[0].ticked_at).not.toBeNull();
    expect(home.all('stock_entry')).toMatchObject([{ quantity: 5000 }]);
  });

  it('cannot run actions that are not its own', async () => {
    const home = await understanding();
    const response = await home.app.inject({
      method: 'POST', url: '/api/actions', headers: home.headers,
      payload: { source: 'assistant', actions: [{ type: 'place.delete', id: home.places.cabin }] },
    });
    expect(response.statusCode).toBe(400);
    expect(home.id('place', 'Cabin')).toBe(home.places.cabin);
  });
});

describe('without a model', () => {
  it('only the assistant stops', async () => {
    const home = await inventory();
    const { kitchen } = await home.house();
    for (const [path, payload] of [['wake', {}], ['interpret', { text: 'x' }], ['tags', { name: 'x' }]] as const) {
      const response = await home.app.inject({ method: 'POST', url: `/api/assistant/${path}`, headers: home.headers, payload });
      expect(response.statusCode).toBe(503);
    }
    const status = await home.app.inject({ url: '/api/assistant/models', headers: home.headers });
    expect(status.json()).toEqual({ ready: false, model: 'qwen3:8b', models: [] });
    await home.run({ type: 'product.create', name: 'Milk' }, { type: 'stock.add', product_id: '$0', place_id: kitchen, quantity: 1000 });
  });
});

describe('the chosen model', () => {
  it('must be installed, and can be undone', async () => {
    const home = await inventory({ model: fakeModel(() => ({})) });
    const choose = (value: string) => home.send({ type: 'setting.update', key: 'model', value });
    const chosen = async () => (await home.app.inject({ url: '/api/assistant/models', headers: home.headers })).json().model;
    expect((await choose('gpt-cloud')).statusCode).toBe(400);
    const response = await choose('qwen3:4b');
    expect(await chosen()).toBe('qwen3:4b');
    await home.undo(response.json().changes[0].id);
    expect(await chosen()).toBe('qwen3:8b');
  });

  const replying = (body: unknown) => createModel('http://model', (async () => Response.json(body)) as typeof fetch);

  it('is never one that runs online', async () => {
    const models = [{ name: 'qwen3:4b' }, { name: 'big:cloud' }, { name: 'big:120b-cloud' }, { name: 'other', remote_host: 'https://ollama.com' }];
    expect(await replying({ models }).installed()).toEqual(['qwen3:4b']);
  });

  it('has its answers checked', async () => {
    const question = { model: 'm', instructions: '', text: '', answer: z.object({ tags: z.array(z.string()) }) };
    for (const content of ['not json', '{"tags":"x"}', '{}']) {
      await expect(replying({ message: { content } }).ask(question)).rejects.toMatchObject({ code: 'invalid_input' });
    }
    await expect(replying({ error: 'x' }).ask(question)).rejects.toMatchObject({ code: 'assistant_unavailable' });
  });
});

it('suggests tags without repeats, spelled like the existing ones', async () => {
  const home = await inventory({ model: fakeModel(() => ({ tags: ['dairy', 'milk', ' DAIRY ', 'fresh'] })) });
  await home.run({ type: 'product.create', name: 'Cheese', tags: ['Dairy'] });
  const response = await home.app.inject({ method: 'POST', url: '/api/assistant/tags', headers: home.headers, payload: { name: 'Milk' } });
  expect(response.json()).toEqual({ tags: ['Dairy', 'fresh'] });
  expect(home.all('tag')).toHaveLength(1);
});

describe('spoken dates', () => {
  const said = (part: object, today = '2027-01-15') =>
    expiryDate(part, today);
  it.each([
    [{ day: 20 }, '2027-01-20'],
    [{ day: 15 }, '2027-01-15'],
    [{ day: 10 }, '2027-02-10'],
    [{ day: 31 }, '2027-01-31'],
    [{ day: 3, month: 1 }, '2028-01-03'],
    [{ month: 2 }, '2027-02-28'],
    [{ month: 2, year: 2028 }, '2028-02-29'],
    [{ day: 1, month: 3, year: 28 }, '2028-03-01'],
    [{ day: 1, month: 3, year: 2025 }, '2025-03-01'],
    [{ in_days: 3 }, '2027-01-18'],
    [{ in_days: 0 }, '2027-01-15'],
    [{ day: 30, month: 2 }, null],
    [{ day: 40 }, null],
    [{}, null],
  ])('%o', (part, date) => expect(said(part)).toBe(date));
  it('the 31st skips shorter months', () => expect(said({ day: 30 }, '2027-01-31')).toBe('2027-03-30'));
});

it('converts between units that measure the same thing', () => {
  expect(convert(500, 'ml', 'l')).toBe(0.5);
  expect(convert(1.5, 'kg', 'g')).toBe(1500);
  expect(convert(1, 'kg', 'l')).toBeNull();
});
