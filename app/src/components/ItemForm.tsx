import { useState, type FormEvent } from 'react';
import type { Product, Snapshot, Unit } from '../../../shared/actions.ts';
import { UNIT_LABELS } from '../../../shared/format.ts';
import { normalise } from '../../../shared/search.ts';
import { api, ApiError } from '../data/api.ts';
import { run, tagNames } from '../data/store.ts';
import { ASSISTANT_MS } from './Assistant.tsx';
import { PlaceSelect } from './PlaceSelect.tsx';
import { Sheet } from './Sheet.tsx';

/** What the form was opened for: an entry to edit, a used-up product, or a new item. */
export interface ItemTarget {
  entryId?: number;
  productId?: number;
  placeId?: number;
}

const splitTags = (text: string) => text.split(',').map((t) => t.trim()).filter(Boolean);
const sameList = (a: string[], b: string[]) => a.map(normalise).sort().join() === b.map(normalise).sort().join();

export function ItemForm({ data, target, onClose }: { data: Snapshot; target: ItemTarget; onClose: () => void }) {
  const [entry] = useState(() => data.stock.find((s) => s.id === target.entryId));
  const [opened] = useState(() => data.products.find((p) => p.id === (entry?.product_id ?? target.productId)));

  const [name, setName] = useState(opened?.name ?? '');
  const [placeId, setPlaceId] = useState<number | ''>(
    entry?.place_id ?? target.placeId ?? opened?.last_place_id ?? '',
  );
  const [amount, setAmount] = useState(entry ? String(entry.quantity / 1000) : '1');
  const [unit, setUnit] = useState<Unit>(opened?.unit ?? 'piece');
  const [tags, setTags] = useState(opened ? tagNames(data, opened.tag_ids).join(', ') : '');
  const [food, setFood] = useState(Boolean(opened?.is_food));
  const [minimum, setMinimum] = useState(opened?.minimum ? String(opened.minimum / 1000) : '');
  const [expires, setExpires] = useState(entry?.expires_on ?? '');
  const [error, setError] = useState('');
  const [similar, setSimilar] = useState<Pick<Product, 'id' | 'name'>[]>([]);
  const [busy, setBusy] = useState(false);
  const [suggested, setSuggested] = useState<string[] | null>(null);
  const [suggesting, setSuggesting] = useState(false);

  // When adding, typing the name of a known product adds more of it.
  const known = opened ? undefined : data.products.find((p) => normalise(p.name) === normalise(name));
  const thousandths = Math.round(Number(amount) * 1000);
  const expiresOn = expires || null;
  const minimumValue = minimum ? Math.round(Number(minimum) * 1000) : null;

  async function save(actions: object[]) {
    setBusy(true);
    setError('');
    try {
      if (actions.length) await run(actions);
      onClose();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'similar_products') {
        setSimilar(failure.details as Pick<Product, 'id' | 'name'>[]);
      } else {
        setError(failure instanceof Error ? failure.message : 'It was not saved');
      }
      setBusy(false);
    }
  }

  async function suggest() {
    setSuggesting(true);
    setError('');
    try {
      setSuggested((await api<{ tags: string[] }>('/api/assistant/tags', { name }, 'POST', ASSISTANT_MS)).tags);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No suggestions');
    }
    setSuggesting(false);
  }
  const offered = suggested?.filter((tag) => !splitTags(tags).some((t) => normalise(t) === normalise(tag)));

  const addStock = (productId: number | string) => ({
    type: 'stock.add',
    product_id: productId,
    place_id: placeId,
    quantity: thousandths,
    expires_on: expiresOn,
  });

  const createActions = (allowSimilar: boolean) => [
    { type: 'product.create', name, unit, is_food: food, minimum: minimumValue, tags: splitTags(tags), allow_similar: allowSimilar },
    addStock('$0'),
  ];

  function productChanges(allowSimilar: boolean): object[] {
    const product = opened!;
    const changed =
      name.trim() !== product.name ||
      food !== Boolean(product.is_food) ||
      minimumValue !== product.minimum ||
      !sameList(splitTags(tags), tagNames(data, product.tag_ids));
    if (!changed) return [];
    return [
      { type: 'product.update', id: product.id, name, is_food: food, minimum: minimumValue, tags: splitTags(tags), allow_similar: allowSimilar },
    ];
  }

  /** A product that has run out: its details, and optionally new stock. */
  const restockActions = (allowSimilar: boolean) => [
    ...productChanges(allowSimilar),
    ...(thousandths > 0 ? [addStock(opened!.id)] : []),
  ];

  function editActions(allowSimilar: boolean): object[] {
    const actions = productChanges(allowSimilar);
    const difference = thousandths - entry!.quantity;
    if (difference) actions.push({ type: 'stock.adjust', entry_id: entry!.id, difference });
    if (thousandths === 0) return actions; // nothing left to date or move

    let entryId: number | string = entry!.id;
    if (expiresOn !== entry!.expires_on) {
      actions.push({ type: 'stock.set_expiry', entry_id: entryId, expires_on: expiresOn });
      entryId = `$${actions.length - 1}`; // it may have joined another entry
    }
    if (placeId !== entry!.place_id) actions.push({ type: 'stock.move', entry_ids: [entryId], place_id: placeId });
    return actions;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSimilar([]);
    void save(entry ? editActions(false) : opened ? restockActions(false) : known ? [addStock(known.id)] : createActions(false));
  }

  function remove() {
    const product = opened!;
    const others = data.stock.some((s) => s.product_id === product.id && s.id !== entry?.id);
    void save([entry && others ? { type: 'stock.remove', entry_id: entry.id } : { type: 'product.delete', id: product.id }]);
  }

  return (
    <Sheet title={entry ? 'Edit item' : 'Add item'} onClose={onClose}>
      {data.places.length === 0 ? (
        <p>
          Add a floor first: <a href="#/settings" onClick={onClose}>go to places</a>.
        </p>
      ) : (
        <form onSubmit={submit}>
          <label>
            Name
            <input
              required
              maxLength={100}
              autoFocus={!opened}
              value={name}
              onChange={(e) => (setName(e.target.value), setSimilar([]), setSuggested(null))}
              list="product-names"
              autoComplete="off"
            />
          </label>
          <datalist id="product-names">
            {data.products.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
          {known && <p className="hint">Already recorded. This adds more {known.name}.</p>}
          <label>
            Place
            <PlaceSelect places={data.places} value={placeId} onChange={setPlaceId} />
          </label>
          <label>
            Quantity ({UNIT_LABELS[known?.unit ?? unit]})
            <input
              required
              type="number"
              inputMode="decimal"
              step="0.001"
              min={opened ? 0 : 0.001}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>

          <details>
            <summary>More</summary>
            {!known && (
              <>
                {!entry && (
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
                <label>
                  Tags, separated by commas
                  <input value={tags} onChange={(e) => setTags(e.target.value)} autoCapitalize="off" />
                </label>
                <div className="chips" role="group" aria-label="Suggested tags">
                  {offered?.map((tag) => (
                    <button key={tag} type="button" onClick={() => setTags([...splitTags(tags), tag].join(', '))}>
                      + {tag}
                    </button>
                  ))}
                  {!suggested && (
                    <button type="button" disabled={!name.trim() || suggesting} onClick={() => void suggest()}>
                      {suggesting ? 'Thinking…' : 'Suggest tags'}
                    </button>
                  )}
                </div>
                <label>
                  Minimum to keep ({UNIT_LABELS[unit]})
                  <input type="number" inputMode="decimal" step="0.001" min="0.001" value={minimum} onChange={(e) => setMinimum(e.target.value)} />
                </label>
                <label className="check">
                  <input type="checkbox" checked={food} onChange={(e) => setFood(e.target.checked)} />
                  This is food
                </label>
              </>
            )}
            <label>
              Expiry date
              <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
            </label>
          </details>

          {similar.length > 0 && (
            <div className="card attention" role="alert">
              <p>Did you mean {similar.map((p) => p.name).join(' or ')}?</p>
              {!opened &&
                similar.map((p) => (
                  <button key={p.id} type="button" className="primary" onClick={() => void save([addStock(p.id)])}>
                    Add to {p.name}
                  </button>
                ))}
              <button type="button" onClick={() => void save(entry ? editActions(true) : opened ? restockActions(true) : createActions(true))}>
                {opened ? `Rename to “${name}” anyway` : `Create “${name}” as new`}
              </button>
            </div>
          )}
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            Save
          </button>
          {opened && (
            <button type="button" className="danger" disabled={busy} onClick={remove}>
              Delete
            </button>
          )}
        </form>
      )}
    </Sheet>
  );
}
