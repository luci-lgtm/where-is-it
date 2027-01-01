import type { Place } from '../../../shared/actions.ts';
import type { Plan, Point } from '../../../shared/floor-plan.ts';
import { placeChain } from './store.ts';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Drawing {
  plan: Plan;
  /** Everything with a shape, outer things first so that inner ones stay on top. */
  shapes: { place: Place; points: Point[] }[];
}

export function boxOf(points: Point[]): Box {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

const rectangle = ({ x, y, width, height }: Box): Point[] => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height],
];

/** A level without a plan: what is directly inside it, as equal rectangles. */
function simpleDrawing(level: Place, children: Place[]): Drawing {
  const cells = children.length ? children : [level];
  const columns = cells.length === 1 ? 1 : 2;
  const [width, height, gap] = [480, 260, 20];
  const size: Point = [columns * (width + gap) + gap, Math.ceil(cells.length / columns) * (height + gap) + gap];
  const shapes = cells.map((place, i) => {
    const x = gap + (i % columns) * (width + gap);
    const y = gap + Math.floor(i / columns) * (height + gap);
    // The last one fills its row.
    const alone = i === cells.length - 1 && i % columns === 0;
    return { place, points: rectangle({ x, y, width: alone ? size[0] - 2 * gap : width, height }) };
  });
  return { plan: { size, walls: [], doors: [] }, shapes };
}

export function drawingOf(places: Place[], level: Place): Drawing {
  if (!level.plan) return simpleDrawing(level, places.filter((p) => p.parent_id === level.id));
  const shapes = places
    .filter((p) => p.shape)
    .map((place) => ({ place, points: place.shape!, chain: placeChain(places, place.id) }))
    .filter(({ chain }) => chain[0]?.id === level.id)
    .sort((a, b) => a.chain.length - b.chain.length);
  return { plan: level.plan, shapes };
}

/** What to light up for a place: itself, or the nearest thing around it that is drawn. */
export function litShape(places: Place[], placeId: number, { shapes }: Drawing) {
  for (const place of placeChain(places, placeId).reverse()) {
    const shape = shapes.find((s) => s.place.id === place.id);
    if (shape) return shape;
  }
  return undefined;
}

/** Where a label fits: near the middle, or in the widest part of an L-shaped room. */
export function labelSpot(points: Point[]): { at: Point; width: number } {
  const box = boxOf(points);
  let best = { at: [box.x + box.width / 2, box.y + box.height / 2] as Point, width: 0 };
  // Lines across the shape, from the middle outwards.
  for (const part of [0.5, 0.42, 0.58, 0.33, 0.67, 0.25, 0.75, 0.17, 0.83]) {
    const y = box.y + box.height * part;
    const crossings = points
      .flatMap(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length]!;
        return ay > y !== by > y ? [((bx - ax) * (y - ay)) / (by - ay) + ax] : [];
      })
      .sort((a, b) => a - b);
    // Inside is between the first and second crossing, the third and fourth, and so on.
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const [from, to] = [crossings[i]!, crossings[i + 1]!];
      if (to - from > best.width * 1.15) best = { at: [(from + to) / 2, y], width: to - from };
    }
  }
  return best;
}
