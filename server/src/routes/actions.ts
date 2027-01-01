import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actionRequest } from '../../../shared/actions.ts';
import { runActions, type Registry } from '../actions/run.ts';
import { undoChange } from '../actions/undo.ts';
import type { Db } from '../db.ts';
import type { Live } from '../live.ts';
import type { Send } from '../notifications/push.ts';
import { announceLow, runningLow } from '../notifications/shopping-alert.ts';

const params = z.object({ id: z.coerce.number().int().positive() });

export function actionRoutes(app: FastifyInstance, deps: { db: Db; registry: Registry; now: () => Date; live: Live; send: Send }) {
  const { db, registry, now, live, send } = deps;

  app.post('/api/actions', (request) => {
    const low = runningLow(db);
    const changes = runActions(db, registry, request.person!, actionRequest.parse(request.body), now());
    live.announce(); // after the transaction: only saved changes are announced
    announceLow(db, send, low);
    return { changes };
  });

  app.post('/api/changes/:id/undo', (request) => {
    const changes = [undoChange(db, request.person!, params.parse(request.params).id, now())];
    live.announce();
    return { changes };
  });
}
