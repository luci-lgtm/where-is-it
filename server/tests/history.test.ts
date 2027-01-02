import { describe, expect, it } from 'vitest';
import { createSession } from '../src/auth/session.ts';
import { claude } from './claude.ts';
import { inventory } from './inventory.ts';

/** The owner sets up the house; a second person uses some milk. */
async function twoPeople() {
  const context = await inventory();
  const { app, db, clock, headers, run, id } = context;
  const places = await context.house();
  clock.now = new Date('2027-01-02T10:00:00Z');
  await run(
    { type: 'product.create', name: 'Milk', unit: 'l' },
    { type: 'stock.add', product_id: '$0', place_id: places.cupboard, quantity: 2000 },
  );
  await run({ type: 'product.create', name: 'Stapler' });

  await run({ type: 'person.add', email: 'second@gmail.com' });
  const second = (db.prepare("SELECT id FROM person WHERE email = 'second@gmail.com'").get() as { id: number }).id;
  const theirs = { authorization: `Bearer ${createSession(db, second, clock.now)}` };
  const entry = context.all('stock_entry')[0].id;
  await app.inject({
    method: 'POST',
    url: '/api/actions',
    headers: theirs,
    payload: { source: 'assistant', actions: [{ type: 'stock.adjust', entry_id: entry, difference: -1000 }] },
  });

  const history = async (query = '', as = headers) =>
    (await app.inject({ url: `/api/changes${query}`, headers: as })).json();
  return { ...context, ...places, second, theirs, history, milk: id('product', 'Milk') };
}

describe('history', () => {
  it('lists who, what and when, newest first', async () => {
    const { history, second } = await twoPeople();
    const { changes, more } = await history();
    expect(more).toBe(false);
    expect(changes[0]).toMatchObject({
      person_id: second,
      person_name: 'second@gmail.com',
      source: 'assistant',
      at: '2027-01-02T10:00:00.000Z',
      undone: false,
    });
    expect(changes[0].summary).toContain('Milk');
    expect(changes[0]).not.toHaveProperty('rows');
    const ids = changes.map((c: { id: number }) => c.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
  });

  it('filters by person, item and place, including the places inside', async () => {
    const { history, second, milk, kitchen, cabin, run, all } = await twoPeople();
    const actions = async (query: string) => (await history(query)).changes.map((c: { action: string }) => c.action);
    expect(await actions(`?person=${second}`)).toEqual(['stock.adjust']);
    expect(await actions(`?product=${milk}`)).toEqual(['stock.adjust', 'stock.add', 'product.create']);
    expect(await actions(`?product=${milk}&person=${second}`)).toEqual(['stock.adjust']);
    // The milk is in the cupboard, which is in the kitchen.
    expect(await actions(`?place=${kitchen}&product=${milk}`)).toEqual(['stock.adjust', 'stock.add']);
    // A move belongs to both ends.
    await run({ type: 'stock.move', entry_ids: [all('stock_entry')[0].id], place_id: cabin });
    expect((await actions(`?place=${kitchen}&product=${milk}`))[0]).toBe('stock.move');
    expect(await actions(`?place=${cabin}`)).toEqual(['stock.move', 'place.create']);
  });

  it('comes in pages', async () => {
    const { history } = await twoPeople();
    const all = (await history()).changes;
    const first = await history('?limit=3');
    expect(first.more).toBe(true);
    const next = await history(`?limit=100&before=${first.changes[2].id}`);
    expect([...first.changes, ...next.changes]).toEqual(all);
    expect(next.more).toBe(false);
  });

  it('keeps the name of someone who was removed', async () => {
    const { history, second, run } = await twoPeople();
    await run({ type: 'person.remove', id: second });
    const { changes, people } = await history();
    expect(changes.some((c: { person_name: string }) => c.person_name === 'second@gmail.com')).toBe(true);
    expect(people).toContainEqual({ id: second, name: 'second@gmail.com' });
  });

  it('marks what was undone', async () => {
    const { history, undo } = await twoPeople();
    const [latest] = (await history()).changes;
    await undo(latest.id);
    const { changes } = await history();
    expect(changes[0]).toMatchObject({ action: 'undo', undoes_id: latest.id });
    expect(changes[1]).toMatchObject({ id: latest.id, undone: true });
  });

  it('never lets an undo leave the access list empty', async () => {
    const { app, history, theirs, run, all, db } = await twoPeople();
    const added = (await history()).changes.find((c: { action: string }) => c.action === 'person.add');
    const owner = all('person')[0].id;
    await run({ type: 'person.remove', id: owner });
    const response = await app.inject({ method: 'POST', url: `/api/changes/${added.id}/undo`, headers: theirs });
    expect(response.json().error.code).toBe('cannot_undo');
    expect(db.prepare('SELECT count(*) AS n FROM person').get()).toEqual({ n: 1 });
  });

  it('shows what came from Claude, which can be undone like the rest', async () => {
    const home = await claude();
    const places = await home.house();
    await home.run(
      { type: 'product.create', name: 'Milk', unit: 'l' },
      { type: 'stock.add', product_id: '$0', place_id: places.cupboard, quantity: 2000 },
    );
    const { access_token } = await home.connect();
    const entry = home.all('stock_entry')[0].id;
    home.clock.now = new Date('2027-01-01T10:30:00Z');
    async function use() {
      const changes = [{ type: 'use_stock', entry_id: entry, quantity: 1, unit: 'l' }];
      const { prepared_id } = (await home.tool(access_token, 'prepare_changes', { changes })).data;
      return (await home.tool(access_token, 'save_changes', { prepared_id })).data.history_ids[0] as number;
    }
    const latest = async () => (await home.app.inject({ url: '/api/changes', headers: home.headers })).json().changes[0];

    const first = await use();
    expect(await latest()).toMatchObject({
      id: first, source: 'claude', person_id: 1, person_name: 'owner@gmail.com', at: '2027-01-01T10:30:00.000Z',
      summary: 'Milk: 2 l → 1 l in Cupboard', undone: false,
    });
    expect((await home.undo(first)).statusCode).toBe(200);
    expect(await latest()).toMatchObject({ action: 'undo', source: 'manual', undoes_id: first });
    expect(home.all('stock_entry')[0].quantity).toBe(2000);
    expect((await home.undo(first)).json().error.code).toBe('cannot_undo');

    // Later changes by others are kept, as with any other undo.
    const second = await use();
    await home.run({ type: 'stock.adjust', entry_id: entry, difference: 3000 });
    await home.undo(second);
    expect(home.all('stock_entry')[0].quantity).toBe(5000);
  });

  it('needs a signed-in person', async () => {
    const { app } = await inventory();
    expect((await app.inject({ url: '/api/changes' })).statusCode).toBe(401);
  });
});
