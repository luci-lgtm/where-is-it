// What Claude may see. Columns are listed so that nothing private slips out.
import { createSearch, normalise } from '../../../shared/search.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { localTime } from '../rules/expiry.ts';

export const PAGE = 50;

/** Stored in thousandths; Claude gets 1.5 for 1500. */
const normal = (thousandths: number) => thousandths / 1000;

interface PlaceRow {
  id: number;
  parent_id: number | null;
  name: string;
}

function readPlaces(db: Db) {
  const rows = db.prepare('SELECT id, parent_id, name FROM place ORDER BY sort_order, name_key').all() as PlaceRow[];
  const places = new Map(rows.map((place) => [place.id, place]));
  /** The place and everything around it, from the floor down. */
  const chain = (id: number): PlaceRow[] => {
    const place = places.get(id)!;
    return place.parent_id === null ? [place] : [...chain(place.parent_id), place];
  };
  return {
    has: (id: number) => places.has(id),
    path: (id: number) => chain(id).map((place) => place.name).join(' › '),
    isInside: (id: number, outer: number) => chain(id).some((place) => place.id === outer),
  };
}

export interface ItemFilter {
  query?: string;
  place_id?: number;
  tag?: string;
  offset?: number;
}

export function findItems(db: Db, filter: ItemFilter, now: Date) {
  return db.transaction(() => {
    const places = readPlaces(db);
    if (filter.place_id !== undefined && !places.has(filter.place_id)) {
      throw new AppError('not_found', 'There is no place with this id. Look up the places again');
    }
    const products = db
      .prepare('SELECT id, name, unit, is_food, minimum FROM product ORDER BY name_key')
      .all() as { id: number; name: string; unit: string; is_food: 0 | 1; minimum: number | null }[];
    const tags = Map.groupBy(
      db
        .prepare('SELECT product_id, name FROM product_tag JOIN tag ON tag.id = tag_id ORDER BY name_key')
        .all() as { product_id: number; name: string }[],
      (tag) => tag.product_id,
    );
    const stock = Map.groupBy(
      db
        .prepare('SELECT id, product_id, place_id, quantity, expires_on FROM stock_entry WHERE quantity > 0 ORDER BY id')
        .all() as { id: number; product_id: number; place_id: number; quantity: number; expires_on: string | null }[],
      (entry) => entry.product_id,
    );
    const tagsOf = (id: number) => (tags.get(id) ?? []).map((tag) => tag.name);

    let found = products;
    if (filter.query?.trim()) {
      const byId = new Map(products.map((product) => [product.id, product]));
      const search = createSearch(products.map(({ id, name }) => ({ id, name, tags: tagsOf(id).join(' ') })));
      found = search(filter.query).map((id) => byId.get(id)!); // best match first
    }
    if (filter.place_id !== undefined) {
      found = found.filter(({ id }) => stock.get(id)?.some((entry) => places.isInside(entry.place_id, filter.place_id!)));
    }
    if (filter.tag !== undefined) {
      const wanted = normalise(filter.tag);
      found = found.filter(({ id }) => tagsOf(id).some((tag) => normalise(tag) === wanted));
    }

    const offset = filter.offset ?? 0;
    return {
      today: localTime(now).date,
      total: found.length,
      items: found.slice(offset, offset + PAGE).map((product) => {
        const entries = stock.get(product.id) ?? [];
        return {
          product_id: product.id,
          name: product.name,
          unit: product.unit,
          is_food: product.is_food === 1,
          tags: tagsOf(product.id),
          total_quantity: normal(entries.reduce((sum, entry) => sum + entry.quantity, 0)),
          minimum: product.minimum === null ? null : normal(product.minimum),
          stock: entries.map((entry) => ({
            entry_id: entry.id,
            place_id: entry.place_id,
            place: places.path(entry.place_id),
            quantity: normal(entry.quantity),
            expires_on: entry.expires_on,
          })),
        };
      }),
    };
  })();
}
