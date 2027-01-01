import { PassThrough } from 'node:stream';
import { sha256 } from './auth/session.ts';
import type { Db } from './db.ts';

const HEARTBEAT_MS = 20_000;

/** Tells every open app that something changed, so that it reloads. */
export function createLive(db: Db, now: () => Date) {
  const streams = new Map<PassThrough, string>(); // stream → session token hash
  const signedIn = db.prepare('SELECT 1 FROM session WHERE token_hash = ? AND expires_at > ?');

  const revision = () => (db.prepare('SELECT ifnull(max(id), 0) AS n FROM change').get() as { n: number }).n;
  const message = () => `data: ${JSON.stringify({ revision: revision() })}\n\n`;

  /** Writes to every stream whose person still has access, and closes the others. */
  function send(text: string) {
    for (const [stream, hash] of streams) {
      if (signedIn.get(hash, now().toISOString())) stream.write(text);
      else {
        streams.delete(stream);
        stream.end();
      }
    }
  }

  // Also carries the revision, so that an import made outside the server is noticed.
  const heartbeat = setInterval(() => send(message()), HEARTBEAT_MS);
  heartbeat.unref();

  return {
    open(token: string) {
      const stream = new PassThrough();
      streams.set(stream, sha256(token));
      stream.on('close', () => streams.delete(stream));
      stream.write(message()); // covers anything missed while disconnected
      return stream;
    },
    announce: () => send(message()),
    close() {
      clearInterval(heartbeat);
      for (const stream of streams.keys()) stream.end();
      streams.clear();
    },
  };
}

export type Live = ReturnType<typeof createLive>;
