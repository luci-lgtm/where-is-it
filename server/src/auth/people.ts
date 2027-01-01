import type { Person } from '../../../shared/actions.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import type { GoogleIdentity } from './google.ts';

/** On an empty access list, adds the owner and records it in the history. */
export function ensureOwner(db: Db, email: string) {
  db.transaction(() => {
    if (db.prepare('SELECT 1 FROM person LIMIT 1').get()) return;
    const id = Number(db.prepare('INSERT INTO person (email) VALUES (?)').run(email).lastInsertRowid);
    const row = db.prepare('SELECT * FROM person WHERE id = ?').get(id);
    db.prepare(
      `INSERT INTO change (person_id, person_name, at, source, action, summary, rows)
       VALUES (?, ?, ?, 'manual', 'person.add', 'Added the owner to the access list', ?)`,
    ).run(id, email, new Date().toISOString(), JSON.stringify([{ table: 'person', id, before: null, after: row }]));
  })();
}

/**
 * Who this Google account is, if they are allowed. Known people are matched by Google's
 * permanent id. A first sign-in matches by email, only when Google vouches for the address.
 */
export function signIn(db: Db, identity: GoogleIdentity): Person {
  const refused = new AppError('not_allowed', 'This address is not on the access list');
  let row = db.prepare('SELECT id FROM person WHERE google_sub = ?').get(identity.sub) as { id: number } | undefined;

  if (!row) {
    const authoritative =
      identity.emailVerified && (identity.email.endsWith('@gmail.com') || Boolean(identity.hostedDomain));
    if (!authoritative) throw refused;
    row = db.prepare('SELECT id FROM person WHERE email = ? AND google_sub IS NULL').get(identity.email) as
      | { id: number }
      | undefined;
    if (!row) throw refused;
  }

  db.prepare('UPDATE person SET google_sub = ?, name = ?, picture_url = ? WHERE id = ?').run(
    identity.sub,
    identity.name ?? null,
    identity.picture ?? null,
    row.id,
  );
  return db.prepare('SELECT id, email, name, picture_url FROM person WHERE id = ?').get(row.id) as Person;
}
