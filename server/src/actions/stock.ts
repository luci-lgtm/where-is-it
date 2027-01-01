import { z } from 'zod';
import { date, id, quantity, type Place, type Product, type StockEntry } from '../../../shared/actions.ts';
import { formatQuantity } from '../../../shared/format.ts';
import { adjusted } from '../rules/stock.ts';
import { mustGet } from './common.ts';
import { defineAction, type ActionContext } from './run.ts';

const expiresOn = date.nullable();

const entryOf = ({ record }: ActionContext, entryId: number) => mustGet<StockEntry>(record, 'stock_entry', entryId);
const productOf = ({ record }: ActionContext, productId: number) => mustGet<Product>(record, 'product', productId);
const placeOf = ({ record }: ActionContext, placeId: number) => mustGet<Place>(record, 'place', placeId);

/** The entry already holding this product, place and date, if any. */
const matching = ({ db }: ActionContext, productId: number, placeId: number, expires: string | null, not = 0) =>
  db
    .prepare('SELECT * FROM stock_entry WHERE product_id = ? AND place_id = ? AND expires_on IS ? AND id <> ?')
    .get(productId, placeId, expires, not) as StockEntry | undefined;

function rememberPlace(context: ActionContext, productId: number, placeId: number) {
  if (productOf(context, productId).last_place_id !== placeId) {
    context.record.update('product', productId, { last_place_id: placeId });
  }
}

/** Changes an entry's place or date, joining it with one that already has both. Returns the id left. */
function relocate(context: ActionContext, entry: StockEntry, placeId: number, expires: string | null): number {
  const other = matching(context, entry.product_id, placeId, expires, entry.id);
  if (other) {
    context.record.update('stock_entry', other.id, { quantity: other.quantity + entry.quantity });
    context.record.delete('stock_entry', entry.id);
    return other.id;
  }
  context.record.update('stock_entry', entry.id, { place_id: placeId, expires_on: expires });
  return entry.id;
}

/** Adds to the entry for this place and date, or starts one. */
export function addStock(
  context: ActionContext,
  input: { product_id: number; place_id: number; quantity: number; expires_on: string | null },
) {
  const product = productOf(context, input.product_id);
  const place = placeOf(context, input.place_id);
  const existing = matching(context, product.id, place.id, input.expires_on);
  let entryId = existing?.id;
  if (existing) {
    context.record.update('stock_entry', existing.id, { quantity: existing.quantity + input.quantity });
  } else {
    const { product_id, place_id, quantity: amount, expires_on } = input;
    entryId = context.record.insert('stock_entry', { product_id, place_id, quantity: amount, expires_on });
  }
  rememberPlace(context, product.id, place.id);
  return { id: entryId!, product, place };
}

function setQuantity(context: ActionContext, entryId: number, count: (now: number) => number) {
  const entry = entryOf(context, entryId);
  const product = productOf(context, entry.product_id);
  const next = count(entry.quantity);
  if (next === 0) context.record.delete('stock_entry', entry.id);
  else context.record.update('stock_entry', entry.id, { quantity: next });
  const [from, to] = [entry.quantity, next].map((q) => formatQuantity(q, product.unit));
  return { id: entry.id, summary: `${product.name}: ${from} → ${to} in ${placeOf(context, entry.place_id).name}` };
}

export const stockActions = {
  'stock.add': defineAction({
    schema: z.strictObject({
      product_id: id,
      place_id: id,
      quantity: quantity.min(1),
      expires_on: expiresOn.default(null),
    }),
    apply(context, input) {
      const { id: entryId, product, place } = addStock(context, input);
      const amount = formatQuantity(input.quantity, product.unit);
      return { id: entryId, summary: `${product.name}: added ${amount} in ${place.name}` };
    },
  }),

  'stock.adjust': defineAction({
    schema: z.strictObject({ entry_id: id, difference: z.number().int().min(-1_000_000_000).max(1_000_000_000) }),
    apply: (context, input) => setQuantity(context, input.entry_id, (now) => adjusted(now, input.difference)),
  }),

  /** Somebody counted what is there. */
  'stock.set': defineAction({
    schema: z.strictObject({ entry_id: id, quantity: quantity.min(1) }),
    apply: (context, input) => setQuantity(context, input.entry_id, () => input.quantity),
  }),

  'stock.set_expiry': defineAction({
    schema: z.strictObject({ entry_id: id, expires_on: expiresOn }),
    apply(context, input) {
      const entry = entryOf(context, input.entry_id);
      const left = relocate(context, entry, entry.place_id, input.expires_on);
      const product = productOf(context, entry.product_id);
      const when = input.expires_on ? `expires ${input.expires_on}` : 'no expiry date';
      return { id: left, summary: `${product.name}: ${when}` };
    },
  }),

  'stock.move': defineAction({
    schema: z.strictObject({ entry_ids: z.array(id).min(1).max(500), place_id: id }),
    apply(context, input) {
      const place = placeOf(context, input.place_id);
      const names: string[] = [];
      let left = 0;
      for (const entryId of input.entry_ids) {
        const entry = entryOf(context, entryId);
        left = relocate(context, entry, place.id, entry.expires_on);
        rememberPlace(context, entry.product_id, place.id);
        names.push(productOf(context, entry.product_id).name);
      }
      const what = names.length > 3 ? `${names.length} items` : names.join(', ');
      return { id: left, summary: `Moved ${what} to ${place.name}` };
    },
  }),

  'stock.remove': defineAction({
    schema: z.strictObject({ entry_id: id }),
    apply(context, input) {
      const entry = entryOf(context, input.entry_id);
      const product = productOf(context, entry.product_id);
      context.record.delete('stock_entry', entry.id);
      return { id: entry.id, summary: `Removed ${product.name} from ${placeOf(context, entry.place_id).name}` };
    },
  }),
};
