import cors from '@fastify/cors';
import Fastify, { type FastifyError } from 'fastify';
import { z } from 'zod';
import type { Person } from '../../shared/actions.ts';
import { actions } from './actions/index.ts';
import type { Registry } from './actions/run.ts';
import type { Google } from './auth/google.ts';
import type { Model } from './assistant/model.ts';
import { ensureOwner } from './auth/people.ts';
import { personForToken } from './auth/session.ts';
import { personForClaude } from './claude/connections.ts';
import { siteFor, type Config } from './config.ts';
import type { Db } from './db.ts';
import { AppError } from './errors.ts';
import { actionRoutes } from './routes/actions.ts';
import { createLive } from './live.ts';
import type { Send } from './notifications/push.ts';
import { pushRoutes } from './routes/push.ts';
import { assistantRoutes } from './routes/assistant.ts';
import { authRoutes } from './routes/auth.ts';
import { changeRoutes } from './routes/changes.ts';
import { claudeRoutes } from './routes/claude.ts';
import { eventRoutes } from './routes/events.ts';
import { oauthRoutes, signInHint } from './routes/oauth.ts';
import { snapshotRoutes } from './routes/snapshot.ts';
import { createSaving } from './saving.ts';

declare module 'fastify' {
  interface FastifyRequest {
    person?: Person;
    token?: string;
  }
}

/** Everything else needs a signed-in person: Claude's token for the tools, an app session for the rest. */
const PUBLIC_ROUTES = new Set([
  '/api/health',
  '/api/auth/google',
  '/api/auth/google/callback',
  '/api/auth/session',
  '/.well-known/oauth-protected-resource/mcp',
  '/.well-known/oauth-authorization-server',
  '/oauth/authorize',
  '/oauth/consent',
  '/oauth/token',
]);

export interface Dependencies {
  db: Db;
  config: Config;
  google: Google;
  registry?: Registry;
  /** How notifications leave the laptop; none are sent without it. */
  send?: Send;
  /** The language model, which may be off. */
  model: Model;
  now?: () => Date;
  /** Logs to the console, or to the stream given. */
  log?: boolean | { write(line: string): void };
}

export async function buildApp({ db, config, google, registry = actions, send = async () => 'failed', model, now = () => new Date(), log }: Dependencies) {
  const app = Fastify({
    // Addresses are logged without their query, which can hold sign-in codes.
    logger: log
      ? {
          serializers: { req: (r) => ({ method: r.method, path: r.url.split('?')[0] }) },
          ...(log !== true && { stream: log }),
        }
      : false,
  });
  ensureOwner(db, config.ownerEmail);

  const sites = [config.site, ...(config.devSite ? [config.devSite] : [])];
  await app.register(cors, {
    origin: sites.map((site) => new URL(site.appUrl).origin),
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['authorization', 'content-type'],
  });

  app.addHook('onRequest', async (request, reply) => {
    // The route pattern, not the raw address: unknown paths stay closed too.
    if (request.method === 'OPTIONS' || PUBLIC_ROUTES.has(request.routeOptions.url ?? '')) return;
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
    const forClaude = request.routeOptions.url === '/mcp';
    const person = token ? (forClaude ? personForClaude : personForToken)(db, token, now()) : undefined;
    if (!person && forClaude) reply.header('www-authenticate', signInHint(siteFor(config, request.headers.host)));
    if (!person) throw new AppError('not_signed_in', 'Please sign in');
    request.person = person;
    request.token = token;
  });

  app.addHook('onSend', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    const send = (status: number, code: string, message: string, details?: unknown) =>
      reply.status(status).send({ error: { code, message, details } });

    if (error instanceof AppError) return send(error.status, error.code, error.message, error.details);
    if (error instanceof z.ZodError) {
      return send(400, 'invalid_input', 'Some fields are not valid', error.issues.map((i) => i.path.join('.')));
    }
    const status = 'statusCode' in error ? (error.statusCode ?? 500) : 500;
    if (status < 500) return send(status, 'invalid_input', error.message);
    // Only these: errors from libraries can carry the request, with its secrets, in other fields.
    request.log.error({ type: error.name, stack: error.stack }, 'unexpected error');
    return send(500, 'internal', 'Something went wrong on the laptop');
  });

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ error: { code: 'not_found', message: 'Not found' } }),
  );

  app.get('/api/health', () => ({ ok: true }));
  const claude = oauthRoutes(app, { db, config, google, now });
  authRoutes(app, { db, config, google, claude, now });
  const live = createLive(db, now);
  const saving = createSaving({ db, live, send });
  claudeRoutes(app, { db, config, registry, saving, now });
  actionRoutes(app, { db, registry, now, live, saving, model });
  pushRoutes(app, { db, publicKey: config.push?.publicKey ?? null });
  eventRoutes(app, { live });
  snapshotRoutes(app, { db, now });
  changeRoutes(app, { db });
  assistantRoutes(app, { db, model, now });

  return app;
}
