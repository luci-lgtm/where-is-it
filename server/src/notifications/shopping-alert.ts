import type { Db } from '../db.ts';
import { notify, type Send } from './push.ts';

/** The products the minimum rules currently have on the list. */
export function runningLow(db: Db) {
  return db
    .prepare(
      `SELECT p.id, p.name FROM shopping_entry s JOIN product p ON p.id = s.product_id
       WHERE s.ticked_at IS NULL AND s.origin = 'automatic' ORDER BY p.name`,
    )
    .all() as { id: number; name: string }[];
}

/** Tells everyone what has appeared on the list since `before`. Never delays the request. */
export function announceLow(db: Db, send: Send, before: ReturnType<typeof runningLow>) {
  const known = new Set(before.map((p) => p.id));
  const added = runningLow(db).filter((p) => !known.has(p.id));
  if (!added.length) return;
  const message = { title: 'Added to the shopping list', body: added.map((p) => p.name).join(', '), url: '#/shopping' };
  notify(db, send, message).catch((error) => console.error('Notifying failed:', error));
}
