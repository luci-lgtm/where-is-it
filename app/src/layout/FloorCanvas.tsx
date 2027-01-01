// One floor seen from above. Only furniture can be selected and changed; walls, doors and rooms
// are a backdrop.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Point } from '../../../shared/floor-plan.ts';
import { cornersOf, move, rectOf, resize, snap, snapPoint, turn } from '../../../shared/geometry.ts';
import { FURNITURE_LABEL, labelSize, MapLabel, path } from '../components/MapLabel.tsx';
import { editPlace, everything, find, followRoom, type Floor } from './drawing.ts';

/** The middle of what is in view, and how far in. */
export interface View {
  x: number;
  y: number;
  zoom: number;
}

export const wholeFloor = ({ size }: Floor): View => ({ x: size[0] / 2, y: size[1] / 2, zoom: 1 });

const MAX_ZOOM = 12;
const SNAP = 8; // pixels
const DRAG_START = 3; // pixels, so that a click does not move anything
const TURN_STEP = 15; // degrees
const TURN_PULL = 4;

type Drag =
  | { kind: 'pan'; at: Point; view: View; unit: number }
  | { kind: 'move' | 'turn' | number; at: Point; key: number; shape: Point[]; step: string; moved: boolean };

interface Props {
  floor: Floor;
  selected: number | undefined;
  view: View;
  onView: (view: View) => void;
  onSelect: (key: number | undefined) => void;
  onChange: (edit: (floor: Floor) => Floor, step?: string) => void;
}

let gestures = 0;

export function FloorCanvas({ floor, selected, view, onView, onSelect, onChange }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag>(undefined);
  const [pixels, setPixels] = useState({ width: 800, height: 600 });

  const margin = Math.max(...floor.size) * 0.03;
  const width = (floor.size[0] + 2 * margin) / view.zoom;
  const height = (floor.size[1] + 2 * margin) / view.zoom;
  /** Centimetres in one pixel. */
  const unit = Math.max(width / pixels.width, height / pixels.height);

  /** From the screen to centimetres. */
  function toFloor(x: number, y: number): Point {
    const point = new DOMPoint(x, y).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [point.x, point.y];
  }

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setPixels(entry!.contentRect));
    observer.observe(svg.current!);
    return () => observer.disconnect();
  }, []);

  // Not through React, whose wheel listener cannot stop the page from scrolling.
  useEffect(() => {
    const element = svg.current!;
    function zoomAt(event: WheelEvent) {
      event.preventDefault();
      const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom * Math.exp(-event.deltaY * 0.0015)));
      // What is under the pointer stays there.
      const [x, y] = toFloor(event.clientX, event.clientY);
      const ratio = view.zoom / zoom;
      onView({ x: x + (view.x - x) * ratio, y: y + (view.y - y) * ratio, zoom });
    }
    element.addEventListener('wheel', zoomAt, { passive: false });
    return () => element.removeEventListener('wheel', zoomAt);
  }, [view, onView]);

  function start(event: PointerEvent) {
    if (event.button !== 0) return;
    // Finishes a measurement being typed before the selection can change.
    (document.activeElement as HTMLElement | null)?.blur();
    event.preventDefault();
    svg.current!.setPointerCapture(event.pointerId);
    const target = event.target as Element;
    const handle = target.closest<SVGElement>('[data-handle]')?.dataset.handle;
    const pressed = target.closest<SVGElement>('[data-key]')?.dataset.key;
    const key = handle ? selected : pressed ? Number(pressed) : undefined;
    const shape = key === undefined ? undefined : find(floor, key)?.place.shape;
    onSelect(key);
    if (key === undefined || !shape) {
      drag.current = { kind: 'pan', at: [event.clientX, event.clientY], view, unit };
      return;
    }
    const kind = handle === undefined ? 'move' : handle === 'turn' ? 'turn' : Number(handle);
    drag.current = {
      kind,
      at: [event.clientX, event.clientY],
      key,
      shape,
      step: `drag-${++gestures}`,
      moved: false,
    };
  }

  function during(event: PointerEvent) {
    const from = drag.current;
    if (!from) return;
    const [dx, dy] = [event.clientX - from.at[0], event.clientY - from.at[1]];
    if (from.kind === 'pan') {
      onView({ ...from.view, x: from.view.x - dx * from.unit, y: from.view.y - dy * from.unit });
      return;
    }
    if (!from.moved && Math.hypot(dx, dy) < DRAG_START) return;
    from.moved = true;

    const pointer = toFloor(event.clientX, event.clientY);
    const pressed = toFloor(...from.at);
    const inside = new Set(everything([find(floor, from.key)!.place]).map(({ place }) => place.key));
    const lines = [
      ...floor.walls,
      ...everything(floor.places)
        .filter(({ place }) => place.kind === 'furniture' && place.shape && !inside.has(place.key))
        .map(({ place }) => [...place.shape!, place.shape![0]!]),
    ];
    // Holding Alt places freely.
    const tolerance = event.altKey ? 0 : SNAP * unit;
    let shape: Point[];
    if (from.kind === 'move') {
      const moved = move(from.shape, pointer[0] - pressed[0], pointer[1] - pressed[1], floor.size);
      const pull = snap(moved, lines, tolerance);
      shape = move(moved, pull.dx, pull.dy, floor.size);
    } else if (from.kind === 'turn') {
      const { x, y } = rectOf(from.shape)!;
      let angle = (Math.atan2(pointer[1] - y, pointer[0] - x) * 180) / Math.PI + 90;
      const step = Math.round(angle / TURN_STEP) * TURN_STEP;
      if (!event.altKey && Math.abs(angle - step) <= TURN_PULL) angle = step;
      shape = turn(from.shape, angle, floor.size);
    } else {
      shape = resize(from.shape, from.kind, snapPoint(pointer, lines, tolerance), floor.size);
    }
    onChange(
      (current) =>
        editPlace(current, from.key, (place) =>
          JSON.stringify(place.shape) === JSON.stringify(shape) ? place : { ...place, shape },
        ),
      from.step,
    );
  }

  function end() {
    const from = drag.current;
    drag.current = undefined;
    if (from && from.kind !== 'pan' && from.moved) {
      onChange((current) => followRoom(current, from.key, from.shape), from.step);
    }
  }

  const font = labelSize(floor.size);
  const drawn = everything(floor.places)
    .filter(({ place }) => place.shape)
    .toSorted((a, b) => a.parents.length - b.parents.length);
  const chosen = drawn.find(({ place }) => place.key === selected)?.place.shape;
  const rect = chosen && rectOf(chosen);
  const corners = rect ? cornersOf(rect) : [];
  const knob: Point | undefined = rect
    ? (() => {
        const radians = (rect.angle * Math.PI) / 180;
        const out = rect.depth / 2 + 28 * unit;
        return [rect.x + Math.sin(radians) * out, rect.y - Math.cos(radians) * out];
      })()
    : undefined;

  return (
    <svg
      ref={svg}
      className="map layout-canvas"
      viewBox={`${view.x - width / 2} ${view.y - height / 2} ${width} ${height}`}
      role="group"
      aria-label={`Plan of ${floor.name}`}
      onPointerDown={start}
      onPointerMove={during}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {drawn.map(({ place }) =>
        place.kind === 'furniture' ? (
          <g
            key={place.key}
            data-key={place.key}
            className={`map-furniture${place.key === selected ? ' selected' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={place.name}
            aria-pressed={place.key === selected}
            onFocus={() => onSelect(place.key)}
          >
            <polygon points={path(place.shape!)} />
          </g>
        ) : (
          <g key={place.key} className={`map-${place.kind}`}>
            <polygon points={path(place.shape!)} />
          </g>
        ),
      )}
      {floor.walls.map((wall, i) => (
        <polyline key={i} className="map-wall" points={path(wall)} />
      ))}
      {floor.doors.map((door, i) => (
        <polyline key={i} className="map-door" points={path(door)} />
      ))}
      {drawn.map(({ place }) => (
        <g key={place.key} className="map-label">
          <MapLabel
            name={place.name}
            points={place.shape!}
            // Small pieces get their names when zoomed in.
            size={place.kind === 'furniture' ? (font * FURNITURE_LABEL) / Math.min(view.zoom, 3) : font}
          />
        </g>
      ))}
      {knob && (
        <g className="handles" aria-hidden="true">
          <polygon className="outline" points={path(corners)} />
          <line x1={(corners[0]![0] + corners[1]![0]) / 2} y1={(corners[0]![1] + corners[1]![1]) / 2} x2={knob[0]} y2={knob[1]} />
          <circle data-handle="turn" className="turn" cx={knob[0]} cy={knob[1]} r={7 * unit} />
          {corners.map(([x, y], i) => (
            <rect key={i} data-handle={i} x={x - 6 * unit} y={y - 6 * unit} width={12 * unit} height={12 * unit} />
          ))}
        </g>
      )}
    </svg>
  );
}
