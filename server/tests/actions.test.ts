import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineAction, runActions, type Registry } from '../src/actions/run.ts';
import { id, name, quantity } from '../../shared/actions.ts';
import { setup } from './helpers.ts';

// Small actions that exercise the path; the real ones come with their stories.
const registry: Registry = {
  'test.tag': defineAction({
    schema: z.strictObject({ name }),
    apply: ({ record }, input) => ({
      id: record.insert('tag', { name: input.name, name_key: input.name.toLowerCase() }),
      summary: `Added ${input.name}`,
    }),
  }),
  'test.rename': defineAction({
    schema: z.strictObject({ id, name }),
    apply: ({ record }, input) => {
      record.update('tag', input.id, { name: input.name, name_key: input.name.toLowerCase() });
      return { id: input.id, summary: `Renamed to ${input.name}` };
    },
  }),
  'test.stock': defineAction({
    schema: z.strictObject({ quantity }),
    apply: ({ record }, input) => {
      const place = record.insert('place', { kind: 'level', name: 'Floor', name_key: 'floor' });
      const product = record.insert('product', { name: 'Milk', name_key: 'milk' });
      return {
        id: record.insert('stock_entry', { product_id: product, place_id: place, quantity: input.quantity }),
        summary: 'Added milk',
      };
    },
  }),
  'test.adjust': defineAction({
    schema: z.strictObject({ id, difference: z.number().int() }),
    apply: ({ record }, input) => {
      const value = Number(record.get('stock_entry', input.id)!.quantity) + input.difference;
      if (value <= 0) record.delete('stock_entry', input.id);
      else record.update('stock_entry', input.id, { quantity: value });
      return { id: input.id, summary: 'Changed milk' };
    },
  }),
};

async function start() {
  const context = await setup({ registry: registry });
  const headers = context.authorised();
  const run = (...actions: object[]) =>
    context.app.inject({ method: 'POST', url: '/api/actions', headers, payload: { source: 'manual', actions } });
  const undo = (change: number) =>
    context.app.inject({ method: 'POST', url: `/api/changes/${change}/undo`, headers });
  const all = (table: string) => context.db.prepare(`SELECT * FROM ${table}`).all() as any[];
  return { ...context, run, undo, all };
}

const changeId = (response: { json(): any }) => response.json().changes[0].id as number;

describe('actions', () => {
  it('writes one history entry per action, with who and how', async () => {
    const { run, all } = await start();
    const response = await run({ type: 'test.tag', name: 'Dairy' }, { type: 'test.tag', name: 'Food' });
    expect(response.statusCode).toBe(200);
    const history = all('change').filter((c) => c.action === 'test.tag');
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ person_name: 'owner@gmail.com', source: 'manual' });
    expect(JSON.parse(history[0].rows)[0]).toMatchObject({ table: 'tag', before: null });
  });

  it('saves all actions of a request or none', async () => {
    const { run, all } = await start();
    const response = await run({ type: 'test.tag', name: 'Dairy' }, { type: 'test.tag', name: '' });
    expect(response.statusCode).toBe(400);
    expect(all('tag')).toHaveLength(0);
    expect(all('change')).toHaveLength(1); // only the owner being added
  });

  it('refuses unknown actions', async () => {
    const { run } = await start();
    expect((await run({ type: 'toString' })).statusCode).toBe(400);
  });

  it('records a change from Claude, which the app itself cannot claim', async () => {
    const { app, db, authorised, all } = await start();
    const actions = [{ type: 'test.tag', name: 'Dairy' }];
    const response = await app.inject({
      method: 'POST', url: '/api/actions', headers: authorised(), payload: { source: 'claude', actions },
    });
    expect(response.statusCode).toBe(400);
    expect(all('tag')).toHaveLength(0);

    runActions(db, registry, all('person')[0], { source: 'claude', actions });
    expect(all('change').at(-1)).toMatchObject({ action: 'test.tag', source: 'claude' });
  });

  it('lets a later action use what an earlier one created', async () => {
    const { run, all } = await start();
    await run({ type: 'test.tag', name: 'Dairy' }, { type: 'test.rename', id: '$0', name: 'Milk' });
    expect(all('tag')[0].name).toBe('Milk');
    expect((await run({ type: 'test.rename', id: '$3', name: 'x' })).statusCode).toBe(400);
  });

  it('undoes a change once, as a new change', async () => {
    const { run, undo, all } = await start();
    const added = changeId(await run({ type: 'test.tag', name: 'Dairy' }));
    expect((await undo(added)).statusCode).toBe(200);
    expect(all('tag')).toHaveLength(0);
    expect(all('change').at(-1)).toMatchObject({ action: 'undo', undoes_id: added });
    expect((await undo(added)).statusCode).toBe(409);
  });

  it('refuses to undo over a later change', async () => {
    const { run, undo, all } = await start();
    await run({ type: 'test.tag', name: 'Dairy' });
    const tag = all('tag')[0].id;
    const first = changeId(await run({ type: 'test.rename', id: tag, name: 'Milk' }));
    await run({ type: 'test.rename', id: tag, name: 'Cheese' });
    const refused = await undo(first);
    expect(refused.json().error.code).toBe('cannot_undo');
    expect(all('tag')[0].name).toBe('Cheese');
  });

  it('undoes a quantity by difference, keeping later changes', async () => {
    const { run, undo, all } = await start();
    await run({ type: 'test.stock', quantity: 2000 });
    const entry = all('stock_entry')[0].id;
    const used = changeId(await run({ type: 'test.adjust', id: entry, difference: -1000 }));
    await run({ type: 'test.adjust', id: entry, difference: 500 });
    await undo(used);
    expect(all('stock_entry')[0].quantity).toBe(2500);
  });

  it('brings back an entry that a later change emptied', async () => {
    const { run, undo, all } = await start();
    await run({ type: 'test.stock', quantity: 2000 });
    const entry = all('stock_entry')[0].id;
    const used = changeId(await run({ type: 'test.adjust', id: entry, difference: -1500 }));
    await run({ type: 'test.adjust', id: entry, difference: -500 });
    await undo(used);
    expect(all('stock_entry')[0].quantity).toBe(1500);
  });
});
