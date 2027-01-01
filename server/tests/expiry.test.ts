import { describe, expect, it } from 'vitest';
import { checkExpiry } from '../src/notifications/expiry-check.ts';
import type { Send } from '../src/notifications/push.ts';
import { dueKind, localTime } from '../src/rules/expiry.ts';
import { inventory } from './inventory.ts';

describe('expiry rules', () => {
  const today = '2027-01-10';
  it.each([
    ['2027-01-14', null], // 4 days
    ['2027-01-13', 'soon'], // 3
    ['2027-01-11', 'soon'], // 1
    ['2027-01-10', 'expired'], // today
    ['2027-01-09', 'expired'], // yesterday
  ])('%s is %s', (expires, kind) => {
    expect(dueKind(expires, today)).toBe(kind);
  });

  it('follows the clock in Bucharest, summer and winter', () => {
    expect(localTime(new Date('2027-01-10T06:59:00Z'))).toEqual({ date: '2027-01-10', hour: 8 });
    expect(localTime(new Date('2027-01-10T07:00:00Z'))).toEqual({ date: '2027-01-10', hour: 9 });
    // The clocks go forward on 28 March 2027 and back on 31 October.
    expect(localTime(new Date('2027-03-28T06:00:00Z'))).toEqual({ date: '2027-03-28', hour: 9 });
    expect(localTime(new Date('2027-10-31T06:00:00Z'))).toEqual({ date: '2027-10-31', hour: 8 });
    expect(localTime(new Date('2027-01-09T22:30:00Z'))).toEqual({ date: '2027-01-10', hour: 0 });
  });
});

const morning = (date: string) => new Date(`${date}T08:00:00Z`); // 10:00 or 11:00 there

async function fridge() {
  const sent: { endpoint: string; title: string; body: string }[] = [];
  const state = { result: 'sent' as Awaited<ReturnType<Send>> };
  const send: Send = async (subscription, message) => {
    sent.push({ endpoint: subscription.endpoint, ...message });
    return state.result;
  };
  const context = await inventory({ send });
  const places = await context.house();
  const subscribe = (endpoint = 'https://fcm.googleapis.com/fcm/send/phone') =>
    context.app.inject({
      method: 'PUT',
      url: '/api/push',
      headers: context.headers,
      payload: { endpoint, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } },
    });
  const food = (name: string, expires_on: string | null) =>
    context.run(
      { type: 'product.create', name, is_food: true },
      { type: 'stock.add', product_id: '$0', place_id: places.kitchen, quantity: 1000, expires_on },
    );
  const check = (date: Date | string) =>
    checkExpiry(context.db, send, typeof date === 'string' ? morning(date) : date);
  return { ...context, ...places, sent, state, subscribe, food, check };
}

describe('expiry messages', () => {
  it('are sent from 09:00, once 3 days ahead and once on the day', async () => {
    const { subscribe, food, check, sent } = await fridge();
    await subscribe();
    await food('Yogurt', '2027-01-13');
    await check(new Date('2027-01-10T06:30:00Z'));
    expect(sent).toEqual([]);
    await check('2027-01-10');
    await check('2027-01-11');
    expect(sent.map((m) => m.body)).toEqual(['Yogurt (in 3 days)']);
    await check('2027-01-13');
    await check('2027-01-14');
    expect(sent.map((m) => m.title)).toEqual(['Expires soon', 'Expired']);
  });

  it('catch up after the laptop slept, with one message', async () => {
    const { subscribe, food, check, sent } = await fridge();
    await subscribe();
    await food('Yogurt', '2027-01-13');
    await food('Cheese', '2027-01-12');
    await check('2027-01-20');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: 'Expired', body: 'Cheese (today or earlier), Yogurt (today or earlier)' });
  });

  it('skip what is used up or has no date', async () => {
    const { subscribe, food, check, sent, run, all } = await fridge();
    await subscribe();
    await food('Eggs', '2027-01-11');
    await run({ type: 'stock.adjust', entry_id: all('stock_entry')[0].id, difference: -1000 });
    await food('Salt', null);
    await check('2027-01-10');
    expect(sent).toEqual([]);
  });

  it('wait until someone can receive them', async () => {
    const { subscribe, food, check, sent, state, db } = await fridge();
    await food('Yogurt', '2027-01-11');
    await check('2027-01-10'); // nobody has notifications on
    await subscribe();
    state.result = 'failed';
    await check('2027-01-10');
    state.result = 'sent';
    await check('2027-01-10');
    await check('2027-01-10');
    expect(sent).toHaveLength(2);
    expect(db.prepare('SELECT * FROM sent_notification').all()).toHaveLength(1);
  });
});

describe('notifications', () => {
  it('announce what the minimum put on the list, once', async () => {
    const { subscribe, run, sent, all, kitchen } = await fridge();
    await subscribe();
    await run(
      { type: 'product.create', name: 'Milk', unit: 'l', minimum: 2000 },
      { type: 'stock.add', product_id: '$0', place_id: kitchen, quantity: 2000 },
    );
    expect(sent).toEqual([]);
    const entry_id = all('stock_entry')[0].id;
    await run({ type: 'stock.adjust', entry_id, difference: -1000 });
    await run({ type: 'stock.adjust', entry_id, difference: -1000 });
    await run({ type: 'shopping.tick', id: all('shopping_entry')[0].id, quantity: 500, place_id: kitchen });
    expect(sent).toMatchObject([{ title: 'Added to the shopping list', body: 'Milk' }]);
  });

  it('forget a device that the push service no longer knows', async () => {
    const { subscribe, food, check, state, db } = await fridge();
    await subscribe();
    await food('Yogurt', '2027-01-11');
    state.result = 'gone';
    await check('2027-01-10');
    expect(db.prepare('SELECT * FROM push_subscription').all()).toEqual([]);
  });

  it('only accept the known push services', async () => {
    const { subscribe } = await fridge();
    for (const endpoint of [
      'https://web.push.apple.com/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
    ]) expect((await subscribe(endpoint)).statusCode).toBe(200);
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://localhost/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilpush.apple.com/x',
      'https://fcm.googleapis.com:8443/x',
    ]) expect((await subscribe(endpoint)).statusCode).toBe(400);
  });

  it('stop for a device that turns them off, and for a removed person', async () => {
    const { subscribe, app, headers, db, run } = await fridge();
    const count = () => db.prepare('SELECT count(*) AS n FROM push_subscription').get();
    const endpoint = 'https://fcm.googleapis.com/fcm/send/phone';
    await subscribe(endpoint);
    await app.inject({ method: 'DELETE', url: '/api/push', headers, payload: { endpoint } });
    expect(count()).toEqual({ n: 0 });
    await subscribe(endpoint);
    db.prepare("INSERT INTO person (email) VALUES ('second@gmail.com')").run();
    const { id } = db.prepare("SELECT id FROM person WHERE email = 'owner@gmail.com'").get() as { id: number };
    await run({ type: 'person.remove', id });
    expect(count()).toEqual({ n: 0 });
  });
});
