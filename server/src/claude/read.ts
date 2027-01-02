// What Claude may see. Columns are listed so that nothing private slips out.
import { daysUntil, SOON_DAYS } from '../../../shared/expiry.ts';
import { createSearch, normalise } from '../../../shared/search.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { localTime } from '../rules/expiry.ts';

/** How many of each are in one answer, so that it stays within what Claude Code accepts. */
export const PAGE = { items: 50, places: 200, expiring: 100, shopping: 200 };

/** Stored in thousandths; Claude gets 1.5 for 1500. */
const normal = (thousandths: number) => thousandths / 1000;

interface PlaceRow {
  id: number;
  parent_id: number | null;
  kind: string;
  name: string;
}

export function readPlaces(db: Db) {
  const rows = db.prepare('SELECT id, parent_id, kind, name FROM place ORDER BY sort_order, name_key').all() as PlaceRow[];
  const places = new Map(rows.map((place) => [place.id, place]));
  /** The place and everything around it, from the floor down. */
  const chain = (id: number): PlaceRow[] => {
    const place = places.get(id)!;
    return place.parent_id === null ? [place] : [...chain(place.parent_id), place];
  };
  return {
    rows,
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
      items: found.slice(offset, offset + PAGE.items).map((product) => {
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

export function listPlaces(db: Db, { query, offset = 0 }: { query?: string; offset?: number }) {
  return db.transaction(() => {
    const places = readPlaces(db);
    let found = places.rows;
    if (query?.trim()) {
      const byId = new Map(found.map((place) => [place.id, place]));
      // What a place is in counts too, but less than its own name.
      const around = ({ parent_id }: PlaceRow) => (parent_id === null ? '' : places.path(parent_id));
      const search = createSearch(found.map((place) => ({ id: place.id, name: place.name, tags: around(place) })));
      found = search(query).map((id) => byId.get(id)!);
    }
    return {
      total: found.length,
      places: found
        .slice(offset, offset + PAGE.places)
        .map(({ id, kind }) => ({ place_id: id, kind, path: places.path(id) })),
    };
  })();
}

/** What has expired, or does within this many days, soonest first. */
export function listExpiring(db: Db, { days = SOON_DAYS, offset = 0 }: { days?: number; offset?: number }, now: Date) {
  return db.transaction(() => {
    const places = readPlaces(db);
    const today = localTime(now).date;
    const rows = db
      .prepare(
        `SELECT stock_entry.id, product_id, product.name, product.unit, place_id, quantity, expires_on
         FROM stock_entry JOIN product ON product.id = product_id
         WHERE quantity > 0 AND expires_on IS NOT NULL ORDER BY expires_on, product.name_key, stock_entry.id`,
      )
      .all() as {
      id: number;
      product_id: number;
      name: string;
      unit: string;
      place_id: number;
      quantity: number;
      expires_on: string;
    }[];
    const due = rows.filter((row) => daysUntil(row.expires_on, today) <= days);
    return {
      today,
      total: due.length,
      entries: due.slice(offset, offset + PAGE.expiring).map((row) => ({
        product_id: row.product_id,
        name: row.name,
        unit: row.unit,
        entry_id: row.id,
        place_id: row.place_id,
        place: places.path(row.place_id),
        quantity: normal(row.quantity),
        expires_on: row.expires_on,
        days_left: daysUntil(row.expires_on, today),
      })),
    };
  })();
}

/** What is still to buy. */
export function shoppingList(db: Db, { offset = 0 }: { offset?: number }) {
  const rows = db
    .prepare(
      `SELECT shopping_entry.id, product_id, product.name, quantity, product.unit, origin
       FROM shopping_entry JOIN product ON product.id = product_id
       WHERE ticked_at IS NULL ORDER BY shopping_entry.id`,
    )
    .all() as { id: number; product_id: number; name: string; quantity: number; unit: string; origin: string }[];
  return {
    total: rows.length,
    entries: rows.slice(offset, offset + PAGE.shopping).map((row) => ({
      shopping_id: row.id,
      product_id: row.product_id,
      name: row.name,
      quantity: normal(row.quantity),
      unit: row.unit,
      automatic: row.origin === 'automatic',
    })),
  };
}
