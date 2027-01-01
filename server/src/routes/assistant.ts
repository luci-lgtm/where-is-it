import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { name } from '../../../shared/actions.ts';
import type { AssistantStatus } from '../../../shared/assistant.ts';
import { currentModel } from '../actions/settings.ts';
import { interpret, suggestTags } from '../assistant/interpret.ts';
import type { Model } from '../assistant/model.ts';
import type { Db } from '../db.ts';
import { readSnapshot } from './snapshot.ts';

const instruction = z.strictObject({ text: z.string().trim().min(1).max(1000) });
const item = z.strictObject({ name });

/** Nothing here writes: what was understood goes back to the app, for a person to confirm. */
export function assistantRoutes(app: FastifyInstance, deps: { db: Db; model: Model; now: () => Date }) {
  const { db, model, now } = deps;

  app.get('/api/assistant/models', async (): Promise<AssistantStatus> => {
    const models = await model.installed().catch((): string[] => []);
    const chosen = currentModel(db);
    return { ready: models.includes(chosen), model: chosen, models };
  });

  // Called when the sheet opens, so that the model loads while the person is typing.
  app.post('/api/assistant/wake', async () => {
    await model.wake(currentModel(db));
    return { ok: true };
  });

  app.post('/api/assistant/interpret', async (request) => {
    const { text } = instruction.parse(request.body);
    return { proposals: await interpret(model, currentModel(db), text, readSnapshot(db, now()), now()) };
  });

  app.post('/api/assistant/tags', async (request) => {
    const { name: itemName } = item.parse(request.body);
    return { tags: await suggestTags(model, currentModel(db), itemName, readSnapshot(db, now())) };
  });
}
