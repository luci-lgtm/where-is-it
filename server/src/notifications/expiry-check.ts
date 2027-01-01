import { daysUntil } from '../../../shared/expiry.ts';
import type { Db } from '../db.ts';
import { dueKind, localTime, SEND_FROM_HOUR, type Kind } from '../rules/expiry.ts';
import { notify, type Send } from './push.ts';

// More often than daily so that a laptop that slept catches up soon after waking.
const EVERY_MS = 15 * 60 * 1000;

interface Entry {
  id: number;
  name: string;
  expires_on: string;
}

const TITLES: Record<Kind, string> = { expired: 'Expired', soon: 'Expires soon' };

function when(days: number) {
  if (days <= 0) return 'today or earlier';
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}

/** Sends what is due and not yet announced, one message for each kind. */
export async function checkExpiry(db: Db, send: Send, now: Date) {
  const { date, hour } = localTime(now);
  if (hour < SEND_FROM_HOUR) return;
  const entries = db
    .prepare(
      `SELECT s.id, p.name, s.expires_on FROM stock_entry s JOIN product p ON p.id = s.product_id
       WHERE s.expires_on IS NOT NULL AND s.quantity > 0 ORDER BY s.expires_on, p.name`,
    )
    .all() as Entry[];
  const announced = db.prepare(
    'SELECT 1 FROM sent_notification WHERE stock_entry_id = ? AND expires_on = ? AND kind = ?',
  );

  for (const kind of ['expired', 'soon'] as const) {
    const due = entries.filter(
      (e) => dueKind(e.expires_on, date) === kind && !announced.get(e.id, e.expires_on, kind),
    );
    if (!due.length) continue;
    const body = due.map((e) => `${e.name} (${when(daysUntil(e.expires_on, date))})`).join(', ');
    // Recorded only once somebody has received it; otherwise the next check tries again.
    if (!(await notify(db, send, { title: TITLES[kind], body, url: '#/' }))) continue;
    const record = db.prepare('INSERT OR IGNORE INTO sent_notification VALUES (?, ?, ?)');
    for (const entry of due) record.run(entry.id, entry.expires_on, kind);
  }
}

/** Checks now and then regularly; returns how to stop. */
export function scheduleExpiryChecks(db: Db, send: Send) {
  let running = false;
  const check = () => {
    if (running) return;
    running = true;
    checkExpiry(db, send, new Date())
      .catch((error) => console.error('The expiry check failed:', error))
      .finally(() => (running = false));
  };
  check();
  const timer = setInterval(check, EVERY_MS);
  return () => clearInterval(timer);
}
