import { describe, expect, it } from 'vitest';
import type { Person } from '../../shared/actions.ts';
import { importPlan } from '../src/import-plan.ts';
import { inventory } from './inventory.ts';
import { samplePlan } from './sample-plan.ts';

async function house() {
  const context = await inventory();
  const person = context.all('person')[0] as Person;
  const load = (plan: unknown = samplePlan()) => importPlan(context.db, plan, person);
  const place = (name: string) => context.all('place').find((p) => p.name === name);
  return { ...context, load, place };
}

describe('importing a floor plan', () => {
  it('draws the level and its places', async () => {
    const { load, snapshot } = await house();
    load();
    const { places } = await snapshot();
    const named = (name: string) => places.find((p: { name: string }) => p.name === name);
    expect(named('Floor 1').plan.size).toEqual([1000, 800]);
    expect(named('Fridge')).toMatchObject({ parent_id: named('Kitchen').id, plan: null });
    expect(named('Fridge').shape[0]).toEqual([510, 20]);
    expect(named('Drawer 1').shape).toBeNull();
  });

  it('refuses invalid plans and saves nothing', async () => {
    const { load, all } = await house();
    const broken: ((plan: ReturnType<typeof samplePlan>) => void)[] = [
      (p) => (p.places[0].shape = [[0, 0], [10, 10]]), // not an area
      (p) => (p.places[0].shape = [[0, 0], [10, 10], [20, 20]]), // flat
      (p) => (p.places[0].shape[1] = [1001, 0]), // outside
      (p) => (p.places[0].shape[0] = ['0', 0]),
      (p) => (p.places[1].name = 'kitchen'), // twice
      (p) => (p.places[0].kind = 'level'),
      (p) => (p.size = [0, 800]),
    ];
    for (const breakIt of broken) {
      const plan = samplePlan();
      breakIt(plan);
      expect(() => load(plan)).toThrow();
    }
    expect(all('place')).toEqual([]);
  });

  it('keeps the places made by hand, and their contents', async () => {
    const { house: build, run, load, all, place } = await house();
    const { kitchen, cupboard } = await build();
    await run(
      { type: 'product.create', name: 'Stapler' },
      { type: 'stock.add', product_id: '$0', place_id: cupboard, quantity: 1000 },
      { type: 'place.create', kind: 'furniture', name: 'Shelf', parent_id: kitchen },
    );
    load();
    expect(place('Kitchen').id).toBe(kitchen);
    expect(place('Cupboard')).toMatchObject({ id: cupboard });
    expect(place('Cupboard').shape).toBeTruthy();
    expect(place('Shelf').shape).toBeNull();
    expect(all('stock_entry')[0].place_id).toBe(cupboard);
  });

  it('can be repeated with a corrected file', async () => {
    const { load, all, place } = await house();
    load();
    const before = all('place').map((p) => p.id);
    expect(load()).toBeNull();
    const plan = samplePlan();
    plan.places[0].places.pop(); // the fridge is no longer drawn
    plan.places[1].shape[0] = [650, 0];
    load({ ...plan, order: 2 });
    expect(place('Floor 1').sort_order).toBe(2);
    expect(all('place').map((p) => p.id)).toEqual(before);
    expect(place('Fridge').shape).toBeNull();
    expect(JSON.parse(place('Bathroom').shape)[0]).toEqual([650, 0]);
  });

  it('is one change in the history, which can be undone', async () => {
    const { load, app, headers, undo, all } = await house();
    const change = load()!;
    const { changes } = (await app.inject({ url: '/api/changes', headers })).json();
    expect(changes[0]).toMatchObject({ id: change.id, action: 'plan.import', person_name: 'owner@gmail.com' });
    expect((await undo(change.id)).statusCode).toBe(200);
    expect(all('place')).toEqual([]);
  });

  it('forgets a shape when the place moves to another floor', async () => {
    const { load, run, undo, place } = await house();
    load();
    await run({ type: 'place.create', kind: 'level', name: 'Floor 2' });
    await run({ type: 'place.update', id: place('Cupboard').id, parent_id: place('Living room').id });
    expect(place('Cupboard').shape).toBeTruthy();
    const [moved] = await run({ type: 'place.update', id: place('Kitchen').id, parent_id: place('Floor 2').id });
    expect(place('Kitchen').shape).toBeNull();
    expect(place('Fridge').shape).toBeNull();
    await undo(moved!);
    expect(place('Kitchen').shape).toBeTruthy();
    expect(place('Fridge').shape).toBeTruthy();
  });
});
