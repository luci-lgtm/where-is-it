import type { ClaudeConnection, Person } from '../../../shared/actions.ts';
import { randomToken, sha256 } from '../auth/session.ts';
import type { Db } from '../db.ts';
import type { Client } from './clients.ts';

export const ACCESS_SECONDS = 60 * 60;
const REFRESH_MS = 90 * 24 * 60 * 60 * 1000;
/** How long a used refresh token still works, in case the answer was lost on the way. */
const REUSE_MS = 60 * 1000;

export interface Tokens {
  access: string;
  refresh: string;
}

const after = (now: Date, ms: number) => new Date(now.getTime() + ms).toISOString();

function issue(db: Db, connectionId: number, now: Date): Tokens {
  const add = db.prepare('INSERT INTO claude_token (token_hash, connection_id, kind, expires_at) VALUES (?, ?, ?, ?)');
  const tokens = { access: randomToken(), refresh: randomToken() };
  add.run(sha256(tokens.access), connectionId, 'access', after(now, ACCESS_SECONDS * 1000));
  add.run(sha256(tokens.refresh), connectionId, 'refresh', after(now, REFRESH_MS));
  return tokens;
}

export function createConnection(db: Db, personId: number, client: Client, now: Date): Tokens {
  return db.transaction(() => {
    db.prepare('DELETE FROM claude_token WHERE expires_at <= ?').run(now.toISOString());
    db.prepare('DELETE FROM claude_connection WHERE id NOT IN (SELECT connection_id FROM claude_token)').run();
    const { lastInsertRowid } = db
      .prepare('INSERT INTO claude_connection (person_id, client, created_at) VALUES (?, ?, ?)')
      .run(personId, client, now.toISOString());
    return issue(db, Number(lastInsertRowid), now);
  })();
}

/** The person Claude acts for. Removed people have no connections. */
export function personForClaude(db: Db, token: string, now: Date): Person | undefined {
  return db
    .prepare(
      `SELECT person.id, person.email, person.name, person.picture_url
       FROM claude_token
       JOIN claude_connection ON claude_connection.id = claude_token.connection_id
       JOIN person ON person.id = claude_connection.person_id
       WHERE claude_token.token_hash = ? AND claude_token.kind = 'access' AND claude_token.expires_at > ?`,
    )
    .get(sha256(token), now.toISOString()) as Person | undefined;
}

/** A new pair for a refresh token, or nothing when it is refused. */
export function refreshTokens(db: Db, token: string, client: Client, now: Date): Tokens | undefined {
  return db.transaction(() => {
    const found = db
      .prepare(
        `SELECT claude_token.id, claude_token.connection_id, claude_token.used_at
         FROM claude_token JOIN claude_connection ON claude_connection.id = claude_token.connection_id
         WHERE token_hash = ? AND kind = 'refresh' AND expires_at > ? AND client = ?`,
      )
      .get(sha256(token), now.toISOString(), client) as
      | { id: number; connection_id: number; used_at: string | null }
      | undefined;
    if (!found) return undefined;
    if (found.used_at && now.getTime() - Date.parse(found.used_at) >= REUSE_MS) {
      // Claude has had its new one for a while, so this copy is probably stolen.
      endConnection(db, found.connection_id);
      return undefined;
    }
    if (!found.used_at) db.prepare('UPDATE claude_token SET used_at = ? WHERE id = ?').run(now.toISOString(), found.id);
    return issue(db, found.connection_id, now);
  })();
}

/** What a person sees in settings. Without one that has run out: it can no longer do anything. */
export function connectionsOf(db: Db, personId: number, now: Date): ClaudeConnection[] {
  return db
    .prepare(
      `SELECT id, client, created_at FROM claude_connection
       WHERE person_id = ? AND id IN (SELECT connection_id FROM claude_token WHERE expires_at > ?) ORDER BY id`,
    )
    .all(personId, now.toISOString()) as ClaudeConnection[];
}

/** Ends a connection, and with it its tokens. */
export function endConnection(db: Db, id: number) {
  db.prepare('DELETE FROM claude_connection WHERE id = ?').run(id);
}
