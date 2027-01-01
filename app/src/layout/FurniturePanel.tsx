// Everything about the selected piece of furniture that can be typed.
import { useState } from 'react';
import type { PlanProblem } from '../../../shared/floor-plan.ts';
import { bounds, crosses, move, rectOf, setSize, turn } from '../../../shared/geometry.ts';
import {
  editPlace,
  followRoom,
  freeName,
  moveToRoom,
  newKey,
  roomAt,
  rooms,
  type Floor,
  type Found,
  type Place,
} from './drawing.ts';

/** A problem in the owner's words. */
export function describe({ place, reason }: PlanProblem) {
  const text = reason.startsWith('name:') ? 'needs a name of 1 to 100 characters' : reason;
  return place ? `${place.split(' › ').at(-1) || 'A place'} ${text}` : text;
}

const tenth = (value: number) => Math.round(value * 10) / 10;

/** Takes effect on Enter or on leaving the field, so that half-typed numbers change nothing. */
function Measure({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [typed, setTyped] = useState<string>();
  function commit() {
    const number = Number(typed);
    if (typed?.trim() && Number.isFinite(number) && number !== tenth(value)) onChange(number);
    setTyped(undefined);
  }
  return (
    <label>
      {label}
      <input
        type="number"
        step="any"
        value={typed ?? tenth(value)}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && commit()}
      />
    </label>
  );
}

interface Props {
  floor: Floor;
  found: Found;
  problems: PlanProblem[];
  onChange: (edit: (floor: Floor) => Floor, step?: string) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

export function FurniturePanel({ floor, found, problems, onChange, onDuplicate, onRemove }: Props) {
  const { place, parents } = found;
  const parent = parents.at(-1);
  /** Furniture inside other furniture keeps its parent. */
  const room = parents.length === 1 ? parent : undefined;
  const shape = place.shape!;
  const box = bounds(shape);
  const rect = rectOf(shape);
  const suggested = room && roomAt(floor, shape);
  const contents = place.places.filter((p) => p.kind === 'compartment');
  // Typing a name is one step to undo, until the field is left.
  const [typing, setTyping] = useState(0);

  const edit = (key: number, change: (place: Place) => Place | null, step?: string) =>
    onChange((current) => editPlace(current, key, change), step);

  function reshape(next: typeof shape) {
    onChange((current) =>
      followRoom(editPlace(current, place.key, (p) => ({ ...p, shape: next })), place.key, shape),
    );
  }

  const add = (what: 'Drawer' | 'Shelf') =>
    edit(place.key, (p) => ({
      ...p,
      places: [
        ...p.places,
        { key: newKey(), name: freeName(p.places, `${what} 1`), kind: 'compartment', places: [] },
      ],
    }));

  const nameField = (named: Place, label: string) => (
    <input
      aria-label={label}
      value={named.name}
      maxLength={100}
      onBlur={() => setTyping(typing + 1)}
      onChange={(event) => edit(named.key, (p) => ({ ...p, name: event.target.value }), `name-${named.key}-${typing}`)}
    />
  );

  return (
    <div className="layout-fields">
      <h2>{place.name || 'Furniture'}</h2>
      {room?.shape && crosses(shape, room.shape) && <p className="notice">Crosses the edge of {room.name}.</p>}
      <label>
        Name
        {nameField(place, 'Name')}
      </label>
      {problems.map((problem, i) => (
        <p key={i} className="notice" role="alert">
          {describe(problem)}
        </p>
      ))}
      {room ? (
        <label>
          Room
          <select
            aria-label="Room"
            value={room.key}
            onChange={(event) => onChange((current) => moveToRoom(current, place.key, Number(event.target.value)))}
          >
            {rooms(floor).map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="muted">{parent ? `Inside ${parent.name}` : 'Not inside a room'}</p>
      )}
      {suggested && suggested.key !== room!.key && (
        <button onClick={() => onChange((current) => moveToRoom(current, place.key, suggested.key))}>
          It is drawn in {suggested.name}: move it there
        </button>
      )}
      <div className="layout-measures">
        {rect ? (
          <>
            <Measure key={`w${place.key}`} label="Width (cm)" value={rect.width} onChange={(w) => reshape(setSize(shape, w, rect.depth, floor.size))} />
            <Measure key={`d${place.key}`} label="Depth (cm)" value={rect.depth} onChange={(d) => reshape(setSize(shape, rect.width, d, floor.size))} />
            <Measure key={`a${place.key}`} label="Angle (°)" value={rect.angle} onChange={(a) => reshape(turn(shape, a, floor.size))} />
            <span />
          </>
        ) : null}
        <Measure key={`x${place.key}`} label="From left (cm)" value={box.x} onChange={(x) => reshape(move(shape, x - box.x, 0, floor.size))} />
        <Measure key={`y${place.key}`} label="From top (cm)" value={box.y} onChange={(y) => reshape(move(shape, 0, y - box.y, floor.size))} />
      </div>
      {!rect && <p className="muted">This shape is not a rectangle, so it can only be moved and renamed.</p>}

      <h3>Drawers and shelves</h3>
      <ul className="list">
        {contents.map((inside, i) => (
          <li key={inside.key} className="layout-inside">
            {nameField(inside, `Name of drawer or shelf ${i + 1}`)}
            <button aria-label={`Remove ${inside.name}`} onClick={() => edit(inside.key, () => null)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="toolbar">
        <button onClick={() => add('Drawer')}>Add drawer</button>
        <button onClick={() => add('Shelf')}>Add shelf</button>
      </div>

      <div className="toolbar">
        <button onClick={onDuplicate}>Duplicate</button>
        <button className="danger" onClick={onRemove}>
          Remove
        </button>
      </div>
    </div>
  );
}
