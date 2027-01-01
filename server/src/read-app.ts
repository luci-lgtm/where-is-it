// The app's places, as the drawings are compared with them.
import type { AppPlace } from '../../shared/compare-plans.ts';
import type { Db } from './db.ts';

export function readApp(db: Db): AppPlace[] {
  const rows = db
    .prepare(
      `SELECT id, parent_id, kind, name, shape, plan, sort_order,
         (SELECT count(*) FROM stock_entry WHERE place_id = place.id AND quantity > 0) AS items
       FROM place ORDER BY id`,
    )
    .all() as (Omit<AppPlace, 'shape' | 'plan'> & { shape: string | null; plan: string | null })[];
  return rows.map((row) => ({
    ...row,
    shape: row.shape === null ? null : JSON.parse(row.shape),
    plan: row.plan === null ? null : JSON.parse(row.plan),
  }));
}
