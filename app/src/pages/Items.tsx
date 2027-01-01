import { useState } from 'react';
import type { Snapshot } from '../../../shared/actions.ts';
import type { ItemTarget } from '../components/ItemForm.tsx';
import { ItemText } from '../components/ItemRow.tsx';
import { MoveSheet } from '../components/MoveSheet.tsx';
import { Quantity } from '../components/Quantity.tsx';
import { placePath } from '../data/store.ts';

export function Items({ data, onOpen }: { data: Snapshot; onOpen: (target: ItemTarget) => void }) {
  const [tag, setTag] = useState<number | null>(null);
  const [selected, setSelected] = useState<number[] | null>(null);
  const [moving, setMoving] = useState(false);

  const products = data.products.filter((p) => tag === null || p.tag_ids.includes(tag));
  const toggle = (id: number) =>
    setSelected((list) => (list!.includes(id) ? list!.filter((i) => i !== id) : [...list!, id]));
  // Entries can vanish while selected.
  const chosen = (selected ?? []).filter((id) => data.stock.some((s) => s.id === id));

  return (
    <>
      {data.tags.length > 0 && (
        <div className="chips wide" role="group" aria-label="Filter by tag">
          {data.tags.map((t) => (
            <button key={t.id} aria-pressed={tag === t.id} onClick={() => setTag(tag === t.id ? null : t.id)}>
              {t.name}
            </button>
          ))}
        </div>
      )}
      {data.stock.length > 0 && (
        <div className="toolbar wide">
          <button onClick={() => setSelected(selected ? null : [])}>{selected ? 'Cancel' : 'Select'}</button>
          {selected && (
            <button className="primary" disabled={!chosen.length} onClick={() => setMoving(true)}>
              Move {chosen.length || ''}
            </button>
          )}
        </div>
      )}
      {products.length === 0 && (
        <section className="card wide">
          <h2>No items yet</h2>
          <p>Tap + to add the first one.</p>
        </section>
      )}
      <ul className="list wide">
        {products.flatMap((product) => {
          const entries = data.stock.filter((s) => s.product_id === product.id);
          if (!entries.length) {
            return (
              <li key={`p${product.id}`} className="with-quantity">
                <button className="row" disabled={selected !== null} onClick={() => onOpen({ productId: product.id })}>
                  <ItemText product={product} />
                </button>
                {!selected && <Quantity product={product} />}
              </li>
            );
          }
          return entries.map((entry) => (
            <li key={entry.id} className="with-quantity">
              {selected ? (
                <label className="row">
                  <input type="checkbox" checked={chosen.includes(entry.id)} onChange={() => toggle(entry.id)} />
                  <ItemText product={product} entry={entry} path={placePath(data.places, entry.place_id)} />
                </label>
              ) : (
                <button className="row" onClick={() => onOpen({ entryId: entry.id })}>
                  <ItemText product={product} entry={entry} path={placePath(data.places, entry.place_id)} />
                </button>
              )}
              {!selected && <Quantity product={product} entry={entry} />}
            </li>
          ));
        })}
      </ul>
      {moving && <MoveSheet data={data} entryIds={chosen} onDone={() => (setMoving(false), setSelected(null))} />}
    </>
  );
}
