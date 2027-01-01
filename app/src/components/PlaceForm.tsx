import { useState, type FormEvent } from 'react';
import type { PlaceKind, Snapshot } from '../../../shared/actions.ts';
import { run } from '../data/store.ts';
import { PlaceSelect } from './PlaceSelect.tsx';
import { Sheet } from './Sheet.tsx';

/** Either a place to change, or where to add a new one (`null` is a floor or the cabin). */
export type PlaceTarget = { editId: number } | { parentId: number | null };

const LABELS: Record<PlaceKind, string> = {
  level: 'Floor',
  cabin: 'Cabin',
  room: 'Room',
  furniture: 'Furniture',
  compartment: 'Drawer or shelf',
};

export function PlaceForm({ data, target, onClose }: { data: Snapshot; target: PlaceTarget; onClose: () => void }) {
  const [place] = useState(() => ('editId' in target ? data.places.find((p) => p.id === target.editId) : undefined));
  const [parent] = useState(() => data.places.find((p) => 'parentId' in target && p.id === target.parentId));
  const top = place ? place.parent_id === null : !parent;
  const kinds: PlaceKind[] = top ? ['level', 'cabin'] : ['room', 'furniture', 'compartment'];
  const [kind, setKind] = useState<PlaceKind>(
    top ? 'level' : parent?.kind === 'room' ? 'furniture' : parent?.kind === 'furniture' ? 'compartment' : 'room',
  );
  const [name, setName] = useState(place?.name ?? '');
  const [parentId, setParentId] = useState<number | ''>(place?.parent_id ?? '');
  const [error, setError] = useState('');

  async function save(action: object, then?: () => void) {
    setError('');
    try {
      await run([action]);
      onClose();
      then?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'It was not saved');
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(
      place
        ? { type: 'place.update', id: place.id, name, ...(top ? {} : { parent_id: parentId }) }
        : { type: 'place.create', kind, name, parent_id: parent?.id ?? null },
    );
  }

  const title = place ? `Edit ${place.name}` : parent ? `Add inside ${parent.name}` : 'Add a floor or cabin';
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Name
          <input required maxLength={100} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {!place && (
          <label>
            Kind
            <select value={kind} onChange={(e) => setKind(e.target.value as PlaceKind)}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        )}
        {place && !top && (
          <label>
            Inside
            <PlaceSelect places={data.places} value={parentId} onChange={setParentId} exclude={place.id} />
          </label>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <button className="primary">Save</button>
        {place && (
          <button
            type="button"
            className="danger"
            onClick={() =>
              void save({ type: 'place.delete', id: place.id }, () => {
                location.hash = place.parent_id ? `/place/${place.parent_id}` : '/';
              })
            }
          >
            Delete place
          </button>
        )}
      </form>
    </Sheet>
  );
}
