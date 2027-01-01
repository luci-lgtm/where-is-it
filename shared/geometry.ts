// Moving, resizing, turning and snapping shapes on a floor, in centimetres from the top left corner.
// Angles are degrees, clockwise as seen on the screen.
import type { Point } from './floor-plan.ts';

export const SMALLEST_SIDE = 5;

/** A rectangle by its middle. Worked out from the corners, never stored. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  depth: number;
  angle: number;
}

/** Which way each corner lies from the middle, along the width and the depth. */
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

const round = (value: number) => Math.round(value * 10) / 10 + 0; // + 0 turns -0 into 0
const roundAll = (points: Point[]): Point[] => points.map(([x, y]) => [round(x), round(y)]);

const minus = ([x, y]: Point, [a, b]: Point): Point => [x - a, y - b];
const dot = ([x, y]: Point, [a, b]: Point) => x * a + y * b;
const cross = ([x, y]: Point, [a, b]: Point) => x * b - y * a;
const length = ([x, y]: Point) => Math.hypot(x, y);

/** The directions of the width and the depth. */
function axes(angle: number): [Point, Point] {
  const radians = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  return [[cos, sin], [-sin, cos]];
}

export function bounds(points: Point[]) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function cornersOf({ x, y, width, depth, angle }: Rect): Point[] {
  const [u, v] = axes(angle);
  return roundAll(
    CORNERS.map(([a, b]) => [
      x + (a * width * u[0] + b * depth * v[0]) / 2,
      y + (a * width * u[1] + b * depth * v[1]) / 2,
    ]),
  );
}

/** Null for anything that is not a rectangle. */
export function rectOf(points: Point[]): Rect | null {
  if (points.length !== 4) return null;
  let [a, b, c, d] = points as [Point, Point, Point, Point];
  if (cross(minus(b, a), minus(c, b)) < 0) [b, d] = [d, b];
  const close = (first: number, second: number) => Math.abs(first - second) <= 0.3; // rounding
  const width = length(minus(b, a));
  const depth = length(minus(c, b));
  const rectangle =
    close(length(minus(d, c)), width) &&
    close(length(minus(a, d)), depth) &&
    close(length(minus(c, a)), length(minus(d, b)));
  if (!rectangle || width === 0 || depth === 0) return null;
  return {
    x: (a[0] + c[0]) / 2,
    y: (a[1] + c[1]) / 2,
    width,
    depth,
    angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
  };
}

/** Moved by the given distance, but never past the edge of the floor. */
export function move(points: Point[], dx: number, dy: number, floor: Point): Point[] {
  const box = bounds(points);
  const within = (by: number, from: number, size: number, limit: number) =>
    Math.max(-from, Math.min(by, limit - from - size));
  const x = within(dx, box.x, box.width, floor[0]);
  const y = within(dy, box.y, box.height, floor[1]);
  return roundAll(points.map(([px, py]) => [px + x, py + y]));
}

/** One corner goes to `to` and the opposite one stays. Refused if that would leave the floor. */
export function resize(points: Point[], corner: number, to: Point, floor: Point): Point[] {
  const rect = rectOf(points);
  if (!rect) return points;
  const [u, v] = axes(rect.angle);
  const [a, b] = CORNERS[corner]!;
  const anchor = cornersOf(rect)[(corner + 2) % 4]!;
  const dragged = minus(to, anchor);
  const width = Math.max(SMALLEST_SIDE, dot(dragged, u) * a);
  const depth = Math.max(SMALLEST_SIDE, dot(dragged, v) * b);
  const resized = cornersOf({
    x: anchor[0] + (a * width * u[0] + b * depth * v[0]) / 2,
    y: anchor[1] + (a * width * u[1] + b * depth * v[1]) / 2,
    width,
    depth,
    angle: rect.angle,
  });
  const outside = resized.some(([x, y]) => x < 0 || y < 0 || x > floor[0] || y > floor[1]);
  return outside ? points : resized;
}

/** Typed measurements: the first corner stays where it is. */
export function setSize(points: Point[], width: number, depth: number, floor: Point): Point[] {
  const rect = rectOf(points);
  if (!rect) return points;
  const [u, v] = axes(rect.angle);
  const [x, y] = cornersOf(rect)[0]!;
  const w = Math.max(SMALLEST_SIDE, width);
  const d = Math.max(SMALLEST_SIDE, depth);
  const sized = cornersOf({
    x: x + (w * u[0] + d * v[0]) / 2,
    y: y + (w * u[1] + d * v[1]) / 2,
    width: w,
    depth: d,
    angle: rect.angle,
  });
  return move(sized, 0, 0, floor);
}

/** Turned to the given angle around its middle. */
export function turn(points: Point[], angle: number, floor: Point): Point[] {
  const rect = rectOf(points);
  return rect ? move(cornersOf({ ...rect, angle }), 0, 0, floor) : points;
}

/** A movement of `offset` along `normal` would line something up. */
interface Pull {
  normal: Point;
  offset: number;
}

/** The shortest pull, together with the shortest one in another direction. */
function combine(pulls: Pull[]) {
  const [first, ...rest] = pulls.toSorted((a, b) => Math.abs(a.offset) - Math.abs(b.offset));
  if (!first) return { dx: 0, dy: 0 };
  const second = rest.find((pull) => Math.abs(cross(first.normal, pull.normal)) > 0.3);
  const [a, b] = first.normal;
  if (!second) return { dx: first.offset * a, dy: first.offset * b };
  const [c, d] = second.normal;
  const det = a * d - b * c;
  return {
    dx: (first.offset * d - b * second.offset) / det,
    dy: (a * second.offset - first.offset * c) / det,
  };
}

const segments = (lines: Point[][]) =>
  lines.flatMap((line) =>
    line.slice(1).flatMap((end, i) => {
      const start = line[i]!;
      const size = length(minus(end, start));
      if (size === 0) return [];
      const along: Point = [(end[0] - start[0]) / size, (end[1] - start[1]) / size];
      return [{ start, size, along, normal: [-along[1], along[0]] as Point }];
    }),
  );

/** How far to move a shape so that its sides lie along nearby walls or furniture. */
export function snap(points: Point[], lines: Point[][], tolerance: number) {
  const pulls: Pull[] = [];
  const sides = segments([[...points, points[0]!]]);
  for (const line of segments(lines)) {
    for (const side of sides) {
      if (Math.abs(cross(side.along, line.along)) > 0.02) continue;
      const from = dot(minus(side.start, line.start), line.along);
      const to = from + side.size * dot(side.along, line.along);
      if (Math.max(from, to) < -tolerance || Math.min(from, to) > line.size + tolerance) continue;
      const offset = dot(minus(line.start, side.start), line.normal);
      if (Math.abs(offset) <= tolerance) pulls.push({ normal: line.normal, offset });
    }
  }
  return combine(pulls);
}

/** A dragged corner, pulled onto nearby walls or furniture. */
export function snapPoint(point: Point, lines: Point[][], tolerance: number): Point {
  const pulls: Pull[] = [];
  for (const line of segments(lines)) {
    const along = dot(minus(point, line.start), line.along);
    if (along < -tolerance || along > line.size + tolerance) continue;
    const offset = dot(minus(line.start, point), line.normal);
    if (Math.abs(offset) <= tolerance) pulls.push({ normal: line.normal, offset });
  }
  const { dx, dy } = combine(pulls);
  return roundAll([[point[0] + dx, point[1] + dy]])[0]!;
}

function inside([x, y]: Point, shape: Point[]) {
  let within = false;
  shape.forEach(([ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  });
  return within;
}

function onEdge(point: Point, shape: Point[]) {
  return segments([[...shape, shape[0]!]]).some(({ start, size, along }) => {
    const from = minus(point, start);
    const at = Math.max(0, Math.min(size, dot(from, along)));
    return length(minus(from, [along[0] * at, along[1] * at])) <= 0.5;
  });
}

/** The index of the room holding most of a shape. */
export function roomUnder(shape: Point[], rooms: Point[][]): number | undefined {
  const box = bounds(shape);
  const steps = 20;
  const samples: Point[] = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const point: Point = [box.x + (box.width * (i + 0.5)) / steps, box.y + (box.height * (j + 0.5)) / steps];
      if (inside(point, shape)) samples.push(point);
    }
  }
  const counts = rooms.map((room) => samples.filter((point) => inside(point, room)).length);
  const most = Math.max(0, ...counts);
  return most ? counts.indexOf(most) : undefined;
}

/** Whether part of a shape is outside the room. */
export function crosses(shape: Point[], room: Point[]) {
  const steps = 20;
  const outline = shape.flatMap(([ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length]!;
    return Array.from(
      { length: steps },
      (_, step): Point => [ax + ((bx - ax) * step) / steps, ay + ((by - ay) * step) / steps],
    );
  });
  return outline.some((point) => !inside(point, room) && !onEdge(point, room));
}
