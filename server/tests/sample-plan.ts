import type { Point } from '../../shared/floor-plan.ts';

const box = (x: number, y: number, width: number, height: number): Point[] => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height],
];

/** An invented floor. Real plans never go into the repository. */
export const samplePlan = () => ({
  kind: 'level',
  name: 'Floor 1',
  size: [1000, 800],
  walls: [[...box(0, 0, 1000, 800), [0, 0]], [[600, 0], [600, 500], [0, 500]], [[600, 500], [1000, 500]]],
  doors: [[[600, 200], [600, 290]], [[250, 500], [340, 500]], [[750, 500], [840, 500]]],
  places: [
    {
      name: 'Kitchen',
      kind: 'room',
      shape: box(0, 0, 600, 500),
      places: [
        { name: 'Cupboard', kind: 'furniture', shape: box(20, 20, 220, 60), places: [{ name: 'Drawer 1', kind: 'compartment' }] },
        { name: 'Fridge', kind: 'furniture', shape: box(510, 20, 70, 70) },
      ],
    },
    { name: 'Bathroom', kind: 'room', shape: box(600, 0, 400, 500) },
    { name: 'Living room', kind: 'room', shape: box(0, 500, 1000, 300) },
  ] as any[],
});
