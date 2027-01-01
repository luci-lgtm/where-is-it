import { describe, expect, it } from 'vitest';
import { chooseSide, comparePlans, isOpen, updatedDrawings, type AppPlace } from '../../shared/compare-plans.ts';
import { floorPlan, type FloorPlan } from '../../shared/floor-plan.ts';
import { samplePlan } from './sample-plan.ts';

const floor = (edit: (plan: any) => void = () => {}): FloorPlan => {
  const plan = samplePlan();
  edit(plan);
  return floorPlan.parse(plan);
};

/** The app as it is after these floors were put into it. */
function appAfter(floors: FloorPlan[]) {
  const { nodes, floors: merged } = comparePlans(floors, []);
  let last = 0;
  const app: AppPlace[] = nodes.map((node) => {
    node.id = ++last;
    return {
      id: node.id,
      parent_id: node.parent?.id ?? null,
      kind: node.kind,
      name: node.name,
      shape: node.shape,
      plan: node.plan,
      sort_order: node.order,
      items: 0,
    };
  });
  return { app, floors: updatedDrawings(merged, nodes) };
}

/** The floor with its ids and `synced`, changed afterwards. */
function edited(edit: (floor: any) => void) {
  const { app, floors } = appAfter([floor()]);
  const drawing = structuredClone(floors[0]!);
  edit(drawing);
  return { app, result: comparePlans([floorPlan.parse(drawing)], app) };
}

const listed = (result: ReturnType<typeof comparePlans>) =>
  result.changes.map((change) =>
    change.type === 'rename' ? `rename ${change.path} → ${change.to}` : `${change.type} ${change.path}`,
  );

describe('comparing the drawing with the app', () => {
  it('adds everything to an empty app, parents first', () => {
    const result = comparePlans([floor()], []);
    expect(listed(result)).toEqual([
      'add Floor 1',
      'add Floor 1 › Kitchen',
      'add Floor 1 › Kitchen › Cupboard',
      'add Floor 1 › Kitchen › Cupboard › Drawer 1',
      'add Floor 1 › Kitchen › Fridge',
      'add Floor 1 › Bathroom',
      'add Floor 1 › Living room',
    ]);
    expect(result.problems).toEqual([]);
  });

  it('finds nothing to do after an update, and changes nothing it was given', () => {
    const { app, floors } = appAfter([floor()]);
    const before = JSON.stringify({ app, floors });
    expect(comparePlans(floors, app)).toMatchObject({ changes: [], problems: [], conflicts: [], outOfDate: [] });
    expect(JSON.stringify({ app, floors })).toBe(before);
    expect(floors[0]!.synced).toContainEqual(
      expect.objectContaining({ name: 'Drawer 1', parent_id: app.find((p) => p.name === 'Cupboard')!.id }),
    );
  });

  it('adds, redraws, renames and takes off the map', () => {
    const { result } = edited((plan) => {
      const [kitchen, bathroom] = plan.places;
      const [cupboard] = kitchen.places;
      cupboard.name = 'Larder';
      kitchen.places.pop(); // the fridge
      kitchen.places.push({ name: 'Shelf', kind: 'furniture', shape: [[0, 0], [10, 0], [10, 10]] });
      bathroom.shape[0] = [650, 0];
    });
    expect(listed(result)).toEqual([
      'rename Floor 1 › Kitchen › Cupboard → Larder',
      'add Floor 1 › Kitchen › Shelf',
      'redraw Floor 1 › Bathroom',
      'remove Floor 1 › Kitchen › Fridge',
    ]);
    expect(result.problems).toEqual([]);
  });

  it('redraws a floor whose walls changed', () => {
    const { result } = edited((plan) => plan.doors.pop());
    expect(listed(result)).toEqual(['redraw Floor 1']);
  });

  it('matches a file without ids by name, and completes the file', () => {
    const { app } = appAfter([floor()]);
    const result = comparePlans([floor((p) => (p.places[0].name = 'KITCHEN'))], app);
    expect(listed(result)).toEqual(['rename Floor 1 › Kitchen → KITCHEN']);
    expect(result.outOfDate).toContain('Floor 1 › KITCHEN › Fridge');
    // Without `synced`, what has a shape and is not drawn leaves the map, as it always has.
    const fewer = comparePlans([floor((p) => p.places[0].places.pop())], app);
    expect(listed(fewer)).toEqual(['remove Floor 1 › Kitchen › Fridge']);
  });

  it('keeps a shape the last update did not know about', () => {
    const { app, floors } = appAfter([floor()]);
    const drawing = structuredClone(floors[0]!);
    const fridge = drawing.places[0]!.places.pop()!;
    drawing.synced = drawing.synced!.filter((place) => place.id !== fridge.id);
    expect(comparePlans([drawing], app).changes).toEqual([]);
  });

  it('says how many items a place that leaves the map holds', () => {
    const { app, floors } = appAfter([floor()]);
    app.find((p) => p.name === 'Cupboard')!.items = 1;
    app.find((p) => p.name === 'Drawer 1')!.items = 3;
    const drawing = structuredClone(floors[0]!);
    drawing.places[0]!.places.shift();
    expect(comparePlans([drawing], app).changes).toEqual([
      { type: 'remove', id: expect.any(Number), path: 'Floor 1 › Kitchen › Cupboard', items: 4 },
    ]);
  });

  it('refuses a name another place beside it has, drawn or not', () => {
    const { app, floors } = appAfter([floor()]);
    const kitchen = app.find((p) => p.name === 'Kitchen')!;
    app.push({ ...kitchen, id: 100, parent_id: kitchen.id, kind: 'furniture', name: 'Shelf', shape: null });
    const drawing = structuredClone(floors[0]!);
    drawing.places[0]!.places[1]!.name = 'shelf';
    expect(comparePlans([drawing], app).problems).toEqual([
      { floor: 'Floor 1', place: 'Kitchen › shelf', reason: expect.stringContaining('another place') },
    ]);
  });

  it('refuses a floor name that belongs to a place of another kind', () => {
    const { app } = appAfter([floor()]);
    const result = comparePlans([floor((p) => (p.kind = 'cabin'))], app);
    expect(result.problems[0]).toMatchObject({ floor: 'Floor 1', place: '', reason: expect.stringContaining('level') });
  });

  it('refuses an id of another kind', () => {
    const kind = edited((p) => (p.places[0].places[1].kind = 'compartment'));
    expect(kind.result.problems[0]).toMatchObject({ place: 'Kitchen › Fridge' });
  });

  it('moves a place drawn in another room, and lets two places swap names', () => {
    const moved = edited((p) => p.places[2].places.push(p.places[0].places.pop()));
    expect(moved.result.changes).toMatchObject([
      { type: 'move', path: 'Floor 1 › Kitchen › Fridge', to: 'Floor 1 › Living room › Fridge' },
    ]);
    const swapped = edited((p) => {
      const [cupboard, fridge] = p.places[0].places;
      [cupboard.name, fridge.name] = [fridge.name, cupboard.name];
    });
    expect(swapped.result.problems).toEqual([]);
    expect(swapped.result.changes.map((c) => c.type)).toEqual(['rename', 'rename']);
  });
});

const ground = () => floor();
const upper = () => floor((p) => (p.name = 'Floor 2'));

/** Two floors in step with the app, then changed on either side. */
function both(inApp: (app: AppPlace[], id: (path: string) => number) => void, drawn?: (floors: any[]) => void) {
  const { app, floors } = appAfter([ground(), upper()]);
  const path = (place: AppPlace): string => {
    const parent = app.find((p) => p.id === place.parent_id);
    return parent ? `${path(parent)}/${place.name}` : place.name;
  };
  const ids = new Map(app.map((place) => [path(place), place.id]));
  const id = (name: string) => ids.get(name)!;
  inApp(app, id);
  const drawing = structuredClone(floors) as any[];
  drawn?.(drawing);
  const parsed = drawing.map((f) => floorPlan.parse(f));
  return { app, id, drawing: parsed, result: comparePlans(parsed, app) };
}

const of = (app: AppPlace[], id: number) => app.find((p) => p.id === id)!;
const gone = (app: AppPlace[], ...ids: number[]) => {
  for (const id of ids) app.splice(app.findIndex((p) => p.id === id), 1);
};
const inKitchen = (floors: FloorPlan[], name: string, level = 0) =>
  floors[level]!.places[0]!.places.find((p) => p.name === name);
/** The same again finds nothing: the drawing now agrees with the app. */
const settled = ({ app, result }: ReturnType<typeof both>) =>
  expect(comparePlans(result.floors, app)).toMatchObject({ changes: [], conflicts: [], outOfDate: [] });

const CUPBOARD = 'Floor 1/Kitchen/Cupboard';

describe('changes on both sides', () => {
  it('takes a rename made in the app into the drawing', () => {
    const run = both((app, id) => (of(app, id(CUPBOARD)).name = 'Pantry'));
    expect(run.result).toMatchObject({ changes: [], conflicts: [] });
    expect(run.result.outOfDate).toEqual(['Floor 1 › Kitchen › Cupboard → Pantry']);
    expect(inKitchen(run.result.floors, 'Pantry')!.id).toBe(run.id(CUPBOARD));
    expect(run.result.floors[0]!.synced).toContainEqual(expect.objectContaining({ name: 'Pantry' }));
    settled(run);
  });

  it('takes a move to another room, and keeps the shape', () => {
    const run = both((app, id) => (of(app, id(CUPBOARD)).parent_id = id('Floor 1/Bathroom')));
    expect(run.result).toMatchObject({ changes: [], conflicts: [] });
    expect(run.result.floors[0]!.places[1]!.places[0]).toMatchObject({ name: 'Cupboard', shape: expect.any(Array) });
    expect(inKitchen(run.result.floors, 'Cupboard')).toBeUndefined();
    settled(run);
  });

  it('takes out of the drawing what the app moved to another floor, as not drawn yet', () => {
    const run = both((app, id) => {
      Object.assign(of(app, id(CUPBOARD)), { parent_id: id('Floor 2/Bathroom'), shape: null });
    });
    expect(run.result).toMatchObject({ changes: [], conflicts: [] });
    expect(inKitchen(run.result.floors, 'Cupboard')).toBeUndefined();
    expect(run.result.undrawn.map((p) => p.name)).toEqual(['Cupboard', 'Drawer 1']);
    settled(run);
  });

  it('does nothing when both made the same change', () => {
    const run = both(
      (app, id) => (of(app, id(CUPBOARD)).name = 'Pantry'),
      (floors) => (floors[0].places[0].places[0].name = 'Pantry'),
    );
    expect(run.result).toMatchObject({ changes: [], conflicts: [] });
    settled(run);
  });

  it('changes the app for what only the drawing changed, beside what only the app changed', () => {
    const run = both(
      (app, id) => (of(app, id(CUPBOARD)).name = 'Pantry'),
      (floors) => (floors[0].places[0].places[0].shape = [[0, 0], [50, 0], [50, 50], [0, 50]]),
    );
    expect(run.result.changes.map((c) => c.type)).toEqual(['redraw']);
    expect(run.result.conflicts).toEqual([]);
  });

  it('moves a place drawn on the other floor, with its drawers', () => {
    const run = both(
      () => {},
      (floors) => {
        const [cupboard] = floors[0].places[0].places.splice(0, 1);
        cupboard.name = 'Tall cupboard';
        floors[1].places[1].places = [cupboard];
      },
    );
    expect(run.result.problems).toEqual([]);
    expect(run.result.changes.map((c) => c.type)).toEqual(['rename', 'move']);
  });

  it('adds what has no id, and takes a deleted place out of an unchanged drawing', () => {
    const run = both((app, id) => gone(app, id(`${CUPBOARD}/Drawer 1`), id(CUPBOARD)));
    expect(run.result).toMatchObject({ changes: [], conflicts: [] });
    expect(run.result.outOfDate).toEqual(['Floor 1 › Kitchen › Cupboard (taken out, no longer in the app)']);
    expect(inKitchen(run.result.floors, 'Cupboard')).toBeUndefined();
    settled(run);
  });

  it('lists a place never drawn, and forgets one taken off the drawing', () => {
    const run = both(
      (app, id) => app.push({ ...of(app, id(CUPBOARD)), id: 100, name: 'Shelf', shape: null }),
      (floors) => floors[0].places[0].places.pop(),
    );
    expect(run.result.changes).toMatchObject([{ type: 'remove', path: 'Floor 1 › Kitchen › Fridge' }]);
    expect(run.result.undrawn).toContainEqual({
      id: 100,
      parent_id: run.id('Floor 1/Kitchen'),
      level_id: run.id('Floor 1'),
      floor: 0,
      kind: 'furniture',
      name: 'Shelf',
    });
    expect(run.result.undrawn.map((p) => p.name)).toContain('Fridge');
  });

  it('takes a floor renamed in the app into the drawing', () => {
    const run = both((app, id) => (of(app, id('Floor 1')).name = 'Ground floor'));
    expect(run.result).toMatchObject({ changes: [], conflicts: [], problems: [] });
    expect(run.result.floors[0]!.name).toBe('Ground floor');
    settled(run);
  });
});

describe('a conflict', () => {
  const name = () =>
    both(
      (app, id) => (of(app, id(CUPBOARD)).name = 'Pantry'),
      (floors) => (floors[0].places[0].places[0].name = 'Larder'),
    );
  const parent = () =>
    both(
      (app, id) => (of(app, id(CUPBOARD)).parent_id = id('Floor 1/Bathroom')),
      (floors) => floors[0].places[2].places.push(...floors[0].places[0].places.splice(0, 1)),
    );
  const shape = () =>
    both(
      (app, id) => (of(app, id(CUPBOARD)).shape = [[0, 0], [10, 0], [10, 10], [0, 10]]),
      (floors) => (floors[0].places[0].places[0].shape = [[0, 0], [20, 0], [20, 20], [0, 20]]),
    );
  const deleted = () =>
    both(
      (app, id) => gone(app, id(`${CUPBOARD}/Drawer 1`), id(CUPBOARD)),
      (floors) => (floors[0].places[0].places[0].name = 'Larder'),
    );

  it('is a value changed differently on each side', () => {
    const run = name();
    expect(run.result.conflicts).toEqual([
      expect.objectContaining({
        id: run.id(CUPBOARD),
        field: 'name',
        before: 'Cupboard',
        drawing: 'Larder',
        app: 'Pantry',
        floor: 'Floor 1',
        place: 'Kitchen › Larder',
      }),
    ]);
    expect(parent().result.conflicts).toMatchObject([{ field: 'parent' }]);
    expect(shape().result.conflicts).toMatchObject([{ field: 'shape' }]);
    expect(deleted().result.conflicts).toMatchObject([{ field: 'deleted' }]);
  });

  it('is a room deleted in the app, even unchanged', () => {
    const run = both((app, id) => gone(app, id('Floor 1/Bathroom')));
    expect(run.result.conflicts).toMatchObject([{ field: 'deleted', place: 'Bathroom' }]);
    expect(run.result.floors[0]!.places).toHaveLength(3);
  });

  it.each([
    ['name', name],
    ['parent', parent],
    ['shape', shape],
    ['deleted', deleted],
  ])('about the %s is settled by keeping the app’s', (_field, make) => {
    const run = make();
    const [conflict] = run.result.conflicts;
    expect(isOpen(run.result.floors, conflict!)).toBe(true);
    const floors = chooseSide(run.result.floors, conflict!, 'app');
    expect(isOpen(floors, conflict!)).toBe(false);
    expect(comparePlans(floors, run.app)).toMatchObject({ changes: [], conflicts: [], problems: [] });
  });

  it.each([
    ['name', name, ['rename']],
    ['parent', parent, ['move']],
    ['shape', shape, ['redraw']],
    ['deleted', deleted, ['add', 'add']],
  ])('about the %s is settled by keeping the drawing’s', (_field, make, changes) => {
    const run = make();
    const [conflict] = run.result.conflicts;
    const floors = chooseSide(run.result.floors, conflict!, 'drawing');
    expect(isOpen(floors, conflict!)).toBe(false);
    const again = comparePlans(floors, run.app);
    expect(again.conflicts).toEqual([]);
    expect(again.changes.map((c) => c.type)).toEqual(changes);
  });
});
