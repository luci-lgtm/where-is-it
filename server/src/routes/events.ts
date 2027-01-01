import type { FastifyInstance } from 'fastify';
import type { Live } from '../live.ts';

export function eventRoutes(app: FastifyInstance, { live }: { live: Live }) {
  app.get('/api/events', (request, reply) =>
    reply.header('content-type', 'text/event-stream').send(live.open(request.token!)),
  );
  // Open streams would otherwise keep the server from stopping.
  app.addHook('preClose', async () => live.close());
}
