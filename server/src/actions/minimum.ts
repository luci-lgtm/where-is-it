import { decide } from '../rules/minimum.ts';
import type { ActionContext } from './run.ts';

/** Keeps the shopping list in step with every product the change touched. */
export function applyMinimums({ db, record }: ActionContext, bought = false) {
  const rows = record.rows.filter((row) => !row.derived);
  const products = new Set(
    rows.flatMap((row) => {
      if (row.table === 'product') return [row.id];
      if (row.table === 'stock_entry') return [Number((row.before ?? row.after)!.product_id)];
      return [];
    }),
  );

  for (const productId of products) {
    const product = record.get('product', productId);
    if (!product) continue;
    const { total } = db
      .prepare('SELECT ifnull(sum(quantity), 0) AS total FROM stock_entry WHERE product_id = ?')
      .get(productId) as { total: number };
    const added = rows
      .filter((r) => r.table === 'stock_entry' && (r.before ?? r.after)!.product_id === productId)
      .reduce((sum, r) => sum + Number(r.after?.quantity ?? 0) - Number(r.before?.quantity ?? 0), 0);
    const edited = rows.find((r) => r.table === 'product' && r.id === productId);
    const minimum = product.minimum as number | null;
    const open = db
      .prepare('SELECT id, origin, quantity FROM shopping_entry WHERE product_id = ? AND ticked_at IS NULL')
      .get(productId) as { id: number; origin: 'automatic' | 'manual'; quantity: number } | undefined;

    const decision = decide({
      before: {
        total: total - added,
        minimum: edited ? ((edited.before?.minimum ?? null) as number | null) : minimum,
      },
      after: { total, minimum },
      open: open ?? null,
      bought,
    });
    if (!decision) continue;
    record.derived(() => {
      if (decision.kind === 'remove') record.delete('shopping_entry', open!.id);
      else if (decision.kind === 'update') record.update('shopping_entry', open!.id, { quantity: decision.quantity });
      else record.insert('shopping_entry', { product_id: productId, quantity: decision.quantity, origin: 'automatic' });
    });
  }
}
