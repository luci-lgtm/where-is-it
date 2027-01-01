import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { Place } from '../../../shared/actions.ts';
import { boxOf, drawingOf, litShape } from '../data/map.ts';
import { FURNITURE_LABEL, labelSize, MapLabel, path } from './MapLabel.tsx';

const MAX_ZOOM = 2.5;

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
  const font = labelSize([width, height]);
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
            <MapLabel name={place.name} points={points} size={place.kind === 'furniture' ? font * FURNITURE_LABEL : font} />
          </g>
        ))}
      </g>
    </svg>
  );
}
