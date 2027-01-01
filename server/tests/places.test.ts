import { describe, expect, it } from 'vitest';
import { inventory } from './inventory.ts';

describe('places', () => {
  it('keeps levels at the top and everything else inside something', async () => {
    const { send, house } = await inventory();
    const { floor } = await house();
    expect((await send({ type: 'place.create', kind: 'room', name: 'Loose' })).statusCode).toBe(400);
    expect((await send({ type: 'place.create', kind: 'level', name: 'Nested', parent_id: floor })).statusCode).toBe(400);
  });

  it('refuses the same name twice in one place, ignoring case and diacritics', async () => {
    const { send, house } = await inventory();
    const { floor, cabin } = await house();
    const again = await send({ type: 'place.create', kind: 'room', name: ' kïtchen ', parent_id: floor });
    expect(again.json().error.code).toBe('name_taken');
    expect((await send({ type: 'place.create', kind: 'room', name: 'Kitchen', parent_id: cabin })).statusCode).toBe(200);
  });

  it('never moves a place inside itself', async () => {
    const { send, house } = await inventory();
    const { kitchen, cupboard } = await house();
    for (const parent_id of [kitchen, cupboard]) {
      expect((await send({ type: 'place.update', id: kitchen, parent_id })).statusCode).toBe(400);
    }
  });

  it('moves a place together with its contents', async () => {
    const { run, house, all } = await inventory();
    const { cupboard, cabin } = await house();
    await run({ type: 'product.create', name: 'Stapler' }, { type: 'stock.add', product_id: '$0', place_id: cupboard, quantity: 1000 });
    await run({ type: 'place.update', id: cupboard, parent_id: cabin });
    expect(all('place').find((p) => p.id === cupboard).parent_id).toBe(cabin);
    expect(all('stock_entry')[0].place_id).toBe(cupboard);
  });

  it('deletes only empty places, and brings them back with undo', async () => {
    const { run, send, undo, house, all } = await inventory();
    const { kitchen, cupboard } = await house();
    expect((await send({ type: 'place.delete', id: kitchen })).json().error.code).toBe('place_not_empty');

    await run({ type: 'product.create', name: 'Stapler' }, { type: 'stock.add', product_id: '$0', place_id: cupboard, quantity: 1000 });
    expect((await send({ type: 'place.delete', id: cupboard })).json().error.code).toBe('place_not_empty');

    await run({ type: 'stock.remove', entry_id: all('stock_entry')[0].id });
    const [deleted] = await run({ type: 'place.delete', id: cupboard });
    expect(all('product')[0].last_place_id).toBeNull();
    expect((await undo(deleted!)).statusCode).toBe(200);
    expect(all('place').some((p) => p.id === cupboard)).toBe(true);
    expect(all('product')[0].last_place_id).toBe(cupboard);
  });
});
