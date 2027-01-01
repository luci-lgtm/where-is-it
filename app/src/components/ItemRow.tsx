import type { Product, StockEntry } from '../../../shared/actions.ts';
import { formatQuantity } from '../../../shared/format.ts';

interface Props {
  product: Product;
  entry?: StockEntry;
  path?: string;
}

export function ItemText({ product, entry, path }: Props) {
  return (
    <span className="item-text">
      <strong>{product.name}</strong>
      {path && <span className="muted">{path}</span>}
      <span className="muted">
        {entry ? formatQuantity(entry.quantity, product.unit) : 'Not in stock'}
        {entry?.expires_on && ` · expires ${entry.expires_on}`}
      </span>
    </span>
  );
}
