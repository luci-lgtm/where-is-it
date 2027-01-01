// The floor plan files kept in house-plans/: one level or cabin each, measured in centimetres
// from the top left corner.
import { z } from 'zod';
import { name, placeKind } from './actions.ts';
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

interface PlannedPlace {
  name: string;
  kind: 'room' | 'furniture' | 'compartment';
  shape?: Point[];
  places: PlannedPlace[];
}

const plannedPlace: z.ZodType<PlannedPlace> = z.lazy(() =>
  z.strictObject({
    name,
    kind: placeKind.extract(['room', 'furniture', 'compartment']),
    /** Left out for drawers and shelves: the map then lights up what they are in. */
    shape: shape.optional(),
    places: z.array(plannedPlace).default([]),
  }),
);

function area(points: Point[]) {
  return Math.abs(
    points.reduce((sum, [x, y], i) => {
      const [nextX, nextY] = points[(i + 1) % points.length]!;
      return sum + x * nextY - nextX * y;
    }, 0) / 2,
  );
}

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
  })
  .superRefine((plan, context) => {
    const problem = (message: string) => context.addIssue({ code: 'custom', message });
    const [width, height] = plan.size;
    const checkInside = (points: Point[], what: string) => {
      if (points.some(([x, y]) => x > width || y > height)) problem(`${what} goes outside the floor`);
    };
    plan.walls.forEach((points, i) => checkInside(points, `Wall ${i + 1}`));
    plan.doors.forEach((points, i) => checkInside(points, `Door ${i + 1}`));

    const check = (places: PlannedPlace[], parent: string) => {
      const names = new Set<string>();
      for (const place of places) {
        const key = normalise(place.name);
        if (names.has(key)) problem(`${parent} has two places called ${place.name}`);
        names.add(key);
        if (place.shape) {
          checkInside(place.shape, place.name);
          if (area(place.shape) === 0) problem(`${place.name} has no area`);
        }
        check(place.places, place.name);
      }
    };
    check(plan.places, plan.name);
  });

export type FloorPlan = z.infer<typeof floorPlan>;
