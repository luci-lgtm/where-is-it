// The page: which floor, what to add, saving and undoing.
import { useEffect, useState } from 'react';
import { chooseSide, isOpen, type Undrawn } from '../../../shared/compare-plans.ts';
import type { PlaceType, Point } from '../../../shared/floor-plan.ts';
import { bounds, cornersOf, move } from '../../../shared/geometry.ts';
import { Conflicts } from './Conflicts.tsx';
import {
  drawUndrawn,
  editPlace,
  everything,
  find,
  followRoom,
  freeName,
  newKey,
  roomAt,
  rooms,
  types,
  useDrawing,
  type Floor,
  type Place,
} from './drawing.ts';
import { FloorCanvas, wholeFloor, type View } from './FloorCanvas.tsx';
import { describe, FurniturePanel } from './FurniturePanel.tsx';
import { UndrawnList } from './UndrawnList.tsx';

const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The room under a shape, or else the one nearest to it. */
function roomFor(floor: Floor, shape: Point[]): Place | undefined {
  const middle = (points: Point[]) => {
    const box = bounds(points);
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const [x, y] = middle(shape);
  const distance = (room: Place) => Math.hypot(middle(room.shape!)[0] - x, middle(room.shape!)[1] - y);
  return roomAt(floor, shape) ?? rooms(floor).toSorted((a, b) => distance(a) - distance(b))[0];
}

/** A copy that is a new place to the app, with new places inside. */
const copyOf = ({ id: _id, ...place }: Place): Place => ({ ...place, key: newKey(), places: place.places.map(copyOf) });

export function LayoutEditor() {
  const drawing = useDrawing();
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number>();
  const [views, setViews] = useState<(View | undefined)[]>([]);

  const floor = drawing.floors?.[index];
  const found = floor && find(floor, selected);
  const chosen = found?.place.kind === 'furniture' && found.place.shape ? found : undefined;
  const view = floor && (views[index] ?? wholeFloor(floor));
  const onView = (next: View) => setViews((all) => Object.assign([...all], { [index]: next }));
  const change = (edit: (floor: Floor) => Floor, step?: string) => drawing.change(index, edit, step);

  function add(type: PlaceType) {
    const { label, width, depth } = types[type];
    const key = newKey();
    change((current) => {
      const taken = new Set(
        everything(current.places)
          .filter(({ place }) => place.kind === 'furniture' && place.shape)
          .map(({ place }) => `${bounds(place.shape!).x},${bounds(place.shape!).y}`),
      );
      // In the middle of the view, and not exactly on top of another piece.
      let shape = move(cornersOf({ x: view!.x, y: view!.y, width, depth, angle: 0 }), 0, 0, current.size);
      for (let i = 0; i < 10 && taken.has(`${bounds(shape).x},${bounds(shape).y}`); i++) {
        shape = move(shape, 20, 20, current.size);
      }
      const room = roomFor(current, shape);
      if (!room) return current;
      return editPlace(current, room.key, (r) => ({
        ...r,
        places: [...r.places, { key, name: freeName(r.places, label), kind: 'furniture', type, shape, places: [] }],
      }));
    });
    setSelected(key);
  }

  /** Puts a place the app has onto this floor; a drawer goes wherever its furniture is drawn. */
  function draw(item: Undrawn) {
    const key = newKey();
    const current = floor!;
    const parent = everything(current.places).find(({ place }) => place.id === item.parent_id)?.place;
    let into: number | undefined;
    let shape: Point[] | undefined;
    if (item.kind === 'compartment') {
      into = drawing.floors!.flatMap((f) => everything(f.places)).find(({ place }) => place.id === item.parent_id)?.place.key;
    } else {
      // In the middle of its own room, or else of the view.
      const box = parent?.shape && bounds(parent.shape);
      const { width, depth } = types.cabinet;
      const [x, y] = box ? [box.x + box.width / 2, box.y + box.height / 2] : [view!.x, view!.y];
      shape = move(cornersOf({ x, y, width, depth, angle: 0 }), 0, 0, current.size);
      into = (parent ?? roomFor(current, shape))?.key;
    }
    if (into === undefined) return;
    const target = into;
    drawing.changeAll((floors) => drawUndrawn(floors, item, drawing.undrawn, { into: target, key, shape }));
    if (shape) setSelected(key);
  }

  function duplicate() {
    if (!chosen?.parents.length) return;
    const { place, parents } = chosen;
    const copy = copyOf(place);
    copy.shape = move(place.shape!, 20, 20, floor!.size);
    change((current) =>
      editPlace(current, parents.at(-1)!.key, (p) => ({
        ...p,
        places: [...p.places, { ...copy, name: freeName(p.places, place.name) }],
      })),
    );
    setSelected(copy.key);
  }

  function remove() {
    if (!chosen) return;
    change((current) => editPlace(current, chosen.place.key, () => null));
    setSelected(undefined);
  }

  useEffect(() => {
    function press(event: KeyboardEvent) {
      if ((event.target as Element).closest('input, select, textarea')) return;
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() !== 'z') return;
        event.preventDefault();
        if (event.shiftKey) drawing.redo();
        else drawing.undo();
      } else if (chosen && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault();
        remove();
      } else if (chosen && ARROWS[event.key]) {
        event.preventDefault();
        const far = event.shiftKey ? 10 : 1;
        const [x, y] = ARROWS[event.key]!;
        const { key, shape } = chosen.place;
        change((current) => {
          const moved = editPlace(current, key, (p) => ({ ...p, shape: move(p.shape!, x * far, y * far, current.size) }));
          return followRoom(moved, key, shape!);
        });
      }
    }
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });

  useEffect(() => {
    if (!drawing.dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [drawing.dirty]);

  if (!floor) {
    return (
      <main className="layout">
        <h1>House layout</h1>
        <p className={drawing.error ? 'notice layout-error' : 'loading'} role="status">
          {drawing.error?.message ?? 'Opening the drawings…'}
        </p>
      </main>
    );
  }

  const { problems } = drawing;
  const own = chosen ? [...chosen.parents, chosen.place].map((p) => p.name).join(' › ') : undefined;
  const ofChosen = problems.filter(
    (p) => p.floor === floor.name && own !== undefined && (p.place === own || p.place.startsWith(`${own} › `)),
  );

  /** Goes to the furniture a problem is about. */
  function show(floorName: string, place: string) {
    const at = drawing.floors!.findIndex((f) => f.name === floorName);
    if (at < 0) return;
    const target = everything(drawing.floors![at]!.places)
      .filter(({ place: p }) => p.kind === 'furniture')
      .findLast(({ place: p, parents }) => {
        const path = [...parents, p].map((q) => q.name).join(' › ');
        return place === path || place.startsWith(`${path} › `);
      });
    setIndex(at);
    setSelected(target?.place.key);
  }

  return (
    <main className="layout">
      <header>
        <h1>House layout</h1>
        <div className="chips" role="group" aria-label="Floor">
          {drawing.floors!.map((f, i) => (
            <button
              key={f.name}
              aria-pressed={i === index}
              onClick={() => {
                setIndex(i);
                setSelected(undefined);
              }}
            >
              {f.name}
            </button>
          ))}
        </div>
        <div className="toolbar layout-actions">
          <button onClick={drawing.undo} disabled={!drawing.canUndo}>
            Undo
          </button>
          <button onClick={drawing.redo} disabled={!drawing.canRedo}>
            Redo
          </button>
          <span className="muted" role="status">
            {problems.length ? 'Fix the problems to save' : drawing.dirty ? 'Unsaved changes' : 'Saved'}
          </span>
          <button
            className="primary"
            onClick={drawing.save}
            disabled={!drawing.dirty || drawing.saving || problems.length > 0}
          >
            Save
          </button>
        </div>
      </header>

      {drawing.error && (
        <p className="notice layout-error" role="alert">
          {drawing.error.message}{' '}
          {drawing.error.code === 'changed_elsewhere' && <button onClick={() => location.reload()}>Reload</button>}
        </p>
      )}

      <div className="toolbar" role="group" aria-label="Add furniture">
        {(Object.keys(types) as PlaceType[]).map((type) => (
          <button key={type} onClick={() => add(type)} disabled={rooms(floor).length === 0}>
            + {types[type].label}
          </button>
        ))}
        <button className="layout-fit" onClick={() => onView(wholeFloor(floor))}>
          Whole floor
        </button>
      </div>

      <FloorCanvas
        key={index}
        floor={floor}
        selected={selected}
        view={view!}
        onView={onView}
        onSelect={setSelected}
        onChange={change}
      />

      <aside className="card" aria-label="Furniture">
        <Conflicts
          conflicts={drawing.conflicts.filter((conflict) => isOpen(drawing.floors!, conflict))}
          onChoose={(conflict, side) => drawing.changeAll((floors) => chooseSide(floors, conflict, side))}
        />
        {chosen ? (
          <FurniturePanel
            key={chosen.place.key}
            floor={floor}
            found={chosen}
            problems={ofChosen}
            onChange={change}
            onDuplicate={duplicate}
            onRemove={remove}
          />
        ) : (
          <>
            <h2>{floor.name}</h2>
            <p className="muted">
              Add furniture, or select a piece to change it. Arrow keys move it by 1 cm, with Shift by 10 cm. Hold Alt
              to drag without snapping. Scroll to zoom and drag the background to move around.
            </p>
            {problems.map((problem, i) => (
              <button key={i} className="row" onClick={() => show(problem.floor, problem.place)}>
                {problem.floor}: {describe(problem)}
              </button>
            ))}
            <UndrawnList floors={drawing.floors!} index={index} undrawn={drawing.undrawn} onDraw={draw} />
          </>
        )}
      </aside>
    </main>
  );
}
