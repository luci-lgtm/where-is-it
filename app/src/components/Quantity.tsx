import { useState } from 'react';
import type { Product, StockEntry } from '../../../shared/actions.ts';
import { formatQuantity, STEP } from '../../../shared/format.ts';
import { run } from '../data/store.ts';

/** One tap to use or put back. `entry` is absent when the product has run out. */
export function Quantity({ product, entry }: { product: Product; entry?: StockEntry }) {
  const [error, setError] = useState('');
  const step = STEP[product.unit];

  const save = (action: object) => {
    setError('');
    run([action]).catch((failure: Error) => setError(failure.message));
  };
  const more = () =>
    save(
      entry
        ? { type: 'stock.adjust', entry_id: entry.id, difference: step }
        : { type: 'stock.add', product_id: product.id, place_id: product.last_place_id, quantity: step },
    );

  // Nowhere to put it back: the item has to be added by hand.
  if (!entry && !product.last_place_id) return null;
  const amount = formatQuantity(step, product.unit);
  return (
    <span className="quantity">
      <button
        aria-label={`Use ${amount} of ${product.name}`}
        disabled={!entry}
        onClick={() => save({ type: 'stock.adjust', entry_id: entry!.id, difference: -step })}
      >
        −
      </button>
      <button aria-label={`Add ${amount} of ${product.name}`} onClick={more}>
        +
      </button>
      {error && <span className="notice" role="alert">{error}</span>}
    </span>
  );
}
