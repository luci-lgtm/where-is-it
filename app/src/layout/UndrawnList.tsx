// Storage places the app has that are on neither drawing. Drawing one keeps its id and name, so
// nothing is added twice.
import type { Undrawn } from '../../../shared/compare-plans.ts';
import { everything, type Floor } from './drawing.ts';

interface Props {
  floors: Floor[];
  /** The floor being looked at. */
  index: number;
  undrawn: Undrawn[];
  onDraw: (item: Undrawn) => void;
}

export function UndrawnList({ floors, index, undrawn, onDraw }: Props) {
  const drawn = new Map(
    floors.flatMap((floor) =>
      everything(floor.places).flatMap(({ place }) => (place.id === undefined ? [] : [[place.id, place.name] as const])),
    ),
  );
  // Furniture can be drawn unless it is inside something that is not; a drawer needs its furniture.
  const missing = new Set(undrawn.filter((item) => !drawn.has(item.id)).map((item) => item.id));
  const open = undrawn.filter(
    (item) => missing.has(item.id) && (item.kind === 'furniture' ? !missing.has(item.parent_id) : drawn.has(item.parent_id)),
  );
  if (!open.length) return null;

  return (
    <section className="layout-undrawn" aria-label="Not drawn yet">
      <h2>Not drawn yet</h2>
      <ul className="list">
        {open.map((item) => {
          const parent = drawn.get(item.parent_id);
          return (
            <li key={item.id}>
              <button onClick={() => onDraw(item)}>
                {item.kind === 'furniture' ? 'Draw' : 'Add'} {item.name}
              </button>
              <p className="muted">
                {parent ? `In ${parent}, ` : ''}
                {floors[item.floor]?.name}
                {item.kind === 'furniture' && item.floor !== index && `. Drawing it here moves it to ${floors[index]!.name}.`}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
