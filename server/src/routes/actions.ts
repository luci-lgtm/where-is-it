import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actionRequest } from '../../../shared/actions.ts';
import { runActions, type Registry } from '../actions/run.ts';
import { undoChange } from '../actions/undo.ts';
import type { Db } from '../db.ts';

const params = z.object({ id: z.coerce.number().int().positive() });

export function actionRoutes(app: FastifyInstance, deps: { db: Db; registry: Registry; now: () => Date }) {
  const { db, registry, now } = deps;

  app.post('/api/actions', (request) => ({
    changes: runActions(db, registry, request.person!, actionRequest.parse(request.body), now()),
  }));

  app.post('/api/changes/:id/undo', (request) => ({
    changes: [undoChange(db, request.person!, params.parse(request.params).id, now())],
  }));
}
