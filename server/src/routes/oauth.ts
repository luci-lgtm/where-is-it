import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Google } from '../auth/google.ts';
import { oneTimeStore } from '../auth/one-time.ts';
import { signIn } from '../auth/people.ts';
import { randomToken, sha256 } from '../auth/session.ts';
import { acceptsReturn, clientFor, type Client } from '../claude/clients.ts';
import { ACCESS_SECONDS, createConnection, refreshTokens, type Tokens } from '../claude/connections.ts';
import { consentPage, errorPage, refusalPage } from '../claude/pages.ts';
import { googleReturn, siteFor, type Config, type Site } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';

const REQUEST_MS = 10 * 60 * 1000;
const CODE_MS = 60 * 1000;
const FORM_BYTES = 16 * 1024;
const COOKIE = 'connect_claude';

/** What Claude asked for, checked. */
interface Request {
  client: Client;
  clientId: string;
  returnTo: string;
  state?: string;
  challenge: string;
  site: Site;
}
/** `browser` is the hash of the cookie given to the browser that started. */
type Started = Request & { browser: string; nonce: string };
type Waiting = Request & { browser: string; personId: number };
type Granted = Request & { personId: number };

const text = z.string().min(1);
const codeForm = z.object({ code: text, code_verifier: text, client_id: text, redirect_uri: text });
const refreshForm = z.object({ refresh_token: text, client_id: text });

export const toolsAddress = (site: Site) => `${site.publicUrl}/mcp`;
/** The header that tells Claude where to learn how to sign in. */
export const signInHint = (site: Site) =>
  `Bearer resource_metadata="${site.publicUrl}/.well-known/oauth-protected-resource/mcp"`;

export function oauthRoutes(app: FastifyInstance, deps: { db: Db; config: Config; google: Google; now: () => Date }) {
  const { db, config, google, now } = deps;
  const started = oneTimeStore<Started>(REQUEST_MS, now);
  const waiting = oneTimeStore<Waiting>(REQUEST_MS, now);
  const codes = oneTimeStore<Granted>(CODE_MS, now);

  const sameBrowser = (request: FastifyRequest, expected: string) => {
    const cookie = new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(request.headers.cookie ?? '')?.[1];
    return cookie !== undefined && sha256(cookie) === expected;
  };
  const cookie = (site: Site, value: string, seconds: number) =>
    `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${site.publicUrl.startsWith('https:') ? '; Secure' : ''}`;

  function returnToClaude(reply: FastifyReply, to: Pick<Request, 'returnTo' | 'state' | 'site'>, result: { code: string } | { error: string }) {
    const url = new URL(to.returnTo);
    for (const [name, value] of Object.entries(result)) url.searchParams.set(name, value);
    if (to.state !== undefined) url.searchParams.set('state', to.state);
    url.searchParams.set('iss', to.site.publicUrl);
    return reply.redirect(url.href, 303);
  }

  app.get('/.well-known/oauth-protected-resource/mcp', (request) => {
    const site = siteFor(config, request.headers.host);
    return {
      resource: toolsAddress(site),
      authorization_servers: [site.publicUrl],
      bearer_methods_supported: ['header'],
    };
  });

  app.get('/.well-known/oauth-authorization-server', (request) => {
    const { publicUrl } = siteFor(config, request.headers.host);
    return {
      issuer: publicUrl,
      authorization_endpoint: `${publicUrl}/oauth/authorize`,
      token_endpoint: `${publicUrl}/oauth/token`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    };
  });

  app.get('/oauth/authorize', (request, reply) => {
    // A field sent twice arrives as a list, which no check below accepts.
    const query = request.query as Record<string, unknown>;
    const { client_id: clientId, redirect_uri: returnTo } = query;
    const client = typeof clientId === 'string' ? clientFor(clientId) : undefined;
    if (!client || typeof clientId !== 'string' || typeof returnTo !== 'string' || !acceptsReturn(client, returnTo)) {
      return errorPage(reply, 400, 'Only Claude can be connected here, and this request did not come from it.');
    }

    const site = siteFor(config, request.headers.host);
    const state = typeof query.state === 'string' ? query.state : undefined;
    const refuse = (error: string) => returnToClaude(reply, { returnTo, state, site }, { error });
    const challenge = query.code_challenge;
    if (query.response_type !== 'code') return refuse('unsupported_response_type');
    if (typeof challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return refuse('invalid_request');
    if (query.code_challenge_method !== 'S256') return refuse('invalid_request');
    if (query.resource !== undefined && query.resource !== toolsAddress(site)) return refuse('invalid_target');

    const browser = randomToken();
    const nonce = randomToken();
    const key = started.add({ client, clientId, returnTo, state, challenge, site, browser: sha256(browser), nonce });
    return reply
      // Long enough for Google and then the consent page.
      .header('set-cookie', cookie(site, browser, (2 * REQUEST_MS) / 1000))
      .redirect(google.authUrl(googleReturn(site), key, nonce));
  });

  /** Continues with a sign-in that was started for Claude, after Google. */
  async function afterGoogle(start: Started, code: string | undefined, request: FastifyRequest, reply: FastifyReply) {
    const { browser, nonce, ...asked } = start;
    if (!sameBrowser(request, browser)) return errorPage(reply, 400, 'This was started in another browser.');
    if (!code) return returnToClaude(reply, asked, { error: 'access_denied' });
    try {
      const person = signIn(db, await google.exchange(code, googleReturn(asked.site), nonce));
      const key = waiting.add({ ...asked, browser, personId: person.id });
      return consentPage(reply, { client: asked.client, email: person.email, key, returnTo: asked.returnTo });
    } catch (error) {
      if (error instanceof AppError) return refusalPage(reply);
      request.log.error({ reason: error instanceof Error ? error.message : 'unknown' }, 'sign-in failed');
      return returnToClaude(reply, asked, { error: 'server_error' });
    }
  }

  const stillAllowed = (personId: number) => Boolean(db.prepare('SELECT 1 FROM person WHERE id = ?').get(personId));

  // Forms are accepted for these two addresses only.
  app.register(async (forms) => {
    forms.removeAllContentTypeParsers();
    forms.addContentTypeParser(
      'application/x-www-form-urlencoded',
      { parseAs: 'string', bodyLimit: FORM_BYTES },
      (_request, body, done) => {
        const fields = [...new URLSearchParams(body as string)];
        const once = new Set(fields.map(([name]) => name)).size === fields.length;
        if (once) done(null, Object.fromEntries(fields));
        else done(new AppError('invalid_input', 'A field was sent twice'));
      },
    );

    const failed = (error: unknown, request: FastifyRequest) => {
      const status = error instanceof AppError ? error.status : ((error as { statusCode?: number }).statusCode ?? 500);
      if (status < 500) return false;
      const { name, stack } = error as Error;
      request.log.error({ type: name, stack }, 'unexpected error');
      return true;
    };

    forms.post('/oauth/consent', {
      errorHandler: (error, request, reply) => {
        const broken = failed(error, request);
        errorPage(reply, broken ? 500 : 400, broken ? 'Something went wrong on the laptop.' : 'The answer was not understood.');
      },
    }, (request, reply) => {
      const form = (request.body ?? {}) as Record<string, string>;
      const wait = form.key ? waiting.take(form.key) : undefined;
      if (!wait) return errorPage(reply, 400, 'This page was already used, or was open for too long.');
      const { browser, ...asked } = wait;
      if (!sameBrowser(request, browser)) return errorPage(reply, 400, 'This was started in another browser.');
      if (form.decision !== 'allow' && form.decision !== 'cancel') return errorPage(reply, 400, 'The answer was not understood.');

      reply.header('set-cookie', cookie(asked.site, '', 0));
      if (form.decision === 'cancel') return returnToClaude(reply, asked, { error: 'access_denied' });
      if (!stillAllowed(asked.personId)) return refusalPage(reply);
      return returnToClaude(reply, asked, { code: codes.add(asked) });
    });

    forms.post('/oauth/token', {
      errorHandler: (error, request, reply) => {
        const broken = failed(error, request);
        reply.status(broken ? 500 : 400).send({ error: broken ? 'server_error' : 'invalid_request' });
      },
    }, (request, reply) => {
      const refuse = (error: string) => reply.status(400).send({ error });
      const answer = (tokens: Tokens | undefined) =>
        tokens
          ? {
              access_token: tokens.access,
              token_type: 'Bearer',
              expires_in: ACCESS_SECONDS,
              refresh_token: tokens.refresh,
            }
          : refuse('invalid_grant');

      const body = (request.body ?? {}) as Record<string, string>;
      if (!body.grant_type) return refuse('invalid_request');
      if (body.grant_type !== 'authorization_code' && body.grant_type !== 'refresh_token') return refuse('unsupported_grant_type');
      if (!body.client_id) return refuse('invalid_request');
      const client = clientFor(body.client_id);
      if (!client) return refuse('invalid_client');
      if (body.resource !== undefined && body.resource !== toolsAddress(siteFor(config, request.headers.host))) {
        return refuse('invalid_target');
      }

      if (body.grant_type === 'refresh_token') {
        const form = refreshForm.safeParse(body);
        return form.success ? answer(refreshTokens(db, form.data.refresh_token, client, now())) : refuse('invalid_request');
      }

      const form = codeForm.safeParse(body);
      if (!form.success) return refuse('invalid_request');
      const grant = codes.take(form.data.code);
      const matches =
        grant &&
        grant.clientId === form.data.client_id &&
        grant.returnTo === form.data.redirect_uri &&
        grant.challenge === sha256(form.data.code_verifier) &&
        stillAllowed(grant.personId);
      return answer(matches ? createConnection(db, grant.personId, client, now()) : undefined);
    });
  });

  return { takeStarted: started.take, afterGoogle };
}

export type ClaudeSignIn = ReturnType<typeof oauthRoutes>;
