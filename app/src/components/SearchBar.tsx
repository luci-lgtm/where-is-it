import { useState } from 'react';
import type { Snapshot } from '../../../shared/actions.ts';
import { placePath, useSearch } from '../data/store.ts';
import type { ItemTarget } from './ItemForm.tsx';
import { ItemText } from './ItemRow.tsx';

export function SearchBar({ data, onOpen }: { data: Snapshot; onOpen: (target: ItemTarget) => void }) {
  const [query, setQuery] = useState('');
  const search = useSearch(data);
  const found = query.trim()
    ? search(query)
        .slice(0, 20)
        .flatMap((id) => data.products.filter((p) => p.id === id))
    : [];

  return (
    <div className="search">
      <input
        type="search"
        placeholder="Where is…"
        aria-label="Search items"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() && (
        <ul className="list results">
          {found.length === 0 && <li className="empty">Nothing called “{query}”.</li>}
          {found.flatMap((product) => {
            const entries = data.stock.filter((s) => s.product_id === product.id);
            if (!entries.length) {
              return (
                <li key={`p${product.id}`}>
                  <button className="row" onClick={() => (setQuery(''), onOpen({ productId: product.id }))}>
                    <ItemText product={product} />
                  </button>
                </li>
              );
            }
            // Each place gets its own line.
            return entries.map((entry) => (
              <li key={entry.id}>
                <a className="row" href={`#/place/${entry.place_id}?item=${entry.id}`} onClick={() => setQuery('')}>
                  <ItemText product={product} entry={entry} path={placePath(data.places, entry.place_id)} />
                </a>
              </li>
            ));
          })}
        </ul>
      )}
    </div>
  );
}
