import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { Place } from '../../../shared/actions.ts';
import type { Point } from '../../../shared/floor-plan.ts';
import { boxOf, drawingOf, labelSpot, litShape } from '../data/map.ts';

const MAX_ZOOM = 2.5;
const LETTER_WIDTH = 0.58; // of the font size, on average

const path = (points: Point[]) => points.map(([x, y]) => `${x},${y}`).join(' ');

function Label({ name, points, size }: { name: string; points: Point[]; size: number }) {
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

interface Props {
  places: Place[];
  level: Place;
  /** Lit up, and zoomed to. */
  placeId?: number;
  /** The page already lists these places as links. */
  decorative?: boolean;
}

export function HouseMap({ places, level, placeId, decorative }: Props) {
  const drawing = useMemo(() => drawingOf(places, level), [places, level]);
  const lit = placeId === undefined || placeId === level.id ? undefined : litShape(places, placeId, drawing);
  const [width, height] = drawing.plan.size;

  // Starts with the whole level in view, then moves to the lit place. Tapping that place again
  // switches between the two.
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setZoomed(true), 150);
    return () => clearTimeout(timer);
  }, []);

  function toggleZoom(event: MouseEvent) {
    event.preventDefault();
    setZoomed(!zoomed);
  }

  let zoom = 1;
  let [left, top] = [0, 0];
  if (lit && zoomed && level.plan) {
    const box = boxOf(lit.points);
    zoom = Math.max(1, Math.min(MAX_ZOOM, (width * 0.6) / box.width, (height * 0.6) / box.height));
    // Centred on the place, but never past the edge of the drawing.
    left = Math.min(Math.max(0, box.x + box.width / 2 - width / zoom / 2), width - width / zoom);
    top = Math.min(Math.max(0, box.y + box.height / 2 - height / zoom / 2), height - height / zoom);
  }
  const font = Math.max(width, height * 0.8) / 22;
  const margin = Math.max(width, height) * 0.01; // so that the outer walls are not cut in half

  return (
    <svg
      className="map wide"
      viewBox={`${-margin} ${-margin} ${width + 2 * margin} ${height + 2 * margin}`}
      role={decorative ? undefined : 'group'}
      aria-label={decorative ? undefined : `Map of ${level.name}`}
      aria-hidden={decorative}
    >
      <g className="map-view" style={{ transform: `scale(${zoom}) translate(${-left}px, ${-top}px)` }}>
        {drawing.shapes.map(({ place, points }) => (
          <a
            key={place.id}
            href={`#/place/${place.id}`}
            className={`map-${place.kind}${place === lit?.place ? ' lit' : ''}`}
            aria-label={place.name}
            onClick={place === lit?.place ? toggleZoom : undefined}
            tabIndex={decorative ? -1 : undefined}
          >
            <polygon points={path(points)} />
          </a>
        ))}
        {drawing.plan.walls.map((wall, i) => (
          <polyline key={i} className="map-wall" points={path(wall)} />
        ))}
        {drawing.plan.doors.map((door, i) => (
          <polyline key={i} className="map-door" points={path(door)} />
        ))}
        {drawing.shapes.map(({ place, points }) => (
          <g key={place.id} className={`map-label${place === lit?.place ? ' lit' : ''}`}>
            <Label name={place.name} points={points} size={place.kind === 'furniture' ? font * 0.7 : font} />
          </g>
        ))}
      </g>
    </svg>
  );
}
