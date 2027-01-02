import { createMcpHandler } from '@modelcontextprotocol/server';
import type { FastifyInstance } from 'fastify';
import { createTools } from '../claude/tools.ts';
import { siteFor, type Config } from '../config.ts';
import type { Db } from '../db.ts';
import { toolsAddress } from './oauth.ts';

/** The headers the protocol uses. The others, with the token, stay here. */
const PROTOCOL_HEADERS = ['accept', 'content-type', 'mcp-protocol-version', 'mcp-method', 'mcp-name'];

export function claudeRoutes(app: FastifyInstance, { db, config, now }: { db: Db; config: Config; now: () => Date }) {
  const tools = createMcpHandler(() => createTools({ db, now, log: app.log }), {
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
    return tools.fetch(new Request(address, { method: 'POST', headers }), { parsedBody: request.body });
  });

  app.route({
    method: ['GET', 'PUT', 'PATCH', 'DELETE'],
    url: '/mcp',
    handler: (_request, reply) =>
      reply.status(405).header('allow', 'POST').send({ error: { code: 'invalid_input', message: 'Use POST' } }),
  });

  // Open streams would otherwise keep the server from stopping.
  app.addHook('preClose', () => tools.close());
}
