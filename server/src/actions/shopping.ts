import { z } from 'zod';
import { date, id, quantity, type Product, type ShoppingEntry } from '../../../shared/actions.ts';
import { formatQuantity } from '../../../shared/format.ts';
import { AppError } from '../errors.ts';
import { mustGet } from './common.ts';
import { defineAction, type ActionContext } from './run.ts';
import { addStock } from './stock.ts';

const amount = quantity.min(1);
const productOf = ({ record }: ActionContext, productId: number) => mustGet<Product>(record, 'product', productId);

function openEntry({ record }: ActionContext, entryId: number) {
  const entry = mustGet<ShoppingEntry>(record, 'shopping_entry', entryId);
  if (entry.ticked_at) throw new AppError('not_found', 'It was already ticked off');
  return entry;
}

export const shoppingActions = {
  'shopping.add': defineAction({
    schema: z.strictObject({ product_id: id, quantity: amount }),
    apply(context, input) {
      const { db, record } = context;
      const product = productOf(context, input.product_id);
      const open = db
        .prepare('SELECT id FROM shopping_entry WHERE product_id = ? AND ticked_at IS NULL')
        .get(product.id) as { id: number } | undefined;
      let entryId = open?.id;
      if (open) record.update('shopping_entry', open.id, { quantity: input.quantity, origin: 'manual' });
      else entryId = record.insert('shopping_entry', { ...input, origin: 'manual' });
      return { id: entryId!, summary: `To buy: ${formatQuantity(input.quantity, product.unit)} ${product.name}` };
    },
  }),

  'shopping.update': defineAction({
    schema: z.strictObject({ id, quantity: amount }),
    apply(context, input) {
      const entry = openEntry(context, input.id);
      const product = productOf(context, entry.product_id);
      context.record.update('shopping_entry', entry.id, { quantity: input.quantity, origin: 'manual' });
      return { id: entry.id, summary: `To buy: ${formatQuantity(input.quantity, product.unit)} ${product.name}` };
    },
  }),

  'shopping.tick': defineAction({
    schema: z.strictObject({ id, quantity: amount, place_id: id, expires_on: date.nullable().default(null) }),
    apply(context, input) {
      const entry = openEntry(context, input.id);
      const product = productOf(context, entry.product_id);
      context.record.update('shopping_entry', entry.id, {
        ticked_at: context.now.toISOString(),
        ticked_by: context.person.id,
      });
      addStock(context, { ...input, product_id: product.id });
      return { id: entry.id, summary: `Bought ${formatQuantity(input.quantity, product.unit)} ${product.name}` };
    },
  }),

  'shopping.remove': defineAction({
    schema: z.strictObject({ id }),
    apply(context, input) {
      const entry = mustGet<ShoppingEntry>(context.record, 'shopping_entry', input.id);
      const product = productOf(context, entry.product_id);
      context.record.delete('shopping_entry', entry.id);
      return { id: entry.id, summary: `Removed ${product.name} from the shopping list` };
    },
  }),
};
