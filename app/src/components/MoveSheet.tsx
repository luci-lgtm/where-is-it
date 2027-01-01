import { useState, type FormEvent } from 'react';
import type { Snapshot } from '../../../shared/actions.ts';
import { run } from '../data/store.ts';
import { PlaceSelect } from './PlaceSelect.tsx';
import { Sheet } from './Sheet.tsx';

export function MoveSheet({ data, entryIds, onDone }: { data: Snapshot; entryIds: number[]; onDone: () => void }) {
  const [placeId, setPlaceId] = useState<number | ''>('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await run([{ type: 'stock.move', entry_ids: entryIds, place_id: placeId }]);
      onDone();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Nothing was moved');
    }
  }

  return (
    <Sheet title={`Move ${entryIds.length} ${entryIds.length === 1 ? 'item' : 'items'}`} onClose={onDone}>
      <form onSubmit={submit}>
        <label>
          To
          <PlaceSelect places={data.places} value={placeId} onChange={setPlaceId} />
        </label>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <button className="primary">Move</button>
      </form>
    </Sheet>
  );
}
