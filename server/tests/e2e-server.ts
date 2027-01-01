// The real server with a throwaway database and a pretend Google, for browser tests only.
// It is not part of the server image.
import { generateVAPIDKeys } from 'web-push';
import { buildApp } from '../src/app.ts';
import type { Google } from '../src/auth/google.ts';
import { openDatabase } from '../src/db.ts';
import { config, owner } from './helpers.ts';

const google: Google = {
  authUrl: (redirectUri, state) => `${redirectUri}?state=${state}&code=e2e`,
  exchange: async () => owner,
};

const app = await buildApp({
  db: openDatabase(':memory:'),
  config: {
    ...config,
    site: config.devSite!,
    push: { ...generateVAPIDKeys(), subject: 'https://example.github.io/' },
  },
  google,
});
await app.listen({ host: '127.0.0.1', port: 3000 });
