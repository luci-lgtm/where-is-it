import type { Db } from '../db.ts';

/** The tables whose rows appear in the history. Every one has an integer `id`. */
export const TABLES = ['person', 'place', 'product', 'stock_entry', 'tag', 'product_tag'] as const;
export type Table = (typeof TABLES)[number];
export type Row = Record<string, string | number | null>;

export interface RowChange {
  table: Table;
  id: number;
  before: Row | null;
  after: Row | null;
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
    this.rows.push({ table, id, before: null, after: this.get(table, id)! });
    return id;
  }

  update(table: Table, id: number, values: Row) {
    const before = this.get(table, id);
    if (!before) throw new Error(`No ${table} ${id}`);
    const assignments = Object.keys(values).map((c) => `${c} = @${c}`).join(', ');
    this.db.prepare(`UPDATE ${table} SET ${assignments} WHERE id = @id`).run({ ...values, id });
    this.rows.push({ table, id, before, after: this.get(table, id)! });
  }

  delete(table: Table, id: number) {
    const before = this.get(table, id);
    if (!before) throw new Error(`No ${table} ${id}`);
    this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    this.rows.push({ table, id, before, after: null });
  }
}
