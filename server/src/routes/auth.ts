import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Google } from '../auth/google.ts';
import { signIn } from '../auth/people.ts';
import { createSession, endSession, randomToken, sha256 } from '../auth/session.ts';
import type { Config, Site } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';

const STATE_MS = 10 * 60 * 1000;
const CODE_MS = 60 * 1000;
const MAX_PENDING = 500;

/** Short-lived, single-use values kept in memory. */
function oneTimeStore<T>(lifetimeMs: number, now: () => Date) {
  const items = new Map<string, { value: T; expires: number }>();
  return {
    add(value: T): string {
      // The sign-in page is public: never let it fill the memory.
      if (items.size >= MAX_PENDING) items.delete(items.keys().next().value!);
      const key = randomToken();
      items.set(key, { value, expires: now().getTime() + lifetimeMs });
      return key;
    },
    take(key: string): T | undefined {
      const item = items.get(key);
      items.delete(key);
      return item && item.expires > now().getTime() ? item.value : undefined;
    },
  };
}

const startQuery = z.object({ challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
const callbackQuery = z.object({ state: z.string(), code: z.string().optional(), error: z.string().optional() });
const sessionBody = z.strictObject({ code: z.string().min(1), verifier: z.string().min(43).max(128) });

export function authRoutes(app: FastifyInstance, deps: { db: Db; config: Config; google: Google; now: () => Date }) {
  const { db, config, google, now } = deps;
  const pending = oneTimeStore<{ challenge: string; nonce: string; site: Site }>(STATE_MS, now);
  const codes = oneTimeStore<{ personId: number; challenge: string }>(CODE_MS, now);

  // Picks between the two configured sites only; the request never supplies an address.
  const siteFor = (request: FastifyRequest): Site =>
    config.devSite && request.headers.host === new URL(config.devSite.publicUrl).host ? config.devSite : config.site;
  const redirectUri = (site: Site) => `${site.publicUrl}/api/auth/google/callback`;

  app.get('/api/auth/google', (request, reply) => {
    const { challenge } = startQuery.parse(request.query);
    const site = siteFor(request);
    const nonce = randomToken();
    const state = pending.add({ challenge, nonce, site });
    return reply.redirect(google.authUrl(redirectUri(site), state, nonce));
  });

  app.get('/api/auth/google/callback', async (request, reply) => {
    const query = callbackQuery.safeParse(request.query);
    const started = query.success ? pending.take(query.data.state) : undefined;
    const back = (hash: string, site = started?.site ?? siteFor(request)) =>
      reply.redirect(`${site.appUrl}#${hash}`);

    if (!query.success || !started || !query.data.code) return back('login_error=failed');
    try {
      const identity = await google.exchange(query.data.code, redirectUri(started.site), started.nonce);
      const person = signIn(db, identity);
      return back(`login=${codes.add({ personId: person.id, challenge: started.challenge })}`);
    } catch (error) {
      if (error instanceof AppError) return back(`login_error=${error.code}`);
      request.log.error({ reason: error instanceof Error ? error.message : 'unknown' }, 'sign-in failed');
      return back('login_error=failed');
    }
  });

  app.post('/api/auth/session', (request) => {
    const { code, verifier } = sessionBody.parse(request.body);
    const grant = codes.take(code);
    if (!grant || sha256(verifier) !== grant.challenge) {
      throw new AppError('not_signed_in', 'Sign-in expired. Please try again');
    }
    const token = createSession(db, grant.personId, now());
    const person = db.prepare('SELECT id, email, name, picture_url FROM person WHERE id = ?').get(grant.personId);
    return { token, person };
  });

  app.get('/api/me', (request) => ({ person: request.person }));

  app.post('/api/logout', (request) => {
    endSession(db, request.token!);
    return { ok: true };
  });
}
