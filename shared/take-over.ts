// The first half of comparing: what changed only in the app is taken into the drawing, and what
// changed differently on both sides is a conflict for the owner. The second half, in
// compare-plans.ts, then finds what is left to change in the app.
import type { AppPlace, Conflict } from './compare-plans.ts';
import type { FloorPlan, PlannedPlace, Point, SyncedPlace } from './floor-plan.ts';
import { bounds } from './geometry.ts';
import { normalise } from './search.ts';

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface Level {
  floor: number;
  /** The app's id now, if the floor is there. */
  id?: number;
  /** As the last update knew it. */
  drawnId?: number;
}

interface Item {
  place: PlannedPlace;
  level: Level;
  parent: Item | null;
  /** The parent's id as the drawing has it. */
  parentId?: number;
}

/** Where something is drawn: on a floor, or inside a place on it. */
export interface Target {
  floor: number;
  id?: number;
}

export function walk(places: PlannedPlace[], visit: (place: PlannedPlace) => void) {
  for (const place of places) {
    visit(place);
    walk(place.places, visit);
  }
}

const size = (shape: Point[] | null) => {
  if (!shape) return 'not drawn';
  const box = bounds(shape);
  return `${box.width} × ${box.height} cm at ${box.x}, ${box.y}`;
};

/** The floors changed only in place of what the app alone changed. */
export function takeOver(given: FloorPlan[], app: AppPlace[]) {
  const floors = structuredClone(given);
  const byId = new Map(app.map((place) => [place.id, place]));
  const records = new Map<number, { entry: SyncedPlace; floor: number }>();
  floors.forEach((floor, i) => floor.synced?.forEach((entry) => records.set(entry.id, { entry, floor: i })));
  const conflicts: Conflict[] = [];
  /** Lines for the preview, and the ids they are about. */
  const notes: string[] = [];
  const noted = new Set<number>();
  const note = (id: number | undefined, line: string) => {
    notes.push(line);
    if (id !== undefined) noted.add(id);
  };

  const claimed = new Set<number>();
  floors.forEach((floor) => walk(floor.places, (place) => place.id !== undefined && claimed.add(place.id)));

  const items: Item[] = [];
  const levels: Level[] = floors.map((floor, index) => {
    const counts = new Map<number, number>();
    for (const room of floor.places) {
      const parent = records.get(room.id!)?.entry.parent_id;
      if (parent !== undefined) counts.set(parent, (counts.get(parent) ?? 0) + 1);
    }
    const synced = [...counts].toSorted((a, b) => b[1] - a[1])[0]?.[0];
    let inApp = synced === undefined ? undefined : byId.get(synced);
    if (inApp && inApp.parent_id === null) {
      // The page cannot rename a floor, so the app's name is the newer one.
      if (inApp.name !== floor.name) {
        note(undefined, `${floor.name} → ${inApp.name}`);
        floor.name = inApp.name;
      }
    } else {
      inApp = app.find((p) => p.parent_id === null && normalise(p.name) === normalise(floor.name));
    }
    return { floor: index, id: inApp?.id, drawnId: synced ?? inApp?.id };
  });

  // Ids for what the files do not have one for yet.
  function identify(places: PlannedPlace[], level: Level, parent: Item | null) {
    for (const place of places) {
      if (place.id !== undefined && !byId.has(place.id) && !records.has(place.id)) delete place.id;
      const parentInApp = parent ? parent.place.id : level.id;
      if (place.id === undefined && parentInApp !== undefined && byId.has(parentInApp)) {
        const named = app.find((p) => p.parent_id === parentInApp && normalise(p.name) === normalise(place.name));
        if (named && !claimed.has(named.id)) {
          place.id = named.id;
          claimed.add(named.id);
        }
      }
      const item = { place, level, parent, parentId: parent ? parent.place.id : level.drawnId };
      items.push(item);
      identify(place.places, level, item);
    }
  }
  floors.forEach((floor, i) => identify(floor.places, levels[i]!, null));

  const drawn = new Map(items.flatMap((item) => (item.place.id === undefined ? [] : [[item.place.id, item] as const])));
  const names = (item: Item): string[] =>
    item.parent ? [...names(item.parent), item.place.name] : [item.place.name];
  const path = (item: Item) => [floors[item.level.floor]!.name, ...names(item)].join(' › ');
  const listOf = (item: Item) => (item.parent ? item.parent.place.places : floors[item.level.floor]!.places);
  const detach = (item: Item) => {
    const list = listOf(item);
    const at = list.indexOf(item.place);
    if (at >= 0) list.splice(at, 1);
  };
  const forget = (item: Item) => {
    drop([item.place]);
    detach(item);
  };

  /** No longer recorded, and named in the preview by the line about what holds them. */
  const drop = (places: PlannedPlace[]) =>
    walk(places, (place) => {
      records.delete(place.id!);
      if (place.id !== undefined) noted.add(place.id);
    });

  const targetOf = (parentId: number): Target | null => {
    const item = drawn.get(parentId);
    if (item) return { floor: item.level.floor, id: parentId };
    const level = levels.find((l) => l.id === parentId);
    return level ? { floor: level.floor } : null;
  };
  const appName = (id: number | null) => (id === null ? '' : (byId.get(id)?.name ?? ''));

  const moves: { item: Item; to: number }[] = [];
  const removals: { item: Item; line: string }[] = [];

  // Three ways, field by field. Without a record there is no "before", and the drawing wins.
  for (const item of items) {
    const { place } = item;
    const now = place.id === undefined ? undefined : byId.get(place.id);
    const record = now && records.get(now.id)?.entry;
    if (!now || !record || now.parent_id === null) continue;
    const [floor, ...inside] = path(item).split(' › ');
    const about = { id: now.id, floor: floor!, place: inside.join(' › ') };

    if (now.name !== record.name) {
      if (place.name === record.name) {
        note(now.id, `${path(item)} → ${now.name}`);
        place.name = record.name = now.name;
      } else if (place.name === now.name) {
        record.name = now.name;
      } else {
        conflicts.push({
          ...about,
          field: 'name',
          before: record.name,
          drawing: place.name,
          app: now.name,
          text: `the name is ${place.name} in the drawing and ${now.name} in the app`,
        });
      }
    }

    const drawnShape = place.shape ?? null;
    const recorded = record.shape ?? null;
    if (!same(now.shape, recorded)) {
      if (same(drawnShape, recorded)) {
        if (now.shape) {
          note(now.id, `${path(item)} (shape taken from the app)`);
          place.shape = record.shape = now.shape;
        } else if (place.kind === 'furniture') {
          removals.push({ item, line: `${path(item)} (taken out, not drawn on this floor in the app)` });
        } else {
          note(now.id, `${path(item)} (shape taken from the app)`);
          delete place.shape;
          delete record.shape;
        }
      } else if (same(drawnShape, now.shape)) {
        if (now.shape) record.shape = now.shape;
        else delete record.shape;
      } else {
        conflicts.push({
          ...about,
          field: 'shape',
          before: recorded,
          drawing: drawnShape,
          app: now.shape,
          text: `the shape is ${size(drawnShape)} in the drawing and ${size(now.shape)} in the app`,
        });
      }
    }

    if (now.parent_id !== record.parent_id) {
      if (item.parentId === record.parent_id) {
        moves.push({ item, to: now.parent_id });
      } else if (item.parentId === now.parent_id) {
        record.parent_id = now.parent_id;
      } else {
        const inDrawing = item.parent ? item.parent.place.name : floors[item.level.floor]!.name;
        conflicts.push({
          ...about,
          field: 'parent',
          before: record.parent_id,
          drawing: item.parentId ?? null,
          app: now.parent_id,
          target: targetOf(now.parent_id),
          text: `it is in ${inDrawing} in the drawing and in ${appName(now.parent_id)} in the app`,
        });
      }
    }
  }

  // Everything is taken out first, so that places which changed over do not get in each other's way.
  const going = new Set(removals.map(({ item }) => item));
  const moving = moves.filter(({ item }) => !going.has(item));
  const before = new Map(moving.map(({ item }) => [item, path(item)]));
  for (const { item } of moving) detach(item);
  for (const { item, to } of moving) {
    const target = targetOf(to);
    const record = records.get(item.place.id!)!.entry;
    record.parent_id = item.parentId = to;
    if (!target) {
      drop([item.place]);
      note(item.place.id, `${before.get(item)} (taken out, moved in the app to a place that is not drawn)`);
      continue;
    }
    item.parent = target.id === undefined ? null : drawn.get(target.id)!;
    item.level = levels[target.floor]!;
    listOf(item).push(item.place);
    note(item.place.id, `${before.get(item)} → ${path(item)}`);
  }
  for (const { item, line } of removals) {
    note(item.place.id, line);
    forget(item);
  }

  // Gone from the app.
  const gone = (place: PlannedPlace) => place.id !== undefined && !byId.has(place.id) && records.has(place.id);
  const changed = (place: PlannedPlace, parentId: number | undefined): boolean => {
    const record = records.get(place.id!)?.entry;
    return (
      !record ||
      byId.has(place.id!) ||
      place.name !== record.name ||
      parentId !== record.parent_id ||
      !same(place.shape ?? null, record.shape ?? null) ||
      place.places.some((inside) => changed(inside, place.id))
    );
  };
  function settle(places: PlannedPlace[], level: Level, parentId: number | undefined, prefix: string[]) {
    for (const place of [...places]) {
      const own = [...prefix, place.name];
      const { id } = place;
      if (gone(place)) {
        const record = records.get(id!)!.entry;
        // A room cannot be drawn again in the page, so it never leaves the drawing unasked. One
        // whose whole floor is gone is simply added again.
        const room = place.kind === 'room';
        if (room && !(level.drawnId !== undefined && byId.has(level.drawnId))) {
          records.delete(id!);
          delete place.id;
        } else if (room || changed(place, parentId)) {
          const inside: number[] = [];
          walk(place.places, (p) => gone(p) && inside.push(p.id!));
          conflicts.push({
            id: id!,
            field: 'deleted',
            before: record.name,
            drawing: place.name,
            app: null,
            gone: inside,
            floor: floors[level.floor]!.name,
            place: own.join(' › '),
            text: 'it was deleted in the app, and is still in the drawing',
          });
          continue;
        } else {
          note(id, `${[floors[level.floor]!.name, ...own].join(' › ')} (taken out, no longer in the app)`);
          drop([place]);
          places.splice(places.indexOf(place), 1);
          continue;
        }
      }
      settle(place.places, level, id, own);
    }
  }
  floors.forEach((floor, i) => settle(floor.places, levels[i]!, levels[i]!.drawnId, []));

  floors.forEach((floor, i) => {
    if (floor.synced) floor.synced = [...records.values()].filter((r) => r.floor === i).map((r) => r.entry);
  });
  return { floors, conflicts, notes, noted };
}
