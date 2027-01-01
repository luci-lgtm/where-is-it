import type { Snapshot } from '../../../shared/actions.ts';
import { daysUntil, SOON_DAYS } from '../../../shared/expiry.ts';
import { placePath } from '../data/store.ts';
import { ItemText } from './ItemRow.tsx';

/** Today's date where the phone is, as YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString('en-CA');

export function ExpiresSoon({ data }: { data: Snapshot }) {
  const now = today();
  const due = data.stock
    .filter((s) => s.expires_on && s.quantity > 0 && daysUntil(s.expires_on, now) <= SOON_DAYS)
    .sort((a, b) => a.expires_on!.localeCompare(b.expires_on!));
  if (!due.length) return null;
  return (
    <section>
      <h2>Expires soon</h2>
      <ul className="list">
        {due.map((entry) => (
          <li key={entry.id} className={daysUntil(entry.expires_on!, now) <= 0 ? 'expired' : undefined}>
            <a className="row" href={`#/place/${entry.place_id}?item=${entry.id}`}>
              <ItemText
                product={data.products.find((p) => p.id === entry.product_id)!}
                entry={entry}
                path={placePath(data.places, entry.place_id)}
              />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
