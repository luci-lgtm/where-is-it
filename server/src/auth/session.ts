import { createHash, randomBytes } from 'node:crypto';
import type { Person } from '../../../shared/actions.ts';
import type { Db } from '../db.ts';

const LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;

export const randomToken = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');

const expiry = (now: Date) => new Date(now.getTime() + LIFETIME_MS).toISOString();

export function createSession(db: Db, personId: number, now = new Date()): string {
  const token = randomToken();
  db.prepare('DELETE FROM session WHERE expires_at <= ?').run(now.toISOString());
  db.prepare('INSERT INTO session (token_hash, person_id, expires_at) VALUES (?, ?, ?)').run(
    sha256(token),
    personId,
    expiry(now),
  );
  return token;
}

/** The person behind a token, extending the session. Removed people have no sessions. */
export function personForToken(db: Db, token: string, now = new Date()): Person | undefined {
  const hash = sha256(token);
  const person = db
    .prepare(
      `SELECT person.id, person.email, person.name, person.picture_url
       FROM session JOIN person ON person.id = session.person_id
       WHERE session.token_hash = ? AND session.expires_at > ?`,
    )
    .get(hash, now.toISOString()) as Person | undefined;
  if (person) db.prepare('UPDATE session SET expires_at = ? WHERE token_hash = ?').run(expiry(now), hash);
  return person;
}

export function endSession(db: Db, token: string) {
  db.prepare('DELETE FROM session WHERE token_hash = ?').run(sha256(token));
}
