// The real server with a throwaway database and a pretend Google, for browser tests only.
// It is not part of the server image.
import { generateVAPIDKeys } from 'web-push';
import { buildApp } from '../src/app.ts';
import type { Google } from '../src/auth/google.ts';
import { openDatabase } from '../src/db.ts';
import { importPlan } from '../src/import-plan.ts';
import { config, owner } from './helpers.ts';
import { samplePlan } from './sample-plan.ts';

const google: Google = {
  authUrl: (redirectUri, state) => `${redirectUri}?state=${state}&code=e2e`,
  exchange: async () => owner,
};

const db = openDatabase(':memory:');
const app = await buildApp({
  db,
  config: {
    ...config,
    site: config.devSite!,
    push: { ...generateVAPIDKeys(), subject: 'https://example.github.io/' },
  },
  google,
});
// Stands in for running the import command.
app.post('/api/test/import', (request) => importPlan(db, samplePlan(), request.person!));
await app.listen({ host: '127.0.0.1', port: 3000 });
