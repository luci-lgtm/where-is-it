import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Person } from '../../shared/actions.ts';
import { chooseSide, comparePlans } from '../../shared/compare-plans.ts';
import { checkFloors, floorPlan } from '../../shared/floor-plan.ts';
import { run as command, updateMap } from '../src/import-plan.ts';
import { writePlans } from '../src/plan-files.ts';
import { readApp } from '../src/read-app.ts';
import { inventory } from './inventory.ts';
import { samplePlan } from './sample-plan.ts';

async function house() {
  const context = await inventory();
  const person = context.all('person')[0] as Person;
  const load = (plan: unknown = samplePlan()) => updateMap(context.db, [floorPlan.parse(plan)], person).change;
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

/** The invented floor with every field the editor adds. */
function editedPlan() {
  const plan = samplePlan() as ReturnType<typeof samplePlan> & { synced?: any[] };
  const [kitchen] = plan.places;
  const [cupboard] = kitchen.places;
  kitchen.id = 12;
  cupboard.id = 31;
  cupboard.type = 'cabinet';
  cupboard.places[0].id = 32;
  plan.synced = [
    { id: 31, parent_id: 12, name: 'Cupboard', shape: cupboard.shape },
    { id: 32, parent_id: 31, name: 'Drawer 1' },
  ];
  return plan;
}

describe('the floor plan file', () => {
  it('accepts the fields the editor adds, and files without them', () => {
    expect(floorPlan.parse(samplePlan()).synced).toBeUndefined();
    const plan = editedPlan();
    expect(floorPlan.parse(plan)).toMatchObject(plan);
  });

  it('refuses unknown fields and types, and an id used twice', () => {
    const broken: ((plan: any) => void)[] = [
      (p) => (p.places[0].colour = 'red'),
      (p) => (p.synced[0].kind = 'furniture'),
      (p) => (p.places[0].places[0].type = 'sofa'),
      (p) => (p.places[0].type = 'cabinet'), // not furniture
      (p) => (p.places[0].id = 0),
      (p) => (p.places[1].id = 31), // twice
      (p) => p.synced.push(p.synced[0]),
    ];
    for (const breakIt of broken) {
      const plan = editedPlan();
      breakIt(plan);
      expect(floorPlan.safeParse(plan).success).toBe(false);
    }
  });

  it('reports every problem with its floor and place', () => {
    const plan = editedPlan();
    plan.places[0].places[0].shape = [[0, 0], [10, 10], [20, 20]];
    plan.places[1].id = 31;
    const other = { ...editedPlan(), name: 'Floor 2', synced: [] };
    other.places[0].places[1].colour = 'red';
    expect(checkFloors([plan, other]).problems).toEqual([
      { floor: 'Floor 1', place: 'Kitchen › Cupboard', reason: 'has no area' },
      { floor: 'Floor 1', place: 'Bathroom', reason: 'has the same id as Kitchen › Cupboard' },
      { floor: 'Floor 2', place: 'Kitchen › Fridge', reason: expect.stringContaining('colour') },
    ]);
  });

  it('refuses an id or a floor name used on both floors', () => {
    const second = { ...editedPlan(), name: 'Floor 2' };
    expect(checkFloors([editedPlan(), second]).problems).toContainEqual({
      floor: 'Floor 2',
      place: 'Kitchen',
      reason: 'has the same id as Floor 1 › Kitchen',
    });
    expect(checkFloors([samplePlan(), samplePlan()]).problems).toEqual([
      { floor: 'Floor 1', place: '', reason: 'is the name of both floors' },
    ]);
    expect(checkFloors([samplePlan(), { ...samplePlan(), name: 'Floor 2' }]).problems).toEqual([]);
  });
});

const folders: string[] = [];
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true })));

/** Two invented floors on disk, and the command run on them. */
async function files() {
  const context = await house();
  const folder = mkdtempSync(join(tmpdir(), 'plans-'));
  folders.push(folder);
  const path = (i: number) => join(folder, `floor-${i}.json`);
  const read = (i: number) => JSON.parse(readFileSync(path(i), 'utf8'));
  const edit = (i: number, change: (plan: any) => void) => {
    const plan = read(i);
    change(plan);
    writeFileSync(path(i), JSON.stringify(plan));
  };
  writeFileSync(path(0), JSON.stringify(samplePlan()));
  writeFileSync(path(1), JSON.stringify({ ...samplePlan(), name: 'Floor 2' }));

  const map = (args: string[] = [], save?: typeof writePlans) =>
    command(args, { db: context.db, folder, ownerEmail: 'owner@gmail.com', save });
  const codeOf = (output: string) => /map apply ([0-9a-f]{8})$/.exec(output)![1]!;
  const update = () => map(['apply', codeOf(map().output)]);
  const imports = () => context.all('change').filter((c) => c.action === 'plan.import');
  const named = (name: string) => context.all('place').filter((p) => p.name === name);
  return { ...context, folder, path, read, edit, map, codeOf, update, imports, named };
}

describe('updating the map', () => {
  it('previews without writing anything', async () => {
    const { map, path, all } = await files();
    const before = readFileSync(path(0), 'utf8');
    const { code, output } = map();
    expect(code).toBe(0);
    expect(output).toMatch(/^Add\n  Floor 1 \(level\)\n  Floor 1 › Kitchen \(room\)/);
    expect(output).toMatch(/\n\nTo apply exactly this: docker compose run --rm map apply [0-9a-f]{8}$/);
    expect(all('place')).toEqual([]);
    expect(readFileSync(path(0), 'utf8')).toBe(before);
  });

  it('applies both floors as one change, and records them in the files', async () => {
    const { map, update, read, imports, all } = await files();
    expect(update()).toEqual({ code: 0, output: 'Updated the house map' });
    expect(all('place')).toHaveLength(14);
    expect(imports()).toHaveLength(1);
    for (const i of [0, 1]) {
      const [kitchen] = read(i).places;
      expect(kitchen.places[0].places[0].id).toBeGreaterThan(0);
      expect(read(i).synced).toHaveLength(6);
    }
    expect(map()).toEqual({ code: 0, output: 'Nothing to change' });
  });

  it('refuses an old or a wrong code', async () => {
    const { map, codeOf, edit, run, all, named, update } = await files();
    const refused = { code: 1, output: expect.stringContaining('Preview it again') };
    expect(map(['apply', '00000000'])).toEqual(refused);
    const code = codeOf(map().output);
    edit(0, (plan) => (plan.places[1].name = 'Washroom'));
    expect(map(['apply', code])).toEqual(refused);
    expect(all('place')).toEqual([]);

    update();
    edit(0, (plan) => (plan.places[1].name = 'Bath'));
    const second = codeOf(map().output);
    await run({ type: 'place.update', id: named('Fridge')[0].id, name: 'Freezer' });
    expect(map(['apply', second])).toEqual(refused);
    expect(named('Washroom')).toHaveLength(1);
  });

  it('is not disturbed by stock changing after the preview', async () => {
    const { map, codeOf, edit, run, named, update, all } = await files();
    update();
    edit(0, (plan) => (plan.places[0].places[0].name = 'Larder'));
    const code = codeOf(map().output);
    await run(
      { type: 'product.create', name: 'Stapler' },
      { type: 'stock.add', product_id: '$0', place_id: named('Drawer 1')[0].id, quantity: 1000 },
    );
    const stock = all('stock_entry');
    expect(map(['apply', code]).code).toBe(0);
    expect(all('stock_entry')).toEqual(stock);
  });

  it('keeps items where they are through renaming, redrawing and removal, and undo', async () => {
    const { map, edit, run, undo, named, update, all, imports, read } = await files();
    update();
    const drawer = named('Drawer 1')[0].id;
    const fridge = named('Fridge')[0].id;
    await run(
      { type: 'product.create', name: 'Stapler' },
      { type: 'stock.add', product_id: '$0', place_id: drawer, quantity: 1000 },
      { type: 'stock.add', product_id: '$0', place_id: fridge, quantity: 2000 },
    );
    const stock = all('stock_entry');
    const places = all('place');
    edit(0, (plan) => {
      const [kitchen] = plan.places;
      kitchen.places[0].name = 'Larder';
      kitchen.places[0].shape = [[20, 100], [240, 100], [240, 160], [20, 160]];
      kitchen.places.pop();
    });
    expect(map().output).toContain('Take off the map (stays in the app)\n  Floor 1 › Kitchen › Fridge, 1 item\n');
    expect(update().code).toBe(0);
    expect(named('Larder')[0].id).toBe(places.find((p) => p.name === 'Cupboard')!.id);
    expect(named('Fridge')[0]).toMatchObject({ id: fridge, shape: null });
    expect(all('place')).toHaveLength(places.length);
    expect(all('stock_entry')).toEqual(stock);
    expect(read(0).synced.map((p: { id: number }) => p.id)).not.toContain(fridge);

    expect((await undo(imports().at(-1)!.id)).statusCode).toBe(200);
    expect(all('place')).toEqual(places);
    expect(all('stock_entry')).toEqual(stock);
  });

  it('names the floor and place of a problem, and changes nothing', async () => {
    const { map, edit, all } = await files();
    edit(1, (plan) => (plan.places[0].places[0].shape = [[0, 0], [10, 10], [20, 20]]));
    expect(map()).toEqual({ code: 1, output: 'Floor 2: Kitchen › Cupboard: has no area' });
    expect(all('place')).toEqual([]);
  });

  it('repairs the files on the next run when they could not be written', async () => {
    const { map, codeOf, update, read, all, imports } = await files();
    const failing = () => {
      throw new Error('disk full');
    };
    expect(map(['apply', codeOf(map().output)], failing)).toEqual({
      code: 1,
      output: expect.stringContaining('could not be saved'),
    });
    const places = all('place');
    expect(read(0).synced).toBeUndefined();

    expect(map().output).toMatch(/^Update the drawing\n/);
    expect(update().code).toBe(0);
    expect(all('place')).toEqual(places);
    expect(imports()).toHaveLength(1);
    expect(read(0).places[0].id).toBeGreaterThan(0);
    expect(map().output).toBe('Nothing to change');
  });
});

describe('keeping the drawing and the app in step', () => {
  /** Updated once, with something stored in every place that can hold it. */
  async function stocked() {
    const context = await files();
    context.update();
    await context.run({ type: 'product.create', name: 'Stapler' });
    const product = context.all('product')[0].id;
    for (const place of context.all('place').filter((p) => p.parent_id !== null)) {
      await context.run({ type: 'stock.add', product_id: product, place_id: place.id, quantity: 1000 });
    }
    const stock = context.all('stock_entry');
    const places = context.all('place');
    const id = (name: string, floor = 0) => context.named(name)[floor].id as number;
    /** Every item is where it was, and no place was added or lost. */
    const kept = () => {
      expect(context.all('stock_entry')).toEqual(stock);
      expect(context.all('place').map((p) => p.id)).toEqual(places.map((p) => p.id));
    };
    const undoLast = async () => {
      expect((await context.undo(context.imports().at(-1)!.id)).statusCode).toBe(200);
      expect(context.all('place')).toEqual(places);
      expect(context.all('stock_entry')).toEqual(stock);
    };
    return { ...context, id, kept, undoLast, stock };
  }

  it('moves a place to another room, and back with undo', async () => {
    const { edit, update, map, named, id, kept, undoLast } = await stocked();
    const fridge = id('Fridge');
    edit(0, (plan) => plan.places[2].places = [plan.places[0].places.pop()]);
    expect(map().output).toContain('Move\n  Floor 1 › Kitchen › Fridge → Floor 1 › Living room › Fridge\n');
    expect(update().code).toBe(0);
    expect(named('Fridge')[0]).toMatchObject({ id: fridge, parent_id: id('Living room') });
    kept();
    await undoLast();
  });

  it('moves a place to the other floor with its drawers', async () => {
    const { edit, update, named, id, kept, undoLast } = await stocked();
    const moving = id('Cupboard');
    const { shape } = named('Cupboard')[0];
    let moved: any;
    edit(0, (plan) => ([moved] = plan.places[0].places.splice(0, 1)));
    edit(1, (plan) => (plan.places[1].places = [moved]));
    expect(update().code).toBe(0);
    expect(named('Drawer 1')[0].parent_id).toBe(moving);
    expect(named('Cupboard').find((p) => p.id === moving)).toMatchObject({ parent_id: id('Bathroom', 1), shape });
    kept();
    await undoLast();
  });

  it('lets two places swap names', async () => {
    const { edit, update, named, id, kept, undoLast } = await stocked();
    const [cupboard, fridge] = [id('Cupboard'), id('Fridge')];
    edit(0, (plan) => {
      const [first, second] = plan.places[0].places;
      [first.name, second.name] = [second.name, first.name];
    });
    expect(update()).toEqual({ code: 0, output: 'Updated the house map' });
    expect(named('Fridge')[0].id).toBe(cupboard);
    expect(named('Cupboard')[0].id).toBe(fridge);
    kept();
    await undoLast();
  });

  it('takes a removed place off the map but keeps it, and undoes that', async () => {
    const { edit, update, named, kept, undoLast } = await stocked();
    edit(0, (plan) => (plan.places[0].places = []));
    expect(update().code).toBe(0);
    expect(named('Cupboard')[0].shape).toBeNull();
    kept();
    await undoLast();
  });

  it('refuses a conflict, and applies the choice made', async () => {
    const context = await stocked();
    const { edit, map, run, id, named, read, path, update } = context;
    await run({ type: 'place.update', id: id('Cupboard'), name: 'Pantry' });
    edit(0, (plan) => (plan.places[0].places[0].name = 'Larder'));
    const refused = {
      code: 1,
      output:
        'Floor 1: Kitchen › Larder: the name is Larder in the drawing and Pantry in the app\n' +
        'Choose in the layout page, then save',
    };
    const before = readFileSync(path(0), 'utf8');
    expect(map()).toEqual(refused);
    expect(map(['apply', '00000000']).code).toBe(1);
    expect(readFileSync(path(0), 'utf8')).toBe(before);
    expect(named('Pantry')).toHaveLength(1);

    const floors = [read(0), read(1)].map((floor) => floorPlan.parse(floor));
    const { conflicts, floors: merged } = comparePlans(floors, readApp(context.db));
    writePlans(context.folder, chooseSide(merged, conflicts[0]!, 'drawing'));
    expect(update().code).toBe(0);
    expect(named('Larder')).toHaveLength(1);
  });

  it('after an undo, brings the drawing back in step instead of redoing it', async () => {
    const { edit, update, map, named, read, undoLast } = await stocked();
    edit(0, (plan) => (plan.places[0].places[0].name = 'Larder'));
    update();
    await undoLast();
    expect(map().output).toMatch(/^Update the drawing\n  Floor 1 › Kitchen › Larder → Cupboard\n/);
    expect(update().code).toBe(0);
    expect(named('Larder')).toEqual([]);
    expect(read(0).places[0].places[0].name).toBe('Cupboard');
    expect(map().output).toBe('Nothing to change');
  });

  it('takes a place deleted in the app out of the drawing', async () => {
    const { run, id, map, update, read, named } = await files().then(async (context) => {
      context.update();
      return { ...context, id: (name: string) => context.named(name)[0].id as number };
    });
    await run({ type: 'place.delete', id: id('Fridge') });
    expect(map().output).toContain('Floor 1 › Kitchen › Fridge (taken out, no longer in the app)');
    expect(update().code).toBe(0);
    expect(named('Fridge')).toHaveLength(1);
    expect(read(0).places[0].places.map((p: { name: string }) => p.name)).toEqual(['Cupboard']);
    expect(map().output).toBe('Nothing to change');
  });
});
