import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db.ts';

const MIGRATIONS = join(import.meta.dirname, '../migrations');

/** A database as an earlier version left it. */
function databaseAt(version: number, sql: string) {
  const path = join(mkdtempSync(join(tmpdir(), 'db-')), 'old.db');
  const old = new Database(path);
  old.pragma('foreign_keys = OFF');
  for (const file of readdirSync(MIGRATIONS).sort()) {
    if (Number.parseInt(file, 10) <= version) old.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  }
  old.pragma(`user_version = ${version}`);
  old.exec(sql);
  old.close();
  return path;
}

describe('upgrading an existing database', () => {
  it('keeps people and their sessions', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'db-')), 'old.db');
    const old = new Database(path);
    old.exec(readFileSync(join(import.meta.dirname, '../migrations/001_core.sql'), 'utf8'));
    old.exec(`PRAGMA user_version = 1;
      INSERT INTO person (email) VALUES ('owner@gmail.com');
      INSERT INTO session (token_hash, person_id, expires_at) VALUES ('h', 1, '2099-01-01');`);
    old.close();

    const db = openDatabase(path);
    expect(db.prepare('SELECT email FROM person').all()).toEqual([{ email: 'owner@gmail.com' }]);
    expect(db.prepare('SELECT count(*) AS n FROM session').get()).toEqual({ n: 1 });
    db.prepare('DELETE FROM person').run(); // sessions still follow their person
    expect(db.prepare('SELECT count(*) AS n FROM session').get()).toEqual({ n: 0 });
    db.close();
  });

  it('keeps the history, its undo links and its id counter', () => {
    const path = databaseAt(6, `
      INSERT INTO change (id, person_id, person_name, at, source, action, summary, rows, undoes_id) VALUES
        (2, 1, 'Ana', '2026-12-01T10:00:00.000Z', 'assistant', 'tag.add', 'Added Dairy', '[{"table":"tag","id":1}]', NULL),
        (3, 9, 'Removed person', '2026-12-02T10:00:00.000Z', 'manual', 'undo', 'Undid: Added Dairy', '[]', 2),
        (8, 1, 'Ana', '2026-12-03T10:00:00.000Z', 'manual', 'tag.add', 'Added Food', '[]', NULL);
      DELETE FROM change WHERE id = 8;`);
    const old = new Database(path);
    const before = old.prepare('SELECT * FROM change ORDER BY id').all();
    old.close();

    const db = openDatabase(path);
    expect(before).toHaveLength(2);
    expect(db.prepare('SELECT * FROM change ORDER BY id').all()).toEqual(before);
    const add = db.prepare(`INSERT INTO change (person_id, person_name, at, source, action, summary, rows, undoes_id)
      VALUES (1, 'Ana', '2027-01-01T10:00:00.000Z', ?, 'tag.add', 'Added', '[]', ?)`);
    expect(add.run('claude', 3).lastInsertRowid).toBe(9); // 8 was used once, so it is not used again
    expect(() => add.run('someone', null)).toThrow(/CHECK/);
    expect(() => add.run('manual', 99)).toThrow(/FOREIGN KEY/);
    db.close();
  });

  it('starts the history at 1 when there was none', () => {
    const db = openDatabase(databaseAt(6, ''));
    const added = db.prepare(`INSERT INTO change (person_id, person_name, at, source, action, summary, rows)
      VALUES (1, 'Ana', '2027-01-01T10:00:00.000Z', 'manual', 'tag.add', 'Added', '[]')`).run();
    expect(added.lastInsertRowid).toBe(1);
    db.close();
  });

  it('deletes the Claude connections and tokens of a deleted person, and only theirs', () => {
    const db = openDatabase(databaseAt(6, "INSERT INTO person (email) VALUES ('ana@gmail.com'), ('dan@gmail.com');"));
    db.exec(`
      INSERT INTO claude_connection (person_id, client, created_at) VALUES
        (1, 'claude', '2027-01-01T10:00:00.000Z'), (2, 'claude_code', '2027-01-01T10:00:00.000Z');
      INSERT INTO claude_token (token_hash, connection_id, kind, expires_at) VALUES
        ('a', 1, 'access', '2027-01-01T11:00:00.000Z'), ('b', 1, 'refresh', '2027-04-01T10:00:00.000Z'),
        ('c', 2, 'access', '2027-01-01T11:00:00.000Z');
      DELETE FROM person WHERE id = 1;`);
    expect(db.prepare('SELECT id FROM claude_connection').all()).toEqual([{ id: 2 }]);
    expect(db.prepare('SELECT token_hash FROM claude_token').all()).toEqual([{ token_hash: 'c' }]);
    db.close();
  });
});
