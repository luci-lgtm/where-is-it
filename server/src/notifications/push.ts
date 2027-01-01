import { sendNotification, WebPushError } from 'web-push';
import type { PushKeys } from '../config.ts';
import type { Db } from '../db.ts';

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface Message {
  title: string;
  body: string;
  /** The page to open, as the app's hash route. */
  url: string;
}

export type Send = (subscription: Subscription, message: Message) => Promise<'sent' | 'gone' | 'failed'>;

const DAY_SECONDS = 24 * 60 * 60;

/** The server only ever calls these, whatever a signed-in browser asks it to store. */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

export function isPushService(endpoint: string) {
  if (!URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((host) => host.test(url.hostname));
}

export function createSend(keys: PushKeys): Send {
  return async ({ endpoint, p256dh, auth }, message) => {
    try {
      await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
        vapidDetails: keys,
        TTL: DAY_SECONDS,
        timeout: 10_000,
      });
      return 'sent';
    } catch (error) {
      if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return 'gone';
      const reason = error instanceof WebPushError ? error.statusCode : (error as Error).message;
      console.warn('A notification was not delivered:', reason);
      return 'failed';
    }
  };
}

/** Sends to every device that wants notifications; true if at least one received it. */
export async function notify(db: Db, send: Send, message: Message) {
  const subscriptions = db.prepare('SELECT endpoint, p256dh, auth FROM push_subscription').all() as Subscription[];
  const results = await Promise.all(
    subscriptions.map(async (subscription) => {
      const result = await send(subscription, message);
      if (result === 'gone') db.prepare('DELETE FROM push_subscription WHERE endpoint = ?').run(subscription.endpoint);
      return result;
    }),
  );
  return results.includes('sent');
}
