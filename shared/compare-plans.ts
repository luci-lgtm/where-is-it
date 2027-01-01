// What the drawings would change in the app, and what the app changes in the drawings. Changes
// nothing it is given, so that the preview, the page and the update cannot disagree.
import type { Place } from './actions.ts';
import type { FloorPlan, Plan, PlanProblem, PlannedPlace, Point, SyncedPlace } from './floor-plan.ts';
import { normalise } from './search.ts';
import { same, takeOver, walk, type Target } from './take-over.ts';

export interface AppPlace {
  id: number;
  parent_id: number | null;
  kind: Place['kind'];
  name: string;
  shape: Point[] | null;
  plan: Plan | null;
  sort_order: number;
  /** Stock entries in this place itself. */
  items: number;
}

/** A floor or a place as drawn. Parents come before what is inside them. */
export interface Node {
  /** The app's id; set by the update for what it adds. */
  id?: number;
  parent: Node | null;
  floor: number;
  kind: Place['kind'];
  name: string;
  shape: Point[] | null;
  /** Floors only. */
  plan: Plan | null;
  order: number;
  drawn: PlannedPlace | null;
}

export type Change =
  | { type: 'add'; node: Node; path: string }
  | { type: 'rename'; node: Node; path: string; to: string }
  | { type: 'move'; node: Node; path: string; to: string }
  | { type: 'redraw'; node: Node; path: string }
  | { type: 'remove'; id: number; path: string; items: number };

/** Changed in the drawing and, differently, in the app. */
export interface Conflict {
  id: number;
  field: 'name' | 'parent' | 'shape' | 'deleted';
  before: unknown;
  drawing: unknown;
  app: unknown;
  floor: string;
  /** Names from the room down, as drawn. */
  place: string;
  /** Both values, in the owner's words. */
  text: string;
  /** For `parent`: where the app has it, if that is drawn. */
  target?: Target | null;
  /** For `deleted`: ids inside that are gone too. */
  gone?: number[];
}

/** A storage place in the app that is on neither drawing. */
export interface Undrawn {
  id: number;
  parent_id: number;
  level_id: number;
  /** Which of the drawings its floor is. */
  floor: number;
  kind: 'furniture' | 'compartment';
  name: string;
}

export interface Comparison {
  /** What to change in the app. */
  changes: Change[];
  problems: PlanProblem[];
  conflicts: Conflict[];
  undrawn: Undrawn[];
  /** The drawings with the changes made only in the app. */
  floors: FloorPlan[];
  /** What the files do not say yet, apart from what `changes` names. */
  outOfDate: string[];
  nodes: Node[];
}

function toNodes(floors: FloorPlan[]) {
  const nodes: Node[] = [];
  floors.forEach((floor, index) => {
    const { kind, name, size, walls, doors, order } = floor;
    const level: Node = { parent: null, floor: index, kind, name, shape: null, plan: { size, walls, doors }, order, drawn: null };
    nodes.push(level);
    const add = (places: PlannedPlace[], parent: Node) => {
      for (const place of places) {
        const node: Node = {
          id: place.id,
          parent,
          floor: index,
          kind: place.kind,
          name: place.name,
          shape: place.shape ?? null,
          plan: null,
          order: 0,
          drawn: place,
        };
        nodes.push(node);
        add(place.places, node);
      }
    };
    add(floor.places, level);
  });
  return nodes;
}

const names = (node: Node): string[] => (node.parent ? [...names(node.parent), node.name] : [node.name]);

const syncedOf = ({ id, parent, name, shape }: Node): SyncedPlace => ({
  id: id!,
  parent_id: parent!.id!,
  name,
  ...(shape && { shape: structuredClone(shape) }), // its own, so that editing one leaves the other
});

export function comparePlans(given: FloorPlan[], app: AppPlace[]): Comparison {
  const { floors, conflicts, notes, noted } = takeOver(given, app);
  const byId = new Map(app.map((place) => [place.id, place]));
  const nodes = toNodes(floors);
  const claimed = new Set(nodes.flatMap((node) => (node.id === undefined ? [] : [node.id])));
  const changes: Change[] = [];
  const problems: PlanProblem[] = [];
  /** What is gone from the app but still drawn waits for the owner's choice. */
  const waiting = new Set<Node>();

  const appPath = (place: AppPlace): string => {
    const parent = place.parent_id === null ? undefined : byId.get(place.parent_id);
    return parent ? `${appPath(parent)} › ${place.name}` : place.name;
  };
  const levelOf = (place: AppPlace): number => {
    const parent = place.parent_id === null ? undefined : byId.get(place.parent_id);
    return parent ? levelOf(parent) : place.id;
  };
  const levelNode = (node: Node): Node => (node.parent ? levelNode(node.parent) : node);
  const problem = (node: Node, reason: string) => {
    const [floor, ...place] = names(node);
    problems.push({ floor: floor!, place: place.join(' › '), reason });
  };

  const changingFloor: number[] = [];
  for (const node of nodes) {
    const path = names(node).join(' › ');
    const parentId = node.parent ? node.parent.id : null;
    let existing: AppPlace | undefined;

    if (node.id !== undefined) {
      existing = byId.get(node.id);
      if (!existing) {
        waiting.add(node);
        continue;
      }
      if (existing.kind !== node.kind) {
        problem(node, `has the id of a ${existing.kind}`);
        continue;
      }
    } else if (parentId === null) {
      // Floors have no id in the files.
      const named = app.find((p) => p.parent_id === null && normalise(p.name) === normalise(node.name));
      if (named && named.kind !== node.kind) {
        problem(node, `is already in the app as a ${named.kind}, not a ${node.kind}`);
        continue;
      }
      existing = named;
      if (named) {
        node.id = named.id;
        claimed.add(named.id);
      }
    }

    if (!existing) {
      changes.push({ type: 'add', node, path });
      continue;
    }
    if (existing.name !== node.name) {
      changes.push({ type: 'rename', node, path: appPath(existing), to: node.name });
    }
    if (node.parent && existing.parent_id !== node.parent.id) {
      changes.push({ type: 'move', node, path: appPath(existing), to: path });
      if (levelOf(existing) !== levelNode(node).id) changingFloor.push(existing.id);
    }
    const redrawn =
      !same(existing.shape, node.shape) ||
      (!node.parent && (!same(existing.plan, node.plan) || existing.sort_order !== node.order));
    if (redrawn) changes.push({ type: 'redraw', node, path });
  }

  // Names must differ beside each other once everything has been applied.
  const taken = new Set(
    app.filter((p) => !claimed.has(p.id)).map((p) => `${p.parent_id} ${normalise(p.name)}`),
  );
  const tokens = new Map<Node, number>();
  for (const node of nodes) {
    if (waiting.has(node)) continue;
    // What is not in the app yet gets a number of its own, below zero.
    const parent = node.parent && (node.parent.id ?? tokens.get(node.parent));
    const key = `${parent} ${normalise(node.name)}`;
    if (taken.has(key)) problem(node, 'has the name of another place beside it in the app');
    taken.add(key);
    tokens.set(node, -tokens.size - 1);
  }

  // Off the map: what the last update drew, or for a floor never updated this way, whatever has a
  // shape. Also whatever goes along to another floor, where its shape would mean nothing.
  const levels = new Set(nodes.flatMap((node) => (!node.parent && node.id !== undefined ? [node.id] : [])));
  const synced = new Set(floors.flatMap((floor) => (floor.synced ?? []).map((place) => place.id)));
  const updatedBefore = new Set(nodes.flatMap((node) => (!node.parent && floors[node.floor]!.synced ? [node.id] : [])));
  const goesAlong = (place: AppPlace): boolean =>
    place.parent_id !== null &&
    (changingFloor.includes(place.parent_id) ||
      (!claimed.has(place.parent_id) && goesAlong(byId.get(place.parent_id)!)));
  const itemsIn = (place: AppPlace): number =>
    app.filter((p) => p.parent_id === place.id).reduce((sum, child) => sum + itemsIn(child), place.items);
  const undrawn: Undrawn[] = [];
  for (const place of app) {
    if (claimed.has(place.id) || place.parent_id === null) continue;
    const level = levelOf(place);
    if (place.shape && (synced.has(place.id) || (levels.has(level) && !updatedBefore.has(level)) || goesAlong(place))) {
      changes.push({ type: 'remove', id: place.id, path: appPath(place), items: itemsIn(place) });
    }
    const floor = nodes.find((node) => !node.parent && node.id === level)?.floor;
    if (floor !== undefined && (place.kind === 'furniture' || place.kind === 'compartment')) {
      const { id, parent_id, kind, name } = place;
      undrawn.push({ id, parent_id, level_id: level, floor, kind, name });
    }
  }

  const outOfDate = [...notes, ...unrecorded(given, nodes, changes, noted)];
  return { changes, problems, conflicts, undrawn, floors, outOfDate, nodes };
}

/** Places whose record in the files needs writing, apart from those already named. */
function unrecorded(given: FloorPlan[], nodes: Node[], changes: Change[], noted: Set<number>) {
  const named = new Set([...noted, ...changes.map((change) => (change.type === 'remove' ? change.id : change.node.id))]);
  const recorded = new Map(given.flatMap((floor) => (floor.synced ?? []).map((place) => [place.id, place] as const)));
  const inFiles = new Set<number>();
  given.forEach((floor) => walk(floor.places, (place) => place.id !== undefined && inFiles.add(place.id)));
  const paths: string[] = [];

  for (const node of nodes) {
    if (!node.parent || node.id === undefined || node.parent.id === undefined) continue;
    const entry = recorded.get(node.id);
    recorded.delete(node.id);
    if (named.has(node.id)) continue;
    const now = syncedOf(node);
    const upToDate =
      inFiles.has(node.id) &&
      entry?.parent_id === now.parent_id &&
      entry.name === now.name &&
      same(entry.shape, now.shape);
    if (!upToDate) paths.push(names(node).join(' › '));
  }
  for (const entry of recorded.values()) {
    if (!named.has(entry.id)) paths.push(entry.name);
  }
  return paths;
}

/** The floors with the ids of every place, and `synced` as the app is now. */
export function updatedDrawings(floors: FloorPlan[], nodes: Node[]): FloorPlan[] {
  const ids = new Map(nodes.flatMap((node) => (node.drawn ? [[node.drawn, node.id!] as const] : [])));
  const withIds = (places: PlannedPlace[]): PlannedPlace[] =>
    places.map((place) => ({ ...place, id: ids.get(place)!, places: withIds(place.places) }));
  return floors.map((floor, index) => ({
    ...floor,
    places: withIds(floor.places),
    synced: nodes.filter((node) => node.floor === index && node.parent).map(syncedOf),
  }));
}

function locate(floors: FloorPlan[], id: number) {
  const search = (list: PlannedPlace[]): { list: PlannedPlace[]; place: PlannedPlace } | undefined => {
    for (const place of list) {
      if (place.id === id) return { list, place };
      const inside = search(place.places);
      if (inside) return inside;
    }
    return undefined;
  };
  for (const floor of floors) {
    const found = search(floor.places);
    if (found) return found;
  }
  return undefined;
}

const recordOf = (floors: FloorPlan[], id: number) =>
  floors.flatMap((floor) => floor.synced ?? []).find((place) => place.id === id);

function forget(floors: FloorPlan[], ids: number[]) {
  for (const floor of floors) {
    if (floor.synced) floor.synced = floor.synced.filter((place) => !ids.includes(place.id));
  }
}

/** Whether a conflict still stands in drawings that may have been changed since. */
export function isOpen(floors: FloorPlan[], { id, field, app }: Conflict) {
  if (!locate(floors, id)) return false;
  if (field === 'deleted') return true;
  const record = recordOf(floors, id);
  if (!record) return false;
  const known = field === 'parent' ? record.parent_id : field === 'shape' ? (record.shape ?? null) : record.name;
  return !same(known, app);
}

/**
 * Settles a conflict. Either way the record takes the app's value: the drawing then agrees with it,
 * or counts as the side that changed.
 */
export function chooseSide<F extends FloorPlan>(given: F[], conflict: Conflict, side: 'app' | 'drawing'): F[] {
  const floors = structuredClone(given);
  const found = locate(floors, conflict.id);
  if (!found) return floors;
  const { list, place } = found;
  const inside: number[] = [];
  walk([place], (p) => p.id !== undefined && inside.push(p.id));
  const takeOut = () => {
    list.splice(list.indexOf(place), 1);
    forget(floors, inside);
  };

  if (conflict.field === 'deleted') {
    if (side === 'app') takeOut();
    else {
      const ids = [conflict.id, ...(conflict.gone ?? [])];
      walk([place], (p) => ids.includes(p.id!) && delete p.id);
      forget(floors, ids);
    }
    return floors;
  }

  const record = recordOf(floors, conflict.id);
  if (!record) return floors;
  if (conflict.field === 'name') {
    record.name = conflict.app as string;
    if (side === 'app') place.name = record.name;
  } else if (conflict.field === 'shape') {
    const shape = conflict.app as Point[] | null;
    if (shape) record.shape = shape;
    else delete record.shape;
    if (side === 'app') {
      if (shape) place.shape = shape;
      else if (place.kind === 'furniture') takeOut();
      else delete place.shape;
    }
  } else {
    record.parent_id = conflict.app as number;
    if (side === 'app') {
      const { target } = conflict;
      if (!target) takeOut();
      else {
        const into = target.id === undefined ? floors[target.floor]!.places : locate(floors, target.id)?.place.places;
        if (into) {
          list.splice(list.indexOf(place), 1);
          into.push(place);
        }
      }
    }
  }
  return floors;
}
