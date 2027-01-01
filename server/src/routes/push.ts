import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { isPushService } from '../notifications/push.ts';

const endpoint = z.string().max(1000).refine(isPushService);
const key = z.string().regex(/^[A-Za-z0-9_-]{16,200}={0,2}$/);
const subscription = z.strictObject({ endpoint, keys: z.strictObject({ p256dh: key, auth: key }) });

export function pushRoutes(app: FastifyInstance, { db, publicKey }: { db: Db; publicKey: string | null }) {
  app.get('/api/push/key', () => ({ key: publicKey }));

  app.put('/api/push', (request) => {
    const { endpoint, keys } = subscription.parse(request.body);
    const { n } = db.prepare('SELECT count(*) AS n FROM push_subscription').get() as { n: number };
    if (n >= 100) throw new AppError('invalid_input', 'Too many devices');
    db.prepare(
      `INSERT INTO push_subscription (person_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET person_id = excluded.person_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    ).run(request.person!.id, endpoint, keys.p256dh, keys.auth);
    return { ok: true };
  });

  app.delete('/api/push', (request) => {
    const body = z.strictObject({ endpoint: z.string() }).parse(request.body);
    db.prepare('DELETE FROM push_subscription WHERE endpoint = ?').run(body.endpoint);
    return { ok: true };
  });
}
