import { describe, expect, it } from 'vitest';
import { inventory } from './inventory.ts';

async function milk() {
  const context = await inventory();
  const places = await context.house();
  await context.run(
    { type: 'product.create', name: 'Milk', unit: 'l', is_food: true, tags: ['Dairy'] },
    { type: 'stock.add', product_id: '$0', place_id: places.kitchen, quantity: 2000, expires_on: '2027-01-10' },
  );
  const product = context.id('product', 'Milk');
  const add = (place: number, quantity: number, expires_on: string | null = '2027-01-10') =>
    context.run({ type: 'stock.add', product_id: product, place_id: place, quantity, expires_on });
  const entries = () => context.all('stock_entry').map((e) => [e.place_id, e.quantity, e.expires_on]);
  const first = context.all('stock_entry')[0].id as number;
  return { ...context, ...places, product, add, entries, first };
}

describe('stock', () => {
  it('merges the same place and date, and keeps other dates apart', async () => {
    const { add, entries, kitchen } = await milk();
    await add(kitchen, 500);
    await add(kitchen, 1000, '2027-02-01');
    await add(kitchen, 1000, null);
    expect(entries()).toEqual([
      [kitchen, 2500, '2027-01-10'],
      [kitchen, 1000, '2027-02-01'],
      [kitchen, 1000, null],
    ]);
  });

  it('never goes below zero, and removes an empty entry but not the product', async () => {
    const { run, entries, first, all } = await milk();
    await run({ type: 'stock.adjust', entry_id: first, difference: -5000 });
    expect(entries()).toEqual([]);
    expect(all('product')).toHaveLength(1);
  });

  it('counts two changes made at once', async () => {
    const { run, entries, first, kitchen } = await milk();
    await Promise.all([1, 2].map(() => run({ type: 'stock.adjust', entry_id: first, difference: -500 })));
    expect(entries()).toEqual([[kitchen, 1000, '2027-01-10']]);
  });

  it('merges on move, and undo separates them again', async () => {
    const { run, undo, add, entries, first, kitchen, cabin } = await milk();
    await add(cabin, 1000);
    const [moved] = await run({ type: 'stock.move', entry_ids: [first], place_id: cabin });
    expect(entries()).toEqual([[cabin, 3000, '2027-01-10']]);
    expect((await undo(moved!)).statusCode).toBe(200);
    expect(entries()).toEqual([
      [kitchen, 2000, '2027-01-10'],
      [cabin, 1000, '2027-01-10'],
    ]);
  });

  it('lets an edit change quantity, date and place in one go', async () => {
    const { run, entries, first, cabin } = await milk();
    await run(
      { type: 'stock.adjust', entry_id: first, difference: 1000 },
      { type: 'stock.set_expiry', entry_id: first, expires_on: '2027-03-01' },
      { type: 'stock.move', entry_ids: ['$1'], place_id: cabin },
    );
    expect(entries()).toEqual([[cabin, 3000, '2027-03-01']]);
  });

  it('never applies an undo to a different item that came later', async () => {
    const { run, undo, all, first, kitchen } = await milk();
    const [used] = await run({ type: 'stock.adjust', entry_id: first, difference: -2000 });
    await run({ type: 'product.create', name: 'Stapler' }, { type: 'stock.add', product_id: '$0', place_id: kitchen, quantity: 1000 });
    expect(all('stock_entry')[0].id).toBeGreaterThan(first);
    await undo(used!);
    expect(all('stock_entry').map((e) => e.quantity).sort()).toEqual([1000, 2000]);
  });

  it('refuses the same name and asks about a similar one', async () => {
    const { send } = await inventory();
    await send({ type: 'product.create', name: 'Spaghetti' });
    const same = await send({ type: 'product.create', name: 'spaghetti', allow_similar: true });
    expect(same.json().error.code).toBe('name_taken');
    const close = await send({ type: 'product.create', name: 'Spagheti' });
    expect(close.json().error).toMatchObject({ code: 'similar_products', details: [{ name: 'Spaghetti' }] });
    expect((await send({ type: 'product.create', name: 'Spagheti', allow_similar: true })).statusCode).toBe(200);
  });

  it('keeps the unit while there is stock', async () => {
    const { send, product } = await milk();
    expect((await send({ type: 'product.update', id: product, unit: 'kg' })).statusCode).toBe(400);
  });

  it('deletes a product with its stock and tags, and undo restores all of it', async () => {
    const { run, undo, product, snapshot } = await milk();
    const before = await snapshot();
    const [deleted] = await run({ type: 'product.delete', id: product });
    expect(await snapshot()).toMatchObject({ products: [], stock: [], tags: [] });
    expect((await undo(deleted!)).statusCode).toBe(200);
    const after = await snapshot();
    expect({ ...after, revision: 0 }).toEqual({ ...before, revision: 0 });
  });

  it('undoes adding a new item completely, newest change first', async () => {
    const { run, undo, all, kitchen } = await milk();
    const changes = await run(
      { type: 'product.create', name: 'Yoghurt', tags: ['Dairy', 'Breakfast'] },
      { type: 'stock.add', product_id: '$0', place_id: kitchen, quantity: 1000 },
    );
    for (const change of changes.reverse()) expect((await undo(change)).statusCode).toBe(200);
    expect(all('product').map((p) => p.name)).toEqual(['Milk']);
    expect(all('tag').map((t) => t.name)).toEqual(['Dairy']);
  });

  it('keeps at least one person, and hides Google ids', async () => {
    const { send, run, all, snapshot } = await inventory();
    const owner = all('person')[0].id;
    expect((await send({ type: 'person.remove', id: owner })).json().error.code).toBe('last_person');
    await run({ type: 'person.add', email: ' Second@Gmail.com ' });
    expect(all('person')[1].email).toBe('second@gmail.com');
    expect((await send({ type: 'person.add', email: 'second@gmail.com' })).json().error.code).toBe('name_taken');
    expect(JSON.stringify(await snapshot())).not.toContain('google_sub');
  });
});
