import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { HistoryPage } from '../../../shared/actions.ts';
import type { Db } from '../db.ts';

const id = z.coerce.number().int().positive();
const query = z.strictObject({
  person: id.optional(),
  product: id.optional(),
  place: id.optional(),
  before: id.optional(),
  limit: id.max(500).default(30),
});

/** True if any row the change touched, before or after, matches. */
const touches = (condition: string) => `EXISTS (SELECT 1 FROM json_each(c.rows) r WHERE ${condition})`;

const ofProduct = touches(`(r.value->>'table' = 'product' AND r.value->>'id' = @product)
  OR r.value->>'$.before.product_id' = @product OR r.value->>'$.after.product_id' = @product`);

// The place itself and everything inside it.
const inside = `(WITH RECURSIVE inside (id) AS (
  VALUES (@place) UNION SELECT place.id FROM place JOIN inside ON place.parent_id = inside.id
) SELECT id FROM inside)`;
const ofPlace = touches(`(r.value->>'table' = 'place' AND r.value->>'id' IN ${inside})
  OR r.value->>'$.before.place_id' IN ${inside} OR r.value->>'$.after.place_id' IN ${inside}`);

export function readHistory(db: Db, filters: z.infer<typeof query>): HistoryPage {
  const { person, product, place, before, limit } = filters;
  const conditions = [
    person && 'c.person_id = @person',
    product && ofProduct,
    place && ofPlace,
    before && 'c.id < @before',
  ].filter(Boolean);
  const found = db
    .prepare(
      `SELECT c.id, c.person_id, c.person_name, c.at, c.source, c.action, c.summary, c.undoes_id,
         EXISTS (SELECT 1 FROM change u WHERE u.undoes_id = c.id) AS undone
       FROM change c ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
       ORDER BY c.id DESC LIMIT @more`,
    )
    .all({ ...filters, more: limit + 1 }) as HistoryPage['changes'];
  // Everyone who has made a change, including people since removed, under their latest name.
  const people = db
    .prepare(
      `SELECT person_id AS id, person_name AS name FROM change
       WHERE id IN (SELECT max(id) FROM change GROUP BY person_id) ORDER BY person_name`,
    )
    .all() as HistoryPage['people'];
  return {
    changes: found.slice(0, limit).map((c) => ({ ...c, undone: Boolean(c.undone) })),
    more: found.length > limit,
    people,
  };
}

export function changeRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get('/api/changes', (request) => readHistory(db, query.parse(request.query)));
}
