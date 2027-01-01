import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../../../shared/actions.ts';
import { HouseMap } from '../components/HouseMap.tsx';
import type { ItemTarget } from '../components/ItemForm.tsx';
import { ItemText } from '../components/ItemRow.tsx';
import { MoveSheet } from '../components/MoveSheet.tsx';
import { Quantity } from '../components/Quantity.tsx';
import type { PlaceTarget } from '../components/PlaceForm.tsx';
import { placeChain } from '../data/store.ts';

interface Props {
  data: Snapshot;
  placeId: number;
  highlight?: number;
  onOpen: (target: ItemTarget) => void;
  onPlace: (target: PlaceTarget) => void;
}

export function Place({ data, placeId, highlight, onOpen, onPlace }: Props) {
  const [moving, setMoving] = useState<number[] | null>(null);
  const found = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Braces matter: the call may return a value, which React would take for a cleanup.
    found.current?.scrollIntoView({ block: 'center' });
  }, [highlight, placeId]);

  const chain = placeChain(data.places, placeId);
  const place = chain.at(-1);
  if (!place) {
    return (
      <section className="card wide">
        <h2>This place is gone</h2>
        <a href="#/">Back home</a>
      </section>
    );
  }
  const children = data.places.filter((p) => p.parent_id === placeId);
  const entries = data.stock.filter((s) => s.place_id === placeId);

  return (
    <>
      <nav className="path wide" aria-label="Where this is">
        {chain.map((p) => (
          <a key={p.id} href={`#/place/${p.id}`} aria-current={p.id === placeId ? 'page' : undefined}>
            {p.name}
          </a>
        ))}
      </nav>
      <HouseMap places={data.places} level={chain[0]!} placeId={placeId} decorative />
      <div className="toolbar wide">
        <button className="primary" onClick={() => onOpen({ placeId })}>
          Add item here
        </button>
        <button onClick={() => onPlace({ parentId: placeId })}>Add place inside</button>
        <button onClick={() => onPlace({ editId: placeId })}>Edit</button>
        {entries.length > 0 && <button onClick={() => setMoving(entries.map((e) => e.id))}>Move contents</button>}
      </div>
      {!children.length && !entries.length && (
        <section className="card wide">
          <h2>Empty</h2>
          <p>Add the items kept here, or the drawers and shelves inside.</p>
        </section>
      )}
      {entries.length > 0 && (
        <ul className="list">
          {entries.map((entry) => {
            const product = data.products.find((p) => p.id === entry.product_id)!;
            return (
              <li key={entry.id} ref={entry.id === highlight ? found : undefined} className={entry.id === highlight ? 'with-quantity found' : 'with-quantity'}>
                <button className="row" onClick={() => onOpen({ entryId: entry.id })}>
                  <ItemText product={product} entry={entry} />
                </button>
                <Quantity product={product} entry={entry} />
              </li>
            );
          })}
        </ul>
      )}
      {children.length > 0 && (
        <ul className="list">
          {children.map((child) => (
            <li key={child.id}>
              <a className="row" href={`#/place/${child.id}`}>
                <strong>{child.name}</strong>
                <span aria-hidden="true">›</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {moving && <MoveSheet data={data} entryIds={moving} onDone={() => setMoving(null)} />}
    </>
  );
}
