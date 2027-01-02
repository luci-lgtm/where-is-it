import { createMcpHandler } from '@modelcontextprotocol/server';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ClaudeConnections, Person } from '../../../shared/actions.ts';
import type { Registry } from '../actions/run.ts';
import { createChanges } from '../claude/changes.ts';
import { connectionsOf, endConnection } from '../claude/connections.ts';
import { createTools } from '../claude/tools.ts';
import { siteFor, type Config } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import type { Saving } from '../saving.ts';
import { toolsAddress } from './oauth.ts';

/** The headers the protocol uses. The others, with the token, stay here. */
const PROTOCOL_HEADERS = ['accept', 'content-type', 'mcp-protocol-version', 'mcp-method', 'mcp-name'];

const params = z.object({ id: z.coerce.number().int().positive() });

export function claudeRoutes(
  app: FastifyInstance,
  { db, config, registry, saving, now }: { db: Db; config: Config; registry: Registry; saving: Saving; now: () => Date },
) {
  const changes = createChanges({ db, registry, saving, now });
  const tools = createMcpHandler(({ authInfo }) => createTools({ db, person: authInfo!.extra!.person as Person, changes, now, log: app.log }), {
    // The package would otherwise write to the console, possibly with what was sent.
    logger: {},
    onerror: (error) => app.log.warn({ type: error.name }, 'request from Claude refused'),
  });

  app.post('/mcp', (request) => {
    const headers = new Headers();
    for (const name of PROTOCOL_HEADERS) {
      const value = request.headers[name];
      if (typeof value === 'string') headers.set(name, value);
    }
    const address = toolsAddress(siteFor(config, request.headers.host));
    return tools.fetch(new Request(address, { method: 'POST', headers }), {
      parsedBody: request.body,
      // Already checked in app.ts; the package only hands it on, so the token stays out.
      authInfo: { token: '', clientId: '', scopes: [], extra: { person: request.person! } },
    });
  });

  app.route({
    method: ['GET', 'PUT', 'PATCH', 'DELETE'],
    url: '/mcp',
    handler: (_request, reply) =>
      reply.status(405).header('allow', 'POST').send({ error: { code: 'invalid_input', message: 'Use POST' } }),
  });

  app.get('/api/claude', (request): ClaudeConnections => ({
    address: toolsAddress(siteFor(config, request.headers.host)),
    connections: connectionsOf(db, request.person!.id, now()),
  }));

  app.delete('/api/claude/:id', (request) => {
    const { id } = params.parse(request.params);
    const own = connectionsOf(db, request.person!.id, now()).some((connection) => connection.id === id);
    if (!own) throw new AppError('not_found', 'It is not connected any more');
    endConnection(db, id);
    return { ok: true };
  });

  // Open streams would otherwise keep the server from stopping.
  app.addHook('preClose', () => tools.close());
}
