import { useState, type FormEvent } from 'react';
import type { Product, ShoppingEntry, Snapshot, Unit } from '../../../shared/actions.ts';
import { formatQuantity, UNIT_LABELS } from '../../../shared/format.ts';
import { normalise } from '../../../shared/search.ts';
import { PlaceSelect } from '../components/PlaceSelect.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { ApiError } from '../data/api.ts';
import { run } from '../data/store.ts';

const toThousandths = (text: string) => Math.round(Number(text) * 1000);

function QuantityInput({ unit, value, onChange }: { unit: Unit; value: string; onChange: (v: string) => void }) {
  return (
    <label>
      Quantity ({UNIT_LABELS[unit]})
      <input required type="number" inputMode="decimal" step="0.001" min="0.001" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function useSave(onClose: () => void) {
  const [error, setError] = useState('');
  const save = (actions: object[]) => {
    setError('');
    run(actions).then(onClose, (failure: Error) => setError(failure.message));
  };
  const message = error && (
    <p className="notice" role="alert">
      {error}
    </p>
  );
  return { save, message };
}

/** Buying it: how much, and where it was put. Both are filled in already. */
function TickSheet({ data, entry, product, onClose }: { data: Snapshot; entry: ShoppingEntry; product: Product; onClose: () => void }) {
  const [amount, setAmount] = useState(String(entry.quantity / 1000));
  const [placeId, setPlaceId] = useState<number | ''>(product.last_place_id ?? '');
  const [expires, setExpires] = useState('');
  const { save, message } = useSave(onClose);

  function submit(event: FormEvent) {
    event.preventDefault();
    save([{ type: 'shopping.tick', id: entry.id, quantity: toThousandths(amount), place_id: placeId, expires_on: expires || null }]);
  }

  return (
    <Sheet title={`Bought ${product.name}`} onClose={onClose}>
      {data.places.length === 0 ? (
        <p>
          Add a floor first: <a href="#/settings" onClick={onClose}>go to places</a>.
        </p>
      ) : (
        <form onSubmit={submit}>
          <button className="primary">Put it in stock</button>
          <QuantityInput unit={product.unit} value={amount} onChange={setAmount} />
          <label>
            Place
            <PlaceSelect places={data.places} value={placeId} onChange={setPlaceId} />
          </label>
          {product.is_food === 1 && (
            <label>
              Expiry date
              <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
            </label>
          )}
          {message}
        </form>
      )}
    </Sheet>
  );
}

function EditSheet({ entry, product, onClose }: { entry: ShoppingEntry; product: Product; onClose: () => void }) {
  const [amount, setAmount] = useState(String(entry.quantity / 1000));
  const { save, message } = useSave(onClose);

  function submit(event: FormEvent) {
    event.preventDefault();
    save([{ type: 'shopping.update', id: entry.id, quantity: toThousandths(amount) }]);
  }

  return (
    <Sheet title={product.name} onClose={onClose}>
      <form onSubmit={submit}>
        <QuantityInput unit={product.unit} value={amount} onChange={setAmount} />
        {message}
        <button className="primary">Save</button>
        <button type="button" className="danger" onClick={() => save([{ type: 'shopping.remove', id: entry.id }])}>
          Remove from list
        </button>
      </form>
    </Sheet>
  );
}

function AddSheet({ data, onClose }: { data: Snapshot; onClose: () => void }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState<Unit>('piece');
  const [similar, setSimilar] = useState<Pick<Product, 'id' | 'name'>[]>([]);
  const [error, setError] = useState('');
  const known = data.products.find((p) => normalise(p.name) === normalise(name));

  const add = (productId: number | string) => ({ type: 'shopping.add', product_id: productId, quantity: toThousandths(amount) });

  async function save(actions: object[]) {
    setError('');
    try {
      await run(actions);
      onClose();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'similar_products') {
        setSimilar(failure.details as Pick<Product, 'id' | 'name'>[]);
      } else setError(failure instanceof Error ? failure.message : 'It was not saved');
    }
  }

  const create = (allowSimilar: boolean) => [
    { type: 'product.create', name, unit, allow_similar: allowSimilar },
    add('$0'),
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    setSimilar([]);
    void save(known ? [add(known.id)] : create(false));
  }

  return (
    <Sheet title="Add to shopping list" onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Name
          <input required maxLength={100} autoFocus list="shopping-names" autoComplete="off" value={name} onChange={(e) => (setName(e.target.value), setSimilar([]))} />
        </label>
        <datalist id="shopping-names">
          {data.products.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
        <QuantityInput unit={known?.unit ?? unit} value={amount} onChange={setAmount} />
        {!known && (
          <label>
            Unit
            <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              {Object.entries(UNIT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {similar.length > 0 && (
          <div className="card attention" role="alert">
            <p>Did you mean {similar.map((p) => p.name).join(' or ')}?</p>
            {similar.map((p) => (
              <button key={p.id} type="button" className="primary" onClick={() => void save([add(p.id)])}>
                Add {p.name}
              </button>
            ))}
            <button type="button" onClick={() => void save(create(true))}>
              Create “{name}” as new
            </button>
          </div>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <button className="primary">Add</button>
      </form>
    </Sheet>
  );
}

export function Shopping({ data }: { data: Snapshot }) {
  const [open, setOpen] = useState<{ kind: 'add' } | { kind: 'tick' | 'edit'; id: number } | null>(null);
  const toBuy = data.shopping.filter((e) => !e.ticked_at);
  const bought = data.shopping.filter((e) => e.ticked_at);
  const productOf = (entry: ShoppingEntry) => data.products.find((p) => p.id === entry.product_id)!;
  // Someone else may have ticked or removed it while a sheet was open.
  const chosen = open && open.kind !== 'add' ? toBuy.find((e) => e.id === open.id) : undefined;

  return (
    <>
      <button className="primary wide" onClick={() => setOpen({ kind: 'add' })}>
        Add to list
      </button>
      <section>
        <h2>To buy</h2>
        {toBuy.length === 0 && <p className="muted">Nothing to buy.</p>}
        <ul className="list">
          {toBuy.map((entry) => {
            const product = productOf(entry);
            return (
              <li key={entry.id} className="shopping">
                <button className="tick" aria-label={`Tick off ${product.name}`} onClick={() => setOpen({ kind: 'tick', id: entry.id })} />
                <button className="row" onClick={() => setOpen({ kind: 'edit', id: entry.id })}>
                  <span className="item-text">
                    <strong>{product.name}</strong>
                    <span className="muted">
                      {formatQuantity(entry.quantity, product.unit)}
                      {entry.origin === 'automatic' && ' · running low'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {bought.length > 0 && (
        <section>
          <h2>Ticked off</h2>
          <ul className="list">
            {bought.map((entry) => {
              const product = productOf(entry);
              return (
                <li key={entry.id} className="row bought">
                  <s>{product.name}</s>
                  <span className="muted">{new Date(entry.ticked_at!).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {open?.kind === 'add' && <AddSheet data={data} onClose={() => setOpen(null)} />}
      {open?.kind === 'tick' && chosen && <TickSheet data={data} entry={chosen} product={productOf(chosen)} onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && chosen && <EditSheet entry={chosen} product={productOf(chosen)} onClose={() => setOpen(null)} />}
    </>
  );
}
