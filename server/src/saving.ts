import type { Db } from './db.ts';
import type { Live } from './live.ts';
import type { Send } from './notifications/push.ts';
import { announceLow, runningLow } from './notifications/shopping-alert.ts';

/** Saves something, then tells every open app, and everyone about what now runs low. For the app and Claude alike. */
export const createSaving =
  ({ db, live, send }: { db: Db; live: Live; send: Send }) =>
  <T>(save: () => T): T => {
    const low = runningLow(db);
    const result = save();
    live.announce(); // after the transaction: only saved changes are announced
    announceLow(db, send, low);
    return result;
  };

export type Saving = ReturnType<typeof createSaving>;
