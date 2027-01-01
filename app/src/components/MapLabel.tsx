// Drawing shared by the app's map and the layout page.
import type { Point } from '../../../shared/floor-plan.ts';
import { boxOf, labelSpot } from '../data/map.ts';

const LETTER_WIDTH = 0.58; // of the font size, on average

export const path = (points: Point[]) => points.map(([x, y]) => `${x},${y}`).join(' ');

/** The label size of a room on a floor of this size. Furniture uses a smaller one. */
export const labelSize = ([width, height]: Point) => Math.max(width, height * 0.8) / 22;
export const FURNITURE_LABEL = 0.7;

export function MapLabel({ name, points, size }: { name: string; points: Point[]; size: number }) {
  const { at, width } = labelSpot(points);
  const fits = (text: string) => (width * 0.9) / (text.length * LETTER_WIDTH);
  const words = name.split(' ');
  const lines = fits(name) < size && words.length > 1 ? words : [name];
  const font = Math.min(size, boxOf(points).height / (lines.length * 1.3), ...lines.map(fits));
  if (font < size * 0.5) return null; // too small to read
  return (
    <text fontSize={font} textAnchor="middle" aria-hidden="true">
      {lines.map((line, i) => (
        <tspan key={i} x={at[0]} y={at[1] + font * (0.35 + 1.15 * (i - (lines.length - 1) / 2))}>
          {line}
        </tspan>
      ))}
    </text>
  );
}
