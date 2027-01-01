import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actionRequest } from '../../../shared/actions.ts';
import { ASSISTANT_ACTIONS } from '../../../shared/assistant.ts';
import { runActions, type Registry } from '../actions/run.ts';
import { checkSettings } from '../actions/settings.ts';
import { undoChange } from '../actions/undo.ts';
import type { Model } from '../assistant/model.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import type { Live } from '../live.ts';
import type { Send } from '../notifications/push.ts';
import { announceLow, runningLow } from '../notifications/shopping-alert.ts';

const params = z.object({ id: z.coerce.number().int().positive() });

export function actionRoutes(app: FastifyInstance, deps: { db: Db; registry: Registry; now: () => Date; live: Live; send: Send; model: Model }) {
  const { db, registry, now, live, send, model } = deps;

  app.post('/api/actions', async (request) => {
    const body = actionRequest.parse(request.body);
    const refused = body.source === 'assistant' && body.actions.find((a) => !ASSISTANT_ACTIONS.has(a.type));
    if (refused) throw new AppError('invalid_input', `The assistant cannot do this: ${refused.type}`);
    await checkSettings(body.actions, () => model.installed());
    const low = runningLow(db);
    const changes = runActions(db, registry, request.person!, body, now());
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
