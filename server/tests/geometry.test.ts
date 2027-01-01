import { describe, expect, it } from 'vitest';
import type { Point } from '../../shared/floor-plan.ts';
import {
  cornersOf,
  crosses,
  move,
  rectOf,
  resize,
  roomUnder,
  setSize,
  snap,
  snapPoint,
  turn,
} from '../../shared/geometry.ts';

const floor: Point = [1000, 800];
const box = (x: number, y: number, width: number, height: number): Point[] => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height],
];

describe('rectangles', () => {
  it('are read from their corners and drawn back, rounded to millimetres', () => {
    const rect = { x: 300, y: 200, width: 120, depth: 60, angle: 30 };
    const corners = cornersOf(rect);
    expect(corners.flat().every((n) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-9)).toBe(true);
    const read = rectOf(corners)!;
    for (const key of ['x', 'y', 'width', 'depth', 'angle'] as const) expect(read[key]).toBeCloseTo(rect[key], 0);
  });

  it('are read whichever way round the corners go', () => {
    expect(rectOf([...box(0, 0, 80, 60)].reverse())).toMatchObject({ x: 40, y: 30 });
    expect(cornersOf(rectOf([...box(0, 0, 80, 60)].reverse())!).toSorted()).toEqual(box(0, 0, 80, 60).toSorted());
  });

  it('are told apart from other shapes', () => {
    expect(rectOf([[0, 0], [100, 0], [100, 50]])).toBeNull();
    expect(rectOf([[0, 0], [100, 0], [80, 50], [0, 50]])).toBeNull();
    expect(rectOf([[0, 0], [100, 0], [130, 50], [30, 50]])).toBeNull();
  });
});

describe('changing a shape', () => {
  it('moves it, never past the edge of the floor', () => {
    expect(move(box(10, 10, 80, 60), 5, 7, floor)).toEqual(box(15, 17, 80, 60));
    expect(move(box(10, 10, 80, 60), -50, 5000, floor)).toEqual(box(0, 740, 80, 60));
    const triangle: Point[] = [[0, 0], [100, 0], [100, 50]];
    expect(move(triangle, 10, 0, floor)).toEqual([[10, 0], [110, 0], [110, 50]]);
  });

  it('resizes from a corner while the opposite one stays, also at an angle', () => {
    expect(resize(box(100, 100, 80, 60), 2, [220, 200], floor)).toEqual(box(100, 100, 120, 100));
    expect(resize(box(100, 100, 80, 60), 0, [120, 130], floor)).toEqual(box(120, 130, 60, 30));

    const turned = cornersOf({ x: 300, y: 300, width: 100, depth: 40, angle: 90 });
    const [anchorX, anchorY] = turned[0]!;
    const bigger = resize(turned, 2, [anchorX - 70, anchorY + 150], floor);
    expect(bigger[0]).toEqual(turned[0]);
    expect(rectOf(bigger)).toMatchObject({ width: 150, depth: 70, angle: 90 });
  });

  it('keeps every side at least 5 cm', () => {
    expect(resize(box(100, 100, 80, 60), 2, [50, 50], floor)).toEqual(box(100, 100, 5, 5));
    expect(setSize(box(100, 100, 80, 60), 1, 30, floor)).toEqual(box(100, 100, 5, 30));
  });

  it('turns it around its middle and stays on the floor', () => {
    expect(rectOf(turn(box(100, 100, 100, 40), 90, floor))).toMatchObject({ x: 150, y: 120, angle: 90 });
    const atTheWall = turn(box(0, 0, 100, 40), 90, floor);
    expect(Math.min(...atTheWall.map(([, y]) => y))).toBe(0);
  });

  it('only moves what is not a rectangle', () => {
    const triangle: Point[] = [[0, 0], [100, 0], [100, 50]];
    expect(turn(triangle, 45, floor)).toBe(triangle);
    expect(resize(triangle, 0, [10, 10], floor)).toBe(triangle);
    expect(setSize(triangle, 10, 10, floor)).toBe(triangle);
  });
});

describe('snapping', () => {
  const wall: Point[] = [[0, 0], [600, 0], [600, 500]];

  it('pulls a shape against the walls, into a corner', () => {
    expect(snap(box(515, 6, 80, 60), [wall], 10)).toEqual({ dx: 5, dy: -6 });
  });

  it('lines a shape up with other furniture', () => {
    const other = [...box(100, 100, 80, 60), [100, 100] as Point];
    expect(snap(box(185, 104, 80, 60), [other], 10)).toEqual({ dx: -5, dy: -4 });
  });

  it('works along a slanted wall', () => {
    const slanted: Point[] = [[0, 0], [300, 300]];
    const shape = cornersOf({ x: 100, y: 145, width: 80, depth: 40, angle: 45 });
    const { dx, dy } = snap(shape, [slanted], 15);
    const moved = rectOf(move(shape, dx, dy, floor))!;
    expect((moved.y - moved.x) / Math.SQRT2).toBeCloseTo(20, 0);
  });

  it('leaves what is far away, or only in line with a wall', () => {
    expect(snap(box(300, 200, 80, 60), [wall], 10)).toEqual({ dx: 0, dy: 0 });
    expect(snap(box(700, 6, 80, 60), [wall], 10)).toEqual({ dx: 0, dy: 0 });
  });

  it('pulls a single corner', () => {
    expect(snapPoint([594, 5], [wall], 10)).toEqual([600, 0]);
    expect(snapPoint([300, 200], [wall], 10)).toEqual([300, 200]);
  });
});

describe('the room under a shape', () => {
  const lShaped: Point[] = [[0, 0], [600, 0], [600, 200], [200, 200], [200, 600], [0, 600]];
  const inTheCorner = box(200, 200, 400, 400);

  it('is the one holding most of it, also when a room is L-shaped', () => {
    expect(roomUnder(box(20, 400, 60, 60), [inTheCorner, lShaped])).toBe(1);
    expect(roomUnder(box(300, 300, 60, 60), [lShaped, inTheCorner])).toBe(1);
    expect(roomUnder(box(150, 300, 200, 60), [lShaped, inTheCorner])).toBe(1);
    expect(roomUnder(box(700, 700, 60, 60), [lShaped, inTheCorner])).toBeUndefined();
  });

  it('is crossed when part of the shape is outside it', () => {
    expect(crosses(box(0, 0, 80, 60), lShaped)).toBe(false);
    expect(crosses(box(150, 140, 50, 400), lShaped)).toBe(false);
    expect(crosses(box(150, 300, 100, 60), lShaped)).toBe(true);
    expect(crosses(box(150, 150, 100, 100), lShaped)).toBe(true);
  });
});
