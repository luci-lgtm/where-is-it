// The real server with a throwaway database and a pretend Google, for browser tests only.
// It is not part of the server image.
import { rmSync } from 'node:fs';
import { generateVAPIDKeys } from 'web-push';
import type { ActionRequest } from '../../shared/actions.ts';
import { actions } from '../src/actions/index.ts';
import { runActions } from '../src/actions/run.ts';
import { buildApp } from '../src/app.ts';
import type { Google } from '../src/auth/google.ts';
import { openDatabase } from '../src/db.ts';
import { updateMap } from '../src/import-plan.ts';
import { floorPlan } from '../../shared/floor-plan.ts';
import { config, fakeModel, owner } from './helpers.ts';
import { samplePlan } from './sample-plan.ts';

const google: Google = {
  authUrl: (redirectUri, state) => `${redirectUri}?state=${state}&code=e2e`,
  exchange: async () => owner,
};

// A file, so that the layout test can run the update command on it.
const path = process.env.DB_PATH;
if (path && !path.startsWith('/tmp/')) throw new Error('Only a temporary database is ever used');
if (path) for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, { force: true });
const db = openDatabase(path ?? ':memory:');
const app = await buildApp({
  db,
  config: {
    ...config,
    site: config.devSite!,
    push: { ...generateVAPIDKeys(), subject: 'https://example.github.io/' },
  },
  google,
  model: fakeModel(({ text }) =>
    text === 'Olive oil'
      ? { tags: ['cooking'] }
      : {
          changes: text.startsWith('Honey')
            ? [
                { what: 'left', product: 'Honey', quantity: 1, is_food: true },
                { what: 'delete', product: 'Tea', is_food: true },
              ]
            : [
                { what: 'put', product: 'Honey', quantity: 2, unit: 'pack', place: 'Shed', expires: { day: 10 }, is_food: true },
                { what: 'to_buy', product: 'Tea', is_food: true },
              ],
        },
  ),
});
// Stands in for Claude preparing and saving, as the signed-in person.
app.post('/api/test/claude', (request) =>
  runActions(db, actions, request.person!, { source: 'claude', actions: request.body as ActionRequest['actions'] }),
);
// Stands in for running the import command.
app.post('/api/test/import', (request) => updateMap(db, [floorPlan.parse(samplePlan())], request.person!).change);
await app.listen({ host: '127.0.0.1', port: 3000 });
