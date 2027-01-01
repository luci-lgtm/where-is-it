// The floor plan files kept in house-plans/: one level or cabin each, measured in centimetres
// from the top left corner.
import { z } from 'zod';
import { id, name, placeKind } from './actions.ts';
import { normalise } from './search.ts';

const point = z.tuple([z.number().min(0), z.number().min(0)]);
const shape = z.array(point).min(3).max(100);

export type Point = z.infer<typeof point>;

/** What is drawn for the level itself. */
export interface Plan {
  size: Point;
  /** Lines through two or more points. */
  walls: Point[][];
  doors: Point[][];
}

/** What a piece of furniture can be drawn as. Only the editor uses it. */
export const placeTypes = ['cabinet', 'shelves', 'wardrobe', 'drawers', 'fridge', 'box'] as const;
export type PlaceType = (typeof placeTypes)[number];

export interface PlannedPlace {
  id?: number;
  name: string;
  kind: 'room' | 'furniture' | 'compartment';
  type?: PlaceType;
  shape?: Point[];
  places: PlannedPlace[];
}

const plannedPlace: z.ZodType<PlannedPlace> = z.lazy(() =>
  z.strictObject({
    /** The app's place id. Missing until the first update, or for something new. */
    id: id.optional(),
    name,
    kind: placeKind.extract(['room', 'furniture', 'compartment']),
    type: z.enum(placeTypes).optional(),
    /** Left out for drawers and shelves: the map then lights up what they are in. */
    shape: shape.optional(),
    places: z.array(plannedPlace).default([]),
  }),
);

/** How a place was in the app at the last update. */
const syncedPlace = z.strictObject({ id, parent_id: id, name, shape: shape.optional() });
export type SyncedPlace = z.infer<typeof syncedPlace>;

function area(points: Point[]) {
  return Math.abs(
    points.reduce((sum, [x, y], i) => {
      const [nextX, nextY] = points[(i + 1) % points.length]!;
      return sum + x * nextY - nextX * y;
    }, 0) / 2,
  );
}

type Path = (string | number)[];

export const floorPlan = z
  .strictObject({
    kind: placeKind.extract(['level', 'cabin']),
    name,
    /** Which level comes first in the app; the lowest does. */
    order: z.number().int().default(0),
    size: z.tuple([z.number().positive(), z.number().positive()]),
    walls: z.array(z.array(point).min(2)).default([]),
    doors: z.array(z.array(point).length(2)).default([]),
    places: z.array(plannedPlace).default([]),
    /** Written by the update and the editor, not by hand. */
    synced: z.array(syncedPlace).optional(),
  })
  .superRefine((plan, context) => {
    const problem = (message: string, path: Path = []) => context.addIssue({ code: 'custom', message, path });
    const [width, height] = plan.size;
    const outside = (points: Point[]) => points.some(([x, y]) => x > width || y > height);
    plan.walls.forEach((points, i) => outside(points) && problem(`Wall ${i + 1} goes outside the floor`));
    plan.doors.forEach((points, i) => outside(points) && problem(`Door ${i + 1} goes outside the floor`));

    const ids = new Map<number, string>();
    const check = (places: PlannedPlace[], path: Path, parents: string[]) => {
      const names = new Set<string>();
      places.forEach((place, i) => {
        const at = [...path, 'places', i];
        const own = [...parents, place.name];
        const key = normalise(place.name);
        if (names.has(key)) problem('has the same name as another place beside it', at);
        names.add(key);
        if (place.id !== undefined) {
          const other = ids.get(place.id);
          if (other) problem(`has the same id as ${other}`, at);
          else ids.set(place.id, own.join(' › '));
        }
        if (place.type && place.kind !== 'furniture') problem('has a type, but only furniture has one', at);
        if (place.shape) {
          if (outside(place.shape)) problem('goes outside the floor', at);
          if (area(place.shape) === 0) problem('has no area', at);
        }
        check(place.places, at, own);
      });
    };
    check(plan.places, [], []);

    const synced = new Set<number>();
    plan.synced?.forEach((place, i) => {
      if (synced.has(place.id)) problem('is listed twice in synced', ['synced', i]);
      synced.add(place.id);
    });
  });

export type FloorPlan = z.infer<typeof floorPlan>;

export interface PlanProblem {
  floor: string;
  /** Names from the room down, or empty for the floor itself. */
  place: string;
  reason: string;
}

/** Turns the path of a schema issue into the names the owner knows. */
function locate(input: unknown, path: PropertyKey[]) {
  const names: string[] = [];
  const rest = [...path];
  let at = input as any;
  while ((rest[0] === 'places' || rest[0] === 'synced') && typeof rest[1] === 'number') {
    const index = rest[1];
    at = at?.[rest[0]]?.[index];
    names.push(typeof at?.name === 'string' ? at.name : `place ${index + 1}`);
    rest.splice(0, 2);
  }
  return { place: names.join(' › '), field: rest.join('.') };
}

/** Where each id is first used on a floor. */
function idsOf(places: PlannedPlace[], parents: string[] = []): [number, string][] {
  return places.flatMap((place) => {
    const names = [...parents, place.name];
    const own: [number, string][] = place.id === undefined ? [] : [[place.id, names.join(' › ')]];
    return [...own, ...idsOf(place.places, names)];
  });
}

/** Checks floors one by one and against each other. `floors` is complete only without problems. */
export function checkFloors(inputs: unknown[]): { floors: FloorPlan[]; problems: PlanProblem[] } {
  const floors: FloorPlan[] = [];
  const problems: PlanProblem[] = [];
  const names = new Set<string>();
  const ids = new Map<number, string>();

  inputs.forEach((input, i) => {
    const given = (input as { name?: unknown } | null)?.name;
    const floor = typeof given === 'string' ? given : `floor ${i + 1}`;
    const result = floorPlan.safeParse(input);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const { place, field } = locate(input, issue.path);
        problems.push({ floor, place, reason: field ? `${field}: ${issue.message}` : issue.message });
      }
      return;
    }
    const plan = result.data;
    floors.push(plan);
    const key = normalise(plan.name);
    if (names.has(key)) problems.push({ floor, place: '', reason: 'is the name of both floors' });
    names.add(key);
    for (const [placeId, place] of idsOf(plan.places)) {
      const other = ids.get(placeId);
      if (other) problems.push({ floor, place, reason: `has the same id as ${other}` });
      else ids.set(placeId, `${floor} › ${place}`);
    }
  });
  return { floors, problems };
}
