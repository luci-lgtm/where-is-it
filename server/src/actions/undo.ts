import type { ChangeSummary, Person } from '../../../shared/actions.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { applyMinimums } from './minimum.ts';
import { Recorder, type Row, type RowChange } from './recorder.ts';
import { saveChange } from './run.ts';

const cannotUndo = (reason: string) => new AppError('cannot_undo', `Cannot undo: ${reason}`);

/** Stock quantities are undone by difference, so that later changes by others are kept. */
function undoStock(db: Db, record: Recorder, { id, before, after }: RowChange) {
  const difference = Number(before?.quantity ?? 0) - Number(after?.quantity ?? 0);
  const movedOrRedated =
    before && after && (before.place_id !== after.place_id || before.expires_on !== after.expires_on);

  if (movedOrRedated) {
    const current = record.get('stock_entry', id);
    if (!current || current.place_id !== after.place_id || current.expires_on !== after.expires_on) {
      throw cannotUndo('the item was changed afterwards');
    }
    record.update('stock_entry', id, {
      place_id: before.place_id!,
      expires_on: before.expires_on!,
      quantity: Math.max(0, Number(current.quantity) + difference),
    });
    return;
  }

  const key = (before ?? after)!;
  // The same entry, or another one that now holds this product, place and date.
  const current =
    record.get('stock_entry', id) ??
    (db
      .prepare('SELECT * FROM stock_entry WHERE product_id = ? AND place_id = ? AND expires_on IS ?')
      .get(key.product_id, key.place_id, key.expires_on) as Row | undefined);

  const quantity = Math.max(0, Number(current?.quantity ?? 0) + difference);
  if (current) {
    if (quantity === 0) record.delete('stock_entry', Number(current.id));
    else record.update('stock_entry', Number(current.id), { quantity });
  } else if (quantity > 0) {
    record.insert('stock_entry', { ...key, quantity });
  }
}

/** Only a hint for the next restock, so it never stands in the way of an undo. */
const HOUSEKEEPING = 'last_place_id';

/** Takes a rule's own shopping entry out of the way of what is being restored. */
function dropAutomatic(db: Db, record: Recorder, productId: number) {
  const open = db
    .prepare("SELECT id FROM shopping_entry WHERE product_id = ? AND ticked_at IS NULL AND origin = 'automatic'")
    .get(productId) as { id: number } | undefined;
  if (open) record.derived(() => record.delete('shopping_entry', open.id));
}

/** Other rows go back only if nobody has changed the same fields since. */
function undoRow(db: Db, record: Recorder, change: RowChange) {
  const { table, id, before, after } = change;
  if (table === 'stock_entry') return undoStock(db, record, change);
  const current = record.get(table, id);
  // A product being removed, or an entry going back on the list.
  if (table === 'product' && !before) dropAutomatic(db, record, id);
  if (table === 'shopping_entry' && before && !before.ticked_at && (!after || after.ticked_at)) {
    dropAutomatic(db, record, Number(before.product_id));
  }

  if (!before) {
    if (!current || Object.keys(after!).some((c) => c !== HOUSEKEEPING && current[c] !== after![c])) {
      throw cannotUndo('it was changed afterwards');
    }
    // A new tag that other products picked up since then stays.
    if (table === 'tag' && db.prepare('SELECT 1 FROM product_tag WHERE tag_id = ?').get(id)) return;
    record.delete(table, id);
  } else if (!after) {
    if (current) throw cannotUndo('it already exists again');
    record.insert(table, before);
  } else {
    const changed = Object.keys(before).filter((column) => before[column] !== after[column]);
    if (!current || changed.some((c) => c !== HOUSEKEEPING && current[c] !== after[c])) {
      throw cannotUndo('it was changed afterwards');
    }
    if (changed.length) record.update(table, id, Object.fromEntries(changed.map((c) => [c, before[c]!])));
  }
}

export function undoChange(db: Db, person: Person, changeId: number, now = new Date()): ChangeSummary {
  return db.transaction(() => {
    const change = db.prepare('SELECT summary, rows, source FROM change WHERE id = ?').get(changeId) as
      | { summary: string; rows: string; source: 'manual' | 'assistant' }
      | undefined;
    if (!change) throw new AppError('not_found', 'No such change');
    if (db.prepare('SELECT 1 FROM change WHERE undoes_id = ?').get(changeId)) {
      throw cannotUndo('it was already undone');
    }

    const record = new Recorder(db);
    try {
      const asked = (JSON.parse(change.rows) as RowChange[]).filter((row) => !row.derived);
      for (const row of asked.reverse()) undoRow(db, record, row);
      applyMinimums({ db, person, now, record });
      if (!db.prepare('SELECT 1 FROM person').get()) throw cannotUndo('nobody would have access');
    } catch (error) {
      if (error instanceof Error && 'code' in error && String(error.code).startsWith('SQLITE_CONSTRAINT')) {
        throw cannotUndo('something else now depends on it');
      }
      throw error;
    }
    return saveChange(
      { db, person, now, record },
      { source: 'manual', action: 'undo', summary: `Undid: ${change.summary}`, undoesId: changeId },
    );
  })();
}
