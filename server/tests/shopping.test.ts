import { describe, expect, it } from 'vitest';
import { inventory } from './inventory.ts';

async function empty() {
  const context = await inventory();
  const places = await context.house();
  await context.run(
    { type: 'product.create', name: 'Milk', unit: 'l', minimum: 2000 },
    { type: 'stock.add', product_id: '$0', place_id: places.kitchen, quantity: 500 },
  );
  const product = context.id('product', 'Milk');
  const stock = () => context.all('stock_entry').reduce((sum, e) => sum + e.quantity, 0);
  const open = () => context.all('shopping_entry').filter((e) => !e.ticked_at);
  const tick = (quantity: number) =>
    context.run({ type: 'shopping.tick', id: open()[0].id, quantity, place_id: places.kitchen });
  return { ...context, ...places, product, stock, open, tick };
}

describe('shopping', () => {
  it('adds the bought amount to the stock, and undo takes it back', async () => {
    const { tick, undo, stock, open, snapshot } = await empty();
    expect(open()).toMatchObject([{ quantity: 1500, origin: 'automatic' }]);
    const [ticked] = await tick(2000);
    expect(stock()).toBe(2500);
    expect(open()).toEqual([]);
    expect((await snapshot()).shopping[0].ticked_at).toBeTruthy();
    expect((await undo(ticked!)).statusCode).toBe(200);
    expect(stock()).toBe(500);
    expect(open()).toMatchObject([{ quantity: 1500 }]);
  });

  it('keeps what is still missing on the list after buying less', async () => {
    const { tick, undo, stock, open } = await empty();
    const [ticked] = await tick(1000);
    expect(open()).toMatchObject([{ quantity: 500, origin: 'automatic' }]);
    expect((await undo(ticked!)).statusCode).toBe(200);
    expect(stock()).toBe(500);
    expect(open()).toMatchObject([{ quantity: 1500 }]);
  });

  it('lists anything by hand, once', async () => {
    const { run, all } = await empty();
    await run({ type: 'product.create', name: 'Bread' }, { type: 'shopping.add', product_id: '$0', quantity: 1000 });
    const bread = all('product').find((p) => p.name === 'Bread').id;
    await run({ type: 'shopping.add', product_id: bread, quantity: 3000 });
    expect(all('shopping_entry').filter((e) => e.product_id === bread)).toMatchObject([
      { quantity: 3000, origin: 'manual' },
    ]);
  });

  it('removes a listed product without it coming straight back', async () => {
    const { run, undo, open } = await empty();
    const [removed] = await run({ type: 'shopping.remove', id: open()[0].id });
    expect(open()).toEqual([]);
    await undo(removed!);
    expect(open()).toHaveLength(1);
  });

  it('deletes a listed product completely, and undo restores it', async () => {
    const { run, undo, product, open } = await empty();
    const [deleted] = await run({ type: 'product.delete', id: product });
    expect(open()).toEqual([]);
    expect((await undo(deleted!)).statusCode).toBe(200);
    expect(open()).toHaveLength(1);
  });

  it('undoes a new product that went straight onto the list', async () => {
    const { run, undo, all, kitchen } = await empty();
    const changes = await run(
      { type: 'product.create', name: 'Flour', minimum: 3000 },
      { type: 'stock.add', product_id: '$0', place_id: kitchen, quantity: 1000 },
    );
    for (const change of changes.reverse()) expect((await undo(change)).statusCode).toBe(200);
    expect(all('product').map((p) => p.name)).toEqual(['Milk']);
    expect(all('shopping_entry')).toHaveLength(1);
  });
});

describe('live updates', () => {
  async function connect() {
    const context = await empty();
    const address = await context.app.listen({ host: '127.0.0.1', port: 0 });
    const response = await fetch(`${address}/api/events`, {
      headers: { ...context.headers, origin: 'http://localhost:5173' },
    });
    const reader = response.body!.getReader();
    /** The next revision sent, or null when the server closes the stream. */
    async function next(): Promise<number | null> {
      const { value, done } = await reader.read();
      if (done) return null;
      const match = /"revision":(\d+)/.exec(new TextDecoder().decode(value));
      return match ? Number(match[1]) : next();
    }
    return { ...context, response, next };
  }

  it('says where things stand, then announces every change and undo', async () => {
    const { app, response, next, run, undo, product, kitchen, snapshot } = await connect();
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    const start = (await next())!;
    expect(start).toBe((await snapshot()).revision);
    const [added] = await run({ type: 'stock.add', product_id: product, place_id: kitchen, quantity: 500 });
    expect(await next()).toBe(added);
    await undo(added!);
    expect(await next()).toBeGreaterThan(added!);
    await app.close();
  });

  it('closes the stream of a removed person', async () => {
    const { app, db, next, run } = await connect();
    await next();
    db.prepare("INSERT INTO person (email) VALUES ('second@gmail.com')").run();
    const { id } = db.prepare("SELECT id FROM person WHERE email = 'owner@gmail.com'").get() as { id: number };
    await run({ type: 'person.remove', id });
    expect(await next()).toBeNull();
    await app.close();
  });
});
