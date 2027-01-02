import { useEffect, useState } from 'react';
import type { HistoryEntry, HistoryPage, Snapshot } from '../../../shared/actions.ts';
import { PlaceSelect } from '../components/PlaceSelect.tsx';
import { api } from '../data/api.ts';
import { undoChange } from '../data/store.ts';

const PAGE = 30;

const day = (at: string) => new Date(at).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
const time = (at: string) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function History({ data }: { data: Snapshot }) {
  const [person, setPerson] = useState('');
  const [product, setProduct] = useState('');
  const [place, setPlace] = useState<number | ''>('');
  const [shown, setShown] = useState(PAGE);
  const [history, setHistory] = useState<HistoryPage>();
  const [error, setError] = useState('');

  // Read again whenever anyone changes anything.
  useEffect(() => {
    let outdated = false;
    const filters = new URLSearchParams({ limit: String(shown) });
    if (person) filters.set('person', person);
    if (product) filters.set('product', product);
    if (place) filters.set('place', String(place));
    api<HistoryPage>(`/api/changes?${filters}`).then(
      (page) => !outdated && setHistory(page),
      (failure: Error) => !outdated && setError(failure.message),
    );
    return () => {
      outdated = true;
    };
  }, [person, product, place, shown, data.revision]);

  function undo(change: HistoryEntry) {
    if (!confirm(`Undo this change?\n${change.summary}`)) return;
    setError('');
    undoChange(change.id).catch((failure: Error) => setError(failure.message));
  }

  const changes = history?.changes ?? [];
  const days = [...new Set(changes.map((c) => day(c.at)))];
  const products = [...data.products].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <section className="card filters">
        <label>
          Person
          <select value={person} onChange={(e) => (setPerson(e.target.value), setShown(PAGE))}>
            <option value="">Everyone</option>
            {history?.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Item
          <select value={product} onChange={(e) => (setProduct(e.target.value), setShown(PAGE))}>
            <option value="">All items</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Place
          <PlaceSelect places={data.places} value={place} onChange={(id) => (setPlace(id), setShown(PAGE))} empty="Anywhere" />
        </label>
      </section>

      {error && (
        <p className="notice wide" role="alert">
          {error}
        </p>
      )}
      {history && changes.length === 0 && <p className="muted">Nothing here yet.</p>}
      {days.map((name) => (
        <section key={name}>
          <h2>{name}</h2>
          <ul className="list">
            {changes
              .filter((c) => day(c.at) === name)
              .map((change) => (
                <li key={change.id} className="row change">
                  <span className="item-text">
                    <strong className={change.undone ? 'undone' : undefined}>{change.summary}</strong>
                    <span className="muted">
                      {change.person_name} · {time(change.at)}
                      {change.undone && ' · undone'}
                    </span>
                    {change.source !== 'manual' && <span className="mark">{change.source === 'claude' ? 'Claude' : 'Assistant'}</span>}
                  </span>
                  {!change.undone && (
                    <button aria-label={`Undo: ${change.summary}`} onClick={() => undo(change)}>
                      Undo
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
      {history?.more && shown < 500 && (
        <button className="wide" onClick={() => setShown(Math.min(500, shown + PAGE))}>
          Show older
        </button>
      )}
    </>
  );
}
