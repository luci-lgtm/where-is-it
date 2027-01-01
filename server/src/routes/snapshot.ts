import type { FastifyInstance } from 'fastify';
import type { Place, Product, Snapshot } from '../../../shared/actions.ts';
import type { Db } from '../db.ts';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Everything the app shows. Columns are listed so that nothing private slips out. */
export function readSnapshot(db: Db, now = new Date()): Snapshot {
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];
  return db.transaction(() => {
    const tagsOf = Map.groupBy(
      all<{ product_id: number; tag_id: number }>('SELECT product_id, tag_id FROM product_tag ORDER BY id'),
      (link) => link.product_id,
    );
    return {
      revision: (db.prepare('SELECT ifnull(max(id), 0) AS n FROM change').get() as { n: number }).n,
      people: all<Snapshot['people'][number]>('SELECT id, email, name, picture_url FROM person ORDER BY id'),
      places: all<Place & { shape: string | null; plan: string | null }>(
        'SELECT id, parent_id, kind, name, sort_order, shape, plan FROM place ORDER BY sort_order, name_key',
      ).map((place) => ({
        ...place,
        shape: place.shape && JSON.parse(place.shape),
        plan: place.plan && JSON.parse(place.plan),
      })),
      products: all<Omit<Product, 'tag_ids'>>(
        'SELECT id, name, unit, is_food, minimum, last_place_id FROM product ORDER BY name_key',
      ).map((product) => ({ ...product, tag_ids: (tagsOf.get(product.id) ?? []).map((l) => l.tag_id) })),
      stock: all<Snapshot['stock'][number]>(
        'SELECT id, product_id, place_id, quantity, expires_on FROM stock_entry ORDER BY id',
      ),
      tags: all<Snapshot['tags'][number]>('SELECT id, name FROM tag ORDER BY name_key'),
      shopping: db
        .prepare(
          `SELECT id, product_id, quantity, origin, ticked_at FROM shopping_entry
           WHERE ticked_at IS NULL OR ticked_at >= ? ORDER BY ticked_at DESC, id`,
        )
        .all(new Date(now.getTime() - WEEK_MS).toISOString()) as Snapshot['shopping'],
    };
  })();
}

export function snapshotRoutes(app: FastifyInstance, { db, now }: { db: Db; now: () => Date }) {
  app.get('/api/snapshot', () => readSnapshot(db, now()));
}
