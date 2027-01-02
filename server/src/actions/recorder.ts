import type { Db } from '../db.ts';

/** The tables whose rows appear in the history. Every one has an integer `id`. */
export const TABLES = ['person', 'place', 'product', 'stock_entry', 'tag', 'product_tag', 'shopping_entry', 'setting'] as const;
export type Table = (typeof TABLES)[number];
export type Row = Record<string, string | number | null>;

/** A product's column that is only a hint for the next restock, so it never stands in the way of an undo or a save. */
export const HOUSEKEEPING = 'last_place_id';

export interface RowChange {
  table: Table;
  id: number;
  before: Row | null;
  after: Row | null;
  /** Made by a rule, not asked for: undo works these out again instead of restoring them. */
  derived?: boolean;
}

function checkTable(table: string): asserts table is Table {
  if (!(TABLES as readonly string[]).includes(table)) throw new Error(`Table not recorded: ${table}`);
}

/** Writes rows and remembers each one before and after. */
export class Recorder {
  readonly rows: RowChange[] = [];
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  private marking = false;

  derived(write: () => void) {
    this.marking = true;
    try {
      write();
    } finally {
      this.marking = false;
    }
  }

  private push(change: RowChange) {
    this.rows.push(this.marking ? { ...change, derived: true } : change);
  }

  get(table: Table, id: number): Row | undefined {
    checkTable(table);
    return this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row | undefined;
  }

  insert(table: Table, values: Row): number {
    checkTable(table);
    const columns = Object.keys(values);
    const result = this.db
      .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`)
      .run(values);
    const id = Number(values.id ?? result.lastInsertRowid);
    this.push({ table, id, before: null, after: this.get(table, id)! });
    return id;
  }

  update(table: Table, id: number, values: Row) {
    const before = this.get(table, id);
    if (!before) throw new Error(`No ${table} ${id}`);
    const assignments = Object.keys(values).map((c) => `${c} = @${c}`).join(', ');
    this.db.prepare(`UPDATE ${table} SET ${assignments} WHERE id = @id`).run({ ...values, id });
    this.push({ table, id, before, after: this.get(table, id)! });
  }

  delete(table: Table, id: number) {
    const before = this.get(table, id);
    if (!before) throw new Error(`No ${table} ${id}`);
    this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    this.push({ table, id, before, after: null });
  }
}
