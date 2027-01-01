import { describe, expect, it } from 'vitest';
import { decide } from '../src/rules/minimum.ts';
import { inventory } from './inventory.ts';

const L = 1000;

describe('minimum rule', () => {
  const at = (total: number, minimum: number | null = 2 * L) => ({ total, minimum });
  const automatic = { origin: 'automatic' as const, quantity: L };

  it('adds the missing amount when the total drops below the minimum', () => {
    expect(decide({ before: at(2 * L), after: at(L), open: null })).toEqual({ kind: 'add', quantity: L });
  });

  it('does not bring back an entry someone removed', () => {
    expect(decide({ before: at(L), after: at(0), open: null })).toBeNull();
  });

  it('follows the missing amount, but leaves manual entries alone', () => {
    expect(decide({ before: at(L), after: at(0), open: automatic })).toEqual({ kind: 'update', quantity: 2 * L });
    const manual = { origin: 'manual' as const, quantity: 5 * L };
    expect(decide({ before: at(L), after: at(0), open: manual })).toBeNull();
    expect(decide({ before: at(L), after: at(3 * L), open: manual })).toBeNull();
  });
});

async function milk() {
  const context = await inventory();
  const places = await context.house();
  await context.run(
    { type: 'product.create', name: 'Milk', unit: 'l', minimum: 2 * L },
    { type: 'stock.add', product_id: '$0', place_id: places.kitchen, quantity: 2 * L },
    { type: 'stock.add', product_id: '$0', place_id: places.cabin, quantity: L },
  );
  const product = context.id('product', 'Milk');
  const entry = (place: number) =>
    context.all('stock_entry').find((e) => e.place_id === place)!.id as number;
  const list = () =>
    context.all('shopping_entry').filter((e) => !e.ticked_at).map((e) => [e.quantity, e.origin]);
  const use = (place: number, amount: number) =>
    context.run({ type: 'stock.adjust', entry_id: entry(place), difference: -amount });
  return { ...context, ...places, product, entry, list, use };
}

describe('shopping list follows the minimum', () => {
  it('is empty while there is enough across all places', async () => {
    const { list, use, kitchen } = await milk();
    expect(list()).toEqual([]);
    await use(kitchen, L); // 2 l left in two places
    expect(list()).toEqual([]);
  });

  it('lists a product once, and removes it when restocked', async () => {
    const { run, list, use, kitchen, cabin, product } = await milk();
    await use(kitchen, 2 * L);
    expect(list()).toEqual([[L, 'automatic']]);
    await use(cabin, L);
    expect(list()).toEqual([[2 * L, 'automatic']]);
    await run({ type: 'stock.add', product_id: product, place_id: cabin, quantity: 2 * L });
    expect(list()).toEqual([]);
  });

  it('keeps an entry that a person edited', async () => {
    const { run, all, list, use, kitchen, product } = await milk();
    await use(kitchen, 2 * L);
    await run({ type: 'shopping.update', id: all('shopping_entry')[0].id, quantity: 6 * L });
    expect(list()).toEqual([[6 * L, 'manual']]);
    await run({ type: 'stock.add', product_id: product, place_id: kitchen, quantity: 5 * L });
    expect(list()).toEqual([[6 * L, 'manual']]);
  });

  it('reacts when the minimum itself changes', async () => {
    const { run, list, product } = await milk();
    await run({ type: 'product.update', id: product, minimum: 5 * L });
    expect(list()).toEqual([[2 * L, 'automatic']]);
    await run({ type: 'product.update', id: product, minimum: null });
    expect(list()).toEqual([]);
  });

  it('follows an undo, even after later changes', async () => {
    const { undo, list, use, kitchen, cabin } = await milk();
    const [first] = await use(kitchen, 2 * L);
    await use(cabin, L);
    expect((await undo(first!)).statusCode).toBe(200);
    expect(list()).toEqual([]); // 2 l again
  });
});
