import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';

export type Db = Database.Database;

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');

export function openDatabase(path: string): Db {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  // Off while migrating, so that rebuilding a table does not delete the rows that point to it.
  db.pragma('foreign_keys = OFF');
  migrate(db);
  db.pragma('foreign_keys = ON');
  return db;
}

/** Runs the numbered .sql files that have not run yet, each in its own transaction. */
function migrate(db: Db) {
  const done = db.pragma('user_version', { simple: true }) as number;
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const version = Number.parseInt(file, 10);
    if (version <= done) continue;
    db.transaction(() => {
      db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
      if ((db.pragma('foreign_key_check') as unknown[]).length) throw new Error(`${file} broke a reference`);
      db.pragma(`user_version = ${version}`);
    })();
  }
}
