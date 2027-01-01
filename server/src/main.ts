import { buildApp } from './app.ts';
import { createModel } from './assistant/model.ts';
import { createGoogle } from './auth/google.ts';
import { readConfig } from './config.ts';
import { openDatabase } from './db.ts';
import { scheduleExpiryChecks } from './notifications/expiry-check.ts';
import { createSend } from './notifications/push.ts';

const config = readConfig();
const db = openDatabase(config.dbPath);
const send = config.push ? createSend(config.push) : undefined;
const app = await buildApp({ db, config, google: createGoogle(config), send, model: createModel(config.modelUrl), log: true });
const stopChecks = send ? scheduleExpiryChecks(db, send) : () => {};

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    stopChecks();
    await app.close();
    db.close();
    process.exit(0);
  });
}

await app.listen({ host: '0.0.0.0', port: config.port });
