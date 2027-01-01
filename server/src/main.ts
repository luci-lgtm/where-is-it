import { buildApp } from './app.ts';
import { createGoogle } from './auth/google.ts';
import { readConfig } from './config.ts';
import { openDatabase } from './db.ts';

const config = readConfig();
const db = openDatabase(config.dbPath);
const app = await buildApp({ db, config, google: createGoogle(config), log: true });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.close();
    db.close();
    process.exit(0);
  });
}

await app.listen({ host: '0.0.0.0', port: config.port });
