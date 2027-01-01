import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db.ts';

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
});
